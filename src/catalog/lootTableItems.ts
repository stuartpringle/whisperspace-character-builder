// What a loot table row can hold, for the row editor: official gear (named as the OBR loot model
// names it: weapon/armour by id, gear by name) and homebrew gear (carried whole).
import type { LootTableGearType, LootTableItem } from "@whisperspace/sdk";
import type { GearData } from "../model/gearCatalog";
import type { HomebrewItem } from "../model/homebrew";

export type LootItemOption = { key: string; label: string; group: string; item: LootTableItem };

const GEAR_GROUPS: Array<{ type: LootTableGearType; label: string; list: (g: GearData) => Array<{ name: string }> }> = [
  { type: "item", label: "Items", list: (g) => g.items.items },
  { type: "cyberware", label: "Cyberware", list: (g) => g.cyberware.cyberware },
  { type: "narcotics", label: "Narcotics", list: (g) => g.narcotics.narcotics },
  { type: "hacker_gear", label: "Hacking gear", list: (g) => [...g.hacking.rigs, ...g.hacking.software] },
];

/** Homebrew kind -> loot item placement (feats, abilities and pregens aren't loot). */
const HOMEBREW_LOOT: Partial<Record<HomebrewItem["kind"], Pick<LootTableItem, "kind" | "gearType">>> = {
  weapon: { kind: "weapon" },
  armour: { kind: "armour" },
  item: { kind: "gear", gearType: "item" },
  cyberware: { kind: "gear", gearType: "cyberware" },
  narcotic: { kind: "gear", gearType: "narcotics" },
  rig: { kind: "gear", gearType: "hacker_gear" },
  software: { kind: "gear", gearType: "hacker_gear" },
};

/** Every piece of gear a loot table row can name: official (from the rules data) then homebrew. */
export function lootItemOptions(official: GearData, homebrew: HomebrewItem[]): LootItemOption[] {
  const out: LootItemOption[] = [];
  for (const w of official.weapons.weapons) {
    const id = String((w as { id?: string }).id ?? "");
    if (id) out.push({ key: `weapon:${id}`, label: w.name, group: "Weapons", item: { kind: "weapon", ref: id, name: w.name } });
  }
  for (const a of official.armour.armor) {
    const id = String((a as { id?: string }).id ?? "");
    if (id) out.push({ key: `armour:${id}`, label: a.name, group: "Armour", item: { kind: "armour", ref: id, name: a.name } });
  }
  for (const g of GEAR_GROUPS) {
    for (const e of g.list(official)) out.push({ key: `gear:${g.type}:${e.name}`, label: e.name, group: g.label, item: { kind: "gear", gearType: g.type, ref: e.name, name: e.name } });
  }
  const seen = new Set<string>();
  for (const h of homebrew) {
    const place = HOMEBREW_LOOT[h.kind];
    if (!place || seen.has(h.id)) continue;
    seen.add(h.id);
    const name = h.entry.name || h.name;
    out.push({
      key: `hb:${h.id}`,
      label: h.author && !h.owned ? `${name} (by ${h.author})` : name,
      group: "Homebrew",
      item: { ...place, name, homebrew: { id: h.id, kind: h.kind, entry: { ...h.entry, name } } },
    });
  }
  return out;
}

/** The option a row's item matches (by homebrew id, or kind + ref). */
export const lootItemKey = (item: LootTableItem) =>
  item.homebrew ? `hb:${item.homebrew.id}` : item.kind === "gear" ? `gear:${item.gearType ?? "item"}:${item.ref}` : `${item.kind}:${item.ref}`;
