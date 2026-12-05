import type { AttributeKey, CharacterSheet, InventoryItem, Weapon, Armour } from "./character";
import { startingCreditsFor } from "./character";
import type { GearData } from "./gearCatalog";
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
  rng: Rng = Math.random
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

type CatalogWeapon = GearData["weapons"]["weapons"][number];
type CatalogArmour = GearData["armour"]["armor"][number];

export type GearPurchase = {
  weapon?: CatalogWeapon;
  armour?: CatalogArmour;
  items: GearData["items"]["items"];
  spent: number;
};

/**
 * Buy a weapon and armour (and a couple of cheap items with what's left) within `credits`.
 * Every character tries to get both. Weapons should use a skill the character has; with none,
 * a cheap melee or light weapon. Combat characters pick from the pricier affordable pairs
 * (mid-tier), others from the cheaper ones. Armour without protection is a last resort.
 */
export function buyStartingGear(
  credits: number,
  focus: LearningFocus,
  skills: Record<string, number>,
  gearData: GearData,
  rng: Rng = Math.random
): GearPurchase {
  const cost = (entry: { cost?: number }) => Math.max(0, Number(entry.cost) || 0);
  const weapons = gearData.weapons.weapons;
  const skilled = weapons.filter((w) => (skills[w.skillId ?? ""] ?? 0) > 0);
  const basic = weapons.filter((w) => w.skillId === "melee_weapons" || w.skillId === "weapons_light");
  const protective = gearData.armour.armor.filter((a) => (a.protection ?? 0) > 0);
  const pairsFrom = (weaponPool: CatalogWeapon[], armourPool: CatalogArmour[]) =>
    weaponPool
      .flatMap((weapon) => armourPool.map((armour) => ({ weapon, armour, total: cost(weapon) + cost(armour) })))
      .filter((pair) => pair.total <= credits)
      .sort((a, b) => a.total - b.total);
  // Prefer a weapon the character is trained in; if that leaves no room for armour, a basic
  // melee/light weapon anyone can use; then any weapon. Armour without protection comes last.
  const pairs =
    [
      pairsFrom(skilled, protective),
      pairsFrom([...new Set([...skilled, ...basic])], protective),
      pairsFrom(weapons, protective),
      pairsFrom(weapons, gearData.armour.armor),
    ].find((list) => list.length) ?? [];
  const weaponPool = skilled.some((w) => cost(w) <= credits) ? skilled : basic.length ? basic : weapons;

  let weapon: CatalogWeapon | undefined;
  let armour: CatalogArmour | undefined;
  if (pairs.length) {
    // Combat: the pricier 40% of affordable pairs; others: the cheaper 40%.
    const slice = Math.max(1, Math.ceil(pairs.length * 0.4));
    const pool = focus === "combat" ? pairs.slice(-slice) : pairs.slice(0, slice);
    const chosen = weightedPick(pool, (pair) => 1 + (skills[pair.weapon.skillId ?? ""] ?? 0), rng) ?? pool[0];
    weapon = chosen.weapon;
    armour = chosen.armour;
  } else {
    // Can't afford both: the cheapest usable weapon, then armour if anything is left.
    weapon = [...weaponPool].sort((a, b) => cost(a) - cost(b)).find((w) => cost(w) <= credits);
    const left = credits - (weapon ? cost(weapon) : 0);
    armour = [...gearData.armour.armor].sort((a, b) => cost(a) - cost(b)).find((a) => cost(a) <= left);
  }

  let left = credits - (weapon ? cost(weapon) : 0) - (armour ? cost(armour) : 0);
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
  return { weapon, armour, items, spent: credits - left };
}

/** Catalog entries as sheet gear (fresh ids so copies stay distinct). */
export function sheetWeapon(entry: CatalogWeapon): Weapon {
  return {
    id: entry.id ?? crypto.randomUUID(),
    name: entry.name,
    skillId: entry.skillId,
    useDC: entry.useDC,
    damage: entry.damage,
    range: entry.range,
    ammo: entry.ammo,
    bulk: entry.bulk,
    req: entry.req,
    cost: entry.cost,
    damageType: entry.damageType,
    keywords: [...(entry.keywords ?? [])],
  };
}
export function sheetArmour(entry: CatalogArmour): Armour {
  return {
    id: crypto.randomUUID(),
    name: entry.name,
    protection: entry.protection,
    durability: { current: entry.durability, max: entry.durability },
    bulk: entry.bulk,
    req: entry.req,
    cost: entry.cost,
    special: entry.special,
    keywords: [...(entry.keywords ?? [])],
  };
}
export function sheetItem(entry: GearData["items"]["items"][number]): InventoryItem {
  return {
    id: crypto.randomUUID(),
    type: "item",
    name: entry.name,
    quantity: 1,
    uses: entry.uses,
    bulk: entry.bulk,
    effect: entry.effect,
    cost: entry.cost,
  };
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
  const armours = purchase.armour ? [sheetArmour(purchase.armour)] : [];
  return {
    credits: rolled - purchase.spent,
    weapons: purchase.weapon ? [sheetWeapon(purchase.weapon)] : [],
    armours,
    equippedArmourId: armours[0]?.id,
    inventory: purchase.items.map(sheetItem),
  };
}
