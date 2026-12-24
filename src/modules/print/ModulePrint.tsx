import { useEffect, useMemo, useState } from "react";
import { npcToStatBlockText } from "@whisperspace/sdk";
import {
  DEFAULT_MODULE_STYLE,
  MODULE_HOUSE_STYLES,
  MODULE_FILE_TYPES,
  cleanModuleStyle,
  moduleDocument,
  moduleDocumentToMarkdown,
  moduleStyleHasPageArt,
  moduleStylePictures,
  printerFriendlyStyle,
  type ModuleDetails,
  placeMembers,
  type ModuleDocHomebrew,
  type ModuleDocNpc,
} from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../../app/useBuilderApp";
import { MODULES_PATH } from "../../app/paths";
import { useDocumentTitle } from "../../ui/useDocumentTitle";
import { downloadBlob, downloadText, fileSlug } from "../../model/csv";
import { Menu } from "../../ui/Menu";
import { PrintDoc } from "./PrintDoc";
import { loadModuleFontFiles } from "./printFonts";
import { Unavailable } from "../../ui/Unavailable";
import { useOfficialEntries } from "../../catalog/officialEntries";
import { modulePictureLink, usePictureLinks } from "./pictureLinks";
import { useSetting } from "../../places/useSetting";

/** What to print: your own module as saved, or someone else's as you see it (getCommunityList); official: its official rules entries' keys. */
export type PrintSource = { name: string; author?: string | null; version?: string | null; module: ModuleDetails; official?: string[] };

const slug = (s: string) => fileSlug(s, "module");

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
  const [styleChoice, setStyleChoice] = useState<number>(-1);
  const [fontsReady, setFontsReady] = useState(false);
  const [making, setMaking] = useState<"pdf" | "markdown" | null>(null);
  /** Print… leaves out the page art (paper colour, page pictures, frame) unless this is ticked. */
  const [printArt, setPrintArt] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Parts that failed to load and would be left out of an export: NPCs, other content, pictures. */
  const [gaps, setGaps] = useState<{ npcs: number; content: boolean }>({ npcs: 0, content: false });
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
    void client.getCommunityList(listId, { gm: true }).then((r) => {
      if (!active) return;
      if (!r.ok) return setMissing(r.status);
      if (!r.data.list.module) return setMissing(404);
      const list = r.data.list;
      setSource({ name: list.name, author: list.author, version: list.version?.label ?? null, module: list.module!, official: list.official });
    });
    return () => {
      active = false;
    };
  }, [client, listId, own, attempt]);

  // Where it's set, and what its sections use from there.
  const { setting, loading: settingLoading } = useSetting(client, source?.module.places);
  const gear = useMemo(() => ({ weapons: gearData?.weapons.weapons ?? [], armour: gearData?.armour.armor ?? [] }), [gearData]);
  useEffect(() => {
    if (!source || settingLoading) return;
    let active = true;
    void (async () => {
      const used = placeMembers(source.module);
      const [npcList, hb] = await Promise.all([client.listNpcs("default", { list: listId, gm: true }), client.listHomebrew({ list: listId, gm: true })]);
      const records = npcList.ok ? await inBatches([...npcList.data.items.map((n) => ({ id: n.id, list: listId })), ...used.filter((m) => m.type === "npc").map((m) => ({ id: m.id, list: m.place }))], 6, async (n) => [n.id, await client.getNpc(n.id, { list: n.list })] as const) : [];
      if (!active) return;
      const npcsMissing = records.filter(([, r]) => !r.ok).length;
      setGaps((g) => ({ ...g, npcs: npcsMissing, content: !npcList.ok || !hb.ok }));
      setNpcs(new Map(records.flatMap(([id, r]) => (r.ok ? [[id, { record: r.data.record, statBlock: npcToStatBlockText(r.data.record, gear) }] as const] : []))));
      const fromPlaces = used.flatMap((m) => (m.type === "homebrew" ? setting.contents.get(m.place)?.homebrew.filter((h) => h.id === m.id) ?? [] : []));
      setHomebrew(new Map(hb.ok ? [...hb.data.items, ...fromPlaces].map((h) => [h.id, { kind: h.kind, name: h.name, entry: h.entry as Record<string, unknown>, description: h.description }] as const) : []));
    })();
    return () => {
      active = false;
    };
  }, [client, listId, gear, source, setting, settingLoading]);

  // The core rules' entries it holds, from the rules data (no request).
  const officialEntries = useOfficialEntries(app);
  const official = useMemo(
    () => new Map([...(source?.official ?? []), ...(source ? placeMembers(source.module).filter((m) => m.type === "official").map((m) => m.id) : [])].flatMap((key) => {
      const e = officialEntries.get(key);
      return e ? [[key, { kind: e.kind, name: e.name, entry: e.entry, description: e.text }] as const] : [];
    })),
    [source, officialEntries]
  );

  const style = useMemo(
    () => (styleChoice >= 0 ? MODULE_HOUSE_STYLES[styleChoice] : source?.module.style ? cleanModuleStyle(source.module.style) : DEFAULT_MODULE_STYLE),
    [styleChoice, source?.module.style]
  );
  const doc = useMemo(
    () => (source && npcs && homebrew ? moduleDocument({ title: source.name, author: source.author, version: source.version, module: source.module, setting: setting.places, npcs, homebrew, official, notice: style.page.notice }) : null),
    [source, setting, npcs, homebrew, official, style.page.notice]
  );

  // Pictures (the document's, the style's page art and border pictures, the cover): links fetched once each.
  const pictureRefs = useMemo(
    () => (doc ? [...doc.blocks.flatMap((b) => (b.kind === "image" ? [b.fileId] : [])), ...moduleStylePictures(style), ...(style.page.coverPage && doc.cover ? [doc.cover] : [])] : []),
    [doc, style]
  );
  const pictureFrom = useMemo(() => new Map((doc?.blocks ?? []).flatMap((b) => (b.kind === "image" && b.place ? [[b.fileId, b.place] as const] : []))), [doc]);
  const { links: images, failed: picturesMissing } = usePictureLinks(client, listId, pictureRefs, pictureFrom);
  const hasArt = moduleStyleHasPageArt(style);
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
  const files = [...(source?.module.files ?? []), ...setting.places.flatMap((p) => p.module.files ?? [])];
  /** Markdown alone, or (with pictures) a .zip of the Markdown and its pictures. */
  const markdown = async () => {
    if (!doc || !source || making) return;
    const pictureIds = [...new Set(doc.blocks.flatMap((b) => (b.kind === "image" ? [b.fileId] : [])))];
    const names = new Map<string, string>();
    const used = new Set<string>();
    for (const id of pictureIds) {
      const f = files.find((x) => x.id === id);
      const base = f ? fileSlug(f.title || f.name.replace(/\.[^.]+$/, ""), "picture") : id;
      const ext = f ? MODULE_FILE_TYPES[f.mime]?.ext ?? "png" : "png";
      let name = `${base}.${ext}`;
      for (let n = 2; used.has(name); n++) name = `${base}-${n}.${ext}`;
      used.add(name);
      names.set(id, name);
    }
    const text = moduleDocumentToMarkdown(doc, (id) => encodeURI(names.get(id) ?? id));
    if (!pictureIds.length) return downloadText(`${slug(source.name)}.md`, text, "text/markdown;charset=utf-8");
    setMaking("markdown");
    setProblem(null);
    try {
      const pictures = await inBatches(pictureIds, 4, async (id) => {
        const url = images.get(id) ?? (await client.getModuleFileLink(pictureFrom.get(id) ?? listId, id).then((r) => (r.ok ? r.data.url : null)));
        if (!url) return null;
        // Signed links: no cookies needed (and the file server allows any origin without them).
        const res = await fetch(url).catch(() => null);
        return res?.ok ? { name: names.get(id)!, data: new Uint8Array(await res.arrayBuffer()) } : null;
      });
      const { makeZip } = await import("../../export/zip");
      const got = pictures.filter((p): p is NonNullable<typeof p> => p !== null);
      const zip = makeZip([{ name: `${slug(source.name)}.md`, data: new TextEncoder().encode(text) }, ...got]);
      downloadBlob(new Blob([zip as BlobPart], { type: "application/zip" }), `${slug(source.name)}.zip`);
      if (got.length < pictureIds.length) setProblem(`${pictureIds.length - got.length} of the pictures couldn't be downloaded and are missing from the zip.`);
    } catch (err) {
      setProblem(`Couldn't make the zip: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setMaking(null);
    }
  };
  const pdf = async (pdfStyle = style) => {
    if (!doc || !source || making) return;
    setMaking("pdf");
    setProblem(null);
    try {
      // The PDF code (pdf-lib, fontkit) loads only when someone asks for a PDF.
      const [{ moduleToPdf }, { browserPdfAssets }] = await Promise.all([import("../pdf/modulePdf"), import("../pdf/pdfAssets")]);
      const links = new Map(images);
      const link = async (ref: string) => {
        if (!links.has(ref)) {
          const url = await modulePictureLink(client, pictureFrom.get(ref) ?? listId, ref);
          if (url) links.set(ref, url);
        }
        return links.get(ref) ?? null;
      };
      const bytes = await moduleToPdf(doc, pdfStyle, browserPdfAssets(link), { author: source.author });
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
          label={making === "pdf" ? "Making the PDF…" : making === "markdown" ? "Making the zip…" : "Export ▾"}
          buttonClassName=""
          disabled={!doc || !!making}
          items={[
            { label: "PDF", hint: hasArt ? "Laid out in this style: fonts, pictures and page art included" : "Laid out in this style, fonts and pictures included", onSelect: () => void pdf() },
            ...(hasArt ? [{ label: "PDF for printing", hint: "Without the paper colour, page pictures and frame: less ink at home", onSelect: () => void pdf(printerFriendlyStyle(style)) }] : []),
            { label: "Markdown", hint: "Text, tables and the flowchart (Mermaid), for editing elsewhere; with pictures, a .zip that includes them", onSelect: () => void markdown() },
            { label: "Print…", hint: hasArt && !printArt ? "This page, through the browser's print dialog, without the page art" : "This page, through the browser's print dialog", disabled: !fontsReady, onSelect: () => window.print() },
          ]}
        />
        <label className="inline">
          <span className="muted">Style</span>
          <select value={styleChoice} onChange={(e) => setStyleChoice(Number(e.target.value))}>
            <option value={-1}>{source?.module.style ? `The module's (${cleanModuleStyle(source.module.style).name})` : `The module's (${DEFAULT_MODULE_STYLE.name})`}</option>
            {MODULE_HOUSE_STYLES.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}
          </select>
        </label>
        {hasArt ? (
          <label className="inline-check" title="Print… leaves out the paper colour, page pictures and frame unless this is ticked. For art to the paper's edge, export the PDF.">
            <input type="checkbox" checked={printArt} onChange={(e) => setPrintArt(e.target.checked)} /> Print the page art
          </label>
        ) : null}
        <span className={problem ? "error" : "muted"} role={problem ? "alert" : undefined}>{problem ?? (!doc ? "Loading the module…" : !fontsReady ? "Loading fonts…" : "The preview below is what the PDF holds.")}</span>
        <a href={back} className="link-button" style={{ marginLeft: "auto", color: "inherit" }} onClick={(e) => { e.preventDefault(); void navigate(back); }}>Back to the module</a>
      </div>
      {gaps.npcs || gaps.content || picturesMissing ? (
        <p className="notice module-print-gaps" role="alert">
          Some of the module couldn't be loaded, so an export now would leave it out:{" "}
          {[gaps.content ? "some of its NPCs and content" : null, gaps.npcs ? `${gaps.npcs} NPC${gaps.npcs === 1 ? "" : "s"}` : null, picturesMissing ? `${picturesMissing} picture${picturesMissing === 1 ? "" : "s"}` : null].filter(Boolean).join(", ")}.{" "}
          <button type="button" className="link-button" onClick={() => window.location.reload()}>Reload to try again</button>
        </p>
      ) : null}
      <div className="print-sheet" style={{ ["--ms-margin" as string]: `${style.page.margin}mm` }}>
        {doc ? <PrintDoc doc={doc} style={style} imageUrl={(id) => images.get(id)} printArt={printArt} /> : <p className="muted">Loading…</p>}
      </div>
    </div>
  );
}
