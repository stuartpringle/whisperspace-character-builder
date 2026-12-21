// The character CSV's plain gear columns: Weapons, Armour, Gear and Feats hold names ("Medkit ×2;
// Rope", "Flak Jacket (worn)"), Wounds reads "Light 1, Moderate 0, Heavy 0". On import each name is
// what the character already has by that name (ammo, durability, edits kept), else the catalog's
// entry (official and your homebrew), else it's left out and named in the import's report.
import type { Armour, CharacterSheet, InventoryItem, Weapon } from "../model/character";
import type { GearData, GearType } from "../model/gearCatalog";
import { armourFromCatalog, inventoryFromCatalog, sameName, weaponFromCatalog } from "../model/catalogGear";
import { withArmours, armourList, activeArmour } from "../model/armour";
import { featFromOption, type FeatOption } from "../model/rulesTables";

/** One name in a list cell, with how many (gear) and whether it's worn (armour). */
export type CsvNamed = { name: string; quantity: number; worn?: boolean };
export type CsvGearLists = { weapons?: CsvNamed[]; armour?: CsvNamed[]; gear?: CsvNamed[]; feats?: CsvNamed[] };
/** What the lookups use: the gear catalog with your homebrew, and the feats you can pick. */
export type CsvCatalog = { gear: GearData | null; feats: Array<FeatOption & { gameplayEffects?: string[] }> };

const WORN = /\s*\((worn|equipped)\)\s*$/i;

export function listCell(items: Array<{ name?: string; quantity?: number; worn?: boolean }>): string {
  return items
    .filter((i) => String(i.name ?? "").trim())
    .map((i) => `${String(i.name).trim()}${Number(i.quantity ?? 1) > 1 ? ` ×${Math.trunc(Number(i.quantity))}` : ""}${i.worn ? " (worn)" : ""}`)
    .join("; ");
}

/** "Medkit ×2; 3 x Rope; Vest (worn)" → names with counts. Separated by ";" or new lines. */
export function parseListCell(raw: string): CsvNamed[] {
  const out: CsvNamed[] = [];
  for (let part of raw.split(/[;\n]/)) {
    part = part.trim();
    if (!part) continue;
    const worn = WORN.test(part);
    part = part.replace(WORN, "").trim();
    let quantity = 1;
    const after = part.match(/^(.*?)\s*[×x*]\s*(\d+)$/i);
    const before = part.match(/^(\d+)\s*[×x*]\s*(.+)$/i);
    if (after && after[1]) {
      part = after[1].trim();
      quantity = Number(after[2]);
    } else if (before) {
      quantity = Number(before[1]);
      part = before[2].trim();
    }
    if (part) out.push({ name: part, quantity: Math.max(1, quantity), ...(worn ? { worn } : {}) });
  }
  return out;
}

export function woundsCell(w: CharacterSheet["wounds"] | undefined): string {
  return `Light ${w?.light ?? 0}, Moderate ${w?.moderate ?? 0}, Heavy ${w?.heavy ?? 0}`;
}

/** "Light 1, Moderate 0, Heavy 0" (any order; "1/0/0" works too). Null if it can't be read. */
export function parseWoundsCell(raw: string): CharacterSheet["wounds"] | null {
  const text = raw.trim();
  if (!text) return { light: 0, moderate: 0, heavy: 0 };
  const slash = text.match(/^(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)$/);
  if (slash) return { light: Number(slash[1]), moderate: Number(slash[2]), heavy: Number(slash[3]) };
  const wounds = { light: 0, moderate: 0, heavy: 0 };
  let found = false;
  for (const m of text.matchAll(/(light|moderate|heavy)\s*:?\s*(\d+)|(\d+)\s*(light|moderate|heavy)/gi)) {
    const kind = (m[1] ?? m[4]).toLowerCase() as keyof typeof wounds;
    wounds[kind] = Number(m[2] ?? m[3]);
    found = true;
  }
  return found ? wounds : null;
}

/** The sheet's lists as the CSV's cells. */
export function gearCells(sheet: CharacterSheet): { weapons: string; armour: string; gear: string; feats: string } {
  const worn = activeArmour(sheet)?.id;
  return {
    weapons: listCell(sheet.weapons ?? []),
    armour: listCell(armourList(sheet).map((a) => ({ name: a.name, worn: a.id === worn }))),
    gear: listCell(sheet.inventory ?? []),
    feats: listCell(sheet.feats ?? []),
  };
}

/**
 * A catalog entry by name: the exact name, else the one entry whose name has these words in it
 * ("Medkit" finds "Basic Medkit"; ambiguous or no match: none).
 */
export function findByName<T extends { name: string }>(list: T[], name: string): T | undefined {
  const exact = list.find((e) => sameName(e.name, name));
  if (exact) return exact;
  const words = name.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return undefined;
  const hits = list.filter((e) => {
    const have = e.name.toLowerCase().split(/[^a-z0-9]+/);
    return words.every((w) => have.includes(w));
  });
  return hits.length === 1 ? hits[0] : undefined;
}

const GEAR_TYPES: GearType[] = ["item", "cyberware", "narcotics", "hacker_gear"];

function catalogGearName(gear: GearData, type: GearType, name: string): string | undefined {
  const lists: Record<GearType, Array<{ name: string }>> = {
    item: gear.items.items,
    cyberware: gear.cyberware.cyberware,
    narcotics: gear.narcotics.narcotics,
    hacker_gear: [...gear.hacking.rigs, ...gear.hacking.software],
  };
  return findByName(lists[type], name)?.name;
}

/**
 * How the catalog reads these names: `unknown` it doesn't have (kept only where the character
 * already has them), `readAs` short names it took as a longer one ("Medkit → Basic Medkit").
 */
export function catalogReading(lists: CsvGearLists, catalog: CsvCatalog): { unknown: string[]; readAs: string[] } {
  const unknown: string[] = [];
  const readAs: string[] = [];
  const gear = catalog.gear;
  const check = (name: string, found: string | undefined) => {
    if (!found) unknown.push(name);
    else if (!sameName(found, name)) readAs.push(`${name} → ${found}`);
  };
  for (const w of lists.weapons ?? []) check(w.name, gear ? findByName(gear.weapons.weapons, w.name)?.name : undefined);
  for (const a of lists.armour ?? []) check(a.name, gear ? findByName(gear.armour.armor, a.name)?.name : undefined);
  for (const g of lists.gear ?? []) check(g.name, gear ? GEAR_TYPES.map((t) => catalogGearName(gear, t, g.name)).find(Boolean) : undefined);
  for (const f of lists.feats ?? []) check(f.name, findByName(catalog.feats, f.name)?.name);
  return { unknown, readAs };
}

/** Takes the first entry of `list` with this name out of it (each one the character has is used once). */
function takeByName<T extends { name?: string }>(list: T[], name: string): T | undefined {
  const i = list.findIndex((e) => sameName(e.name, name));
  return i < 0 ? undefined : list.splice(i, 1)[0];
}

/**
 * `sheet` with the lists that were in the file (a list left out of the file stays as it is).
 * `leftOut`: names neither the character nor the catalog has.
 */
export function withCsvGear(sheet: CharacterSheet, lists: CsvGearLists | undefined, catalog: CsvCatalog): { sheet: CharacterSheet; leftOut: string[] } {
  if (!lists) return { sheet, leftOut: [] };
  const leftOut: string[] = [];
  const next: CharacterSheet = { ...sheet };
  const gear = catalog.gear;

  if (lists.weapons) {
    const had = [...(sheet.weapons ?? [])];
    const weapons: Weapon[] = [];
    for (const w of lists.weapons) {
      for (let n = 0; n < w.quantity; n += 1) {
        const own = takeByName(had, w.name);
        const entry = own ? undefined : (gear ? findByName(gear.weapons.weapons, w.name) : undefined);
        if (own) weapons.push(own);
        else if (entry) weapons.push({ ...weaponFromCatalog(entry), id: crypto.randomUUID() });
        else if (n === 0) leftOut.push(w.name);
      }
    }
    next.weapons = weapons;
  }

  if (lists.armour) {
    const had = [...armourList(sheet)];
    const armours: Armour[] = [];
    let wornId: string | undefined;
    for (const a of lists.armour) {
      for (let n = 0; n < a.quantity; n += 1) {
        const own = takeByName(had, a.name);
        const entry = own ? undefined : (gear ? findByName(gear.armour.armor, a.name) : undefined);
        const made = own ?? (entry ? armourFromCatalog(entry) : undefined);
        if (!made) {
          if (n === 0) leftOut.push(a.name);
          continue;
        }
        armours.push(made);
        if (a.worn && !wornId) wornId = made.id;
      }
    }
    Object.assign(next, withArmours(armours, wornId));
  }

  if (lists.gear) {
    const had = [...(sheet.inventory ?? [])];
    const inventory: InventoryItem[] = [];
    for (const g of lists.gear) {
      const own = takeByName(had, g.name);
      const type = own || !gear ? undefined : GEAR_TYPES.find((t) => catalogGearName(gear, t, g.name));
      const made = own ?? (gear && type ? inventoryFromCatalog(gear, type, catalogGearName(gear, type, g.name)!) : undefined);
      if (made) inventory.push({ ...made, quantity: g.quantity } as InventoryItem);
      else leftOut.push(g.name);
    }
    next.inventory = inventory;
  }

  if (lists.feats) {
    const had = [...(sheet.feats ?? [])];
    const feats: CharacterSheet["feats"] = [];
    for (const f of lists.feats) {
      const own = takeByName(had, f.name);
      const option = own ? undefined : findByName(catalog.feats, f.name);
      if (own) feats.push(own);
      else if (option) feats.push(featFromOption(option));
      else leftOut.push(f.name);
    }
    next.feats = feats;
  }
  return { sheet: next, leftOut };
}
