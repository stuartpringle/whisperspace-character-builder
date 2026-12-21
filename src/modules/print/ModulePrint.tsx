import { useEffect, useMemo, useState } from "react";
import { npcToStatBlockText } from "@whisperspace/sdk";
import {
  DEFAULT_MODULE_STYLE,
  MODULE_HOUSE_STYLES,
  MODULE_FILE_TYPES,
  cleanModuleStyle,
  moduleDocument,
  moduleDocumentToMarkdown,
  type ModuleDetails,
  type ModuleDocHomebrew,
  type ModuleDocNpc,
} from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../../app/useBuilderApp";
import { MODULES_PATH } from "../../app/paths";
import { useDocumentTitle } from "../../ui/useDocumentTitle";
import { downloadBlob, downloadText } from "../../model/csv";
import { Menu } from "../../ui/Menu";
import { PrintDoc } from "./PrintDoc";
import { loadModuleFontFiles } from "./printFonts";
import { Unavailable } from "../../ui/Unavailable";

/** What to print: your own module as saved, or someone else's as you see it (getCommunityList). */
export type PrintSource = { name: string; author?: string | null; version?: string | null; module: ModuleDetails };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "module";

/** In batches, so a big module doesn't fire every request at once. */
async function inBatches<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

/**
 * /modules/:id/print: the module laid out in its print style (sdk moduleDocument + PrintDoc) as a
 * preview, exported as a PDF (modulePdf.ts, made here in the browser with its fonts and pictures)
 * or Markdown, or printed. Another house style can be tried from the toolbar without changing the
 * module.
 */
export function ModulePrint({ app, listId, own }: { app: BuilderApp; listId: string; own?: PrintSource }) {
  const { platformClient: client, gearData, navigate } = app;
  const [source, setSource] = useState<PrintSource | null>(own ?? null);
  const [missing, setMissing] = useState<number | null>(null); // the failed load's status
  const [attempt, setAttempt] = useState(0);
  const [npcs, setNpcs] = useState<Map<string, ModuleDocNpc> | null>(null);
  const [homebrew, setHomebrew] = useState<Map<string, ModuleDocHomebrew> | null>(null);
  const [images, setImages] = useState<Map<string, string>>(new Map());
  const [styleChoice, setStyleChoice] = useState<number>(-1);
  const [fontsReady, setFontsReady] = useState(false);
  const [making, setMaking] = useState<"pdf" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useDocumentTitle(source ? `${source.name} (print)` : "Print");
  // The page prints as the document alone: no site header, footer or background (print.css).
  useEffect(() => {
    document.body.classList.add("module-printing");
    return () => document.body.classList.remove("module-printing");
  }, []);

  useEffect(() => {
    if (own) return setSource(own);
    let active = true;
    setMissing(null);
    void client.getCommunityList(listId).then((r) => {
      if (!active) return;
      if (!r.ok) return setMissing(r.status);
      if (!r.data.list.module) return setMissing(404);
      const list = r.data.list;
      setSource({ name: list.name, author: list.author, version: list.version?.label ?? null, module: list.module! });
    });
    return () => {
      active = false;
    };
  }, [client, listId, own, attempt]);

  const gear = useMemo(() => ({ weapons: gearData?.weapons.weapons ?? [], armour: gearData?.armour.armor ?? [] }), [gearData]);
  useEffect(() => {
    let active = true;
    void (async () => {
      const [npcList, hb] = await Promise.all([client.listNpcs("default", { list: listId }), client.listHomebrew({ list: listId })]);
      const records = npcList.ok ? await inBatches(npcList.data.items, 6, async (n) => [n.id, await client.getNpc(n.id, { list: listId })] as const) : [];
      if (!active) return;
      setNpcs(new Map(records.flatMap(([id, r]) => (r.ok ? [[id, { record: r.data.record, statBlock: npcToStatBlockText(r.data.record, gear) }] as const] : []))));
      setHomebrew(new Map(hb.ok ? hb.data.items.map((h) => [h.id, { kind: h.kind, name: h.name, entry: h.entry as Record<string, unknown>, description: h.description }] as const) : []));
    })();
    return () => {
      active = false;
    };
  }, [client, listId, gear]);

  const style = useMemo(
    () => (styleChoice >= 0 ? MODULE_HOUSE_STYLES[styleChoice] : source?.module.style ? cleanModuleStyle(source.module.style) : DEFAULT_MODULE_STYLE),
    [styleChoice, source?.module.style]
  );
  const doc = useMemo(
    () => (source && npcs && homebrew ? moduleDocument({ title: source.name, author: source.author, version: source.version, module: source.module, npcs, homebrew, notice: style.page.notice }) : null),
    [source, npcs, homebrew, style.page.notice]
  );

  // Pictures and font files: links fetched once each.
  useEffect(() => {
    if (!doc) return;
    let active = true;
    const ids = [...new Set(doc.blocks.flatMap((b) => (b.kind === "image" ? [b.fileId] : [])))];
    void inBatches(ids, 6, async (id) => [id, await client.getModuleFileLink(listId, id)] as const).then((links) => {
      if (active) setImages(new Map(links.flatMap(([id, r]) => (r.ok ? [[id, r.data.url] as const] : []))));
    });
    return () => {
      active = false;
    };
  }, [doc, client, listId]);
  useEffect(() => {
    let active = true;
    setFontsReady(false);
    void loadModuleFontFiles(style, async (id) => {
      const r = await client.getModuleFileLink(listId, id);
      return r.ok ? r.data.url : null;
    }).then(() => document.fonts.ready).then(() => active && setFontsReady(true));
    return () => {
      active = false;
    };
  }, [style, client, listId]);

  if (missing !== null) {
    return (
      <div className="page-loading">
        <Unavailable status={missing} gone="This module doesn't exist or isn't shared." failed="Couldn't load the module." back={{ href: MODULES_PATH, label: "Modules" }} navigate={navigate} onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    );
  }
  const files = source?.module.files ?? [];
  const markdown = () => {
    if (!doc || !source) return;
    const fileName = (id: string) => {
      const f = files.find((x) => x.id === id);
      return f ? encodeURI(`${slug(f.title || f.name.replace(/\.[^.]+$/, ""))}.${MODULE_FILE_TYPES[f.mime]?.ext ?? "png"}`) : id;
    };
    downloadText(`${slug(source.name)}.md`, moduleDocumentToMarkdown(doc, fileName), "text/markdown;charset=utf-8");
  };
  const pdf = async () => {
    if (!doc || !source || making) return;
    setMaking("pdf");
    setProblem(null);
    try {
      // The PDF code (pdf-lib, fontkit) loads only when someone asks for a PDF.
      const [{ moduleToPdf }, { browserPdfAssets }] = await Promise.all([import("../pdf/modulePdf"), import("../pdf/pdfAssets")]);
      const links = new Map(images);
      const link = async (id: string) => {
        if (!links.has(id)) {
          const r = await client.getModuleFileLink(listId, id);
          if (r.ok) links.set(id, r.data.url);
        }
        return links.get(id) ?? null;
      };
      const bytes = await moduleToPdf(doc, style, browserPdfAssets(link), { author: source.author });
      downloadBlob(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${slug(source.name)}.pdf`);
    } catch (err) {
      setProblem(`Couldn't make the PDF: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setMaking(null);
    }
  };
  const back = `${MODULES_PATH}/${encodeURIComponent(listId)}`;

  return (
    <div className="module-print-page">
      <div className="module-print-toolbar" role="toolbar" aria-label="Print">
        <Menu
          label={making === "pdf" ? "Making the PDF…" : "Export ▾"}
          buttonClassName=""
          disabled={!doc || !!making}
          items={[
            { label: "PDF", hint: "Laid out in this style, fonts and pictures included", onSelect: () => void pdf() },
            { label: "Markdown", hint: "Text, tables and the flowchart (Mermaid), for editing elsewhere", onSelect: markdown },
            { label: "Print…", hint: "This page, through the browser's print dialog", disabled: !fontsReady, onSelect: () => window.print() },
          ]}
        />
        <label className="inline">
          <span className="muted">Style</span>
          <select value={styleChoice} onChange={(e) => setStyleChoice(Number(e.target.value))}>
            <option value={-1}>{source?.module.style ? `The module's (${cleanModuleStyle(source.module.style).name})` : `The module's (${DEFAULT_MODULE_STYLE.name})`}</option>
            {MODULE_HOUSE_STYLES.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}
          </select>
        </label>
        <span className={problem ? "error" : "muted"} role={problem ? "alert" : undefined}>{problem ?? (!doc ? "Loading the module…" : !fontsReady ? "Loading fonts…" : "The preview below is what the PDF holds.")}</span>
        <a href={back} className="link-button" style={{ marginLeft: "auto", color: "inherit" }} onClick={(e) => { e.preventDefault(); void navigate(back); }}>Back to the module</a>
      </div>
      <div className="print-sheet" style={{ ["--ms-margin" as string]: `${style.page.margin}mm` }}>
        {doc ? <PrintDoc doc={doc} style={style} imageUrl={(id) => images.get(id)} /> : <p className="muted">Loading…</p>}
      </div>
    </div>
  );
}
