import { empathPathKeyLabel, empathyCostLabel, nanomancyCostLabel, nanomancyDcLabel, nanomancyFieldLabel, nanomancyStressLabel } from "@whisperspace/sdk";
import { NAME, column, facts, plural, rulesSearchLink, slug, text, type CatalogKind } from "../catalog/catalogTypes";

// The Feats & abilities catalog: the rules' feat table (Archetypes and Feats chapter), nanomantic
// effects and empathic abilities, each merged with homebrew.

export const RULES_FEATS_URL = "https://rules.whisperspace.com/archetypes-and-feats/";
export const RULES_NANOMANCY_URL = "https://rules.whisperspace.com/nanomancy/";
export const RULES_EMPATHY_URL = "https://rules.whisperspace.com/empaths/";

export const FEAT_KINDS: CatalogKind[] = [
  {
    id: "all",
    label: "Feats",
    noun: plural("feat"),
    homebrewKinds: ["feat"],
    filterLabel: "Categories",
    rulesLink: rulesSearchLink(RULES_FEATS_URL, "archetypes-and-feats"),
    columns: [NAME, column("category", "Category"), column("requirement", "Requires")],
    rows: (data) =>
      data.feats.map((f) => ({
        id: f.id || slug(f.name),
        name: f.name,
        values: { name: f.name, category: text(f.category) || null, requirement: text(f.requirement) || null },
        filterValue: text(f.category) || undefined,
        text: text(f.description) || undefined,
        keywords: [],
        facts: [],
        searchText: [f.category, f.requirement, f.description].map(text).join(" "),
        homebrew: f.homebrew,
        homebrewKind: "feat" as const,
        entry: f,
      })),
  },
  {
    id: "nanomantic-effects",
    label: "Nanomantic effects",
    noun: plural("nanomantic effect"),
    homebrewKinds: ["nanomancy"],
    filterLabel: "Fields",
    rulesLink: rulesSearchLink(RULES_NANOMANCY_URL, "nanomancy"),
    columns: [NAME, column("field", "Field"), column("dc", "DC"), column("range", "Range"), column("stress", "Stress"), column("actions", "Actions")],
    rows: (data) =>
      data.nanomancy.map((e) => ({
        id: e.id,
        name: e.name,
        values: {
          name: e.name,
          field: nanomancyFieldLabel(e.field),
          dc: nanomancyDcLabel(e.dc),
          range: e.range,
          stress: nanomancyStressLabel(e),
          actions: nanomancyCostLabel(e),
        },
        filterValue: nanomancyFieldLabel(e.field),
        text: e.summary || undefined,
        keywords: [],
        facts: [],
        searchText: [e.field, e.range, e.summary].join(" "),
        homebrew: e.homebrew,
        homebrewKind: "nanomancy" as const,
        entry: { ...e, dc: String(e.dc) },
      })),
  },
  {
    id: "empathic-abilities",
    label: "Empathic abilities",
    noun: plural("empathic ability", "empathic abilities"),
    homebrewKinds: ["empathy"],
    filterLabel: "Paths",
    rulesLink: rulesSearchLink(RULES_EMPATHY_URL, "empaths"),
    columns: [NAME, column("path", "Path"), column("dc", "DC"), column("range", "Range"), column("actions", "Actions")],
    rows: (data) =>
      data.empathy.map((a) => ({
        id: a.id,
        name: a.name,
        values: { name: a.name, path: empathPathKeyLabel(a.path), dc: text(a.dc) || null, range: text(a.range) || null, actions: empathyCostLabel(a) },
        filterValue: empathPathKeyLabel(a.path),
        text: a.text || undefined,
        keywords: [],
        facts: facts([["Feat", `Empath: ${empathPathKeyLabel(a.path)}`]]),
        searchText: [a.path, a.range, a.text].join(" "),
        homebrew: a.homebrew,
        homebrewKind: "empathy" as const,
        entry: a,
      })),
  },
];
