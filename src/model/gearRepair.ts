// Repair for gear damaged by the old reload bug (fixed 2026-12-05): reloading a draft filled
// blank defaults over catalog stats, and cloud saves afterwards stored the result. Damaged
// gear has a recognisable fingerprint, matched only for gear named like a catalog entry:
// - weapons: no skill, damage 0 and Use DC 8 (the storage defaults), where the catalog weapon has a skill;
// - armour: protection 0 and durability 0/0, where the catalog armour has durability;
// - inventory: cyberware, narcotics or hacking gear saved as a plain item.
// scripts/damaged-gear-query.ts builds the read-only SQL count from the same fingerprint.
import type { Armour, CharacterSheet, InventoryItem, Weapon } from "./character";
import type { GearData, GearType } from "./gearCatalog";
import { armourFromCatalog, inventoryFromCatalog, sameName, weaponFromCatalog } from "./catalogGear";

/** Defaults the bug wrote over the real stats. */
export const RESET_WEAPON = { skillId: "", damage: 0, useDC: 8 } as const;
export const RESET_ARMOUR = { protection: 0, durabilityMax: 0 } as const;

export type GearRepairNote = { kind: "weapon" | "armour" | "inventory"; name: string };

export function catalogWeaponForReset(weapon: Weapon, gearData: GearData) {
  const entry = gearData.weapons.weapons.find((e) => sameName(e.name, weapon.name));
  if (!entry?.skillId) return undefined;
  const reset =
    !String(weapon.skillId ?? "").trim() &&
    (weapon.damage ?? RESET_WEAPON.damage) === RESET_WEAPON.damage &&
    (weapon.useDC ?? RESET_WEAPON.useDC) === RESET_WEAPON.useDC;
  return reset ? entry : undefined;
}

export function catalogArmourForReset(armour: Armour, gearData: GearData) {
  const entry = gearData.armour.armor.find((e) => sameName(e.name, armour.name));
  if (!entry?.durability) return undefined;
  const reset =
    (armour.protection ?? RESET_ARMOUR.protection) === RESET_ARMOUR.protection &&
    (armour.durability?.max ?? RESET_ARMOUR.durabilityMax) === RESET_ARMOUR.durabilityMax;
  return reset ? entry : undefined;
}

/** The real type and catalog name of a plain item that is really cyberware, a narcotic or hacking gear. */
export function catalogTypeForMistyped(item: InventoryItem, gearData: GearData): { type: GearType; name: string } | undefined {
  if (item.type !== "item") return undefined;
  if (gearData.items.items.some((e) => sameName(e.name, item.name))) return undefined;
  const lists: Array<[GearType, Array<{ name: string }>]> = [
    ["cyberware", gearData.cyberware.cyberware],
    ["narcotics", gearData.narcotics.narcotics],
    ["hacker_gear", [...gearData.hacking.rigs, ...gearData.hacking.software]],
  ];
  for (const [type, list] of lists) {
    const entry = list.find((e) => sameName(e.name, item.name));
    if (entry) return { type, name: entry.name };
  }
  return undefined;
}

/**
 * Refill damaged gear from the catalog, keeping each entry's id, name, quantity and the
 * player's own additions (gameplay effects, keyword settings). Returns the same sheet when
 * nothing needed repair.
 */
export function repairResetGear(sheet: CharacterSheet, gearData: GearData): { sheet: CharacterSheet; repairs: GearRepairNote[] } {
  const repairs: GearRepairNote[] = [];
  const fixWeapon = (weapon: Weapon): Weapon => {
    const entry = catalogWeaponForReset(weapon, gearData);
    if (!entry) return weapon;
    repairs.push({ kind: "weapon", name: entry.name });
    return { ...weapon, ...weaponFromCatalog(entry), id: weapon.id ?? entry.id, name: weapon.name, keywordParams: weapon.keywordParams, gameplayEffects: weapon.gameplayEffects };
  };
  const fixArmour = (armour: Armour): Armour => {
    const entry = catalogArmourForReset(armour, gearData);
    if (!entry) return armour;
    repairs.push({ kind: "armour", name: entry.name });
    return { ...armour, ...armourFromCatalog(entry), id: armour.id, name: armour.name, keywordParams: armour.keywordParams, gameplayEffects: armour.gameplayEffects };
  };
  const fixItem = (item: InventoryItem): InventoryItem => {
    const real = catalogTypeForMistyped(item, gearData);
    const fixed = real && inventoryFromCatalog(gearData, real.type, real.name);
    if (!fixed) return item;
    repairs.push({ kind: "inventory", name: real.name });
    return { ...fixed, id: item.id, name: item.name, quantity: item.quantity ?? 1, statusEffects: (item as Extract<InventoryItem, { type: "item" }>).statusEffects, gameplayEffects: item.gameplayEffects } as InventoryItem;
  };
  const weapons = (sheet.weapons ?? []).map(fixWeapon);
  const armours = sheet.armours?.map(fixArmour);
  const armour = sheet.armour ? fixArmour(sheet.armour) : sheet.armour;
  const inventory = (sheet.inventory ?? []).map(fixItem);
  if (!repairs.length) return { sheet, repairs };
  return { sheet: { ...sheet, weapons, armours, armour, inventory }, repairs };
}
