import { compactWithDefaults, hydrateWithDefaults } from "@whisperspace/sdk";
import type { CharacterSheet } from "../model/character";
import { createBlankCharacter } from "../model/character";

const DRAFT_KEY = "ws_character_builder_draft_v1";
const LOCAL_SAVED_KEY = "ws_character_saved_local_v1";
const LAST_SAVED_KEY = "ws_character_last_saved_v1";

const WEAPON_STORAGE_TEMPLATE = {
  name: "",
  skillId: "",
  useDC: 8,
  damage: 0,
  keywords: [],
  keywordParams: {},
  range: undefined,
  ammo: undefined,
  bulk: undefined,
  req: undefined,
  cost: undefined,
  gameplayEffects: undefined,
};

const ARMOUR_STORAGE_TEMPLATE = {
  name: "",
  keywords: [],
  keywordParams: {},
  protection: 0,
  durability: { current: 0, max: 0 },
  bulk: undefined,
  req: undefined,
  cost: undefined,
  special: undefined,
  gameplayEffects: undefined,
};

const FEAT_STORAGE_TEMPLATE = {
  name: "",
  description: "",
  statusEffects: undefined,
  gameplayEffects: undefined,
};

const INVENTORY_STORAGE_TEMPLATES = {
  item: {
    type: "item" as const,
    name: "",
    quantity: 1,
    uses: "",
    bulk: 0,
    effect: "",
    cost: 0,
    statusEffects: undefined,
    gameplayEffects: undefined,
  },
  cyberware: {
    type: "cyberware" as const,
    name: "",
    quantity: 1,
    bulk: 1,
    tier: 1,
    installationDifficulty: 0,
    requirements: "",
    physicalImpact: "",
    effect: "",
    cost: 0,
    statusEffects: undefined,
    gameplayEffects: undefined,
  },
  narcotics: {
    type: "narcotics" as const,
    name: "",
    bulk: 1,
    quantity: 1,
    uses: 1,
    addictionScore: 0,
    legality: "",
    effect: "",
    cost: 0,
    statusEffects: undefined,
    gameplayEffects: undefined,
  },
  hacker_gear: {
    type: "hacker_gear" as const,
    name: "",
    quantity: 1,
    bulk: 1,
    cost: 0,
    notes: "",
    systemTierAccess: 1,
    maxSoftwareTier: 1,
    tier: undefined,
    gameplayEffects: undefined,
  },
};

type CachedGearData = {
  items?: { items?: Array<Record<string, unknown>> };
  cyberware?: { cyberware?: Array<Record<string, unknown>> };
  narcotics?: { narcotics?: Array<Record<string, unknown>> };
  hacking?: { rigs?: Array<Record<string, unknown>>; software?: Array<Record<string, unknown>> };
  weapons?: { weapons?: Array<Record<string, unknown>> };
  armour?: { armor?: Array<Record<string, unknown>> };
};

function normalizeString(value: unknown): string {
  return String(value ?? "").trim();
}

function readCachedGearData(): CachedGearData | null {
  try {
    const raw = localStorage.getItem("ws_rules_gear_json");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedGearData;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function matchCachedWeapon(
  gearData: CachedGearData | null,
  weapon: CharacterSheet["weapons"][number]
): Record<string, unknown> | null {
  const entries = gearData?.weapons?.weapons ?? [];
  return (
    entries.find((entry) => normalizeString(entry.id) && normalizeString(entry.id) === normalizeString(weapon.id)) ??
    entries.find((entry) => normalizeString(entry.name).toLowerCase() === normalizeString(weapon.name).toLowerCase()) ??
    null
  );
}

function matchCachedArmour(
  gearData: CachedGearData | null,
  armour: NonNullable<CharacterSheet["armour"]>
): Record<string, unknown> | null {
  const entries = gearData?.armour?.armor ?? [];
  return entries.find((entry) => normalizeString(entry.name).toLowerCase() === normalizeString(armour.name).toLowerCase()) ?? null;
}

function matchCachedInventory(
  gearData: CachedGearData | null,
  item: CharacterSheet["inventory"][number]
): Record<string, unknown> | null {
  const key = normalizeString(item.name).toLowerCase();
  if (!key) return null;
  if (item.type === "item") {
    return gearData?.items?.items?.find((entry) => normalizeString(entry.name).toLowerCase() === key) ?? null;
  }
  if (item.type === "cyberware") {
    return gearData?.cyberware?.cyberware?.find((entry) => normalizeString(entry.name).toLowerCase() === key) ?? null;
  }
  if (item.type === "narcotics") {
    return gearData?.narcotics?.narcotics?.find((entry) => normalizeString(entry.name).toLowerCase() === key) ?? null;
  }
  return (
    gearData?.hacking?.rigs?.find((entry) => normalizeString(entry.name).toLowerCase() === key) ??
    gearData?.hacking?.software?.find((entry) => normalizeString(entry.name).toLowerCase() === key) ??
    null
  );
}

function stripCatalogDerivedWeaponFields(
  gearData: CachedGearData | null,
  weapon: CharacterSheet["weapons"][number]
): CharacterSheet["weapons"][number] {
  const template = matchCachedWeapon(gearData, weapon);
  if (!template) return weapon;
  const next = { ...weapon } as Record<string, unknown>;
  if ((next.skillId ?? "") === (template.skillId ?? "")) delete next.skillId;
  if ((next.useDC ?? 8) === (template.useDC ?? 8)) delete next.useDC;
  if ((next.damage ?? 0) === (template.damage ?? 0)) delete next.damage;
  if ((next.range ?? undefined) === (template.range ?? undefined)) delete next.range;
  if ((next.ammo ?? undefined) === (template.ammo ?? undefined)) delete next.ammo;
  if ((next.bulk ?? undefined) === (template.bulk ?? undefined)) delete next.bulk;
  if ((next.req ?? undefined) === (template.req ?? undefined)) delete next.req;
  if ((next.cost ?? undefined) === (template.cost ?? undefined)) delete next.cost;
  if (JSON.stringify(next.keywords ?? []) === JSON.stringify(template.keywords ?? [])) delete next.keywords;
  return next as CharacterSheet["weapons"][number];
}

function restoreCatalogDerivedWeaponFields(
  gearData: CachedGearData | null,
  weapon: CharacterSheet["weapons"][number]
): CharacterSheet["weapons"][number] {
  const template = matchCachedWeapon(gearData, weapon);
  if (!template) return weapon;
  return {
    ...template,
    ...weapon,
    id: weapon.id ?? String(template.id ?? ""),
    name: weapon.name ?? String(template.name ?? ""),
    keywords: weapon.keywords ?? (Array.isArray(template.keywords) ? (template.keywords as string[]) : undefined),
  } as CharacterSheet["weapons"][number];
}

function stripCatalogDerivedArmourFields(
  gearData: CachedGearData | null,
  armour: NonNullable<CharacterSheet["armour"]>
): NonNullable<CharacterSheet["armour"]> {
  const template = matchCachedArmour(gearData, armour);
  if (!template) return armour;
  const next = { ...armour } as Record<string, unknown>;
  if ((next.protection ?? 0) === (template.protection ?? 0)) delete next.protection;
  const durability = (next.durability ?? {}) as Record<string, unknown>;
  const max = Number(durability.max ?? 0);
  if (max === Number(template.durability ?? 0)) {
    next.durability = { ...durability };
    delete (next.durability as Record<string, unknown>).max;
    if (Object.keys(next.durability as Record<string, unknown>).length === 0) delete next.durability;
  }
  if ((next.bulk ?? undefined) === (template.bulk ?? undefined)) delete next.bulk;
  if ((next.req ?? undefined) === (template.req ?? undefined)) delete next.req;
  if ((next.cost ?? undefined) === (template.cost ?? undefined)) delete next.cost;
  if ((next.special ?? undefined) === (template.special ?? undefined)) delete next.special;
  if (JSON.stringify(next.keywords ?? []) === JSON.stringify(template.keywords ?? [])) delete next.keywords;
  return next as NonNullable<CharacterSheet["armour"]>;
}

function restoreCatalogDerivedArmourFields(
  gearData: CachedGearData | null,
  armour: NonNullable<CharacterSheet["armour"]>
): NonNullable<CharacterSheet["armour"]> {
  const template = matchCachedArmour(gearData, armour);
  if (!template) return armour;
  const durability = armour.durability ?? {};
  return {
    ...template,
    ...armour,
    name: armour.name ?? String(template.name ?? ""),
    durability: {
      current: Number(durability.current ?? durability.max ?? template.durability ?? 0),
      max: Number(durability.max ?? template.durability ?? 0),
    },
    keywords: armour.keywords ?? (Array.isArray(template.keywords) ? (template.keywords as string[]) : undefined),
  };
}

function stripCatalogDerivedInventoryFields(
  gearData: CachedGearData | null,
  item: CharacterSheet["inventory"][number]
): CharacterSheet["inventory"][number] {
  const template = matchCachedInventory(gearData, item);
  if (!template) return item;
  const next = { ...item } as Record<string, unknown>;
  for (const key of Object.keys(template)) {
    if (key === "name" || key === "type") continue;
    if (JSON.stringify(next[key]) === JSON.stringify(template[key])) {
      delete next[key];
    }
  }
  return next as CharacterSheet["inventory"][number];
}

function restoreCatalogDerivedInventoryFields(
  gearData: CachedGearData | null,
  item: CharacterSheet["inventory"][number]
): CharacterSheet["inventory"][number] {
  const template = matchCachedInventory(gearData, item);
  if (!template) return item;
  return {
    ...template,
    ...item,
    type: item.type,
    name: item.name ?? String(template.name ?? ""),
  } as CharacterSheet["inventory"][number];
}

function getCharacterStorageTemplate(): CharacterSheet {
  const base = createBlankCharacter();
  return {
    ...base,
    id: "",
    createdAt: "",
    updatedAt: "",
  };
}

function dedupeLegacyArmour(sheet: CharacterSheet): CharacterSheet {
  if (!sheet.armour || !Array.isArray(sheet.armours) || sheet.armours.length === 0) return sheet;
  const primary = sheet.armours.find((armour) => armour.id === sheet.equippedArmourId) ?? sheet.armours[0];
  if (!primary) return sheet;
  const sameId = sheet.armour.id && primary.id && sheet.armour.id === primary.id;
  const sameShape =
    !sheet.armour.id &&
    !primary.id &&
    JSON.stringify(sheet.armour) === JSON.stringify(primary);
  if (!sameId && !sameShape) return sheet;
  return { ...sheet, armour: undefined };
}

export function compactCharacterForStorage(sheet: CharacterSheet): CharacterSheet {
  const prepared = dedupeLegacyArmour(sheet);
  const gearData = readCachedGearData();
  const compacted = compactWithDefaults(
    {
      ...prepared,
      weapons: (prepared.weapons ?? []).map((weapon) =>
        compactWithDefaults(stripCatalogDerivedWeaponFields(gearData, weapon), WEAPON_STORAGE_TEMPLATE) ?? weapon
      ),
      armour: prepared.armour
        ? compactWithDefaults(stripCatalogDerivedArmourFields(gearData, prepared.armour), ARMOUR_STORAGE_TEMPLATE) ?? prepared.armour
        : undefined,
      armours: (prepared.armours ?? []).map((armour) =>
        compactWithDefaults(stripCatalogDerivedArmourFields(gearData, armour), ARMOUR_STORAGE_TEMPLATE) ?? armour
      ),
      inventory: (prepared.inventory ?? []).map((item) => {
        const template = INVENTORY_STORAGE_TEMPLATES[item.type];
        return compactWithDefaults(stripCatalogDerivedInventoryFields(gearData, item), template) ?? item;
      }),
      feats: (prepared.feats ?? []).map((feat) => compactWithDefaults(feat, FEAT_STORAGE_TEMPLATE) ?? feat),
    },
    getCharacterStorageTemplate()
  );
  return (compacted ?? {}) as CharacterSheet;
}

export function hydrateCharacterForStorage(raw: unknown): CharacterSheet | null {
  if (!raw || typeof raw !== "object") return null;
  const gearData = readCachedGearData();
  const hydrated = hydrateWithDefaults(raw, getCharacterStorageTemplate());
  return {
    ...hydrated,
    weapons: Array.isArray(hydrated.weapons)
      ? hydrated.weapons.map((weapon) =>
          restoreCatalogDerivedWeaponFields(
            gearData,
            hydrateWithDefaults(weapon, WEAPON_STORAGE_TEMPLATE)
          )
        )
      : [],
    armour: hydrated.armour
      ? restoreCatalogDerivedArmourFields(
          gearData,
          hydrateWithDefaults(hydrated.armour, ARMOUR_STORAGE_TEMPLATE)
        )
      : undefined,
    armours: Array.isArray(hydrated.armours)
      ? hydrated.armours.map((armour) =>
          restoreCatalogDerivedArmourFields(
            gearData,
            hydrateWithDefaults(armour, ARMOUR_STORAGE_TEMPLATE)
          )
        )
      : [],
    inventory: Array.isArray(hydrated.inventory)
      ? hydrated.inventory.map((item) =>
          restoreCatalogDerivedInventoryFields(
            gearData,
            hydrateWithDefaults(
              item,
              INVENTORY_STORAGE_TEMPLATES[
                item?.type === "cyberware" || item?.type === "narcotics" || item?.type === "hacker_gear"
                  ? item.type
                  : "item"
              ]
            )
          )
        )
      : [],
    feats: Array.isArray(hydrated.feats)
      ? hydrated.feats.map((feat) => hydrateWithDefaults(feat, FEAT_STORAGE_TEMPLATE))
      : [],
  };
}

function readStoredCharacter(key: string): CharacterSheet | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return hydrateCharacterForStorage(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeStoredCharacter(key: string, sheet: CharacterSheet): void {
  localStorage.setItem(key, JSON.stringify(compactCharacterForStorage(sheet)));
}

export function loadDraft(): CharacterSheet | null {
  return readStoredCharacter(DRAFT_KEY);
}

export function saveDraft(sheet: CharacterSheet) {
  try {
    writeStoredCharacter(DRAFT_KEY, sheet);
  } catch {
    // ignore storage errors
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore storage errors
  }
}

export function loadLocalSaves(): Record<string, CharacterSheet> {
  try {
    const raw = localStorage.getItem(LOCAL_SAVED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, CharacterSheet> = {};
    for (const [id, entry] of Object.entries(parsed)) {
      const hydrated = hydrateCharacterForStorage(entry);
      if (hydrated) out[id] = hydrated;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveLocalSaves(next: Record<string, CharacterSheet>) {
  const compacted = Object.fromEntries(
    Object.entries(next).map(([id, sheet]) => [id, compactCharacterForStorage(sheet)])
  );
  localStorage.setItem(LOCAL_SAVED_KEY, JSON.stringify(compacted));
}

export function loadLastSaved(): CharacterSheet | null {
  return readStoredCharacter(LAST_SAVED_KEY);
}

export function saveLastSaved(sheet: CharacterSheet) {
  writeStoredCharacter(LAST_SAVED_KEY, sheet);
}
