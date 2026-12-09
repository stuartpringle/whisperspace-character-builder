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
    ...effectsOf(entry),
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
    ...effectsOf(entry),
  };
}

/** Homebrew entries may carry gameplay effects; official ones don't. */
const effectsOf = (entry: { gameplayEffects?: string[] }) =>
  entry.gameplayEffects?.length ? { gameplayEffects: [...entry.gameplayEffects] } : {};

/** A catalog entry by id (homebrew ids are unique) or, failing that, by name. */
function byKey<T extends { id?: string; name: string }>(list: T[], key: string): T | undefined {
  return list.find((e) => e.id === key) ?? list.find((e) => e.name === key);
}

/** A catalog inventory entry (item, cyberware, narcotic, hacking rig or software) by type and id or name. */
export function inventoryFromCatalog(gearData: GearData, type: GearType, key: string): InventoryItem | undefined {
  const base = (entry: { name: string; gameplayEffects?: string[] }) => ({ id: crypto.randomUUID(), name: entry.name, quantity: 1, ...effectsOf(entry) });
  if (type === "item") {
    const entry = byKey(gearData.items.items, key);
    return entry && { ...base(entry), type, uses: entry.uses, bulk: entry.bulk, effect: entry.effect, cost: entry.cost };
  }
  if (type === "cyberware") {
    const entry = byKey(gearData.cyberware.cyberware, key);
    return (
      entry && {
        ...base(entry),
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
    const entry = byKey(gearData.narcotics.narcotics, key);
    return (
      entry && {
        ...base(entry),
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
  const rig = byKey(gearData.hacking.rigs, key);
  if (rig) {
    return { ...base(rig), type, systemTierAccess: rig.systemTierAccess, maxSoftwareTier: rig.maxSoftwareTier, bulk: rig.bulk, cost: rig.cost };
  }
  const software = byKey(gearData.hacking.software, key);
  return software && { ...base(software), type, tier: software.tier, notes: software.notes, cost: software.cost };
}

/** Catalog gear types that aren't plain items, for spotting gear saved with the wrong type. */
export const SPECIAL_INVENTORY_TYPES: GearType[] = ["cyberware", "narcotics", "hacker_gear"];

export const sameName = (a?: string, b?: string) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

export type SheetInventoryItem = CharacterSheet["inventory"][number];
