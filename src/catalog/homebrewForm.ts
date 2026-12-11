// The homebrew editor's fields per kind (gear and feats), and turning form text into an entry and
// back. Field keys match the rules data (and the character API's homebrew validation).
import type { NpcResult } from "@whisperspace/sdk/platform-client";
import { describeNpcError } from "../bestiary/client";
import type { CatalogData } from "./catalogTypes";
import type { HomebrewEntry, HomebrewKind } from "../model/homebrew";
import { splitKeywords } from "../model/keywords";

export type FieldType = "text" | "number" | "textarea" | "select" | "keywords" | "character" | "lootrows" | "encounter" | "image" | "handouttext" | "font";

/** Fields edited by their own component and kept out of the form text (rows, snapshots, groups). */
export const isStructuredField = (type: FieldType) => type === "character" || type === "lootrows" || type === "encounter" || type === "image";
export type HomebrewField = {
  key: string;
  label: string;
  type: FieldType;
  /** For selects: where the choices come from (the official gear of that kind). */
  choicesFrom?: "skillId" | "range" | "damageType" | "category" | "field" | "path";
  placeholder?: string;
  /** Textareas: longest text (default 2000) and height in rows (default 3). */
  maxLength?: number;
  rows?: number;
};

const name: HomebrewField = { key: "name", label: "Name", type: "text" };
const bulk: HomebrewField = { key: "bulk", label: "Bulk", type: "number" };
const cost: HomebrewField = { key: "cost", label: "Cost (cr)", type: "number" };
const effect: HomebrewField = { key: "effect", label: "Effect", type: "textarea" };

export const HOMEBREW_FIELDS: Record<HomebrewKind, HomebrewField[]> = {
  weapon: [
    name,
    { key: "skillId", label: "Class", type: "select", choicesFrom: "skillId" },
    { key: "useDC", label: "Use DC", type: "number" },
    { key: "damage", label: "Damage", type: "number" },
    { key: "range", label: "Range", type: "select", choicesFrom: "range" },
    { key: "ammo", label: "Ammo", type: "number" },
    { key: "damageType", label: "Damage type", type: "select", choicesFrom: "damageType" },
    bulk,
    cost,
    { key: "req", label: "Requires", type: "text", placeholder: "e.g. PHYS 2" },
    { key: "keywords", label: "Keywords", type: "keywords", placeholder: "e.g. Two-Handed, Piercing (1)" },
  ],
  armour: [
    name,
    { key: "protection", label: "Protection", type: "number" },
    { key: "durability", label: "Durability", type: "number" },
    bulk,
    cost,
    { key: "req", label: "Requires", type: "text" },
    { key: "keywords", label: "Keywords", type: "keywords", placeholder: "e.g. Flimsy, Resist (Blade 1)" },
    { key: "special", label: "Other traits", type: "textarea" },
  ],
  item: [name, { key: "uses", label: "Uses", type: "text", placeholder: "e.g. 3, or Unlimited" }, bulk, cost, effect],
  cyberware: [
    name,
    { key: "tier", label: "Tier", type: "number" },
    { key: "installationDifficulty", label: "Install DC", type: "number" },
    { key: "physicalImpact", label: "Physical impact", type: "text" },
    { key: "requirements", label: "Requirements", type: "text" },
    bulk,
    cost,
    effect,
  ],
  narcotic: [
    name,
    { key: "uses", label: "Uses", type: "number" },
    { key: "addictionScore", label: "Addiction", type: "number" },
    { key: "legality", label: "Legality", type: "text" },
    bulk,
    cost,
    effect,
  ],
  rig: [name, { key: "systemTierAccess", label: "System tier access", type: "number" }, { key: "maxSoftwareTier", label: "Max software tier", type: "number" }, bulk, cost],
  software: [name, { key: "tier", label: "Tier", type: "number" }, cost, { key: "notes", label: "What it does", type: "textarea" }],
  feat: [
    name,
    { key: "category", label: "Category", type: "select", choicesFrom: "category" },
    { key: "requirement", label: "Requires", type: "text", placeholder: "e.g. PHYS 2, or another feat" },
    { key: "description", label: "What it does", type: "textarea" },
  ],
  nanomancy: [
    name,
    { key: "field", label: "Field", type: "select", choicesFrom: "field" },
    { key: "dc", label: "DC", type: "text", placeholder: "e.g. 8, 9-nd, counter" },
    { key: "range", label: "Range", type: "select", choicesFrom: "range" },
    { key: "stressBase", label: "Stress", type: "number" },
    { key: "stressPerAction", label: "Stress per action", type: "number" },
    { key: "actionMin", label: "Actions (min)", type: "number" },
    { key: "actionMax", label: "Actions (max)", type: "number" },
    { key: "actionLabel", label: "Actions as written", type: "text", placeholder: "optional, e.g. 1 reaction" },
    { key: "summary", label: "Effect", type: "textarea", placeholder: "Use ND for the Nanomancy Dice, e.g. deal ND damage." },
  ],
  empathy: [
    name,
    { key: "path", label: "Path", type: "select", choicesFrom: "path" },
    { key: "dc", label: "DC", type: "text", placeholder: "e.g. 10, 8 + stress, - if passive" },
    { key: "range", label: "Range", type: "text", placeholder: "e.g. Near" },
    { key: "actionMin", label: "Actions (min)", type: "number" },
    { key: "actionMax", label: "Actions (max)", type: "number" },
    { key: "actionLabel", label: "Actions as written", type: "text", placeholder: "optional, e.g. 1 to 3; 0 = passive" },
    { key: "text", label: "What it does", type: "textarea" },
  ],
  pregen: [
    { key: "character", label: "Character", type: "character" },
    name,
    { key: "role", label: "Role", type: "text", placeholder: "e.g. Scout, Hacker, Medic" },
    { key: "summary", label: "Summary", type: "textarea", placeholder: "Who they are and how they play, in a line or two." },
  ],
  loottable: [
    name,
    { key: "rolls", label: "Rolls per use", type: "number", placeholder: "1" },
    { key: "rows", label: "Rows", type: "lootrows" },
  ],
  encounter: [
    name,
    { key: "description", label: "Description", type: "textarea", placeholder: "Where and how it happens: the set-up, tactics, what they want." },
    { key: "groups", label: "Who's in it", type: "encounter" },
  ],
  handout: [
    name,
    { key: "font", label: "Font", type: "font" },
    { key: "text", label: "Text", type: "handouttext", maxLength: 8000, placeholder: "What the players read or hear: a letter, a sign, a description to read aloud. Use the buttons (or # heading, **bold**, *italic*, ||redacted||, - list, > quote)." },
    { key: "image", label: "Picture", type: "image" },
  ],
};

/** Kinds with gameplay effects (the sheet applies them to the character). */
export const HOMEBREW_HAS_EFFECTS: Record<HomebrewKind, boolean> = {
  weapon: true, armour: true, item: true, cyberware: true, narcotic: true, rig: false, software: false, feat: true, nanomancy: false, empathy: false, pregen: false, loottable: false, encounter: false, handout: false,
};

export const HOMEBREW_KIND_LABEL: Record<HomebrewKind, string> = {
  weapon: "Weapon", armour: "Armour", item: "Item", cyberware: "Cyberware", narcotic: "Narcotic", rig: "Hacking rig", software: "Software", feat: "Feat",
  nanomancy: "Nanomantic effect", empathy: "Empathic ability", pregen: "Pregen", loottable: "Loot table", encounter: "Encounter", handout: "Handout",
};

/** The official entries of a kind, as plain records (homebrew left out). */
export function officialEntries(data: CatalogData | null, kind: HomebrewKind): Array<Record<string, unknown>> {
  if (!data) return [];
  const { gear } = data;
  const lists: Record<HomebrewKind, Array<Record<string, unknown> & { homebrew?: unknown }>> = {
    weapon: gear.weapons.weapons,
    armour: gear.armour.armor,
    item: gear.items.items,
    cyberware: gear.cyberware.cyberware,
    narcotic: gear.narcotics.narcotics,
    rig: gear.hacking.rigs,
    software: gear.hacking.software,
    feat: data.feats,
    nanomancy: data.nanomancy,
    empathy: data.empathy,
    // Pregens are all homebrew (official ones are admin-made homebrew).
    pregen: [],
    loottable: [],
    encounter: [],
    handout: [],
  };
  return lists[kind].filter((e) => !e.homebrew);
}

/** The distinct values official gear uses for a select field, in a stable order. */
export function choicesFor(official: Array<Record<string, unknown>>, field: string): string[] {
  return [...new Set(official.map((e) => e[field]).filter((v): v is string => typeof v === "string" && v.trim() !== ""))].sort();
}

/** "Official: 2–6" for a number field, from official gear (of the same class, for weapons). */
export function officialRange(official: Array<Record<string, unknown>>, field: string): string | null {
  const values = official.map((e) => e[field]).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (!values.length) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const fmt = (n: number) => n.toLocaleString();
  return min === max ? `Official: ${fmt(min)}` : `Official: ${fmt(min)}–${fmt(max)}`;
}

export type FormValues = Record<string, string>;

/** An entry as form text. */
export function toForm(kind: HomebrewKind, entry: Partial<HomebrewEntry> | null): FormValues {
  const values: FormValues = {};
  for (const field of HOMEBREW_FIELDS[kind]) {
    if (isStructuredField(field.type)) continue;
    const v = entry?.[field.key];
    values[field.key] = Array.isArray(v) ? v.join(", ") : v === undefined || v === null ? "" : String(v);
  }
  return values;
}

/** Form text as an entry, or the problems with it. */
export function fromForm(kind: HomebrewKind, values: FormValues, effects: string[]): { entry: HomebrewEntry } | { errors: string[] } {
  const errors: string[] = [];
  const entry: HomebrewEntry = { name: (values.name ?? "").trim() };
  if (!entry.name) errors.push("Give it a name.");
  for (const field of HOMEBREW_FIELDS[kind]) {
    if (field.key === "name" || isStructuredField(field.type)) continue;
    const raw = (values[field.key] ?? "").trim();
    if (!raw) continue;
    if (field.type === "number") {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) errors.push(`${field.label} must be a number of 0 or more.`);
      else entry[field.key] = n;
    } else if (field.type === "keywords") {
      const list = splitKeywords(raw);
      if (list.length) entry[field.key] = list;
    } else {
      entry[field.key] = raw;
    }
  }
  if (HOMEBREW_HAS_EFFECTS[kind] && effects.length) entry.gameplayEffects = effects;
  return errors.length ? { errors } : { entry };
}

const MESSAGES: Record<string, string> = {
  forbidden: "You can't change this gear.",
  admin_required: "Only admins can publish official gear.",
  not_found: "That gear doesn't exist any more, or isn't shared with you.",
};

/** A readable message for a failed homebrew request. */
export function describeHomebrewError(result: Extract<NpcResult<unknown>, { ok: false }>): string {
  if (result.error === "validation_failed" && Array.isArray(result.details)) {
    return `The server rejected this: ${result.details.join("; ")}`;
  }
  const detail = (result.details as { message?: unknown } | undefined)?.message;
  if (result.error === "homebrew_limit" && typeof detail === "string") return detail;
  return MESSAGES[result.error] ?? describeNpcError(result);
}
