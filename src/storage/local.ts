import { compactWithDefaults, hydrateWithDefaults } from "@whisperspace/sdk";
import type { CharacterSheet } from "../model/character";
import { createBlankCharacter } from "../model/character";

const DRAFT_KEY = "ws_character_builder_draft_v1";
/** The open character as last saved (or loaded), kept beside the draft so a reload can tell the draft's unsaved changes. */
const DRAFT_SAVED_KEY = "ws_character_builder_draft_saved_v1";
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
    // Stored records leave out fields equal to this template, so it must not change when
    // new-character defaults do (a saved 0 would come back as the new default).
    skillPoints: 0,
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

/**
 * Stored characters carry this marker. Version 2 keeps gear entries exactly as they are;
 * unmarked (version 1) saves stripped gear fields that matched the rules catalog or a
 * default, which could not be undone reliably, so they are read back best-effort.
 */
const STORAGE_VERSION_KEY = "storageVersion";
const STORAGE_VERSION = 2;

export function compactCharacterForStorage(sheet: CharacterSheet): CharacterSheet {
  const prepared = dedupeLegacyArmour(sheet);
  // Gear is kept whole: dropping fields that match the catalog or a default can't be undone
  // when the catalog later changes, or when a field equals the default but not the catalog.
  const { weapons, armour, armours, inventory, ...rest } = prepared;
  const compacted = (compactWithDefaults(rest, getCharacterStorageTemplate()) ?? {}) as Record<string, unknown>;
  return JSON.parse(
    JSON.stringify({ ...compacted, weapons, armour, armours, inventory, [STORAGE_VERSION_KEY]: STORAGE_VERSION })
  ) as CharacterSheet;
}

const INVENTORY_TYPES = ["cyberware", "narcotics", "hacker_gear", "item"] as const;
type InventoryType = (typeof INVENTORY_TYPES)[number];

/** Version 1 dropped an inventory entry's type when it matched its own template: find it from the catalog. */
function legacyInventoryType(gearData: CachedGearData | null, item: Record<string, unknown>): InventoryType {
  if (INVENTORY_TYPES.includes(item.type as InventoryType)) return item.type as InventoryType;
  for (const type of INVENTORY_TYPES) {
    if (matchCachedInventory(gearData, { ...item, type } as CharacterSheet["inventory"][number])) return type;
  }
  return "item";
}

/** Version 1 gear: fill catalog values first, then defaults for whatever is still missing. */
function hydrateLegacyGear(hydrated: CharacterSheet, gearData: CachedGearData | null): CharacterSheet {
  const asList = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
  return {
    ...hydrated,
    weapons: asList<CharacterSheet["weapons"][number]>(hydrated.weapons).map((weapon) =>
      hydrateWithDefaults(restoreCatalogDerivedWeaponFields(gearData, weapon), WEAPON_STORAGE_TEMPLATE)
    ),
    armour: hydrated.armour
      ? hydrateWithDefaults(restoreCatalogDerivedArmourFields(gearData, hydrated.armour), ARMOUR_STORAGE_TEMPLATE)
      : undefined,
    armours: asList<NonNullable<CharacterSheet["armour"]>>(hydrated.armours).map((entry) =>
      hydrateWithDefaults(restoreCatalogDerivedArmourFields(gearData, entry), ARMOUR_STORAGE_TEMPLATE)
    ),
    inventory: asList<Record<string, unknown>>(hydrated.inventory).map((raw) => {
      const type = legacyInventoryType(gearData, raw);
      const item = { ...raw, type } as CharacterSheet["inventory"][number];
      return hydrateWithDefaults(restoreCatalogDerivedInventoryFields(gearData, item), INVENTORY_STORAGE_TEMPLATES[type]);
    }) as CharacterSheet["inventory"],
    feats: asList<CharacterSheet["feats"][number]>(hydrated.feats).map((feat) => hydrateWithDefaults(feat, FEAT_STORAGE_TEMPLATE)),
  };
}

export function hydrateCharacterForStorage(raw: unknown): CharacterSheet | null {
  if (!raw || typeof raw !== "object") return null;
  const { [STORAGE_VERSION_KEY]: version, ...record } = raw as Record<string, unknown>;
  const hydrated = hydrateWithDefaults(record, getCharacterStorageTemplate());
  if (version === STORAGE_VERSION) {
    return { ...hydrated, armour: hydrated.armour ?? undefined };
  }
  return hydrateLegacyGear(hydrated, readCachedGearData());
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

export function loadDraftSaved(): CharacterSheet | null {
  return readStoredCharacter(DRAFT_SAVED_KEY);
}

export function saveDraftSaved(sheet: CharacterSheet) {
  try {
    writeStoredCharacter(DRAFT_SAVED_KEY, sheet);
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

// ---- cloud revisions ----------------------------------------------------------
// The server's updatedAt for each cloud character as last loaded or saved in this
// browser. Saves send it as If-Unmodified-Since, so a save made elsewhere since then
// is reported as a conflict. (The sheet's own updatedAt changes on every edit, so it
// can't serve as the lock.)

const CLOUD_REVISIONS_KEY = "ws_character_cloud_revisions_v1";

function readCloudRevisions(): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(CLOUD_REVISIONS_KEY) ?? "{}");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function cloudRevision(id: string): string | undefined {
  return readCloudRevisions()[id];
}

/** Record the server copy the builder now holds for this character. */
export function rememberCloudRevision(id: string, updatedAt: string | undefined): void {
  if (!id || !updatedAt) return;
  try {
    localStorage.setItem(CLOUD_REVISIONS_KEY, JSON.stringify({ ...readCloudRevisions(), [id]: updatedAt }));
  } catch {
    // ignore storage errors: saves fall back to the sheet's own timestamp
  }
}
