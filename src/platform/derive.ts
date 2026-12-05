import type { PlatformClient } from "@whisperspace/sdk/platform-client";
import type { CharacterSheet } from "../model/character";
import type { SkillsData } from "../model/skills";

function normalizeTarget(raw: string) {
  const key = raw.trim().toLowerCase().replace(/\s+/g, "_");
  if (key === "physique") return "phys";
  if (key === "reflex") return "ref";
  if (key === "social") return "soc";
  if (key === "mental") return "ment";
  if (key === "cool_under_fire" || key === "coolunderfire" || key === "cuf") return "cool_under_fire";
  if (key === "carryingcapacity" || key === "inventoryslots" || key === "inventory_slots") {
    return "carrying_capacity";
  }
  return key;
}

function normalizeEffect(effect: string) {
  const match = effect.trim().match(/^([a-zA-Z0-9 _-]+)\s*([+-]\d+)$/);
  if (!match) return effect.trim();
  return `${normalizeTarget(match[1])}${match[2]}`;
}

function normalizeEffectsField(value?: string[] | string) {
  if (!value) return undefined;
  const parts = Array.isArray(value) ? value : String(value).split(",");
  const normalized = parts.map((part) => normalizeEffect(String(part))).filter(Boolean);
  return normalized.length ? normalized.join(", ") : undefined;
}

function collectEffects(value?: string[] | string) {
  const normalized = normalizeEffectsField(value);
  if (!normalized) return [] as string[];
  return normalized
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function buildDerivedCalcPayloads(sheet: CharacterSheet, skillsData: SkillsData) {
  const normalizedWeapons = (sheet.weapons ?? []).map((weapon) => ({
    ...weapon,
    gameplayEffects: undefined,
  }));
  const normalizedItems = (sheet.inventory ?? []).map((item) => ({
    ...item,
    gameplayEffects: undefined,
  }));
  const normalizedArmour = sheet.armour
    ? { ...sheet.armour, gameplayEffects: undefined }
    : undefined;
  const normalizedFeats = (sheet.feats ?? []).map((feat) => ({
    ...feat,
    gameplayEffects: undefined,
  }));
  const gameplayEffects = [
    ...(sheet.weapons ?? []).flatMap((weapon) => collectEffects(weapon.gameplayEffects)),
    ...(sheet.inventory ?? []).flatMap((item) => collectEffects(item.gameplayEffects)),
    ...collectEffects(sheet.armour?.gameplayEffects),
    ...(sheet.feats ?? []).flatMap((feat) => collectEffects(feat.gameplayEffects)),
  ];

  return {
    normalizedWeapons,
    normalizedItems,
    normalizedArmour,
    normalizedFeats,
    gameplayEffects,
    attrsRequestBody: {
      skills: sheet.skills ?? {},
      inherentSkills: skillsData.inherent,
      weapons: normalizedWeapons,
      armour: normalizedArmour,
      items: normalizedItems,
      feats: normalizedFeats,
      gameplayEffects,
    },
    cufRequestBody: {
      skills: sheet.skills ?? {},
      weapons: normalizedWeapons,
      armour: normalizedArmour,
      items: normalizedItems,
      feats: normalizedFeats,
      gameplayEffects,
    },
    speedRequestBody: {
      phys: sheet.attributes.phys ?? 0,
      weapons: normalizedWeapons,
      armour: normalizedArmour,
      items: normalizedItems,
      feats: normalizedFeats,
      gameplayEffects,
    },
    capacityRequestBody: {
      phys: sheet.attributes.phys ?? 0,
      weapons: normalizedWeapons,
      armour: normalizedArmour,
      items: normalizedItems,
      feats: normalizedFeats,
      gameplayEffects,
    },
  };
}

export type DerivedCharacterStats = {
  attributes: CharacterSheet["attributes"];
  cuf: number;
  speed: number;
  capacity: number;
  /** Rank changes per skill id from gear, feats and other gameplay effects. */
  skillDeltas: Record<string, number>;
};

function readSkillDeltas(payload: unknown): Record<string, number> {
  const skills = (payload as { gameplayDeltas?: { skills?: unknown } } | null)?.gameplayDeltas?.skills;
  if (!skills || typeof skills !== "object" || Array.isArray(skills)) return {};
  return Object.fromEntries(
    Object.entries(skills as Record<string, unknown>).filter(
      (entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] !== 0
    )
  );
}

export async function deriveCharacterStats(
  platformClient: PlatformClient,
  sheet: CharacterSheet,
  skillsData: SkillsData,
  fallback?: { speed?: number; capacity?: number }
): Promise<DerivedCharacterStats> {
  const {
    attrsRequestBody,
    cufRequestBody,
    normalizedWeapons,
    normalizedArmour,
    normalizedItems,
    normalizedFeats,
    gameplayEffects,
  } =
    buildDerivedCalcPayloads(sheet, skillsData);

  const [attrsPayload, cufPayload] = await Promise.all([
    platformClient.calcPost("derive-attributes", attrsRequestBody),
    platformClient.calcPost("derive-cuf", cufRequestBody),
  ]);

  const attrsPayloadTyped = attrsPayload as
    | CharacterSheet["attributes"]
    | { attributes?: CharacterSheet["attributes"] };
  const attrs = ((attrsPayloadTyped as { attributes?: CharacterSheet["attributes"] }).attributes ??
    attrsPayloadTyped) as CharacterSheet["attributes"];
  const cufPayloadTyped = cufPayload as { cuf?: number; coolUnderFire?: number };
  const phys = attrs.phys ?? sheet.attributes.phys;

  const speedRequestBody = {
    phys,
    weapons: normalizedWeapons,
    armour: normalizedArmour,
    items: normalizedItems,
    feats: normalizedFeats,
    gameplayEffects,
  };
  const capacityRequestBody = {
    phys,
    weapons: normalizedWeapons,
    armour: normalizedArmour,
    items: normalizedItems,
    feats: normalizedFeats,
    gameplayEffects,
  };

  const [speedPayloadRaw, capacityPayloadRaw] = await Promise.all([
    platformClient.calcPost("derive-speed", speedRequestBody),
    platformClient.calcPost("derive-capacity", capacityRequestBody),
  ]);

  const speedPayload = speedPayloadRaw as { speed?: number };
  const capacityPayload = capacityPayloadRaw as { capacity?: number; carryingCapacity?: number };

  return {
    attributes: {
      phys: attrs.phys ?? sheet.attributes.phys,
      ref: attrs.ref ?? sheet.attributes.ref,
      soc: attrs.soc ?? sheet.attributes.soc,
      ment: attrs.ment ?? sheet.attributes.ment,
    },
    cuf: cufPayloadTyped.cuf ?? cufPayloadTyped.coolUnderFire ?? sheet.stress.cuf,
    speed: speedPayload.speed ?? fallback?.speed ?? 0,
    capacity: capacityPayload.carryingCapacity ?? capacityPayload.capacity ?? fallback?.capacity ?? 0,
    skillDeltas: readSkillDeltas(attrsPayload),
  };
}
