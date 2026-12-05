// Catalog entries as sheet gear: one conversion for the shop, the Random wizard and gear repair.
import type { Armour, CharacterSheet, InventoryItem, Weapon } from "./character";
import type { GearData, GearType } from "./gearCatalog";

export type CatalogWeapon = GearData["weapons"]["weapons"][number];
export type CatalogArmour = GearData["armour"]["armor"][number];

export function weaponFromCatalog(entry: CatalogWeapon): Weapon {
  return {
    id: entry.id ?? crypto.randomUUID(),
    name: entry.name,
    skillId: entry.skillId,
    useDC: entry.useDC,
    damage: entry.damage,
    range: entry.range,
    ammo: entry.ammo,
    bulk: entry.bulk,
    req: entry.req,
    cost: entry.cost,
    damageType: entry.damageType,
    keywords: [...(entry.keywords ?? [])],
  };
}

export function armourFromCatalog(entry: CatalogArmour): Armour {
  return {
    id: crypto.randomUUID(),
    name: entry.name,
    protection: entry.protection,
    durability: entry.durability ? { current: entry.durability, max: entry.durability } : undefined,
    bulk: entry.bulk,
    req: entry.req,
    cost: entry.cost,
    special: entry.special,
    keywords: [...(entry.keywords ?? [])],
  };
}

/** A catalog inventory entry (item, cyberware, narcotic, hacking rig or software) by type and name. */
export function inventoryFromCatalog(gearData: GearData, type: GearType, name: string): InventoryItem | undefined {
  const base = { id: crypto.randomUUID(), name, quantity: 1 };
  if (type === "item") {
    const entry = gearData.items.items.find((e) => e.name === name);
    return entry && { ...base, type, uses: entry.uses, bulk: entry.bulk, effect: entry.effect, cost: entry.cost };
  }
  if (type === "cyberware") {
    const entry = gearData.cyberware.cyberware.find((e) => e.name === name);
    return (
      entry && {
        ...base,
        type,
        tier: entry.tier,
        installationDifficulty: entry.installationDifficulty,
        requirements: entry.requirements,
        physicalImpact: entry.physicalImpact,
        bulk: entry.bulk,
        effect: entry.effect,
        cost: entry.cost,
      }
    );
  }
  if (type === "narcotics") {
    const entry = gearData.narcotics.narcotics.find((e) => e.name === name);
    return (
      entry && {
        ...base,
        type,
        uses: entry.uses,
        addictionScore: entry.addictionScore,
        legality: entry.legality,
        bulk: entry.bulk,
        effect: entry.effect,
        cost: entry.cost,
      }
    );
  }
  const rig = gearData.hacking.rigs.find((e) => e.name === name);
  if (rig) {
    return { ...base, type, systemTierAccess: rig.systemTierAccess, maxSoftwareTier: rig.maxSoftwareTier, bulk: rig.bulk, cost: rig.cost };
  }
  const software = gearData.hacking.software.find((e) => e.name === name);
  return software && { ...base, type, tier: software.tier, notes: software.notes, cost: software.cost };
}

/** Catalog gear types that aren't plain items, for spotting gear saved with the wrong type. */
export const SPECIAL_INVENTORY_TYPES: GearType[] = ["cyberware", "narcotics", "hacker_gear"];

export const sameName = (a?: string, b?: string) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

export type SheetInventoryItem = CharacterSheet["inventory"][number];
