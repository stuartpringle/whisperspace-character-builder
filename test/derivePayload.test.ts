import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDerivedCalcPayloads } from "../src/platform/derive.ts";
import { createBlankCharacter, type CharacterSheet } from "../src/model/character.ts";

const skillsData = { inherent: [], learned: { combat: [], education: [], vehicles: [] } } as never;

test("each entry carries its own effect chips; nothing is sent twice", () => {
  const sheet = {
    ...createBlankCharacter(),
    feats: [
      { name: "Military Discipline", description: "Increase Cool Under Fire by +1.", gameplayEffects: ["cool_under_fire+1"] },
      { name: "Haggler", description: "When buying/selling, gain +1 bonus die to Negotiation checks.", gameplayEffects: [] },
    ],
    inventory: [{ type: "item", name: "Compact Backpack", gameplayEffects: ["Carrying Capacity +5"] }],
  } as CharacterSheet;
  const p = buildDerivedCalcPayloads(sheet, skillsData);
  assert.deepEqual(p.normalizedFeats.map((f) => f.gameplayEffects), ["cool_under_fire+1", undefined]);
  assert.equal(p.normalizedItems[0].gameplayEffects, "carrying_capacity+5");
  assert.deepEqual(p.gameplayEffects, []);
  assert.deepEqual(p.cufRequestBody.gameplayEffects, []);
});

test("armour sent is the equipped one, even without the legacy armour field", () => {
  const sheet = {
    ...createBlankCharacter(),
    armours: [
      { id: "a1", name: "Scrap Armour", gameplayEffects: ["speed-5"] },
      { id: "a2", name: "Flak Jacket", gameplayEffects: ["evade-1"] },
    ],
    equippedArmourId: "a2",
    armour: undefined,
  } as CharacterSheet;
  const p = buildDerivedCalcPayloads(sheet, skillsData);
  assert.equal(p.normalizedArmour?.name, "Flak Jacket");
  assert.equal(p.normalizedArmour?.gameplayEffects, "evade-1");
});

test("an implant's effects count only once it's installed and running", () => {
  const implant = (name: string, cyber?: object) => ({ type: "cyberware", name, tier: 1, gameplayEffects: ["phys+1"], ...(cyber ? { cyber } : {}) });
  const sheet = {
    ...createBlankCharacter(),
    inventory: [implant("Boxed"), implant("Off", { installed: true }), implant("Broken", { installed: true, booted: true, damage: 2 }), implant("On", { installed: true, booted: true })],
  } as CharacterSheet;
  assert.deepEqual(buildDerivedCalcPayloads(sheet, skillsData).normalizedItems.map((i) => i.name), ["On"]);
});
