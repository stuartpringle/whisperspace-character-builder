// A module section's blocks, in order: GM notes, read-aloud text, clues (with the "paths" tool),
// the NPCs, encounters, handouts and tables it uses, and the module's files (maps, the PDF). The editor gives every block the same controls
// (move up, move down, remove); the view shows them read-only for others' modules.
import type { ReactNode } from "react";
import { MODULE_PICTURE_DISPLAY_LABEL, isModuleImage, moduleFileTitle, newModuleId, type ModuleBlock, type ModuleFile, type ModuleMemberRef, type ModulePictureDisplay, type ModuleSection } from "@whisperspace/sdk/platform-client";
import { HandoutText } from "../catalog/HandoutText";
import { FileLabel } from "./ModuleFiles";
import { LoreText } from "../lore/LoreText";
import { MoveButtons } from "../ui/MoveButtons";

const BLOCK_LABEL: Record<ModuleBlock["type"], string> = { text: "Notes", readAloud: "Read aloud", clue: "Clue", member: "Content", file: "File" };
const titleOf = (sections: ModuleSection[], id?: string) => sections.find((s) => s.id === id)?.title ?? "";

const isPicture = (file: ModuleFile | undefined) => !!file && isModuleImage(file.mime);

/** Whether a block shows: clues only with the paths tool (hidden ones are kept). */
export const blockShown = (block: ModuleBlock, paths: boolean) => block.type !== "clue" || paths;

export function SectionBlocksEditor({
  section,
  sections,
  paths,
  onChange,
  member,
  onAddContent,
  files,
  onOpenFile,
}: {
  section: ModuleSection;
  sections: ModuleSection[];
  /** The "paths" tool is on: clues show and can be added. */
  paths: boolean;
  onChange: (blocks: ModuleBlock[]) => void;
  /** A member block's row content (chip, link, drag handle): the editor owns members. */
  member: (ref: ModuleMemberRef, block: ModuleBlock) => ReactNode;
  onAddContent: () => void;
  /** The module's files, for file blocks. */
  files: ModuleFile[];
  onOpenFile: (file: ModuleFile) => void;
}) {
  const blocks = section.blocks;
  const shown = blocks.map((b, i) => ({ b, i })).filter(({ b }) => blockShown(b, paths));
  const others = sections.filter((s) => s.id !== section.id);
  const set = (i: number, patch: Partial<ModuleBlock>) => onChange(blocks.map((b, j) => (j === i ? ({ ...b, ...patch } as ModuleBlock) : b)));
  const remove = (i: number) => onChange(blocks.filter((_, j) => j !== i));
  // Moves past hidden blocks, so ↑/↓ always moves a visible step.
  const move = (k: number, by: -1 | 1) => {
    const from = shown[k].i;
    const to = shown[k + by]?.i;
    if (to === undefined) return;
    const next = [...blocks];
    [next[from], next[to]] = [next[to], next[from]];
    onChange(next);
  };
  const add = (block: ModuleBlock) => onChange([...blocks, block]);
  const label = (b: ModuleBlock, k: number) => `${section.title}: ${BLOCK_LABEL[b.type].toLowerCase()} (block ${k + 1})`;

  return (
    <div className="section-blocks">
      {shown.map(({ b, i }, k) => (
        <div key={b.id} className={`section-block block-${b.type}`}>
          <div className="section-block-body">
            {b.type === "text" ? (
              <textarea rows={3} maxLength={4000} value={b.text} placeholder="Notes for the GM: what happens, where things are." aria-label={label(b, k)} onChange={(e) => set(i, { text: e.target.value })} />
            ) : b.type === "readAloud" ? (
              <textarea className="read-aloud-input" rows={2} maxLength={4000} value={b.text} placeholder="Read aloud: what the players see and hear. *italic* and **bold** work, as in handouts." aria-label={label(b, k)} onChange={(e) => set(i, { text: e.target.value })} />
            ) : b.type === "clue" ? (
              <div className="story-row">
                <span className="tag-chip">Clue</span>
                <input value={b.text} maxLength={1000} placeholder="What the players can find here" aria-label={label(b, k)} onChange={(e) => set(i, { text: e.target.value })} />
                <select value={b.to ?? ""} aria-label={`${label(b, k)} points to`} onChange={(e) => set(i, { to: e.target.value || undefined })}>
                  <option value="">Points nowhere in particular</option>
                  {others.map((s) => <option key={s.id} value={s.id}>→ {s.title}</option>)}
                </select>
              </div>
            ) : b.type === "file" ? (
              <div className="story-row">
                <FileRow file={files.find((f) => f.id === b.fileId)} onOpen={onOpenFile} />
                {isPicture(files.find((f) => f.id === b.fileId)) ? (
                  <select value={b.display ?? "inline"} aria-label={`${label(b, k)}: how it prints`} title="How it prints in the PDF" onChange={(e) => set(i, { display: e.target.value === "inline" ? undefined : (e.target.value as ModulePictureDisplay) })}>
                    {(Object.keys(MODULE_PICTURE_DISPLAY_LABEL) as Array<keyof typeof MODULE_PICTURE_DISPLAY_LABEL>).map((d) => <option key={d} value={d}>Prints: {MODULE_PICTURE_DISPLAY_LABEL[d].toLowerCase()}</option>)}
                  </select>
                ) : null}
              </div>
            ) : (
              member(b.member, b)
            )}
          </div>
          <div className="section-block-controls">
            <MoveButtons label={label(b, k)} index={k} count={shown.length} onMove={(to) => move(k, to > k ? 1 : -1)} />
            <button type="button" className="ghost icon-button" aria-label={`Remove ${label(b, k)}`} title={b.type === "member" ? "Take it out of this section" : "Remove"} onClick={() => remove(i)}>×</button>
          </div>
        </div>
      ))}
      <div className="inline wrap section-block-add">
        <button type="button" className="ghost small" onClick={() => add({ id: newModuleId(), type: "readAloud", text: "" })}>+ Read aloud</button>
        <button type="button" className="ghost small" onClick={() => add({ id: newModuleId(), type: "text", text: "" })}>+ Notes</button>
        {paths ? <button type="button" className="ghost small" onClick={() => add({ id: newModuleId(), type: "clue", text: "" })}>+ Clue</button> : null}
        <button type="button" className="ghost small" onClick={onAddContent}>+ NPCs, encounters, handouts…</button>
        {files.length ? (
          <select
            className="small"
            value=""
            aria-label={`Add one of the module's files to ${section.title}`}
            onChange={(e) => e.target.value && add({ id: newModuleId(), type: "file", fileId: e.target.value })}
          >
            <option value="">+ Map or file…</option>
            {files.filter((f) => f.kind !== "font" && !blocks.some((b) => b.type === "file" && b.fileId === f.id)).map((f) => <option key={f.id} value={f.id}>{moduleFileTitle(f)}</option>)}
          </select>
        ) : null}
      </div>
    </div>
  );
}

/** A section's blocks, read-only. */
export function SectionBlocksView({ section, sections, paths, member, files, onOpenFile }: { section: ModuleSection; sections: ModuleSection[]; paths: boolean; member: (ref: ModuleMemberRef) => ReactNode; files: ModuleFile[]; onOpenFile: (file: ModuleFile) => void }) {
  return (
    <div className="section-blocks">
      {section.blocks.filter((b) => blockShown(b, paths)).map((b) =>
        b.type === "readAloud" ? (
          <blockquote key={b.id} className="read-aloud" aria-label="Read aloud"><HandoutText text={b.text} /></blockquote>
        ) : b.type === "text" ? (
          <LoreText key={b.id} text={b.text} className="module-notes" />
        ) : b.type === "clue" ? (
          <div key={b.id} className="module-item"><span className="tag-chip">Clue</span> <LoreText text={b.text} as="span" className="" />{b.to ? <span className="muted"> → {titleOf(sections, b.to)}</span> : null}</div>
        ) : b.type === "file" ? (
          <div key={b.id} className="module-item"><FileRow file={files.find((f) => f.id === b.fileId)} onOpen={onOpenFile} /></div>
        ) : (
          <MemberRow key={b.id} node={member(b.member)} />
        )
      )}
    </div>
  );
}

const MemberRow = ({ node }: { node: ReactNode }) => (node ? <div className="module-item">{node}</div> : null);

const FileRow = ({ file, onOpen }: { file: ModuleFile | undefined; onOpen: (file: ModuleFile) => void }) => (
  <span className="inline wrap">
    <FileLabel file={file} />
    {file ? <button type="button" className="ghost small" onClick={() => onOpen(file)}>Open</button> : null}
  </span>
);
