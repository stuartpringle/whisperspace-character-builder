import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { allocateSkills, buyStartingGear, costToReach, seededRng, spentOn, type SkillStyle } from "../src/model/randomCharacter.ts";
import { MAX_RANK_INHERENT, MAX_RANK_OFF_FOCUS, MAX_RANK_ON_FOCUS, type LearningFocus, type SkillsData } from "../src/model/skills.ts";
import type { GearData } from "../src/model/gearCatalog.ts";

const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
const skillsData = load("skills") as SkillsData;
const gearData = {
  items: load("items"), cyberware: load("cyberware"), narcotics: load("narcotics"),
  hacking: load("hacking_gear"), weapons: load("weapons"), armour: load("armour"),
} as GearData;
const FOCUSES: LearningFocus[] = ["combat", "education", "vehicles"];
const STYLES: SkillStyle[] = ["specialist", "balanced", "generalist"];

test("level costs follow the rules (1 + 2 + … + rank)", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(costToReach), [0, 1, 3, 6, 10, 15]);
});

test("never overspends, spends everything it can, and respects rank caps", () => {
  for (const focus of FOCUSES) {
    for (const style of STYLES) {
      for (const points of [0, 1, 10, 30, 55, 100]) {
        for (let seed = 1; seed <= 25; seed += 1) {
          const skills = allocateSkills(points, focus, style, skillsData, seededRng(seed));
          assert.equal(spentOn(skills), points, `${focus}/${style}/${points}/${seed}`);
          const focusIds = new Set(skillsData.learned[focus].map((s) => s.id));
          const inherentIds = new Set(skillsData.inherent.map((s) => s.id));
          for (const [id, rank] of Object.entries(skills)) {
            const max = inherentIds.has(id) ? MAX_RANK_INHERENT : focusIds.has(id) ? MAX_RANK_ON_FOCUS : MAX_RANK_OFF_FOCUS;
            assert.ok(rank >= 1 && rank <= max, `${id}=${rank}`);
          }
        }
      }
    }
  }
});

test("styles shape the spread: specialists go higher, generalists go wider", () => {
  const stats = (style: SkillStyle) => {
    let top = 0;
    let count = 0;
    for (let seed = 1; seed <= 60; seed += 1) {
      const skills = allocateSkills(30, "combat", style, skillsData, seededRng(seed));
      top += Math.max(...Object.values(skills));
      count += Object.keys(skills).length;
    }
    return { top: top / 60, count: count / 60 };
  };
  const specialist = stats("specialist");
  const balanced = stats("balanced");
  const generalist = stats("generalist");
  assert.ok(specialist.top > balanced.top && balanced.top > generalist.top, JSON.stringify({ specialist, balanced, generalist }));
  assert.ok(generalist.count > balanced.count && balanced.count > specialist.count, JSON.stringify({ specialist, balanced, generalist }));
});

const WEAPON_SKILL_IDS = new Set(gearData.weapons.weapons.map((w) => w.skillId));
const cost = (entry?: { cost?: number }) => entry?.cost ?? 0;

test("every starting budget buys a weapon and armour within the credits", () => {
  for (const focus of FOCUSES) {
    for (const style of STYLES) {
      for (let d12 = 1; d12 <= 12; d12 += 1) {
        const credits = d12 * 50 + 800;
        for (let seed = 1; seed <= 10; seed += 1) {
          const skills = allocateSkills(30, focus, style, skillsData, seededRng(seed));
          const gear = buyStartingGear(credits, focus, skills, gearData, seededRng(seed + 100));
          const where = `${focus}/${style} ${credits} seed ${seed}`;
          assert.ok(gear.weapons.length >= 1, `${where}: weapon`);
          assert.ok((gear.armour?.protection ?? 0) > 0, `${where}: protective armour`);
          const total = gear.weapons.reduce((sum, w) => sum + cost(w), 0) + cost(gear.armour) + gear.items.reduce((sum, i) => sum + cost(i), 0);
          assert.equal(gear.spent, total, where);
          assert.ok(gear.spent <= credits, `${where}: spent ${gear.spent}`);
        }
      }
    }
  }
});

test("the main weapon uses the best weapon skill that fits the budget with armour", () => {
  for (const focus of FOCUSES) {
    for (let seed = 1; seed <= 60; seed += 1) {
      const skills = allocateSkills(40, focus, "balanced", skillsData, seededRng(seed));
      const credits = 850 + (seed % 12) * 50;
      const gear = buyStartingGear(credits, focus, skills, gearData, seededRng(seed));
      const trained = Object.keys(skills).filter((id) => WEAPON_SKILL_IDS.has(id));
      // Best rank among trained skills with some weapon that fits alongside the cheapest protective armour.
      const fits = trained.filter((id) => gearData.weapons.weapons.some((w) => w.skillId === id && cost(w) + 500 <= credits));
      const where = `${focus} seed ${seed} ${JSON.stringify(skills)} -> ${gear.weapons.map((w) => w.name)}`;
      if (!fits.length) continue;
      const best = Math.max(...fits.map((id) => skills[id]));
      assert.equal(skills[gear.weapons[0].skillId ?? ""], best, where);
    }
  }
});

test("combat characters buy a weapon for each weapon skill when credits allow", () => {
  const skills = { weapons_light: 3, melee_weapons: 2, power_armour: 1 };
  const gear = buyStartingGear(1400, "combat", skills, gearData, seededRng(1));
  assert.deepEqual(gear.weapons.map((w) => w.skillId), ["weapons_light", "melee_weapons"]);
  assert.ok(gear.armour && gear.spent <= 1400);
  // Not enough for both plus armour: keep the main weapon and armour, drop the extra.
  const tight = buyStartingGear(850, "combat", { weapons_medium: 3, melee_weapons: 1 }, gearData, seededRng(2));
  assert.equal(tight.weapons[0].skillId, "melee_weapons"); // medium (800+) can't fit with armour at 850
  assert.equal(tight.weapons.length, 1);
  // Non-combat characters get one weapon.
  const edu = buyStartingGear(1400, "education", skills, gearData, seededRng(3));
  assert.equal(edu.weapons.length, 1);
  assert.equal(edu.weapons[0].skillId, "weapons_light");
});

test("combat buys pricier kit than other focuses", () => {
  let combatSpend = 0;
  let otherSpend = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const skills = { weapons_light: 2 };
    combatSpend += cost(buyStartingGear(1400, "combat", skills, gearData, seededRng(seed)).weapons[0]);
    otherSpend += cost(buyStartingGear(1400, "education", skills, gearData, seededRng(seed)).weapons[0]);
  }
  assert.ok(combatSpend > otherSpend, `combat ${combatSpend / 40} vs education ${otherSpend / 40}`);
});

import { featRequirementMet, rollFeat, rollNanomancy, rollIsNanomancer, attributesFor, NANOMANCER_MIN_ATTRIBUTES, NANOMANCER_MIN_POINTS } from "../src/model/randomCharacter.ts";
import { parseRulesTables } from "../src/model/rulesTables.ts";
import { NANOMANCY_EFFECTS } from "@whisperspace/sdk";

const featOptions = parseRulesTables(load("rules")).feats;

test("nanomancers reach MENT 2 and still spend exactly their points", () => {
  for (const focus of FOCUSES) {
    for (const style of STYLES) {
      for (const points of [NANOMANCER_MIN_POINTS, 30, 55]) {
        for (let seed = 1; seed <= 15; seed += 1) {
          const skills = allocateSkills(points, focus, style, skillsData, seededRng(seed), NANOMANCER_MIN_ATTRIBUTES);
          assert.ok(attributesFor(skills, skillsData).ment >= 2, `${focus}/${style}/${points}/${seed}`);
          assert.equal(spentOn(skills), points);
        }
      }
    }
  }
});

test("feats: requirements, nanomancers take Nanomancy, others never get Nanomancy feats", () => {
  assert.ok(featOptions.length > 20);
  const attrs = { phys: 1, ref: 1, soc: 1, ment: 0 };
  assert.equal(featRequirementMet("MENT 1", attrs, []), false);
  assert.equal(featRequirementMet("MENT 1", { ...attrs, ment: 1 }, []), true);
  assert.equal(featRequirementMet("Nanite Sensitivity", attrs, ["Nanite Sensitivity"]), true);
  assert.equal(featRequirementMet("", attrs, []), true);
  for (let seed = 1; seed <= 50; seed += 1) {
    for (const focus of FOCUSES) {
      const feat = rollFeat(featOptions, focus, { phys: 3, ref: 3, soc: 3, ment: 3 }, "any", seededRng(seed));
      assert.ok(feat && feat.category !== "Nanomancy", `${focus} ${seed}: ${feat?.name}`);
    }
  }
  assert.equal(rollFeat(featOptions, "combat", attrs, "nanomancer")?.name, "Nanomancy");
});

test("nanomancy picks: one effect from the primary field and one from another", () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const n = rollNanomancy(FOCUSES[seed % 3], seededRng(seed));
    const [own, other] = n.knownEffects!.map((id) => NANOMANCY_EFFECTS.find((e) => e.id === id)!);
    assert.equal(own.field, n.primaryField);
    assert.notEqual(other.field, n.primaryField);
  }
  assert.equal(rollIsNanomancer("yes"), true);
  assert.equal(rollIsNanomancer("no"), false);
});

test("rules feats bring their flat effects (Military Discipline: Cool Under Fire +1)", async () => {
  const { featFromOption } = await import("../src/model/rulesTables.ts");
  const md = featOptions.find((f) => f.name === "Military Discipline")!;
  assert.deepEqual(featFromOption(md).gameplayEffects, ["cool_under_fire+1"]);
  assert.deepEqual(featFromOption(featOptions.find((f) => f.name === "Haggler")!).gameplayEffects, []);
});

test("Empath option: an Empath feat by path; other rolls never give Empathy feats", () => {
  const attrs = { phys: 3, ref: 3, soc: 3, ment: 3 };
  const names = new Set<string>();
  for (let seed = 1; seed <= 60; seed += 1) {
    names.add(rollFeat(featOptions, "education", attrs, "empath", seededRng(seed))!.name);
    assert.notEqual(rollFeat(featOptions, "education", attrs, "any", seededRng(seed))?.category, "Empathy");
  }
  assert.deepEqual([...names].sort(), ["Empath: Pusher", "Empath: Reader", "Empath: Vessel"]);
});
