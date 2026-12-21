// CSV export and import for the catalog pages (Gear, Feats, Encounters, Handouts, Pregens): one
// column per editor field (homebrewForm's HOMEBREW_FIELDS, as the form shows them: keywords
// "a, b"), gameplay effects one per line, everything else the entry holds (a pregen's character,
// loot rows, an encounter's groups/loot/ambush, a handout's picture) as JSON in "Data (JSON)", and
// the maker's notes. "Id" is set on your own homebrew: importing a row with your id updates that
// entry; any other row becomes new private homebrew (official and others' rows import as copies).
import type { HomebrewEntry, HomebrewInput, HomebrewItem, HomebrewKind } from "@whisperspace/sdk/platform-client";
import { HOMEBREW_FIELDS, HOMEBREW_HAS_EFFECTS, HOMEBREW_KIND_LABEL, fromForm, isStructuredField, toForm } from "./homebrewForm";
import { parseCsv, toCsv } from "../model/csv";
import type { CatalogRow } from "./catalogTypes";
import { AI_COLUMN, aiCell, aiFromCell } from "../model/aiCsv";

export const CSV_IMPORT_MAX_ROWS = 300;

const ID = "Id";
const KIND = "Kind";
const EFFECTS = "Gameplay effects";
const DATA = "Data (JSON)";
const NOTES = "Notes";

type FlatColumn = { key: string; label: string };

/** The editor's plain fields across these kinds, name first, each once (by key). */
function flatColumns(kinds: HomebrewKind[]): FlatColumn[] {
  const seen = new Map<string, FlatColumn>();
  for (const kind of kinds) {
    for (const field of HOMEBREW_FIELDS[kind]) {
      if (isStructuredField(field.type) || seen.has(field.key)) continue;
      seen.set(field.key, { key: field.key, label: field.label });
    }
  }
  return [...seen.values()];
}

const flatKeys = (kind: HomebrewKind) => new Set(HOMEBREW_FIELDS[kind].filter((f) => !isStructuredField(f.type)).map((f) => f.key));
const hasData = (kinds: HomebrewKind[]) => kinds.some((k) => HOMEBREW_FIELDS[k].some((f) => isStructuredField(f.type)));
/** Fields the catalog adds to an entry that aren't the entry's own. */
const NOT_ENTRY = new Set(["id", "homebrew", "gameplayEffects"]);

function headers(kinds: HomebrewKind[]): string[] {
  return [
    ID,
    ...(kinds.length > 1 ? [KIND] : []),
    ...flatColumns(kinds).map((c) => c.label),
    ...(kinds.some((k) => HOMEBREW_HAS_EFFECTS[k]) ? [EFFECTS] : []),
    ...(hasData(kinds) ? [DATA] : []),
    NOTES,
    AI_COLUMN,
  ];
}

/** The rows as CSV, in the order shown. `itemOf` finds a row's homebrew item (for its notes). */
export function catalogToCsv(kinds: HomebrewKind[], rows: CatalogRow[], itemOf: (row: CatalogRow) => HomebrewItem | undefined): string {
  const columns = flatColumns(kinds);
  const out: string[][] = [headers(kinds)];
  for (const row of rows) {
    const kind = row.homebrewKind;
    const item = itemOf(row);
    const form = toForm(kind, row.entry as Partial<HomebrewEntry>);
    const own = flatKeys(kind);
    const effects = Array.isArray(row.entry.gameplayEffects) ? (row.entry.gameplayEffects as string[]) : [];
    const data: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row.entry)) {
      if (!own.has(key) && !NOT_ENTRY.has(key) && value !== undefined) data[key] = value;
    }
    out.push([
      item?.owned ? item.id : "",
      ...(kinds.length > 1 ? [kind] : []),
      ...columns.map((c) => (own.has(c.key) ? form[c.key] ?? "" : "")),
      ...(kinds.some((k) => HOMEBREW_HAS_EFFECTS[k]) ? [effects.join("\n")] : []),
      ...(hasData(kinds) ? [Object.keys(data).length ? JSON.stringify(data) : ""] : []),
      item?.description ?? "",
      aiCell(item),
    ]);
  }
  return toCsv(out);
}

export type CsvImportRow = { line: number; id: string | null; input: HomebrewInput };
export type CsvImport = { rows: CsvImportRow[]; problems: string[] };

const norm = (s: string) => s.trim().toLowerCase();

/** Which kind a "Kind" cell names (an id like "rig" or a label like "Hacking rig"). */
function kindFrom(cell: string, kinds: HomebrewKind[]): HomebrewKind | null {
  const c = norm(cell);
  return kinds.find((k) => k === c || norm(HOMEBREW_KIND_LABEL[k]) === c) ?? null;
}

/**
 * A CSV file as homebrew to create or update. Columns are matched by heading (the export's, or a
 * field's key), in any order; unknown columns are ignored. `owned` finds your own entry by id:
 * a row whose id isn't yours becomes a new entry. Notes left out keep an updated entry's notes.
 */
export function csvToHomebrew(text: string, kinds: HomebrewKind[], owned: (id: string) => HomebrewItem | undefined): CsvImport {
  const problems: string[] = [];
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
  const columns = flatColumns(kinds);
  const col = (label: string, key?: string) => index.get(norm(label)) ?? (key ? index.get(norm(key)) : undefined);
  const nameCol = col("Name", "name");
  if (nameCol === undefined) return { rows: [], problems: ['No "Name" column: export a CSV from this page to see the columns it uses.'] };
  if (body.length > CSV_IMPORT_MAX_ROWS) problems.push(`Only the first ${CSV_IMPORT_MAX_ROWS} rows are read.`);

  const rows: CsvImportRow[] = [];
  body.slice(0, CSV_IMPORT_MAX_ROWS).forEach((cells, i) => {
    const line = i + 2;
    const cell = (at: number | undefined) => (at === undefined ? "" : cells[at] ?? "");
    const kindCell = cell(col(KIND, "kind"));
    const kind = kinds.length === 1 ? kinds[0] : kindFrom(kindCell, kinds);
    if (!kind) {
      problems.push(`Row ${line}: "${kindCell || "(blank)"}" isn't one of ${kinds.map((k) => HOMEBREW_KIND_LABEL[k]).join(", ")}.`);
      return;
    }
    const values: Record<string, string> = {};
    for (const c of columns) values[c.key] = cell(col(c.label, c.key));
    const effects = cell(col(EFFECTS, "gameplayEffects")).split(/\r?\n/).map((e) => e.trim()).filter(Boolean);
    const made = fromForm(kind, values, effects);
    if ("errors" in made) {
      problems.push(`Row ${line}: ${made.errors.join(" ")}`);
      return;
    }
    const entry = made.entry;
    const dataCell = cell(col(DATA, "data")).trim();
    if (dataCell) {
      let data: unknown;
      try {
        data = JSON.parse(dataCell);
      } catch {
        problems.push(`Row ${line}: "${DATA}" isn't valid JSON.`);
        return;
      }
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        problems.push(`Row ${line}: "${DATA}" must be a JSON object.`);
        return;
      }
      const own = flatKeys(kind);
      for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
        if (!own.has(key) && !NOT_ENTRY.has(key)) entry[key] = value as HomebrewEntry[string];
      }
    }
    const idCell = cell(col(ID, "id")).trim();
    const mine = idCell ? owned(idCell) : undefined;
    const notesAt = col(NOTES, "description");
    const description = notesAt === undefined ? mine?.description ?? null : cell(notesAt).trim() || null;
    if (mine && mine.kind !== kind) {
      problems.push(`Row ${line}: its id is your ${HOMEBREW_KIND_LABEL[mine.kind]}, not a ${HOMEBREW_KIND_LABEL[kind]}.`);
      return;
    }
    // Without the column an updated entry keeps its own word on AI use.
    const aiAt = col(AI_COLUMN);
    const ai = aiAt === undefined ? { aiUse: mine?.aiUse, aiNote: mine?.aiNote } : aiFromCell(cell(aiAt));
    const aiInput = { aiUse: ai.aiUse ?? null, aiNote: ai.aiUse ? ai.aiNote ?? null : null };
    rows.push({ line, id: mine ? mine.id : null, input: mine ? { kind, entry, description, ...aiInput } : { kind, entry, description, ...aiInput, visibility: "private" } });
  });
  return { rows, problems };
}
