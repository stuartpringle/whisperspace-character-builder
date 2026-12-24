import assert from "node:assert/strict";
import { test } from "node:test";
import { abilityChecksFor, describeCheck, planCheck, type CheckMoment } from "../src/model/abilityChecks.ts";
import type { CharacterSheet } from "../src/model/character.ts";

const sheet = {
  name: "Vex",
  attributes: { phys: 0, ref: 1, soc: 2, ment: 3 },
  skills: {},
  stress: { current: 3, cuf: 1, cufLoss: 0 },
  feats: [{ name: "Nanomancy" }, { name: "Empath: Reader" }],
  nanomancy: { primaryField: "kinetic", knownEffects: ["crush", "exsanguinate"] },
} as unknown as CharacterSheet;
const at: CheckMoment = { stress: 3, penalty: true, dice: 0, modifier: 0, actions: 1, nd: 2, fartherBands: 0, counterDc: 0, target: "unwilling", targetStress: 0, composure: 2 };
const pick = (name: string) => abilityChecksFor(sheet).find((c) => c.name === name)!;

test("what a character can roll: known effects, and their path's abilities that aren't passive", () => {
  assert.deepEqual(abilityChecksFor(sheet).map((c) => c.name), ["Exsanguinate", "Crush", "Emotional Attunement", "Read Motive"]);
  assert.deepEqual(abilityChecksFor({ ...sheet, feats: [] } as CharacterSheet), []);
});

test("Nanomancy: 1d12 + MENT + stress, less the Stress Penalty; another field's effect takes a penalty die", () => {
  const crush = planCheck(sheet, pick("Crush"), at);
  assert.deepEqual([crush.dc, crush.netDice, crush.modifier], [9, 0, 5]);
  assert.equal(planCheck(sheet, pick("Crush"), { ...at, penalty: false }).modifier, 6);
  assert.equal(planCheck(sheet, pick("Exsanguinate"), at).netDice, -1);
  const hit = describeCheck(sheet, pick("Crush"), at, crush, 5);
  assert.deepEqual([hit.total, hit.label], [10, "Success"]);
  assert.match(hit.text, /Deal 3 damage/);
  const heightened = describeCheck(sheet, pick("Crush"), at, crush, 8);
  assert.match(heightened.text, /Deal 5 damage/, "4 over: the effect's ND is 2 higher");
  assert.deepEqual(describeCheck(sheet, pick("Crush"), { ...at, nd: 0 }, planCheck(sheet, pick("Crush"), { ...at, nd: 0 }), 12).label, "Automatic failure (Nanite Density 0)");
});

test("Empathy: 1d12 + SOC; an unwilling target's Composure raises the DC, a willing one gives a bonus die", () => {
  const read = planCheck(sheet, pick("Read Motive"), at);
  assert.deepEqual([read.dc, read.netDice, read.modifier], [12, 0, 1]);
  assert.deepEqual([planCheck(sheet, pick("Read Motive"), { ...at, target: "willing" })].map((p) => [p.dc, p.netDice]), [[10, 1]]);
  assert.equal(planCheck(sheet, pick("Emotional Attunement"), { ...at, target: "neither" }).dc, 11, "8 + your stress");
  assert.match(describeCheck(sheet, pick("Read Motive"), at, read, 1).notes.join(" "), /doesn't resolve\. Gain 1 stress/);
  assert.equal(describeCheck(sheet, pick("Read Motive"), at, read, 1).total, 2, "never below the attribute");
  // Stress 6: an extreme success needs 6 over.
  const calm = { ...at, stress: 6, penalty: false, target: "neither" as const };
  assert.equal(describeCheck(sheet, pick("Read Motive"), calm, planCheck(sheet, pick("Read Motive"), calm), 12).label, "Success");
});
