import { cloneElement, isValidElement, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import {
  NPC_COMPETENCY_IDS,
  NPC_COMPETENCY_LABELS,
  NPC_NATURAL_ATTACK_OPTIONS,
  NPC_SPECIAL_KIND_TABLE,
  NPC_TIERS,
  NPC_TIER_RULES,
  NPC_TYPES,
  NPC_TYPE_LABELS,
  buildNpcImagePrompt,
  buildNpcNaturalAttack,
  npcExpectedCompetencyRatings,
  npcSpecialSlotsUsed,
  validateNpcRecordV1,
  type NpcArmour,
  type NpcAttack,
  type NpcCompetencyId,
  type NpcEnvelope,
  type NpcMeta,
  type NpcNaturalAttackKind,
  type NpcRecordV1,
  type NpcRuleTables,
  type NpcSpecial,
  type NpcSpecialKind,
  type NpcTier,
  type NpcType,
  type NpcVisibility,
  NPC_RANGES,
  formatNpcArmour,
  formatNpcAttack,
  resolveNpcArmour,
  resolveNpcAttack,
  type NpcGearData,
  NANOMANCY_EFFECTS,
  NANOMANCY_FIELDS,
  nanomancyFieldLabel,
  nanomancyNpcSpecial,
  withNpcNanomancy,
  EMPATH_PATHS,
  EMPATHIC_ABILITIES,
  empathPathLabel,
  empathyNpcSpecial,
  withNpcEmpathy,
  type EmpathPath,
  type NanomancyField,
} from "@whisperspace/sdk";
import { csrfToken, describeNpcError, withDisplayName, type PlatformClient } from "./client";
import { canBeWhisperTouched, cleanNpc, isUntouchedIntegrationDraft, npcFingerprint, npcSavedFields } from "./draft";
import { NpcStatBlock } from "./StatBlock";
import { Menu } from "../ui/Menu";
import { Stepper } from "../ui/Stepper";
import { HouseStyleEditor, describeImageJob, useNpcAiImages } from "./AiImages";
import { confirmLeave } from "../ui/leaveGuard";
import { SaveBar } from "../ui/SaveBar";
import { countChanges } from "../ui/countChanges";

const STEPS = ["Basics", "Competencies", "Attacks & Armour", "Specials & Tactics", "Images & Sharing"] as const;

// The open step is kept in the URL (?step=images-and-sharing) so a reload stays on it.
const STEP_PARAM = "step";
const STEP_SLUGS = STEPS.map((label) => label.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-"));

function stepFromUrl(): number {
  const index = STEP_SLUGS.indexOf(new URLSearchParams(window.location.search).get(STEP_PARAM) ?? "");
  return index >= 0 ? index : 0;
}

const SPECIAL_KIND_LABELS: Record<NpcSpecialKind, string> = {
  special: "Special",
  unsettling: "Unsettling Manifestation",
  lesser: "Lesser Manifestation",
  greater: "Greater Manifestation",
};

const VISIBILITY_LABELS: Record<NpcVisibility, string> = {
  private: "Private (only you)",
  public: "Public (anyone with the link, listed under Community)",
  official: "Official (shown to everyone)",
};

type Props = {
  client: PlatformClient;
  initial: NpcRecordV1;
  /** null while the NPC has never been saved. */
  initialMeta: NpcMeta | null;
  gear: NpcGearData;
  tables: NpcRuleTables | null;
  isAdmin: boolean;
  onSaved: (envelope: NpcEnvelope) => void;
  onClose: () => void;
  /** Delete the NPC (a draft another app made); resolves false when the user changed their mind. */
  onDiscard?: () => Promise<boolean>;
};

function splitList(value: string): string[] {
  return value.split(",").map((v) => v.trim()).filter(Boolean);
}

function numberOrUndefined(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/** A labelled field; when the child is a single input/select/textarea, the label points at it. */
function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  const id = useId();
  const control =
    isValidElement<{ id?: string }>(children) && typeof children.type === "string" && ["input", "select", "textarea"].includes(children.type)
      ? cloneElement(children, { id: children.props.id ?? id })
      : null;
  return (
    <div className="npc-field">
      <label htmlFor={control ? control.props.id : undefined}>{label}</label>
      {control ?? children}
      {hint && <p className="muted npc-note">{hint}</p>}
    </div>
  );
}

export function NpcEditor({ client, initial, initialMeta, gear, tables, isAdmin, onSaved, onClose, onDiscard }: Props) {
  const [npc, setNpc] = useState<NpcRecordV1>(initial);
  const [meta, setMeta] = useState<NpcMeta | null>(initialMeta);
  const [visibility, setVisibility] = useState<NpcVisibility>(initialMeta?.visibility ?? "private");
  // The last saved record; changes against it wait in the save bar.
  const [saved, setSaved] = useState<NpcRecordV1>(initial);
  const savedFingerprint = useMemo(() => npcFingerprint(saved), [saved]);
  const [savedVisibility, setSavedVisibility] = useState(initialMeta?.visibility ?? "private");
  const [step, setStep] = useState(stepFromUrl);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (step === 0) url.searchParams.delete(STEP_PARAM);
    else url.searchParams.set(STEP_PARAM, STEP_SLUGS[step]);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [step]);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<NpcRecordV1 | null>(null);

  const cleaned = useMemo(() => cleanNpc(npc), [npc]);
  const validation = useMemo(() => validateNpcRecordV1(cleaned), [cleaned]);
  // One per field changed, and per attack, armour or special added, removed or changed. A new NPC
  // nobody has touched yet has none, so it leaves without asking.
  const changes = useMemo(
    () => countChanges({ ...npcSavedFields(saved), visibility: savedVisibility }, { ...npcSavedFields(npc), visibility }),
    [saved, savedVisibility, npc, visibility]
  );
  const dirty = changes > 0;
  const rules = NPC_TIER_RULES[npc.tier];

  const patch = (changes: Partial<NpcRecordV1>) => setNpc((prev) => ({ ...prev, ...changes }));

  const applySaved = (envelope: NpcEnvelope) => {
    setNpc(envelope.record);
    setMeta(envelope.meta);
    setVisibility(envelope.meta.visibility);
    setSavedVisibility(envelope.meta.visibility);
    setSaved(envelope.record);
    onSaved(envelope);
  };

  const save = async () => {
    if (!validation.ok) {
      setSaveError(`Fix these first: ${validation.errors.join("; ")}`);
      return;
    }
    setBusy(true);
    setSaving(true);
    setMessage(null);
    setSaveError(null);
    setConflict(null);
    const options = { csrfToken: csrfToken(), visibility };
    const result = await withDisplayName(
      () => (meta
        ? client.updateNpc(npc.id, cleaned, { ...options, csrfToken: csrfToken(), ifUnmodifiedSince: npc.updatedAt })
        : client.createNpc(cleaned, { ...options, csrfToken: csrfToken() })),
      "Public NPCs are credited to your display name. Choose one to share this NPC."
    );
    setBusy(false);
    setSaving(false);
    if (result.ok) {
      applySaved(result.data);
      setMessage({ kind: "ok", text: "Saved." });
      return;
    }
    if (result.error === "conflict" && result.current) setConflict(result.current);
    setSaveError(describeNpcError(result));
  };

  // Back to the last save; images are saved as they're uploaded, so they stay.
  const discardChanges = () => {
    setNpc((prev) => ({ ...saved, images: prev.images, updatedAt: prev.updatedAt }));
    setVisibility(savedVisibility);
    setSaveError(null);
    setConflict(null);
  };

  const [frameToken, setFrameToken] = useState(true);
  const uploadImage = async (kind: "portrait" | "token", file: File | null | undefined) => {
    if (!file || !meta) return;
    setBusy(true);
    setMessage(null);
    const result = await client.uploadNpcImage(npc.id, kind, file, csrfToken(), { frame: kind !== "token" || frameToken });
    setBusy(false);
    if (!result.ok) {
      setMessage({ kind: "error", text: describeNpcError(result) });
      return;
    }
    // Keep unsaved edits; only take the new images and timestamp from the server.
    setNpc((prev) => ({ ...prev, images: result.data.record.images, updatedAt: result.data.record.updatedAt }));
    setMessage({ kind: "ok", text: `${kind === "portrait" ? "Portrait" : "Token"} uploaded.` });
  };

  // Admin-only AI images: take only the new images and timestamp, like an upload.
  const ai = useNpcAiImages({
    client,
    npcId: meta ? npc.id : null,
    enabled: isAdmin,
    savedAt: meta ? savedFingerprint : "",
    onImagesChanged: (record) => setNpc((prev) => ({ ...prev, images: record.images, updatedAt: record.updatedAt })),
  });
  const [aiPrompt, setAiPrompt] = useState<string | null>(null);
  const draftPrompt = buildNpcImagePrompt(cleaned);
  const promptText = aiPrompt ?? draftPrompt;

  const removeImage = async (kind: "portrait" | "token") => {
    if (!meta) return;
    setBusy(true);
    const result = await client.deleteNpcImage(npc.id, kind, csrfToken());
    setBusy(false);
    if (!result.ok) {
      setMessage({ kind: "error", text: describeNpcError(result) });
      return;
    }
    setNpc((prev) => ({ ...prev, images: result.data.record.images, updatedAt: result.data.record.updatedAt }));
  };

  // While there are unsaved changes, leaving (Back, header links, Done, closing the tab) asks first: the save bar sees to it.
  const close = async () => {
    if (!(await confirmLeave())) return;
    onClose();
  };

  // A blank draft made from The Transcribinator is already saved; until it's saved here it can be thrown away.
  const discardable = Boolean(meta && onDiscard && isUntouchedIntegrationDraft(npc));
  const discard = async () => {
    if (!onDiscard) return;
    setBusy(true);
    const done = await onDiscard();
    if (!done) setBusy(false);
  };

  // ---- step bodies ----------------------------------------------------------

  const basics = (
    <div className="stack">
      <Field label="Name">
        <input value={npc.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Station Guard" />
      </Field>
      <div className="grid two">
        <Field label="Type">
          <select
            value={npc.type}
            onChange={(e) => {
              const type = e.target.value as NpcType;
              patch(canBeWhisperTouched(type) ? { type } : { type, whisperTouched: false });
            }}
          >
            {NPC_TYPES.map((t) => <option key={t} value={t}>{NPC_TYPE_LABELS[t]}</option>)}
          </select>
        </Field>
        <Field label="Tier">
          <select value={npc.tier} onChange={(e) => patch({ tier: Number(e.target.value) as NpcTier })}>
            {NPC_TIERS.map((t) => <option key={t} value={t}>Tier {t} — {NPC_TIER_RULES[t].typical}</option>)}
          </select>
        </Field>
      </div>
      <label className="npc-check">
        <input
          type="checkbox"
          checked={Boolean(npc.whisperTouched)}
          disabled={!canBeWhisperTouched(npc.type)}
          onChange={(e) => patch({ whisperTouched: e.target.checked })}
        />
        Whisper-Touched
        {!canBeWhisperTouched(npc.type) && <span className="muted"> (only living creatures can be)</span>}
      </label>
      <div className="grid two">
        <Field label="Faction">
          <input value={npc.faction ?? ""} onChange={(e) => patch({ faction: e.target.value })} placeholder="Optional" />
        </Field>
        <Field label="Movement (ft)">
          <input
            type="number"
            min={0}
            value={npc.movement ?? ""}
            placeholder="30"
            onChange={(e) => patch({ movement: numberOrUndefined(e.target.value) })}
          />
        </Field>
      </div>
      <Field label="Description">
        <textarea value={npc.description ?? ""} onChange={(e) => patch({ description: e.target.value })} />
      </Field>
      <Field label="Tags" hint="Comma separated, e.g. station, security">
        <input value={(npc.tags ?? []).join(", ")} onChange={(e) => patch({ tags: splitList(e.target.value) })} />
      </Field>
    </div>
  );

  const expected = npcExpectedCompetencyRatings(npc.tier);
  const competencies = (
    <div className="stack">
      <p className="muted">
        Tier {npc.tier} guideline: {expected.length ? expected.map((r) => `+${r}`).join(", ") : "no Competencies"}. Unlisted
        Competencies are +0.
      </p>
      <div className="npc-competency-grid">
        {NPC_COMPETENCY_IDS.map((id: NpcCompetencyId) => (
          <label key={id} className="npc-competency-row">
            <span>{NPC_COMPETENCY_LABELS[id]}</span>
            <input
              type="number"
              min={-3}
              max={6}
              value={npc.competencies[id] ?? 0}
              onChange={(e) =>
                patch({ competencies: { ...npc.competencies, [id]: numberOrUndefined(e.target.value) ?? 0 } })
              }
            />
          </label>
        ))}
      </div>
      <h4>Toughness overrides</h4>
      <p className="muted">Leave blank to use the tier's values. Use these for unusual creatures and villains.</p>
      <div className="grid three">
        {(["light", "moderate", "heavy"] as const).map((key) => (
          <Field key={key} label={`${key} wounds`}>
            <input
              type="number"
              min={0}
              value={npc.wounds?.[key] ?? ""}
              placeholder={String(rules.wounds[key])}
              onChange={(e) => {
                const value = numberOrUndefined(e.target.value);
                const next = { ...(npc.wounds ?? rules.wounds), [key]: value ?? rules.wounds[key] };
                const isDefault = (["light", "moderate", "heavy"] as const).every((k) => next[k] === rules.wounds[k]);
                patch({ wounds: isDefault ? undefined : next });
              }}
            />
          </Field>
        ))}
        <Field label="Stress limit">
          <input
            type="number"
            min={0}
            value={npc.stressLimit ?? ""}
            placeholder={String(rules.stressLimit)}
            onChange={(e) => patch({ stressLimit: numberOrUndefined(e.target.value) })}
          />
        </Field>
      </div>
    </div>
  );

  const attacks = npc.attacks ?? [];
  const armour = npc.armour ?? [];
  const setAttack = (i: number, a: NpcAttack) => patch({ attacks: attacks.map((x, j) => (j === i ? a : x)) });
  const setArmour = (i: number, a: NpcArmour) => patch({ armour: armour.map((x, j) => (j === i ? a : x)) });
  const [weaponPick, setWeaponPick] = useState("");
  const [armourPick, setArmourPick] = useState("");
  const [naturalKind, setNaturalKind] = useState<NpcNaturalAttackKind>("standard");

  const attacksStep = (
    <div className="stack">
      <h4>Attacks</h4>
      {attacks.length === 0 && <p className="muted">No attacks yet.</p>}
      {attacks.map((attack, i) => (
        <div key={i} className="npc-row-card">
          {attack.source === "gear" ? (
            <div className="npc-row-head">
              <span>
                <strong>{resolveNpcAttack(attack, gear).name}</strong> — {formatNpcAttack(resolveNpcAttack(attack, gear))}
              </span>
            </div>
          ) : (
            <div className="grid three">
              <Field label="Name">
                <input value={attack.name} onChange={(e) => setAttack(i, { ...attack, name: e.target.value })} />
              </Field>
              <Field label="Use DC">
                <input
                  type="number"
                  value={attack.useDC ?? ""}
                  onChange={(e) => setAttack(i, { ...attack, useDC: numberOrUndefined(e.target.value) })}
                />
              </Field>
              <Field label="Damage" hint={`Tier guideline: ${rules.naturalDamage.min}${rules.naturalDamage.max === null ? "+" : rules.naturalDamage.max === rules.naturalDamage.min ? "" : `–${rules.naturalDamage.max}`}`}>
                <input
                  type="number"
                  value={attack.damage ?? ""}
                  onChange={(e) => setAttack(i, { ...attack, damage: numberOrUndefined(e.target.value) })}
                />
              </Field>
              <Field label="Range">
                <select value={attack.range ?? "Melee"} onChange={(e) => setAttack(i, { ...attack, range: e.target.value })}>
                  {NPC_RANGES.map((r) => <option key={r}>{r}</option>)}
                </select>
              </Field>
              <Field label="Damage type">
                <input
                  value={attack.damageType ?? ""}
                  placeholder="e.g. Kinetic"
                  onChange={(e) => setAttack(i, { ...attack, damageType: e.target.value || undefined })}
                />
              </Field>
              <Field label="Keywords">
                <input
                  value={(attack.keywords ?? []).join(", ")}
                  onChange={(e) => {
                    const keywords = splitList(e.target.value);
                    setAttack(i, { ...attack, keywords: keywords.length ? keywords : undefined });
                  }}
                />
              </Field>
            </div>
          )}
          <div className="npc-row-foot">
            <input
              value={attack.notes ?? ""}
              placeholder="Notes (optional)"
              onChange={(e) => setAttack(i, { ...attack, notes: e.target.value || undefined })}
            />
            <button type="button" className="ghost danger" onClick={() => patch({ attacks: attacks.filter((_, j) => j !== i) })}>
              Remove
            </button>
          </div>
        </div>
      ))}
      <div className="npc-add-row">
        <select value={weaponPick} onChange={(e) => setWeaponPick(e.target.value)}>
          <option value="">Weapon from the rules…</option>
          {gear.weapons.filter((w) => w.id).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <button
          type="button"
          className="ghost"
          disabled={!weaponPick}
          onClick={() => {
            const weapon = gear.weapons.find((w) => w.id === weaponPick);
            if (!weapon) return;
            patch({ attacks: [...attacks, { source: "gear", gearId: weapon.id, name: weapon.name }] });
            setWeaponPick("");
          }}
        >
          Add weapon
        </button>
      </div>
      <div className="npc-add-row">
        <select value={naturalKind} onChange={(e) => setNaturalKind(e.target.value as NpcNaturalAttackKind)}>
          {NPC_NATURAL_ATTACK_OPTIONS.map((o) => (
            <option key={o.kind} value={o.kind}>
              {o.label} natural attack (DC{o.useDC}, damage {o.damageModifier >= 0 ? "+" : ""}{o.damageModifier})
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ghost"
          onClick={() =>
            patch({ attacks: [...attacks, buildNpcNaturalAttack(npc.tier, naturalKind, { name: "Claws", range: "Melee" })] })
          }
        >
          Add natural attack
        </button>
      </div>

      <h4>Armour</h4>
      {armour.length === 0 && <p className="muted">No armour.</p>}
      {armour.map((item, i) => (
        <div key={i} className="npc-row-card">
          {item.source === "gear" ? (
            <div className="npc-row-head">
              <span>
                <strong>{resolveNpcArmour(item, gear).name}</strong> — {formatNpcArmour(resolveNpcArmour(item, gear))}
              </span>
            </div>
          ) : (
            <div className="grid three">
              <Field label="Name">
                <input value={item.name} onChange={(e) => setArmour(i, { ...item, name: e.target.value })} />
              </Field>
              <Field label="Protection" hint={`Tier guideline: ${rules.protection.min}${rules.protection.max === null ? "+" : rules.protection.max === rules.protection.min ? "" : `–${rules.protection.max}`}`}>
                <input
                  type="number"
                  value={item.protection ?? ""}
                  onChange={(e) => setArmour(i, { ...item, protection: numberOrUndefined(e.target.value) })}
                />
              </Field>
              <Field label="Durability">
                <input
                  type="number"
                  value={item.durability ?? ""}
                  onChange={(e) => setArmour(i, { ...item, durability: numberOrUndefined(e.target.value) })}
                />
              </Field>
            </div>
          )}
          <div className="npc-row-foot">
            <span />
            <button type="button" className="ghost danger" onClick={() => patch({ armour: armour.filter((_, j) => j !== i) })}>
              Remove
            </button>
          </div>
        </div>
      ))}
      <div className="npc-add-row">
        <select value={armourPick} onChange={(e) => setArmourPick(e.target.value)}>
          <option value="">Armour from the rules…</option>
          {gear.armour.filter((a) => a.id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <button
          type="button"
          className="ghost"
          disabled={!armourPick}
          onClick={() => {
            const item = gear.armour.find((a) => a.id === armourPick);
            if (!item) return;
            patch({ armour: [...armour, { source: "gear", gearId: item.id, name: item.name }] });
            setArmourPick("");
          }}
        >
          Add armour
        </button>
        <button
          type="button"
          className="ghost"
          onClick={() =>
            patch({ armour: [...armour, { source: "natural", name: "Tough Hide", protection: rules.protection.min }] })
          }
        >
          Add natural armour
        </button>
      </div>
    </div>
  );

  const specials = npc.specials ?? [];
  const setSpecial = (i: number, s: NpcSpecial) => patch({ specials: specials.map((x, j) => (j === i ? s : x)) });
  const [specialKind, setSpecialKind] = useState<NpcSpecialKind>("special");
  const [specialPick, setSpecialPick] = useState("");
  const availableKinds = (npc.whisperTouched ? ["special", "unsettling", "lesser", "greater"] : ["special"]) as NpcSpecialKind[];
  const kindOptions = tables ? tables[NPC_SPECIAL_KIND_TABLE[specialKind]] : [];
  const addSpecial = (special: NpcSpecial) => patch({ specials: [...specials, special] });
  const [nanoField, setNanoField] = useState<NanomancyField>("burner");
  const [nanoEffect, setNanoEffect] = useState("");
  const [empathPath, setEmpathPath] = useState<EmpathPath>("reader");
  const [empathAbility, setEmpathAbility] = useState("");

  const specialsStep = (
    <div className="stack">
      <h4>Specials</h4>
      <p className="muted">
        Slots used: {npcSpecialSlotsUsed(specials)} / 3. Unsettling Manifestations are free; Whisper-Touched NPCs get one free
        Lesser Manifestation.
      </p>
      {specials.map((special, i) => (
        <div key={i} className="npc-row-card">
          <div className="grid three">
            <Field label="Name">
              <input value={special.name} onChange={(e) => setSpecial(i, { ...special, name: e.target.value })} />
            </Field>
            <Field label="Kind">
              <select
                value={special.kind ?? "special"}
                onChange={(e) => {
                  const kind = e.target.value as NpcSpecialKind;
                  setSpecial(i, { ...special, kind: kind === "special" ? undefined : kind, cost: kind === "greater" ? special.cost : undefined });
                }}
              >
                {availableKinds.map((k) => <option key={k} value={k}>{SPECIAL_KIND_LABELS[k]}</option>)}
              </select>
            </Field>
            {special.kind === "greater" && (
              <Field label="Slots (X)">
                <input
                  type="number"
                  min={1}
                  value={special.cost ?? 1}
                  onChange={(e) => {
                    const cost = numberOrUndefined(e.target.value);
                    setSpecial(i, { ...special, cost: cost && cost > 1 ? cost : undefined });
                  }}
                />
              </Field>
            )}
          </div>
          <textarea
            className="npc-effect"
            value={special.effect}
            onChange={(e) => setSpecial(i, { ...special, effect: e.target.value })}
          />
          <div className="npc-row-foot">
            <span />
            <button type="button" className="ghost danger" onClick={() => patch({ specials: specials.filter((_, j) => j !== i) })}>
              Remove
            </button>
          </div>
        </div>
      ))}
      <div className="npc-add-row">
        <select
          value={specialKind}
          onChange={(e) => {
            setSpecialKind(e.target.value as NpcSpecialKind);
            setSpecialPick("");
          }}
        >
          {availableKinds.map((k) => <option key={k} value={k}>{SPECIAL_KIND_LABELS[k]}</option>)}
        </select>
        <select value={specialPick} onChange={(e) => setSpecialPick(e.target.value)}>
          <option value="">{tables ? "Pick from the rules…" : "Rules tables unavailable"}</option>
          {kindOptions.map((o) => <option key={o.name} value={o.name}>{o.roll}. {o.name}</option>)}
        </select>
        <button
          type="button"
          className="ghost"
          disabled={!specialPick}
          onClick={() => {
            const option = kindOptions.find((o) => o.name === specialPick);
            if (!option) return;
            addSpecial({ name: option.name, effect: option.effect, ...(specialKind === "special" ? {} : { kind: specialKind }) });
            setSpecialPick("");
          }}
        >
          Add
        </button>
        <button
          type="button"
          className="ghost"
          onClick={() => addSpecial({ name: "New Special", effect: "", ...(specialKind === "special" ? {} : { kind: specialKind }) })}
        >
          Add custom
        </button>
      </div>

      <h5>Nanomancy</h5>
      <p className="muted">
        Nanomancers roll 1d12 + Mental + current Stress; each Nanomantic Effect is a Special. Quick nanomancer adds an
        effect from the chosen field and one from another (Tier 4+: one more from the field) in the free slots, and raises
        Mental to the tier&apos;s top rating.
      </p>
      <div className="npc-add-row">
        <select aria-label="Nanomancy field" value={nanoField} onChange={(e) => setNanoField(e.target.value as NanomancyField)}>
          {NANOMANCY_FIELDS.map((f) => <option key={f} value={f}>{nanomancyFieldLabel(f)}</option>)}
        </select>
        <button
          type="button"
          className="ghost"
          disabled={npcSpecialSlotsUsed(specials) >= 3}
          onClick={() => patch(withNpcNanomancy(npc, nanoField))}
        >
          Quick nanomancer
        </button>
        <select aria-label="Nanomantic effect" value={nanoEffect} onChange={(e) => setNanoEffect(e.target.value)}>
          <option value="">Pick a Nanomantic Effect…</option>
          {NANOMANCY_FIELDS.map((f) => (
            <optgroup key={f} label={nanomancyFieldLabel(f)}>
              {NANOMANCY_EFFECTS.filter((e) => e.field === f).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </optgroup>
          ))}
        </select>
        <button
          type="button"
          className="ghost"
          disabled={!nanoEffect}
          onClick={() => {
            const effect = NANOMANCY_EFFECTS.find((e) => e.id === nanoEffect);
            if (effect) addSpecial(nanomancyNpcSpecial(effect));
            setNanoEffect("");
          }}
        >
          Add effect
        </button>
      </div>

      <h5>Empathy</h5>
      <p className="muted">
        Empath NPCs roll 1d12 + Social; resisting them uses Willpower. Each Empathic Ability is a Special. Quick empath adds
        the path&apos;s abilities in the free slots and raises Social to the tier&apos;s top rating.
      </p>
      <div className="npc-add-row">
        <select aria-label="Empath path" value={empathPath} onChange={(e) => setEmpathPath(e.target.value as EmpathPath)}>
          {EMPATH_PATHS.map((p) => <option key={p} value={p}>{empathPathLabel(p)}</option>)}
        </select>
        <button
          type="button"
          className="ghost"
          disabled={npcSpecialSlotsUsed(specials) >= 3}
          onClick={() => patch(withNpcEmpathy(npc, empathPath))}
        >
          Quick empath
        </button>
        <select aria-label="Empathic ability" value={empathAbility} onChange={(e) => setEmpathAbility(e.target.value)}>
          <option value="">Pick an Empathic Ability…</option>
          {EMPATH_PATHS.map((p) => (
            <optgroup key={p} label={empathPathLabel(p)}>
              {EMPATHIC_ABILITIES.filter((a) => a.path === p).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </optgroup>
          ))}
        </select>
        <button
          type="button"
          className="ghost"
          disabled={!empathAbility}
          onClick={() => {
            const ability = EMPATHIC_ABILITIES.find((a) => a.id === empathAbility);
            if (ability) addSpecial(empathyNpcSpecial(ability));
            setEmpathAbility("");
          }}
        >
          Add ability
        </button>
      </div>

      <h4>Tactics</h4>
      <div className="npc-add-row">
        <select
          value=""
          onChange={(e) => {
            const option = tables?.tactics.find((o) => o.name === e.target.value);
            if (option) patch({ tactics: { name: option.name, text: option.effect } });
          }}
        >
          <option value="">{tables ? "Pick a tactic from the rules…" : "Rules tables unavailable"}</option>
          {(tables?.tactics ?? []).map((o) => <option key={o.name} value={o.name}>{o.roll}. {o.name}</option>)}
        </select>
        {npc.tactics && (
          <button type="button" className="ghost danger" onClick={() => patch({ tactics: undefined })}>
            Clear
          </button>
        )}
      </div>
      <div className="grid two">
        <Field label="Tactic name">
          <input
            value={npc.tactics?.name ?? ""}
            onChange={(e) => patch({ tactics: { text: npc.tactics?.text ?? "", name: e.target.value } })}
          />
        </Field>
      </div>
      <Field label="How it fights">
        <textarea
          value={npc.tactics?.text ?? ""}
          onChange={(e) => patch({ tactics: { name: npc.tactics?.name, text: e.target.value } })}
        />
      </Field>
    </div>
  );

  const imagesStep = (
    <div className="stack">
      <Field label="Visibility">
        <select value={visibility} onChange={(e) => setVisibility(e.target.value as NpcVisibility)}>
          {(["private", ...(meta?.hidden && !isAdmin ? [] : ["public"]), ...(isAdmin || visibility === "official" ? ["official"] : [])] as NpcVisibility[]).map((v) => (
            <option key={v} value={v}>{VISIBILITY_LABELS[v]}</option>
          ))}
        </select>
      </Field>
      <Field label="GM notes">
        <textarea value={npc.notes ?? ""} onChange={(e) => patch({ notes: e.target.value })} />
      </Field>
      <div className="npc-images">
      <h4 className="npc-subhead">Images</h4>
      {!meta ? (
        <p className="muted">Save the NPC first, then you can add a portrait and a token image.</p>
      ) : (
        <>
        <div className="npc-image-slots">
          {(["portrait", "token"] as const).map((kind) => {
            const status = isAdmin ? describeImageJob(ai.jobs[kind]) : null;
            const has = Boolean(npc.images?.[kind]);
            return (
              <div key={kind} className={`npc-image-slot ${kind}`}>
                <span className="npc-image-label">{kind === "portrait" ? "Portrait" : "Token"}</span>
                {has ? (
                  <img src={npc.images![kind]} alt={`${npc.name} ${kind}`} className={`npc-image-preview ${kind}`} />
                ) : (
                  <div className={`npc-image-empty ${kind}`}>None yet</div>
                )}
                <div className="inline npc-image-actions">
                  <label className="ghost" title={kind === "portrait" ? "Up to 800px" : "Square, up to 512px"}>
                    Upload…
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      disabled={busy}
                      onChange={(e) => {
                        void uploadImage(kind, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <Menu
                    label="⋯"
                    ariaLabel={`More for the ${kind}`}
                    buttonClassName="ghost icon-button"
                    align="end"
                    items={[
                      isAdmin && {
                        label: ai.isPending(kind) ? "Generating…" : has ? "Regenerate with AI" : "Generate with AI",
                        hint: promptText.trim() === "" ? "Write an AI image description first" : "From the description below",
                        disabled: busy || ai.submitting !== null || ai.isPending(kind) || promptText.trim() === "",
                        onSelect: () => void ai.generate(kind, promptText.trim()),
                      },
                      has && { label: "Remove", danger: true, disabled: busy, onSelect: () => void removeImage(kind) },
                    ]}
                  />
                </div>
                {kind === "token" && (
                  <label className="npc-check">
                    <input type="checkbox" checked={frameToken} onChange={(e) => setFrameToken(e.target.checked)} />
                    Make uploads round with a border
                  </label>
                )}
                {status && <p className={status.kind === "error" ? "npc-error" : status.kind === "ok" ? "npc-ok" : "muted"}>{status.text}</p>}
              </div>
            );
          })}
        </div>
        {isAdmin && (
          <div className="stack npc-ai-image">
            <Field
              label="AI image description"
              hint={
                `${aiPrompt === null ? "Drafted from the stat block; edit it before generating." : "Edited."} The art style, setting` +
                (ai.factionLook ? `, the ${ai.factionLook} faction look` : "") +
                " and framing are added for you" +
                (dirty ? " (faction from the last save)." : ".")
              }
            >
              <textarea value={promptText} maxLength={2000} onChange={(e) => setAiPrompt(e.target.value)} />
            </Field>
            {aiPrompt !== null && aiPrompt !== draftPrompt && (
              <div className="inline wrap">
                <button type="button" className="ghost" onClick={() => setAiPrompt(null)}>
                  Redraft from the stat block
                </button>
              </div>
            )}
            {ai.error && <p className="npc-error">{ai.error}</p>}
            <HouseStyleEditor client={client} />
          </div>
        )}
        </>
      )}
      </div>
    </div>
  );

  const bodies = [basics, competencies, attacksStep, specialsStep, imagesStep];

  return (
    <section data-aos="fade-up" className="card cut-corner-padded npc-editor">
      <div className="npc-editor-head">
        <h2>{meta ? `Edit ${npc.name || "NPC"}` : "New NPC"}</h2>
        <div className="inline wrap">
          {discardable && (
            <button type="button" className="ghost danger" disabled={busy} onClick={() => void discard()}>
              Discard draft
            </button>
          )}
          <button type="button" className="ghost" onClick={close}>
            {!meta ? "Cancel" : discardable ? "Keep for later" : "Done"}
          </button>
        </div>
      </div>
      <Stepper
        className="npc-stepper"
        ariaLabel="Editor steps"
        steps={STEPS.map((label, i) => ({ id: i, label }))}
        current={step}
        onSelect={setStep}
      />
      {message && <p className={message.kind === "error" ? "npc-error" : "npc-ok"}>{message.text}</p>}
      {conflict && (
        <p>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setNpc(conflict);
              setSaved(conflict);
              setConflict(null);
              setSaveError(null);
            }}
          >
            Load the latest version (discards your changes)
          </button>
        </p>
      )}
      <div className="npc-editor-body">
        <div className="npc-editor-form">
          {bodies[step]}
          <div className="npc-step-nav">
            <button type="button" className="ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>
              Back
            </button>
            {step < STEPS.length - 1 && (
              <button type="button" className="primary" onClick={() => setStep(step + 1)}>
                Next: {STEPS[step + 1]}
              </button>
            )}
          </div>
        </div>
        <aside className="npc-editor-preview">
          {(validation.errors.length > 0 || validation.warnings.length > 0) && (
            <div className="npc-checks">
              {validation.errors.map((e) => <p key={e} className="npc-error">{e}</p>)}
              {validation.warnings.map((w) => <p key={w} className="npc-warning">{w}</p>)}
            </div>
          )}
          <NpcStatBlock npc={cleaned} gear={gear} />
        </aside>
      </div>
      <SaveBar
        count={changes}
        saving={saving}
        error={saveError}
        onSave={() => void save()}
        onDiscard={discardChanges}
        leaveMessage="Discard unsaved changes to this NPC?"
      />
    </section>
  );
}
