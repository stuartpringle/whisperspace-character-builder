import type { GearData, HomebrewMark } from "../model/gearCatalog";
import type { HomebrewKind } from "../model/homebrew";

// How each kind of gear shows in the catalog: its columns, the one filter it offers, and the
// details shown when a row is opened. Rows come from the rules API's data files (GearData).

export type GearKindId = "weapons" | "armour" | "items" | "cyberware" | "narcotics" | "hacking";

export type GearRow = {
  id: string;
  name: string;
  /** Column values by column id (null shows as "–"). */
  values: Record<string, string | number | null>;
  /** The value the kind's filter matches. */
  filterValue?: string;
  /** Rules text (effect, special rules). */
  text?: string;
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

export type GearColumn = {
  id: string;
  label: string;
  numeric?: boolean;
  display: (row: GearRow) => string;
  sortValue: (row: GearRow) => string | number;
};

export type GearKind = {
  id: GearKindId;
  label: string;
  noun: (n: number) => string;
  filterLabel?: string;
  /** Homebrew kinds made from this tab (hacking gear: rigs and software). */
  homebrewKinds: HomebrewKind[];
  /** The section of the rules site's Equipment & Gear page that holds this kind's table. */
  rulesAnchor: string;
  columns: GearColumn[];
  rows: (data: GearData, ctx: { skillLabelById: Record<string, string> }) => GearRow[];
};

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
const dash = "–";
const credits = (n: number | null | undefined) => (typeof n === "number" ? `${n.toLocaleString()} cr` : dash);
const text = (v: unknown) => (typeof v === "string" && v.trim() && v.trim() !== "-" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

const column = (id: string, label: string, options: { numeric?: boolean; format?: (v: string | number | null) => string } = {}): GearColumn => ({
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
const NAME = column("name", "Name");
const COST = column("cost", "Cost", { numeric: true, format: (v) => credits(typeof v === "number" ? v : null) });
const BULK = column("bulk", "Bulk", { numeric: true });
const facts = (pairs: Array<[string, unknown]>) =>
  pairs.flatMap(([label, value]) => {
    const v = typeof value === "number" ? String(value) : text(value);
    return v ? [{ label, value: v }] : [];
  });
const plural = (one: string, many = `${one}s`) => (n: number) => (n === 1 ? one : many);

export const GEAR_KINDS: GearKind[] = [
  {
    id: "weapons",
    homebrewKinds: ["weapon"],
    label: "Weapons",
    noun: plural("weapon"),
    rulesAnchor: "gear-list",
    filterLabel: "Classes",
    columns: [
      NAME,
      column("class", "Class"),
      column("dc", "DC", { numeric: true }),
      column("damage", "Dmg", { numeric: true }),
      column("range", "Range"),
      column("ammo", "Ammo", { numeric: true, format: (v) => (v ? String(v) : dash) }),
      BULK,
      column("damageType", "Type"),
      COST,
    ],
    rows: (data, { skillLabelById }) =>
      (data.weapons?.weapons ?? []).map((w) => {
        const className = w.skillId ? skillLabelById[w.skillId] ?? w.skillId : "";
        return {
          id: w.id || slug(w.name),
          name: w.name,
          homebrew: w.homebrew,
          homebrewKind: "weapon" as const,
          entry: w,
          values: {
            name: w.name,
            class: className || null,
            dc: num(w.useDC),
            damage: num(w.damage),
            range: text(w.range) || null,
            ammo: num(w.ammo),
            bulk: num(w.bulk),
            damageType: text(w.damageType) || null,
            cost: num(w.cost),
          },
          filterValue: className || undefined,
          keywords: w.keywords ?? [],
          facts: facts([["Requires", w.req]]),
          searchText: [className, w.damageType, ...(w.keywords ?? [])].join(" "),
        };
      }),
  },
  {
    id: "armour",
    homebrewKinds: ["armour"],
    label: "Armour",
    noun: plural("piece of armour", "pieces of armour"),
    rulesAnchor: "gear-list",
    columns: [NAME, column("protection", "Protection", { numeric: true }), column("durability", "Durability", { numeric: true }), BULK, COST],
    rows: (data) =>
      (data.armour?.armor ?? []).map((a) => {
        const keywords = a.keywords ?? [];
        // Traits that are all keywords are explained one by one; other text is shown as is.
        const special = text(a.special);
        const showSpecial = special && special.toLowerCase() !== "none" && keywords.join(", ") !== special;
        return {
          id: a.id || slug(a.name),
          name: a.name,
          homebrew: a.homebrew,
          homebrewKind: "armour" as const,
          entry: a,
          values: { name: a.name, protection: num(a.protection), durability: num(a.durability), bulk: num(a.bulk), cost: num(a.cost) },
          text: showSpecial ? special : undefined,
          keywords,
          facts: facts([["Requires", a.req]]),
          searchText: [special, ...keywords].join(" "),
        };
      }),
  },
  {
    id: "items",
    homebrewKinds: ["item"],
    label: "Items",
    noun: plural("item"),
    rulesAnchor: "gear-list",
    columns: [NAME, column("uses", "Uses"), BULK, COST],
    rows: (data) =>
      (data.items?.items ?? []).map((i) => ({
        id: i.id || slug(i.name),
        name: i.name,
        homebrew: i.homebrew,
        homebrewKind: "item" as const,
        entry: i,
        values: { name: i.name, uses: text(i.uses) || null, bulk: num(i.bulk), cost: num(i.cost) },
        text: text(i.effect) || undefined,
        keywords: [],
        facts: [],
        searchText: text(i.effect),
      })),
  },
  {
    id: "cyberware",
    homebrewKinds: ["cyberware"],
    label: "Cyberware",
    noun: plural("implant"),
    rulesAnchor: "gear-list",
    filterLabel: "Tiers",
    columns: [NAME, column("tier", "Tier", { numeric: true }), column("install", "Install DC", { numeric: true }), column("impact", "Impact"), COST],
    rows: (data) =>
      (data.cyberware?.cyberware ?? []).map((c) => ({
        id: c.id || slug(c.name),
        name: c.name,
        homebrew: c.homebrew,
        homebrewKind: "cyberware" as const,
        entry: c,
        values: { name: c.name, tier: num(c.tier), install: num(c.installationDifficulty), impact: text(c.physicalImpact) || null, cost: num(c.cost) },
        filterValue: typeof c.tier === "number" ? `Tier ${c.tier}` : undefined,
        text: text(c.effect) || undefined,
        keywords: [],
        facts: facts([["Requires", c.requirements], ["Physical impact", c.physicalImpact]]),
        searchText: [c.effect, c.physicalImpact, c.requirements].map(text).join(" "),
      })),
  },
  {
    id: "narcotics",
    homebrewKinds: ["narcotic"],
    label: "Narcotics",
    noun: plural("narcotic"),
    // The rulebook keeps the narcotics table in this section.
    rulesAnchor: "social-impact",
    columns: [NAME, column("uses", "Uses", { numeric: true }), column("addiction", "Addiction", { numeric: true }), column("legality", "Legality"), BULK, COST],
    rows: (data) =>
      (data.narcotics?.narcotics ?? []).map((n) => ({
        id: n.id || slug(n.name),
        name: n.name,
        homebrew: n.homebrew,
        homebrewKind: "narcotic" as const,
        entry: n,
        values: { name: n.name, uses: num(n.uses), addiction: num(n.addictionScore), legality: text(n.legality) || null, bulk: num(n.bulk), cost: num(n.cost) },
        text: text(n.effect) || undefined,
        keywords: [],
        facts: [],
        searchText: [n.effect, n.legality].map(text).join(" "),
      })),
  },
  {
    id: "hacking",
    homebrewKinds: ["rig", "software"],
    label: "Hacking gear",
    noun: plural("piece of hacking gear", "pieces of hacking gear"),
    rulesAnchor: "hacking-equipment",
    filterLabel: "Types",
    columns: [NAME, column("type", "Type"), column("tier", "Tier", { numeric: true }), BULK, COST],
    rows: (data) => [
      ...(data.hacking?.rigs ?? []).map((r) => ({
        id: r.id || slug(r.name),
        name: r.name,
        homebrew: r.homebrew,
        homebrewKind: "rig" as const,
        entry: r,
        values: { name: r.name, type: "Rig", tier: num(r.systemTierAccess), bulk: num(r.bulk), cost: num(r.cost) },
        filterValue: "Rig",
        keywords: [],
        facts: facts([["System tier access", r.systemTierAccess], ["Max software tier", r.maxSoftwareTier]]),
        searchText: "rig",
      })),
      ...(data.hacking?.software ?? []).map((s) => ({
        id: s.id || slug(s.name),
        name: s.name,
        homebrew: s.homebrew,
        homebrewKind: "software" as const,
        entry: s,
        values: { name: s.name, type: "Software", tier: num(s.tier), bulk: null, cost: num(s.cost) },
        filterValue: "Software",
        text: text(s.notes) || undefined,
        keywords: [],
        facts: [],
        searchText: `software ${text(s.notes)}`,
      })),
    ],
  },
];
