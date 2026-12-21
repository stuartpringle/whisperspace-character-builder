import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  MODULE_GRID_DEFAULT,
  moduleFileFromUpload,
  moduleFileTitle,
  newModuleId,
  npcFromStatBlockText,
  pdfBookmarkRanges,
  rollRowsFromText,
  rollTableToEntry,
  sectionFromPdfText,
  splitModuleText,
  textFromPdfItems,
  tidyPdfText,
  uploadModuleFile,
  type HomebrewEntry,
  type ModuleBlock,
  type ModuleFile,
  type ModuleSection,
  type NpcGearData,
  type NpcRecordV1,
  type NpcStatBlockParse,
  type PdfBookmark,
  type PdfTextItem,
  type PlatformClient,
} from "@whisperspace/sdk";
import { readCsrfCookie } from "../platform/characterApi";
import { describeNpcError } from "../bestiary/client";
import { fromNpcRecord, type ModuleMember } from "./moduleMembers";

// The PDF importer (module direction step 3): a module's PDF beside the module, to turn pieces of
// it into module content. Select text on a page and make it a section, GM notes, read-aloud text,
// a clue, a handout, a roll table or an NPC (the stat-block reader); crop part of a page (or take
// the whole page) as a picture or map; or make sections from the PDF's bookmarks. Everything lands
// in the module editor's unsaved changes, except NPCs and pictures, which are saved as you make
// them (an NPC privately; a picture as an upload, cleared after a day unless the module keeps it).

export type PdfImportActions = {
  sections: ModuleSection[];
  /** Clue blocks (the paths tool is on). */
  clues: boolean;
  gear: NpcGearData;
  sectionsLeft: number;
  addSection: (section: ModuleSection) => void;
  addBlocks: (sectionId: string, blocks: ModuleBlock[]) => void;
  addMembers: (sectionId: string, members: ModuleMember[]) => void;
  /** Opens the homebrew editor filled in; once saved it goes in the section. */
  createHomebrew: (sectionId: string, kind: "handout" | "rolltable", entry: Partial<HomebrewEntry>) => void;
  /** A picture taken from the PDF: into the module's files, and into the section when there is one. */
  addFile: (file: ModuleFile, sectionId: string | null) => void;
};

type Rect = { x: number; y: number; w: number; h: number };
/** The whole page as the crop (full-page maps and art). */
const WHOLE_PAGE: Rect = { x: 0, y: 0, w: 1, h: 1 };
/** A drag this small is a click, not a crop. */
const cropped = (r: Rect | null): r is Rect => !!r && r.w > 0.01 && r.h > 0.01;
const ZOOMS = [
  { id: "fit", label: "Fit width", factor: 1 },
  { id: "150", label: "150%", factor: 1.5 },
  { id: "200", label: "200%", factor: 2 },
] as const;
const BOOKMARK_TEXT_BLOCKS_MAX = 10;
// Crops are drawn at up to about 300 dpi, within what browsers allow a canvas.
const CROP_DPI_SCALE = 300 / 72;
const CROP_MAX_SIDE = 8000;
const CROP_MAX_PIXELS = 16_000_000;

/** The 1-based page a bookmark's destination points at. */
async function bookmarkPage(doc: PDFDocumentProxy, dest: unknown): Promise<number | null> {
  const explicit = typeof dest === "string" ? await doc.getDestination(dest) : dest;
  if (!Array.isArray(explicit) || explicit[0] == null) return null;
  const ref = explicit[0];
  const index = typeof ref === "number" ? ref : await doc.getPageIndex(ref);
  return index + 1;
}

/** A page's text, read with pdf.js. */
async function pageText(doc: PDFDocumentProxy, pageNumber: number): Promise<string> {
  const page = await doc.getPage(pageNumber);
  const content = await page.getTextContent();
  return textFromPdfItems(content.items as PdfTextItem[]);
}

/** Part of a page (fractions of its size) drawn at print resolution, as a picture file. */
async function renderRegion(doc: PDFDocumentProxy, pageNumber: number, rect: Rect): Promise<Blob | null> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const w = base.width * rect.w;
  const h = base.height * rect.h;
  const scale = Math.min(CROP_DPI_SCALE, CROP_MAX_SIDE / Math.max(w, h), Math.sqrt(CROP_MAX_PIXELS / (w * h)));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  // Shifted so the region's corner is the canvas's: only that part is drawn.
  await page.render({ canvas, viewport, transform: [1, 0, 0, 1, -rect.x * viewport.width, -rect.y * viewport.height], background: "#ffffff" }).promise;
  return new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.92));
}

export function PdfImporter({ client, listId, file, actions, onClose }: { client: PlatformClient; listId: string; file: ModuleFile; actions: PdfImportActions; onClose: () => void }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [zoom, setZoom] = useState<(typeof ZOOMS)[number]["id"]>("fit");
  const [viewWidth, setViewWidth] = useState(800);
  const [cropping, setCropping] = useState(false);
  const [crop, setCrop] = useState<Rect | null>(null);
  const [text, setText] = useState("");
  const [keepAdding, setKeepAdding] = useState(false);
  const [target, setTarget] = useState<string>(() => actions.sections[actions.sections.length - 1]?.id ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [npc, setNpc] = useState<NpcStatBlockParse | null>(null);
  const [bookmarks, setBookmarks] = useState<Array<PdfBookmark & { endPage: number }>>([]);
  const [showBookmarks, setShowBookmarks] = useState(false);

  // ---- loading ---------------------------------------------------------------------------------
  useEffect(() => {
    let live = true;
    let task: { destroy: () => Promise<void> } | null = null;
    void (async () => {
      const link = await client.getModuleFileLink(listId, file.id);
      if (!link.ok) throw new Error(link.error);
      const { pdfjs } = await import("./pdf/pdfjs");
      // Ranges only as pages are needed, so a big PDF opens without downloading all of it.
      const loading = pdfjs.getDocument({ url: link.data.url, disableAutoFetch: true, rangeChunkSize: 1 << 20 });
      task = loading;
      if (!live) return void loading.destroy();
      const loaded = await loading.promise;
      if (!live) return;
      setDoc(loaded);
      let outline = (await loaded.getOutline()) ?? [];
      // One bookmark wrapping everything (the book's title): use what's inside it.
      if (outline.length === 1 && outline[0].items?.length) outline = outline[0].items;
      const found: PdfBookmark[] = [];
      for (const item of outline) {
        const page = await bookmarkPage(loaded, item.dest).catch(() => null);
        if (page) found.push({ title: item.title, page });
      }
      if (live) setBookmarks(pdfBookmarkRanges(found, loaded.numPages));
    })().catch(() => live && setError("Couldn't open this PDF."));
    return () => {
      live = false;
      void task?.destroy();
    };
  }, [client, listId, file.id]);

  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setViewWidth(Math.max(320, Math.min(1100, el.clientWidth - 32))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const pageCount = doc?.numPages ?? 0;
  const goTo = (n: number) => {
    const next = Math.max(1, Math.min(pageCount || 1, n));
    setPageNumber(next);
    setPageInput(String(next));
    setCrop(null);
  };

  // Escape leaves (unless a dialog is open on top).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector(".modal")) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // ---- actions ---------------------------------------------------------------------------------
  const sectionTitle = (id: string) => actions.sections.find((s) => s.id === id)?.title ?? "the new section";
  /** The section to add to: the chosen one, or a new one made now. */
  const ensureTarget = (title?: string): string | null => {
    if (target && actions.sections.some((s) => s.id === target)) return target;
    if (actions.sectionsLeft <= 0) {
      setNote("The module has as many sections as it can hold.");
      return null;
    }
    const section: ModuleSection = { id: newModuleId(), title: title || `Section ${actions.sections.length + 1}`, blocks: [] };
    actions.addSection(section);
    setTarget(section.id);
    return section.id;
  };
  const words = text.trim();
  const blocksOf = (type: "text" | "readAloud", body: string): ModuleBlock[] => splitModuleText(body).map((t) => ({ id: newModuleId(), type, text: t }));

  const newSection = () => {
    if (actions.sectionsLeft <= 0) return setNote("The module has as many sections as it can hold.");
    const { title, text: body } = sectionFromPdfText(words, `Section ${actions.sections.length + 1}`);
    const section: ModuleSection = { id: newModuleId(), title: title.slice(0, 120), blocks: blocksOf("text", body) };
    actions.addSection(section);
    setTarget(section.id);
    setNote(`Made the section ${section.title}. What you add next goes in it.`);
    setText("");
  };
  const addAs = (type: "text" | "readAloud" | "clue") => {
    const id = ensureTarget();
    if (!id) return;
    const blocks: ModuleBlock[] = type === "clue" ? [{ id: newModuleId(), type: "clue", text: words.slice(0, 1000) }] : blocksOf(type, words);
    actions.addBlocks(id, blocks);
    setNote(`Added ${type === "text" ? "GM notes" : type === "readAloud" ? "read-aloud text" : "a clue"} to ${sectionTitle(id)}.`);
    setText("");
  };
  const firstLineAndRest = () => {
    const { title, text: body } = sectionFromPdfText(words, "");
    return { name: title.slice(0, 120), body };
  };
  const handout = () => {
    const id = ensureTarget();
    if (!id) return;
    const { name, body } = firstLineAndRest();
    actions.createHomebrew(id, "handout", { name: name || "Handout", text: (body || words).slice(0, 8000) });
  };
  const rollTable = () => {
    const id = ensureTarget();
    if (!id) return;
    const { name, body } = firstLineAndRest();
    // A first line that is itself a result ("1. …") is a row, not the title.
    const titled = name && !/^\d/.test(name);
    actions.createHomebrew(id, "rolltable", rollTableToEntry({ name: titled ? name : "Roll table", rows: rollRowsFromText(titled ? body : words) }) as Partial<HomebrewEntry>);
  };
  const readNpc = () => setNpc(npcFromStatBlockText(words, { gear: actions.gear }));
  const saveNpc = async (record: NpcRecordV1) => {
    const id = ensureTarget();
    if (!id) return;
    setBusy("Saving the NPC…");
    const result = await client.createNpc(record, { csrfToken: readCsrfCookie(), visibility: "private" });
    setBusy("");
    if (!result.ok) return setNote(`Couldn't save the NPC: ${describeNpcError(result)}`);
    actions.addMembers(id, [fromNpcRecord(result.data.record, result.data.meta.visibility)]);
    setNpc(null);
    setText("");
    setNote(`Saved ${result.data.record.name} (private, in My NPCs) and put them in ${sectionTitle(id)}.`);
  };

  const savePicture = async (rect: Rect, kind: "image" | "map") => {
    if (!doc) return;
    setBusy("Drawing the picture…");
    const blob = await renderRegion(doc, pageNumber, rect).catch(() => null);
    if (!blob) {
      setBusy("");
      return setNote("Couldn't draw that part of the page.");
    }
    const ext = blob.type === "image/webp" ? "webp" : blob.type === "image/jpeg" ? "jpg" : "png";
    const base = (moduleFileTitle(file).replace(/\.pdf$/i, "") || "pdf").slice(0, 60);
    const named = Object.assign(blob, { name: `${base}-p${pageNumber}.${ext}` });
    setBusy("Uploading the picture…");
    const result = await uploadModuleFile(client, listId, named, { csrfToken: readCsrfCookie(), onProgress: (sent, total) => setBusy(`Uploading the picture… ${Math.round((sent / total) * 100)}%`) });
    setBusy("");
    if (!result.ok) return setNote(result.error === "quota_exceeded" ? "Your file storage is full." : "Couldn't upload the picture.");
    const id = target && actions.sections.some((s) => s.id === target) ? target : null;
    const title = `${kind === "map" ? "Map" : "Picture"}, page ${pageNumber}`;
    actions.addFile({ ...moduleFileFromUpload(result.data.file), kind, title, ...(kind === "map" ? { gridSize: MODULE_GRID_DEFAULT } : {}) }, id);
    setCrop(null);
    setNote(`Added "${title}" to the module's files${id ? ` and to ${sectionTitle(id)}` : ""}.${kind === "map" ? " Set its grid size in Files." : ""}`);
  };

  const [pickedBookmarks, setPickedBookmarks] = useState<Set<number>>(new Set());
  const [bookmarkText, setBookmarkText] = useState(false);
  useEffect(() => setPickedBookmarks(new Set(bookmarks.map((_, i) => i))), [bookmarks]);
  const makeBookmarkSections = async () => {
    if (!doc) return;
    const chosen = bookmarks.filter((_, i) => pickedBookmarks.has(i)).slice(0, actions.sectionsLeft);
    let first: string | null = null;
    let cut = 0;
    for (const [n, b] of chosen.entries()) {
      let blocks: ModuleBlock[] = [{ id: newModuleId(), type: "text", text: `PDF pages ${b.page === b.endPage ? b.page : `${b.page}–${b.endPage}`}.` }];
      if (bookmarkText) {
        setBusy(`Reading ${b.title} (${n + 1} of ${chosen.length})…`);
        const pages: string[] = [];
        for (let p = b.page; p <= b.endPage; p++) pages.push(await pageText(doc, p).catch(() => ""));
        // The page usually opens with the bookmark's own heading: that's the section's title already.
        const body = tidyPdfText(pages.join("\n\n")).replace(/^[^\n]*/, (first) => (first.trim().toLowerCase() === b.title.trim().toLowerCase() ? "" : first));
        const pieces = blocksOf("text", body);
        if (pieces.length > BOOKMARK_TEXT_BLOCKS_MAX) cut++;
        if (pieces.length) blocks = [...blocks, ...pieces.slice(0, BOOKMARK_TEXT_BLOCKS_MAX)];
      }
      const section: ModuleSection = { id: newModuleId(), title: b.title.slice(0, 120), blocks };
      actions.addSection(section);
      first ??= section.id;
    }
    setBusy("");
    setShowBookmarks(false);
    if (first) setTarget(first);
    setNote(`Made ${chosen.length} section${chosen.length === 1 ? "" : "s"} from the bookmarks.${cut ? ` ${cut} had more text than fits and were cut short: select the rest on the pages.` : ""}`);
  };

  // ---- selection: what's selected on the page fills the text box ---------------------------------
  const takeSelection = useCallback(() => {
    const selection = window.getSelection();
    const picked = selection?.toString().trim();
    if (!picked) return;
    setText((prev) => (keepAdding && prev.trim() ? `${prev.trimEnd()}\n${picked}` : picked));
    setNpc(null);
  }, [keepAdding]);

  return (
    <div className="pdf-import" role="dialog" aria-modal="true" aria-label={`Import from ${moduleFileTitle(file)}`}>
      <header className="pdf-import-bar">
        <strong className="pdf-import-title">Import from {moduleFileTitle(file)}</strong>
        <div className="inline pdf-import-nav">
          <button type="button" className="ghost small" disabled={pageNumber <= 1} onClick={() => goTo(pageNumber - 1)} aria-label="Previous page">‹</button>
          <input className="pdf-import-page-input" value={pageInput} inputMode="numeric" aria-label="Page" onChange={(e) => setPageInput(e.target.value)} onBlur={() => goTo(Number(pageInput) || pageNumber)} onKeyDown={(e) => e.key === "Enter" && goTo(Number(pageInput) || pageNumber)} />
          <span className="muted">of {pageCount || "…"}</span>
          <button type="button" className="ghost small" disabled={!pageCount || pageNumber >= pageCount} onClick={() => goTo(pageNumber + 1)} aria-label="Next page">›</button>
          <select value={zoom} aria-label="Zoom" onChange={(e) => setZoom(e.target.value as typeof zoom)}>
            {ZOOMS.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
          </select>
          <button type="button" className={`ghost small${cropping ? " active" : ""}`} aria-pressed={cropping} onClick={() => { setCropping((c) => !c); setCrop(null); }}>
            {cropping ? "Cropping: drag over the page" : "Crop a picture"}
          </button>
          {bookmarks.length ? <button type="button" className="ghost small" onClick={() => setShowBookmarks((s) => !s)}>Sections from bookmarks ({bookmarks.length})</button> : null}
        </div>
        <button type="button" className="primary" onClick={onClose}>Done</button>
      </header>

      <div className="pdf-import-body">
        <div className="pdf-import-view" ref={view}>
          {error ? <p className="error">{error}</p> : !doc ? <p className="muted">Opening the PDF…</p> : (
            <PdfPage doc={doc} pageNumber={pageNumber} width={viewWidth * (ZOOMS.find((z) => z.id === zoom)?.factor ?? 1)} cropping={cropping} crop={crop} onCrop={setCrop} onSelect={takeSelection} />
          )}
        </div>

        <aside className="pdf-import-side">
          <label className="homebrew-field">
            <span>Add to</span>
            <select value={actions.sections.some((s) => s.id === target) ? target : ""} onChange={(e) => setTarget(e.target.value)}>
              <option value="">A new section</option>
              {actions.sections.map((s) => <option key={s.id} value={s.id}>{s.title || "Untitled section"}</option>)}
            </select>
          </label>

          {showBookmarks ? (
            <section className="pdf-import-panel">
              <h3>Sections from bookmarks</h3>
              <p className="muted">One section per bookmark, with the pages it covers noted.{actions.sectionsLeft < bookmarks.length ? ` Room for ${actions.sectionsLeft} more.` : ""}</p>
              <ul className="pdf-import-bookmarks">
                {bookmarks.map((b, i) => (
                  <li key={`${b.page}-${i}`}>
                    <label>
                      <input type="checkbox" checked={pickedBookmarks.has(i)} onChange={() => setPickedBookmarks((prev) => { const next = new Set(prev); if (next.has(i)) next.delete(i); else next.add(i); return next; })} />
                      <span>{b.title}</span>
                      <small className="muted">p. {b.page === b.endPage ? b.page : `${b.page}–${b.endPage}`}</small>
                    </label>
                  </li>
                ))}
              </ul>
              <label className="inline">
                <input type="checkbox" checked={bookmarkText} onChange={(e) => setBookmarkText(e.target.checked)} />
                <span>Copy their pages&apos; text in as GM notes (best for short modules)</span>
              </label>
              <div className="inline">
                <button type="button" className="primary small" disabled={!!busy || !pickedBookmarks.size || actions.sectionsLeft <= 0} onClick={() => void makeBookmarkSections()}>Make {Math.min(pickedBookmarks.size, actions.sectionsLeft)} sections</button>
                <button type="button" className="ghost small" onClick={() => setShowBookmarks(false)}>Cancel</button>
              </div>
            </section>
          ) : null}

          {cropping && !cropped(crop) ? (
            <section className="pdf-import-panel">
              <h3>Crop a picture</h3>
              <p className="muted">Drag a box over a map or picture on the page, or take the whole page.</p>
              <button type="button" className="ghost small" onClick={() => setCrop(WHOLE_PAGE)}>The whole page {pageNumber}</button>
            </section>
          ) : null}

          {cropped(crop) ? (
            <section className="pdf-import-panel">
              <h3>{crop === WHOLE_PAGE ? `Page ${pageNumber}` : `Cropped part of page ${pageNumber}`}</h3>
              <div className="inline wrap">
                <button type="button" className="primary small" disabled={!!busy} onClick={() => void savePicture(crop, "image")}>Save as a picture</button>
                <button type="button" className="ghost small" disabled={!!busy} onClick={() => void savePicture(crop, "map")}>Save as a map</button>
                <button type="button" className="ghost small" onClick={() => setCrop(null)}>Cancel</button>
              </div>
            </section>
          ) : null}

          <section className="pdf-import-panel">
            <h3>Selected text</h3>
            <p className="muted">Select text on the page, then say what it is. You can edit it here first.</p>
            <textarea rows={9} value={text} onChange={(e) => { setText(e.target.value); setNpc(null); }} placeholder="Nothing selected yet." aria-label="Selected text" />
            <div className="inline wrap">
              <button type="button" className="ghost small" disabled={!words} onClick={() => setText(tidyPdfText(text))} title="Join lines that wrapped in the PDF back into paragraphs">Tidy lines</button>
              <label className="inline"><input type="checkbox" checked={keepAdding} onChange={(e) => setKeepAdding(e.target.checked)} /><span>Add each selection (across pages)</span></label>
            </div>
            <div className="pdf-import-actions">
              <button type="button" className="ghost small" disabled={!words} onClick={newSection} title="The first line becomes its title">New section</button>
              <button type="button" className="ghost small" disabled={!words} onClick={() => addAs("text")}>GM notes</button>
              <button type="button" className="ghost small" disabled={!words} onClick={() => addAs("readAloud")}>Read-aloud</button>
              {actions.clues ? <button type="button" className="ghost small" disabled={!words} onClick={() => addAs("clue")}>Clue</button> : null}
              <button type="button" className="ghost small" disabled={!words} onClick={handout}>Handout…</button>
              <button type="button" className="ghost small" disabled={!words} onClick={rollTable}>Roll table…</button>
              <button type="button" className="ghost small" disabled={!words} onClick={readNpc}>NPC…</button>
            </div>
            {npc ? (
              <div className="pdf-import-npc">
                <p><strong>{npc.record.name || "Unnamed"}</strong> · tier {npc.record.tier}</p>
                {npc.warnings.length ? (
                  <ul className="muted">{npc.warnings.slice(0, 8).map((w) => <li key={w}>{w}</li>)}</ul>
                ) : <p className="muted">Everything was read.</p>}
                <div className="inline">
                  <button type="button" className="primary small" disabled={!!busy || !npc.record.name} onClick={() => void saveNpc(npc.record)}>Save NPC</button>
                  <button type="button" className="ghost small" onClick={() => setNpc(null)}>Cancel</button>
                </div>
                <p className="muted">Saved privately in My NPCs; open it in the Bestiary to fix anything.</p>
              </div>
            ) : null}
          </section>

          <p className="muted pdf-import-note" aria-live="polite">{busy || note}</p>
          <p className="muted">What you add is part of the module&apos;s unsaved changes: save the module when you&apos;re done. NPCs and pictures are saved as you make them.</p>
        </aside>
      </div>
    </div>
  );
}

/** One page: drawn on a canvas, with pdf.js's text layer over it for selecting, or a crop box. */
function PdfPage({ doc, pageNumber, width, cropping, crop, onCrop, onSelect }: {
  doc: PDFDocumentProxy;
  pageNumber: number;
  width: number;
  cropping: boolean;
  crop: Rect | null;
  onCrop: (rect: Rect | null) => void;
  onSelect: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number; scale: number } | null>(null);
  const [drawFailed, setDrawFailed] = useState(false);
  /** The page has no text to select (a scanned page, or text drawn as pictures). */
  const [noText, setNoText] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    let text: { cancel: () => void } | null = null;
    setDrawFailed(false);
    setNoText(false);
    void (async () => {
      const page = await doc.getPage(pageNumber);
      if (cancelled || !canvas.current || !layer.current) return;
      const scale = width / page.getViewport({ scale: 1 }).width;
      const viewport = page.getViewport({ scale });
      const ratio = window.devicePixelRatio || 1;
      canvas.current.width = Math.floor(viewport.width * ratio);
      canvas.current.height = Math.floor(viewport.height * ratio);
      setSize({ w: viewport.width, h: viewport.height, scale });
      const render = page.render({ canvas: canvas.current, viewport, ...(ratio !== 1 ? { transform: [ratio, 0, 0, ratio, 0, 0] } : {}) });
      task = render;
      layer.current.replaceChildren();
      const { pdfjs } = await import("./pdf/pdfjs");
      if (cancelled) return;
      const textLayer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: layer.current, viewport });
      text = textLayer;
      await Promise.all([render.promise, textLayer.render()]);
      if (!cancelled) setNoText(!layer.current.textContent?.trim());
    })().catch((err: unknown) => {
      if (!cancelled && (err as { name?: string })?.name !== "RenderingCancelledException") setDrawFailed(true);
    });
    return () => {
      cancelled = true;
      task?.cancel();
      text?.cancel();
    };
  }, [doc, pageNumber, width]);

  // Cropping: drag a box; kept as fractions of the page so it survives zooming.
  const start = useRef<{ x: number; y: number } | null>(null);
  const at = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)), y: Math.max(0, Math.min(1, (e.clientY - box.top) / box.height)) };
  };
  const dragTo = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    const p = at(e);
    const s = start.current;
    onCrop({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
  };

  const style = { width: size?.w ?? width, height: size?.h ?? width * 1.3, "--scale-factor": size?.scale ?? 1, "--total-scale-factor": size?.scale ?? 1 } as CSSProperties;
  return (
    <div className="pdf-import-page" style={style} onMouseUp={cropping ? undefined : onSelect} onKeyUp={cropping ? undefined : onSelect}>
      <canvas ref={canvas} style={{ width: "100%", height: "100%" }} />
      <div ref={layer} className="textLayer" />
      {drawFailed ? <p className="error pdf-import-page-error">Couldn&apos;t draw this page.</p> : null}
      {noText && !drawFailed && !cropping ? <p className="notice pdf-import-page-error">This page has no text to select (it may be scanned). Crop its pictures, and type or paste its text instead.</p> : null}
      {cropping ? (
        <div
          className="pdf-import-crop"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            start.current = at(e);
            onCrop(null);
          }}
          onPointerMove={dragTo}
          onPointerUp={(e) => {
            dragTo(e);
            start.current = null;
          }}
        >
          {cropped(crop) ? <div className="pdf-import-crop-box" style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }} /> : null}
        </div>
      ) : null}
    </div>
  );
}
