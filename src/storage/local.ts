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
  const compacted = compactWithDefaults(
    {
      ...prepared,
      weapons: (prepared.weapons ?? []).map((weapon) => compactWithDefaults(weapon, WEAPON_STORAGE_TEMPLATE) ?? weapon),
      armour: prepared.armour
        ? compactWithDefaults(prepared.armour, ARMOUR_STORAGE_TEMPLATE) ?? prepared.armour
        : undefined,
      armours: (prepared.armours ?? []).map((armour) => compactWithDefaults(armour, ARMOUR_STORAGE_TEMPLATE) ?? armour),
      inventory: (prepared.inventory ?? []).map((item) => {
        const template = INVENTORY_STORAGE_TEMPLATES[item.type];
        return compactWithDefaults(item, template) ?? item;
      }),
      feats: (prepared.feats ?? []).map((feat) => compactWithDefaults(feat, FEAT_STORAGE_TEMPLATE) ?? feat),
    },
    getCharacterStorageTemplate()
  );
  return (compacted ?? {}) as CharacterSheet;
}

export function hydrateCharacterForStorage(raw: unknown): CharacterSheet | null {
  if (!raw || typeof raw !== "object") return null;
  const hydrated = hydrateWithDefaults(raw, getCharacterStorageTemplate());
  return {
    ...hydrated,
    weapons: Array.isArray(hydrated.weapons)
      ? hydrated.weapons.map((weapon) => hydrateWithDefaults(weapon, WEAPON_STORAGE_TEMPLATE))
      : [],
    armour: hydrated.armour ? hydrateWithDefaults(hydrated.armour, ARMOUR_STORAGE_TEMPLATE) : undefined,
    armours: Array.isArray(hydrated.armours)
      ? hydrated.armours.map((armour) => hydrateWithDefaults(armour, ARMOUR_STORAGE_TEMPLATE))
      : [],
    inventory: Array.isArray(hydrated.inventory)
      ? hydrated.inventory.map((item) =>
          hydrateWithDefaults(
            item,
            INVENTORY_STORAGE_TEMPLATES[
              item?.type === "cyberware" || item?.type === "narcotics" || item?.type === "hacker_gear"
                ? item.type
                : "item"
            ]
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
