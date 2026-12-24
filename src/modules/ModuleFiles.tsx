// A module's files (the PDF, maps, pictures): upload and describe them in the editor, open them from
// the editor and the view. Uploads are stored straight away; a file joins the module when it's saved
// (the save bar), and files left out are cleared from the server a day later. Files are only ever
// opened through short-lived signed links from the API. Admins can also have a battle map drawn
// (AI, the host worker); uploads not in the module yet (a map finished after you left, an upload
// you discarded) are listed so they can be added before they're cleared.
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import {
  MODULE_FILE_ACCEPT,
  MODULE_FILE_KIND_LABEL,
  MODULE_FILE_TYPES,
  MODULE_GRID_DEFAULT,
  formatBytes,
  mapGridSize,
  moduleFileFromUpload,
  moduleFileProblem,
  moduleFileTitle,
  uploadModuleFile,
  type ModuleFile,
  type ModuleMapAspect,
  type ModuleMapJob,
  type ModuleSection,
  type PlatformClient,
  type UploadedModuleFile,
} from "@whisperspace/sdk/platform-client";
import { Modal } from "../ui/Modal";
import { MapKeyDialog } from "./MapKey";
import { readCsrfCookie } from "../platform/characterApi";
import { alertDialog } from "../ui/dialogs";

/** Opens one of a module's files in a new tab, through a fresh signed link. */
export function useOpenModuleFile(client: PlatformClient, listId: string) {
  return useCallback(
    /** `from`: the place it's a file of, when it isn't this list's own. */
    async (file: ModuleFile, from?: string) => {
      // Opened before the request so the browser doesn't treat it as an unasked-for popup.
      const tab = window.open("", "_blank");
      const result = await client.getModuleFileLink(from ?? listId, file.id);
      if (result.ok && tab) {
        tab.opener = null;
        tab.location.href = result.data.url;
        return;
      }
      tab?.close();
      await alertDialog({ title: "Couldn't open it", message: result.ok ? "Your browser blocked the new tab." : `The file isn't available (${result.error}).` });
    },
    [client, listId]
  );
}

const fileIcon = (file: Pick<ModuleFile, "kind">) => (file.kind === "pdf" ? "📄" : file.kind === "map" ? "🗺" : file.kind === "font" ? "🔤" : "🖼");

/** A file as one line: icon, title, kind. */
/** Marks a picture drawn with the AI map tool. */
const AiTag = () => <span className="tag-chip" title="Drawn with the AI map tool">AI</span>;

export function FileLabel({ file }: { file: ModuleFile | undefined }) {
  if (!file) return <span className="muted">(a file no longer in the module)</span>;
  return (
    <>
      <span aria-hidden="true">{fileIcon(file)}</span> <span className="tag-chip">{MODULE_FILE_KIND_LABEL[file.kind]}</span> {moduleFileTitle(file)}
      {file.ai ? <> <AiTag /></> : null}
    </>
  );
}

type Upload = { key: string; name: string; sent: number; total: number; error?: string };

export function ModuleFilesEditor({
  client,
  listId,
  files,
  onAdd,
  onChange,
  onRemove,
  onImport,
  isAdmin,
  sections,
  mapKey,
}: {
  client: PlatformClient;
  listId: string;
  isAdmin: boolean;
  /** For map keys: the sections a pin can be, and whether the tool is on. */
  sections: Array<Pick<ModuleSection, "id" | "title">>;
  mapKey: boolean;
  files: ModuleFile[];
  onAdd: (file: ModuleFile) => void;
  onChange: (fileId: string, patch: Partial<ModuleFile>) => void;
  onRemove: (fileId: string) => void;
  /** Opens the PDF importer for one of the module's PDFs. */
  onImport?: (file: ModuleFile) => void;
}) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [usage, setUsage] = useState<{ used: number; quota: number; pdfMax?: number } | null>(null);
  const [stored, setStored] = useState<UploadedModuleFile[]>([]);
  const [drawing, setDrawing] = useState<ModuleMapJob[]>([]);
  const [askMap, setAskMap] = useState(false);
  const [keyOf, setKeyOf] = useState<string | null>(null);
  // The editor passes a new onAdd each render; the polling below shouldn't restart for that.
  const onAddRef = useRef(onAdd);
  onAddRef.current = onAdd;
  const [dragOver, setDragOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const open = useOpenModuleFile(client, listId);

  const loadUsage = useCallback(async () => {
    const result = await client.listModuleFiles(listId);
    if (result.ok) {
      setUsage({ used: result.data.usedBytes, quota: result.data.quotaBytes, pdfMax: result.data.pdfMaxBytes });
      setStored(result.data.items);
    }
  }, [client, listId]);
  useEffect(() => void loadUsage(), [loadUsage]);

  const setUpload = (key: string, patch: Partial<Upload>) => setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...patch } : u)));
  const start = async (picked: File[]) => {
    for (const file of picked) {
      const key = `${file.name}:${Date.now()}:${Math.random()}`;
      const problem = moduleFileProblem(file, usage?.pdfMax);
      setUploads((list) => [...list, { key, name: file.name, sent: 0, total: file.size, ...(problem ? { error: problem } : {}) }]);
      if (problem) continue;
      const result = await uploadModuleFile(client, listId, file, { csrfToken: readCsrfCookie(), onProgress: (sent) => setUpload(key, { sent }) });
      if (result.ok) {
        onAdd(moduleFileFromUpload(result.data.file));
        setUploads((list) => list.filter((u) => u.key !== key));
      } else {
        setUpload(key, { error: uploadError(result.error, result.details) });
      }
    }
    void loadUsage();
  };
  const onDrop = (e: DragEvent) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    setDragOver(false);
    void start([...e.dataTransfer.files]);
  };

  // Maps being drawn: checked every few seconds; a finished one joins the module (unsaved, like an upload).
  useEffect(() => {
    if (!drawing.some((j) => j.status === "queued" || j.status === "running")) return;
    const timer = setInterval(async () => {
      for (const job of drawing.filter((j) => j.status === "queued" || j.status === "running")) {
        const result = await client.getModuleMapJob(listId, job.id);
        if (!result.ok) continue;
        const next = result.data.job;
        if (next.status === "done" && next.file) {
          onAddRef.current({ ...moduleFileFromUpload(next.file), kind: "map", title: next.title, gridSize: mapGridSize(next.file.width ?? 0, next.squares) });
          setDrawing((list) => list.filter((j) => j.id !== job.id));
          void loadUsage();
        } else {
          setDrawing((list) => list.map((j) => (j.id === job.id ? next : j)));
        }
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [drawing, client, listId, loadUsage]);

  const listed = new Set(files.flatMap((f) => [f.id, ...(f.playerFileId ? [f.playerFileId] : [])]));
  const notIn = stored.filter((f) => !listed.has(f.id) && !drawing.some((j) => j.file?.id === f.id));
  const images = files.filter((f) => f.kind === "image" || f.kind === "map");
  const playerOf = (id: string) => files.find((f) => f.playerFileId === id);

  return (
    <div className="module-files">
      <div
        className={`module-files-drop${dragOver ? " drop-target" : ""}`}
        onDragOver={(e) => {
          if (![...e.dataTransfer.types].includes("Files")) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <p>
          Drop the module&apos;s PDF, maps and pictures here, or{" "}
          <button type="button" className="link-button" onClick={() => input.current?.click()}>choose files</button>.
        </p>
        <p className="muted">PDFs up to {formatBytes(usage?.pdfMax ?? MODULE_FILE_TYPES["application/pdf"].maxBytes)}; PNG, JPEG or WebP pictures up to 50 MB. They join the module when you save.{usage ? ` Using ${formatBytes(usage.used)} of ${formatBytes(usage.quota)}.` : ""}</p>
        {isAdmin ? <p><button type="button" className="ghost small" onClick={() => setAskMap(true)}>Generate a map with AI…</button></p> : null}
        <input
          ref={input}
          type="file"
          multiple
          accept={MODULE_FILE_ACCEPT}
          hidden
          onChange={(e) => {
            const picked = [...(e.target.files ?? [])];
            e.target.value = "";
            void start(picked);
          }}
        />
      </div>

      {uploads.map((u) => (
        <div key={u.key} className={`module-file-upload${u.error ? " error" : ""}`}>
          <span>{u.name}</span>
          {u.error ? (
            <>
              <span>{u.error}</span>
              <button type="button" className="ghost icon-button" aria-label={`Dismiss ${u.name}`} onClick={() => setUploads((list) => list.filter((x) => x.key !== u.key))}>×</button>
            </>
          ) : (
            <progress max={u.total} value={u.sent} aria-label={`Uploading ${u.name}`} />
          )}
        </div>
      ))}

      {drawing.map((job) => (
        <div key={job.id} className={`module-file-upload${job.status === "failed" ? " error" : ""}`}>
          <span>🗺 {job.title}</span>
          {job.status === "failed" ? (
            <>
              <span>{job.error ?? "Couldn't draw it."}</span>
              <button type="button" className="ghost icon-button" aria-label={`Dismiss ${job.title}`} onClick={() => setDrawing((list) => list.filter((j) => j.id !== job.id))}>×</button>
            </>
          ) : (
            <span className="muted">{job.status === "queued" ? "Waiting for the image worker…" : "Drawing (usually a few minutes)…"}</span>
          )}
        </div>
      ))}

      {notIn.length ? (
        <div className="module-files-loose">
          <p className="muted">Uploaded but not in the module (cleared a day after upload unless added):</p>
          {notIn.map((f) => (
            <div key={f.id} className="module-file-upload">
              <span>{f.name}</span>
              <small className="muted">{formatBytes(f.bytes)}</small>
              <button type="button" className="ghost small" onClick={() => onAdd(moduleFileFromUpload(f))}>Add</button>
            </div>
          ))}
        </div>
      ) : null}

      {keyOf && files.some((f) => f.id === keyOf) ? (
        <MapKeyDialog client={client} listId={listId} map={files.find((f) => f.id === keyOf)!} sections={sections} onChange={(pins) => onChange(keyOf, { pins: pins.length ? pins : undefined })} onClose={() => setKeyOf(null)} />
      ) : null}

      {askMap ? (
        <MapRequestDialog
          onClose={() => setAskMap(false)}
          onSubmit={async (request) => {
            const result = await client.startModuleMapJob(listId, request, readCsrfCookie());
            if (!result.ok) return uploadError(result.error, result.details);
            setDrawing((list) => [...list, result.data.job]);
            setAskMap(false);
            return null;
          }}
        />
      ) : null}

      {files.map((file) => {
        const usedAsPlayers = playerOf(file.id);
        return (
          <div key={file.id} className="module-file">
            <div className="story-row">
              <span className="module-file-icon" aria-hidden="true">{fileIcon(file)}</span>
              <input value={file.title ?? ""} maxLength={120} placeholder={file.name} aria-label={`${file.name} title`} onChange={(e) => onChange(file.id, { title: e.target.value || undefined })} />
              {file.kind === "pdf" || file.kind === "font" ? (
                <span className="tag-chip">{MODULE_FILE_KIND_LABEL[file.kind]}</span>
              ) : (
                <select value={file.kind} aria-label={`What ${moduleFileTitle(file)} is`} onChange={(e) => onChange(file.id, e.target.value === "map" ? { kind: "map", gridSize: file.gridSize ?? MODULE_GRID_DEFAULT } : { kind: "image", gridSize: undefined, playerFileId: undefined })}>
                  <option value="image">Picture</option>
                  <option value="map">Map</option>
                </select>
              )}
              {file.ai ? <AiTag /> : null}
              {mapKey && file.kind === "map" ? <button type="button" className="ghost small" onClick={() => setKeyOf(file.id)}>Map key{file.pins?.length ? ` (${file.pins.length})` : ""}…</button> : null}
              {file.kind === "pdf" && onImport ? <button type="button" className="ghost small" onClick={() => onImport(file)} title="Turn parts of it into sections, read-aloud text, NPCs, handouts, tables and pictures">Import from it…</button> : null}
              <button type="button" className="ghost small" onClick={() => void open(file)}>Open</button>
              <button type="button" className="ghost icon-button" aria-label={`Remove ${moduleFileTitle(file)}`} title="Remove from the module" onClick={() => onRemove(file.id)}>×</button>
            </div>
            <p className="muted story-hint">
              {file.name} · {formatBytes(file.bytes)}
              {file.width ? ` · ${file.width} × ${file.height} px` : ""}
              {usedAsPlayers ? ` · the players' version of ${moduleFileTitle(usedAsPlayers)}` : ""}
            </p>
            {file.kind === "map" ? (
              <div className="story-row module-file-map">
                <label className="inline">
                  Grid square
                  <input type="number" min={10} max={1000} value={file.gridSize ?? MODULE_GRID_DEFAULT} aria-label={`${moduleFileTitle(file)}: pixels a grid square`} onChange={(e) => onChange(file.id, { gridSize: Math.max(10, Math.min(1000, Math.round(Number(e.target.value)) || MODULE_GRID_DEFAULT)) })} />
                  px
                </label>
                {file.width && file.gridSize ? <span className="muted">{Math.round(file.width / file.gridSize)} × {Math.round((file.height ?? 0) / file.gridSize)} squares</span> : null}
                <select value={file.playerFileId ?? ""} aria-label={`${moduleFileTitle(file)}: players' version`} onChange={(e) => onChange(file.id, { playerFileId: e.target.value || undefined })}>
                  <option value="">Players see this map</option>
                  {images.filter((f) => f.id !== file.id).map((f) => <option key={f.id} value={f.id}>Players see: {moduleFileTitle(f)}</option>)}
                </select>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function uploadError(error: string, details: unknown): string {
  const d = (details ?? {}) as { message?: string; maxBytes?: number; quotaBytes?: number; max?: number };
  if (error === "quota_exceeded") return `That would go over your ${formatBytes(d.quotaBytes ?? 0)} of storage.`;
  if (error === "file_too_large") return `Too large (up to ${formatBytes(d.maxBytes ?? 0)}).`;
  if (error === "too_many_files") return `A module can hold ${d.max ?? 200} files.`;
  if (error === "rate_limited") return "That's a lot of uploading: wait a while and try again.";
  return d.message ?? `Couldn't upload it (${error}).`;
}

/** Admins: describe a battle map for the image worker to draw. */
function MapRequestDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (request: { description: string; title?: string; squares: number; aspect: ModuleMapAspect }) => Promise<string | null> }) {
  const [description, setDescription] = useState("");
  const [title, setTitle] = useState("");
  const [squares, setSquares] = useState(20);
  const [aspect, setAspect] = useState<ModuleMapAspect>("landscape");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title="Generate a map with AI" onClose={onClose} closeDisabled={busy}>
      <form
        className="homebrew-fields"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!description.trim()) return setError("Describe the place to map.");
          setBusy(true);
          setError(await onSubmit({ description: description.trim(), ...(title.trim() ? { title: title.trim() } : {}), squares, aspect }));
          setBusy(false);
        }}
      >
        <label className="homebrew-field wide">
          <span>The place</span>
          <textarea rows={4} maxLength={2000} value={description} data-autofocus placeholder="A smugglers' dock on a rusting station ring: stacked cargo crates, a loading crane, a customs booth, an airlock at the north end." onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label className="homebrew-field">
          <span>Title</span>
          <input value={title} maxLength={120} placeholder="Dock 9" onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="homebrew-field">
          <span>Squares across</span>
          <input type="number" min={5} max={60} value={squares} onChange={(e) => setSquares(Math.max(5, Math.min(60, Math.round(Number(e.target.value)) || 20)))} />
        </label>
        <label className="homebrew-field">
          <span>Shape</span>
          <select value={aspect} onChange={(e) => setAspect(e.target.value as ModuleMapAspect)}>
            <option value="landscape">Landscape</option>
            <option value="square">Square</option>
            <option value="portrait">Portrait</option>
          </select>
        </label>
        <p className="muted wide">A top-down battle map in the house style, without grid lines (Owlbear draws the grid), sized so a square is 1.5 m. It uses the plan&apos;s image quota and joins the module as a map when it&apos;s done. A module with AI-drawn maps can&apos;t be marked &ldquo;Made without AI&rdquo;.</p>
        {error ? <p className="error wide">{error}</p> : null}
        <div className="inline wide">
          <button type="submit" className="primary" disabled={busy}>{busy ? "Queuing…" : "Generate"}</button>
          <button type="button" className="ghost" disabled={busy} onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}

/** Others' modules: the files, each with Open. */
export function ModuleFilesView({ client, listId, files, sections, mapKey }: { client: PlatformClient; listId: string; files: ModuleFile[]; sections: Array<Pick<ModuleSection, "id" | "title">>; mapKey: boolean }) {
  const open = useOpenModuleFile(client, listId);
  const [keyOf, setKeyOf] = useState<ModuleFile | null>(null);
  if (!files.length) return null;
  return (
    <ul className="module-items">
      {files.map((file) => (
        <li key={file.id} className="module-item">
          <FileLabel file={file} /> <small className="muted">{formatBytes(file.bytes)}</small>
          {mapKey && file.pins?.length ? <button type="button" className="ghost small" onClick={() => setKeyOf(file)}>Map key ({file.pins.length})</button> : null}
          <button type="button" className="ghost small" onClick={() => void open(file)}>Open</button>
        </li>
      ))}
      {keyOf ? <MapKeyDialog client={client} listId={listId} map={keyOf} sections={sections} onClose={() => setKeyOf(null)} /> : null}
    </ul>
  );
}
