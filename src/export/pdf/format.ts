import type { AttributeKey, CharacterSheet } from "../../model/character";

export type SkillEntry = {
  id: string;
  label: string;
  attribute: AttributeKey;
};

export type LearningFocus = "combat" | "education" | "vehicles";

export type SkillsData = {
  version: number;
  inherent: SkillEntry[];
  learned: Record<LearningFocus, SkillEntry[]>;
};

export type CharacterPdfViewModel = {
  name: string;
  background: string;
  motivation: string;
  learningFocus: LearningFocus;
  cuf: number;
  speed: number;
  stress: number;
  wounds: { light: number; moderate: number; heavy: number };
  indomitable: boolean;
  attributes: Record<AttributeKey, string>;
  inherent: Record<AttributeKey, Array<{ label: string; rank: number }>>;
  learned: Record<LearningFocus, Array<{ label: string; rank: number; maxRank: number }>>;
  weapons: Array<{
    name: string;
    type: string;
    dc: string;
    damage: string;
    range: string;
    ammo: string;
    bulk: string;
    special: string;
  }>;
  armour: {
    name: string;
    protection: string;
    durability: string;
    bulk: string;
    special: string;
  };
  feats: string[];
  inventory: string[];
  cash: string;
};

const MAX_RANK_INHERENT = 5;
const MAX_RANK_ON_FOCUS = 5;
const MAX_RANK_OFF_FOCUS = 2;

function clampRank(value: unknown, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(max, Math.trunc(n)));
}

function compactText(value: unknown, fallback = "-"): string {
  const text = String(value ?? "").trim();
  return text || fallback;
}

function optionalText(value: unknown): string {
  return String(value ?? "").trim();
}

function titleizeToken(value: string): string {
  return value
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function buildWeaponType(
  sheet: CharacterSheet,
  skillsData: SkillsData,
  skillId: string | undefined
): string {
  const equippedWeapon = sheet.weapons?.[0];
  if (String(equippedWeapon?.range ?? "").trim().toLowerCase() === "melee") {
    return "Melee (weapons)";
  }
  if (skillId) {
    const skillLabel =
      skillsData.inherent.find((skill) => skill.id === skillId)?.label ??
      Object.values(skillsData.learned)
        .flat()
        .find((skill) => skill.id === skillId)?.label;
    if (skillLabel) return skillLabel;
    return titleizeToken(skillId);
  }
  const equippedKeywords = equippedWeapon?.keywords ?? [];
  if (equippedKeywords.length > 0) return titleizeToken(String(equippedKeywords[0] ?? ""));
  if ((sheet.nanomancy?.knownEffects?.length ?? 0) > 0) return "nanomancy";
  return "-";
}

function getActiveArmour(sheet: CharacterSheet) {
  if (sheet.equippedArmourId && sheet.armours?.length) {
    const match = sheet.armours.find((armour) => armour.id === sheet.equippedArmourId);
    if (match) return match;
  }
  return sheet.armour ?? sheet.armours?.[0];
}

function formatInventoryEntry(item: CharacterSheet["inventory"][number]): string {
  const name = compactText(item.name, "Item");
  const quantity =
    typeof item.quantity === "number" && item.quantity > 1 ? ` x${item.quantity}` : "";
  return `${name}${quantity}`;
}

export function formatCharacterPdfViewModel(
  sheet: CharacterSheet,
  skillsData: SkillsData,
  derivedStats: { speed: number }
): CharacterPdfViewModel {
  const inherent = {
    phys: [] as Array<{ label: string; rank: number }>,
    ref: [] as Array<{ label: string; rank: number }>,
    soc: [] as Array<{ label: string; rank: number }>,
    ment: [] as Array<{ label: string; rank: number }>,
  };

  for (const skill of skillsData.inherent) {
    inherent[skill.attribute].push({
      label: skill.label,
      rank: clampRank(sheet.skills[skill.id] ?? 0, MAX_RANK_INHERENT),
    });
  }

  const focus = (sheet.learningFocus ?? "combat") as LearningFocus;
  const learned = {
    combat: [] as Array<{ label: string; rank: number; maxRank: number }>,
    education: [] as Array<{ label: string; rank: number; maxRank: number }>,
    vehicles: [] as Array<{ label: string; rank: number; maxRank: number }>,
  };

  (Object.entries(skillsData.learned) as Array<[LearningFocus, SkillEntry[]]>).forEach(([group, skills]) => {
    const maxRank = group === focus ? MAX_RANK_ON_FOCUS : MAX_RANK_OFF_FOCUS;
    learned[group] = skills.map((skill) => ({
      label: skill.label,
      rank: clampRank(sheet.skills[skill.id] ?? 0, maxRank),
      maxRank,
    }));
  });

  const armour = getActiveArmour(sheet);

  return {
    name: compactText(sheet.name, "Unnamed Character"),
    background: optionalText(sheet.background),
    motivation: optionalText(sheet.motivation),
    learningFocus: focus,
    cuf: clampRank(sheet.stress?.cuf ?? 0, 99),
    speed: clampRank(derivedStats.speed ?? 0, 99),
    stress: clampRank(sheet.stress?.current ?? 0, 7),
    wounds: {
      light: clampRank(sheet.wounds?.light ?? 0, 4),
      moderate: clampRank(sheet.wounds?.moderate ?? 0, 2),
      heavy: clampRank(sheet.wounds?.heavy ?? 0, 1),
    },
    indomitable: Boolean(sheet.indomitable),
    attributes: {
      phys: compactText(sheet.attributes?.phys ?? 0, "0"),
      ref: compactText(sheet.attributes?.ref ?? 0, "0"),
      soc: compactText(sheet.attributes?.soc ?? 0, "0"),
      ment: compactText(sheet.attributes?.ment ?? 0, "0"),
    },
    inherent,
    learned,
    weapons: sheet.weapons.slice(0, 2).map((weapon) => ({
      name: compactText(weapon?.name),
      type: compactText(buildWeaponType({ ...sheet, weapons: [weapon] }, skillsData, weapon?.skillId)),
      dc: compactText(weapon?.useDC ?? "-"),
      damage: compactText(weapon?.damage ?? "-"),
      range: compactText(weapon?.range),
      ammo: typeof weapon?.ammo === "number" ? String(weapon.ammo) : "-",
      bulk: typeof weapon?.bulk === "number" ? String(weapon.bulk) : "-",
      special: optionalText((weapon?.keywords ?? []).join(", ")) || "-",
    })),
    armour: {
      name: compactText(armour?.name),
      protection: compactText(armour?.protection),
      durability:
        armour?.durability && typeof armour.durability.current === "number" && typeof armour.durability.max === "number"
          ? `${armour.durability.current}/${armour.durability.max}`
          : "-",
      bulk: compactText(armour?.bulk ?? ""),
      special: optionalText(armour?.special ?? (armour?.keywords ?? []).join(", ")),
    },
    feats: sheet.feats.map((feat) => compactText(feat.name)).filter((value) => value !== "-").slice(0, 2),
    inventory: sheet.inventory.map((item) => formatInventoryEntry(item)).slice(0, 3),
    cash: String(sheet.credits ?? 0),
  };
}
