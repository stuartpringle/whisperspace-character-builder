import type { Armour, CharacterSheet } from "./character";

/**
 * A character's armour. Sheets keep a list (`armours`) plus the equipped id; older sheets
 * have only the single `armour` field. Entries without an id get a stable one by position.
 */
export function armourList(sheet: Pick<CharacterSheet, "armour" | "armours">): Armour[] {
  const list = (sheet.armours ?? []).map((entry, index) => ({ ...entry, id: entry.id ?? `armour-${index}` }));
  if (list.length) return list;
  return sheet.armour ? [{ ...sheet.armour, id: sheet.armour.id ?? "equipped" }] : [];
}

/** The armour being worn: the equipped one, else the legacy single armour, else the first. */
export function activeArmour(sheet: Pick<CharacterSheet, "armour" | "armours" | "equippedArmourId">): Armour | undefined {
  const list = armourList(sheet);
  return list.find((entry) => entry.id === sheet.equippedArmourId) ?? sheet.armour ?? list[0];
}

/**
 * The armour fields of a sheet after the list changes: keeps `equippedId` if it is still in
 * the list, otherwise equips the first entry. `armour` mirrors the equipped entry for older readers.
 */
export function withArmours(
  armours: Armour[],
  equippedId: string | undefined
): Pick<CharacterSheet, "armours" | "armour" | "equippedArmourId"> {
  const equipped = armours.find((entry) => entry.id === equippedId) ?? armours[0];
  return { armours, armour: equipped, equippedArmourId: equipped?.id };
}
