// Lore: people, places, things and rumours a campaign or a module keeps, each linked from any of its text
// as [[Name]] (or [[Name|other words]]).
import { LORE_MAX, LORE_NAME_MAX, LORE_TEXT_MAX, newModuleId, type LoreEntry } from "@whisperspace/sdk/platform-client";
import { MoveButtons, moveItem } from "../ui/MoveButtons";
import { LoreText } from "./LoreText";

export function LoreEditor({ lore, missing, onChange, shown, placeholder, where }: {
  lore: LoreEntry[];
  /** Names linked from the text that have no entry. */
  missing: string[];
  onChange: (lore: LoreEntry[]) => void;
  /** The tick that lets players read an entry. */
  shown: { label: string; hint: string };
  placeholder: string;
  /** Which text links work in. */
  where: string;
}) {
  const patch = (id: string, p: Partial<LoreEntry>) => onChange(lore.map((l) => (l.id === id ? { ...l, ...p } : l)));
  const add = (name: string) => onChange([...lore, { id: newModuleId(), name, shown: false }]);
  const full = lore.length >= LORE_MAX;
  return (
    <div className="stack">
      {missing.length ? (
        <div className="inline wrap card-inset">
          <span className="muted">Linked but not written yet:</span>
          {missing.map((name) => (
            <button key={name} type="button" className="ghost small" disabled={full} onClick={() => add(name)}>
              + {name}
            </button>
          ))}
        </div>
      ) : null}
      {lore.map((l, i) => (
        <div key={l.id} className="campaign-row card-inset">
          <div className="story-row">
            <input value={l.name} maxLength={LORE_NAME_MAX} aria-label="Name" onChange={(e) => patch(l.id, { name: e.target.value })} />
            <MoveButtons label={l.name} index={i} count={lore.length} onMove={(to) => onChange(moveItem(lore, i, to))} />
            <label className="inline-check" title={shown.hint}>
              <input type="checkbox" checked={l.shown} onChange={(e) => patch(l.id, { shown: e.target.checked })} /> {shown.label}
            </label>
            <button type="button" className="ghost icon-button" aria-label={`Remove ${l.name}`} onClick={() => onChange(lore.filter((x) => x.id !== l.id))}>×</button>
          </div>
          <textarea value={l.text ?? ""} maxLength={LORE_TEXT_MAX} rows={3} aria-label={`About ${l.name}`} placeholder={placeholder} onChange={(e) => patch(l.id, { text: e.target.value || undefined })} />
        </div>
      ))}
      <div className="inline wrap">
        <button type="button" className="ghost" disabled={full} onClick={() => add("New entry")}>Add an entry</button>
        <small className="muted">Link one from {where} with [[Name]], or [[Name|other words]].</small>
      </div>
    </div>
  );
}

export function LoreView({ lore, mark, action }: { lore: LoreEntry[]; /** A chip on an entry. */ mark?: (entry: LoreEntry) => string | null; action?: (entry: LoreEntry) => React.ReactNode }) {
  if (!lore.length) return <p className="muted">Nothing yet.</p>;
  return (
    <dl className="campaign-lore">
      {lore.map((l) => (
        <div key={l.id}>
          <dt>{l.name}{mark?.(l) ? <> <span className="tag-chip">{mark(l)}</span></> : null}{action ? <> {action(l)}</> : null}</dt>
          <dd>{l.text ? <LoreText text={l.text} /> : <span className="muted">Nothing written yet.</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
