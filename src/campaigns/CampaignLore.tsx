// Lore: people, places, things and rumours the campaign keeps, each linked from any campaign text
// as [[Name]] (or [[Name|other words]]). Shown ones: players see them.
import { CAMPAIGN_LIMITS, newCampaignItemId, type CampaignLore } from "@whisperspace/sdk/platform-client";
import { MoveButtons, moveItem } from "../ui/MoveButtons";
import { LoreText } from "./LoreText";

export function LoreEditor({ lore, missing, onChange }: { lore: CampaignLore[]; missing: string[]; onChange: (l: CampaignLore[]) => void }) {
  const patch = (id: string, p: Partial<CampaignLore>) => onChange(lore.map((l) => (l.id === id ? { ...l, ...p } : l)));
  const add = (name: string) => onChange([...lore, { id: newCampaignItemId(), name, shown: false }]);
  return (
    <div className="stack">
      {missing.length ? (
        <div className="inline wrap card-inset">
          <span className="muted">Linked but not written yet:</span>
          {missing.map((name) => (
            <button key={name} type="button" className="ghost small" disabled={lore.length >= CAMPAIGN_LIMITS.lore} onClick={() => add(name)}>
              + {name}
            </button>
          ))}
        </div>
      ) : null}
      {lore.map((l, i) => (
        <div key={l.id} className="campaign-row card-inset">
          <div className="story-row">
            <input value={l.name} maxLength={120} aria-label="Name" onChange={(e) => patch(l.id, { name: e.target.value })} />
            <MoveButtons label={l.name} index={i} count={lore.length} onMove={(to) => onChange(moveItem(lore, i, to))} />
            <label className="inline-check" title="Players see it">
              <input type="checkbox" checked={l.shown} onChange={(e) => patch(l.id, { shown: e.target.checked })} /> Shown
            </label>
            <button type="button" className="ghost icon-button" aria-label={`Remove ${l.name}`} onClick={() => onChange(lore.filter((x) => x.id !== l.id))}>×</button>
          </div>
          <textarea value={l.text ?? ""} maxLength={CAMPAIGN_LIMITS.text} rows={3} placeholder="What the crew knows (or what's true, if it isn't shown)" onChange={(e) => patch(l.id, { text: e.target.value || undefined })} />
        </div>
      ))}
      <div className="inline wrap">
        <button type="button" className="ghost" disabled={lore.length >= CAMPAIGN_LIMITS.lore} onClick={() => add("New entry")}>Add an entry</button>
        <small className="muted">Link one from any text here (quests, the log, factions, notes, journals) with [[Name]], or [[Name|other words]].</small>
      </div>
    </div>
  );
}

export function LoreView({ lore }: { lore: CampaignLore[] }) {
  if (!lore.length) return <p className="muted">Nothing yet.</p>;
  return (
    <dl className="campaign-lore">
      {lore.map((l) => (
        <div key={l.id}>
          <dt>{l.name}</dt>
          <dd>{l.text ? <LoreText text={l.text} /> : <span className="muted">Nothing written yet.</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
