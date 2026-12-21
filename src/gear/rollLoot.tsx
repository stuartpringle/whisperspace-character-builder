import { lootTableItemLabel, rollLootTable, type LootTable } from "@whisperspace/sdk";
import { alertDialog } from "../ui/dialogs";

/** Roll a loot table and show what came up (rolling again just means pressing Roll again). */
export async function rollLoot(table: LootTable) {
  const result = rollLootTable(table);
  const lines = [...result.items.map((x) => lootTableItemLabel(x.item, x.quantity)), ...(result.credits ? [`${result.credits.toLocaleString()} cr`] : [])];
  await alertDialog({
    title: `${table.name}: ${table.rolls} ${table.rolls === 1 ? "roll" : "rolls"}`,
    message: lines.length ? <ul className="loot-roll-result">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul> : "Nothing this time.",
  });
}
