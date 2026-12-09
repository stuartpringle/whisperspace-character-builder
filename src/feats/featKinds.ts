import { NAME, column, plural, rulesSearchLink, slug, text, type CatalogKind } from "../catalog/catalogTypes";

// Feats in the catalog: the rules' feat table (Archetypes and Feats chapter) merged with homebrew.

export const RULES_FEATS_URL = "https://rules.whisperspace.com/archetypes-and-feats/";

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
];
