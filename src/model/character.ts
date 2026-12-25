import type { CyberState } from "@whisperspace/sdk";
import type { CustomEmpathicAbility, NanomancyEffect } from "@whisperspace/sdk";
export type AttributeKey = "phys" | "ref" | "soc" | "ment";

export type Weapon = {
  id?: string;
  name?: string;
  skillId?: string;
  useDC?: number;
  damage?: number;
  keywords?: string[];
  keywordParams?: Record<string, string | number | boolean>;
  range?: string;
  ammo?: number;
  bulk?: number;
  req?: string;
  cost?: number;
  gameplayEffects?: string[];
  damageType?: string;
};

export type Armour = {
  id?: string;
  name?: string;
  keywords?: string[];
  keywordParams?: Record<string, string | number | boolean>;
  protection?: number;
  durability?: { current?: number; max?: number };
  bulk?: number;
  req?: string;
  cost?: number;
  special?: string;
  gameplayEffects?: string[];
};

export type InventoryItem =
  | {
      id?: string;
      type: "item";
      name?: string;
      quantity?: number;
      uses?: string;
      bulk?: number;
      effect?: string;
      cost?: number;
      statusEffects?: string;
      gameplayEffects?: string[];
    }
  | {
      id?: string;
      type: "cyberware";
      name?: string;
      quantity?: number;
      bulk?: number;
      tier?: number;
      installationDifficulty?: number;
      requirements?: string;
      physicalImpact?: string;
      effect?: string;
      cost?: number;
      statusEffects?: string;
      gameplayEffects?: string[];
      /** Installed, booted, damaged (sdk CyberState); absent: carried. */
      cyber?: CyberState;
    }
  | {
      id?: string;
      type: "narcotics";
      name?: string;
      bulk?: number;
      quantity?: number;
      uses?: number;
      addictionScore?: number;
      legality?: string;
      effect?: string;
      cost?: number;
      statusEffects?: string;
      gameplayEffects?: string[];
    }
  | {
      id?: string;
      type: "hacker_gear";
      name?: string;
      quantity?: number;
      bulk?: number;
      cost?: number;
      notes?: string;
      systemTierAccess?: number;
      maxSoftwareTier?: number;
      tier?: number;
      gameplayEffects?: string[];
    };

export type CharacterSheet = {
  id: string;
  name: string;
  background: string;
  motivation: string;
  attributes: Record<AttributeKey, number>;
  skills: Record<string, number>;
  learningFocus?: "combat" | "education" | "vehicles";
  skillPoints?: number;
  stress: { current: number; cuf: number; cufLoss: number };
  wounds: { light: number; moderate: number; heavy: number };
  weapons: Weapon[];
  armour?: Armour;
  armours?: Armour[];
  equippedArmourId?: string;
  inventory: InventoryItem[];
  credits: number;
  feats: Array<{
    name?: string;
    description?: string;
    statusEffects?: string;
    gameplayEffects?: string[];
  }>;
  indomitable: boolean;
  tags?: string[];
  notes: string;
  nanomancy?: {
    primaryField?: "burner" | "physic" | "kinetic";
    /** Official effect ids. */
    knownEffects?: string[];
    preferredND?: number;
    /** Homebrew effects, as full copies (they count toward known effects too). */
    customEffects?: NanomancyEffect[];
  };
  /** Homebrew empathic abilities the character added (opt-in, per path), as full copies. */
  empathy?: { abilities?: CustomEmpathicAbility[] };
  /** Pictures uploaded to the account's media (as NPCs have): a portrait, and a round token for the table. */
  images?: { portrait?: string; token?: string };
  createdAt: string;
  updatedAt: string;
  version: 1;
};

export type BuilderStep =
  | "origin"
  | "archetype"
  | "feats"
  | "nanomancy"
  | "empathy"
  | "skills"
  | "equipment"
  | "review";

/** Skill points a new character starts with (the rules' "typical starting character"). */
export const DEFAULT_SKILL_POINTS = 30;

export function createBlankCharacter(): CharacterSheet {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name: "",
    background: "",
    motivation: "",
    attributes: {
      phys: 0,
      ref: 0,
      soc: 0,
      ment: 0,
    },
    skills: {},
    learningFocus: undefined,
    skillPoints: DEFAULT_SKILL_POINTS,
    stress: { current: 0, cuf: 0, cufLoss: 0 },
    wounds: { light: 0, moderate: 0, heavy: 0 },
    weapons: [],
    armour: undefined,
    armours: [],
    equippedArmourId: undefined,
    inventory: [],
    credits: 0,
    feats: [],
    indomitable: false,
    tags: [],
    notes: "",
    nanomancy: {
      primaryField: undefined,
      knownEffects: [],
      preferredND: 2,
    },
    createdAt: now,
    updatedAt: now,
    version: 1,
  };
}

export function updateTimestamp(sheet: CharacterSheet): CharacterSheet {
  return { ...sheet, updatedAt: new Date().toISOString() };
}

/** Starting credits from a d12 roll (rules: d12 × 50 + 800). */
export const startingCreditsFor = (d12: number) => d12 * 50 + 800;

/** A character someone is starting now: blank, with starting credits already rolled (1d12 × 50 +
 *  800; the Origin step can reroll). Not for reading saved characters: those keep their credits. */
export function createNewCharacter(rng: () => number = Math.random): CharacterSheet {
  return { ...createBlankCharacter(), credits: startingCreditsFor(Math.floor(rng() * 12) + 1) };
}
