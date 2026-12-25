import { isRunningImplant } from "@whisperspace/sdk";
import type { PlatformClient } from "@whisperspace/sdk/platform-client";
import type { CharacterSheet } from "../model/character";
import type { SkillsData } from "../model/skills";
import { activeArmour } from "../model/armour";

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

/**
 * Request bodies for the stats calls. Each entry carries its own effect chips: the rules API
 * uses an entry's listed effects and only guesses from its text (e.g. Military Discipline's
 * "Increase Cool Under Fire by +1") when it lists none, so a chip and its text never count twice.
 * Armour is the equipped one.
 */
export function buildDerivedCalcPayloads(sheet: CharacterSheet, skillsData: SkillsData) {
  // The API reads an entry's effects as one comma-separated string ("athletics+1, speed-5").
  const withEffects = <T extends { gameplayEffects?: string[] | string }>(entry: T) => ({
    ...entry,
    gameplayEffects: normalizeEffectsField(entry.gameplayEffects),
  });
  const equipped = activeArmour(sheet);
  const normalizedWeapons = (sheet.weapons ?? []).map(withEffects);
  // "Shut Down cyberware provides no benefits", nor does an implant that isn't installed.
  const normalizedItems = (sheet.inventory ?? []).filter((item) => item.type !== "cyberware" || isRunningImplant(item)).map(withEffects);
  const normalizedArmour = equipped ? withEffects(equipped) : undefined;
  const normalizedFeats = (sheet.feats ?? []).map(withEffects);
  /** Effects not tied to an entry (none today; kept for the request shape). */
  const gameplayEffects: string[] = [];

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
