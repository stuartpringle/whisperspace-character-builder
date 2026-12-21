import type { BuilderApp } from "../app/useBuilderApp";
import { ENCOUNTERS_PATH } from "../app/paths";
import { CatalogPage, type CatalogConfig } from "../catalog/CatalogPage";
import { NAME, column, facts, plural, type CatalogKind } from "../catalog/catalogTypes";
import { encounterSize, encounterSummary, encounterToEntry, type EncounterLoot } from "@whisperspace/sdk";
import { lootRowLabel } from "../gear/gearKinds";
import { rollLoot } from "../gear/rollLoot";
import { NpcStatBlock } from "../bestiary/StatBlock";

// /encounters: groups of NPCs to put on the map together (homebrew kind "encounter"), with an
// optional loot table and ambush preset. Shared, copied and listed like other homebrew; the GM runs
// them from Owlbear's Encounters tab (tokens placed, Start combat ready, loot rolled).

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
      const gear = { weapons: data.gear.weapons.weapons, armour: data.gear.armour.armor };
      const size = encounterSize(e);
      const extras = [e.ambush ? "Ambush" : "", e.loot ? "Loot" : ""].filter(Boolean).join(", ");
      return {
        id: e.id,
        name: e.name,
        values: { name: e.name, who: encounterSummary(e), npcs: size.npcs, tier: size.maxTier, extras: extras || null },
        text: e.description,
        // The NPCs' stat blocks, from the copies the encounter carries (so they show even when the
        // NPC itself isn't yours or shared).
        body: (
          <>
            {e.description ? <p className="catalog-detail-text">{e.description}</p> : null}
            <div className="encounter-npcs">
              {e.groups.map((g, i) => (
                <details key={`${g.npc.id}-${i}`} className="encounter-npc">
                  <summary>
                    {g.count} × {g.npc.record.name} (Tier {g.npc.record.tier}{g.hidden ? ", hidden" : ""})
                  </summary>
                  <NpcStatBlock npc={g.npc.record} gear={gear} />
                </details>
              ))}
            </div>
          </>
        ),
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

export function EncountersPage({ app }: { app: BuilderApp }) {
  const config: CatalogConfig = {
    path: ENCOUNTERS_PATH,
    title: "Encounters",
    subtitle: "Groups of NPCs to put on the map together, with loot and an optional ambush. Run them from Owlbear's GM window (Encounters tab).",
    allLabel: "All encounters",
    kinds: [ENCOUNTER_KIND],
    sourceChips: true,
    extraActions: (row) => {
      const loot = (row.entry as unknown as { loot?: EncounterLoot }).loot;
      return loot ? (
        <button type="button" onClick={() => void rollLoot(loot)}>
          Roll loot
        </button>
      ) : null;
    },
    newLabelFromKind: true,
    status: () => ({ ready: true }),
  };
  return <CatalogPage app={app} config={config} />;
}
