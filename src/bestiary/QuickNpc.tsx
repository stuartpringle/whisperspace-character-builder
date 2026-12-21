import { useMemo, useState } from "react";
import {
  NPC_TEMPLATES,
  NPC_TIERS,
  NPC_TIER_RULES,
  npcFromStatBlockText,
  npcFromTemplate,
  npcToStatBlockText,
  type NpcGearData,
  type NpcRecordV1,
  type NpcRuleTables,
  type NpcTier,
} from "@whisperspace/sdk";
import { Modal } from "../ui/Modal";
import { useGuardedClose } from "../ui/useGuardedClose";

// Quick ways into the NPC editor (sdk npcTemplates / npcStatBlock): a role at a tier, or a pasted
// stat block in the rulebook's layout. Both open the editor filled in and unsaved. And the other
// way: an NPC's stat block as text to copy.

/** New NPC ▾ → From a template…: pick a role and tier, then fine-tune it in the editor. */
export function TemplateDialog(props: { tables: NpcRuleTables | null; gear: NpcGearData; onPick: (npc: NpcRecordV1) => void; onClose: () => void }) {
  const [templateId, setTemplateId] = useState(NPC_TEMPLATES[0].id);
  const [tier, setTier] = useState<NpcTier>(2);
  const [name, setName] = useState("");
  const template = NPC_TEMPLATES.find((t) => t.id === templateId) ?? NPC_TEMPLATES[0];
  return (
    <Modal title="New NPC from a template" onClose={props.onClose}>
      <p className="muted">Pick a role and a tier: Competencies, gear, a Special and Tactics are filled in by the NPC chapter&apos;s rules. You can change anything before saving.</p>
      <div className="quick-npc-roles" role="radiogroup" aria-label="Role">
        {NPC_TEMPLATES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={t.id === templateId} className={`quick-npc-role${t.id === templateId ? " selected" : ""}`} onClick={() => setTemplateId(t.id)}>
            <strong>{t.name}</strong>
            <small className="muted">{t.summary}</small>
          </button>
        ))}
      </div>
      <div className="homebrew-fields">
        <label className="homebrew-field">
          <span>Tier</span>
          <select value={tier} onChange={(e) => setTier(Number(e.target.value) as NpcTier)}>
            {NPC_TIERS.map((t) => (
              <option key={t} value={t}>{t}: {NPC_TIER_RULES[t].typical}</option>
            ))}
          </select>
        </label>
        <label className="homebrew-field">
          <span>Name</span>
          <input value={name} maxLength={120} placeholder={template.name} onChange={(e) => setName(e.target.value)} />
        </label>
      </div>
      {!props.tables ? <p className="muted">Loading the NPC rules…</p> : null}
      <div className="inline wrap dialog-actions">
        <button type="button" className="ghost" onClick={props.onClose}>Cancel</button>
        <button type="button" className="primary" disabled={!props.tables} onClick={() => props.tables && props.onPick(npcFromTemplate(template, tier, { tables: props.tables, gear: props.gear, name }))}>
          Open in the editor
        </button>
      </div>
    </Modal>
  );
}

const PASTE_EXAMPLE = `Station Security Guard
Tier: 1
Type/Faction: Human, Station Security
Wounds: 3L / 1M
Competencies:
- Ranged +2
- Reflex +1
Attacks:
- Shotgun
Armour:
- Flak Jacket
Special:
- Opening Strike — +1 Bonus Die to first attack during combat
Tactics:
- Defensive — Holds position behind cover.`;

/** New NPC ▾ → Paste a stat block…: text in the rulebook's layout, read into the editor. */
export function PasteStatBlockDialog(props: { gear: NpcGearData; onPick: (npc: NpcRecordV1) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const parsed = useMemo(() => (text.trim() ? npcFromStatBlockText(text, { gear: props.gear }) : null), [text, props.gear]);
  const close = useGuardedClose(text.trim() !== "", props.onClose);
  return (
    <Modal title="New NPC from a stat block" onClose={() => void close()}>
      <p className="muted">Paste a stat block laid out like the rulebook&apos;s (Name, Tier, Type/Faction, Wounds, Competencies, Attacks, Armour, Specials, Tactics). Published weapons and armour are matched by name.</p>
      <textarea data-autofocus className="stat-block-text" rows={14} value={text} placeholder={PASTE_EXAMPLE} aria-label="Stat block" onChange={(e) => setText(e.target.value)} />
      {parsed ? (
        <p className="muted">
          Read: <strong>{parsed.record.name}</strong>, tier {parsed.record.tier}, {Object.keys(parsed.record.competencies).length} Competencies, {parsed.record.attacks?.length ?? 0} attacks, {parsed.record.armour?.length ?? 0} armour, {parsed.record.specials?.length ?? 0} Specials.
        </p>
      ) : null}
      {parsed?.warnings.length ? (
        <ul className="npc-error quick-npc-warnings">
          {parsed.warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      ) : null}
      <div className="inline wrap dialog-actions">
        <button type="button" className="ghost" onClick={() => void close()}>Cancel</button>
        <button type="button" className="primary" disabled={!parsed} onClick={() => parsed && props.onPick(parsed.record)}>Open in the editor</button>
      </div>
    </Modal>
  );
}

/** ⋯ → Copy as text: the stat block in the rulebook's layout. */
export function StatBlockTextDialog(props: { npc: NpcRecordV1; gear: NpcGearData; onClose: () => void }) {
  const text = useMemo(() => npcToStatBlockText(props.npc, props.gear), [props.npc, props.gear]);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Modal title={`${props.npc.name}: stat block as text`} onClose={props.onClose}>
      <textarea className="stat-block-text" rows={18} readOnly value={text} aria-label="Stat block text" onFocus={(e) => e.currentTarget.select()} />
      <div className="inline wrap dialog-actions">
        {copied ? <span className="muted">Copied.</span> : null}
        <button type="button" className="ghost" onClick={props.onClose}>Close</button>
        <button type="button" className="primary" onClick={() => void copy()}>Copy</button>
      </div>
    </Modal>
  );
}
