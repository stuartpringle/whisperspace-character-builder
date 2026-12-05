import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { repairResetGear } from "../src/model/gearRepair.ts";
import { createBlankCharacter, type CharacterSheet } from "../src/model/character.ts";
import type { GearData } from "../src/model/gearCatalog.ts";

const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
const gearData = {
  items: load("items"), cyberware: load("cyberware"), narcotics: load("narcotics"),
  hacking: load("hacking_gear"), weapons: load("weapons"), armour: load("armour"),
} as GearData;
const catalogPistol = gearData.weapons.weapons.find((w) => w.name === "Pistol")!;
const catalogFlak = gearData.armour.armor.find((a) => a.name === "Flak Jacket")!;
const cyber = gearData.cyberware.cyberware[0];
const rig = gearData.hacking.rigs[0];

function damagedSheet(): CharacterSheet {
  return {
    ...createBlankCharacter(),
    weapons: [
      { id: "w1", name: "Pistol", skillId: "", damage: 0, useDC: 8, keywords: [], keywordParams: { ammo: 3 }, gameplayEffects: ["mine"] },
      { id: "w2", name: "Pistol", skillId: catalogPistol.skillId, damage: 9, useDC: 5 }, // player-edited: keep
      { id: "w3", name: "My Blaster", skillId: "", damage: 0, useDC: 8 }, // custom: keep
      { id: "w4", name: "Stun Baton", skillId: "melee_weapons", damage: 0, useDC: 8 }, // real stats: keep
    ],
    armours: [{ id: "a1", name: "flak jacket", protection: 0, durability: { current: 0, max: 0 }, keywords: [] }],
    equippedArmourId: "a1",
    inventory: [
      { id: "i1", type: "item", name: cyber.name, quantity: 1, bulk: 0, effect: "", cost: 0 },
      { id: "i2", type: "item", name: rig.name, quantity: 2 },
      { id: "i3", type: "item", name: "Rope", quantity: 1 },
    ],
  } as CharacterSheet;
}

test("damaged catalog gear is refilled; ids, names, quantities and player additions kept", () => {
  const { sheet, repairs } = repairResetGear(damagedSheet(), gearData);
  assert.deepEqual(repairs.map((r) => `${r.kind}:${r.name}`), ["weapon:Pistol", "armour:Flak Jacket", `inventory:${cyber.name}`, `inventory:${rig.name}`]);
  const [w1, w2, w3, w4] = sheet.weapons;
  assert.equal(w1.id, "w1");
  assert.equal(w1.skillId, catalogPistol.skillId);
  assert.equal(w1.damage, catalogPistol.damage);
  assert.equal(w1.useDC, catalogPistol.useDC);
  assert.deepEqual(w1.keywordParams, { ammo: 3 });
  assert.deepEqual(w1.gameplayEffects, ["mine"]);
  assert.equal(w2.damage, 9);
  assert.equal(w3.damage, 0);
  assert.equal(w4.skillId, "melee_weapons");
  const a1 = sheet.armours![0];
  assert.equal(a1.id, "a1");
  assert.equal(a1.name, "flak jacket");
  assert.equal(a1.protection, catalogFlak.protection);
  assert.deepEqual(a1.durability, { current: catalogFlak.durability, max: catalogFlak.durability });
  const [i1, i2, i3] = sheet.inventory;
  assert.equal(i1.type, "cyberware");
  assert.equal(i1.id, "i1");
  assert.equal(i1.type === "cyberware" && i1.tier, cyber.tier);
  assert.equal(i2.type, "hacker_gear");
  assert.equal(i2.quantity, 2);
  assert.equal(i3.type, "item");
});

test("undamaged sheets come back unchanged (same object)", () => {
  const healthy = { ...createBlankCharacter(), weapons: [{ id: "w", name: "Pistol", skillId: catalogPistol.skillId, damage: catalogPistol.damage, useDC: catalogPistol.useDC }] } as CharacterSheet;
  const result = repairResetGear(healthy, gearData);
  assert.equal(result.sheet, healthy);
  assert.equal(result.repairs.length, 0);
  // Running the repair twice changes nothing more.
  const once = repairResetGear(damagedSheet(), gearData).sheet;
  assert.equal(repairResetGear(once, gearData).repairs.length, 0);
});
