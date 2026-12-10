import type { BuilderApp } from "../app/useBuilderApp";
import { PREGENS_PATH } from "../app/paths";
import { CatalogPage, type CatalogConfig } from "../catalog/CatalogPage";
import { NAME, column, facts, plural, text, type CatalogKind } from "../catalog/catalogTypes";

// /pregens: ready-to-play characters (homebrew kind "pregen": a character snapshot). Official
// pregens come first and say so; "Use this pregen" opens a copy in the builder to save as your own.

type Snapshot = {
  attributes?: Record<string, number>;
  skills?: Record<string, number>;
  feats?: Array<{ name?: string }>;
  weapons?: Array<{ name?: string }>;
  armours?: Array<{ name?: string }>;
  armour?: { name?: string };
  credits?: number;
  background?: string;
  motivation?: string;
};

const names = (list: Array<{ name?: string }> | undefined) => (list ?? []).map((x) => text(x?.name)).filter(Boolean).join(", ");
const attributesLabel = (a: Snapshot["attributes"]) =>
  a ? (["phys", "ref", "soc", "ment"] as const).map((k) => `${k.toUpperCase()} ${Number(a[k] ?? 0)}`).join(" · ") : "";

const PREGEN_KIND: CatalogKind = {
  id: "all",
  label: "Pregens",
  noun: plural("pregen"),
  homebrewKinds: ["pregen"],
  filterLabel: "Roles",
  rulesLink: () => "https://rules.whisperspace.com/character-creation/",
  columns: [NAME, column("role", "Role"), column("attributes", "Attributes"), column("skills", "Top skills")],
  rows: (data, { skillLabelById }) =>
    data.pregens.map((p) => {
      const c = p.character as Snapshot;
      const topSkills = Object.entries(c.skills ?? {})
        .filter(([, rank]) => Number(rank) > 0)
        .sort((x, y) => Number(y[1]) - Number(x[1]))
        .slice(0, 3)
        .map(([id, rank]) => `${skillLabelById[id] ?? id} ${rank}`)
        .join(", ");
      const armour = names(c.armours) || text(c.armour?.name);
      return {
        id: p.id,
        name: p.name,
        values: { name: p.name, role: p.role || null, attributes: attributesLabel(c.attributes) || null, skills: topSkills || null },
        filterValue: p.role || undefined,
        text: p.summary || undefined,
        keywords: [],
        facts: facts([
          ["Background", c.background],
          ["Motivation", c.motivation],
          ["Feats", names(c.feats)],
          ["Weapons", names(c.weapons)],
          ["Armour", armour],
          ["Credits", typeof c.credits === "number" ? `${c.credits.toLocaleString()} cr` : ""],
        ]),
        searchText: [p.role, p.summary, c.background, names(c.feats)].map(text).join(" "),
        homebrew: p.homebrew,
        homebrewKind: "pregen" as const,
        entry: { name: p.name, role: p.role, summary: p.summary, character: p.character },
      };
    }),
};

export function PregensPage({ app }: { app: BuilderApp }) {
  const config: CatalogConfig = {
    path: PREGENS_PATH,
    title: "Pregens",
    subtitle: "Ready-to-play characters: official ones, and ones players share. Use one to open a copy in the builder.",
    allLabel: "All pregens",
    kinds: [PREGEN_KIND],
    markOfficial: true,
    newLabel: "+ Share a pregen",
    sourceChips: true,
    noCopy: true,
    extraActions: (row) =>
      row.entry.character ? (
        <button type="button" onClick={() => void app.startFromPregen(row.entry.character as Record<string, unknown>)}>
          Use this pregen
        </button>
      ) : null,
    // My Characters → Share as pregen… arrives as /pregens?share=<characterId>.
    startFromQuery: (params) => {
      const characterId = params.get("share");
      return characterId ? { kinds: ["pregen"], existing: null, characterId } : null;
    },
    status: () => ({ ready: true }),
  };
  return <CatalogPage app={app} config={config} />;
}
