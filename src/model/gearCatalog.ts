// Shapes of the rules API gear catalogs, skill tooltips and weapon keywords, plus gear-picker types.
// Homebrew entries (model/homebrew.ts) are merged into the same lists with their own id, a
// `homebrew` mark and optional gameplay effects.

/** Who made a homebrew catalog entry (absent on official rules gear). */
export type HomebrewMark = {
  id: string;
  visibility: "private" | "module" | "public" | "official";
  author: string | null;
  owned: boolean;
  /** Hidden from the community by a moderator (only its owner sees it). */
  hidden?: boolean;
  /** Names of your own and followed lists that hold it. */
  lists?: string[];
  /** Your version of someone else's entry: "<name>" or "<name> by <author>". */
  versionOf?: string;
  /** The original changed after your version was made. */
  originalUpdated?: boolean;
  /** Its author says AI was used (sdk contentAi.ts), and what for. */
  aiUse?: "some";
  aiNote?: string;
};

type CatalogExtras = { id?: string; homebrew?: HomebrewMark; gameplayEffects?: string[] };


export type GearType = "item" | "cyberware" | "narcotics" | "hacker_gear";

export type ItemsData = { items: Array<CatalogExtras & {
    name: string; effect?: string; uses?: string; bulk?: number; cost?: number }> };

export type CyberwareData = {
  cyberware: Array<CatalogExtras & {
    name: string;
    tier?: number;
    effect?: string;
    installationDifficulty?: number;
    requirements?: string;
    physicalImpact?: string;
    bulk?: number;
    cost?: number;
  }>;
};

export type NarcoticsData = {
  narcotics: Array<CatalogExtras & {
    name: string;
    effect?: string;
    uses?: number;
    addictionScore?: number;
    legality?: string;
    bulk?: number;
    cost?: number;
  }>;
};

export type HackingGearData = {
  rigs: Array<CatalogExtras & {
    name: string;
    systemTierAccess?: number;
    maxSoftwareTier?: number;
    bulk?: number;
    cost?: number;
  }>;
  software: Array<CatalogExtras & {
    name: string;
    tier?: number;
    notes?: string;
    cost?: number;
  }>;
};

export type WeaponsData = {
  weapons: Array<CatalogExtras & {
    name: string;
    skillId?: string;
    useDC?: number;
    damage?: number;
    range?: string;
    ammo?: number;
    bulk?: number;
    cost?: number;
    req?: string;
    damageType?: string;
    keywords?: string[];
  }>;
};

export type ArmourData = {
  armor: Array<CatalogExtras & {
    name: string;
    protection?: number;
    durability?: number;
    bulk?: number;
    cost?: number;
    req?: string;
    special?: string;
    keywords?: string[];
  }>;
};

export type GearData = {
  items: ItemsData;
  cyberware: CyberwareData;
  narcotics: NarcoticsData;
  hacking: HackingGearData;
  weapons: WeaponsData;
  armour: ArmourData;
};

export type SkillTooltips = {
  attributes?: Record<string, string>;
  skills?: Record<string, string>;
  attributesById?: Record<string, string>;
  attributesByShort?: Record<string, string>;
  skillsById?: Record<string, string>;
  skillsByLabel?: Record<string, string>;
};

export type WeaponKeywordsData = {
  keywords: Array<{ name?: string; description?: string }>;
};

export type GearAcquisitionMode = "buy" | "acquire";
