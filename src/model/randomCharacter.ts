import type { AttributeKey, CharacterSheet, InventoryItem, Weapon, Armour } from "./character";
import { startingCreditsFor } from "./character";
import type { GearData } from "./gearCatalog";
import type { FeatOption } from "./rulesTables";
import { armourFromCatalog, inventoryFromCatalog, weaponFromCatalog, type CatalogArmour, type CatalogWeapon } from "./catalogGear";
import { EMPATH_PATHS, empathFeatName, empathPathLabel, type EmpathPath } from "@whisperspace/sdk";
import { NANOMANCY_EFFECTS, NANOMANCY_FEAT_NAME, NANOMANCY_FEAT_REQUIREMENT, NANOMANCY_FIELDS, type NanomancyField } from "@whisperspace/sdk";
import { MAX_RANK_INHERENT, MAX_RANK_OFF_FOCUS, MAX_RANK_ON_FOCUS, type LearningFocus, type SkillsData } from "./skills";

/** Random number source in [0, 1); injectable so tests can use a seeded one. */
export type Rng = () => number;

/** Small seeded generator (mulberry32) for repeatable tests. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rules: each level costs its own number of points, so reaching rank r costs 1 + 2 + … + r. */
export const costToReach = (rank: number) => (rank * (rank + 1)) / 2;
export const spentOn = (skills: Record<string, number>) =>
  Object.values(skills).reduce((sum, rank) => sum + costToReach(Math.max(0, rank)), 0);

export type SkillStyle = "specialist" | "balanced" | "generalist";
export const SKILL_STYLES: Array<{ id: SkillStyle; label: string; hint: string }> = [
  { id: "specialist", label: "Specialist", hint: "A few signature skills pushed high." },
  { id: "balanced", label: "Balanced", hint: "A couple of strong skills and a solid spread." },
  { id: "generalist", label: "Generalist", hint: "Many skills at low ranks." },
];

const ATTRIBUTE_BIAS: Record<LearningFocus, Record<AttributeKey, number>> = {
  combat: { phys: 5, ref: 5, ment: 2, soc: 1 },
  education: { ment: 6, soc: 3, ref: 2, phys: 1 },
  vehicles: { ref: 5, ment: 4, phys: 3, soc: 1 },
};

const STYLE: Record<SkillStyle, { focusSignatures: number; inherentSignatures: number; signatureWeight: number; rankFactor: (rank: number) => number }> = {
  // Rich get richer: raised skills keep attracting points.
  specialist: { focusSignatures: 2, inherentSignatures: 1, signatureWeight: 8, rankFactor: (rank) => 1 + rank * 1.5 },
  // Signature skills climb to about 3–4, then slow down.
  balanced: { focusSignatures: 1, inherentSignatures: 1, signatureWeight: 7, rankFactor: (rank) => (rank >= 3 ? 0.2 : 1 + rank * 0.5) },
  // Spread: raised skills become less attractive.
  generalist: { focusSignatures: 0, inherentSignatures: 0, signatureWeight: 1, rankFactor: (rank) => 1 / (1 + rank) ** 1.5 },
};

type Candidate = { id: string; max: number; base: number };

/** Unusual for a starting character: picked less often. */
const RARE_SKILLS = new Set(["weapons_exotic", "weapons_heavy", "power_armour"]);
/** Weapon skills: characters usually train one or two weapon types, not all of them. */
const WEAPON_SKILLS = new Set(["melee_weapons", "melee_unarmed", "weapons_light", "weapons_medium", "weapons_heavy", "weapons_exotic"]);

function weightedPick<T>(items: T[], weight: (item: T) => number, rng: Rng): T | undefined {
  const weights = items.map(weight);
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return undefined;
  let roll = rng() * total;
  for (let i = 0; i < items.length; i += 1) {
    roll -= weights[i];
    if (roll < 0) return items[i];
  }
  return items[items.length - 1];
}

/**
 * Spend `points` on skills for a learning focus in the given style. Each level is charged its
 * real cost and only affordable levels are bought, so the result never exceeds `points`
 * (a few points may stay unspent when nothing else fits).
 */
export function allocateSkills(
  points: number,
  focus: LearningFocus,
  style: SkillStyle,
  skillsData: SkillsData,
  rng: Rng = Math.random,
  /** Attributes the character must reach (e.g. MENT 2 for the Nanomancy feat); bought first, cheapest ranks first. */
  minAttributes: Partial<Record<AttributeKey, number>> = {}
): Record<string, number> {
  const bias = ATTRIBUTE_BIAS[focus];
  const rules = STYLE[style];
  const candidates: Candidate[] = [
    ...(skillsData.learned[focus] ?? []).map((s) => ({ id: s.id, max: MAX_RANK_ON_FOCUS, base: 6 + bias[s.attribute] })),
    ...skillsData.inherent.map((s) => ({ id: s.id, max: MAX_RANK_INHERENT, base: 2 + bias[s.attribute] })),
    ...(Object.entries(skillsData.learned) as Array<[LearningFocus, SkillsData["inherent"]]>)
      .filter(([entryFocus]) => entryFocus !== focus)
      .flatMap(([, list]) => list.map((s) => ({ id: s.id, max: MAX_RANK_OFF_FOCUS, base: 0.4 + bias[s.attribute] * 0.15 }))),
  ];
  for (const c of candidates) if (RARE_SKILLS.has(c.id)) c.base *= 0.25;
  const signatures = new Set<string>();
  const chooseSignatures = (pool: Candidate[], count: number) => {
    const left = [...pool];
    for (let i = 0; i < count && left.length; i += 1) {
      const chosen = weightedPick(left, (c) => c.base, rng);
      if (!chosen) break;
      signatures.add(chosen.id);
      left.splice(left.indexOf(chosen), 1);
    }
  };
  const focusIds = new Set((skillsData.learned[focus] ?? []).map((s) => s.id));
  const inherentIds = new Set(skillsData.inherent.map((s) => s.id));
  const focusPool = candidates.filter((c) => focusIds.has(c.id));
  if (focus === "combat" && rules.focusSignatures > 0) {
    // A combat character's first signature skill is a (common) weapon skill.
    chooseSignatures(focusPool.filter((c) => WEAPON_SKILLS.has(c.id) && !RARE_SKILLS.has(c.id)), 1);
    chooseSignatures(focusPool.filter((c) => !signatures.has(c.id)), rules.focusSignatures - 1);
  } else {
    chooseSignatures(focusPool, rules.focusSignatures);
  }
  chooseSignatures(candidates.filter((c) => inherentIds.has(c.id)), rules.inherentSignatures);

  const skills: Record<string, number> = {};
  let remaining = Math.max(0, Math.trunc(points));
  // Attributes are inherent ranks ÷ 4 rounded up, so attribute A needs 4(A − 1) + 1 ranks.
  for (const [attribute, minimum] of Object.entries(minAttributes) as Array<[AttributeKey, number]>) {
    const pool = skillsData.inherent.filter((s) => s.attribute === attribute);
    const ranks = () => pool.reduce((sum, s) => sum + (skills[s.id] ?? 0), 0);
    while (minimum > 0 && ranks() < 4 * (minimum - 1) + 1) {
      const cheapest = Math.min(...pool.map((s) => skills[s.id] ?? 0));
      if (cheapest >= MAX_RANK_INHERENT || cheapest + 1 > remaining) break;
      const options = pool.filter((s) => (skills[s.id] ?? 0) === cheapest);
      const chosen = options[Math.floor(rng() * options.length)];
      skills[chosen.id] = cheapest + 1;
      remaining -= cheapest + 1;
    }
  }
  for (;;) {
    const affordable = candidates.filter((c) => {
      const rank = skills[c.id] ?? 0;
      return rank < c.max && rank + 1 <= remaining;
    });
    const chosen = weightedPick(
      affordable,
      (c) => {
        const rank = skills[c.id] ?? 0;
        // A new weapon type gets less likely with each weapon skill already trained.
        const weaponTypes = Object.keys(skills).filter((id) => WEAPON_SKILLS.has(id)).length;
        const newWeapon = WEAPON_SKILLS.has(c.id) && rank === 0 ? 1 / (1 + weaponTypes * 2) : 1;
        return c.base * (signatures.has(c.id) ? rules.signatureWeight : 1) * rules.rankFactor(rank) * newWeapon;
      },
      rng
    );
    if (!chosen) break;
    const next = (skills[chosen.id] ?? 0) + 1;
    skills[chosen.id] = next;
    remaining -= next;
  }
  return skills;
}

/** Attributes as the rules API derives them: inherent ranks per attribute ÷ 4, rounded up. */
export function attributesFor(skills: Record<string, number>, skillsData: SkillsData): Record<AttributeKey, number> {
  const sums: Record<AttributeKey, number> = { phys: 0, ref: 0, soc: 0, ment: 0 };
  for (const s of skillsData.inherent) sums[s.attribute] += Math.max(0, skills[s.id] ?? 0);
  return {
    phys: Math.ceil(sums.phys / 4),
    ref: Math.ceil(sums.ref / 4),
    soc: Math.ceil(sums.soc / 4),
    ment: Math.ceil(sums.ment / 4),
  };
}

const ITEM_PREFERENCES: Record<LearningFocus, string[]> = {
  combat: ["grenade", "stim", "medkit"],
  education: ["medkit", "scanner", "multitool", "tracker"],
  vehicles: ["repair kit", "multitool", "tracker", "scanner"],
};


export type GearPurchase = {
  /** The first weapon uses the character's best affordable weapon skill. */
  weapons: CatalogWeapon[];
  armour?: CatalogArmour;
  items: GearData["items"]["items"];
  spent: number;
};

/**
 * Buy weapons and armour (and a couple of cheap items with what's left) within `credits`.
 * Every character tries to get a weapon and protective armour. The weapon uses the
 * character's best weapon skill (the next best if nothing for it fits with armour); with no
 * weapon skills, a basic melee or light weapon. Combat characters pick from the pricier
 * affordable options (mid-tier), others from the cheaper ones. Combat characters with
 * several weapon skills also buy a weapon for each other skill, best first, while credits
 * allow: the main weapon is chosen leaving room for those.
 */
export function buyStartingGear(
  credits: number,
  focus: LearningFocus,
  skills: Record<string, number>,
  gearData: GearData,
  rng: Rng = Math.random
): GearPurchase {
  const cost = (entry: { cost?: number }) => Math.max(0, Number(entry.cost) || 0);
  const cheapestFirst = <T extends { cost?: number }>(list: T[]) => [...list].sort((x, y) => cost(x) - cost(y));
  const weapons = gearData.weapons.weapons;
  const weaponsFor = (skillId: string) => weapons.filter((w) => w.skillId === skillId);
  const basic = weapons.filter((w) => w.skillId === "melee_weapons" || w.skillId === "weapons_light");
  const protective = gearData.armour.armor.filter((a) => (a.protection ?? 0) > 0);
  // Weapon skills the character has and the catalog sells weapons for, best first
  // (ties in random order).
  const trained = [...new Set(weapons.map((w) => w.skillId ?? ""))]
    .filter((id) => (skills[id] ?? 0) > 0)
    .map((id) => ({ id, rank: skills[id], tie: rng() }))
    .sort((x, y) => y.rank - x.rank || x.tie - y.tie)
    .map((entry) => entry.id);

  const pairsWithin = (budget: number, weaponPool: CatalogWeapon[], armourPool: CatalogArmour[]) =>
    weaponPool
      .flatMap((weapon) => armourPool.map((armour) => ({ weapon, armour, total: cost(weapon) + cost(armour) })))
      .filter((pair) => pair.total <= budget)
      .sort((x, y) => x.total - y.total);
  // Combat: the pricier 40% of the options; others: the cheaper 40%.
  const tierPick = <T>(sorted: T[]): T | undefined => {
    if (!sorted.length) return undefined;
    const slice = Math.max(1, Math.ceil(sorted.length * 0.4));
    const pool = focus === "combat" ? sorted.slice(-slice) : sorted.slice(0, slice);
    return pool[Math.floor(rng() * pool.length)];
  };

  let main: { weapon: CatalogWeapon; armour?: CatalogArmour } | undefined;
  let extraSkills: string[] = [];
  // Main weapon + armour from the best skill that fits; for combat, keep enough for the
  // cheapest weapon of each other skill, dropping the lowest-ranked extras until it fits.
  for (let i = 0; i < trained.length && !main; i += 1) {
    const others = focus === "combat" ? trained.filter((id) => id !== trained[i]) : [];
    for (let keep = others.length; keep >= 0 && !main; keep -= 1) {
      const reserve = others.slice(0, keep).reduce((sum, id) => sum + cost(cheapestFirst(weaponsFor(id))[0]), 0);
      const pair = tierPick(pairsWithin(credits - reserve, weaponsFor(trained[i]), protective));
      if (pair) {
        main = pair;
        extraSkills = others.slice(0, keep);
      }
    }
  }
  if (!main) {
    // Untrained (or nothing trained fits with armour): a basic weapon anyone can use, then
    // any weapon; armour without protection is a last resort. Cheapest options.
    const pairs =
      [pairsWithin(credits, basic, protective), pairsWithin(credits, weapons, protective), pairsWithin(credits, weapons, gearData.armour.armor)].find(
        (list) => list.length
      ) ?? [];
    const slice = Math.max(1, Math.ceil(pairs.length * 0.4));
    main = pairs.length ? pairs.slice(0, slice)[Math.floor(rng() * slice)] : undefined;
  }
  if (!main) {
    // Can't afford both: the cheapest weapon (trained if possible), then armour if anything is left.
    const pool = trained.length ? trained.flatMap(weaponsFor) : basic.length ? basic : weapons;
    const weapon = cheapestFirst(pool).find((w) => cost(w) <= credits) ?? cheapestFirst(weapons).find((w) => cost(w) <= credits);
    const leftover = credits - (weapon ? cost(weapon) : 0);
    const armour = cheapestFirst(gearData.armour.armor).find((a) => cost(a) <= leftover);
    if (weapon) main = { weapon, armour };
  }

  const bought: CatalogWeapon[] = main ? [main.weapon] : [];
  const armour = main?.armour;
  let left = credits - bought.reduce((sum, w) => sum + cost(w), 0) - (armour ? cost(armour) : 0);
  // One weapon for each other combat skill, leaving room for the ones still to buy.
  extraSkills.forEach((skillId, index) => {
    const stillToBuy = extraSkills.slice(index + 1).reduce((sum, id) => sum + cost(cheapestFirst(weaponsFor(id))[0]), 0);
    const weapon = tierPick(cheapestFirst(weaponsFor(skillId)).filter((w) => cost(w) <= left - stillToBuy));
    if (!weapon) return;
    bought.push(weapon);
    left -= cost(weapon);
  });

  const items: GearData["items"]["items"] = [];
  const wanted = ITEM_PREFERENCES[focus];
  for (let i = 0; i < 2; i += 1) {
    const options = gearData.items.items.filter(
      (item) => cost(item) <= left && wanted.some((word) => item.name.toLowerCase().includes(word)) && !items.includes(item)
    );
    const item = options.length ? options[Math.floor(rng() * options.length)] : undefined;
    if (!item) break;
    items.push(item);
    left -= cost(item);
  }
  return { weapons: bought, armour, items, spent: credits - left };
}

/** Roll starting credits (d12 × 50 + 800) and buy gear with them; returns the sheet's gear fields. */
export function rollGear(
  focus: LearningFocus,
  skills: Record<string, number>,
  gearData: GearData | null,
  rng: Rng = Math.random
): Pick<CharacterSheet, "credits" | "weapons" | "armours" | "equippedArmourId" | "inventory"> {
  const rolled = startingCreditsFor(Math.floor(rng() * 12) + 1);
  if (!gearData) return { credits: rolled, weapons: [], armours: [], equippedArmourId: undefined, inventory: [] };
  const purchase = buyStartingGear(rolled, focus, skills, gearData, rng);
  const armours = purchase.armour ? [armourFromCatalog(purchase.armour)] : [];
  return {
    credits: rolled - purchase.spent,
    weapons: purchase.weapons.map(weaponFromCatalog),
    armours,
    equippedArmourId: armours[0]?.id,
    inventory: purchase.items.map((item) => inventoryFromCatalog(gearData, "item", item.name)).filter((item) => !!item),
  };
}

// ---- Feats and Nanomancy ------------------------------------------------------

/** Wizard choice: always, sometimes (NANOMANCER_CHANCE), or never a nanomancer. */
export type NanomancerChoice = "yes" | "random" | "no";
export const NANOMANCER_CHANCE = 0.25;
export const NANOMANCER_MIN_ATTRIBUTES = { [NANOMANCY_FEAT_REQUIREMENT.attribute]: NANOMANCY_FEAT_REQUIREMENT.value };
/** Skill points needed to meet the Nanomancy feat's MENT requirement (5 Mental skills at rank 1). */
export const NANOMANCER_MIN_POINTS = 4 * (NANOMANCY_FEAT_REQUIREMENT.value - 1) + 1;

export const rollIsNanomancer = (choice: NanomancerChoice, rng: Rng = Math.random) =>
  choice === "yes" || (choice === "random" && rng() < NANOMANCER_CHANCE);

/** Wizard choice for Empaths, like the Nanomancer one. A starting character has one feat, so not both. */
export type EmpathChoice = NanomancerChoice;
export const EMPATH_CHANCE = 0.2;
export const rollIsEmpath = (choice: EmpathChoice, rng: Rng = Math.random) =>
  choice === "yes" || (choice === "random" && rng() < EMPATH_CHANCE);

/** Which special feat the wizard's starting feat is. */
export type FeatKind = "nanomancer" | "empath" | "any";

/** Path preferences per focus: combat favours Pusher, education Reader and Vessel. */
const EMPATH_PATH_WEIGHTS: Record<LearningFocus, Record<EmpathPath, number>> = {
  combat: { pusher: 3, reader: 1, vessel: 1 },
  education: { reader: 2, vessel: 2, pusher: 1 },
  vehicles: { reader: 2, pusher: 1.5, vessel: 1 },
};

/** How much each feat category suits a learning focus (unlisted categories: 1). */
const FEAT_CATEGORY_WEIGHTS: Record<LearningFocus, Record<string, number>> = {
  combat: { Assassin: 2, Battlefield: 3, "Close Quarters": 3, Defence: 3, Firearms: 3, Momentum: 3, Cyberware: 1.5, Leadership: 1.5, Medical: 0.5, Mechanical: 0.5, Mercantile: 0.5, Empathy: 0.5 },
  education: { Medical: 3, Mechanical: 3, Leadership: 2, Mercantile: 2, Empathy: 2, Conviction: 2, Assassin: 0.5, Battlefield: 0.5, "Close Quarters": 0.5, Firearms: 0.5 },
  vehicles: { Mechanical: 3, Momentum: 2, Survival: 2, Mercantile: 2, Firearms: 1.5, Leadership: 1.5, Empathy: 0.5, Conviction: 0.5 },
};

/** True when a feat's requirement ("MENT 2", or another feat's name) is met. */
export function featRequirementMet(requirement: string, attributes: Record<AttributeKey, number>, featNames: string[]): boolean {
  const req = requirement.trim();
  if (!req) return true;
  const attr = /^(PHYS|REF|SOC|MENT)\s*(\d+)$/i.exec(req);
  if (attr) return (attributes[attr[1].toLowerCase() as AttributeKey] ?? 0) >= Number(attr[2]);
  return featNames.some((name) => name.trim().toLowerCase() === req.toLowerCase());
}

/**
 * One starting feat (the rules: "Pick an Archetype or a Feat"; archetypes aren't finished).
 * Nanomancers take the Nanomancy feat; Empaths an Empath feat, its path weighted by focus.
 * Others get a feat they qualify for, weighted toward their focus; Nanomancy and Empathy
 * feats are left to those options.
 */
export function rollFeat(
  options: FeatOption[],
  focus: LearningFocus,
  attributes: Record<AttributeKey, number>,
  kind: FeatKind,
  rng: Rng = Math.random
): FeatOption | undefined {
  if (kind === "empath") {
    const path = weightedPick(EMPATH_PATHS, (p) => EMPATH_PATH_WEIGHTS[focus][p], rng) ?? "reader";
    const name = empathFeatName(path);
    return (
      options.find((f) => f.name === name) ?? {
        category: "Empathy",
        name,
        requirement: "",
        description: `Gain access to all ${empathPathLabel(path)} Empathic Abilities`,
      }
    );
  }
  if (kind === "nanomancer") {
    return (
      options.find((f) => f.name.toLowerCase() === NANOMANCY_FEAT_NAME.toLowerCase()) ?? {
        category: "Nanomancy",
        name: NANOMANCY_FEAT_NAME,
        requirement: `${NANOMANCY_FEAT_REQUIREMENT.attribute.toUpperCase()} ${NANOMANCY_FEAT_REQUIREMENT.value}`,
        description: "Choose a Nanomancy Field; pick one Nanomantic Effect from your field and one from another field.",
      }
    );
  }
  const pool = options.filter((f) => f.category !== "Nanomancy" && f.category !== "Empathy" && featRequirementMet(f.requirement, attributes, []));
  return weightedPick(pool, (f) => FEAT_CATEGORY_WEIGHTS[focus][f.category] ?? 1, rng);
}

/** Field preferences per focus: combat favours Burner/Kinetic, education Physic. */
const FIELD_WEIGHTS: Record<LearningFocus, Record<NanomancyField, number>> = {
  combat: { burner: 3, kinetic: 3, physic: 1 },
  education: { physic: 3, burner: 1, kinetic: 1 },
  vehicles: { kinetic: 2, burner: 1.5, physic: 1 },
};

/** The Nanomancy feat's picks: a field, one effect from it and one from another field. */
export function rollNanomancy(focus: LearningFocus, rng: Rng = Math.random): NonNullable<CharacterSheet["nanomancy"]> {
  const primaryField = weightedPick(NANOMANCY_FIELDS, (f) => FIELD_WEIGHTS[focus][f], rng) ?? "burner";
  const pickFrom = <T>(list: T[]) => list[Math.floor(rng() * list.length)];
  const own = pickFrom(NANOMANCY_EFFECTS.filter((e) => e.field === primaryField));
  const other = pickFrom(NANOMANCY_EFFECTS.filter((e) => e.field !== primaryField));
  return { primaryField, knownEffects: [own.id, other.id], preferredND: 2 };
}
