// CSV export and import for the bestiary: one row per NPC, one column per Competency (blank = +0),
// wounds and stress limit blank for the tier's own, tags "a, b", and attacks, armour, specials and
// tactics as JSON in "Data (JSON)". Pictures aren't carried (they belong to whoever drew them; an
// updated NPC keeps its own). "Id" is set on your own NPCs: a row with your id updates that NPC;
// any other row becomes a new private NPC. Records are checked with the sdk's validateNpcRecordV1.
import {
  NPC_COMPETENCY_IDS,
  NPC_COMPETENCY_LABELS,
  NPC_TIERS,
  NPC_TYPES,
  NPC_TYPE_LABELS,
  validateNpcRecordV1,
  type NpcRecordV1,
  type NpcTier,
  type NpcType,
} from "@whisperspace/sdk";
import { parseCsv, toCsv } from "../model/csv";
import { splitKeywords } from "../model/keywords";
import { blankNpc, canBeWhisperTouched, cleanNpc } from "./draft";
import { AI_COLUMN, aiCell, aiFromCell } from "../model/aiCsv";

export const NPC_CSV_MAX_ROWS = 300;

const COL = {
  id: "Id",
  name: "Name",
  tier: "Tier",
  type: "Type",
  whisperTouched: "Whisper-touched",
  faction: "Faction",
  movement: "Movement (ft)",
  light: "Light wounds",
  moderate: "Moderate wounds",
  heavy: "Heavy wounds",
  stressLimit: "Stress limit",
  tags: "Tags",
  description: "Description",
  data: "Data (JSON)",
  notes: "Notes",
} as const;

const HEADERS = [
  COL.id, COL.name, COL.tier, COL.type, COL.whisperTouched, COL.faction, COL.movement,
  ...NPC_COMPETENCY_IDS.map((id) => NPC_COMPETENCY_LABELS[id]),
  COL.light, COL.moderate, COL.heavy, COL.stressLimit, COL.tags, COL.description, COL.data, COL.notes, AI_COLUMN,
];

const num = (n: number | undefined) => (typeof n === "number" ? String(n) : "");

/** NPCs as CSV; `owned` NPCs carry their id (so a re-import updates them). */
export function npcsToCsv(npcs: Array<{ record: NpcRecordV1; owned: boolean }>): string {
  const rows: string[][] = [HEADERS];
  for (const { record: r, owned } of npcs) {
    const data: Record<string, unknown> = {};
    if (r.attacks?.length) data.attacks = r.attacks;
    if (r.armour?.length) data.armour = r.armour;
    if (r.specials?.length) data.specials = r.specials;
    if (r.tactics) data.tactics = r.tactics;
    rows.push([
      owned ? r.id : "",
      r.name,
      String(r.tier),
      NPC_TYPE_LABELS[r.type] ?? r.type,
      r.whisperTouched ? "yes" : "",
      r.faction ?? "",
      num(r.movement),
      ...NPC_COMPETENCY_IDS.map((id) => num(r.competencies?.[id] || undefined)),
      num(r.wounds?.light),
      num(r.wounds?.moderate),
      num(r.wounds?.heavy),
      num(r.stressLimit),
      (r.tags ?? []).join(", "),
      r.description ?? "",
      Object.keys(data).length ? JSON.stringify(data) : "",
      r.notes ?? "",
      aiCell(r),
    ]);
  }
  return toCsv(rows);
}

/** A row's NPC: `update` is your NPC's id (merge into it), else a new NPC. */
export type NpcCsvRow = { line: number; update: string | null; fields: Partial<NpcRecordV1> };
export type NpcCsvImport = { rows: NpcCsvRow[]; problems: string[] };

const norm = (s: string) => s.trim().toLowerCase();
const YES = new Set(["yes", "y", "true", "1", "x", "✓"]);

/** The fields a CSV row sets. Blank cells clear optional fields (a blank wound track = the tier's). */
export function csvToNpcs(text: string, isMine: (id: string) => boolean): NpcCsvImport {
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
  const at = (label: string, key?: string) => index.get(norm(label)) ?? (key ? index.get(norm(key)) : undefined);
  if (at(COL.name, "name") === undefined) return { rows: [], problems: ['No "Name" column: export a CSV from the bestiary to see the columns it uses.'] };
  const problems: string[] = [];
  if (body.length > NPC_CSV_MAX_ROWS) problems.push(`Only the first ${NPC_CSV_MAX_ROWS} rows are read.`);

  const rows: NpcCsvRow[] = [];
  body.slice(0, NPC_CSV_MAX_ROWS).forEach((cells, i) => {
    const line = i + 2;
    const cell = (label: string, key?: string) => {
      const c = at(label, key);
      return c === undefined ? "" : (cells[c] ?? "").trim();
    };
    const errors: string[] = [];
    const number = (label: string, key: string): number | undefined => {
      const raw = cell(label, key);
      if (!raw) return undefined;
      const n = Number(raw.replace(/^\+/, ""));
      if (!Number.isFinite(n)) errors.push(`${label} "${raw}" isn't a number.`);
      return Number.isFinite(n) ? n : undefined;
    };

    const name = cell(COL.name, "name");
    if (!name) errors.push("No name.");
    const tierRaw = cell(COL.tier, "tier") || "1";
    const tier = Number(tierRaw.replace(/^tier\s*/i, "")) as NpcTier;
    if (!NPC_TIERS.includes(tier)) errors.push(`Tier "${tierRaw}" isn't 0–5.`);
    const typeRaw = cell(COL.type, "type") || "human";
    const type = NPC_TYPES.find((t) => t === norm(typeRaw) || norm(NPC_TYPE_LABELS[t]) === norm(typeRaw)) as NpcType | undefined;
    if (!type) errors.push(`Type "${typeRaw}" isn't one of ${NPC_TYPES.map((t) => NPC_TYPE_LABELS[t]).join(", ")}.`);

    const competencies: NpcRecordV1["competencies"] = {};
    for (const id of NPC_COMPETENCY_IDS) {
      const v = number(NPC_COMPETENCY_LABELS[id], id);
      if (v) competencies[id] = v;
    }
    const light = number(COL.light, "light");
    const moderate = number(COL.moderate, "moderate");
    const heavy = number(COL.heavy, "heavy");
    const someWounds = light !== undefined || moderate !== undefined || heavy !== undefined;
    if (someWounds && (light === undefined || moderate === undefined || heavy === undefined)) errors.push("Give all three wound counts, or none (the tier's).");

    let data: Record<string, unknown> = {};
    const dataRaw = cell(COL.data, "data");
    if (dataRaw) {
      try {
        const parsed: unknown = JSON.parse(dataRaw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) errors.push(`"${COL.data}" must be a JSON object.`);
        else data = parsed as Record<string, unknown>;
      } catch {
        errors.push(`"${COL.data}" isn't valid JSON.`);
      }
    }
    const tags = splitKeywords(cell(COL.tags, "tags"));
    const fields: Partial<NpcRecordV1> = {
      name,
      tier,
      type: type ?? "human",
      whisperTouched: type && canBeWhisperTouched(type) && YES.has(norm(cell(COL.whisperTouched, "whisperTouched"))) ? true : undefined,
      faction: cell(COL.faction, "faction") || undefined,
      movement: number(COL.movement, "movement"),
      competencies,
      wounds: someWounds && light !== undefined && moderate !== undefined && heavy !== undefined ? { light, moderate, heavy } : undefined,
      stressLimit: number(COL.stressLimit, "stressLimit"),
      tags: tags.length ? tags : undefined,
      description: cell(COL.description, "description") || undefined,
      notes: cell(COL.notes, "notes") || undefined,
      attacks: Array.isArray(data.attacks) ? (data.attacks as NpcRecordV1["attacks"]) : [],
      armour: Array.isArray(data.armour) ? (data.armour as NpcRecordV1["armour"]) : [],
      specials: Array.isArray(data.specials) ? (data.specials as NpcRecordV1["specials"]) : [],
      tactics: data.tactics && typeof data.tactics === "object" ? (data.tactics as NpcRecordV1["tactics"]) : undefined,
      // Without the column an updated NPC keeps its own word on AI use.
      ...(at(AI_COLUMN) === undefined ? {} : { aiUse: undefined, aiNote: undefined, ...aiFromCell(cell(AI_COLUMN)) }),
    };
    if (!errors.length) {
      const check = validateNpcRecordV1(npcFromCsv(blankNpc(), fields));
      if (!check.ok) errors.push(...check.errors);
    }
    if (errors.length) {
      problems.push(`Row ${line}${name ? ` (${name})` : ""}: ${errors.join(" ")}`);
      return;
    }
    const id = cell(COL.id, "id");
    rows.push({ line, update: id && isMine(id) ? id : null, fields });
  });
  return { rows, problems };
}

/** `base` (a blank NPC, or yours as saved) with a row's fields, cleaned for saving. Pictures stay. */
export function npcFromCsv(base: NpcRecordV1, fields: Partial<NpcRecordV1>): NpcRecordV1 {
  const merged: NpcRecordV1 = { ...base, ...fields, id: base.id, version: 1, images: base.images, createdAt: base.createdAt, updatedAt: base.updatedAt };
  for (const key of Object.keys(merged) as Array<keyof NpcRecordV1>) {
    if (merged[key] === undefined) delete merged[key];
  }
  return cleanNpc(merged);
}
