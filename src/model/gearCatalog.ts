// Shapes of the rules API gear catalogs, skill tooltips and weapon keywords, plus gear-picker types.


export type GearType = "item" | "cyberware" | "narcotics" | "hacker_gear";

export type ItemsData = { items: Array<{ name: string; effect?: string; uses?: string; bulk?: number; cost?: number }> };

export type CyberwareData = {
  cyberware: Array<{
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
  narcotics: Array<{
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
  rigs: Array<{
    name: string;
    systemTierAccess?: number;
    maxSoftwareTier?: number;
    bulk?: number;
    cost?: number;
  }>;
  software: Array<{
    name: string;
    tier?: number;
    notes?: string;
    cost?: number;
  }>;
};

export type WeaponsData = {
  weapons: Array<{
    id?: string;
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
  armor: Array<{
    id?: string;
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

export type CatalogPreviewState = {
  title: string;
  rows: Array<{ label: string; value: string }>;
};

export type SelectedGearEntry = {
  kind: GearType | "hacker_rig" | "hacker_software";
  label: string;
  cost?: number;
  details: Record<string, unknown>;
};
