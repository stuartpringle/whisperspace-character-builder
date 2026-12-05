import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

const store: Record<string, string> = {};
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => { store[k] = v; },
  removeItem: (k: string) => { delete store[k]; },
};

const { compactCharacterForStorage, hydrateCharacterForStorage, saveDraft, loadDraft } = await import("../src/storage/local.ts");
const { createBlankCharacter } = await import("../src/model/character.ts");

const pistol = { id: "w1", name: "Pistol", skillId: "guns", useDC: 6, damage: 3, range: "close", keywords: ["Light"] };
const vest = { name: "Vest", protection: 2, durability: 4, keywords: [] };
const eye = { name: "Eye", tier: 2, cost: 500, effect: "See", bulk: 1 };

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  store.ws_rules_gear_json = JSON.stringify({
    weapons: { weapons: [pistol] },
    armour: { armor: [vest] },
    cyberware: { cyberware: [eye] },
  });
});

function sampleSheet() {
  const sheet = createBlankCharacter();
  sheet.name = "Aster";
  sheet.weapons = [
    { ...pistol, keywordParams: {} },
    // Changed from the catalog to a value equal to the storage default: must survive.
    { ...pistol, id: "w2", useDC: 8, keywordParams: {} },
  ] as typeof sheet.weapons;
  sheet.armours = [{ id: "a1", name: "Vest", protection: 2, durability: { current: 3, max: 4 }, keywords: [], keywordParams: {} }] as typeof sheet.armours;
  sheet.equippedArmourId = "a1";
  sheet.inventory = [
    { type: "cyberware", name: "Eye", quantity: 1, bulk: 1, tier: 2, installationDifficulty: 0, requirements: "", physicalImpact: "", effect: "See", cost: 500 },
    { type: "item", name: "Rope", quantity: 2, uses: "", bulk: 1, effect: "", cost: 5 },
  ] as typeof sheet.inventory;
  return sheet;
}

test("a character survives a storage round trip unchanged", () => {
  const sheet = sampleSheet();
  const back = hydrateCharacterForStorage(JSON.parse(JSON.stringify(compactCharacterForStorage(sheet))));
  assert.deepEqual(back?.weapons, sheet.weapons);
  assert.deepEqual(back?.armours, sheet.armours);
  assert.deepEqual(back?.inventory, sheet.inventory);
  assert.equal(back?.name, "Aster");
  assert.equal((back as Record<string, unknown>).storageVersion, undefined);
});

test("the draft survives repeated reloads", () => {
  const sheet = sampleSheet();
  saveDraft(sheet);
  for (let i = 0; i < 3; i += 1) saveDraft(loadDraft()!);
  const back = loadDraft()!;
  assert.deepEqual(back.weapons, sheet.weapons);
  assert.deepEqual(back.inventory, sheet.inventory);
});

test("old compacted saves get catalog stats and inventory types back", () => {
  // What version 1 wrote for the sample sheet.
  const legacy = {
    name: "Aster",
    weapons: [{ id: "w1", name: "Pistol" }],
    armours: [{ id: "a1", name: "Vest", durability: { current: 3 } }],
    equippedArmourId: "a1",
    inventory: [{ name: "Eye" }, { name: "Rope", quantity: 2, cost: 5 }],
  };
  const back = hydrateCharacterForStorage(legacy)!;
  assert.equal(back.weapons[0].damage, 3);
  assert.equal(back.weapons[0].useDC, 6);
  assert.equal(back.weapons[0].skillId, "guns");
  assert.equal(back.armours?.[0].protection, 2);
  assert.deepEqual(back.armours?.[0].durability, { current: 3, max: 4 });
  assert.equal(back.inventory[0].type, "cyberware");
  assert.equal((back.inventory[0] as { cost?: number }).cost, 500);
  assert.equal(back.inventory[1].type, "item");
  assert.equal(back.inventory[1].quantity, 2);
});

test("skill points survive storage whatever the new-character default is", () => {
  for (const points of [0, 30, 55]) {
    const sheet = { ...sampleSheet(), skillPoints: points };
    const back = hydrateCharacterForStorage(JSON.parse(JSON.stringify(compactCharacterForStorage(sheet))));
    assert.equal(back?.skillPoints, points);
  }
});

test("records stored without skill points (saved as 0 before the default changed) stay 0", () => {
  const stored = compactCharacterForStorage({ ...sampleSheet(), skillPoints: 0 }) as Record<string, unknown>;
  assert.equal("skillPoints" in stored, false);
  assert.equal(hydrateCharacterForStorage(JSON.parse(JSON.stringify(stored)))?.skillPoints, 0);
});
