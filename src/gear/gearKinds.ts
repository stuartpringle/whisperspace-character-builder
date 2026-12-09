import { BULK, COST, NAME, column, dash, facts, num, plural, rulesSearchLink, slug, text, type CatalogKind } from "../catalog/catalogTypes";

// How each kind of gear shows in the catalog: its columns, the one filter it offers, and the
// details shown when a row is opened. Rows come from the rules API's data files (GearData) merged
// with homebrew (model/homebrew).

export const RULES_GEAR_URL = "https://rules.whisperspace.com/equipment-gear/";
const inRules = (anchor: string) => rulesSearchLink(RULES_GEAR_URL, anchor);

export const GEAR_KINDS: CatalogKind[] = [
  {
    id: "weapons",
    homebrewKinds: ["weapon"],
    keywordTable: "weapon",
    label: "Weapons",
    noun: plural("weapon"),
    rulesLink: inRules("gear-list"),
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
      (data.gear.weapons?.weapons ?? []).map((w) => {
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
    keywordTable: "armour",
    label: "Armour",
    noun: plural("piece of armour", "pieces of armour"),
    rulesLink: inRules("gear-list"),
    columns: [NAME, column("protection", "Protection", { numeric: true }), column("durability", "Durability", { numeric: true }), BULK, COST],
    rows: (data) =>
      (data.gear.armour?.armor ?? []).map((a) => {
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
    rulesLink: inRules("gear-list"),
    columns: [NAME, column("uses", "Uses"), BULK, COST],
    rows: (data) =>
      (data.gear.items?.items ?? []).map((i) => ({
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
    rulesLink: inRules("gear-list"),
    filterLabel: "Tiers",
    columns: [NAME, column("tier", "Tier", { numeric: true }), column("install", "Install DC", { numeric: true }), column("impact", "Impact"), COST],
    rows: (data) =>
      (data.gear.cyberware?.cyberware ?? []).map((c) => ({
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
    rulesLink: inRules("social-impact"),
    columns: [NAME, column("uses", "Uses", { numeric: true }), column("addiction", "Addiction", { numeric: true }), column("legality", "Legality"), BULK, COST],
    rows: (data) =>
      (data.gear.narcotics?.narcotics ?? []).map((n) => ({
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
    rulesLink: inRules("hacking-equipment"),
    filterLabel: "Types",
    columns: [NAME, column("type", "Type"), column("tier", "Tier", { numeric: true }), BULK, COST],
    rows: (data) => [
      ...(data.gear.hacking?.rigs ?? []).map((r) => ({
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
      ...(data.gear.hacking?.software ?? []).map((s) => ({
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
