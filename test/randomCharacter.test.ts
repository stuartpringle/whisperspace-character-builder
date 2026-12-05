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

test("every starting budget buys a weapon and armour within the credits", () => {
  for (const focus of FOCUSES) {
    for (let d12 = 1; d12 <= 12; d12 += 1) {
      const credits = d12 * 50 + 800;
      for (let seed = 1; seed <= 10; seed += 1) {
        const skills = allocateSkills(30, focus, "balanced", skillsData, seededRng(seed));
        const gear = buyStartingGear(credits, focus, skills, gearData, seededRng(seed + 100));
        assert.ok(gear.weapon, `${focus} ${credits}: weapon`);
        assert.ok(gear.armour, `${focus} ${credits}: armour`);
        assert.ok((gear.armour?.protection ?? 0) > 0, `${focus} ${credits}: armour protects`);
        assert.ok(gear.spent <= credits, `${focus} ${credits}: spent ${gear.spent}`);
      }
    }
  }
});

test("weapons match a weapon skill the character has; combat buys pricier kit", () => {
  let combatSpend = 0;
  let otherSpend = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const skills = allocateSkills(30, "combat", "balanced", skillsData, seededRng(seed));
    const gear = buyStartingGear(1400, "combat", skills, gearData, seededRng(seed));
    const weaponSkills = Object.keys(skills).filter((id) => gearData.weapons.weapons.some((w) => w.skillId === id));
    if (weaponSkills.some((id) => gearData.weapons.weapons.some((w) => w.skillId === id && (w.cost ?? 0) + 500 <= 1400))) {
      assert.ok((skills[gear.weapon?.skillId ?? ""] ?? 0) > 0, `seed ${seed}: ${gear.weapon?.name} vs ${weaponSkills}`);
    }
    combatSpend += (gear.weapon?.cost ?? 0) + (gear.armour?.cost ?? 0);
    const eduSkills = allocateSkills(30, "education", "balanced", skillsData, seededRng(seed));
    const edu = buyStartingGear(1400, "education", eduSkills, gearData, seededRng(seed));
    otherSpend += (edu.weapon?.cost ?? 0) + (edu.armour?.cost ?? 0);
  }
  assert.ok(combatSpend > otherSpend, `combat ${combatSpend / 40} vs education ${otherSpend / 40}`);
});
