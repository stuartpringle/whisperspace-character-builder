import type { BuilderApp } from "../app/useBuilderApp";
import { CatalogPage, type CatalogConfig } from "../catalog/CatalogPage";
import { GEAR_KINDS, RULES_GEAR_URL } from "./gearKinds";
import { lootTableFromEntry, lootTableItemLabel, rollLootTable } from "@whisperspace/sdk";
import { alertDialog } from "../ui/dialogs";

/** Roll a loot table and show what came up (rolling again just means pressing Roll again). */
async function rollTable(entry: Record<string, unknown>) {
  const table = lootTableFromEntry(entry);
  const result = rollLootTable(table);
  const lines = [...result.items.map((x) => lootTableItemLabel(x.item, x.quantity)), ...(result.credits ? [`${result.credits.toLocaleString()} cr`] : [])];
  await alertDialog({
    title: `${table.name}: ${table.rolls} ${table.rolls === 1 ? "roll" : "rolls"}`,
    message: lines.length ? <ul className="loot-roll-result">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul> : "Nothing this time.",
  });
}

// /gear: every official weapon, armour piece, item, cyberware, narcotic and piece of hacking gear
// (the rules API's data, rebuilt by the rules pipeline) plus homebrew.

import { GEAR_PATH } from "../app/paths";

export { GEAR_PATH };

const GEAR_CATALOG: CatalogConfig = {
  path: GEAR_PATH,
  title: "Gear",
  subtitle: (
    <>
      Every weapon, armour piece and item in the rules, plus homebrew. <a href={RULES_GEAR_URL} target="_blank" rel="noreferrer">How gear works ↗</a>
    </>
  ),
  allLabel: "All gear",
  kinds: GEAR_KINDS,
  extraActions: (row) =>
    row.homebrewKind === "loottable" ? (
      <button type="button" onClick={() => void rollTable(row.entry)}>
        Roll
      </button>
    ) : null,
  status: (app) =>
    app.gearData ? { ready: true } : { ready: false, message: app.gearStatus === "error" ? app.gearError || "Couldn't load the gear lists." : undefined },
};

export function GearPage({ app }: { app: BuilderApp }) {
  return <CatalogPage app={app} config={GEAR_CATALOG} />;
}
