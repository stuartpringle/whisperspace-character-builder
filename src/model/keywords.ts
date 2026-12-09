// Looking up a keyword's rules text ("Piercing (2)" -> the Piercing (X) entry) in a keyword table
// (weapon_keywords.json, armour_keywords.json), shared by the builder steps and the gear catalog.

export type KeywordTable = Record<string, string>;

/** { name: description } from a keyword file's `keywords` list. */
export function keywordTable(payload: { keywords?: Array<{ name?: string; description?: string }> } | null | undefined): KeywordTable {
  const table: KeywordTable = {};
  for (const entry of payload?.keywords ?? []) {
    const name = String(entry?.name ?? "").trim();
    if (name) table[name] = String(entry?.description ?? "").trim();
  }
  return table;
}

const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();
/** A keyword's name without its value: "Resist (Ballistic 1)" -> "resist". */
export const keywordBase = (value: string) => normalize(value.replace(/\s*\(.*$/, ""));
const escapeRegex = (value: string) => value.replace(/[.*+?^()|[\]\\]/g, "\\$&");

/**
 * The rules text for `keyword`: an exact entry; else a template with X filled in
 * ("Piercing (X)" for "Piercing (2)", X replaced in the text); else the entry with the same
 * name ("Resist (Type X)" for "Resist (Ballistic 1)"). Null when the table doesn't have it.
 */
export function findKeywordText(table: KeywordTable, keywordRaw: string): string | null {
  const keyword = String(keywordRaw ?? "").trim();
  if (!keyword) return null;
  const entries = Object.entries(table);
  const exact = entries.find(([name]) => normalize(name) === normalize(keyword));
  if (exact?.[1]) return exact[1];
  for (const [template, description] of entries) {
    if (!template.includes("X")) continue;
    const match = keyword.match(new RegExp(`^${escapeRegex(template).replace(/X/g, "(.+?)")}$`, "i"));
    if (!match) continue;
    const value = match[1]?.trim();
    return value ? description.replace(/X/g, value) : description;
  }
  const base = keywordBase(keyword);
  const sameName = entries.find(([name]) => keywordBase(name) === base);
  return sameName?.[1] || null;
}

/** "Stun (1), Resist (Ballistic 1, Blade 1)" -> ["Stun (1)", "Resist (Ballistic 1, Blade 1)"]: commas inside brackets don't split. */
export function splitKeywords(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of String(text ?? "")) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      if (current.trim()) out.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}
