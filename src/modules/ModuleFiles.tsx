// A module's files (the PDF, maps, pictures): upload and describe them in the editor, open them from
// the editor and the view. Uploads are stored straight away; a file joins the module when it's saved
// (the save bar), and files left out are cleared from the server a day later. Files are only ever
// opened through short-lived signed links from the API.
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import {
  MODULE_FILE_ACCEPT,
  MODULE_FILE_KIND_LABEL,
  MODULE_GRID_DEFAULT,
  formatBytes,
  moduleFileFromUpload,
  moduleFileProblem,
  moduleFileTitle,
  uploadModuleFile,
  type ModuleFile,
  type PlatformClient,
} from "@whisperspace/sdk/platform-client";
import { readCsrfCookie } from "../platform/characterApi";
import { alertDialog } from "../ui/dialogs";

/** Opens one of a module's files in a new tab, through a fresh signed link. */
export function useOpenModuleFile(client: PlatformClient, listId: string) {
  return useCallback(
    async (file: ModuleFile) => {
      // Opened before the request so the browser doesn't treat it as an unasked-for popup.
      const tab = window.open("", "_blank");
      const result = await client.getModuleFileLink(listId, file.id);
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

const fileIcon = (file: Pick<ModuleFile, "kind">) => (file.kind === "pdf" ? "📄" : file.kind === "map" ? "🗺" : "🖼");

/** A file as one line: icon, title, kind. */
export function FileLabel({ file }: { file: ModuleFile | undefined }) {
  if (!file) return <span className="muted">(a file no longer in the module)</span>;
  return (
    <>
      <span aria-hidden="true">{fileIcon(file)}</span> <span className="tag-chip">{MODULE_FILE_KIND_LABEL[file.kind]}</span> {moduleFileTitle(file)}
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
}: {
  client: PlatformClient;
  listId: string;
  files: ModuleFile[];
  onAdd: (file: ModuleFile) => void;
  onChange: (fileId: string, patch: Partial<ModuleFile>) => void;
  onRemove: (fileId: string) => void;
}) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const open = useOpenModuleFile(client, listId);

  const loadUsage = useCallback(async () => {
    const result = await client.listModuleFiles(listId);
    if (result.ok) setUsage({ used: result.data.usedBytes, quota: result.data.quotaBytes });
  }, [client, listId]);
  useEffect(() => void loadUsage(), [loadUsage]);

  const setUpload = (key: string, patch: Partial<Upload>) => setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...patch } : u)));
  const start = async (picked: File[]) => {
    for (const file of picked) {
      const key = `${file.name}:${Date.now()}:${Math.random()}`;
      const problem = moduleFileProblem(file);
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

  const images = files.filter((f) => f.kind !== "pdf");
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
        <p className="muted">PDFs up to 300 MB; PNG, JPEG or WebP pictures up to 50 MB. They join the module when you save.{usage ? ` Using ${formatBytes(usage.used)} of ${formatBytes(usage.quota)}.` : ""}</p>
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

      {files.map((file) => {
        const usedAsPlayers = playerOf(file.id);
        return (
          <div key={file.id} className="module-file">
            <div className="story-row">
              <span className="module-file-icon" aria-hidden="true">{fileIcon(file)}</span>
              <input value={file.title ?? ""} maxLength={120} placeholder={file.name} aria-label={`${file.name} title`} onChange={(e) => onChange(file.id, { title: e.target.value || undefined })} />
              {file.kind === "pdf" ? (
                <span className="tag-chip">PDF</span>
              ) : (
                <select value={file.kind} aria-label={`What ${moduleFileTitle(file)} is`} onChange={(e) => onChange(file.id, e.target.value === "map" ? { kind: "map", gridSize: file.gridSize ?? MODULE_GRID_DEFAULT } : { kind: "image", gridSize: undefined, playerFileId: undefined })}>
                  <option value="image">Picture</option>
                  <option value="map">Map</option>
                </select>
              )}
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

/** Others' modules: the files, each with Open. */
export function ModuleFilesView({ client, listId, files }: { client: PlatformClient; listId: string; files: ModuleFile[] }) {
  const open = useOpenModuleFile(client, listId);
  if (!files.length) return null;
  return (
    <ul className="module-items">
      {files.map((file) => (
        <li key={file.id} className="module-item">
          <FileLabel file={file} /> <small className="muted">{formatBytes(file.bytes)}</small>
          <button type="button" className="ghost small" onClick={() => void open(file)}>Open</button>
        </li>
      ))}
    </ul>
  );
}
