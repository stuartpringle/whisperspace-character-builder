import type { NpcArmour, NpcAttack } from "@whisperspace/sdk";

// The slices of the builder's gear data the bestiary needs.
export type GearWeapon = {
  id?: string;
  name: string;
  useDC?: number;
  damage?: number;
  range?: string;
  damageType?: string;
  ammo?: number;
  keywords?: string[];
};

export type GearArmour = {
  id?: string;
  name: string;
  protection?: number;
  durability?: number;
  keywords?: string[];
  special?: string;
};

export type BestiaryGear = { weapons: GearWeapon[]; armour: GearArmour[] };

export const NPC_RANGES = ["Melee", "Very Near", "Near", "Medium", "Long", "Very Long", "Extreme"];

/** Effective stats of an attack: gear attacks use the published weapon (by gearId). */
export function resolveAttack(attack: NpcAttack, gear: BestiaryGear) {
  if (attack.source !== "gear") return { ...attack, missing: false };
  const weapon = gear.weapons.find((w) => w.id === attack.gearId);
  if (!weapon) return { ...attack, missing: true };
  return {
    ...attack,
    name: weapon.name,
    useDC: weapon.useDC,
    damage: weapon.damage,
    range: weapon.range,
    damageType: weapon.damageType,
    keywords: [...(weapon.ammo ? [`Ammo ${weapon.ammo}`] : []), ...(weapon.keywords ?? [])],
    missing: false,
  };
}

export function resolveArmour(armour: NpcArmour, gear: BestiaryGear) {
  if (armour.source !== "gear") return { ...armour, missing: false };
  const item = gear.armour.find((a) => a.id === armour.gearId);
  if (!item) return { ...armour, missing: true };
  return {
    ...armour,
    name: item.name,
    protection: item.protection,
    durability: item.durability,
    keywords: item.keywords ?? (item.special ? [item.special] : []),
    missing: false,
  };
}

export function formatAttack(attack: ReturnType<typeof resolveAttack>): string {
  const parts = [
    attack.useDC != null ? `DC${attack.useDC}` : null,
    attack.damage != null ? `Damage ${attack.damage}` : null,
    attack.range || null,
    attack.damageType || null,
    ...(attack.keywords ?? []),
  ].filter(Boolean);
  return parts.join(", ");
}

export function formatArmour(armour: ReturnType<typeof resolveArmour>): string {
  const parts = [
    armour.protection != null ? `Protection ${armour.protection}` : null,
    armour.durability != null ? `Durability ${armour.durability}` : null,
    ...(armour.keywords ?? []),
  ].filter(Boolean);
  return parts.join(", ");
}
