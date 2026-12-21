// CSV export and import for My Characters: one row per character, with the build in columns (name,
// groups, motivation, background, the four attributes, learning focus, skill points, credits, one
// column per skill, blank = 0), gear and feats as names (characterCsvGear.ts: looked up on import),
// wounds and stress, and only nanomancy and empathy as JSON. Files from before (one "Data (JSON)"
// column with everything) still import. Pictures aren't carried (an updated character keeps its
// own). "Id" is set on export: a row with one of your characters' ids updates that character; any
// other row becomes a new private character. Records are checked with the sdk's validateCharacterRecordV1.
import { validateCharacterRecordV1 } from "@whisperspace/sdk";
import { parseCsv, toCsv } from "../model/csv";
import { ATTRIBUTE_LABELS } from "../model/labels";
import type { AttributeKey, CharacterSheet } from "../model/character";
import { splitKeywords } from "../model/keywords";
import { gearCells, parseListCell, parseWoundsCell, withCsvGear, woundsCell, type CsvCatalog, type CsvGearLists } from "./characterCsvGear";

export const CHARACTER_CSV_MAX_ROWS = 100;

/** A skill's column: headed by its label (its id is read too). */
export type SkillColumn = { id: string; label: string };

const ATTRIBUTES: AttributeKey[] = ["phys", "ref", "soc", "ment"];
const FOCUS_LABEL = { combat: "Combat", education: "Education", vehicles: "Vehicles" } as const;
const COL = {
  id: "Id",
  name: "Name",
  groups: "Groups",
  motivation: "Motivation",
  background: "Background",
  focus: "Learning focus",
  skillPoints: "Skill points",
  credits: "Credits",
  indomitable: "Indomitable",
  weapons: "Weapons",
  armour: "Armour",
  gear: "Gear",
  feats: "Feats",
  wounds: "Wounds",
  stress: "Stress",
  extra: "Nanomancy and empathy (JSON)",
  /** Older exports: everything below in one JSON cell. */
  data: "Data (JSON)",
  notes: "Notes",
} as const;

/** What the older "Data (JSON)" column held. */
const DATA_KEYS = ["weapons", "armours", "equippedArmourId", "inventory", "feats", "nanomancy", "empathy", "wounds", "stress"] as const;
type DataKey = (typeof DATA_KEYS)[number];
/** What the JSON column holds now (what doesn't fit a cell of its own). */
const EXTRA_KEYS = ["nanomancy", "empathy"] as const;

const norm = (s: string) => s.trim().toLowerCase();
const YES = new Set(["yes", "y", "true", "1", "x", "✓"]);

/** The skill columns: the rules' skills, then any other skill a character has (by its id). */
export function skillColumns(skills: SkillColumn[], sheets: Pick<CharacterSheet, "skills">[] = []): SkillColumn[] {
  const seen = new Set(skills.map((s) => s.id));
  const extra = sheets.flatMap((s) => Object.keys(s.skills ?? {})).filter((id) => !seen.has(id) && (seen.add(id), true));
  return [...skills, ...extra.map((id) => ({ id, label: id }))];
}

/** Characters as CSV. */
export function charactersToCsv(sheets: CharacterSheet[], skills: SkillColumn[]): string {
  const columns = skillColumns(skills, sheets);
  const rows: string[][] = [[
    COL.id, COL.name, COL.groups, COL.motivation, COL.background,
    ...ATTRIBUTES.map((a) => ATTRIBUTE_LABELS[a]), COL.focus, COL.skillPoints, COL.credits,
    ...columns.map((s) => s.label), COL.indomitable,
    COL.weapons, COL.armour, COL.gear, COL.feats, COL.wounds, COL.stress, COL.extra, COL.notes,
  ]];
  for (const sheet of sheets) {
    const data: Partial<Record<DataKey, unknown>> = {};
    for (const key of EXTRA_KEYS) {
      const value = sheet[key];
      if (value === undefined || (Array.isArray(value) && !value.length)) continue;
      // Nothing worth carrying: no field chosen, no effects or abilities.
      if (key === "nanomancy" && !sheet.nanomancy?.primaryField && !sheet.nanomancy?.knownEffects?.length && !sheet.nanomancy?.customEffects?.length) continue;
      if (key === "empathy" && !sheet.empathy?.abilities?.length) continue;
      data[key] = value;
    }
    rows.push([
      sheet.id,
      sheet.name,
      (sheet.tags ?? []).join(", "),
      sheet.motivation ?? "",
      sheet.background ?? "",
      ...ATTRIBUTES.map((a) => String(sheet.attributes?.[a] ?? 0)),
      sheet.learningFocus ? FOCUS_LABEL[sheet.learningFocus] : "",
      sheet.skillPoints === undefined ? "" : String(sheet.skillPoints),
      String(sheet.credits ?? 0),
      ...columns.map((s) => (sheet.skills?.[s.id] ? String(sheet.skills[s.id]) : "")),
      sheet.indomitable ? "yes" : "",
      ...Object.values(gearCells(sheet)),
      woundsCell(sheet.wounds),
      String(sheet.stress?.current ?? 0),
      Object.keys(data).length ? JSON.stringify(data) : "",
      sheet.notes ?? "",
    ]);
  }
  return toCsv(rows);
}

/**
 * A row's character: `update` is your character's id (merge into it), else a new character.
 * `lists`: the gear and feat names given (each list only if its column was there); `stress`: current Stress.
 */
export type CharacterCsvRow = { line: number; update: string | null; fields: Partial<CharacterSheet>; lists?: CsvGearLists; stress?: number };
export type CharacterCsvImport = { rows: CharacterCsvRow[]; problems: string[] };

/**
 * The fields each row sets. Blank attribute and skill cells are 0. A gear or feat column left out
 * of the file leaves an updated character's list as it is; a blank one empties it.
 */
export function csvToCharacters(text: string, skills: SkillColumn[], isMine: (id: string) => boolean, blank: () => CharacterSheet): CharacterCsvImport {
  let table: string[][];
  try {
    table = parseCsv(text);
  } catch (err) {
    return { rows: [], problems: [String((err as Error).message)] };
  }
  const [head, ...body] = table;
  if (!head) return { rows: [], problems: ["The file is empty."] };
  const index = new Map<string, number>();
  head.forEach((h, i) => index.set(norm(h), i));
  const at = (...labels: string[]) => labels.map((l) => index.get(norm(l))).find((i) => i !== undefined);
  if (at(COL.name, "name") === undefined) return { rows: [], problems: ['No "Name" column: export your characters as CSV to see the columns it uses.'] };
  // Skill columns: by label or id; any other column whose header is a skill id counts too.
  const skillAt = new Map<string, number>();
  for (const s of skills) {
    const i = at(s.label, s.id);
    if (i !== undefined) skillAt.set(s.id, i);
  }
  const problems: string[] = [];
  if (body.length > CHARACTER_CSV_MAX_ROWS) problems.push(`Only the first ${CHARACTER_CSV_MAX_ROWS} rows are read.`);

  const rows: CharacterCsvRow[] = [];
  body.slice(0, CHARACTER_CSV_MAX_ROWS).forEach((cells, i) => {
    const line = i + 2;
    const cell = (...labels: string[]) => {
      const c = at(...labels);
      return c === undefined ? "" : (cells[c] ?? "").trim();
    };
    const errors: string[] = [];
    const whole = (label: string, raw: string): number => {
      if (!raw) return 0;
      const n = Number(raw.replace(/^\+/, ""));
      if (!Number.isInteger(n)) errors.push(`${label} "${raw}" isn't a whole number.`);
      return Number.isInteger(n) ? n : 0;
    };
    const name = cell(COL.name, "name");
    if (!name) errors.push("No name.");
    const attributes = Object.fromEntries(ATTRIBUTES.map((a) => [a, whole(ATTRIBUTE_LABELS[a], cell(ATTRIBUTE_LABELS[a], a))])) as CharacterSheet["attributes"];
    const focusRaw = norm(cell(COL.focus, "learningFocus"));
    const learningFocus = (Object.keys(FOCUS_LABEL) as Array<keyof typeof FOCUS_LABEL>).find((f) => f === focusRaw);
    if (focusRaw && !learningFocus) errors.push(`Learning focus "${focusRaw}" isn't Combat, Education or Vehicles.`);
    const skillsOut: Record<string, number> = {};
    for (const [id, c] of skillAt) {
      const label = skills.find((s) => s.id === id)?.label ?? id;
      const v = whole(label, (cells[c] ?? "").trim());
      if (v) skillsOut[id] = v;
    }
    let data: Partial<Record<DataKey, unknown>> | null = null;
    const jsonLabel = at(COL.extra, "extra") !== undefined ? COL.extra : COL.data;
    const dataRaw = cell(COL.extra, "extra") || cell(COL.data, "data");
    if (dataRaw) {
      try {
        const parsed: unknown = JSON.parse(dataRaw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) errors.push(`"${jsonLabel}" must be a JSON object.`);
        else data = Object.fromEntries(DATA_KEYS.filter((k) => k in (parsed as object)).map((k) => [k, (parsed as Record<string, unknown>)[k]]));
      } catch {
        errors.push(`"${jsonLabel}" isn't valid JSON.`);
      }
    }
    // The plain columns win over the same things in an older JSON cell.
    const lists: CsvGearLists = {};
    const listColumns = [["weapons", COL.weapons, ["weapons"]], ["armour", COL.armour, ["armours", "equippedArmourId"]], ["gear", COL.gear, ["inventory"]], ["feats", COL.feats, ["feats"]]] as const;
    for (const [key, label, jsonKeys] of listColumns) {
      if (at(label) === undefined) continue;
      lists[key] = parseListCell(cell(label));
      if (data) for (const k of jsonKeys) delete data[k];
    }
    let wounds: CharacterSheet["wounds"] | undefined;
    if (at(COL.wounds) !== undefined) {
      const parsed = parseWoundsCell(cell(COL.wounds));
      if (parsed) wounds = parsed;
      else errors.push(`Wounds "${cell(COL.wounds)}" should read like "Light 1, Moderate 0, Heavy 0".`);
      if (data) delete data.wounds;
    }
    let stress: number | undefined;
    if (at(COL.stress) !== undefined) {
      stress = Math.max(0, whole(COL.stress, cell(COL.stress)));
      if (data) delete data.stress;
    }
    const skillPointsRaw = cell(COL.skillPoints, "skillPoints");
    const fields: Partial<CharacterSheet> = {
      name,
      tags: splitKeywords(cell(COL.groups, "tags")).map((t) => t.toLowerCase()),
      motivation: cell(COL.motivation, "motivation"),
      background: cell(COL.background, "background"),
      attributes,
      learningFocus,
      credits: whole(COL.credits, cell(COL.credits, "credits")),
      skills: skillsOut,
      indomitable: YES.has(norm(cell(COL.indomitable, "indomitable"))),
      notes: cell(COL.notes, "notes"),
      ...(skillPointsRaw ? { skillPoints: whole(COL.skillPoints, skillPointsRaw) } : {}),
      ...(data as Partial<CharacterSheet>),
      ...(wounds ? { wounds } : {}),
    };
    if (!errors.length) {
      const check = validateCharacterRecordV1(characterFromCsv(blank(), fields) as never);
      if (!check.ok) errors.push(...check.errors);
    }
    if (errors.length) {
      problems.push(`Row ${line}${name ? ` (${name})` : ""}: ${errors.join(" ")}`);
      return;
    }
    const id = cell(COL.id, "id");
    rows.push({ line, update: id && isMine(id) ? id : null, fields, ...(Object.keys(lists).length ? { lists } : {}), ...(stress !== undefined ? { stress } : {}) });
  });
  return { rows, problems };
}

/** `base` (a blank character, or yours as saved) with a row's fields. Id, pictures and dates stay. */
export function characterFromCsv(base: CharacterSheet, fields: Partial<CharacterSheet>): CharacterSheet {
  const merged: CharacterSheet = { ...base, ...fields, id: base.id, version: 1, images: base.images, createdAt: base.createdAt, updatedAt: base.updatedAt };
  for (const key of Object.keys(merged) as Array<keyof CharacterSheet>) {
    if (merged[key] === undefined) delete merged[key];
  }
  if (!merged.images) delete merged.images;
  return merged;
}

/** A row as a character: `base` with its fields, Stress and lists (names looked up; `leftOut`: names nothing matched). */
export function characterFromCsvRow(base: CharacterSheet, row: Pick<CharacterCsvRow, "fields" | "lists" | "stress">, catalog: CsvCatalog): { sheet: CharacterSheet; leftOut: string[] } {
  const sheet = characterFromCsv(base, row.fields);
  if (row.stress !== undefined) sheet.stress = { ...(base.stress ?? { cuf: 0, cufLoss: 0 }), current: row.stress };
  return withCsvGear(sheet, row.lists, catalog);
}

/** The rules' skills as columns: inherent, then each focus's learned skills (each once). */
export function rulesSkillColumns(data: { inherent: SkillColumn[]; learned: Record<string, SkillColumn[]> } | null): SkillColumn[] {
  if (!data) return [];
  const seen = new Set<string>();
  return [...data.inherent, ...Object.values(data.learned).flat()].filter((s) => !seen.has(s.id) && (seen.add(s.id), true)).map(({ id, label }) => ({ id, label }));
}
