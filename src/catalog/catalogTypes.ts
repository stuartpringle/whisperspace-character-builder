import type { ReactNode } from "react";
import type { GearData, HomebrewMark } from "../model/gearCatalog";
import type { EmpathyEntry, FeatEntry, HomebrewKind, LootTableEntry, NanomancyEntry, PregenEntry, EncounterEntry, HandoutEntry, RollTableEntry } from "../model/homebrew";

// What a catalog page (gear, feats) is made of: kinds (tabs) with columns, a filter, and rows built
// from the rules data merged with homebrew. Shared by gear/gearKinds and feats/featKinds.

export type CatalogData = { gear: GearData; feats: FeatEntry[]; nanomancy: NanomancyEntry[]; empathy: EmpathyEntry[]; pregens: PregenEntry[]; lootTables: LootTableEntry[]; encounters: EncounterEntry[]; handouts: HandoutEntry[]; rollTables: RollTableEntry[] };

/** The address of a rules-site page with an entry highlighted, scrolled to its section. */
export const rulesSearchLink = (pageUrl: string, anchor: string) => (name: string) =>
  `${pageUrl}?search=${encodeURIComponent(name)}#${anchor}`;

export type CatalogRow = {
  id: string;
  name: string;
  /** Column values by column id (null shows as "–"). */
  values: Record<string, string | number | null>;
  /** The value the kind's filter matches. */
  filterValue?: string;
  /** Rules text (effect, special rules). */
  text?: string;
  /** A picture shown when opened (a handout). */
  image?: string;
  /** Shown in place of text when opened (formatted handout text). */
  body?: ReactNode;
  keywords: string[];
  /** Further facts shown when opened. */
  facts: Array<{ label: string; value: string }>;
  /** Extra text the search looks in. */
  searchText: string;
  /** Set on homebrew entries (merged into the official lists by model/homebrew). */
  homebrew?: HomebrewMark;
  /** The homebrew kind this row is (or would be, as a starting point). */
  homebrewKind: HomebrewKind;
  /** The catalog entry itself, e.g. to start a homebrew version from. */
  entry: Record<string, unknown> & { name: string };
};

export type CatalogColumn = {
  id: string;
  label: string;
  numeric?: boolean;
  display: (row: CatalogRow) => string;
  sortValue: (row: CatalogRow) => string | number;
};

export type CatalogKind = {
  /** In the address: /gear/<id>. */
  id: string;
  label: string;
  noun: (n: number) => string;
  filterLabel?: string;
  /** Homebrew kinds made from this tab (hacking gear: rigs and software). */
  homebrewKinds: HomebrewKind[];
  /** Where an official entry is in the rules site. */
  rulesLink: (name: string) => string;
  /** Which keyword table explains this kind's keywords. */
  keywordTable?: "weapon" | "armour";
  columns: CatalogColumn[];
  rows: (data: CatalogData, ctx: { skillLabelById: Record<string, string> }) => CatalogRow[];
};

export const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
export const dash = "–";
export const credits = (n: number | null | undefined) => (typeof n === "number" ? `${n.toLocaleString()} cr` : dash);
export const text = (v: unknown) => (typeof v === "string" && v.trim() && v.trim() !== "-" ? v.trim() : "");
export const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export const column = (id: string, label: string, options: { numeric?: boolean; format?: (v: string | number | null) => string } = {}): CatalogColumn => ({
  id,
  label,
  numeric: options.numeric,
  display: (row) => {
    const v = row.values[id] ?? null;
    if (options.format) return options.format(v);
    return v === null || v === "" ? dash : String(v);
  },
  // Missing values sort last either way round.
  sortValue: (row) => {
    const v = row.values[id];
    if (v === null || v === undefined || v === "") return options.numeric ? Number.MAX_SAFE_INTEGER : "￿";
    return v;
  },
});
export const NAME = column("name", "Name");
export const COST = column("cost", "Cost", { numeric: true, format: (v) => credits(typeof v === "number" ? v : null) });
export const BULK = column("bulk", "Bulk", { numeric: true });
export const facts = (pairs: Array<[string, unknown]>) =>
  pairs.flatMap(([label, value]) => {
    const v = typeof value === "number" ? String(value) : text(value);
    return v ? [{ label, value: v }] : [];
  });
export const plural = (one: string, many = `${one}s`) => (n: number) => (n === 1 ? one : many);
