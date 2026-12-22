// The gear players can put in the party stash, and merchants can stock: the official catalogue
// plus the viewer's homebrew, as loot items (the shape the VTT's loot piles and the stash share).
import { lootItemFromHomebrew, type CampaignPartyItem, type HomebrewItem, type ShopCatalogEntry, type ShopCategory } from "@whisperspace/sdk/platform-client";
import type { GearData } from "../model/gearCatalog";

export type PartyCatalogEntry = { label: string; group: string; category: ShopCategory; cost?: number; item: Omit<CampaignPartyItem, "id"> };

const CATEGORY: Record<string, ShopCategory> = { weapon: "weapon", armour: "armour", item: "item", cyberware: "cyberware", narcotics: "narcotics", hacker_gear: "hacker_gear" };
const GROUP: Record<ShopCategory, string> = { weapon: "Weapons", armour: "Armour", item: "Items", cyberware: "Cyberware", narcotics: "Narcotics", hacker_gear: "Hacking gear" };

/** Official gear (homebrew-marked entries in `gear` are skipped: they come from `homebrew` with their entries). */
export function partyCatalog(gear: GearData | null, homebrew: HomebrewItem[]): PartyCatalogEntry[] {
  const out: PartyCatalogEntry[] = [];
  if (gear) {
    const official = <T extends { homebrew?: unknown }>(list: T[] | undefined) => (list ?? []).filter((e) => !e.homebrew);
    for (const w of official(gear.weapons.weapons)) if (w.id) out.push({ label: w.name, group: GROUP.weapon, category: "weapon", cost: w.cost, item: { kind: "weapon", ref: w.id, name: w.name } });
    for (const a of official(gear.armour.armor)) if (a.id) out.push({ label: a.name, group: GROUP.armour, category: "armour", cost: a.cost, item: { kind: "armour", ref: a.id, name: a.name } });
    const gearOf = (list: Array<{ name: string; cost?: number; homebrew?: unknown }>, gearType: "item" | "cyberware" | "narcotics" | "hacker_gear") => {
      for (const g of official(list)) out.push({ label: g.name, group: GROUP[gearType], category: gearType, cost: g.cost, item: { kind: "gear", gearType, ref: g.name, name: g.name } });
    };
    gearOf(gear.items.items, "item");
    gearOf(gear.cyberware.cyberware, "cyberware");
    gearOf(gear.narcotics.narcotics, "narcotics");
    gearOf([...gear.hacking.rigs, ...gear.hacking.software], "hacker_gear");
  }
  for (const h of homebrew) {
    const item = lootItemFromHomebrew(h);
    if (!item) continue;
    const category = item.kind === "gear" ? CATEGORY[item.gearType ?? "item"] : CATEGORY[item.kind];
    const cost = typeof h.entry.cost === "number" ? h.entry.cost : undefined;
    out.push({ label: `${item.name} (homebrew)`, group: `Homebrew · ${GROUP[category]}`, category, cost, item });
  }
  return out;
}

/** The catalogue as a shop sees it (for a random stock). */
export const shopCatalog = (entries: PartyCatalogEntry[]): ShopCatalogEntry[] => entries.map((e) => ({ category: e.category, name: e.item.name, cost: e.cost }));
