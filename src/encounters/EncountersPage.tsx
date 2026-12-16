import { HandoutText } from "../catalog/HandoutText";
import type { BuilderApp } from "../app/useBuilderApp";
import { ENCOUNTERS_PATH } from "../app/paths";
import { CatalogPage, type CatalogConfig } from "../catalog/CatalogPage";
import { NAME, column, facts, plural, type CatalogKind } from "../catalog/catalogTypes";
import { encounterSize, encounterSummary, encounterToEntry } from "@whisperspace/sdk";
import { lootRowLabel } from "../gear/gearKinds";

// /encounters: groups of NPCs to put on the map together (homebrew kind "encounter"), with an
// optional loot table and ambush preset. Shared, copied and listed like other homebrew; the GM runs
// them from Owlbear's Bestiary tab (tokens placed, Start combat ready, loot rolled).

const AMBUSH_LABEL = { npc: "The NPCs ambush", pc: "The characters ambush" } as const;

const ENCOUNTER_KIND: CatalogKind = {
  id: "all",
  label: "Encounters",
  noun: plural("encounter"),
  homebrewKinds: ["encounter"],
  rulesLink: () => "https://rules.whisperspace.com/combat/",
  columns: [NAME, column("who", "Who"), column("npcs", "NPCs", { numeric: true }), column("tier", "Top tier", { numeric: true }), column("extras", "Extras")],
  rows: (data) =>
    data.encounters.map((e) => {
      const size = encounterSize(e);
      const extras = [e.ambush ? "Ambush" : "", e.loot ? "Loot" : ""].filter(Boolean).join(", ");
      return {
        id: e.id,
        name: e.name,
        values: { name: e.name, who: encounterSummary(e), npcs: size.npcs, tier: size.maxTier, extras: extras || null },
        text: e.description,
        keywords: [],
        facts: facts([
          ...e.groups.map((g) => [
            g.count > 1 ? `${g.count} ×` : "1 ×",
            `${g.npc.record.name} (Tier ${g.npc.record.tier}${g.hidden ? ", hidden" : ""})`,
          ] as [string, string]),
          ["Ambush", e.ambush ? `${AMBUSH_LABEL[e.ambush.ambushers]}${e.ambush.severity ? `, severity ${e.ambush.severity}` : " (severity rolled)"}` : ""],
          ["Loot", e.loot ? `${e.loot.name}: ${e.loot.rows.map(lootRowLabel).join(", ")}` : ""],
        ]),
        searchText: `${encounterSummary(e)} ${e.description ?? ""}`,
        homebrew: e.homebrew,
        homebrewKind: "encounter" as const,
        entry: { ...encounterToEntry(e), name: e.name },
      };
    }),
};

const HANDOUT_KIND: CatalogKind = {
  id: "handouts",
  label: "Handouts",
  noun: plural("handout"),
  homebrewKinds: ["handout"],
  rulesLink: () => "https://rules.whisperspace.com/",
  columns: [NAME, column("contents", "Contents")],
  rows: (data) =>
    data.handouts.map((h) => ({
      id: h.id,
      name: h.name,
      values: { name: h.name, contents: [h.text ? "Text" : "", h.image ? "Picture" : ""].filter(Boolean).join(" + ") },
      text: h.text,
      body: h.text ? <HandoutText text={h.text} font={h.font} /> : undefined,
      image: h.image,
      keywords: [],
      facts: [],
      searchText: h.text ?? "",
      homebrew: h.homebrew,
      homebrewKind: "handout" as const,
      entry: { name: h.name, ...(h.text ? { text: h.text } : {}), ...(h.image ? { image: h.image } : {}), ...(h.font ? { font: h.font } : {}) },
    })),
};

export function EncountersPage({ app }: { app: BuilderApp }) {
  const config: CatalogConfig = {
    path: ENCOUNTERS_PATH,
    title: "Encounters & handouts",
    subtitle: "Encounters: groups of NPCs to put on the map together, with loot and an optional ambush. Handouts: text and pictures to show the players. Both run from Owlbear's GM window.",
    allLabel: "All encounters",
    kinds: [ENCOUNTER_KIND, HANDOUT_KIND],
    bareFirstKind: true,
    sourceChips: true,
    newLabelFromKind: true,
    status: () => ({ ready: true }),
  };
  return <CatalogPage app={app} config={config} />;
}
