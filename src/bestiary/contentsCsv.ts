// CSV of what a list or module holds: one row per entry, "Type" (NPC, Homebrew or Rules), "Kind"
// (Weapon, Feat, …; an NPC's tier), "Name" and "Id" (an NPC's or homebrew entry's id, or a rules
// entry's key such as "weapon:pistol"). Reading it back finds each row's entry by its Id, or else by
// its name among the rules and your own NPCs and homebrew (Type and Kind narrow that down), so a
// spreadsheet of names ("Pistol", "Medkit", "Dock Guard") is enough to fill a list.
import { HOMEBREW_KIND_LABEL, moduleMemberKey } from "@whisperspace/sdk/platform-client";
import { parseOfficialKey } from "@whisperspace/sdk";
import { parseCsv, toCsv } from "../model/csv";

export type ContentsType = "npc" | "homebrew" | "official";
/** Something a list can hold: kind is a homebrew or rules entry's kind (weapon, feat, …). */
export type ContentsEntry = { type: ContentsType; id: string; name: string; kind?: string; tier?: number; /** Others can see it (not private). */ shared?: boolean };

export const CONTENTS_CSV_MAX_ROWS = 500;

const COL = { type: "Type", kind: "Kind", name: "Name", id: "Id" } as const;
const TYPE_LABEL: Record<ContentsType, string> = { npc: "NPC", homebrew: "Homebrew", official: "Rules" };
const TYPE_WORDS: Record<string, ContentsType> = {
  npc: "npc", npcs: "npc", homebrew: "homebrew", rules: "official", "core rules": "official", official: "official", "rules entry": "official",
};

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const kindLabel = (kind: string | undefined) => (kind ? (HOMEBREW_KIND_LABEL as Record<string, string>)[kind] ?? kind : "");
/** "an NPC", "a rules weapon", "a homebrew feat". */
const describe = (e: ContentsEntry) => (e.type === "npc" ? "an NPC" : `${e.type === "official" ? "a rules" : "a homebrew"} ${kindLabel(e.kind).toLowerCase() || "entry"}`);

/** The entries as CSV, sorted as given. */
export function contentsToCsv(entries: ContentsEntry[]): string {
  return toCsv([
    [COL.type, COL.kind, COL.name, COL.id],
    ...entries.map((e) => [TYPE_LABEL[e.type], e.type === "npc" ? (e.tier !== undefined ? `Tier ${e.tier}` : "") : kindLabel(e.kind), e.name, e.id]),
  ]);
}

/** Does this header row look like a contents CSV (Name, and Type or Id)? */
export function isContentsCsvHeader(head: string[]): boolean {
  const cols = new Set(head.map(norm));
  return cols.has("name") && (cols.has("type") || cols.has("id")) && !cols.has("section");
}

export type ContentsImport = { found: Array<ContentsEntry & { line: number }>; problems: string[] };

/**
 * The entries a contents CSV names. `known`: what rows can be found by name or id (the rules
 * entries, your NPCs and homebrew, what the list already holds). An NPC or homebrew id that isn't
 * among them is taken as given (someone's public entry: adding it says whether you can see it).
 */
export function csvToContents(text: string, known: ContentsEntry[]): ContentsImport {
  let table: string[][];
  try {
    table = parseCsv(text);
  } catch (err) {
    return { found: [], problems: [String((err as Error).message)] };
  }
  return tableToContents(table, known);
}

/** A row's entry, found by its id or name, or why it can't be. */
export type ContentsLookup = (row: { name: string; id: string; type: string; kind: string }) => { entry: ContentsEntry } | { error: string };

/** Finds entries among `known` (see csvToContents) by id, or by name narrowed by Type and Kind. */
export function contentsLookup(known: ContentsEntry[]): ContentsLookup {
  const byId = new Map(known.map((e) => [e.id, e] as const));
  const byName = new Map<string, ContentsEntry[]>();
  for (const e of known) {
    const key = norm(e.name);
    const same = byName.get(key) ?? [];
    if (!same.some((s) => s.type === e.type && s.id === e.id)) same.push(e);
    byName.set(key, same);
  }
  return ({ name, id, type: typeRaw, kind }) => {
    const type = typeRaw ? TYPE_WORDS[norm(typeRaw)] : undefined;
    if (typeRaw && !type) return { error: `Type "${typeRaw}" isn't NPC, Homebrew or Rules.` };
    if (!name && !id) return { error: "No name or id." };
    const kindRaw = norm(kind);
    const kindFits = (e: ContentsEntry) => !kindRaw || e.type === "npc" || norm(kindLabel(e.kind)) === kindRaw || norm(e.kind ?? "") === kindRaw;
    if (id) {
      const match = byId.get(id);
      if (parseOfficialKey(id) && !match) return { error: `"${id}" isn't in the rules.` };
      if (match && type && match.type !== type) return { error: `Id ${id} is ${describe(match)}, not ${typeRaw}.` };
      if (match) return { entry: match };
      if (type === "npc" || type === "homebrew") return { entry: { type, id, name: name || id } };
      return { error: `Id ${id} isn't one of yours or in the rules; put NPC or Homebrew under Type to add someone's public entry.` };
    }
    const matches = (byName.get(norm(name)) ?? []).filter((e) => (!type || e.type === type) && kindFits(e));
    if (!matches.length) return { error: `Nothing called "${name}"${type ? ` (${TYPE_LABEL[type]})` : ""} among the rules and your NPCs and homebrew.` };
    if (matches.length > 1) return { error: `More than one is called that (${[...new Set(matches.map(describe))].join(", ")}); add its Type, Kind or Id.` };
    return { entry: matches[0] };
  };
}

export function tableToContents(table: string[][], known: ContentsEntry[]): ContentsImport {
  const [head, ...body] = table;
  if (!head) return { found: [], problems: ["The file is empty."] };
  const index = new Map(head.map((h, i) => [norm(h), i] as const));
  if (index.get("name") === undefined && index.get("id") === undefined) return { found: [], problems: ['No "Name" column: export a list\'s contents to see the columns it uses.'] };
  const problems: string[] = [];
  if (body.length > CONTENTS_CSV_MAX_ROWS) problems.push(`Only the first ${CONTENTS_CSV_MAX_ROWS} rows are read.`);
  const lookup = contentsLookup(known);
  const found: ContentsImport["found"] = [];
  const seen = new Set<string>();
  body.slice(0, CONTENTS_CSV_MAX_ROWS).forEach((cells, i) => {
    const line = i + 2;
    const cell = (col: string) => {
      const at = index.get(norm(col));
      return at === undefined ? "" : (cells[at] ?? "").trim();
    };
    const row = { name: cell(COL.name), id: cell(COL.id), type: cell(COL.type), kind: cell(COL.kind) };
    const result = lookup(row);
    if ("error" in result) {
      const label = row.name || row.id;
      problems.push(`Row ${line}${label ? ` (${label})` : ""}: ${result.error}`);
      return;
    }
    const key = moduleMemberKey(result.entry);
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ ...result.entry, line });
  });
  return { found, problems };
}

/** "NPC", "Homebrew", "Rules": how a CSV names an entry's type. */
export const contentsTypeLabel = (type: ContentsType) => TYPE_LABEL[type];
