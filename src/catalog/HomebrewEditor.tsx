import { CONTENT_VISIBILITY_HINT, CONTENT_VISIBILITY_LABEL } from "@whisperspace/sdk/platform-client";
import { useMemo, useState } from "react";
import type { PlatformClient } from "@whisperspace/sdk/platform-client";
import { csrfToken, withDisplayName } from "../bestiary/client";
import type { CatalogData } from "./catalogTypes";
import type { HomebrewEntry, HomebrewItem, HomebrewKind } from "../model/homebrew";
import { findKeywordText, splitKeywords, type KeywordTable } from "../model/keywords";
import { GameplayEffectEditor, type GameplayTargets } from "../ui/GameplayEffectEditor";
import { Modal } from "../ui/Modal";
import { useChangedSince, useGuardedClose } from "../ui/useGuardedClose";
import { balanceReport, outOfRange } from "./balance";
import { PregenCharacterField } from "./PregenCharacterField";
import { LootRowsField } from "./LootRowsField";
import { RollRowsField } from "./RollRowsField";
import { EncounterField, type EncounterParts } from "./EncounterField";
import { ImageField } from "./ImageField";
import { HandoutTextField } from "./HandoutTextField";
import { HANDOUT_FONTS } from "@whisperspace/sdk";
import { encounterFromEntry, encounterToEntry, type LootTable } from "@whisperspace/sdk";
import type { LootItemOption } from "./lootTableItems";
import { lootTableFromEntry, rollTableFromEntry, type LootTableRow, type RollTableRow } from "@whisperspace/sdk";
import { NANOMANCY_FIELDS, NANOMANCY_RANGE_BANDS, empathPathKeyLabel, nanomancyFieldLabel, type NanomancyField } from "@whisperspace/sdk";
import {
  HOMEBREW_FIELDS,
  HOMEBREW_HAS_EFFECTS,
  HOMEBREW_KIND_LABEL,
  choicesFor,
  describeHomebrewError,
  fromForm,
  officialEntries,
  officialRange,
  toForm,
} from "./homebrewForm";
import { isStructuredField } from "./homebrewForm";
import { AiUseField } from "../ui/AiUse";

export type EditorStart = {
  /** Kinds to choose between (hacking gear: rig or software); the first is preselected. */
  kinds: HomebrewKind[];
  /** Editing this entry (yours), or null to make a new one. */
  existing: HomebrewItem | null;
  /** A starting point for a new entry, e.g. an official item to vary. */
  template?: { kind: HomebrewKind; entry: Partial<HomebrewEntry> } | null;
  /** Pregens: preselect this saved character (by id). */
  characterId?: string;
};

/** Make or change a homebrew entry (gear or feat): one form per kind, with official stats as a guide. */
export function HomebrewEditor({
  start,
  client,
  official: officialData,
  extraChoices,
  isAdmin,
  lootOptions,
  lootTables,
  skillLabelById,
  keywordTables,
  gameplayTargets,
  gameplayLabel,
  onSaved,
  onClose,
}: {
  start: EditorStart;
  client: PlatformClient;
  /** Official entries (for choices and stat ranges). */
  official: CatalogData | null;
  /** Choices beyond official ones, by choicesFrom (e.g. homebrew Empath paths for "path"). */
  extraChoices?: Partial<Record<string, string[]>>;
  /** Admins can publish straight to official (e.g. the official pregens). */
  isAdmin?: boolean;
  /** Loot tables: the gear rows can name (official and homebrew). */
  lootOptions?: LootItemOption[];
  /** Encounters: the loot tables one can carry. */
  lootTables?: Array<LootTable & { id: string }>;
  skillLabelById: Record<string, string>;
  keywordTables: { weapon: KeywordTable; armour: KeywordTable };
  gameplayTargets: GameplayTargets;
  gameplayLabel: (target: string) => string;
  onSaved: (item: HomebrewItem) => void;
  onClose: () => void;
}) {
  const initialKind = start.existing?.kind ?? start.template?.kind ?? start.kinds[0];
  const initialEntry = start.existing?.entry ?? start.template?.entry ?? null;
  const [kind, setKind] = useState<HomebrewKind>(initialKind);
  const [values, setValues] = useState(() => toForm(initialKind, initialEntry));
  const [effects, setEffects] = useState<string[]>(() => (Array.isArray(initialEntry?.gameplayEffects) ? initialEntry.gameplayEffects.filter((x): x is string => typeof x === "string") : []));
  const [description, setDescription] = useState(start.existing?.description ?? "");
  const [ai, setAi] = useState<{ aiUse?: "some"; aiNote?: string }>({ aiUse: start.existing?.aiUse, aiNote: start.existing?.aiNote });
  const [share, setShare] = useState<"private" | "module" | "public">(start.existing?.visibility === "public" || start.existing?.visibility === "module" ? start.existing.visibility : "private");
  const [errors, setErrors] = useState<string[]>([]);
  // Loot tables: the rows (structured, so kept apart from the form text).
  const [lootRows, setLootRows] = useState<LootTableRow[]>(() => (initialEntry ? lootTableFromEntry(initialEntry).rows : []));
  const [rollRows, setRollRows] = useState<RollTableRow[]>(() => (initialEntry ? rollTableFromEntry(initialEntry).rows : []));
  // Encounters: groups, loot and ambush (structured, like the loot rows).
  const [encounter, setEncounter] = useState<EncounterParts>(() => {
    const e = encounterFromEntry(initialEntry ?? {});
    return { groups: e.groups, loot: e.loot, ambush: e.ambush };
  });
  // Handouts: the picture (uploaded on its own; the entry keeps its URL).
  const [image, setImage] = useState<string | undefined>(() => (typeof initialEntry?.image === "string" ? initialEntry.image : undefined));
  // Pregens: the character snapshot (kept from the existing pregen until another is picked).
  const [snapshot, setSnapshot] = useState<Record<string, unknown> | null>(() =>
    initialEntry?.character && typeof initialEntry.character === "object" ? (initialEntry.character as Record<string, unknown>) : null
  );
  const [saving, setSaving] = useState(false);
  // Admins editing official homebrew keep it official; admins can also publish new entries as official.
  const [isOfficial, setIsOfficial] = useState(start.existing?.visibility === "official");

  const official = useMemo(() => officialEntries(officialData, kind), [officialData, kind]);
  // Weapons compare with official weapons of the same class.
  const compareWith = useMemo(
    () => (kind === "weapon" && values.skillId ? official.filter((e) => e.skillId === values.skillId) : official),
    [kind, official, values.skillId]
  );
  const balance = useMemo(() => balanceReport(kind, values, compareWith), [kind, values, compareWith]);
  const compareLabel = kind === "weapon" && values.skillId ? `official ${skillLabelById[values.skillId] ?? values.skillId}` : `official ${HOMEBREW_KIND_LABEL[kind].toLowerCase()}`;
  const keywordTable = kind === "armour" ? keywordTables.armour : keywordTables.weapon;
  const choiceLabel = (from: string | undefined, v: string) =>
    from === "skillId" ? skillLabelById[v] ?? v : from === "field" ? nanomancyFieldLabel(v as NanomancyField) : from === "path" ? empathPathKeyLabel(v) : v;
  const set = (key: string, value: string) => setValues((prev) => ({ ...prev, [key]: value }));
  const switchKind = (next: HomebrewKind) => {
    setKind(next);
    setValues((prev) => ({ ...toForm(next, null), name: prev.name ?? "" }));
  };

  const save = async () => {
    const parsed = fromForm(kind, values, effects);
    if (kind === "pregen" && !snapshot) {
      setErrors(["errors" in parsed ? parsed.errors : [], "Choose the character to share."].flat());
      return;
    }
    if ("errors" in parsed) {
      setErrors(parsed.errors);
      return;
    }
    if (kind === "pregen" && snapshot) parsed.entry.character = snapshot;
    if (kind === "loottable") {
      const problems = [
        ...(lootRows.length ? [] : ["Add at least one row."]),
        ...(lootRows.some((r) => r.min > r.max) ? ["A row's min is more than its max."] : []),
        ...(lootRows.length && lootRows.every((r) => r.weight <= 0) ? ["Give at least one row a weight above 0."] : []),
        ...(typeof parsed.entry.rolls === "number" && (parsed.entry.rolls < 1 || parsed.entry.rolls > 20 || !Number.isInteger(parsed.entry.rolls)) ? ["Rolls per use must be a whole number from 1 to 20."] : []),
      ];
      if (problems.length) {
        setErrors(problems);
        return;
      }
      parsed.entry.rows = lootRows as unknown as Array<Record<string, unknown>>;
    }
    if (kind === "rolltable") {
      const kept = rollRows.map((r) => ({ weight: r.weight, text: r.text.trim() })).filter((r) => r.text);
      if (!kept.length) {
        setErrors(["Add at least one result."]);
        return;
      }
      parsed.entry.rows = kept;
    }
    if (kind === "handout") {
      if (image) parsed.entry.image = image;
      if (!image && !(typeof parsed.entry.text === "string" && parsed.entry.text.trim())) {
        setErrors(["Give it text, a picture, or both."]);
        return;
      }
    }
    if (kind === "encounter") {
      if (!encounter.groups.length) {
        setErrors(["Add at least one NPC."]);
        return;
      }
      const { groups, loot, ambush } = encounterToEntry({ name: "", ...encounter });
      Object.assign(parsed.entry, { groups, ...(loot ? { loot } : {}), ...(ambush ? { ambush } : {}) });
    }
    setErrors([]);
    setSaving(true);
    const visibility = isOfficial ? ("official" as const) : share;
    const input = { kind, entry: parsed.entry, description: description.trim() || null, visibility, aiUse: ai.aiUse ?? null, aiNote: ai.aiUse ? ai.aiNote?.trim() || null : null };
    const run = () => (start.existing ? client.updateHomebrew(start.existing.id, input, csrfToken()) : client.createHomebrew(input, csrfToken()));
    const result = visibility === "public" || visibility === "module" ? await withDisplayName(run, "Shared homebrew is credited to your display name.") : await run();
    setSaving(false);
    if (!result.ok) {
      setErrors([describeHomebrewError(result)]);
      return;
    }
    onSaved(result.data.item);
  };

  // Ask before closing on unsaved work (Esc or a stray click outside would lose it).
  const dirty = useChangedSince(JSON.stringify([kind, values, effects, description, ai, share, lootRows, encounter, image, snapshot, isOfficial]));
  const guardedClose = useGuardedClose(dirty, onClose);
  const close = () => void guardedClose();
  const title = `${start.existing ? "Edit" : "New"} homebrew ${HOMEBREW_KIND_LABEL[kind].toLowerCase()}`;
  return (
    <Modal title={title} onClose={close} closeDisabled={saving} cardClassName="homebrew-editor-card">
      <form
        className="homebrew-editor"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {start.kinds.length > 1 && !start.existing ? (
          <label className="homebrew-field">
            <span>Kind</span>
            <select value={kind} onChange={(e) => switchKind(e.target.value as HomebrewKind)}>
              {start.kinds.map((k) => <option key={k} value={k}>{HOMEBREW_KIND_LABEL[k]}</option>)}
            </select>
          </label>
        ) : null}
        <div className="homebrew-fields">
          {HOMEBREW_FIELDS[kind].map((field) => {
            const value = values[field.key] ?? "";
            // Rows hold their own inputs, so they sit in a div rather than one label.
            const FieldWrap = field.type === "lootrows" || field.type === "encounter" || field.type === "image" || field.type === "handouttext" || field.type === "rollrows" ? "div" : "label";
            const wide = field.type === "textarea" || field.type === "handouttext" || field.type === "keywords" || isStructuredField(field.type) || field.key === "name";
            const hint = field.type === "number" ? officialRange(compareWith, field.key) : null;
            const flag = field.type === "number" ? outOfRange(compareWith, field.key, value) : null;
            return (
              <FieldWrap key={field.key} className={`homebrew-field${wide ? " wide" : ""}`}>
                <span>{field.label}</span>
                {field.type === "image" ? (
                  <ImageField value={image} onChange={setImage} client={client} />
                ) : field.type === "encounter" ? (
                  <EncounterField value={encounter} onChange={setEncounter} client={client} lootTables={lootTables ?? []} />
                ) : field.type === "rollrows" ? (
                  <RollRowsField rows={rollRows} onChange={setRollRows} />
                ) : field.type === "lootrows" ? (
                  <LootRowsField rows={lootRows} options={lootOptions ?? []} onChange={setLootRows} />
                ) : field.type === "character" ? (
                  <PregenCharacterField
                    snapshot={snapshot}
                    initialId={start.characterId}
                    onPicked={(record) => {
                      setSnapshot(record);
                      setValues((prev) => (prev.name?.trim() ? prev : { ...prev, name: String(record.name ?? "") }));
                    }}
                  />
                ) : field.type === "handouttext" ? (
                  <HandoutTextField value={value} font={values.font} maxLength={field.maxLength ?? 8000} placeholder={field.placeholder} onChange={(text) => set(field.key, text)} />
                ) : field.type === "font" ? (
                  <select value={value || "plain"} onChange={(e) => set(field.key, e.target.value === "plain" ? "" : e.target.value)}>
                    {HANDOUT_FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                  </select>
                ) : field.type === "textarea" ? (
                  <textarea rows={field.rows ?? 3} value={value} maxLength={field.maxLength ?? 2000} placeholder={field.placeholder} onChange={(e) => set(field.key, e.target.value)} />
                ) : field.type === "select" ? (
                  <select value={value} onChange={(e) => set(field.key, e.target.value)}>
                    <option value="">—</option>
                    {[
                      ...new Set([
                        ...(field.choicesFrom === "field" ? NANOMANCY_FIELDS : field.choicesFrom === "range" && kind === "nanomancy" ? NANOMANCY_RANGE_BANDS : choicesFor(official, field.choicesFrom ?? field.key)),
                        ...(extraChoices?.[field.choicesFrom ?? field.key] ?? []),
                        ...(value ? [value] : []),
                      ]),
                    ].map((v) => (
                      <option key={v} value={v}>{choiceLabel(field.choicesFrom, v)}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={field.type === "number" ? "number" : "text"}
                    inputMode={field.type === "number" ? "numeric" : undefined}
                    min={field.type === "number" ? 0 : undefined}
                    step="any"
                    value={value}
                    maxLength={field.key === "name" ? 80 : 2000}
                    placeholder={field.placeholder}
                    data-autofocus={field.key === "name" ? true : undefined}
                    onChange={(e) => set(field.key, e.target.value)}
                  />
                )}
                {hint ? (
                  <small className={flag ? "balance-flag" : "muted"} title={kind === "weapon" && values.skillId ? `Official ${skillLabelById[values.skillId] ?? values.skillId}` : undefined}>
                    {hint}{flag ? ` · ${flag}` : ""}
                  </small>
                ) : null}
                {field.type === "keywords" && value.trim() ? (
                  <ul className="homebrew-keyword-check">
                    {splitKeywords(value).map((k) => {
                      const text = findKeywordText(keywordTable, k);
                      return (
                        <li key={k} className={text ? undefined : "unknown"}>
                          <strong>{k}</strong>{" "}
                          {text ? <span className="muted">{text.length > 140 ? `${text.slice(0, 140)}…` : text}</span> : <span className="muted">Not a rules keyword: explain it under Notes.</span>}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </FieldWrap>
            );
          })}
        </div>
        {balance && (balance.nearest.length || balance.warnings.length || balance.notes.length) ? (
          <section className="balance-hints" aria-label="Balance hints">
            <span className="homebrew-section-label">Balance <span className="muted">(a guide, not a rule: compared with {compareLabel})</span></span>
            {balance.warnings.map((w) => <p key={w} className="balance-flag">{w}</p>)}
            {balance.notes.map((n) => <p key={n} className="muted">{n}</p>)}
            {balance.nearest.length ? (
              <table className="balance-table">
                <thead>
                  <tr>
                    <th>Nearest in cost</th>
                    {balance.stats.map((s) => <th key={s.key}>{s.label}</th>)}
                    <th>Cost</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="mine">
                    <td>{values.name?.trim() || "Yours"}</td>
                    {balance.stats.map((s) => <td key={s.key}>{values[s.key]?.trim() || "–"}</td>)}
                    <td>{values.cost?.trim() || "–"}</td>
                  </tr>
                  {balance.nearest.map((o) => (
                    <tr key={String(o.name)}>
                      <td>{String(o.name)}</td>
                      {balance.stats.map((s) => <td key={s.key}>{typeof o[s.key] === "number" ? String(o[s.key]) : "–"}</td>)}
                      <td>{typeof o.cost === "number" ? o.cost.toLocaleString() : "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </section>
        ) : null}
        {HOMEBREW_HAS_EFFECTS[kind] ? (
          <div className="homebrew-effects">
            <span className="homebrew-section-label">Gameplay effects <span className="muted">(applied to the character's sheet)</span></span>
            <GameplayEffectEditor effects={effects} onChange={setEffects} targets={gameplayTargets} labelFor={gameplayLabel} />
          </div>
        ) : null}
        <label className="homebrew-field wide">
          <span>Notes <span className="muted">(where it comes from, how to use it)</span></span>
          <textarea rows={2} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="homebrew-field wide">
          <AiUseField noun="entry" value={ai} onChange={setAi} />
        </div>
        {isAdmin ? (
          <label className="inline homebrew-share">
            <input type="checkbox" checked={isOfficial} onChange={(e) => setIsOfficial(e.target.checked)} />
            <span>Official <span className="muted">(admins: part of the game, listed for everyone as Official)</span></span>
          </label>
        ) : null}
        {isOfficial ? null : start.existing?.hidden ? <p className="muted">A moderator hid this from the community, so it can't be shared.</p> : <label className="homebrew-field">
          <span>Shared with</span>
          <select value={share} onChange={(e) => setShare(e.target.value as typeof share)}>
            {(["private", "module", "public"] as const).map((v) => <option key={v} value={v}>{CONTENT_VISIBILITY_LABEL[v]} ({CONTENT_VISIBILITY_HINT[v]})</option>)}
          </select>
        </label>}
        {errors.length ? (
          <ul className="npc-error homebrew-errors" role="alert">
            {errors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        ) : null}
        <div className="inline wrap homebrew-actions">
          <button type="submit" disabled={saving}>{saving ? "Saving…" : start.existing ? "Save changes" : "Create"}</button>
          <button type="button" className="ghost" onClick={close} disabled={saving}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
