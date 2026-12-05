import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BESTIARY_PATH, BestiaryPage } from "./bestiary/BestiaryPage";
import { createPlatformClient } from "@whisperspace/sdk/platform-client";
 
import type { AttributeKey, BuilderStep, CharacterSheet } from "./model/character";
import { createBlankCharacter, updateTimestamp } from "./model/character";
import type { LearningFocus, SkillEntry, SkillsData } from "./model/skills";
import { CHARACTER_API_BASE } from "./model/api";
import { validateCharacterRecordV1 } from "./model/validate";
import {
  clearDraft,
  loadDraft,
  loadLastSaved,
  loadLocalSaves,
  rememberCloudRevision,
  saveDraft,
  saveLastSaved,
  saveLocalSaves,
} from "./storage/local";
import { downloadCharacter, exportCharacterPdf, readCharacterFile } from "./storage/transfer";
import { deleteCharacter, fetchCharacter, listCharacters, saveCharacter } from "./storage/remote";
import {
  authActionViaPlatformClient,
  getAuthSessionViaPlatformClient,
  logoutViaPlatformClient,
  passwordRequestViaPlatformClient,
  passwordResetViaPlatformClient,
} from "./platform/client";
import { buildDerivedCalcPayloads, deriveCharacterStats } from "./platform/derive";
import { CharacterPrintPreview } from "./export/pdf/Preview";
import {
  createMathRollProvider,
  ModularDiceRoller,
  type DiceRollRequest,
  type DiceRollResult,
} from "./ui/dice";
 

const STEPS: { id: BuilderStep; label: string; hint: string }[] = [
  { id: "origin", label: "Origin", hint: "Concept and start" },
  { id: "archetype", label: "Archetype", hint: "Background and role" },
  { id: "feats", label: "Feats", hint: "Core advantages" },
  { id: "nanomancy", label: "Nanomancy", hint: "Field and effects" },
  { id: "skills", label: "Skills & Attributes", hint: "Ranks and derived profile" },
  { id: "equipment", label: "Equipment", hint: "Loadout and credits" },
  { id: "review", label: "Review", hint: "Summary" },
];

type NanomancyField = "burner" | "physic" | "kinetic";
type RangeBand = "Melee" | "Very Near" | "Near" | "Medium" | "Long" | "Very Long" | "Extreme";

type NanomancyEffect = {
  id: string;
  name: string;
  field: NanomancyField;
  dc: number | "9-nd" | "counter";
  range: RangeBand;
  stressBase: number;
  stressPerAction: number;
  actionMin: number;
  actionMax: number;
  actionLabel: string;
  summary: string;
};
type NanomancyEffectConfig = {
  rangeBand: RangeBand;
  actionsUsed: number;
  counterDc: number;
};

const RANGE_BANDS: RangeBand[] = ["Melee", "Very Near", "Near", "Medium", "Long", "Very Long", "Extreme"];
const NANOMANCY_FIELDS: NanomancyField[] = ["burner", "physic", "kinetic"];
const NANOMANCY_EFFECTS: NanomancyEffect[] = [
  {
    id: "thermal-bloom",
    name: "Thermal Bloom",
    field: "burner",
    dc: 8,
    range: "Near",
    stressBase: 1,
    stressPerAction: 0,
    actionMin: 2,
    actionMax: 2,
    actionLabel: "2",
    summary: "Burst of heat; half ND (rounded up) damage within Very Near of target location.",
  },
  {
    id: "absolute-zero",
    name: "Absolute Zero",
    field: "burner",
    dc: 9,
    range: "Very Near",
    stressBase: 2,
    stressPerAction: 0,
    actionMin: 2,
    actionMax: 2,
    actionLabel: "2",
    summary: "Remove heat; deal 2 * ND damage within melee range of target location.",
  },
  {
    id: "static-burst",
    name: "Static Burst",
    field: "burner",
    dc: 7,
    range: "Very Near",
    stressBase: 2,
    stressPerAction: 1,
    actionMin: 1,
    actionMax: 3,
    actionLabel: "1 to 3",
    summary: "Chain electricity between targets; ND to first, half ND to others; apply EMP (0 + ND).",
  },
  {
    id: "nullify",
    name: "Nullify",
    field: "burner",
    dc: "counter",
    range: "Very Near",
    stressBase: 1,
    stressPerAction: 0,
    actionMin: 1,
    actionMax: 1,
    actionLabel: "1 reaction",
    summary: "Counter another Nanomantic Effect. DC equals the incoming Nanomancy roll.",
  },
  {
    id: "regenerative-cloud",
    name: "Regenerative Cloud",
    field: "physic",
    dc: 11,
    range: "Melee",
    stressBase: 3,
    stressPerAction: 1,
    actionMin: 1,
    actionMax: 3,
    actionLabel: "1 to 3",
    summary: "Area healing over rounds; half ND (rounded up) light wounds each turn in area.",
  },
  {
    id: "knit-together",
    name: "Knit Together",
    field: "physic",
    dc: "9-nd",
    range: "Melee",
    stressBase: 2,
    stressPerAction: 0,
    actionMin: 2,
    actionMax: 2,
    actionLabel: "2",
    summary: "Heal 1 + half ND (rounded up) light/moderate wounds (heavy on extreme success).",
  },
  {
    id: "exsanguinate",
    name: "Exsanguinate",
    field: "physic",
    dc: 7,
    range: "Melee",
    stressBase: 1,
    stressPerAction: 0,
    actionMin: 1,
    actionMax: 1,
    actionLabel: "1",
    summary: "Give target Bleeding (0 + ND).",
  },
  {
    id: "horrifying-hallucinations",
    name: "Horrifying Hallucinations",
    field: "physic",
    dc: 9,
    range: "Melee",
    stressBase: 2,
    stressPerAction: 0,
    actionMin: 2,
    actionMax: 2,
    actionLabel: "2",
    summary: "Impose Blinded for ND rounds; target gains stress each turn while affected.",
  },
  {
    id: "push-pull",
    name: "Push/Pull",
    field: "kinetic",
    dc: 5,
    range: "Long",
    stressBase: 1,
    stressPerAction: 0,
    actionMin: 2,
    actionMax: 2,
    actionLabel: "2",
    summary: "Move object up to 10 * ND ft; collision deals ND damage.",
  },
  {
    id: "crush",
    name: "Crush",
    field: "kinetic",
    dc: 9,
    range: "Medium",
    stressBase: 2,
    stressPerAction: 0,
    actionMin: 1,
    actionMax: 1,
    actionLabel: "1",
    summary: "Deal 1 + ND damage (double if target is Immobile).",
  },
  {
    id: "hold",
    name: "Hold",
    field: "kinetic",
    dc: 7,
    range: "Medium",
    stressBase: 3,
    stressPerAction: 0,
    actionMin: 3,
    actionMax: 3,
    actionLabel: "3",
    summary: "Impose Immobile for ND rounds; target can check to break free.",
  },
  {
    id: "shrapnel",
    name: "Shrapnel",
    field: "kinetic",
    dc: 8,
    range: "Near",
    stressBase: 0,
    stressPerAction: 1,
    actionMin: 1,
    actionMax: 3,
    actionLabel: "1 to 3",
    summary: "Deal 1 + ND damage in area; extra actions increase the effect range by bands.",
  },
];

const ATTRIBUTE_LABELS: Record<AttributeKey, string> = {
  phys: "Phys",
  ref: "Ref",
  soc: "Soc",
  ment: "Ment",
};

const ATTRIBUTE_FULL_LABELS: Record<AttributeKey, string> = {
  phys: "Physique",
  ref: "Reflex",
  soc: "Social",
  ment: "Mental",
};

const ATTRIBUTE_GROUP_META: Record<AttributeKey, { title: string; short: string }> = {
  phys: { title: "Physique Skills", short: "Physique" },
  ref: { title: "Reflex Skills", short: "Reflex" },
  soc: { title: "Social Skills", short: "Social" },
  ment: { title: "Mental Skills", short: "Mental" },
};

const FOCUS_META: Record<LearningFocus, { title: string }> = {
  combat: { title: "Combat Focus Skills" },
  education: { title: "Education Focus Skills" },
  vehicles: { title: "Vehicle Focus Skills" },
};
type SkillTooltips = {
  attributes?: Record<string, string>;
  skills?: Record<string, string>;
  attributesById?: Record<string, string>;
  attributesByShort?: Record<string, string>;
  skillsById?: Record<string, string>;
  skillsByLabel?: Record<string, string>;
};

type WeaponKeywordsData = {
  keywords: Array<{ name?: string; description?: string }>;
};

type BackgroundOption = {
  name: string;
  description: string;
};

type MotivationOption = {
  name: string;
};

type AuthUser = { id: string; email: string; isAdmin?: boolean };
type SaveTarget = "cloud" | "local";
type AppPage = "builder" | "view" | "characters" | "settings" | "bestiary";
type SharedNavItem = {
  id: string;
  label: string;
  href: string;
  hosts?: string[];
  path?: string;
  hash?: string;
  cta?: boolean;
};
type SortDirection = "asc" | "desc";
type CharacterSortKey =
  | "name"
  | "updatedAt"
  | "skillPoints"
  | "phys"
  | "ref"
  | "soc"
  | "ment"
  | "weapon"
  | "armour";
type CharacterSummaryEntry = {
  id: string;
  name: string;
  updatedAt: string;
  visibility?: "private" | "public";
  tags?: string[];
};

type GearAcquisitionMode = "buy" | "acquire";

type CatalogPreviewState = {
  title: string;
  rows: Array<{ label: string; value: string }>;
};

type SelectedGearEntry = {
  kind: GearType | "hacker_rig" | "hacker_software";
  label: string;
  cost?: number;
  details: Record<string, unknown>;
};

const MAX_RANK_INHERENT = 5;
const MAX_RANK_ON_FOCUS = 5;
const MAX_RANK_OFF_FOCUS = 2;
const STEP_KEY = "ws_builder_step";
const CHARACTER_VISIBILITY_PREFS_KEY = "ws_character_visibility_preferences_v1";
const CHARACTER_GROUPS_KEY = "ws_character_groups_v1";
const SHARED_NAV_SRC = "https://whisperspace.com/nav/main-menu.v1.json";
const SHARED_NAV_FALLBACK: SharedNavItem[] = [
  { id: "home", label: "Home", href: "https://whisperspace.com/#home" },
  { id: "about", label: "About", href: "https://whisperspace.com/#about" },
  { id: "rules", label: "Rules", href: "https://whisperspace.com/#system" },
  { id: "archetypes", label: "Archetypes", href: "https://whisperspace.com/#archetypes" },
  { id: "faq", label: "FAQ", href: "https://whisperspace.com/#faq" },
  { id: "builder", label: "Builder", href: "https://builder.whisperspace.com/", hosts: ["builder.whisperspace.com"] },
  { id: "contact", label: "Get In Touch", href: "https://whisperspace.com/#contact", cta: true },
];

const SCI_FI_NAME_PARTS_A = [
  "al", "ar", "ax", "ca", "cor", "cy", "da", "el", "ex", "fi", "ka", "kel", "ly", "my", "ny",
  "or", "ra", "ry", "sa", "sy", "ta", "va", "xe", "za",
];
const SCI_FI_NAME_PARTS_B = [
  "dara", "en", "eris", "ion", "ira", "is", "ix", "oran", "or", "os", "ra", "rin", "rys", "tar",
  "ther", "thia", "tor", "vek", "vyn", "xis", "yon",
];
const SCI_FI_SURNAME_A = [
  "ash", "black", "chrome", "dusk", "ember", "frost", "grim", "halo", "iron", "nova", "onyx",
  "quill", "rime", "shadow", "silk", "star", "stone", "storm", "void", "wraith",
];
const SCI_FI_SURNAME_B = [
  "bane", "crest", "drift", "fall", "field", "flare", "forge", "line", "mark", "mesh", "node",
  "pulse", "ray", "reach", "runner", "shift", "spark", "stride", "veil", "ward",
];
const SCI_FI_CALLSIGNS = [
  "Ghost", "Vector", "Echo", "Patch", "Nova", "Flux", "Cipher", "Static", "Zero", "Shift",
];

const capitalize = (value: string) =>
  value ? `${value.charAt(0).toUpperCase()}${value.slice(1).toLowerCase()}` : "";
const pick = <T,>(items: T[]): T => items[Math.floor(Math.random() * items.length)];
const fieldLabel = (field: NanomancyField) => `${field.charAt(0).toUpperCase()}${field.slice(1)}`;
const NANOMANCY_FEAT_NAME = "Nanomancy";
const isNanomancyFeat = (name?: string) =>
  String(name ?? "").trim().toLowerCase() === NANOMANCY_FEAT_NAME.toLowerCase();
const hasNanomancyFeat = (sheet: CharacterSheet) =>
  (sheet.feats ?? []).some((feat) => isNanomancyFeat(feat.name));
const toBandIndex = (band: RangeBand) => RANGE_BANDS.indexOf(band);
const clampInt = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value)));
const resolveNanomancyDC = (dcRule: NanomancyEffect["dc"], nd: number, counterDc: number) => {
  if (dcRule === "9-nd") return Math.max(0, 9 - nd);
  if (dcRule === "counter") return Math.max(0, Math.round(counterDc));
  return dcRule;
};
const generateSciFiName = () => {
  const given = capitalize(`${pick(SCI_FI_NAME_PARTS_A)}${pick(SCI_FI_NAME_PARTS_B)}`);
  const surname = capitalize(`${pick(SCI_FI_SURNAME_A)}${pick(SCI_FI_SURNAME_B)}`);
  if (Math.random() < 0.25) {
    return `${given} ${surname} "${pick(SCI_FI_CALLSIGNS)}"`;
  }
  return `${given} ${surname}`;
};

type GearType = "item" | "cyberware" | "narcotics" | "hacker_gear";
type GameplayCategory = "attribute" | "inherent_skill" | "learning_focus_skill" | "other";

type ItemsData = { items: Array<{ name: string; effect?: string; uses?: string; bulk?: number; cost?: number }> };
type CyberwareData = {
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
type NarcoticsData = {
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
type HackingGearData = {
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

type WeaponsData = {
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

type ArmourData = {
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

type GearData = {
  items: ItemsData;
  cyberware: CyberwareData;
  narcotics: NarcoticsData;
  hacking: HackingGearData;
  weapons: WeaponsData;
  armour: ArmourData;
};


/**
 * What counts as an unsaved change: everything except the edit timestamp and the values the
 * rules API calculates from the rest (attributes, Cool Under Fire), which can update on their own.
 */
function editableSheetKey(sheet: CharacterSheet): string {
  return JSON.stringify({ ...sheet, updatedAt: undefined, attributes: undefined, stress: { ...sheet.stress, cuf: undefined } });
}

type EditorAction = { type: "add" } | { type: "edit"; id: string; name: string } | { type: "local"; id: string; name: string };
/** A readable message for a failed cloud save (the API's error code is in `error`). */
function describeCharacterSaveError(result: { error: string; status?: number; details?: unknown }): string {
  switch (result.error) {
    case "unauthenticated":
    case "unauthorized":
      return "You're logged out. Log in again, then save.";
    case "csrf_mismatch":
      return "Your session expired. Reload the page, log in if asked, then save again.";
    case "forbidden":
      return "You can only save characters you own. Use \"Save as new character\" to keep a copy.";
    case "validation_failed": {
      const first = Array.isArray(result.details) ? result.details[0] : undefined;
      return `The server rejected this character${typeof first === "string" ? `: ${first}` : "."}`;
    }
    default:
      return result.status ? `Save failed (${result.error}, HTTP ${result.status}).` : `Save failed (${result.error}).`;
  }
}

export default function App() {
  const detectPage = (): AppPage => {
    const path = window.location.pathname;
    if (path.startsWith("/character/")) return "view";
    if (path.startsWith("/characters")) return "characters";
    if (path.startsWith("/settings")) return "settings";
    if (path === "/bestiary" || path.startsWith("/bestiary/")) return "bestiary";
    return "builder";
  };
  const [page, setPage] = useState<AppPage>(() => detectPage());
  const [apiStatus, setApiStatus] = useState<string>("checking...");
  const [rulesVersion, setRulesVersion] = useState<string>("");
  const [rulesFetchedAt, setRulesFetchedAt] = useState<string>("");
  const rulesBase = useMemo(
    () =>
      (import.meta as any).env?.VITE_RULES_API_BASE ||
      "https://rules-api.whisperspace.com/rules-api/latest",
    []
  );
  const calcBase = useMemo(
    () =>
      (import.meta as any).env?.VITE_CALC_API_BASE ||
      "https://rules-api.whisperspace.com/rules-api/calc",
    []
  );
  const apiBase = useMemo(
    () => (import.meta as any).env?.VITE_CHARACTER_API_BASE || CHARACTER_API_BASE,
    []
  );
  const platformClient = useMemo(
    () =>
      createPlatformClient({
        rulesApiBase: rulesBase,
        calcApiBase: calcBase,
        characterApiBase: apiBase,
        credentials: "include",
      }),
    [apiBase, calcBase, rulesBase]
  );
  const [sheet, setSheet] = useState<CharacterSheet>(() => loadDraft() ?? createBlankCharacter());
  const [step, setStep] = useState<BuilderStep>("origin");
  const nanomancyUnlocked = useMemo(() => hasNanomancyFeat(sheet), [sheet]);
  const [nanomancyNetDice, setNanomancyNetDice] = useState<-2 | -1 | 0 | 1 | 2>(0);
  const [nanomancyEffectsKnown, setNanomancyEffectsKnown] = useState<number>(2);
  const [nanomancyConfigs, setNanomancyConfigs] = useState<Record<string, NanomancyEffectConfig>>({});
  const [nanomancyExpanded, setNanomancyExpanded] = useState<Record<string, boolean>>({});
  const [nanomancyTargets, setNanomancyTargets] = useState<Record<string, string>>({});
  const [nanomancyAddOpen, setNanomancyAddOpen] = useState<boolean>(false);
  const [nanomancyAddEffectId, setNanomancyAddEffectId] = useState<string>("");
  const [nanomancyUseEffectId, setNanomancyUseEffectId] = useState<string>("");
  const [nanomancyRollResult, setNanomancyRollResult] = useState<string>("");
  const [importError, setImportError] = useState<string>("");
  const [saveStatus, setSaveStatus] = useState<string>("");
  const [conflictSheet, setConflictSheet] = useState<CharacterSheet | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [skillsData, setSkillsData] = useState<SkillsData | null>(null);
  const [skillsStatus, setSkillsStatus] = useState<string>("idle");
  const [skillsError, setSkillsError] = useState<string>("");
  const [skillTooltips, setSkillTooltips] = useState<SkillTooltips | null>(null);
  const [weaponKeywordTooltips, setWeaponKeywordTooltips] = useState<Record<string, string>>({});
  const [skillSearch, setSkillSearch] = useState<string>("");
  const [derivedStats, setDerivedStats] = useState<{ speed: number; capacity: number }>({
    speed: 0,
    capacity: 0,
  });
  const [backgroundOptions, setBackgroundOptions] = useState<BackgroundOption[]>([]);
  const [motivationOptions, setMotivationOptions] = useState<MotivationOption[]>([]);
  const [conceptIntro, setConceptIntro] = useState<string>("");
  const [creditsIntro, setCreditsIntro] = useState<string>("");
  const [archetypeIntro, setArchetypeIntro] = useState<string>("");
  const [rulesStatus, setRulesStatus] = useState<string>("idle");
  const [rulesError, setRulesError] = useState<string>("");
  const [rulesCacheNote, setRulesCacheNote] = useState<string>("");
  const [backgroundPick, setBackgroundPick] = useState<string>("");
  const [motivationPick, setMotivationPick] = useState<string>("");
  const [skillPointsAdjustAmount, setSkillPointsAdjustAmount] = useState<number>(0);
  const [skillPointsModalOpen, setSkillPointsModalOpen] = useState<boolean>(false);
  const [skillPointsAdjustError, setSkillPointsAdjustError] = useState<string>("");
  const [creditsAdjustAmount, setCreditsAdjustAmount] = useState<number>(0);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessionChecked, setSessionChecked] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>("");
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [authEmail, setAuthEmail] = useState<string>("");
  const [authPassword, setAuthPassword] = useState<string>("");
  const [showResetRequest, setShowResetRequest] = useState<boolean>(false);
  const [resetEmail, setResetEmail] = useState<string>("");
  const [resetPassword, setResetPassword] = useState<string>("");
  const [resetToken, setResetToken] = useState<string>("");
  const [saveMenuOpen, setSaveMenuOpen] = useState<boolean>(false);
  const [randomWizardOpen, setRandomWizardOpen] = useState<boolean>(false);
  const [randomWizardSkillPoints, setRandomWizardSkillPoints] = useState<number>(20);
  const [randomWizardFocus, setRandomWizardFocus] = useState<LearningFocus>("combat");
  const [randomWizardError, setRandomWizardError] = useState<string>("");
  const [authDialogOpen, setAuthDialogOpen] = useState<boolean>(false);
  const [authPostLoginAction, setAuthPostLoginAction] = useState<"none" | "save">("none");
  const [saveOptionsOpen, setSaveOptionsOpen] = useState<boolean>(false);
  const [saveTarget, setSaveTarget] = useState<SaveTarget>("cloud");
  const [creditsModalOpen, setCreditsModalOpen] = useState<boolean>(false);
  const [catalogPreview, setCatalogPreview] = useState<CatalogPreviewState | null>(null);
  const [saveVisibility, setSaveVisibility] = useState<"private" | "public">(
    () => ((localStorage.getItem("ws_pref_visibility") as "private" | "public") || "private")
  );
  const [saveNew, setSaveNew] = useState<boolean>(false);
  const [saveNewAvailable, setSaveNewAvailable] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string>("");
  const [saveExistingRecord, setSaveExistingRecord] = useState<boolean>(false);
  const [skillGroupsCollapsed, setSkillGroupsCollapsed] = useState<Record<string, boolean>>({
    "inherent-phys": false,
    "inherent-ref": false,
    "inherent-soc": false,
    "inherent-ment": false,
    "focus-combat": false,
    "focus-education": false,
    "focus-vehicles": false,
  });
  const [importDialogOpen, setImportDialogOpen] = useState<boolean>(false);
  const [importDragActive, setImportDragActive] = useState<boolean>(false);
  const [characterLimit, setCharacterLimit] = useState<number>(20);
  const [characterSummaries, setCharacterSummaries] = useState<
    CharacterSummaryEntry[]
  >([]);
  const [characterSheetsById, setCharacterSheetsById] = useState<Record<string, CharacterSheet>>({});
  const [characterListLoading, setCharacterListLoading] = useState<boolean>(false);
  const [characterListError, setCharacterListError] = useState<string>("");
  const [characterVisibilitySavingId, setCharacterVisibilitySavingId] = useState<string | null>(null);
  const [characterSearch, setCharacterSearch] = useState<string>("");
  const [characterGroupFilter, setCharacterGroupFilter] = useState<string>("all");
  const [characterTagsById, setCharacterTagsById] = useState<Record<string, string[]>>({});
  const [customCharacterGroups, setCustomCharacterGroups] = useState<string[]>([]);
  const [characterGroupDraft, setCharacterGroupDraft] = useState<string>("");
  const [groupsManagerOpen, setGroupsManagerOpen] = useState<boolean>(false);
  const [draggingGroupName, setDraggingGroupName] = useState<string | null>(null);
  const [groupDragOverName, setGroupDragOverName] = useState<string | null>(null);
  const [draggedCharacterId, setDraggedCharacterId] = useState<string | null>(null);
  const [characterSortKey, setCharacterSortKey] = useState<CharacterSortKey>("name");
  const [characterSortDirection, setCharacterSortDirection] = useState<SortDirection>("asc");
  const [characterListViewMode, setCharacterListViewMode] = useState<"grouped" | "all">(() => {
    if (!window.location.pathname.startsWith("/characters")) return "grouped";
    const groupedParam = new URLSearchParams(window.location.search).get("grouped");
    return groupedParam === "false" ? "all" : "grouped";
  });
  const [copiedCharacterId, setCopiedCharacterId] = useState<string | null>(null);
  const [groupRemovalTarget, setGroupRemovalTarget] = useState<string | null>(null);
  const [groupRemovalBusy, setGroupRemovalBusy] = useState<boolean>(false);
  const [unsavedPromptOpen, setUnsavedPromptOpen] = useState<boolean>(false);
  const [pendingEditorAction, setPendingEditorAction] = useState<
    null | EditorAction
  >(null);
  const [baselineSheetJson, setBaselineSheetJson] = useState<string>("");
  const [settingsVisibilityDefault, setSettingsVisibilityDefault] = useState<"private" | "public">(
    () => ((localStorage.getItem("ws_pref_visibility") as "private" | "public") || "private")
  );
  const [settingsLandingPage, setSettingsLandingPage] = useState<"builder" | "characters">(
    () => ((localStorage.getItem("ws_pref_landing") as "builder" | "characters") || "characters")
  );
  const [settingsStatus, setSettingsStatus] = useState<string>("");
  const [viewId, setViewId] = useState<string>("");
  const [viewSheet, setViewSheet] = useState<CharacterSheet | null>(null);
  const [viewError, setViewError] = useState<string>("");
  const [viewOwnedByUser, setViewOwnedByUser] = useState<boolean>(false);
  const [viewExportOpen, setViewExportOpen] = useState<boolean>(false);
  const [printPreview, setPrintPreview] = useState<null | { sheet: CharacterSheet; speed: number; title: string }>(null);
  const [sharedNavItems, setSharedNavItems] = useState<SharedNavItem[]>(SHARED_NAV_FALLBACK);
  const [gearData, setGearData] = useState<GearData | null>(null);
  const [gearStatus, setGearStatus] = useState<string>("idle");
  const [gearError, setGearError] = useState<string>("");
  const [gearPickType, setGearPickType] = useState<GearType>("item");
  const [gearAcquisitionMode, setGearAcquisitionMode] = useState<GearAcquisitionMode>("acquire");
  const [gearActionError, setGearActionError] = useState<string>("");
  const [gearPickName, setGearPickName] = useState<string>("");
  const [gearSearch, setGearSearch] = useState<string>("");
  const [customGearType, setCustomGearType] = useState<GearType>("item");
  const [weaponPickId, setWeaponPickId] = useState<string>("");
  const [weaponSearch, setWeaponSearch] = useState<string>("");
  const [armourPickId, setArmourPickId] = useState<string>("");
  const [armourSearch, setArmourSearch] = useState<string>("");
  const [draggingInventoryIndex, setDraggingInventoryIndex] = useState<number | null>(null);
  const [draggingWeaponIndex, setDraggingWeaponIndex] = useState<number | null>(null);
  const [inventoryDragOverIndex, setInventoryDragOverIndex] = useState<number | null>(null);
  const [weaponDragOverIndex, setWeaponDragOverIndex] = useState<number | null>(null);
  const [inventoryExpanded, setInventoryExpanded] = useState<Record<string, boolean>>({});
  const [weaponExpanded, setWeaponExpanded] = useState<Record<string, boolean>>({});
  const [armourExpanded, setArmourExpanded] = useState<Record<string, boolean>>({});
  const [inventoryGameplayDrafts, setInventoryGameplayDrafts] = useState<
    Record<string, { open: boolean; category: GameplayCategory; target: string; amount: number }>
  >({});
  const [weaponGameplayDrafts, setWeaponGameplayDrafts] = useState<
    Record<string, { open: boolean; category: GameplayCategory; target: string; amount: number }>
  >({});
  const [armourGameplayDrafts, setArmourGameplayDrafts] = useState<
    Record<string, { open: boolean; category: GameplayCategory; target: string; amount: number }>
  >({});
  const [skillValidation, setSkillValidation] = useState<{
    valid: boolean;
    errors: string[];
    warnings: string[];
    spent: number;
    remaining: number;
  } | null>(null);
  const [deriveDebug, setDeriveDebug] = useState<{
    lastRunAt: string;
    request: {
      attributes: unknown;
      cuf: unknown;
      speed: unknown;
      capacity: unknown;
    };
    response: {
      attributes?: unknown;
      cuf?: unknown;
      speed?: unknown;
      capacity?: unknown;
    };
    applied: {
      attributes: CharacterSheet["attributes"];
      cuf: number;
      speed: number;
      capacity: number;
    };
    error?: string;
  } | null>(null);
  const [deriveManualTick, setDeriveManualTick] = useState<number>(0);
  const [diceBusy, setDiceBusy] = useState<boolean>(false);
  const skillCalcTimer = useRef<number | null>(null);
  const deriveTimer = useRef<number | null>(null);
  const deriveInFlight = useRef<boolean>(false);
  const deriveQueued = useRef(false);
  const [deriveRetryTick, setDeriveRetryTick] = useState(0);
  const deriveLastKey = useRef<string>("");
  const deriveCooldownUntil = useRef<number>(0);
  const deriveHandledManualTick = useRef<number>(0);
  const weaponDragReorderAt = useRef<number>(0);
  const inventoryDragReorderAt = useRef<number>(0);
  const previousUserRef = useRef<AuthUser | null>(null);
  const activeSessionUserIdRef = useRef<string | null>(null);
  const previousCharacterListUserIdRef = useRef<string | null>(null);
  const modalBackdropPressStartedOutside = useRef<boolean>(false);

  const handleModalBackdropPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    modalBackdropPressStartedOutside.current = event.target === event.currentTarget;
  }, []);

  const handleModalBackdropPointerCancel = useCallback(() => {
    modalBackdropPressStartedOutside.current = false;
  }, []);

  const handleModalBackdropPointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>, onClose: () => void) => {
      const endedOutside = event.target === event.currentTarget;
      if (modalBackdropPressStartedOutside.current && endedOutside) onClose();
      modalBackdropPressStartedOutside.current = false;
    },
    []
  );

  const syncCharacterViewModeQuery = useCallback((mode: "grouped" | "all") => {
    if (!window.location.pathname.startsWith("/characters")) return;
    const url = new URL(window.location.href);
    if (mode === "all") {
      url.searchParams.set("grouped", "false");
    } else {
      url.searchParams.delete("grouped");
    }
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, "", next);
  }, []);

  const diceRoller = useMemo(() => {
    const roller = new ModularDiceRoller();
    roller.register(createMathRollProvider());
    return roller;
  }, []);

  const runDiceRoll = useCallback(
    async (request: DiceRollRequest): Promise<DiceRollResult | null> => {
      if (diceBusy) return null;
      try {
        setDiceBusy(true);
        return await diceRoller.roll(request);
      } finally {
        setDiceBusy(false);
      }
    },
    [diceBusy, diceRoller]
  );

  const openPrintPreview = useCallback(
    (targetSheet: CharacterSheet, fallbackSpeed: number) => {
      if (!skillsData) return;
      setPrintPreview({
        sheet: targetSheet,
        speed: fallbackSpeed,
        title: targetSheet.name?.trim() || "Unnamed Character",
      });
      void deriveCharacterStats(platformClient, targetSheet, skillsData, derivedStats)
        .then((derived) => {
          setPrintPreview((current) => {
            if (!current || current.sheet.id !== targetSheet.id) return current;
            return {
              ...current,
              speed: derived.speed,
            };
          });
        })
        .catch(() => {
          // Keep the fallback speed already shown in the preview.
        });
    },
    [derivedStats, platformClient, skillsData]
  );

  const renderPrintPreviewModal = () =>
    printPreview && skillsData ? (
      <div
        className="modal"
        onPointerDown={handleModalBackdropPointerDown}
        onPointerUp={(event) => handleModalBackdropPointerUp(event, () => setPrintPreview(null))}
        onPointerCancel={handleModalBackdropPointerCancel}
      >
        <div className="modal-card preview-modal-card cut-corner-padded" onClick={(event) => event.stopPropagation()}>
          <div className="modal-header">
            <h2>Print PDF Preview</h2>
            <button className="ghost" onClick={() => setPrintPreview(null)}>
              Close
            </button>
          </div>
          <p className="muted">
            Previewing the one-page print layout for {printPreview.title}. Use this to check placement before exporting the PDF.
          </p>
          <div className="print-preview-shell">
            <CharacterPrintPreview
              sheet={printPreview.sheet}
              skillsData={skillsData}
              derivedStats={{ speed: printPreview.speed }}
            />
          </div>
          <div className="catalog-actions">
            <button className="ghost" onClick={() => downloadCharacter(printPreview.sheet)}>
              Export Whisperspace Character JSON
            </button>
            <button
              className="primary"
              onClick={() => void exportCharacterPdf(printPreview.sheet, skillsData, { speed: printPreview.speed })}
            >
              Export Print PDF
            </button>
          </div>
        </div>
      </div>
    ) : null;

  useEffect(() => {
    let active = true;
    const cachedMeta = localStorage.getItem("ws_rules_meta_json");
    if (cachedMeta) {
      try {
        const meta = JSON.parse(cachedMeta) as { version?: string };
        if (meta?.version) setRulesVersion(meta.version);
      } catch {
        // ignore cache errors
      }
    }

    platformClient
      .getRulesMeta()
      .then((meta) => {
        if (!active) return;
        setApiStatus(`rules v${meta.version}`);
        setRulesVersion(meta.version ?? "");
        setRulesFetchedAt(new Date().toISOString());
        localStorage.setItem("ws_rules_meta_json", JSON.stringify(meta));
        localStorage.setItem("ws_rules_meta_fetched_at", new Date().toISOString());
      })
      .catch(() => {
        if (!active) return;
        setApiStatus("offline");
      });
    return () => {
      active = false;
    };
  }, [platformClient]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const token = url.searchParams.get("token") || "";
    if (token) {
      setResetToken(token);
      setAuthDialogOpen(true);
    }
    if (url.pathname.startsWith("/character/")) {
      setViewId(url.pathname.replace("/character/", ""));
    }
  }, []);

  useEffect(() => {
    const savedStep = localStorage.getItem(STEP_KEY) as BuilderStep | null;
    if (
      savedStep &&
      (savedStep === "origin" ||
        savedStep === "archetype" ||
        savedStep === "feats" ||
        savedStep === "nanomancy" ||
        savedStep === "skills" ||
        savedStep === "equipment" ||
        savedStep === "review")
    ) {
      setStep(savedStep);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(STEP_KEY, step);
  }, [step]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CHARACTER_GROUPS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;
      setCustomCharacterGroups(
        normalizeCharacterTags(parsed.map((value) => String(value)))
      );
    } catch {
      setCustomCharacterGroups([]);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(CHARACTER_GROUPS_KEY, JSON.stringify(customCharacterGroups));
  }, [customCharacterGroups]);

  useEffect(() => {
    if (step !== "nanomancy") return;
    if (nanomancyUnlocked) return;
    setStep("feats");
  }, [step, nanomancyUnlocked]);

  useEffect(() => {
    const onPop = () => {
      setPage(detectPage());
      if (window.location.pathname.startsWith("/character/")) {
        setViewId(window.location.pathname.replace("/character/", ""));
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!baselineSheetJson) {
      setBaselineSheetJson(JSON.stringify(sheet));
    }
  }, [baselineSheetJson, sheet]);

  useEffect(() => {
    if (!motivationOptions.length) return;
    const current = (sheet.motivation ?? "").trim();
    if (!current) return;
    const exact = motivationOptions.find((opt) => opt.name === current)?.name;
    const firstPart = current.split(" + ")[0]?.trim();
    const partial = motivationOptions.find((opt) => opt.name === firstPart)?.name;
    const matched = exact ?? partial;
    if (matched && matched !== motivationPick) setMotivationPick(matched);
  }, [motivationOptions, motivationPick, sheet.motivation]);

  useEffect(() => {
    if (!backgroundOptions.length) return;
    const current = (sheet.background ?? "").trim();
    if (!current) return;
    const normalized = current.split(" — ")[0]?.trim();
    const matched = backgroundOptions.find((opt) => opt.name === normalized)?.name;
    if (matched && matched !== backgroundPick) setBackgroundPick(matched);
  }, [backgroundOptions, backgroundPick, sheet.background]);

  useEffect(() => {
    let active = true;
    fetch(SHARED_NAV_SRC)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("bad response"))))
      .then((payload) => {
        if (!active) return;
        const items = Array.isArray(payload?.items) ? (payload.items as SharedNavItem[]) : null;
        if (items?.length) setSharedNavItems(items);
      })
      .catch(() => {
        if (!active) return;
        setSharedNavItems(SHARED_NAV_FALLBACK);
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchSession = async (force = false) => {
    const cached = localStorage.getItem("ws_auth_session");
    const cachedAt = localStorage.getItem("ws_auth_session_at");
    if (!force && cached && cachedAt) {
      const ageMs = Date.now() - Number(cachedAt);
      if (ageMs >= 0 && ageMs < 5 * 60 * 1000) {
        try {
          const payload = JSON.parse(cached) as {
            user: AuthUser | null;
            characterLimit?: number;
            limits?: { characterLimit?: number; maxCharacters?: number; characters?: number };
          };
          const limit =
            payload.characterLimit ??
            payload.limits?.characterLimit ??
            payload.limits?.maxCharacters ??
            payload.limits?.characters;
          if (typeof limit === "number" && limit > 0) setCharacterLimit(limit);
        } catch {
          // ignore cache errors
        }
      }
    }
    try {
      const payload = (await getAuthSessionViaPlatformClient(apiBase)) as {
        user: AuthUser | null;
        characterLimit?: number;
        limits?: { characterLimit?: number; maxCharacters?: number; characters?: number };
      };
      setUser(payload.user ?? null);
      const limit =
        payload.characterLimit ??
        payload.limits?.characterLimit ??
        payload.limits?.maxCharacters ??
        payload.limits?.characters;
      if (typeof limit === "number" && limit > 0) setCharacterLimit(limit);
      localStorage.setItem("ws_auth_session", JSON.stringify(payload));
      localStorage.setItem("ws_auth_session_at", String(Date.now()));
    } catch {
      setUser(null);
      localStorage.removeItem("ws_auth_session");
      localStorage.removeItem("ws_auth_session_at");
    }
  };

  useEffect(() => {
    let active = true;
    setSessionChecked(false);
    const run = async () => {
      await fetchSession();
      if (active) setSessionChecked(true);
    };
    void run();
    return () => {
      active = false;
    };
  }, [apiBase]);

  const extractRulesNarrative = (data: any) => {
    const paragraphs: string[] = [];
    const walk = (node: any) => {
      if (!node) return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (typeof node === "object") {
        if (typeof node.text === "string" && node.text.trim()) {
          paragraphs.push(node.text.trim());
        }
        if (node.type === "paragraph") {
          const text = Array.isArray(node.children)
            ? node.children
                .map((child: any) => (typeof child?.text === "string" ? child.text : ""))
                .join("")
                .trim()
            : "";
          if (text) paragraphs.push(text);
        }
        Object.values(node).forEach(walk);
      }
    };
    walk(data);
    const concept =
      paragraphs.find((p) => /modeling your character around a concept/i.test(p)) ??
      paragraphs.find((p) => /character concept/i.test(p)) ??
      "";
    const credits =
      paragraphs.find((p) => /1d12/i.test(p) && /50/.test(p) && /800/.test(p) && /credits/i.test(p)) ??
      "";
    const archetype =
      paragraphs.find((p) => /ripley from alien/i.test(p) && /archetype/i.test(p)) ??
      paragraphs.find((p) => /in whisperspace, an archetype is defined/i.test(p)) ??
      "";
    return { concept, credits, archetype };
  };

  useEffect(() => {
    let active = true;
    setRulesStatus("loading");
    setRulesError("");
    const cachedRules = localStorage.getItem("ws_rules_rules_json");
    const cachedMetaAt = localStorage.getItem("ws_rules_meta_fetched_at");
    if (cachedMetaAt) setRulesFetchedAt(cachedMetaAt);
    if (cachedRules) {
      try {
        const data = JSON.parse(cachedRules);
        const backgroundRows: BackgroundOption[] = [];
        const motivationRows: MotivationOption[] = [];
        const walk = (node: any) => {
          if (!node) return;
          if (Array.isArray(node)) {
            node.forEach(walk);
            return;
          }
          if (typeof node === "object") {
            if (node.type === "table" && Array.isArray(node.rows)) {
              const rows = node.rows as Array<Array<{ text?: string }>>;
              const header = rows[0]?.map((cell) => (cell?.text ?? "").toLowerCase()).join("|");
              if (header?.includes("backgrounds")) {
                for (const row of rows.slice(2)) {
                  const name = row?.[1]?.text?.trim() ?? "";
                  const description = row?.[2]?.text?.trim() ?? "";
                  if (name) backgroundRows.push({ name, description });
                }
              }
              if (header?.includes("motivations")) {
                for (const row of rows.slice(2)) {
                  const name = row?.[1]?.text?.trim() ?? "";
                  if (name && !name.toLowerCase().startsWith("roll twice")) {
                    motivationRows.push({ name });
                  }
                }
              }
            }
            Object.values(node).forEach(walk);
          }
        };
        walk(data);
        const narrative = extractRulesNarrative(data);
        if (narrative.concept) setConceptIntro(narrative.concept);
        if (narrative.credits) setCreditsIntro(narrative.credits);
        if (narrative.archetype) setArchetypeIntro(narrative.archetype);
        if (backgroundRows.length) setBackgroundOptions(backgroundRows);
        if (motivationRows.length) setMotivationOptions(motivationRows);
        setRulesCacheNote("Using cached rules data.");
      } catch {
        // ignore cache errors
      }
    }

    platformClient
      .getRulesJson()
      .then((data) => {
        if (!active) return;
        localStorage.setItem("ws_rules_rules_json", JSON.stringify(data));
        const backgroundRows: BackgroundOption[] = [];
        const motivationRows: MotivationOption[] = [];

        const walk = (node: any) => {
          if (!node) return;
          if (Array.isArray(node)) {
            node.forEach(walk);
            return;
          }
          if (typeof node === "object") {
            if (node.type === "table" && Array.isArray(node.rows)) {
              const rows = node.rows as Array<Array<{ text?: string }>>;
              const header = rows[0]?.map((cell) => (cell?.text ?? "").toLowerCase()).join("|");
              if (header?.includes("backgrounds")) {
                for (const row of rows.slice(2)) {
                  const name = row?.[1]?.text?.trim() ?? "";
                  const description = row?.[2]?.text?.trim() ?? "";
                  if (name) backgroundRows.push({ name, description });
                }
              }
              if (header?.includes("motivations")) {
                for (const row of rows.slice(2)) {
                  const name = row?.[1]?.text?.trim() ?? "";
                  if (name && !name.toLowerCase().startsWith("roll twice")) {
                    motivationRows.push({ name });
                  }
                }
              }
            }
            Object.values(node).forEach(walk);
          }
        };

        walk(data);
        const narrative = extractRulesNarrative(data);
        setConceptIntro(narrative.concept);
        setCreditsIntro(narrative.credits);
        setArchetypeIntro(narrative.archetype);
        setBackgroundOptions(backgroundRows);
        setMotivationOptions(motivationRows);
        if (!backgroundPick && backgroundRows.length) {
          setBackgroundPick(backgroundRows[0].name);
        }
        if (!motivationPick && motivationRows.length) {
          setMotivationPick(motivationRows[0].name);
        }
        setRulesStatus("ready");
        setRulesCacheNote("");
      })
      .catch(() => {
        if (!active) return;
        setRulesError("Unable to load background/motivation tables from Rules API.");
        setRulesStatus(backgroundOptions.length || motivationOptions.length ? "cached" : "error");
        if (backgroundOptions.length || motivationOptions.length) {
          setRulesCacheNote("Can't connect to Rules API; using cached data.");
        }
      });
    return () => {
      active = false;
    };
  }, [platformClient]);

  useEffect(() => {
    let active = true;
    setSkillsStatus("loading");
    setSkillsError("");
    const cachedSkills = localStorage.getItem("ws_rules_skills_json");
    const cachedTooltips = localStorage.getItem("ws_rules_skill_tooltips_json");
    let hasCachedSkills = false;
    if (cachedSkills) {
      try {
        const data = JSON.parse(cachedSkills) as SkillsData;
        setSkillsData(data);
        setSkillsStatus("cached");
        setRulesCacheNote("Using cached rules data.");
        hasCachedSkills = true;
      } catch {
        // ignore cache errors
      }
    }
    if (cachedTooltips) {
      try {
        setSkillTooltips(JSON.parse(cachedTooltips) as SkillTooltips);
      } catch {
        // ignore cache errors
      }
    }

    const cachedWeaponKeywords = localStorage.getItem("ws_rules_weapon_keywords_json");
    if (cachedWeaponKeywords) {
      try {
        const parsed = JSON.parse(cachedWeaponKeywords) as WeaponKeywordsData;
        const map = (parsed.keywords ?? []).reduce<Record<string, string>>((acc: Record<string, string>, entry: { name?: string; description?: string }) => {
          const key = String(entry?.name ?? "").trim();
          if (key) acc[key] = String(entry?.description ?? "").trim();
          return acc;
        }, {});
        setWeaponKeywordTooltips(map);
      } catch {
        // ignore cache errors
      }
    }

    const run = async () => {
      try {
        const data = (await platformClient.getRulesAsset("skills.json")) as SkillsData;
        if (!active) return;
        localStorage.setItem("ws_rules_skills_json", JSON.stringify(data));
        setSkillsData(data);
        setSkillsStatus("ready");
        setRulesCacheNote("");
      } catch {
        if (!active) return;
        setSkillsError("Unable to load skills from the Rules API.");
        setSkillsStatus(hasCachedSkills ? "cached" : "error");
        if (hasCachedSkills) setRulesCacheNote("Can't connect to Rules API; using cached data.");
      }

      try {
        const tooltips = (await platformClient.getRulesAsset("skill_tooltips.json")) as SkillTooltips;
        if (!active) return;
        localStorage.setItem("ws_rules_skill_tooltips_json", JSON.stringify(tooltips));
        setSkillTooltips(tooltips);
      } catch {
        // keep skills usable even if tooltip file is unavailable
      }

      try {
        const payload = (await platformClient.getRulesAsset("weapon_keywords.json")) as WeaponKeywordsData;
        if (!active) return;
        localStorage.setItem("ws_rules_weapon_keywords_json", JSON.stringify(payload));
        const map = (payload.keywords ?? []).reduce<Record<string, string>>((acc: Record<string, string>, entry: { name?: string; description?: string }) => {
          const key = String(entry?.name ?? "").trim();
          if (key) acc[key] = String(entry?.description ?? "").trim();
          return acc;
        }, {});
        setWeaponKeywordTooltips(map);
      } catch {
        // keep weapons usable even if keyword tooltip file is unavailable
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [platformClient]);

  useEffect(() => {
    let active = true;
    setGearStatus("loading");
    setGearError("");
    const cachedGear = localStorage.getItem("ws_rules_gear_json");
    let hasCachedGear = false;
    if (cachedGear) {
      try {
        const data = JSON.parse(cachedGear) as GearData;
        setGearData(data);
        setGearStatus("cached");
        setRulesCacheNote("Using cached rules data.");
        hasCachedGear = true;
      } catch {
        // ignore cache errors
      }
    }

    const run = async () => {
      try {
        const items = (await platformClient.getRulesAsset("items.json")) as ItemsData;
        const cyberware = (await platformClient.getRulesAsset("cyberware.json")) as CyberwareData;
        const narcotics = (await platformClient.getRulesAsset("narcotics.json")) as NarcoticsData;
        const hacking = (await platformClient.getRulesAsset("hacking_gear.json")) as HackingGearData;
        const weapons = (await platformClient.getRulesAsset("weapons.json")) as WeaponsData;
        const armour = (await platformClient.getRulesAsset("armour.json")) as ArmourData;
        if (!active) return;
        const payload = { items, cyberware, narcotics, hacking, weapons, armour };
        localStorage.setItem("ws_rules_gear_json", JSON.stringify(payload));
        setGearData(payload);
        setGearStatus("ready");
        if (!gearPickName) {
          const firstItem = items.items?.[0]?.name ?? "";
          setGearPickName(firstItem);
        }
        if (!weaponPickId) {
          const firstWeapon = weapons.weapons?.[0]?.id ?? "";
          setWeaponPickId(firstWeapon);
        }
        if (!armourPickId) {
          const firstArmour = armour.armor?.[0]?.id ?? "";
          setArmourPickId(firstArmour);
        }
        setRulesCacheNote("");
      } catch {
        if (!active) return;
        setGearError("Unable to load gear catalogs from the Rules API.");
        setGearStatus(hasCachedGear ? "cached" : "error");
        if (hasCachedGear) setRulesCacheNote("Can't connect to Rules API; using cached data.");
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [platformClient]);

  useEffect(() => {
    saveDraft(sheet);
  }, [sheet]);

  // Cloud sync is now handled through the Save dialog and authenticated sessions.

  const gameplayFieldSignature = useMemo(
    () =>
      JSON.stringify({
        weapons: (sheet.weapons ?? []).map((weapon, idx) => ({
          key: weapon.id ?? idx,
          gameplayEffects: weapon.gameplayEffects ?? "",
        })),
        armour: sheet.armour
          ? {
              key: sheet.armour.name ?? "armour",
              gameplayEffects: sheet.armour.gameplayEffects ?? "",
            }
          : null,
        items: (sheet.inventory ?? []).map((item, idx) => ({
          key: item.id ?? idx,
          gameplayEffects: item.gameplayEffects ?? "",
        })),
        feats: (sheet.feats ?? []).map((feat, idx) => ({
          key: feat.name ?? idx,
          gameplayEffects: feat.gameplayEffects ?? "",
        })),
      }),
    [sheet.weapons, sheet.armour, sheet.inventory, sheet.feats]
  );

  useEffect(() => {
    if (!skillsData) return;
    if (skillCalcTimer.current) window.clearTimeout(skillCalcTimer.current);
    skillCalcTimer.current = window.setTimeout(async () => {
      try {
        const normalizeTarget = (raw: string) => {
          const key = raw.trim().toLowerCase().replace(/\s+/g, "_");
          if (key === "physique") return "phys";
          if (key === "reflex") return "ref";
          if (key === "social") return "soc";
          if (key === "mental") return "ment";
          if (key === "cool_under_fire" || key === "coolunderfire" || key === "cuf") return "cool_under_fire";
          if (key === "carryingcapacity" || key === "inventoryslots" || key === "inventory_slots")
            return "carrying_capacity";
          return key;
        };
        const normalizeEffect = (effect: string) => {
          const match = effect.trim().match(/^([a-zA-Z0-9 _-]+)\s*([+-]\d+)$/);
          if (!match) return effect.trim();
          return `${normalizeTarget(match[1])}${match[2]}`;
        };
        const normalizeEffectsField = (value?: string[] | string) => {
          if (!value) return undefined;
          const parts = Array.isArray(value) ? value : String(value).split(",");
          const normalized = parts.map((p) => normalizeEffect(String(p))).filter(Boolean);
          return normalized.length ? normalized.join(", ") : undefined;
        };
        const collectEffects = (value?: string[] | string) => {
          const normalized = normalizeEffectsField(value);
          if (!normalized) return [] as string[];
          return normalized
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean);
        };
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
        const data = (await platformClient.calcPost("validate-sheet", {
          sheet: {
            ...sheet,
            learningFocus: sheet.learningFocus ?? "combat",
            skillPoints: sheet.skillPoints ?? 0,
          },
          learnedByFocus: skillsData.learned,
          inherentSkills: skillsData.inherent,
          maxRankInherent: MAX_RANK_INHERENT,
          maxRankOnFocus: MAX_RANK_ON_FOCUS,
          maxRankOffFocus: MAX_RANK_OFF_FOCUS,
          gameplayEffects,
          weapons: normalizedWeapons,
          armour: normalizedArmour,
          items: normalizedItems,
          feats: normalizedFeats,
        })) as {
          valid: boolean;
          errors: string[];
          warnings: string[];
          spent: number;
          remaining: number;
        };
        setSkillValidation(data);
      } catch {
        setSkillValidation(null);
      }
    }, 300);
    return () => {
      if (skillCalcTimer.current) window.clearTimeout(skillCalcTimer.current);
    };
  }, [platformClient, skillsData, sheet.skills, sheet.skillPoints, sheet.learningFocus]);

  useEffect(() => {
    if (!skillsData) return;
    const activeStep = step === "skills" || step === "review";
    const manualRequested = deriveManualTick > deriveHandledManualTick.current;
    if (!activeStep && !manualRequested) return;
    if (manualRequested) deriveHandledManualTick.current = deriveManualTick;
    if (deriveTimer.current) window.clearTimeout(deriveTimer.current);
    deriveTimer.current = window.setTimeout(async () => {
      if (deriveInFlight.current) {
        // Run again once the current request finishes, so the latest change is derived too.
        deriveQueued.current = true;
        return;
      }
      const now = Date.now();
      if (now < deriveCooldownUntil.current) {
        setDeriveDebug((prev) => ({
          ...(prev ?? {
            lastRunAt: new Date().toISOString(),
            request: { attributes: {}, cuf: {}, speed: {}, capacity: {} },
            response: {},
            applied: {
              attributes: sheet.attributes,
              cuf: sheet.stress.cuf,
              speed: derivedStats.speed,
              capacity: derivedStats.capacity,
            },
          }),
          error: `derive cooldown active until ${new Date(deriveCooldownUntil.current).toLocaleTimeString()}`,
        }));
        return;
      }
      try {
        const {
          normalizedWeapons,
          normalizedItems,
          normalizedArmour,
          normalizedFeats,
          gameplayEffects,
          attrsRequestBody,
          cufRequestBody,
          speedRequestBody,
          capacityRequestBody,
        } =
          buildDerivedCalcPayloads(sheet, skillsData);
        const deriveKey = JSON.stringify({
          triggerStep: activeStep ? step : "manual",
          skills: sheet.skills ?? {},
          inherentSkills: skillsData.inherent,
          weapons: normalizedWeapons,
          armour: normalizedArmour ?? null,
          items: normalizedItems,
          feats: normalizedFeats,
          gameplayEffects,
        });
        if (deriveKey === deriveLastKey.current) return;
        deriveInFlight.current = true;
        const derived = await deriveCharacterStats(platformClient, sheet, skillsData, derivedStats);
        const speedApplied = derived.speed;
        const capacityApplied = derived.capacity;
        setDerivedStats({
          speed: speedApplied,
          capacity: capacityApplied,
        });
        const appliedAttrs = derived.attributes;
        const appliedCuf = derived.cuf;
        const attrsChanged =
          appliedAttrs.phys !== sheet.attributes.phys ||
          appliedAttrs.ref !== sheet.attributes.ref ||
          appliedAttrs.soc !== sheet.attributes.soc ||
          appliedAttrs.ment !== sheet.attributes.ment;
        const cufChanged = appliedCuf !== sheet.stress.cuf;
        if (attrsChanged || cufChanged) {
          // Onto the latest sheet: the user may have edited other fields while this ran.
          updateSheet((prev) => ({
            ...prev,
            attributes: appliedAttrs,
            stress: { ...prev.stress, cuf: appliedCuf },
          }));
        }
        setDeriveDebug({
          lastRunAt: new Date().toISOString(),
          request: {
            attributes: attrsRequestBody,
            cuf: cufRequestBody,
            speed: speedRequestBody,
            capacity: capacityRequestBody,
          },
          response: {
            attributes: derived.attributes,
            cuf: { cuf: derived.cuf },
            speed: { speed: derived.speed },
            capacity: { capacity: derived.capacity },
          },
          applied: {
            attributes: appliedAttrs,
            cuf: appliedCuf,
            speed: speedApplied,
            capacity: capacityApplied,
          },
        });
        deriveLastKey.current = deriveKey;
      } catch {
        // ignore derive failures
        deriveLastKey.current = "";
        setDeriveDebug((prev) => ({
          ...(prev ?? {
            lastRunAt: new Date().toISOString(),
            request: { attributes: {}, cuf: {}, speed: {}, capacity: {} },
            response: {},
            applied: {
              attributes: sheet.attributes,
              cuf: sheet.stress.cuf,
              speed: derivedStats.speed,
              capacity: derivedStats.capacity,
            },
          }),
          error: "derive request failed",
        }));
      } finally {
        deriveInFlight.current = false;
        if (deriveQueued.current) {
          deriveQueued.current = false;
          setDeriveRetryTick((tick) => tick + 1);
        }
      }
    }, 900);
    return () => {
      if (deriveTimer.current) window.clearTimeout(deriveTimer.current);
    };
  }, [
    platformClient,
    skillsData,
    step,
    sheet.skills,
    gameplayFieldSignature,
    deriveManualTick,
    deriveRetryTick,
  ]);

 

  const visibleSteps = useMemo(
    () => STEPS.filter((s) => s.id !== "nanomancy" || nanomancyUnlocked),
    [nanomancyUnlocked]
  );
  const currentStepIndex = useMemo(
    () => Math.max(0, visibleSteps.findIndex((s) => s.id === step)),
    [visibleSteps, step]
  );
  const gameplaySkillDeltas = useMemo<Record<string, number>>(() => {
    if (!deriveDebug) return {};
    const candidates = [
      deriveDebug.response.attributes,
      deriveDebug.response.cuf,
      deriveDebug.response.speed,
      deriveDebug.response.capacity,
    ];
    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== "object") continue;
      const deltas = (candidate as { gameplayDeltas?: unknown }).gameplayDeltas;
      if (!deltas || typeof deltas !== "object") continue;
      const skills = (deltas as { skills?: unknown }).skills;
      if (!skills || typeof skills !== "object" || Array.isArray(skills)) continue;
      const mapped = Object.fromEntries(
        Object.entries(skills as Record<string, unknown>)
          .filter(([, amount]) => typeof amount === "number" && Number.isFinite(amount))
          .map(([id, amount]) => [id, amount as number])
      );
      if (Object.keys(mapped).length) return mapped;
    }
    return {};
  }, [deriveDebug]);
  const displayedSkillRank = (id: string) => {
    const base = sheet.skills?.[id] ?? 0;
    const delta = gameplaySkillDeltas[id] ?? 0;
    return Math.max(0, Math.min(MAX_RANK_INHERENT, base + delta));
  };
  const gameplaySkillDelta = (id: string) => gameplaySkillDeltas[id] ?? 0;
  const isDirty = useMemo(() => {
    if (!baselineSheetJson) return false;
    try {
      return editableSheetKey(sheet) !== editableSheetKey(JSON.parse(baselineSheetJson) as CharacterSheet);
    } catch {
      return true;
    }
  }, [sheet, baselineSheetJson]);
  const renderSkillIcon = (key: string) => {
    if (key === "phys") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 15c1-2 3-3 5-3h3v3a5 5 0 0 1-5 5H7v-5Z" fill="currentColor" />
          <path d="M17 5h-2a3 3 0 0 0-3 3v2h3a4 4 0 0 0 4-4V5h-2Z" fill="currentColor" />
        </svg>
      );
    }
    if (key === "ref") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="2" fill="none" />
          <circle cx="12" cy="12" r="3" fill="currentColor" />
        </svg>
      );
    }
    if (key === "soc") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="9" cy="9" r="3" fill="currentColor" />
          <circle cx="16" cy="10" r="2.5" fill="currentColor" opacity="0.85" />
          <path d="M4 18a5 5 0 0 1 10 0H4Z" fill="currentColor" />
          <path d="M13.5 18a4 4 0 0 1 6.5-2.8V18h-6.5Z" fill="currentColor" opacity="0.85" />
        </svg>
      );
    }
    if (key === "ment") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3a7 7 0 0 0-7 7c0 3 2 4.5 3 5.5V19h8v-3.5c1-1 3-2.5 3-5.5a7 7 0 0 0-7-7Z" fill="currentColor" />
          <rect x="9" y="20" width="6" height="2" rx="1" fill="currentColor" />
        </svg>
      );
    }
    if (key === "combat") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 18 8-8 4 4-8 8H6v-4Z" fill="currentColor" />
          <path d="m13 7 2-2 4 4-2 2-4-4Z" fill="currentColor" opacity="0.85" />
        </svg>
      );
    }
    if (key === "education") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 9 12 4l9 5-9 5-9-5Z" fill="currentColor" />
          <path d="M6 12v4l6 3 6-3v-4l-6 3-6-3Z" fill="currentColor" opacity="0.85" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="4" y="10" width="16" height="8" rx="2" fill="currentColor" />
        <rect x="7" y="6" width="4" height="4" rx="1" fill="currentColor" opacity="0.85" />
        <rect x="13" y="6" width="4" height="4" rx="1" fill="currentColor" opacity="0.85" />
      </svg>
    );
  };
  const inherentSkillGroups = useMemo(() => {
    const grouped: Record<AttributeKey, SkillEntry[]> = {
      phys: [],
      ref: [],
      soc: [],
      ment: [],
    };
    (skillsData?.inherent ?? []).forEach((skill) => {
      grouped[skill.attribute].push(skill);
    });
    return grouped;
  }, [skillsData]);

  const skillLabelById = useMemo(() => {
    const map: Record<string, string> = {};
    (skillsData?.inherent ?? []).forEach((skill) => {
      map[skill.id] = skill.label;
    });
    if (skillsData?.learned) {
      Object.values(skillsData.learned).forEach((list) => {
        list.forEach((skill) => {
          map[skill.id] = skill.label;
        });
      });
    }
    return map;
  }, [skillsData]);

  const tooltipBySkillId = useMemo(() => {
    const map = new Map<string, string>();
    Object.entries(skillTooltips?.skillsById ?? {}).forEach(([id, tooltip]) => {
      map.set(id.toLowerCase(), tooltip);
    });
    Object.entries(skillTooltips?.skills ?? {}).forEach(([id, tooltip]) => {
      map.set(id.toLowerCase(), tooltip);
    });
    return map;
  }, [skillTooltips]);

  const tooltipByLowerLabel = useMemo(() => {
    const map = new Map<string, string>();
    Object.entries(skillTooltips?.skillsByLabel ?? {}).forEach(([label, tooltip]) => {
      map.set(label.toLowerCase(), tooltip);
    });
    Object.entries(skillTooltips?.skills ?? {}).forEach(([label, tooltip]) => {
      map.set(label.toLowerCase(), tooltip);
    });
    return map;
  }, [skillTooltips]);

  const resolveSkillTooltip = (skill: { id: string; label: string }) => {
    const byId = tooltipBySkillId.get(skill.id.toLowerCase());
    if (byId) return byId;
    const direct = tooltipByLowerLabel.get(skill.label.toLowerCase());
    if (direct) return direct;
    const fromId = skill.id
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
    return tooltipByLowerLabel.get(fromId.toLowerCase()) ?? "";
  };

  const gameplayTargets = useMemo(() => {
    const base = {
      attribute: [
        { key: "phys", label: "Physique" },
        { key: "ref", label: "Reflex" },
        { key: "soc", label: "Social" },
        { key: "ment", label: "Mental" },
      ],
      inherent_skill: (skillsData?.inherent ?? []).map((skill) => ({
        key: skill.id,
        label: skill.label,
      })),
      learning_focus_skill: Object.values(skillsData?.learned ?? {})
        .flat()
        .map((skill) => ({ key: skill.id, label: skill.label })),
      other: [
        { key: "cool_under_fire", label: "Cool Under Fire" },
        { key: "speed", label: "Speed" },
        { key: "carrying_capacity", label: "Carrying Capacity" },
      ],
    };
    return base;
  }, [skillsData]);

  const toGameplayEffect = (target: string, amount: number) => `${target}${amount >= 0 ? "+" : ""}${amount}`;

  const parseGameplayEffect = (effect: string) => {
    const match = effect.trim().match(/^([a-z0-9_]+)\s*([+-]\d+)$/i);
    if (!match) return { target: effect, amount: 0 };
    return { target: match[1], amount: Number(match[2]) || 0 };
  };

  const gameplayLabel = (target: string) =>
    gameplayTargets.attribute.find((entry) => entry.key === target)?.label ??
    gameplayTargets.other.find((entry) => entry.key === target)?.label ??
    skillLabelById[target] ??
    target;

  const availableCharacterGroups = useMemo(() => {
    const fromTags = Array.from(new Set(Object.values(characterTagsById).flat())).sort((a, b) => a.localeCompare(b));
    const ordered: string[] = [];
    customCharacterGroups.forEach((group) => {
      const normalized = String(group).trim().replace(/\s+/g, " ").toLowerCase();
      if (!normalized || ordered.includes(normalized)) return;
      ordered.push(normalized);
    });
    fromTags.forEach((group) => {
      if (ordered.includes(group)) return;
      ordered.push(group);
    });
    return ordered;
  }, [characterTagsById, customCharacterGroups]);

  useEffect(() => {
    const groupedParam = new URLSearchParams(window.location.search).get("grouped");
    if (availableCharacterGroups.length <= 0) {
      setCharacterGroupFilter("all");
      setCharacterListViewMode("all");
      return;
    }
    setCharacterListViewMode(groupedParam === "false" ? "all" : "grouped");
  }, [availableCharacterGroups.length]);

  const sortedSearchedCharacters = useMemo(() => {
    const query = characterSearch.trim().toLowerCase();
    const filtered = characterSummaries.filter((entry) => {
      const tags = characterTagsById[entry.id] ?? [];
      if (!query) return true;
      const name = (entry.name || "Unnamed Character").toLowerCase();
      if (name.includes(query)) return true;
      return tags.some((tag) => tag.includes(query));
    });
    const getValue = (entry: CharacterSummaryEntry) => {
      const full = characterSheetsById[entry.id];
      if (characterSortKey === "name") return (entry.name || "").toLowerCase();
      if (characterSortKey === "updatedAt") return entry.updatedAt || "";
      if (characterSortKey === "skillPoints") return full?.skillPoints ?? 0;
      if (characterSortKey === "phys") return full?.attributes?.phys ?? 0;
      if (characterSortKey === "ref") return full?.attributes?.ref ?? 0;
      if (characterSortKey === "soc") return full?.attributes?.soc ?? 0;
      if (characterSortKey === "ment") return full?.attributes?.ment ?? 0;
      if (characterSortKey === "weapon") return full?.weapons?.[0]?.name ?? "";
      if (characterSortKey === "armour") return full?.armour?.name ?? "";
      return "";
    };
    filtered.sort((a, b) => {
      const av = getValue(a);
      const bv = getValue(b);
      if (typeof av === "number" && typeof bv === "number") {
        return characterSortDirection === "asc" ? av - bv : bv - av;
      }
      const result = String(av).localeCompare(String(bv));
      return characterSortDirection === "asc" ? result : -result;
    });
    return filtered;
  }, [
    characterSummaries,
    characterTagsById,
    characterSheetsById,
    characterSearch,
    characterSortKey,
    characterSortDirection,
  ]);

  const sortedFilteredCharacters = useMemo(() => {
    if (characterGroupFilter === "all") return sortedSearchedCharacters;
    return sortedSearchedCharacters.filter((entry) => (characterTagsById[entry.id] ?? []).includes(characterGroupFilter));
  }, [characterGroupFilter, characterTagsById, sortedSearchedCharacters]);

  const characterGroupMembers = useMemo(() => {
    const grouped: Record<string, CharacterSummaryEntry[]> = {};
    availableCharacterGroups.forEach((group) => {
      grouped[group] = [];
    });
    sortedFilteredCharacters.forEach((entry) => {
      const groups = characterTagsById[entry.id] ?? [];
      groups.forEach((group) => {
        if (!grouped[group]) grouped[group] = [];
        grouped[group].push(entry);
      });
    });
    return grouped;
  }, [availableCharacterGroups, characterTagsById, sortedFilteredCharacters]);

  const goNext = () => {
    if (currentStepIndex < visibleSteps.length - 1) {
      setStep(visibleSteps[currentStepIndex + 1].id);
    }
  };

  const goPrev = () => {
    if (currentStepIndex > 0) {
      setStep(visibleSteps[currentStepIndex - 1].id);
    }
  };

  /** Change the sheet and stamp it as edited. Pass an updater when called after an await, so edits made meanwhile survive. */
  const updateSheet = (next: CharacterSheet | ((prev: CharacterSheet) => CharacterSheet)) =>
    setSheet((prev) => updateTimestamp(typeof next === "function" ? next(prev) : next));

  const handleImport = async (file: File | null) => {
    setImportError("");
    if (!file) return;
    try {
      const imported = await readCharacterFile(file);
      const next = { ...imported, id: imported.id || crypto.randomUUID() };
      setSheet(next);
      setBaselineSheetJson(JSON.stringify(next));
      setStep("review");
    } catch {
      setImportError("Could not read that file.");
    }
  };

  const learningFocus = (sheet.learningFocus ?? "combat") as LearningFocus;
  const learningFocusLabel =
    learningFocus === "vehicles"
      ? "Vehicles"
      : learningFocus === "education"
        ? "Education"
        : "Combat";
  const allocatedSkillPoints = useMemo(
    () =>
      Object.values(sheet.skills ?? {}).reduce(
        (sum, rank) => sum + Math.max(0, Number(rank) || 0),
        0
      ),
    [sheet.skills]
  );
  const reviewSkillSpent = skillValidation?.spent ?? allocatedSkillPoints;
  const reviewSkillRemaining = skillValidation?.remaining ?? Math.max(0, (sheet.skillPoints ?? 0) - reviewSkillSpent);
  const reviewBackgroundSummary = (sheet.background ?? "").trim();
  const reviewBackgroundTag = reviewBackgroundSummary
    ? reviewBackgroundSummary.length > 36
      ? `${reviewBackgroundSummary.slice(0, 36)}...`
      : reviewBackgroundSummary
    : "Not set";
  const armourCollection = useMemo(() => {
    const existing = (sheet.armours ?? []).map((entry, index) => ({
      ...entry,
      id: entry.id ?? `armour-${index}`,
    }));
    if (existing.length) return existing;
    if (sheet.armour) {
      return [{ ...sheet.armour, id: sheet.armour.id ?? "equipped" }];
    }
    return [];
  }, [sheet.armour, sheet.armours]);
  const activeArmour = useMemo(() => {
    const equippedId = sheet.equippedArmourId;
    if (equippedId) {
      const matched = armourCollection.find((entry) => entry.id === equippedId);
      if (matched) return matched;
    }
    return sheet.armour ?? armourCollection[0];
  }, [armourCollection, sheet.armour, sheet.equippedArmourId]);
  const reviewLoadoutCount =
    (sheet.weapons ?? []).length + armourCollection.length + (sheet.inventory ?? []).length;
  const authFeedback = useMemo(() => {
    if (!authError) return null;
    if (authError === "reset_email_sent") {
      return {
        tone: "success" as const,
        text: "If that email exists, a reset link has been sent.",
      };
    }
    if (authError === "password_reset_ok") {
      return {
        tone: "success" as const,
        text: "Password updated. You can now sign in.",
      };
    }
    if (authError === "logout_failed") {
      return {
        tone: "error" as const,
        text: "Could not sign out right now. Try again.",
      };
    }
    if (authError === "reset_request_failed") {
      return {
        tone: "error" as const,
        text: "Could not send reset email. Check the address and try again.",
      };
    }
    if (authError === "reset_failed") {
      return {
        tone: "error" as const,
        text: "Reset link is invalid or expired. Request a new link.",
      };
    }
    if (authError === "auth_failed") {
      return {
        tone: "error" as const,
        text: "Sign in failed. Check email/password and try again.",
      };
    }
    if (authError === "invalid_credentials") {
      return {
        tone: "error" as const,
        text: "Username or Password incorrect",
      };
    }
    return { tone: "error" as const, text: authError };
  }, [authError]);

  const gearTotals = useMemo(() => {
    const inventory = sheet.inventory ?? [];
    const weapons = sheet.weapons ?? [];
    const armour = sheet.armour;
    const invBulk = inventory.reduce((sum, item) => {
      const bulk = typeof item.bulk === "number" ? item.bulk : 0;
      const qty = typeof item.quantity === "number" ? item.quantity : 1;
      return sum + bulk * Math.max(1, qty);
    }, 0);
    const invCost = inventory.reduce((sum, item) => {
      const cost = typeof item.cost === "number" ? item.cost : 0;
      const qty = typeof item.quantity === "number" ? item.quantity : 1;
      return sum + cost * Math.max(1, qty);
    }, 0);
    const weaponBulk = weapons.reduce((sum, weapon) => sum + (weapon.bulk ?? 0), 0);
    const weaponCost = weapons.reduce((sum, weapon) => sum + (weapon.cost ?? 0), 0);
    const armourBulk = armour?.bulk ?? 0;
    const armourCost = armour?.cost ?? 0;
    return {
      bulk: invBulk + weaponBulk + armourBulk,
      cost: invCost + weaponCost + armourCost,
    };
  }, [sheet.inventory, sheet.weapons, sheet.armour]);

  const updateSkillRank = (id: string, next: number, max: number) => {
    const clamped = Math.max(0, Math.min(max, next));
    const nextSkills = { ...(sheet.skills ?? {}) };
    if (clamped <= 0) {
      delete nextSkills[id];
    } else {
      nextSkills[id] = clamped;
    }
    updateSheet({ ...sheet, skills: nextSkills });
  };

  const nudgeSkillRank = (id: string, delta: number, max: number) => {
    const current = sheet.skills?.[id] ?? 0;
    updateSkillRank(id, current + delta, max);
  };

  const toggleSkillGroup = (key: string) => {
    setSkillGroupsCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const normalizeCost = (value: number | undefined) => Math.max(0, Number(value) || 0);

  const canAffordCost = (cost: number) => (sheet.credits ?? 0) >= cost;

  const ensurePurchasable = (cost: number, label: string) => {
    if (gearAcquisitionMode !== "buy") return true;
    if (cost <= 0) return true;
    if (canAffordCost(cost)) return true;
    setGearActionError(`Not enough credits to buy ${label}.`);
    return false;
  };

  const spendCreditsForPurchase = (cost: number) =>
    gearAcquisitionMode === "buy" ? Math.max(0, (sheet.credits ?? 0) - cost) : (sheet.credits ?? 0);

  const creditAfterSale = (saleAmount: number) => Math.max(0, (sheet.credits ?? 0) + Math.max(0, saleAmount));

  const unitCost = (value: number | undefined) => normalizeCost(value);

  const adjustSkillPoints = (direction: "add" | "remove") => {
    const delta = Math.max(0, Number(skillPointsAdjustAmount) || 0);
    if (!delta) return;
    const currentTotal = Math.max(0, sheet.skillPoints ?? 0);
    const spent =
      typeof skillValidation?.spent === "number"
        ? Math.max(0, skillValidation.spent)
        : Object.values(sheet.skills ?? {}).reduce((sum, rank) => sum + Math.max(0, Number(rank) || 0), 0);
    if (direction === "remove") {
      const next = Math.max(0, currentTotal - delta);
      if (next < spent) {
        setSkillPointsAdjustError(`Cannot reduce total below spent points (${spent} spent).`);
        return;
      }
      updateSheet({ ...sheet, skillPoints: next });
      setSkillPointsAdjustError("");
      setSkillPointsAdjustAmount(0);
      return;
    }
    updateSheet({ ...sheet, skillPoints: currentTotal + delta });
    setSkillPointsAdjustError("");
    setSkillPointsAdjustAmount(0);
  };

  const adjustCredits = (direction: "add" | "remove") => {
    const delta = Math.max(0, Number(creditsAdjustAmount) || 0);
    if (!delta) return;
    const next =
      direction === "add"
        ? (sheet.credits ?? 0) + delta
        : Math.max(0, (sheet.credits ?? 0) - delta);
    updateSheet({ ...sheet, credits: next });
    setCreditsAdjustAmount(0);
  };

  const openRandomWizard = () => {
    setRandomWizardSkillPoints(Math.max(0, sheet.skillPoints ?? 20));
    setRandomWizardFocus((sheet.learningFocus ?? "combat") as LearningFocus);
    setRandomWizardError("");
    setRandomWizardOpen(true);
  };

  const generateRandomCharacter = () => {
    if (!skillsData) {
      setRandomWizardError("Skills data is still loading.");
      return;
    }
    const totalPoints = Math.max(0, Math.trunc(Number(randomWizardSkillPoints) || 0));
    const focus = randomWizardFocus;
    const nextSkills: Record<string, number> = {};
    const inherentEntries = skillsData.inherent;
    const focusEntries = skillsData.learned[focus] ?? [];
    const offFocusEntries = (Object.entries(skillsData.learned) as Array<[LearningFocus, SkillEntry[]]>)
      .filter(([entryFocus]) => entryFocus !== focus)
      .flatMap(([, list]) => list);
    const attributeBiasByFocus: Record<LearningFocus, Record<AttributeKey, number>> = {
      combat: { phys: 5, ref: 5, ment: 2, soc: 1 },
      education: { ment: 6, soc: 3, ref: 2, phys: 1 },
      vehicles: { ref: 5, ment: 4, phys: 3, soc: 1 },
    };
    const attributeBias = attributeBiasByFocus[focus];
    const pickWeighted = (candidates: Array<{ id: string; max: number; weight: number }>): boolean => {
      const viable = candidates.filter((entry) => (nextSkills[entry.id] ?? 0) < entry.max && entry.weight > 0);
      if (viable.length <= 0) return false;
      const totalWeight = viable.reduce((sum, entry) => sum + entry.weight, 0);
      let roll = Math.random() * totalWeight;
      let selected = viable[viable.length - 1];
      for (const candidate of viable) {
        roll -= candidate.weight;
        if (roll <= 0) {
          selected = candidate;
          break;
        }
      }
      nextSkills[selected.id] = (nextSkills[selected.id] ?? 0) + 1;
      return true;
    };
    const spendBudget = (
      points: number,
      candidatesFactory: () => Array<{ id: string; max: number; weight: number }>
    ) => {
      let left = Math.max(0, points);
      let guard = 0;
      while (left > 0 && guard < 20000) {
        guard += 1;
        if (!pickWeighted(candidatesFactory())) break;
        left -= 1;
      }
      return left;
    };

    let remaining = totalPoints;
    const focusRatio = focus === "combat" ? 0.52 : 0.46;
    const inherentRatio = focus === "education" ? 0.36 : 0.32;
    const spendFocus = Math.min(remaining, Math.round(totalPoints * focusRatio));
    remaining -= spendFocus - spendBudget(
      spendFocus,
      () => focusEntries.map((entry) => ({ id: entry.id, max: MAX_RANK_ON_FOCUS, weight: 6 + (attributeBias[entry.attribute] ?? 1) }))
    );

    const spendInherent = Math.min(remaining, Math.round(totalPoints * inherentRatio));
    remaining -= spendInherent - spendBudget(
      spendInherent,
      () =>
        inherentEntries.map((entry) => ({
          id: entry.id,
          max: MAX_RANK_INHERENT,
          weight: 2 + (attributeBias[entry.attribute] ?? 1),
        }))
    );

    let guard = 0;
    while (remaining > 0 && guard < 20000) {
      guard += 1;
      const blended = [
        ...focusEntries.map((entry) => ({ id: entry.id, max: MAX_RANK_ON_FOCUS, weight: 5 + (attributeBias[entry.attribute] ?? 1) })),
        ...inherentEntries.map((entry) => ({ id: entry.id, max: MAX_RANK_INHERENT, weight: 3 + (attributeBias[entry.attribute] ?? 1) })),
        ...offFocusEntries.map((entry) => ({
          id: entry.id,
          max: MAX_RANK_OFF_FOCUS,
          weight: 1.5 + Math.max(0, (attributeBias[entry.attribute] ?? 1) - 1) * 0.35,
        })),
      ];
      if (!pickWeighted(blended)) break;
      remaining -= 1;
    }

    const baseline = createBlankCharacter();
    const generatedName = generateSciFiName();
    const motivation = motivationOptions.length > 0 ? pick(motivationOptions).name : "Survive the next contract";
    const backgroundEntry =
      backgroundOptions.length > 0 ? pick(backgroundOptions) : { name: "Spacer", description: "Independent contractor." };
    const startingCredits = (Math.floor(Math.random() * 12) + 1) * 50 + 800;
    const generatedWeapon =
      focus === "combat" && gearData?.weapons?.weapons?.length
        ? pick(gearData.weapons.weapons)
        : null;
    const generatedArmour =
      focus === "combat" && gearData?.armour?.armor?.length
        ? pick(gearData.armour.armor)
        : null;
    const generatedItem = gearData?.items?.items?.length ? pick(gearData.items.items) : null;

    const generated: CharacterSheet = {
      ...baseline,
      name: generatedName,
      motivation,
      background: `${backgroundEntry.name}: ${backgroundEntry.description}`,
      learningFocus: focus,
      skillPoints: totalPoints,
      skills: nextSkills,
      credits: startingCredits,
      weapons: generatedWeapon
        ? [{
            id: generatedWeapon.id ?? crypto.randomUUID(),
            name: generatedWeapon.name,
            skillId: generatedWeapon.skillId,
            useDC: generatedWeapon.useDC,
            damage: generatedWeapon.damage,
            range: generatedWeapon.range,
            ammo: generatedWeapon.ammo,
            bulk: generatedWeapon.bulk,
            req: generatedWeapon.req,
            cost: generatedWeapon.cost,
            damageType: generatedWeapon.damageType,
            keywords: [...(generatedWeapon.keywords ?? [])],
          }]
        : [],
      armours: generatedArmour
        ? [{
            id: crypto.randomUUID(),
            name: generatedArmour.name,
            protection: generatedArmour.protection,
            durability: {
              current: generatedArmour.durability,
              max: generatedArmour.durability,
            },
            bulk: generatedArmour.bulk,
            req: generatedArmour.req,
            cost: generatedArmour.cost,
            special: generatedArmour.special,
            keywords: [...(generatedArmour.keywords ?? [])],
          }]
        : [],
      equippedArmourId: undefined,
      inventory: generatedItem
        ? [{
            id: crypto.randomUUID(),
            type: "item",
            name: generatedItem.name,
            quantity: 1,
            uses: generatedItem.uses,
            bulk: generatedItem.bulk,
            effect: generatedItem.effect,
            cost: generatedItem.cost,
          }]
        : [],
      notes: "Generated character draft. Tweak as needed.",
    };
    if (generated.armours?.[0]?.id) {
      generated.equippedArmourId = generated.armours[0].id;
    }
    setSheet(generated);
    setBaselineSheetJson(JSON.stringify(generated));
    setRandomWizardOpen(false);
    setStep("review");
    setRandomWizardError("");
  };

  const addInventoryItem = (
    item: CharacterSheet["inventory"][number],
    options?: { purchaseCost?: number }
  ): boolean => {
    const purchaseCost = normalizeCost(options?.purchaseCost);
    if (!ensurePurchasable(purchaseCost, item.name || "gear")) return false;
    const current = [...(sheet.inventory ?? [])];
    const signature = (entry: CharacterSheet["inventory"][number]) => {
      const clone: Record<string, unknown> = { ...entry };
      delete clone.id;
      delete clone.quantity;
      return JSON.stringify(clone);
    };
    const targetSignature = signature(item);
    const matchIndex = current.findIndex((entry) => signature(entry) === targetSignature);
    const nextInventory = [...current];
    if (matchIndex >= 0) {
      const existing = nextInventory[matchIndex];
      nextInventory[matchIndex] = {
        ...existing,
        quantity: (existing.quantity ?? 1) + (item.quantity ?? 1),
      } as CharacterSheet["inventory"][number];
    } else {
      nextInventory.push(item);
    }
    setGearActionError("");
    updateSheet({
      ...sheet,
      inventory: nextInventory,
      credits: spendCreditsForPurchase(purchaseCost),
    });
    return true;
  };

  const inventoryRowKey = (item: CharacterSheet["inventory"][number], idx: number) =>
    item.id ?? `inventory-${idx}`;
  const weaponRowKey = (weapon: CharacterSheet["weapons"][number], idx: number) =>
    `${weapon.id ?? "weapon"}-${idx}`;

  const updateInventoryItem = (
    index: number,
    next: Partial<CharacterSheet["inventory"][number]>
  ) => {
    const nextInventory = [...(sheet.inventory ?? [])];
    const current = nextInventory[index];
    if (!current) return;
    nextInventory[index] = { ...current, ...next } as CharacterSheet["inventory"][number];
    updateSheet({ ...sheet, inventory: nextInventory });
  };

  const removeInventoryItem = (index: number, options?: { sell?: boolean }) => {
    const nextInventory = [...(sheet.inventory ?? [])];
    const removed = nextInventory[index];
    if (!removed) return;
    const key = inventoryRowKey(removed, index);
    setInventoryExpanded((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setInventoryGameplayDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    nextInventory.splice(index, 1);
    const qty = Math.max(1, removed.quantity ?? 1);
    const sellValue = options?.sell ? unitCost(removed.cost) * qty : 0;
    updateSheet({ ...sheet, inventory: nextInventory, credits: creditAfterSale(sellValue) });
  };

  const adjustInventoryQuantity = (index: number, delta: number) => {
    const current = sheet.inventory?.[index];
    if (!current || delta === 0) return;
    const currentQty = Math.max(0, current.quantity ?? 1);
    if (delta > 0) {
      if (gearAcquisitionMode === "buy") {
        const cost = unitCost(current.cost);
        if (!ensurePurchasable(cost, current.name || "gear")) return;
        setGearActionError("");
        updateSheet({
          ...sheet,
          inventory: (sheet.inventory ?? []).map((item, i) =>
            i === index ? ({ ...item, quantity: currentQty + delta } as CharacterSheet["inventory"][number]) : item
          ),
          credits: spendCreditsForPurchase(cost * delta),
        });
        return;
      }
      updateInventoryItem(index, { quantity: currentQty + delta });
      return;
    }

    const step = Math.abs(delta);
    const nextQty = Math.max(0, currentQty - step);
    if (gearAcquisitionMode === "buy") {
      const sale = unitCost(current.cost) * Math.min(step, currentQty);
      if (nextQty <= 0) {
        removeInventoryItem(index, { sell: true });
      } else {
        updateSheet({
          ...sheet,
          inventory: (sheet.inventory ?? []).map((item, i) =>
            i === index ? ({ ...item, quantity: nextQty } as CharacterSheet["inventory"][number]) : item
          ),
          credits: creditAfterSale(sale),
        });
      }
      return;
    }

    if (nextQty <= 0) {
      removeInventoryItem(index);
      return;
    }
    updateInventoryItem(index, { quantity: nextQty });
  };

  const reorder = <T,>(items: T[], from: number, to: number): T[] => {
    if (from === to) return items;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return next;
  };

  const reorderInventory = (from: number, to: number) => {
    const current = sheet.inventory ?? [];
    if (from < 0 || to < 0 || from >= current.length || to >= current.length) return;
    updateSheet({ ...sheet, inventory: reorder(current, from, to) });
  };

  const filterOptions = (options: Array<{ key: string; label: string }>, query: string) => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.label.toLowerCase().includes(q));
  };

  const buildGearOptions = (type: GearType, query = "") => {
    if (!gearData) return [];
    if (type === "item") {
      return filterOptions(
        gearData.items.items.map((entry) => ({
          key: entry.name,
          label: `${entry.name} (${unitCost(entry.cost)} credits)`,
        })),
        query
      );
    }
    if (type === "cyberware") {
      return filterOptions(
        gearData.cyberware.cyberware.map((entry) => ({
          key: entry.name,
          label: `${entry.name} (${unitCost(entry.cost)} credits)`,
        })),
        query
      );
    }
    if (type === "narcotics") {
      return filterOptions(
        gearData.narcotics.narcotics.map((entry) => ({
          key: entry.name,
          label: `${entry.name} (${unitCost(entry.cost)} credits)`,
        })),
        query
      );
    }
    return filterOptions(
      [
        ...gearData.hacking.rigs.map((entry) => ({
          key: `rig:${entry.name}`,
          label: `Rig: ${entry.name} (${unitCost(entry.cost)} credits)`,
        })),
        ...gearData.hacking.software.map((entry) => ({
          key: `software:${entry.name}`,
          label: `Software: ${entry.name} (${unitCost(entry.cost)} credits)`,
        })),
      ],
      query
    );
  };

  const buildWeaponOptions = (query = "") => {
    if (!gearData) return [];
    return filterOptions(
      gearData.weapons.weapons.map((entry) => ({
        key: entry.id ?? entry.name,
        label: `${entry.name} (${unitCost(entry.cost)} credits)`,
      })),
      query
    );
  };

  const buildArmourOptions = (query = "") => {
    if (!gearData) return [];
    return filterOptions(
      gearData.armour.armor.map((entry) => ({
        key: entry.id ?? entry.name,
        label: `${entry.name} (${unitCost(entry.cost)} credits)`,
      })),
      query
    );
  };

  const selectedWeaponEntry = useMemo(() => {
    if (!gearData || !weaponPickId) return null;
    return (
      gearData.weapons.weapons.find((weapon) => weapon.id === weaponPickId) ??
      gearData.weapons.weapons.find((weapon) => weapon.name === weaponPickId) ??
      null
    );
  }, [gearData, weaponPickId]);

  const selectedArmourEntry = useMemo(() => {
    if (!gearData || !armourPickId) return null;
    return (
      gearData.armour.armor.find((armor) => armor.id === armourPickId) ??
      gearData.armour.armor.find((armor) => armor.name === armourPickId) ??
      null
    );
  }, [gearData, armourPickId]);

  const selectedGearEntry = useMemo(() => {
    if (!gearData || !gearPickName) return null as SelectedGearEntry | null;
    if (gearPickType === "item") {
      const entry = gearData.items.items.find((item) => item.name === gearPickName);
      return entry
        ? { kind: "item", label: entry.name, cost: entry.cost, details: { ...entry } }
        : null;
    }
    if (gearPickType === "cyberware") {
      const entry = gearData.cyberware.cyberware.find((item) => item.name === gearPickName);
      return entry
        ? { kind: "cyberware", label: entry.name, cost: entry.cost, details: { ...entry } }
        : null;
    }
    if (gearPickType === "narcotics") {
      const entry = gearData.narcotics.narcotics.find((item) => item.name === gearPickName);
      return entry
        ? { kind: "narcotics", label: entry.name, cost: entry.cost, details: { ...entry } }
        : null;
    }
    if (gearPickName.startsWith("rig:")) {
      const name = gearPickName.replace("rig:", "");
      const entry = gearData.hacking.rigs.find((item) => item.name === name);
      return entry
        ? { kind: "hacker_rig", label: `Rig: ${entry.name}`, cost: entry.cost, details: { ...entry } }
        : null;
    }
    if (gearPickName.startsWith("software:")) {
      const name = gearPickName.replace("software:", "");
      const entry = gearData.hacking.software.find((item) => item.name === name);
      return entry
        ? {
            kind: "hacker_software",
            label: `Software: ${entry.name}`,
            cost: entry.cost,
            details: { ...entry },
          }
        : null;
    }
    return null;
  }, [gearData, gearPickName, gearPickType]);

  const formatPreviewValue = (value: unknown): string => {
    if (value === null || value === undefined || value === "") return "-";
    if (Array.isArray(value)) return value.length ? value.map((v) => String(v)).join(", ") : "-";
    if (typeof value === "object") {
      try {
        return JSON.stringify(value);
      } catch {
        return String(value);
      }
    }
    return String(value);
  };

  const previewLabel = (key: string) =>
    key
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase());

  const buildPreviewRows = (
    details: Record<string, unknown>,
    options?: { skillLabelById?: Record<string, string> }
  ) => {
    const rows = Object.entries(details)
      .filter(([key]) => key !== "id")
      .map(([key, value]) => {
        if (key === "skillId") {
          const skillKey = String(value ?? "");
          const pretty = options?.skillLabelById?.[skillKey] ?? skillKey;
          return {
            label: "Skill Used",
            value: formatPreviewValue(pretty),
          };
        }
        return {
          label: previewLabel(key),
          value: formatPreviewValue(value),
        };
      });
    rows.sort((a, b) => {
      if (a.label === "Name") return -1;
      if (b.label === "Name") return 1;
      return a.label.localeCompare(b.label);
    });
    return rows;
  };

  const openCatalogPreview = (kind: "weapon" | "armour" | "gear") => {
    if (kind === "weapon") {
      if (!selectedWeaponEntry) return;
      const rows = buildPreviewRows(selectedWeaponEntry as Record<string, unknown>, { skillLabelById });
      setCatalogPreview({ title: `Weapon Preview: ${selectedWeaponEntry.name ?? "Weapon"}`, rows });
      return;
    }
    if (kind === "armour") {
      if (!selectedArmourEntry) return;
      const rows = buildPreviewRows(selectedArmourEntry as Record<string, unknown>);
      setCatalogPreview({ title: `Armour Preview: ${selectedArmourEntry.name ?? "Armour"}`, rows });
      return;
    }
    if (!selectedGearEntry) return;
    const rows = buildPreviewRows(selectedGearEntry.details);
    setCatalogPreview({ title: `Gear Preview: ${selectedGearEntry.label}`, rows });
  };

  const purchasePreview = useCallback(
    (costValue: number | undefined) => {
      const cost = normalizeCost(costValue);
      const credits = sheet.credits ?? 0;
      const remaining = Math.max(0, credits - cost);
      const affordable = credits >= cost;
      return { cost, credits, remaining, affordable };
    },
    [sheet.credits]
  );

  const addSelectedGear = () => {
    if (!gearData || !gearPickName) return;
    if (gearPickType === "item") {
      const entry = gearData.items.items.find((item) => item.name === gearPickName);
      if (!entry) return;
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "item",
        name: entry.name,
        quantity: 1,
        uses: entry.uses,
        bulk: entry.bulk,
        effect: entry.effect,
        cost: entry.cost,
      }, { purchaseCost: entry.cost });
      return;
    }
    if (gearPickType === "cyberware") {
      const entry = gearData.cyberware.cyberware.find((item) => item.name === gearPickName);
      if (!entry) return;
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "cyberware",
        name: entry.name,
        quantity: 1,
        tier: entry.tier,
        installationDifficulty: entry.installationDifficulty,
        requirements: entry.requirements,
        physicalImpact: entry.physicalImpact,
        bulk: entry.bulk,
        effect: entry.effect,
        cost: entry.cost,
      }, { purchaseCost: entry.cost });
      return;
    }
    if (gearPickType === "narcotics") {
      const entry = gearData.narcotics.narcotics.find((item) => item.name === gearPickName);
      if (!entry) return;
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "narcotics",
        name: entry.name,
        quantity: 1,
        uses: entry.uses,
        addictionScore: entry.addictionScore,
        legality: entry.legality,
        bulk: entry.bulk,
        effect: entry.effect,
        cost: entry.cost,
      }, { purchaseCost: entry.cost });
      return;
    }
    if (gearPickType === "hacker_gear") {
      if (gearPickName.startsWith("rig:")) {
        const name = gearPickName.replace("rig:", "");
        const entry = gearData.hacking.rigs.find((item) => item.name === name);
        if (!entry) return;
        addInventoryItem({
          id: crypto.randomUUID(),
          type: "hacker_gear",
          name: entry.name,
          quantity: 1,
          systemTierAccess: entry.systemTierAccess,
          maxSoftwareTier: entry.maxSoftwareTier,
          bulk: entry.bulk,
          cost: entry.cost,
        }, { purchaseCost: entry.cost });
      return;
    }
      if (gearPickName.startsWith("software:")) {
        const name = gearPickName.replace("software:", "");
        const entry = gearData.hacking.software.find((item) => item.name === name);
        if (!entry) return;
        addInventoryItem({
          id: crypto.randomUUID(),
          type: "hacker_gear",
          name: entry.name,
          quantity: 1,
          tier: entry.tier,
          notes: entry.notes,
          cost: entry.cost,
        }, { purchaseCost: entry.cost });
      }
    }
  };

  const addCustomGear = () => {
    setGearActionError("");
    if (customGearType === "item") {
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "item",
        name: "",
        quantity: 1,
        uses: "",
        bulk: 0,
        effect: "",
        cost: 0,
      });
      return;
    }
    if (customGearType === "cyberware") {
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "cyberware",
        name: "",
        quantity: 1,
        tier: 0,
        installationDifficulty: 0,
        requirements: "",
        physicalImpact: "",
        bulk: 0,
        effect: "",
        cost: 0,
      });
      return;
    }
    if (customGearType === "narcotics") {
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "narcotics",
        name: "",
        quantity: 1,
        uses: 0,
        addictionScore: 0,
        legality: "",
        bulk: 0,
        effect: "",
        cost: 0,
      });
      return;
    }
    addInventoryItem({
      id: crypto.randomUUID(),
      type: "hacker_gear",
      name: "",
      quantity: 1,
      systemTierAccess: 0,
      maxSoftwareTier: 0,
      tier: 0,
      bulk: 0,
      cost: 0,
      notes: "",
    });
  };

  const addSelectedWeapon = () => {
    if (!gearData || !weaponPickId) return;
    const entry =
      gearData.weapons.weapons.find((weapon) => weapon.id === weaponPickId) ??
      gearData.weapons.weapons.find((weapon) => weapon.name === weaponPickId);
    if (!entry) return;
    const purchaseCost = normalizeCost(entry.cost);
    if (!ensurePurchasable(purchaseCost, entry.name)) return;
    setGearActionError("");
    updateSheet({
      ...sheet,
      weapons: [
        ...(sheet.weapons ?? []),
        {
          id: entry.id ?? crypto.randomUUID(),
          name: entry.name,
          skillId: entry.skillId,
          useDC: entry.useDC,
          damage: entry.damage,
          range: entry.range,
          ammo: entry.ammo,
          bulk: entry.bulk,
          cost: entry.cost,
          req: entry.req,
          damageType: entry.damageType,
          keywords: entry.keywords,
        },
      ],
      credits: spendCreditsForPurchase(purchaseCost),
    });
  };

  const getWeaponAmmoCap = (weapon: CharacterSheet["weapons"][number]): number | undefined => {
    if (!gearData) return undefined;
    const fromCatalog =
      gearData.weapons.weapons.find((entry) => entry.id === weapon.id) ??
      gearData.weapons.weapons.find((entry) => entry.name === weapon.name);
    return typeof fromCatalog?.ammo === "number" ? fromCatalog.ammo : undefined;
  };

  const isMeleeWeapon = (weapon: CharacterSheet["weapons"][number]) =>
    String(weapon.skillId ?? "").toLowerCase().includes("melee");

  const isWeaponAmmoEditable = (weapon: CharacterSheet["weapons"][number]) => {
    const cap = getWeaponAmmoCap(weapon);
    if (typeof cap === "number" && cap > 0) return true;
    if (isMeleeWeapon(weapon)) return false;
    return true;
  };

  const updateWeapon = (index: number, next: Partial<CharacterSheet["weapons"][number]>) => {
    const nextWeapons = [...(sheet.weapons ?? [])];
    const current = nextWeapons[index];
    if (!current) return;
    const candidate = { ...current, ...next };
    const cap = getWeaponAmmoCap(candidate);
    if (!isWeaponAmmoEditable(candidate)) {
      candidate.ammo = undefined;
    } else if (typeof candidate.ammo === "number") {
      const max = typeof cap === "number" ? cap : Number.MAX_SAFE_INTEGER;
      candidate.ammo = Math.max(0, Math.min(max, candidate.ammo));
    }
    nextWeapons[index] = candidate;
    updateSheet({ ...sheet, weapons: nextWeapons });
  };

  const removeWeapon = (index: number, options?: { sell?: boolean }) => {
    const nextWeapons = [...(sheet.weapons ?? [])];
    const removed = nextWeapons[index];
    if (removed) {
      const key = weaponRowKey(removed, index);
      setWeaponExpanded((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setWeaponGameplayDrafts((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    nextWeapons.splice(index, 1);
    const sellValue = options?.sell && removed ? unitCost(removed.cost) : 0;
    updateSheet({ ...sheet, weapons: nextWeapons, credits: creditAfterSale(sellValue) });
  };

  const setInventoryGameplayEffects = (index: number, effects: string[]) => {
    const current = sheet.inventory?.[index];
    if (!current) return;
    updateInventoryItem(index, { gameplayEffects: effects });
  };

  const setWeaponGameplayEffects = (index: number, effects: string[]) => {
    const current = sheet.weapons?.[index];
    if (!current) return;
    updateWeapon(index, { gameplayEffects: effects });
  };

  const setEquippedArmourById = (id: string | undefined) => {
    const armours = armourCollection ?? [];
    const equipped = id ? armours.find((entry) => entry.id === id) : undefined;
    updateSheet({
      ...sheet,
      armours,
      equippedArmourId: equipped?.id,
      armour: equipped,
    });
  };

  const updateArmourById = (id: string | undefined, next: Partial<NonNullable<CharacterSheet["armour"]>>) => {
    if (!id) return;
    const armours = (armourCollection ?? []).map((entry) =>
      entry.id === id ? ({ ...entry, ...next }) : entry
    );
    const equipped = armours.find((entry) => entry.id === (sheet.equippedArmourId ?? id));
    updateSheet({
      ...sheet,
      armours,
      armour: equipped,
      equippedArmourId: equipped?.id,
    });
  };

  const removeArmourById = (id: string | undefined, options?: { sell?: boolean }) => {
    if (!id) return;
    const removed = (armourCollection ?? []).find((entry) => entry.id === id);
    const armours = (armourCollection ?? []).filter((entry) => entry.id !== id);
    const nextEquippedId = sheet.equippedArmourId === id ? armours[0]?.id : sheet.equippedArmourId;
    const equipped = armours.find((entry) => entry.id === nextEquippedId);
    const sellValue = options?.sell && removed ? unitCost(removed.cost) : 0;
    updateSheet({
      ...sheet,
      armours,
      equippedArmourId: equipped?.id,
      armour: equipped,
      credits: creditAfterSale(sellValue),
    });
  };

  const setArmourGameplayEffectsById = (id: string | undefined, effects: string[]) => {
    updateArmourById(id, { gameplayEffects: effects });
  };

  const reorderWeapons = (from: number, to: number) => {
    const current = sheet.weapons ?? [];
    if (from < 0 || to < 0 || from >= current.length || to >= current.length) return;
    updateSheet({ ...sheet, weapons: reorder(current, from, to) });
  };

  const isInteractiveDragTarget = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest("button, input, select, textarea, a, [data-no-drag='true']"));
  };

  const nudgeWeaponAmmo = (index: number, delta: number) => {
    const current = sheet.weapons?.[index];
    if (!current) return;
    if (!isWeaponAmmoEditable(current)) return;
    const cap = getWeaponAmmoCap(current);
    const max = typeof cap === "number" ? cap : Number.MAX_SAFE_INTEGER;
    updateWeapon(index, { ammo: Math.max(0, Math.min(max, (current.ammo ?? 0) + delta)) });
  };

  const isWeaponEquipped = (weapon: CharacterSheet["weapons"][number]) =>
    Boolean(weapon.keywordParams?.equipped);

  const isWeaponTwoHanded = (weapon: CharacterSheet["weapons"][number]) =>
    (weapon.keywords ?? []).some((keyword) => {
      const normalized = String(keyword).toLowerCase().replace(/[^a-z0-9]/g, "");
      return normalized === "twohanded";
    });

  const missingWeaponRequirements = (weapon: CharacterSheet["weapons"][number]) => {
    const req = String(weapon.req ?? "").trim();
    if (!req) return [] as string[];
    const matches = [...req.matchAll(/\b(PHYS|REF|SOC|MENT)\s*(\d+)\b/gi)];
    return matches
      .map((match) => {
        const key = String(match[1] ?? "").toLowerCase() as AttributeKey;
        const required = Number(match[2] ?? 0) || 0;
        const current = Number(sheet.attributes?.[key] ?? 0);
        if (current >= required) return "";
        return `${key.toUpperCase()} ${required}`;
      })
      .filter(Boolean);
  };

  const setWeaponEquipped = (index: number, equipped: boolean) => {
    const current = sheet.weapons?.[index];
    if (!current) return;
    const currentParams = { ...(current.keywordParams ?? {}) };
    if (equipped) currentParams.equipped = true;
    else delete currentParams.equipped;
    updateWeapon(index, { keywordParams: Object.keys(currentParams).length ? currentParams : undefined });
  };

  const toggleWeaponEquip = (index: number) => {
    const weapon = sheet.weapons?.[index];
    if (!weapon) return;
    if (isWeaponEquipped(weapon)) {
      setGearActionError("");
      setWeaponEquipped(index, false);
      return;
    }

    const missingReq = missingWeaponRequirements(weapon);
    if (missingReq.length) {
      setGearActionError(`You do not meet the requirements for this weapon: ${missingReq.join(", ")}.`);
      return;
    }

    const weapons = sheet.weapons ?? [];
    const equippedIndexes = weapons
      .map((entry, idx) => (isWeaponEquipped(entry) ? idx : -1))
      .filter((idx) => idx >= 0);
    const equippedTwoHanded = equippedIndexes.find((idx) => isWeaponTwoHanded(weapons[idx]));
    const targetTwoHanded = isWeaponTwoHanded(weapon);

    if (targetTwoHanded && equippedIndexes.length > 0) {
      setGearActionError("This weapon is two-handed and cannot be equipped with another weapon.");
      return;
    }
    if (!targetTwoHanded && equippedTwoHanded !== undefined) {
      setGearActionError("A two-handed weapon is already equipped. Unequip it before equipping another weapon.");
      return;
    }
    if (equippedIndexes.length >= 2) {
      setGearActionError("You may only have 2 weapons equipped at one time.");
      return;
    }

    setGearActionError("");
    setWeaponEquipped(index, true);
  };

  const reloadWeaponAmmo = (index: number) => {
    const weapon = sheet.weapons?.[index];
    if (!weapon || !gearData) return;
    if (!isWeaponAmmoEditable(weapon)) return;
    const fromCatalog =
      gearData.weapons.weapons.find((entry) => entry.id === weapon.id) ??
      gearData.weapons.weapons.find((entry) => entry.name === weapon.name);
    const cap = fromCatalog?.ammo;
    if (typeof cap === "number") {
      updateWeapon(index, { ammo: Math.max(0, cap) });
      return;
    }
    updateWeapon(index, { ammo: Math.max(0, weapon.ammo ?? 0) });
  };

  const equipArmour = () => {
    if (!gearData || !armourPickId) return;
    const entry =
      gearData.armour.armor.find((armor) => armor.id === armourPickId) ??
      gearData.armour.armor.find((armor) => armor.name === armourPickId);
    if (!entry) return;
    const purchaseCost = normalizeCost(entry.cost);
    if (!ensurePurchasable(purchaseCost, entry.name)) return;
    const candidate = {
      id: crypto.randomUUID(),
      name: entry.name,
      protection: entry.protection,
      durability: entry.durability
        ? { current: entry.durability, max: entry.durability }
        : undefined,
      bulk: entry.bulk,
      req: entry.req,
      cost: entry.cost,
      special: entry.special,
      keywords: entry.keywords,
    };
    const current = armourCollection ?? [];
    const armours = [...current, candidate];
    const equipped =
      (sheet.equippedArmourId ? armours.find((armor) => armor.id === sheet.equippedArmourId) : undefined) ??
      armours[0];
    setGearActionError("");
    updateSheet({
      ...sheet,
      armours,
      equippedArmourId: equipped?.id,
      armour: equipped,
      credits: spendCreditsForPurchase(purchaseCost),
    });
  };

  const applyBackground = (name: string) => {
    const entry = backgroundOptions.find((opt) => opt.name === name);
    if (!entry) return;
    const text = entry.description ? `${entry.name} — ${entry.description}` : entry.name;
    updateSheet({ ...sheet, background: text });
  };

  const rollBackground = async () => {
    if (!backgroundOptions.length) return;
    const outcome = await runDiceRoll({
      count: 1,
      sides: backgroundOptions.length,
      label: "Background",
    });
    if (!outcome) return;
    const index = ((outcome.rolls[0] ?? 1) - 1) % backgroundOptions.length;
    const entry = backgroundOptions[index];
    setBackgroundPick(entry.name);
    applyBackground(entry.name);
  };

  const applyMotivation = (name: string) => {
    if (!name) return;
    updateSheet({ ...sheet, motivation: name });
  };

  const rollMotivation = async () => {
    if (!motivationOptions.length) return;
    const firstResult = await runDiceRoll({
      count: 1,
      sides: motivationOptions.length,
      label: "Motivation",
    });
    if (!firstResult) return;
    const firstIndex = ((firstResult.rolls[0] ?? 1) - 1) % motivationOptions.length;
    const first = motivationOptions[firstIndex].name;
    let result = first;
    const twiceCheck = await runDiceRoll({ count: 1, sides: 12, label: "Roll Twice Check" });
    if (twiceCheck?.total === 12) {
      const secondResult = await runDiceRoll({
        count: 1,
        sides: motivationOptions.length,
        label: "Motivation (Second Roll)",
      });
      if (secondResult) {
        let secondIndex = ((secondResult.rolls[0] ?? 1) - 1) % motivationOptions.length;
        if (motivationOptions.length > 1 && secondIndex === firstIndex) {
          secondIndex = (secondIndex + 1) % motivationOptions.length;
        }
        const second = motivationOptions[secondIndex].name;
        result = `${first} + ${second}`;
      }
    }

    setMotivationPick(result);
    updateSheet((prev) => ({ ...prev, motivation: result }));
  };

  const rollStartingCredits = async () => {
    const outcome = await runDiceRoll({ count: 1, sides: 12, label: "Starting Money" });
    if (!outcome) return;
    const credits = outcome.total * 50 + 800;
    updateSheet((prev) => ({ ...prev, credits }));
  };

  const addFeat = () => {
    updateSheet({
      ...sheet,
      feats: [...(sheet.feats ?? []), { name: "", description: "", gameplayEffects: [] }],
    });
  };

  const updateFeat = (index: number, next: Partial<CharacterSheet["feats"][number]>) => {
    const feats = [...(sheet.feats ?? [])];
    const current = feats[index];
    if (!current) return;
    feats[index] = { ...current, ...next };
    updateSheet({ ...sheet, feats });
  };

  const removeFeat = (index: number) => {
    const feats = [...(sheet.feats ?? [])];
    feats.splice(index, 1);
    updateSheet({ ...sheet, feats });
  };

  const updateNanomancy = (next: Partial<NonNullable<CharacterSheet["nanomancy"]>>) => {
    const current = sheet.nanomancy ?? { primaryField: undefined, knownEffects: [], preferredND: 2 };
    const merged = { ...current, ...next };
    const sanitized = {
      primaryField: merged.primaryField,
      knownEffects: [...new Set((merged.knownEffects ?? []).filter(Boolean))],
      preferredND: clampInt(Number(merged.preferredND ?? 2), 0, 4),
    };
    updateSheet({ ...sheet, nanomancy: sanitized });
  };

  const nanomancyEffectMeta = (effect: NanomancyEffect) => {
    return `DC ${effect.dc === "9-nd" ? "9 - ND" : effect.dc === "counter" ? "counter roll" : effect.dc}, Range ${effect.range}, Stress ${effect.stressBase}${effect.stressPerAction ? ` + ${effect.stressPerAction}/action` : ""}, Actions ${effect.actionLabel}`;
  };

  const resolveNanomancyTarget = (effectId: string) => (nanomancyTargets[effectId] ?? "").trim();

  const deriveNanomancyStats = (effect: NanomancyEffect, config: NanomancyEffectConfig) => {
    const baseNd = clampInt(Number(sheet.nanomancy?.preferredND ?? 2), 0, 4);
    const rangeDelta = Math.max(0, toBandIndex(config.rangeBand) - toBandIndex(effect.range));
    const effectiveNd = Math.max(0, baseNd - rangeDelta);
    const actions = clampInt(config.actionsUsed, effect.actionMin, effect.actionMax);
    const stressCost = Math.max(0, effect.stressBase + effect.stressPerAction * actions);
    const dc = resolveNanomancyDC(effect.dc, effectiveNd, config.counterDc);
    const isOffField =
      !!sheet.nanomancy?.primaryField && sheet.nanomancy?.primaryField !== effect.field;
    const netDice = clampInt(nanomancyNetDice + (isOffField ? -1 : 0), -3, 3);
    return {
      baseNd,
      rangeDelta,
      effectiveNd,
      actions,
      stressCost,
      dc,
      isOffField,
      netDice,
    };
  };

  const resolveNanomancyUseSummary = (effect: NanomancyEffect, effectiveNd: number, actions: number) => {
    const halfNdUp = Math.ceil(effectiveNd / 2);
    switch (effect.id) {
      case "thermal-bloom":
        return `Burst of heat. Deal ${halfNdUp} damage within Very Near of the target location.`;
      case "absolute-zero":
        return `Remove heat. Deal ${2 * effectiveNd} damage within melee range of the target location.`;
      case "static-burst":
        return `Chain electricity. Deal ${effectiveNd} to first target and ${halfNdUp} to others; apply EMP ${effectiveNd}.`;
      case "nullify":
        return "Counter another Nanomantic Effect. DC equals the incoming Nanomancy roll.";
      case "regenerative-cloud":
        return `Area healing over rounds. Heal ${halfNdUp} light wounds each turn in area.`;
      case "knit-together":
        return `Heal ${1 + halfNdUp} light/moderate wounds (heavy on extreme success).`;
      case "exsanguinate":
        return `Give target Bleeding ${effectiveNd}.`;
      case "horrifying-hallucinations":
        return `Impose Blinded for ${effectiveNd} rounds; target gains stress each turn while affected.`;
      case "push-pull":
        return `Move object up to ${10 * effectiveNd} ft; collision deals ${effectiveNd} damage.`;
      case "crush":
        return `Deal ${1 + effectiveNd} damage (double if target is Immobile).`;
      case "hold":
        return `Impose Immobile for ${effectiveNd} rounds; target can check to break free.`;
      case "shrapnel":
        return `Deal ${1 + effectiveNd} damage in area; actions used ${actions} (extra actions increase effect range by bands).`;
      default:
        return effect.summary;
    }
  };

  const knownNanomancyEffects = useMemo(() => {
    const known = new Set(sheet.nanomancy?.knownEffects ?? []);
    return NANOMANCY_EFFECTS.filter((effect) => known.has(effect.id));
  }, [sheet.nanomancy?.knownEffects]);

  const availableNanomancyEffects = useMemo(() => {
    const known = new Set(sheet.nanomancy?.knownEffects ?? []);
    return NANOMANCY_EFFECTS.filter((effect) => !known.has(effect.id));
  }, [sheet.nanomancy?.knownEffects]);

  useEffect(() => {
    if (!nanomancyUnlocked) return;
    setNanomancyEffectsKnown((prev) => Math.max(prev, (sheet.nanomancy?.knownEffects ?? []).length || 2));
  }, [nanomancyUnlocked, sheet.nanomancy?.knownEffects]);

  useEffect(() => {
    if (!nanomancyAddOpen) return;
    if (availableNanomancyEffects.length <= 0) {
      setNanomancyAddEffectId("");
      return;
    }
    if (!availableNanomancyEffects.some((effect) => effect.id === nanomancyAddEffectId)) {
      setNanomancyAddEffectId(availableNanomancyEffects[0]?.id ?? "");
    }
  }, [nanomancyAddOpen, nanomancyAddEffectId, availableNanomancyEffects]);

  const getNanomancyConfig = (effect: NanomancyEffect): NanomancyEffectConfig => {
    const config = nanomancyConfigs[effect.id];
    return {
      rangeBand: (config?.rangeBand ?? effect.range) as RangeBand,
      actionsUsed: clampInt(Number(config?.actionsUsed ?? effect.actionMin), effect.actionMin, effect.actionMax),
      counterDc: Math.max(0, Math.trunc(Number(config?.counterDc ?? 0))),
    };
  };

  const patchNanomancyConfig = (effect: NanomancyEffect, patch: Partial<NanomancyEffectConfig>) => {
    const current = getNanomancyConfig(effect);
    setNanomancyConfigs((prev) => ({
      ...prev,
      [effect.id]: {
        rangeBand: (patch.rangeBand ?? current.rangeBand) as RangeBand,
        actionsUsed: clampInt(
          Number(patch.actionsUsed ?? current.actionsUsed),
          effect.actionMin,
          effect.actionMax
        ),
        counterDc: Math.max(0, Math.trunc(Number(patch.counterDc ?? current.counterDc))),
      },
    }));
  };

  const addKnownNanomancyEffect = (effectId: string) => {
    if (!effectId) return;
    const next = [...new Set([...(sheet.nanomancy?.knownEffects ?? []), effectId])];
    updateNanomancy({ knownEffects: next });
    setNanomancyAddOpen(false);
  };

  const removeKnownNanomancyEffect = (effectId: string) => {
    const next = (sheet.nanomancy?.knownEffects ?? []).filter((id) => id !== effectId);
    updateNanomancy({ knownEffects: next });
    setNanomancyExpanded((prev) => {
      const updated = { ...prev };
      delete updated[effectId];
      return updated;
    });
    setNanomancyTargets((prev) => {
      const updated = { ...prev };
      delete updated[effectId];
      return updated;
    });
    setNanomancyConfigs((prev) => {
      const updated = { ...prev };
      delete updated[effectId];
      return updated;
    });
    setNanomancyUseEffectId((prev) => (prev === effectId ? "" : prev));
  };

  const rollNanomancyEffect = (effectId: string) => {
    if (!nanomancyUnlocked) {
      setNanomancyRollResult("Nanomancy feat is required before this check can be rolled.");
      return;
    }
    const effect = NANOMANCY_EFFECTS.find((entry) => entry.id === effectId);
    if (!effect) {
      setNanomancyRollResult("Select a Nanomantic Effect.");
      return;
    }
    const config = getNanomancyConfig(effect);
    const { baseNd, rangeDelta, effectiveNd, stressCost, dc, isOffField, netDice } =
      deriveNanomancyStats(effect, config);
    const rollCount = 1 + Math.abs(netDice);
    const rolls = Array.from({ length: rollCount }, () => Math.floor(Math.random() * 12) + 1);
    const kept = netDice > 0 ? Math.max(...rolls) : netDice < 0 ? Math.min(...rolls) : rolls[0];
    const modifier = Number(sheet.attributes?.ment ?? 0) + Number(sheet.stress?.current ?? 0);
    const total = kept + modifier;
    const delta = total - dc;
    const currentStress = Number(sheet.stress?.current ?? 0);
    const projectedStress = currentStress + stressCost;
    const severeFailureStress = projectedStress + 1;
    let outcome = "";
    if (effectiveNd <= 0) {
      outcome = "Automatic failure (effective ND is 0).";
    } else if (delta >= 4) {
      outcome = "Extreme success.";
    } else if (delta >= 0) {
      outcome = "Success.";
    } else if (delta <= -4) {
      outcome = "Extreme failure.";
    } else {
      outcome = "Failure.";
    }

    const parts = [
      `${effect.name}: rolled ${kept} (raw ${rolls.join("/")}, net dice ${netDice}).`,
      `Total ${total} vs DC ${dc} -> ${outcome}`,
      `ND ${baseNd} with range attenuation ${rangeDelta} => effective ND ${effectiveNd}.`,
      `Stress cost: +${stressCost}.`,
    ];
    if (isOffField) {
      parts.push("Off-field cast: +1 penalty die applied.");
    }
    if (outcome === "Extreme failure.") {
      if (severeFailureStress > 4) {
        parts.push("Extreme failure rider: take 1 unmitigated damage (instead of the +1 stress).");
      } else {
        parts.push("Extreme failure rider: +1 extra stress.");
      }
    }
    if (currentStress >= 6) {
      parts.push("PTSD rule active: no fine control; effect must resolve at full listed magnitude/area.");
    }
    setNanomancyRollResult(parts.join(" "));
  };

  const getCookie = (name: string) => {
    const cookie = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name}=`));
    return cookie ? decodeURIComponent(cookie.split("=").slice(1).join("=")) : "";
  };

  const csrfHeader = (): Record<string, string> => {
    const token = getCookie("ws_csrf");
    return token ? { "X-CSRF-Token": token } : {};
  };

  const stripGameplayEffectsForCloud = (targetSheet: CharacterSheet): CharacterSheet => ({
    ...targetSheet,
    weapons: (targetSheet.weapons ?? []).map(({ gameplayEffects, ...weapon }) => weapon),
    armour: targetSheet.armour
      ? (({ gameplayEffects, ...armour }) => armour)(targetSheet.armour)
      : undefined,
    armours: (targetSheet.armours ?? []).map(({ gameplayEffects, ...armour }) => armour),
    inventory: (targetSheet.inventory ?? []).map((item) => {
      const { gameplayEffects, ...rest } = item as CharacterSheet["inventory"][number] & {
        gameplayEffects?: string[];
      };
      return rest as CharacterSheet["inventory"][number];
    }),
    feats: (targetSheet.feats ?? []).map(({ gameplayEffects, ...feat }) => feat),
  });

  const mergeGameplayEffectsFromLocal = (
    persistedSheet: CharacterSheet,
    localSheet: CharacterSheet
  ): CharacterSheet => {
    const weaponEffectsByKey = new Map<string, string[]>();
    (localSheet.weapons ?? []).forEach((weapon, index) => {
      if (!weapon.gameplayEffects?.length) return;
      const key = `${weapon.id ?? ""}|${weapon.name ?? ""}|${weapon.skillId ?? ""}|${index}`;
      weaponEffectsByKey.set(key, weapon.gameplayEffects);
    });
    const inventoryEffectsByKey = new Map<string, string[]>();
    (localSheet.inventory ?? []).forEach((item, index) => {
      if (!item.gameplayEffects?.length) return;
      const key = `${item.id ?? ""}|${item.type}|${item.name ?? ""}|${index}`;
      inventoryEffectsByKey.set(key, item.gameplayEffects);
    });
    const armourEffectsByKey = new Map<string, string[]>();
    (localSheet.armours ?? []).forEach((armour, index) => {
      if (!armour.gameplayEffects?.length) return;
      const key = `${armour.id ?? ""}|${armour.name ?? ""}|${index}`;
      armourEffectsByKey.set(key, armour.gameplayEffects);
    });
    const featEffectsByKey = new Map<string, string[]>();
    (localSheet.feats ?? []).forEach((feat, index) => {
      if (!feat.gameplayEffects?.length) return;
      const key = `${feat.name ?? ""}|${feat.description ?? ""}|${index}`;
      featEffectsByKey.set(key, feat.gameplayEffects);
    });

    return {
      ...persistedSheet,
      weapons: (persistedSheet.weapons ?? []).map((weapon, index) => {
        const key = `${weapon.id ?? ""}|${weapon.name ?? ""}|${weapon.skillId ?? ""}|${index}`;
        const gameplayEffects = weaponEffectsByKey.get(key);
        return gameplayEffects?.length ? { ...weapon, gameplayEffects } : weapon;
      }),
      armour: persistedSheet.armour
        ? {
            ...persistedSheet.armour,
            gameplayEffects: localSheet.armour?.gameplayEffects,
          }
        : persistedSheet.armour,
      armours: (persistedSheet.armours ?? []).map((armour, index) => {
        const key = `${armour.id ?? ""}|${armour.name ?? ""}|${index}`;
        const gameplayEffects = armourEffectsByKey.get(key);
        return gameplayEffects?.length ? { ...armour, gameplayEffects } : armour;
      }),
      inventory: (persistedSheet.inventory ?? []).map((item, index) => {
        const key = `${item.id ?? ""}|${item.type}|${item.name ?? ""}|${index}`;
        const gameplayEffects = inventoryEffectsByKey.get(key);
        return gameplayEffects?.length ? { ...item, gameplayEffects } : item;
      }),
      feats: (persistedSheet.feats ?? []).map((feat, index) => {
        const key = `${feat.name ?? ""}|${feat.description ?? ""}|${index}`;
        const gameplayEffects = featEffectsByKey.get(key);
        return gameplayEffects?.length ? { ...feat, gameplayEffects } : feat;
      }),
    };
  };

  const readLocalSaves = (): Record<string, CharacterSheet> => {
    return loadLocalSaves();
  };

  const writeLocalSaves = (next: Record<string, CharacterSheet>) => {
    saveLocalSaves(next);
  };

  const saveToLocalStorage = (targetSheet: CharacterSheet) => {
    const saves = readLocalSaves();
    saves[targetSheet.id] = targetSheet;
    writeLocalSaves(saves);
    saveLastSaved(targetSheet);
    saveDraft(targetSheet);
    setSaveStatus("saved locally");
    setSheet(targetSheet);
    setBaselineSheetJson(JSON.stringify(targetSheet));
  };

  /** Characters saved with "Save on this device", newest first, for the My Characters page. */
  const [localSaveList, setLocalSaveList] = useState<CharacterSheet[]>([]);
  const refreshLocalSaveList = () =>
    setLocalSaveList(
      Object.values(readLocalSaves()).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
    );
  useEffect(() => {
    if (page === "characters") refreshLocalSaveList();
  }, [page]);

  const deleteLocalSave = (entry: CharacterSheet) => {
    if (!window.confirm(`Delete "${entry.name || "Unnamed Character"}" from this device? This can't be undone.`)) return;
    const saves = readLocalSaves();
    delete saves[entry.id];
    writeLocalSaves(saves);
    refreshLocalSaveList();
  };

  const localSaveExists = (id: string) => {
    const saves = readLocalSaves();
    return Boolean(saves[id]);
  };

  const readCharacterVisibilityPreferences = (): Record<string, "private" | "public"> => {
    try {
      const raw = localStorage.getItem(CHARACTER_VISIBILITY_PREFS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, "private" | "public">;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  };

  const writeCharacterVisibilityPreference = (id: string, visibility: "private" | "public") => {
    const prefs = readCharacterVisibilityPreferences();
    prefs[id] = visibility;
    localStorage.setItem(CHARACTER_VISIBILITY_PREFS_KEY, JSON.stringify(prefs));
  };

  const readSavedCharacterGroups = (): string[] => {
    try {
      const raw = localStorage.getItem(CHARACTER_GROUPS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return normalizeCharacterTags(parsed.map((value) => String(value)));
    } catch {
      return [];
    }
  };

  const normalizeCharacterTag = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
  const normalizeCharacterTags = (value: string[] | undefined) =>
    Array.from(new Set((value ?? []).map((tag) => normalizeCharacterTag(String(tag))).filter(Boolean)));

  const checkCloudExists = async (id: string): Promise<boolean> => {
    try {
      await fetchCharacter(id);
      return true;
    } catch {
      return false;
    }
  };

  const navigate = (path: string) => {
    window.history.pushState({}, "", path);
    setPage(detectPage());
    if (path.startsWith("/character/")) {
      setViewId(path.replace("/character/", ""));
    }
  };

  const refreshCharacterList = async () => {
    const ownerUserId = activeSessionUserIdRef.current;
    if (!ownerUserId) return;
    setCharacterListLoading(true);
    setCharacterListError("");
    setCharacterSummaries([]);
    setCharacterSheetsById({});
    try {
      const summaries = await listCharacters();
      if (activeSessionUserIdRef.current !== ownerUserId) return;
      setCharacterSummaries(summaries);
      const summaryTags: Record<string, string[]> = {};
      summaries.forEach((entry) => {
        const tags = normalizeCharacterTags(entry.tags);
        if (tags.length > 0) summaryTags[entry.id] = tags;
      });
      setCharacterTagsById(summaryTags);
      setCharacterGroupFilter((current) => {
        if (current === "all") return "all";
        return Object.values(summaryTags).some((tags) => tags.includes(current)) ? current : "all";
      });
      const details = await Promise.all(
        summaries.map(async (entry) => {
          try {
            const full = await fetchCharacter(entry.id);
            return [entry.id, full] as const;
          } catch {
            return null;
          }
        })
      );
      if (activeSessionUserIdRef.current !== ownerUserId) return;
      const map: Record<string, CharacterSheet> = {};
      details.forEach((pair) => {
        if (!pair) return;
        map[pair[0]] = pair[1];
        const rawVisibility = (pair[1] as CharacterSheet & { visibility?: string }).visibility;
        if (rawVisibility === "private" || rawVisibility === "public") {
          writeCharacterVisibilityPreference(pair[0], rawVisibility);
        }
      });
      setCharacterSheetsById(map);
      const detailTags: Record<string, string[]> = {};
      Object.entries(map).forEach(([id, full]) => {
        const tags = normalizeCharacterTags(full.tags);
        if (tags.length > 0) detailTags[id] = tags;
      });
      setCharacterTagsById(detailTags);
      setCharacterGroupFilter((current) => {
        if (current === "all") return "all";
        return Object.values(detailTags).some((tags) => tags.includes(current)) ? current : "all";
      });
      setCustomCharacterGroups((current) => {
        const merged = normalizeCharacterTags([
          ...current,
          ...readSavedCharacterGroups(),
          ...Object.values(detailTags).flat(),
        ]);
        return merged;
      });
    } catch (err) {
      if (activeSessionUserIdRef.current !== ownerUserId) return;
      setCharacterListError(err instanceof Error ? err.message : "Failed to load characters");
    } finally {
      if (activeSessionUserIdRef.current === ownerUserId) {
        setCharacterListLoading(false);
      }
    }
  };

  const saveCharacterTags = async (characterId: string, tags: string[]): Promise<boolean> => {
    const nextTags = normalizeCharacterTags(tags);
    const current = characterSheetsById[characterId];
    if (!current) {
      setCharacterListError("Unable to update groups right now. Reload and try again.");
      return false;
    }

    setCharacterListError("");
    setCharacterTagsById((prev) => {
      if (nextTags.length === 0) {
        const { [characterId]: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, [characterId]: nextTags };
    });

    try {
      const result = await saveCharacter({ ...current, tags: nextTags }, { useOptimisticLock: false });
      if (!result.ok) {
        if (result.error === "conflict" && result.conflict) {
          const conflict = result.conflict;
          const conflictTags = normalizeCharacterTags(conflict.tags);
          setCharacterSheetsById((prev) => ({ ...prev, [characterId]: conflict }));
          setCharacterSummaries((prev) =>
            prev.map((row) =>
              row.id === characterId ? { ...row, updatedAt: conflict.updatedAt || row.updatedAt } : row
            )
          );
          setCharacterTagsById((prev) => {
            if (conflictTags.length === 0) {
              const { [characterId]: _removed, ...rest } = prev;
              return rest;
            }
            return { ...prev, [characterId]: conflictTags };
          });
          setCharacterListError("Character changed elsewhere. Groups were refreshed to latest.");
          return false;
        }
        setCharacterListError("Failed to update groups.");
        await refreshCharacterList();
        return false;
      }

      const persistedTags = normalizeCharacterTags(result.sheet.tags);
      setCharacterSheetsById((prev) => ({ ...prev, [characterId]: result.sheet }));
      setCharacterSummaries((prev) =>
        prev.map((row) =>
          row.id === characterId
            ? {
                ...row,
                updatedAt: result.sheet.updatedAt || row.updatedAt,
                tags: persistedTags,
              }
            : row
        )
      );
      setCharacterTagsById((prev) => {
        if (persistedTags.length === 0) {
          const { [characterId]: _removed, ...rest } = prev;
          return rest;
        }
        return { ...prev, [characterId]: persistedTags };
      });
      setCustomCharacterGroups((current) =>
        normalizeCharacterTags([...current, ...persistedTags])
      );
      return true;
    } catch {
      setCharacterListError("Failed to update groups.");
      await refreshCharacterList();
      return false;
    }
  };

  const addCharacterGroup = () => {
    const normalized = normalizeCharacterTag(characterGroupDraft);
    if (!normalized) return;
    if (normalized === "ungrouped") {
      setCharacterListError("Ungrouped is a reserved group name.");
      return;
    }
    setCustomCharacterGroups((current) => normalizeCharacterTags([...current, normalized]));
    setCharacterListViewMode("grouped");
    syncCharacterViewModeQuery("grouped");
    setCharacterGroupFilter("all");
    setCharacterGroupDraft("");
  };

  const reorderCharacterGroups = (fromGroup: string, toGroup: string) => {
    if (!fromGroup || !toGroup || fromGroup === toGroup) return;
    const order = [...availableCharacterGroups];
    const fromIndex = order.indexOf(fromGroup);
    const toIndex = order.indexOf(toGroup);
    if (fromIndex < 0 || toIndex < 0) return;
    const [moved] = order.splice(fromIndex, 1);
    order.splice(toIndex, 0, moved);
    setCustomCharacterGroups(order);
  };

  const assignCharacterToGroup = (characterId: string, group: string) => {
    const normalizedGroup = normalizeCharacterTag(group);
    if (!normalizedGroup) return;
    const current = characterTagsById[characterId] ?? [];
    if (current.length === 1 && current[0] === normalizedGroup) return;
    setCustomCharacterGroups((saved) => normalizeCharacterTags([...saved, normalizedGroup]));
    void saveCharacterTags(characterId, [normalizedGroup]);
  };

  const removeAllCharacterGroups = (characterId: string) => {
    void saveCharacterTags(characterId, []);
  };

  const handleGroupDrop = (event: React.DragEvent<HTMLDivElement>, group: string) => {
    event.preventDefault();
    const characterId = event.dataTransfer.getData("text/character-id") || draggedCharacterId;
    setDraggedCharacterId(null);
    if (!characterId) return;
    assignCharacterToGroup(characterId, group);
  };

  const handleUngroupedDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const characterId = event.dataTransfer.getData("text/character-id") || draggedCharacterId;
    setDraggedCharacterId(null);
    if (!characterId) return;
    removeAllCharacterGroups(characterId);
  };

  const confirmRemoveGroup = async () => {
    if (!groupRemovalTarget) return;
    if (groupRemovalTarget === "ungrouped") return;
    setGroupRemovalBusy(true);
    setCharacterListError("");
    const target = groupRemovalTarget;
    try {
      const affectedCharacterIds = characterSummaries
        .map((entry) => entry.id)
        .filter((id) => (characterTagsById[id] ?? []).includes(target));
      for (const id of affectedCharacterIds) {
        const current = characterTagsById[id] ?? [];
        const ok = await saveCharacterTags(id, current.filter((group) => group !== target));
        if (!ok) {
          setGroupRemovalBusy(false);
          return;
        }
      }
      setCustomCharacterGroups((current) => current.filter((group) => group !== target));
      setCharacterGroupFilter((current) => (current === target ? "all" : current));
      setGroupRemovalTarget(null);
    } finally {
      setGroupRemovalBusy(false);
    }
  };

  const applyEditorAction = async (action: EditorAction) => {
    if (action.type === "local") {
      const local = readLocalSaves()[action.id];
      if (!local) {
        setSaveError("That local save no longer exists.");
        return;
      }
      setSheet(local);
      setBaselineSheetJson(JSON.stringify(local));
      setStep("origin");
      navigate("/");
      return;
    }
    if (action.type === "add") {
      const blank = createBlankCharacter();
      setSheet(blank);
      setBaselineSheetJson(JSON.stringify(blank));
      setStep("origin");
      navigate("/");
      return;
    }
    try {
      const loaded = await fetchCharacter(action.id);
      rememberCloudRevision(loaded.id, loaded.updatedAt);
      setSheet(loaded);
      setBaselineSheetJson(JSON.stringify(loaded));
      setStep("origin");
      navigate("/");
    } catch {
      setSaveError("Failed to load character for edit.");
    }
  };

  const beginEditorAction = (action: EditorAction) => {
    if (isDirty) {
      setPendingEditorAction(action);
      setUnsavedPromptOpen(true);
      return;
    }
    void applyEditorAction(action);
  };

  const toggleSort = (key: CharacterSortKey) => {
    if (characterSortKey === key) {
      setCharacterSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      return;
    }
    setCharacterSortKey(key);
    setCharacterSortDirection("asc");
  };

  const sortHeaderLabel = (label: string, key: CharacterSortKey) => {
    if (characterSortKey !== key) return label;
    return `${label} ${characterSortDirection === "asc" ? "▲" : "▼"}`;
  };

  const saveSettings = () => {
    localStorage.setItem("ws_pref_visibility", settingsVisibilityDefault);
    localStorage.setItem("ws_pref_landing", settingsLandingPage);
    setSaveVisibility(settingsVisibilityDefault);
    setSettingsStatus("saved");
    window.setTimeout(() => setSettingsStatus(""), 1500);
  };

  const handleAuth = async () => {
    setAuthError("");
    setAuthLoading(true);
    try {
      const result = await authActionViaPlatformClient(
        authMode as "signup" | "login",
        authEmail,
        authPassword,
        apiBase
      );
      const payload = result.payload as { user?: AuthUser; error?: string };
      if (!result.ok || payload.error) {
        setAuthError(payload.error || "auth_failed");
      } else {
        const postLoginAction = authPostLoginAction;
        setUser(payload.user ?? null);
        setAuthEmail("");
        setAuthPassword("");
        localStorage.setItem("ws_auth_session", JSON.stringify({ user: payload.user ?? null }));
        localStorage.setItem("ws_auth_session_at", String(Date.now()));
        setAuthDialogOpen(false);
        if (postLoginAction === "save") {
          setSaveMenuOpen(true);
        } else if (settingsLandingPage === "characters" && page === "builder") {
          navigate("/characters");
        }
        setAuthPostLoginAction("none");
      }
    } catch {
      setAuthError("auth_failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    setAuthError("");
    try {
      const token = csrfHeader()["X-CSRF-Token"];
      const ok = await logoutViaPlatformClient(apiBase, token);
      if (ok) {
        setUser(null);
        setCharacterSummaries([]);
        setCharacterSheetsById({});
        setCharacterTagsById({});
        setCharacterGroupFilter("all");
        setDraggedCharacterId(null);
        setCharacterListError("");
        localStorage.removeItem("ws_auth_session");
        localStorage.removeItem("ws_auth_session_at");
        if (page !== "builder") {
          navigate("/");
        }
      }
    } catch {
      setAuthError("logout_failed");
    }
  };

  const handlePasswordRequest = async () => {
    setAuthError("");
    setAuthLoading(true);
    try {
      const result = await passwordRequestViaPlatformClient(resetEmail, apiBase);
      const payload = result.payload as { ok?: boolean; error?: string };
      if (!result.ok || payload.error) {
        setAuthError(payload.error || "reset_request_failed");
      } else {
        setAuthError("reset_email_sent");
      }
    } catch {
      setAuthError("reset_request_failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const toggleCharacterVisibility = async (entry: {
    id: string;
    visibility?: "private" | "public";
    name: string;
  }) => {
    const currentVisibility = entry.visibility === "public" ? "public" : "private";
    const nextVisibility = currentVisibility === "public" ? "private" : "public";
    const current = characterSheetsById[entry.id];
    if (!current) {
      setCharacterListError("Unable to update visibility right now. Reload and try again.");
      return;
    }
    setCharacterListError("");
    setCharacterVisibilitySavingId(entry.id);
    try {
      const result = await saveCharacter(current, {
        visibility: nextVisibility,
        useOptimisticLock: false,
      });
      if (!result.ok) {
        if (result.error === "conflict" && result.conflict) {
          const conflict = result.conflict;
          setCharacterSheetsById((prev) => ({ ...prev, [entry.id]: conflict }));
          setCharacterSummaries((prev) =>
            prev.map((row) =>
              row.id === entry.id
                ? {
                    ...row,
                    updatedAt: conflict.updatedAt || row.updatedAt,
                    visibility: nextVisibility,
                  }
                : row
            )
          );
          setCharacterListError("Character changed elsewhere. Visibility updated using latest version.");
        } else {
          setCharacterListError("Failed to update visibility.");
        }
        return;
      }
      setCharacterSheetsById((prev) => ({ ...prev, [entry.id]: result.sheet }));
      setCharacterSummaries((prev) =>
        prev.map((row) =>
          row.id === entry.id
            ? {
                ...row,
                updatedAt: result.sheet.updatedAt || row.updatedAt,
                visibility: nextVisibility,
              }
            : row
        )
      );
      writeCharacterVisibilityPreference(entry.id, nextVisibility);
    } catch {
      setCharacterListError("Failed to update visibility.");
    } finally {
      setCharacterVisibilitySavingId((currentId) => (currentId === entry.id ? null : currentId));
    }
  };

  const handlePasswordReset = async () => {
    if (!resetToken) return;
    setAuthError("");
    setAuthLoading(true);
    try {
      const result = await passwordResetViaPlatformClient(
        resetToken,
        resetPassword,
        apiBase
      );
      const payload = result.payload as { ok?: boolean; error?: string };
      if (!result.ok || payload.error) {
        setAuthError(payload.error || "reset_failed");
      } else {
        setAuthError("password_reset_ok");
        setResetToken("");
        setResetPassword("");
      }
    } catch {
      setAuthError("reset_failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCloudSave = async (opts?: { redirect?: boolean; force?: boolean }): Promise<boolean> => {
    setSaveStatus("saving...");
    setSaveError("");
    setConflictSheet(null);
    setValidationErrors([]);
    const safeSkills =
      sheet.skills && !Array.isArray(sheet.skills)
        ? Object.fromEntries(Object.entries(sheet.skills))
        : {};
    const normalized: CharacterSheet = {
      ...sheet,
      skills: safeSkills,
      attributes: sheet.attributes ?? { phys: 0, ref: 0, soc: 0, ment: 0 },
      stress: sheet.stress ?? { current: 0, cuf: 0, cufLoss: 0 },
      wounds: sheet.wounds ?? { light: 0, moderate: 0, heavy: 0 },
      weapons: sheet.weapons ?? [],
      inventory: sheet.inventory ?? [],
      nanomancy: sheet.nanomancy
        ? {
            primaryField: sheet.nanomancy.primaryField,
            knownEffects: [...new Set(sheet.nanomancy.knownEffects ?? [])],
            preferredND: clampInt(Number(sheet.nanomancy.preferredND ?? 2), 0, 4),
          }
        : undefined,
    };
    const persistedPayload = stripGameplayEffectsForCloud(normalized);
    const validation = validateCharacterRecordV1(persistedPayload);
    if (!validation.ok) {
      setSaveStatus("invalid");
      setSaveError("Validation failed. See details below.");
      setValidationErrors(validation.errors);
      return false;
    }
    const id = saveNew ? crypto.randomUUID() : sheet.id;
    try {
      const result = await saveCharacter(
        { ...persistedPayload, id },
        {
          visibility: saveVisibility,
          create: saveNew,
          fallbackToCreate: !saveNew,
          useOptimisticLock: !saveNew,
          force: opts?.force,
        }
      );
      if (!result.ok) {
        if (result.error === "conflict") {
          setSaveStatus("conflict");
          setSaveError("This character was saved somewhere else since you opened it.");
          setConflictSheet(result.conflict ?? null);
          return false;
        }
        setSaveStatus("failed");
        setSaveError(describeCharacterSaveError(result));
        return false;
      }
      const saved = mergeGameplayEffectsFromLocal(result.sheet, normalized);
      rememberCloudRevision(saved.id, result.sheet.updatedAt);
      writeCharacterVisibilityPreference(saved.id, saveVisibility);
      // Keep edits made while the save was in flight: they stay unsaved (dirty).
      const sentSheet = sheet;
      setSheet((prev) => (prev === sentSheet ? saved : { ...prev, id: saved.id, createdAt: saved.createdAt }));
      saveLastSaved(saved);
      setBaselineSheetJson(JSON.stringify(saved));
      setSaveStatus("saved");
      if (opts?.redirect !== false) {
        window.location.href = `${window.location.origin}/character/${saved.id}`;
      }
      return true;
    } catch (err) {
      setSaveStatus("failed");
      setSaveError(err instanceof Error ? err.message : "Save failed");
      return false;
    }
  };

  const openSaveMenu = async () => {
    await fetchSession(true);
    setSaveError("");
    setAuthError("");
    setSaveMenuOpen(true);
  };

  const openSaveOptions = async (target: SaveTarget) => {
    setSaveTarget(target);
    setSaveNew(false);
    if (target === "cloud") {
      const exists = await checkCloudExists(sheet.id);
      setSaveExistingRecord(exists);
      setSaveNewAvailable(exists);
      const perCharacterVisibility = readCharacterVisibilityPreferences()[sheet.id];
      setSaveVisibility(perCharacterVisibility ?? settingsVisibilityDefault);
    } else {
      const exists = localSaveExists(sheet.id);
      setSaveExistingRecord(exists);
      setSaveNewAvailable(exists);
    }
    setSaveMenuOpen(false);
    setSaveOptionsOpen(true);
  };

  const executeSave = async () => {
    setDeriveManualTick((tick) => tick + 1);
    if (saveTarget === "cloud") {
      const creatingNew = saveNew || !saveExistingRecord;
      if (creatingNew) {
        try {
          const count = (await listCharacters()).length;
          if (count >= characterLimit) {
            setSaveError(`Character limit reached (${characterLimit}). Delete one before creating a new copy.`);
            return;
          }
        } catch {
          setSaveError("Unable to verify character limit right now.");
          return;
        }
      }
      const continueAction = pendingEditorAction;
      const ok = await handleCloudSave({ redirect: !continueAction });
      if (ok) {
        setSaveOptionsOpen(false);
        setSaveMenuOpen(false);
        if (continueAction) {
          setPendingEditorAction(null);
          await applyEditorAction(continueAction);
        }
      }
      return;
    }
    if (saveNew || !saveExistingRecord) {
      const used = Object.keys(readLocalSaves()).length;
      if (used >= characterLimit) {
        setSaveError(`Character limit reached (${characterLimit}). Delete one under My Characters → Saved on this device, then try again.`);
        return;
      }
    }
    const targetSheet = saveNew
      ? {
          ...sheet,
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }
      : { ...sheet };
    saveToLocalStorage(targetSheet);
    setSaveOptionsOpen(false);
    setSaveMenuOpen(false);
    if (pendingEditorAction) {
      const continueAction = pendingEditorAction;
      setPendingEditorAction(null);
      await applyEditorAction(continueAction);
    }
  };

  const resetToLastSaved = async () => {
    const ok = window.confirm("Are you sure? All unsaved changes will be lost.");
    if (!ok) return;
    try {
      const saves = readLocalSaves();
      const localMatch = saves[sheet.id];
      if (localMatch) {
        setSheet(localMatch);
        setBaselineSheetJson(JSON.stringify(localMatch));
        setSaveStatus("reset to local saved copy");
        setStep("origin");
        return;
      }
      const lastSaved = loadLastSaved();
      if (lastSaved) {
        setSheet(lastSaved);
        setBaselineSheetJson(JSON.stringify(lastSaved));
        setSaveStatus("reset to last saved copy");
        setStep("origin");
        return;
      }
      if (user) {
        const remote = await fetchCharacter(sheet.id);
        rememberCloudRevision(remote.id, remote.updatedAt);
        setSheet(remote);
        setBaselineSheetJson(JSON.stringify(remote));
        saveLastSaved(remote);
        setSaveStatus("reset to cloud saved copy");
        setStep("origin");
        return;
      }
    } catch {
      // ignore parse errors and reset to blank
    }
    const blank = createBlankCharacter();
    setSheet(blank);
    setBaselineSheetJson(JSON.stringify(blank));
    setSaveStatus("reset to blank sheet");
    setStep("origin");
  };

  const handleImportDrop = async (file: File | null) => {
    if (!file) return;
    await handleImport(file);
    setImportDialogOpen(false);
    setImportDragActive(false);
  };

  const handleViewLoad = async (id: string) => {
    if (!id) return;
    try {
      const data = await fetchCharacter(id);
      setViewSheet(data);
    } catch {
      setViewError("Unable to load character.");
    }
  };

  useEffect(() => {
    if (viewId) void handleViewLoad(viewId);
  }, [viewId]);

  useEffect(() => {
    if (page !== "view" || !viewId || !user) {
      setViewOwnedByUser(false);
      return;
    }
    let active = true;
    const checkOwnership = async () => {
      try {
        const summaries = await listCharacters();
        if (!active) return;
        setViewOwnedByUser(summaries.some((entry) => entry.id === viewId));
      } catch {
        if (!active) return;
        setViewOwnedByUser(false);
      }
    };
    void checkOwnership();
    return () => {
      active = false;
    };
  }, [page, user, viewId]);

  useEffect(() => {
    activeSessionUserIdRef.current = user?.id ?? null;
  }, [user]);

  useEffect(() => {
    const nextUserId = user?.id ?? null;
    const previousUserId = previousCharacterListUserIdRef.current;
    previousCharacterListUserIdRef.current = nextUserId;
    if (previousUserId === nextUserId) return;
    setCharacterSummaries([]);
    setCharacterSheetsById({});
    setCharacterTagsById({});
    setCharacterGroupFilter("all");
    setDraggedCharacterId(null);
    setCharacterListError("");
    setCharacterListLoading(false);
  }, [user]);

  useEffect(() => {
    if (page === "characters" && user) {
      void refreshCharacterList();
    }
  }, [page, user]);

  useEffect(() => {
    const previousUser = previousUserRef.current;
    const loggedOut = Boolean(previousUser) && !user;
    previousUserRef.current = user;

    if (!loggedOut || page !== "builder") return;

    const saves = readLocalSaves();
    const explicitLocal = saves[sheet.id];
    if (explicitLocal) {
      setSheet(explicitLocal);
      setBaselineSheetJson(JSON.stringify(explicitLocal));
      setStep("origin");
      saveDraft(explicitLocal);
      setSaveStatus("signed out; loaded explicit local save");
      return;
    }

    const blank = createBlankCharacter();
    setSheet(blank);
    setBaselineSheetJson(JSON.stringify(blank));
    setStep("origin");
    clearDraft();
    setSaveStatus("signed out; unsaved cloud draft removed");
  }, [user, page, sheet.id]);

  useEffect(() => {
    // Public pages: builder + character view.
    // Protected pages: characters + settings.
    if (!sessionChecked) return;
    if (user) return;
    if (page === "settings") {
      navigate("/");
    }
  }, [page, sessionChecked, user]);

  const activeMenuPage = page === "view" ? "builder" : page;
  const normalizeHost = (host: string) => host.toLowerCase().replace(/^www\./, "");
  const normalizePath = (path: string) => {
    const trimmed = path.replace(/\/+$/, "");
    return trimmed || "/";
  };
  const isSharedNavActive = (item: SharedNavItem) => {
    const currentHost = normalizeHost(window.location.hostname || "");
    const currentPath = normalizePath(window.location.pathname || "/");
    const currentHash = window.location.hash || "";
    const hosts = (item.hosts ?? []).map(normalizeHost);
    if (hosts.length && !hosts.includes(currentHost)) return false;
    if (item.id === "builder" && hosts.includes(currentHost)) return true;
    if (item.path && normalizePath(item.path) !== currentPath) return false;
    if (item.hash) return item.hash === currentHash;
    return Boolean(hosts.length && hosts.includes(currentHost));
  };
  const resolveWeaponKeywordTooltip = useCallback(
    (keywordRaw: string) => {
      const keyword = String(keywordRaw ?? "").trim();
      if (!keyword) return "";
      const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();
      const exactByName = Object.entries(weaponKeywordTooltips).find(
        ([name]) => normalize(name) === normalize(keyword)
      );
      if (exactByName?.[1]) return exactByName[1];

      const escapeRegex = (value: string) => value.replace(/[.*+?^()|[\]\\]/g, "\\$&");
      const entries = Object.entries(weaponKeywordTooltips);
      for (const [template, description] of entries) {
        if (!template.includes("X")) continue;
        const pattern = new RegExp(`^${escapeRegex(template).replace(/X/g, "(.+?)")}$`, "i");
        const match = keyword.match(pattern);
        if (!match) continue;
        const replacementValue = match[1]?.trim();
        return replacementValue ? description.replace(/X/g, replacementValue) : description;
      }
      return keyword;
    },
    [weaponKeywordTooltips]
  );

  const renderAccountMenu = (builderControls = false) => {
    const builderIsActive = activeMenuPage === "builder";
    const builderLabelClass = builderIsActive ? "primary" : "ghost";
    const canEditViewedCharacter = !builderControls && page === "view" && Boolean(viewId) && viewOwnedByUser;
    const builderLabel = builderControls ? "Character Builder" : canEditViewedCharacter ? "Edit" : "Continue Building";
    const handleBuilderAction = () => {
      if (canEditViewedCharacter && viewId) {
        beginEditorAction({
          type: "edit",
          id: viewId,
          name: viewSheet?.name || "Unnamed Character",
        });
        return;
      }
      navigate("/");
    };

    const bestiaryMenuButton = (
      <button
        className={activeMenuPage === "bestiary" ? "primary account-menu-item" : "ghost account-menu-item"}
        onClick={() => navigate(BESTIARY_PATH)}
      >
        Bestiary
      </button>
    );

    if (!user) {
      return (
        <div className="account-block">
          <div className="account-links">
            <button className={builderLabelClass} onClick={handleBuilderAction}>
              {builderLabel}
            </button>
            <button
              className="ghost"
              onClick={() => {
                setAuthPostLoginAction("none");
                setAuthDialogOpen(true);
              }}
            >
              Log in / Sign up
            </button>
            <button
              className={activeMenuPage === "characters" ? "primary account-menu-item" : "ghost account-menu-item"}
              onClick={() => navigate("/characters")}
            >
              My Characters
            </button>
            {bestiaryMenuButton}
          </div>
        </div>
      );
    }

    return (
      <div className="account-block">
        <div className="account-links">
          <button className={builderLabelClass} onClick={handleBuilderAction}>
            {builderLabel}
          </button>
          <button
            className={activeMenuPage === "characters" ? "primary account-menu-item" : "ghost account-menu-item"}
            onClick={() => {
              navigate("/characters");
            }}
          >
            My Characters
          </button>
          {bestiaryMenuButton}
          <button
            className={activeMenuPage === "settings" ? "primary account-menu-item" : "ghost account-menu-item"}
            onClick={() => {
              navigate("/settings");
            }}
          >
            Settings
          </button>
          <button className="ghost danger account-menu-item" onClick={() => void handleLogout()}>
            Log out
          </button>
        </div>
      </div>
    );
  };
  const renderHeader = (title: string, subtitle?: string, builderControls = false) => (
    <header className="header cut-corner-padded">
      <nav className="shared-nav-strip" aria-label="Whisperspace navigation">
        {sharedNavItems.map((item) => (
          <a
            key={item.id}
            href={item.href}
            className={`shared-nav-link${item.cta ? " cta" : ""}${isSharedNavActive(item) ? " active" : ""}`}
          >
            {item.label}
          </a>
        ))}
      </nav>
      <div className="eyebrow">Whisperspace</div>
      <div className="header-row">
        <div className="header-title-stack">
          <h1>{title}</h1>
          {subtitle ? <p className="status">{subtitle}</p> : null}
          {builderControls ? (
            <div className="builder-title-actions">
              <button className="primary" onClick={() => void openSaveMenu()}>
                Save
              </button>
              <button className="ghost" onClick={openRandomWizard}>
                Random
              </button>
              <button className="ghost" onClick={() => setImportDialogOpen(true)}>
                Import
              </button>
              <button className="ghost danger" onClick={() => void resetToLastSaved()}>
                Reset
              </button>
            </div>
          ) : null}
        </div>
        <div className="auth-chip">{renderAccountMenu(builderControls)}</div>
      </div>
      {builderControls && importError ? <p className="error">{importError}</p> : null}
      {builderControls && saveStatus ? <p className="muted">Save: {saveStatus}</p> : null}
      {builderControls && validationErrors.length > 0 ? (
        <div className="validation">
          <p className="error">Validation errors:</p>
          <ul>
            {validationErrors.map((err, idx) => (
              <li key={`${err}-${idx}`}>{err}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {builderControls && conflictSheet ? (
        <div className="conflict">
          <p className="error">Conflict detected. Remote version is newer.</p>
          <div className="inline">
            <button
              className="ghost"
              onClick={() => {
                rememberCloudRevision(conflictSheet.id, conflictSheet.updatedAt);
                setSheet(conflictSheet);
                setBaselineSheetJson(JSON.stringify(conflictSheet));
                setConflictSheet(null);
                setSaveError("");
                setSaveStatus("loaded the saved copy");
                setStep("review");
              }}
            >
              Load Remote
            </button>
            <button
              className="ghost danger"
              onClick={() => {
                if (window.confirm("Replace the saved copy with your version? Changes saved elsewhere will be lost.")) {
                  void handleCloudSave({ force: true, redirect: false });
                }
              }}
            >
              Overwrite Remote
            </button>
          </div>
        </div>
      ) : null}
    </header>
  );

  const renderFooter = () => (
    <footer className="footer">
      <div className="footer-info">
        {rulesCacheNote ? <span className="muted">{rulesCacheNote}</span> : null}
        {rulesVersion || rulesFetchedAt ? (
          <span className="muted">
            {rulesVersion ? `Rules version: ${rulesVersion}` : "Rules version: unknown"}
            {rulesFetchedAt ? ` · Cached: ${new Date(rulesFetchedAt).toLocaleString()}` : ""}
          </span>
        ) : null}
      </div>
    </footer>
  );

  const filteredInventoryRows = useMemo(() => {
    const q = gearSearch.trim().toLowerCase();
    return (sheet.inventory ?? [])
      .map((gear, index) => ({ gear, index }))
      .filter(({ gear }) => {
        if (!q) return true;
        return `${gear.name ?? ""} ${gear.type}`.toLowerCase().includes(q);
      });
  }, [sheet.inventory, gearSearch]);

  const filteredWeaponRows = useMemo(() => {
    const q = weaponSearch.trim().toLowerCase();
    return (sheet.weapons ?? [])
      .map((weapon, index) => ({ weapon, index }))
      .filter(({ weapon }) => {
        if (!q) return true;
        const skill = skillLabelById[weapon.skillId ?? ""] ?? weapon.skillId ?? "";
        return `${weapon.name ?? ""} ${skill}`.toLowerCase().includes(q);
      });
  }, [sheet.weapons, weaponSearch, skillLabelById]);

  const filteredArmourRows = useMemo(() => {
    const q = armourSearch.trim().toLowerCase();
    return armourCollection
      .map((armor, index) => ({ armor, index, key: `${armor.id ?? "armour"}-${index}` }))
      .filter(({ armor }) => {
        if (!q) return true;
        return `${armor.name ?? ""}`.toLowerCase().includes(q);
      });
  }, [armourCollection, armourSearch]);

  const categoryTargetOptions = (category: GameplayCategory) => {
    if (category === "attribute") return gameplayTargets.attribute;
    if (category === "inherent_skill") return gameplayTargets.inherent_skill;
    if (category === "learning_focus_skill") return gameplayTargets.learning_focus_skill;
    return gameplayTargets.other;
  };

  const defaultDraft = (open = false, category: GameplayCategory = "attribute") => {
    const first = categoryTargetOptions(category)[0]?.key ?? "";
    return { open, category, target: first, amount: 0 };
  };

  const renderGameplayTags = (
    effects: string[] | undefined,
    onRemove: (effectIndex: number) => void
  ) => {
    if (!effects?.length) return null;
    return (
      <div className="gameplay-tags">
        {effects.map((effect, effectIndex) => {
          const parsed = parseGameplayEffect(effect);
          const tone = parsed.amount < 0 ? "penalty" : parsed.amount > 0 ? "bonus" : "neutral";
          return (
            <span key={`${effect}-${effectIndex}`} className={`gameplay-tag ${tone}`}>
              {gameplayLabel(parsed.target)} {parsed.amount >= 0 ? `+${parsed.amount}` : parsed.amount}
              <button
                data-no-expand="true"
                className="gameplay-tag-remove"
                onClick={() => onRemove(effectIndex)}
                aria-label="Remove gameplay effect"
              >
                x
              </button>
            </span>
          );
        })}
      </div>
    );
  };

  const renderSkillPips = (rank: number) => {
    const max = MAX_RANK_INHERENT;
    const clamped = Math.max(0, Math.min(max, rank));
    return (
      <div className="skill-pips" aria-label={`Skill rank ${clamped} of ${max}`}>
        {Array.from({ length: max }).map((_, idx) => (
          <span key={idx} className={`skill-pip ${idx < clamped ? "filled" : ""}`} />
        ))}
      </div>
    );
  };

  // A pending "open another character" only lives while the prompt or save dialogs are up:
  // backing out of them cancels it, so a later ordinary save doesn't jump to that character.
  useEffect(() => {
    if (!unsavedPromptOpen && !saveMenuOpen && !saveOptionsOpen && !authDialogOpen) setPendingEditorAction(null);
  }, [unsavedPromptOpen, saveMenuOpen, saveOptionsOpen, authDialogOpen]);

  /** Asked before leaving a character with unsaved changes for another one (or a new one). */
  const closeUnsavedPrompt = () => {
    setUnsavedPromptOpen(false);
    setPendingEditorAction(null);
  };
  const renderUnsavedPrompt = () =>
    unsavedPromptOpen ? (
      <div
        className="modal"
        onPointerDown={handleModalBackdropPointerDown}
        onPointerUp={(event) => handleModalBackdropPointerUp(event, closeUnsavedPrompt)}
        onPointerCancel={handleModalBackdropPointerCancel}
      >
        <div className="modal-card cut-corner-padded" onClick={(event) => event.stopPropagation()}>
          <div className="modal-header">
            <h2>You have unsaved changes</h2>
            <button className="ghost" onClick={closeUnsavedPrompt}>
              Close
            </button>
          </div>
          <p className="muted">
            {sheet.name || "The current character"} has changes that aren't saved. Save them first, or discard them and{" "}
            {pendingEditorAction?.type === "add" ? "start a new character" : `open ${pendingEditorAction?.name ?? "the other character"}`}?
          </p>
          <div className="stack">
            <button
              className="primary"
              onClick={() => {
                // Keep the pending action: a successful save then continues to it.
                setUnsavedPromptOpen(false);
                if (page !== "builder") navigate("/");
                setSaveMenuOpen(true);
              }}
            >
              Save
            </button>
            <button
              className="ghost danger"
              onClick={() => {
                const action = pendingEditorAction;
                closeUnsavedPrompt();
                if (action) void applyEditorAction(action);
              }}
            >
              Discard changes
            </button>
          </div>
        </div>
      </div>
    ) : null;

  const renderAuthDialog = () =>
    authDialogOpen ? (
        <div
          className="modal"
          onPointerDown={handleModalBackdropPointerDown}
          onPointerUp={(event) =>
            handleModalBackdropPointerUp(event, () => {
              setAuthDialogOpen(false);
              setAuthPostLoginAction("none");
            })
          }
          onPointerCancel={handleModalBackdropPointerCancel}
        >
          <div className="modal-card cut-corner-padded" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2>Log In / Sign Up</h2>
              <button
                className="ghost"
                onClick={() => {
                  setAuthDialogOpen(false);
                  setAuthPostLoginAction("none");
                }}
              >
                Close
              </button>
            </div>
            {resetToken ? (
              <div className="stack">
                <p className="muted">Reset your password.</p>
                <input
                  type="password"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="New password"
                />
                <button className="primary" onClick={handlePasswordReset} disabled={authLoading}>
                  Set New Password
                </button>
              </div>
            ) : (
              <div className="stack">
                <div className="inline">
                  <button
                    className={authMode === "login" ? "primary" : "ghost"}
                    onClick={() => {
                      setAuthMode("login");
                      setAuthError("");
                    }}
                  >
                    Log in
                  </button>
                  <button
                    className={authMode === "signup" ? "primary" : "ghost"}
                    onClick={() => {
                      setAuthMode("signup");
                      setAuthError("");
                    }}
                  >
                    Sign up
                  </button>
                </div>
                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="Email"
                  autoComplete="email"
                />
                <input
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void handleAuth();
                    }
                  }}
                  placeholder="Password"
                  autoComplete={authMode === "login" ? "current-password" : "new-password"}
                />
                <button className="primary" onClick={handleAuth} disabled={authLoading}>
                  {authMode === "login" ? "Log in" : "Create account"}
                </button>
                <button
                  className="ghost"
                  onClick={() =>
                    (window.location.href = `${apiBase}/auth/oauth/google?state=${encodeURIComponent(
                      window.location.origin
                    )}`)
                  }
                >
                  Continue with Google
                </button>
                <button
                  className="ghost"
                  onClick={() => {
                    setShowResetRequest(!showResetRequest);
                    setAuthError("");
                  }}
                >
                  {showResetRequest ? "Hide password reset" : "Forgot password?"}
                </button>
                <div className={showResetRequest ? "stack reset-block" : "hidden"}>
                  <label>Password reset email</label>
                  <div className="inline wrap">
                    <input
                      type="email"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                    />
                    <button className="ghost" onClick={handlePasswordRequest} disabled={authLoading}>
                      Send reset link
                    </button>
                  </div>
                </div>
              </div>
            )}
            {authFeedback ? (
              <p className={authFeedback.tone === "success" ? "success" : "error"}>
                {authFeedback.text}
              </p>
            ) : null}
          </div>
        </div>
    ) : null;

  if (page === "view" && viewId) {
    const viewName = viewSheet?.name || "Character View";
    const viewFocus = viewSheet?.learningFocus
      ? `${viewSheet.learningFocus.charAt(0).toUpperCase()}${viewSheet.learningFocus.slice(1)}`
      : "Combat";
    const viewUpdated = viewSheet?.updatedAt ? new Date(viewSheet.updatedAt).toLocaleString() : "Unknown";
    const viewSubtitle = viewSheet
      ? `${viewFocus} Focus • Updated ${viewUpdated} • ${viewSheet.motivation || "Motivation missing"}`
      : undefined;
    const viewArmours =
      ((viewSheet?.armours ?? []).length ? (viewSheet?.armours ?? []) : viewSheet?.armour ? [viewSheet.armour] : []);
    const viewEquippedArmour =
      viewArmours.find((entry) => entry.id === viewSheet?.equippedArmourId) ??
      viewSheet?.armour ??
      viewArmours[0];
    const equippedProtection =
      (viewEquippedArmour?.durability?.current ?? 0) <= 0
        ? 0
        : Number(viewEquippedArmour?.protection ?? 0) || 0;

    return (
      <div className="app">
        {renderHeader(viewName, viewSubtitle)}
        {viewError ? <p className="error">{viewError}</p> : null}
        <section className="card cut-corner-padded">
          {viewSheet ? (
            <div className="stack review-layout">
              <div className="review-hero">
                <h2>{viewSheet.name || "Unnamed Character"}</h2>
                <p className="muted">{viewSheet.motivation || "Motivation missing"}</p>
                <div className="review-hero-meta">
                  <span className="review-tag">
                    Focus: {(() => {
                      const focus = viewSheet.learningFocus ?? "combat";
                      return focus.charAt(0).toUpperCase() + focus.slice(1);
                    })()}
                  </span>
                  <span className="review-tag">
                    Updated: {viewSheet.updatedAt ? new Date(viewSheet.updatedAt).toLocaleString() : "Unknown"}
                  </span>
                </div>
                <div className="row" style={{ gap: "0.75rem", marginTop: "0.75rem", flexWrap: "wrap" }}>
                  <button className="ghost" onClick={() => setViewExportOpen(true)}>
                    Export Character
                  </button>
                </div>
              </div>

              <div className="review-metrics">
                <div className="review-pill">
                  <span>Credits</span>
                  <strong>{viewSheet.credits ?? 0}</strong>
                </div>
                <div className="review-pill">
                  <span>Cool Under Fire</span>
                  <strong>{viewSheet.stress?.cuf ?? 0}</strong>
                </div>
                <div className="review-pill">
                  <span>Stress</span>
                  <strong>{viewSheet.stress?.current ?? 0}</strong>
                </div>
                <div className="review-pill">
                  <span>Weapons</span>
                  <strong>{(viewSheet.weapons ?? []).length}</strong>
                </div>
                <div className="review-pill">
                  <span>Protection</span>
                  <strong>{equippedProtection}</strong>
                </div>
                <div className="review-pill">
                  <span>Items</span>
                  <strong>{(viewSheet.inventory ?? []).length}</strong>
                </div>
              </div>

              <div className="review-grid">
                <section className="review-card">
                  <h3>Attributes</h3>
                  <ul className="review-list">
                    {Object.entries(viewSheet.attributes).map(([key, value]) => (
                      <li key={key}>
                        <span>{ATTRIBUTE_FULL_LABELS[key as AttributeKey]}</span>
                        <strong>{value}</strong>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="review-card">
                  <h3>Skills</h3>
                  <ul className="review-list">
                    {Object.keys(viewSheet.skills ?? {}).length ? (
                      Object.entries(viewSheet.skills ?? {})
                        .sort((a, b) => a[0].localeCompare(b[0]))
                        .map(([key, rank]) => (
                          <li key={key}>
                            <span>{skillLabelById[key] ?? key}</span>
                            <strong>{rank}</strong>
                          </li>
                        ))
                    ) : (
                      <li>
                        <span>None</span>
                      </li>
                    )}
                  </ul>
                </section>

                <section className="review-card">
                  <h3>Equipment</h3>
                  <ul className="review-list">
                    {viewArmours.map((armor, idx) => (
                      <li key={`view-armour-${armor.id ?? idx}`}>
                        <span>{armor.name || "Armour"}</span>
                        <strong>{viewEquippedArmour?.id === armor.id ? "Protection (Equipped)" : "Protection"}</strong>
                      </li>
                    ))}
                    {(viewSheet.weapons ?? []).map((weapon, idx) => (
                      <li key={`view-weapon-eq-${weapon.id ?? idx}`}>
                        <span>{weapon.name || "Unnamed Weapon"}</span>
                        <strong>{isWeaponEquipped(weapon) ? "Weapon (Equipped)" : "Weapon"}</strong>
                      </li>
                    ))}
                    {(viewSheet.inventory ?? []).map((gear, idx) => (
                      <li key={gear.id ?? String(idx)}>
                        <span>{gear.name || "Unnamed Item"}</span>
                        <strong>{gear.type}</strong>
                      </li>
                    ))}
                    {viewArmours.length === 0 &&
                    (viewSheet.weapons ?? []).length === 0 &&
                    (viewSheet.inventory ?? []).length === 0 ? (
                      <li>
                        <span>None</span>
                      </li>
                    ) : null}
                  </ul>
                </section>

                <section className="review-card">
                  <h3>Health</h3>
                  <ul className="review-list">
                    <li>
                      <span>Stress (Current)</span>
                      <strong>{viewSheet.stress?.current ?? 0}</strong>
                    </li>
                    <li>
                      <span>Wounds (Light)</span>
                      <strong>{viewSheet.wounds?.light ?? 0}</strong>
                    </li>
                    <li>
                      <span>Wounds (Moderate)</span>
                      <strong>{viewSheet.wounds?.moderate ?? 0}</strong>
                    </li>
                    <li>
                      <span>Wounds (Heavy)</span>
                      <strong>{viewSheet.wounds?.heavy ?? 0}</strong>
                    </li>
                  </ul>
                </section>

                <section className="review-card">
                  <h3>Nanomancy</h3>
                  <ul className="review-list">
                    <li>
                      <span>Feat</span>
                      <strong>{hasNanomancyFeat(viewSheet) ? "Unlocked" : "Not learned"}</strong>
                    </li>
                    <li>
                      <span>Primary Field</span>
                      <strong>
                        {viewSheet.nanomancy?.primaryField
                          ? fieldLabel(viewSheet.nanomancy.primaryField as NanomancyField)
                          : "-"}
                      </strong>
                    </li>
                    <li>
                      <span>Preferred ND</span>
                      <strong>{viewSheet.nanomancy?.preferredND ?? "-"}</strong>
                    </li>
                    <li>
                      <span>Known Effects</span>
                      <strong>{(viewSheet.nanomancy?.knownEffects ?? []).length}</strong>
                    </li>
                  </ul>
                </section>
              </div>

              {viewSheet.background ? (
                <section className="review-card">
                  <h3>Background</h3>
                  <p className="muted">{viewSheet.background}</p>
                </section>
              ) : null}

              {viewSheet.notes ? (
                <section className="review-card">
                  <h3>Notes</h3>
                  <p className="muted">{viewSheet.notes}</p>
                </section>
              ) : null}
            </div>
          ) : (
            <p className="muted">Loading character...</p>
          )}
        </section>
        {viewExportOpen && viewSheet ? (
          <div
            className="modal"
            onPointerDown={handleModalBackdropPointerDown}
            onPointerUp={(event) => handleModalBackdropPointerUp(event, () => setViewExportOpen(false))}
            onPointerCancel={handleModalBackdropPointerCancel}
          >
            <div className="modal-card cut-corner-padded" onClick={(event) => event.stopPropagation()}>
              <div className="modal-header">
                <h2>Export Character</h2>
                <button className="ghost" onClick={() => setViewExportOpen(false)}>
                  Close
                </button>
              </div>
              <div className="stack">
                <button
                  className="ghost"
                  onClick={() => {
                    downloadCharacter(viewSheet);
                    setViewExportOpen(false);
                  }}
                >
                  Export Whisperspace Character JSON
                </button>
                <button
                  className="ghost"
                  disabled={!skillsData}
                  onClick={async () => {
                    if (!skillsData) return;
                    await openPrintPreview(viewSheet, derivedStats.speed);
                    setViewExportOpen(false);
                  }}
                >
                  Preview Print PDF
                </button>
                <button
                  className="ghost"
                  disabled={!skillsData}
                  onClick={async () => {
                    if (!skillsData) return;
                    let speed = 0;
                    try {
                      const derived = await deriveCharacterStats(platformClient, viewSheet, skillsData, derivedStats);
                      speed = derived.speed;
                    } catch {
                      speed = derivedStats.speed;
                    }
                    void exportCharacterPdf(viewSheet, skillsData, { speed });
                    setViewExportOpen(false);
                  }}
                >
                  Export Print PDF
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {renderPrintPreviewModal()}
        {renderFooter()}
      </div>
    );
  }

  if (page === "bestiary") {
    return (
      <div className="app">
        {renderHeader("Bestiary")}
        <BestiaryPage
          client={platformClient}
          user={user}
          gear={{ weapons: gearData?.weapons.weapons ?? [], armour: gearData?.armour.armor ?? [] }}
          onRequestLogin={() => {
            setAuthPostLoginAction("none");
            setAuthDialogOpen(true);
          }}
        />
        {renderAuthDialog()}
      </div>
    );
  }

  if (page === "settings") {
    return (
      <div className="app">
        {renderHeader("Settings")}
        <section className="card cut-corner-padded">
          <div className="grid two">
            <div className="stack">
              <h3>Account</h3>
              <p className="muted">Email: {user?.email || "Not signed in"}</p>
              <p className="muted">Character limit: {characterLimit}</p>
            </div>
            <div className="stack">
              <h3>Builder Preferences</h3>
              <div>
                <label>Default Save Visibility</label>
                <select
                  value={settingsVisibilityDefault}
                  onChange={(e) =>
                    setSettingsVisibilityDefault(e.target.value as "private" | "public")
                  }
                >
                  <option value="private">Private</option>
                  <option value="public">Public</option>
                </select>
              </div>
              <div>
                <label>Default Landing Page</label>
                <select
                  value={settingsLandingPage}
                  onChange={(e) =>
                    setSettingsLandingPage(e.target.value as "builder" | "characters")
                  }
                >
                  <option value="builder">Builder</option>
                  <option value="characters">My Characters</option>
                </select>
              </div>
              <button className="primary" onClick={saveSettings}>
                Save Settings
              </button>
              {settingsStatus ? <span className="success">Settings saved.</span> : null}
            </div>
          </div>
        </section>
        {renderFooter()}
      </div>
    );
  }

  const renderCharacterRow = (entry: CharacterSummaryEntry, showGroupTags: boolean) => {
    const full = characterSheetsById[entry.id];
    const rowTags = characterTagsById[entry.id] ?? [];
    const shareUrl = `${window.location.origin}/character/${entry.id}`;
    const rowVisibility = entry.visibility === "public" ? "public" : "private";
    const visibilitySaving = characterVisibilitySavingId === entry.id;
    return (
      <div
        className="character-row"
        key={entry.id}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/character-id", entry.id);
          setDraggedCharacterId(entry.id);
        }}
        onDragEnd={() => setDraggedCharacterId(null)}
      >
        <a className="character-name-link" href={shareUrl}>
          {entry.name || "Unnamed Character"}
        </a>
        <span>{entry.updatedAt ? new Date(entry.updatedAt).toLocaleString() : "-"}</span>
        <span className="num">{full?.skillPoints ?? 0}</span>
        <span className="num">{full?.attributes?.phys ?? 0}</span>
        <span className="num">{full?.attributes?.ref ?? 0}</span>
        <span className="num">{full?.attributes?.soc ?? 0}</span>
        <span className="num">{full?.attributes?.ment ?? 0}</span>
        <span>{full?.weapons?.[0]?.name ?? "-"}</span>
        <span>{full?.armour?.name ?? "-"}</span>
        <div className="inline character-row-actions">
          {showGroupTags ? (
            <div className="character-row-groups" aria-label="Character groups">
              {rowTags.length > 0 ? rowTags.map((group) => (
                <span key={`${entry.id}-${group}`} className="tag-chip">
                  {group}
                </span>
              )) : <span className="muted tag-empty">Ungrouped</span>}
            </div>
          ) : <div className="character-row-groups" />}
          <div className="switch-wrap visibility-toggle" aria-label="Character visibility">
            <label className="switch">
              <input
                type="checkbox"
                checked={rowVisibility === "public"}
                onChange={() =>
                  void toggleCharacterVisibility({
                    id: entry.id,
                    visibility: rowVisibility,
                    name: entry.name || "Unnamed Character",
                  })
                }
                disabled={visibilitySaving}
              />
              <span className="slider round" />
            </label>
            <span className="mode-active visibility-state">
              {visibilitySaving ? "Saving..." : rowVisibility === "public" ? "Public" : "Private"}
            </span>
          </div>
          <span className="copy-link-wrap">
            <button
              className="ghost"
              onClick={async () => {
                try {
                  await navigator.clipboard?.writeText(shareUrl);
                  setCopiedCharacterId(entry.id);
                  window.setTimeout(() => setCopiedCharacterId((current) => (current === entry.id ? null : current)), 1400);
                } catch {
                  setCharacterListError("Failed to copy link");
                }
              }}
            >
              {"Copy\u00A0Link"}
            </button>
            {copiedCharacterId === entry.id ? <span className="copy-link-tooltip">Copied</span> : null}
          </span>
          <button
            className="ghost"
            onClick={() =>
              beginEditorAction({
                type: "edit",
                id: entry.id,
                name: entry.name || "Unnamed Character",
              })
            }
          >
            Edit
          </button>
          <button
            className="ghost danger"
            onClick={async () => {
              const ok = window.confirm(`Delete ${entry.name || "this character"}? This cannot be undone.`);
              if (!ok) return;
              try {
                await deleteCharacter(entry.id);
                await refreshCharacterList();
              } catch {
                setCharacterListError("Failed to delete character");
              }
            }}
          >
            Delete
          </button>
        </div>
      </div>
    );
  };

  if (page === "characters") {
    const localSavesCard = localSaveList.length ? (
      <section className="card cut-corner-padded">
        <h3>Saved on this device</h3>
        <p className="muted">
          Kept in this browser only. Open one and save it to your account to keep it safe and use it elsewhere.
        </p>
        <div className="stack">
          {localSaveList.map((entry) => (
            <div key={entry.id} className="inline wrap local-save-row">
              <strong>{entry.name || "Unnamed Character"}</strong>
              <span className="muted">{entry.updatedAt ? new Date(entry.updatedAt).toLocaleString() : ""}</span>
              <span className="spacer" />
              <button
                className="ghost"
                onClick={() => beginEditorAction({ type: "local", id: entry.id, name: entry.name || "Unnamed Character" })}
              >
                Open
              </button>
              <button className="ghost danger" onClick={() => deleteLocalSave(entry)}>
                Delete
              </button>
            </div>
          ))}
        </div>
      </section>
    ) : null;
    if (!user) {
      return (
        <div className="app">
          {renderHeader("My Characters", "Saved on this device")}
          {localSavesCard ?? (
            <section className="card cut-corner-padded">
              <p className="muted">No characters saved on this device yet.</p>
            </section>
          )}
          <section className="card cut-corner-padded">
            <p className="muted">Log in to save characters to your account and open them anywhere.</p>
            <div className="inline wrap">
              <button
                className="primary"
                onClick={() => {
                  setAuthPostLoginAction("none");
                  setAuthDialogOpen(true);
                }}
              >
                Log in / Sign up
              </button>
            </div>
          </section>
          {renderFooter()}
          {renderUnsavedPrompt()}
          {renderAuthDialog()}
        </div>
      );
    }
    const hasCustomGroups = availableCharacterGroups.length > 0;
    const effectiveListViewMode = hasCustomGroups ? characterListViewMode : "all";
    const ungroupedCharacters = sortedFilteredCharacters.filter((entry) => (characterTagsById[entry.id] ?? []).length === 0);
    const visibleGroups =
      characterGroupFilter === "all"
        ? availableCharacterGroups
        : availableCharacterGroups.filter((group) => group === characterGroupFilter);
    const displayedCharacters = effectiveListViewMode === "all" ? sortedSearchedCharacters : sortedFilteredCharacters;
    const removeGroupCharacterCount = groupRemovalTarget
      ? characterSummaries.filter((entry) => (characterTagsById[entry.id] ?? []).includes(groupRemovalTarget)).length
      : 0;
    const groupCountsByName = availableCharacterGroups.reduce<Record<string, number>>((acc, group) => {
      acc[group] = characterSummaries.filter((entry) => (characterTagsById[entry.id] ?? []).includes(group)).length;
      return acc;
    }, {});
    return (
      <div className="app">
        {renderHeader(
          "My Characters",
          `${characterSummaries.length} / ${characterLimit} slots used`
        )}
        <section className="card cut-corner-padded">
          <div className="character-list-toolbar">
            <button
              className="primary"
              onClick={() => beginEditorAction({ type: "add" })}
              disabled={!user}
            >
              New Character
            </button>
            <input
              value={characterSearch}
              onChange={(e) => setCharacterSearch(e.target.value)}
              placeholder="Search by name or group"
            />
            {hasCustomGroups ? (
              <select
                value={characterGroupFilter}
                onChange={(e) => setCharacterGroupFilter(e.target.value)}
                aria-label="Filter by group"
              >
                <option value="all">All Groups</option>
                {availableCharacterGroups.map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </select>
            ) : (
              <div />
            )}
            <button className="ghost" onClick={() => setGroupsManagerOpen(true)}>
              Groups
            </button>
          </div>
        </section>
        <section className="card cut-corner-padded">
          {characterListError ? <p className="error">{characterListError}</p> : null}
          {characterListLoading ? <p className="muted">Loading characters...</p> : null}
          {effectiveListViewMode === "all" ? (
            <div className="character-table">
              <div className="character-table-head">
                <button className="ghost" onClick={() => toggleSort("name")}>{sortHeaderLabel("Name", "name")}</button>
                <button className="ghost" onClick={() => toggleSort("updatedAt")}>{sortHeaderLabel("Last Saved", "updatedAt")}</button>
                <button className="ghost" onClick={() => toggleSort("skillPoints")}>{sortHeaderLabel("Skill Points", "skillPoints")}</button>
                <button className="ghost" onClick={() => toggleSort("phys")}>{sortHeaderLabel("Phys", "phys")}</button>
                <button className="ghost" onClick={() => toggleSort("ref")}>{sortHeaderLabel("Ref", "ref")}</button>
                <button className="ghost" onClick={() => toggleSort("soc")}>{sortHeaderLabel("Soc", "soc")}</button>
                <button className="ghost" onClick={() => toggleSort("ment")}>{sortHeaderLabel("Ment", "ment")}</button>
                <button className="ghost" onClick={() => toggleSort("weapon")}>{sortHeaderLabel("Weapon", "weapon")}</button>
                <button className="ghost" onClick={() => toggleSort("armour")}>{sortHeaderLabel("Armour", "armour")}</button>
                <span>Actions</span>
              </div>
              {sortedSearchedCharacters.length > 0 ? (
                sortedSearchedCharacters.map((entry) => renderCharacterRow(entry, hasCustomGroups))
              ) : (
                <p className="muted">No characters match the current search.</p>
              )}
            </div>
          ) : (
            <div className="character-group-sections">
              {visibleGroups.map((group) => (
                <div
                  key={group}
                  className="character-group-section"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => handleGroupDrop(event, group)}
                >
                <div className="character-group-section-head">
                  <h3>{group}</h3>
                  <div className="character-group-section-actions">
                    <span>{characterGroupMembers[group]?.length ?? 0}</span>
                  </div>
                </div>
                  <div className="character-table">
                    <div className="character-table-head">
                      <button className="ghost" onClick={() => toggleSort("name")}>{sortHeaderLabel("Name", "name")}</button>
                      <button className="ghost" onClick={() => toggleSort("updatedAt")}>{sortHeaderLabel("Last Saved", "updatedAt")}</button>
                      <button className="ghost" onClick={() => toggleSort("skillPoints")}>{sortHeaderLabel("Skill Points", "skillPoints")}</button>
                      <button className="ghost" onClick={() => toggleSort("phys")}>{sortHeaderLabel("Phys", "phys")}</button>
                      <button className="ghost" onClick={() => toggleSort("ref")}>{sortHeaderLabel("Ref", "ref")}</button>
                      <button className="ghost" onClick={() => toggleSort("soc")}>{sortHeaderLabel("Soc", "soc")}</button>
                      <button className="ghost" onClick={() => toggleSort("ment")}>{sortHeaderLabel("Ment", "ment")}</button>
                      <button className="ghost" onClick={() => toggleSort("weapon")}>{sortHeaderLabel("Weapon", "weapon")}</button>
                      <button className="ghost" onClick={() => toggleSort("armour")}>{sortHeaderLabel("Armour", "armour")}</button>
                      <span>Actions</span>
                    </div>
                    {(characterGroupMembers[group]?.length ?? 0) > 0 ? (
                      (characterGroupMembers[group] ?? []).map((entry) => renderCharacterRow(entry, true))
                    ) : (
                      <p className="muted">No characters in this group yet.</p>
                    )}
                  </div>
                </div>
              ))}
              <div
                className="character-group-section"
                onDragOver={(event) => event.preventDefault()}
                onDrop={handleUngroupedDrop}
              >
                <div className="character-group-section-head">
                  <h3>Ungrouped</h3>
                  <div className="character-group-section-actions">
                    <span>{ungroupedCharacters.length}</span>
                  </div>
                </div>
                <div className="character-table">
                  <div className="character-table-head">
                    <button className="ghost" onClick={() => toggleSort("name")}>{sortHeaderLabel("Name", "name")}</button>
                    <button className="ghost" onClick={() => toggleSort("updatedAt")}>{sortHeaderLabel("Last Saved", "updatedAt")}</button>
                    <button className="ghost" onClick={() => toggleSort("skillPoints")}>{sortHeaderLabel("Skill Points", "skillPoints")}</button>
                    <button className="ghost" onClick={() => toggleSort("phys")}>{sortHeaderLabel("Phys", "phys")}</button>
                    <button className="ghost" onClick={() => toggleSort("ref")}>{sortHeaderLabel("Ref", "ref")}</button>
                    <button className="ghost" onClick={() => toggleSort("soc")}>{sortHeaderLabel("Soc", "soc")}</button>
                    <button className="ghost" onClick={() => toggleSort("ment")}>{sortHeaderLabel("Ment", "ment")}</button>
                    <button className="ghost" onClick={() => toggleSort("weapon")}>{sortHeaderLabel("Weapon", "weapon")}</button>
                    <button className="ghost" onClick={() => toggleSort("armour")}>{sortHeaderLabel("Armour", "armour")}</button>
                    <span>Actions</span>
                  </div>
                  {ungroupedCharacters.length > 0 ? (
                  ungroupedCharacters.map((entry) => renderCharacterRow(entry, true))
                ) : (
                  <p className="muted">No ungrouped characters.</p>
                )}
                </div>
              </div>
              <p className="muted character-groups-drop-help">Drag and drop a character row to change its group.</p>
              {characterGroupFilter !== "all" && visibleGroups.length === 0 ? (
                <p className="muted">This group does not exist yet.</p>
              ) : null}
            </div>
          )}
          {hasCustomGroups ? (
            <div className="character-view-toggle-wrap">
              <button
                className="ghost"
                onClick={() =>
                  setCharacterListViewMode((current) => {
                    const next = current === "grouped" ? "all" : "grouped";
                    syncCharacterViewModeQuery(next);
                    return next;
                  })
                }
              >
                {effectiveListViewMode === "grouped" ? "View All" : "View Grouped"}
              </button>
            </div>
          ) : null}
        </section>
        {localSavesCard}
        {renderFooter()}
      {groupsManagerOpen ? (
          <div
            className="modal"
            onPointerDown={handleModalBackdropPointerDown}
            onPointerUp={(event) => handleModalBackdropPointerUp(event, () => setGroupsManagerOpen(false))}
            onPointerCancel={handleModalBackdropPointerCancel}
          >
            <div className="modal-card cut-corner-padded" onClick={(event) => event.stopPropagation()}>
              <div className="modal-header">
                <h2>Groups</h2>
                <button className="ghost" onClick={() => setGroupsManagerOpen(false)}>
                  Close
                </button>
              </div>
              <div className="character-group-modal-add">
                <input
                  value={characterGroupDraft}
                  onChange={(e) => setCharacterGroupDraft(e.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    addCharacterGroup();
                  }}
                  placeholder="New group (npc, campaign-alpha)"
                  aria-label="New group name"
                />
                <button className="ghost" onClick={addCharacterGroup}>
                  Add Group
                </button>
              </div>
              {availableCharacterGroups.length > 0 ? (
                <div className="character-group-manager-list">
                  {availableCharacterGroups.map((group) => (
                    <div
                      key={group}
                      className={`character-group-manager-row ${groupDragOverName === group ? "drag-over" : ""}`}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/group-name", group);
                        setDraggingGroupName(group);
                      }}
                      onDragEnd={() => {
                        setDraggingGroupName(null);
                        setGroupDragOverName(null);
                      }}
                      onDragOver={(event) => {
                        event.preventDefault();
                        setGroupDragOverName(group);
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const from = event.dataTransfer.getData("text/group-name") || draggingGroupName;
                        if (from) reorderCharacterGroups(from, group);
                        setDraggingGroupName(null);
                        setGroupDragOverName(null);
                      }}
                    >
                      <div className="character-group-manager-main">
                        <strong>{group}</strong>
                        <span className="muted">{groupCountsByName[group] ?? 0} character(s)</span>
                      </div>
                      <button
                        className="ghost danger"
                        onClick={() => setGroupRemovalTarget(group)}
                        aria-label={`Remove group ${group}`}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">No groups yet.</p>
              )}
              <p className="muted">Drag rows to reorder group display.</p>
            </div>
          </div>
        ) : null}
      {groupRemovalTarget ? (
          <div
            className="modal"
            onPointerDown={handleModalBackdropPointerDown}
            onPointerUp={(event) => handleModalBackdropPointerUp(event, () => !groupRemovalBusy && setGroupRemovalTarget(null))}
            onPointerCancel={handleModalBackdropPointerCancel}
          >
            <div className="modal-card cut-corner-padded" onClick={(event) => event.stopPropagation()}>
              <div className="modal-header">
                <h2>Remove Group</h2>
                <button className="ghost" onClick={() => setGroupRemovalTarget(null)} disabled={groupRemovalBusy}>
                  Close
                </button>
              </div>
              <p className="muted">
                Remove group <strong>{groupRemovalTarget}</strong>?
              </p>
              <p className="muted">
                {removeGroupCharacterCount > 0
                  ? `${removeGroupCharacterCount} character(s) currently in this group will become ungrouped.`
                  : "No characters are currently in this group."}
              </p>
              <div className="inline wrap">
                <button className="ghost" onClick={() => setGroupRemovalTarget(null)} disabled={groupRemovalBusy}>
                  Cancel
                </button>
                <button className="ghost danger" onClick={() => void confirmRemoveGroup()} disabled={groupRemovalBusy}>
                  {groupRemovalBusy ? "Removing..." : "Remove Group"}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      {renderUnsavedPrompt()}
      </div>
    );
  }

  return (
    <div className="app">
      {renderHeader("Character Builder", undefined, true)}

      <nav className="steps">
        {visibleSteps.map((s, index) => (
          <button
            key={s.id}
            className={`step ${s.id === step ? "active" : ""}`}
            onClick={() => setStep(s.id)}
          >
            <span className="step-index">{index + 1}</span>
            <span className="step-label">{s.label}</span>
            <span className="step-hint">{s.hint}</span>
          </button>
        ))}
      </nav>

      <section className="card cut-corner-padded">
        {step === "origin" && (
          <div className="grid two">
            <div>
              <label>Name</label>
              <div className="inline name-input-row">
                <input
                  value={sheet.name}
                  onChange={(e) => updateSheet({ ...sheet, name: e.target.value })}
                  placeholder="Nyx"
                />
                <button className="ghost" onClick={() => updateSheet({ ...sheet, name: generateSciFiName() })}>
                  Generate
                </button>
              </div>
            </div>
            {conceptIntro ? <p className="muted span-2">{conceptIntro}</p> : null}
            {creditsIntro ? <p className="muted span-2">{creditsIntro}</p> : null}
            <div className="span-2">
              <label>Credits</label>
              <input
                type="number"
                min={0}
                value={sheet.credits ?? 0}
                onChange={(e) =>
                  updateSheet({
                    ...sheet,
                    credits: Math.max(0, Number(e.target.value) || 0),
                  })
                }
              />
            </div>
            <div className="span-2 inline wrap">
              <button className="ghost" onClick={() => void rollStartingCredits()} disabled={diceBusy}>
                Generate Starting Money
              </button>
            </div>
            <h3 className="span-2">Motivation</h3>
            <div className="span-2">
              <label>Motivation</label>
              <input
                value={sheet.motivation ?? ""}
                onChange={(e) => updateSheet({ ...sheet, motivation: e.target.value })}
                placeholder="Keep the crew alive"
              />
            </div>
            <div className="span-2">
              <div className="inline">
                <div className="stack">
                  <label>Pick Motivation</label>
                  <select
                    value={motivationPick}
                    onChange={(e) => {
                      const value = e.target.value;
                      setMotivationPick(value);
                      applyMotivation(value);
                    }}
                    disabled={rulesStatus !== "ready"}
                  >
                    {motivationOptions.map((opt) => (
                      <option key={opt.name} value={opt.name}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="stack">
                  <label>&nbsp;</label>
                  <button
                    className="ghost"
                    onClick={() => void rollMotivation()}
                    disabled={rulesStatus !== "ready" || diceBusy}
                  >
                    Roll Motivation
                  </button>
                </div>
              </div>
              {rulesStatus === "error" ? <p className="error">{rulesError}</p> : null}
            </div>
            <h3 className="span-2">Background</h3>
            <div className="span-2">
              <label>Background</label>
              <textarea
                value={sheet.background}
                onChange={(e) => updateSheet({ ...sheet, background: e.target.value })}
                placeholder="A few lines about their story."
              />
            </div>
            <div className="span-2">
              <div className="inline">
                <div className="stack">
                  <label>Pick Background</label>
                  <select
                    value={backgroundPick}
                    onChange={(e) => {
                      const value = e.target.value;
                      setBackgroundPick(value);
                      applyBackground(value);
                    }}
                    disabled={rulesStatus !== "ready"}
                  >
                    {backgroundOptions.map((opt) => (
                      <option key={opt.name} value={opt.name}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="stack">
                  <label>&nbsp;</label>
                  <button
                    className="ghost"
                    onClick={() => void rollBackground()}
                    disabled={rulesStatus !== "ready" || diceBusy}
                  >
                    Roll Background
                  </button>
                </div>
              </div>
              {rulesStatus === "error" ? <p className="error">{rulesError}</p> : null}
            </div>
          </div>
        )}

        {step === "archetype" && (
          <div className="stack">
            {archetypeIntro ? <p className="muted">{archetypeIntro}</p> : null}
          </div>
        )}

        {step === "feats" && (
          <div className="stack">
            <div className="inline wrap">
              <button className="ghost" onClick={addFeat}>
                Add Feat
              </button>
            </div>
            {(sheet.feats ?? []).length === 0 ? (
              <p className="muted">No feats added yet.</p>
            ) : (
              <div className="stack">
                {(sheet.feats ?? []).map((feat, featIndex) => (
                  <div key={`feat-${featIndex}`} className="reset-block">
                    <div className="inline wrap">
                      <div style={{ flex: 1 }}>
                        <label>Name</label>
                        <input
                          value={feat.name ?? ""}
                          onChange={(e) => updateFeat(featIndex, { name: e.target.value })}
                        />
                      </div>
                      <button className="ghost danger" onClick={() => removeFeat(featIndex)}>
                        Remove
                      </button>
                    </div>
                    <label>Description</label>
                    <textarea
                      value={feat.description ?? ""}
                      onChange={(e) => updateFeat(featIndex, { description: e.target.value })}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {step === "nanomancy" && (
          <div className="stack">
            <h3>Nanomancy Setup</h3>
            {!nanomancyUnlocked ? (
              <p className="muted">
                Add the feat named <strong>Nanomancy</strong> in the Feats tab to unlock this section.
              </p>
            ) : (
              <>
                <div className="grid two">
                  <div>
                    <label>Primary Field</label>
                    <select
                      value={sheet.nanomancy?.primaryField ?? ""}
                      onChange={(e) =>
                        updateNanomancy({
                          primaryField: (e.target.value || undefined) as NanomancyField | undefined,
                        })
                      }
                    >
                      <option value="">Select field...</option>
                      {NANOMANCY_FIELDS.map((field) => (
                        <option key={field} value={field}>
                          {fieldLabel(field)}
                        </option>
                      ))}
                    </select>
                    <p className="muted">
                      Off-field effects add <strong>+1 penalty die</strong> to the check.
                    </p>
                  </div>
                  <div>
                    <label>Current ND (0-4)</label>
                    <input
                      type="number"
                      min={0}
                      max={4}
                      value={sheet.nanomancy?.preferredND ?? 2}
                      onChange={(e) => updateNanomancy({ preferredND: Number(e.target.value) || 0 })}
                    />
                  </div>
                </div>

                <div className="stack">
                  <div className="inline wrap" style={{ alignItems: "flex-end", justifyContent: "space-between" }}>
                    <div className="inline wrap" style={{ alignItems: "flex-end" }}>
                      <div>
                        <label>Nanomantic Effects Known</label>
                        <input
                          type="number"
                          min={0}
                          value={nanomancyEffectsKnown}
                          onChange={(e) => setNanomancyEffectsKnown(Math.max(0, Math.trunc(Number(e.target.value || 0))))}
                        />
                      </div>
                      <div>
                        <label>Bonus / Penalty Dice</label>
                        <select
                          value={nanomancyNetDice}
                          onChange={(e) => setNanomancyNetDice(Number(e.target.value) as -2 | -1 | 0 | 1 | 2)}
                        >
                          <option value={-2}>-2</option>
                          <option value={-1}>-1</option>
                          <option value={0}>0</option>
                          <option value={1}>+1</option>
                          <option value={2}>+2</option>
                        </select>
                      </div>
                    </div>
                    {(sheet.nanomancy?.knownEffects?.length ?? 0) < nanomancyEffectsKnown &&
                      availableNanomancyEffects.length > 0 ? (
                        <button className="ghost" onClick={() => setNanomancyAddOpen(true)}>
                          Add Effect
                        </button>
                    ) : null}
                  </div>

                  {(sheet.nanomancy?.knownEffects?.length ?? 0) <= 0 ? (
                    <p className="muted">No known effects selected yet.</p>
                  ) : (
                    <div className="stack">
                      {knownNanomancyEffects.map((effect) => {
                        const cfg = getNanomancyConfig(effect);
                        const derived = deriveNanomancyStats(effect, cfg);
                        const expanded = Boolean(nanomancyExpanded[effect.id]);
                        const targetName = resolveNanomancyTarget(effect.id);
                        return (
                          <div key={effect.id} className="reset-block">
                            <div
                              className="inline wrap"
                              style={{ justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
                              onClick={(event) => {
                                const target = event.target as HTMLElement;
                                if (target.closest("[data-no-expand='true']")) return;
                                setNanomancyExpanded((prev) => ({ ...prev, [effect.id]: !expanded }));
                              }}
                            >
                              <div className="inline wrap" style={{ gap: 10 }}>
                                <h4 style={{ marginBottom: 0 }}>{effect.name}</h4>
                                <span className="muted">DC {derived.dc}</span>
                                <span className="muted">{cfg.rangeBand}</span>
                                <span className="muted">{expanded ? "▾" : "▸"}</span>
                              </div>
                              <div className="inline wrap" data-no-expand="true" style={{ justifyContent: "flex-end" }}>
                                {targetName ? (
                                  <>
                                    <button
                                      className="ghost"
                                      onClick={() =>
                                        setNanomancyTargets((prev) => ({ ...prev, [effect.id]: "" }))
                                      }
                                    >
                                      Untarget
                                    </button>
                                    <span className="muted">{targetName}</span>
                                  </>
                                ) : null}
                                <button
                                  className="ghost icon-only"
                                  onClick={() => setNanomancyUseEffectId(effect.id)}
                                  title={`Use ${effect.name}`}
                                  aria-label={`Use ${effect.name}`}
                                >
                                  <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path
                                      d="M12 3v6M12 15v6M4.2 7.8l4.2 4.2M15.6 15.6l4.2 4.2M3 12h6M15 12h6M4.2 16.2 8.4 12M15.6 8.4 19.8 4.2"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                    />
                                  </svg>
                                </button>
                                <button className="ghost danger" onClick={() => removeKnownNanomancyEffect(effect.id)}>
                                  Remove
                                </button>
                              </div>
                            </div>
                            {expanded ? (
                              <div className="stack" style={{ marginTop: 10 }}>
                                <div className="grid two">
                                  <div>
                                    <label>Target Range Band</label>
                                    <select
                                      value={cfg.rangeBand}
                                      onChange={(e) =>
                                        patchNanomancyConfig(effect, { rangeBand: e.target.value as RangeBand })
                                      }
                                    >
                                      {RANGE_BANDS.map((band) => (
                                        <option key={band} value={band}>
                                          {band}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label>Actions Used</label>
                                    <input
                                      type="number"
                                      min={effect.actionMin}
                                      max={effect.actionMax}
                                      value={cfg.actionsUsed}
                                      onChange={(e) =>
                                        patchNanomancyConfig(effect, {
                                          actionsUsed: Number(e.target.value || effect.actionMin),
                                        })
                                      }
                                    />
                                  </div>
                                  {effect.dc === "counter" ? (
                                    <div>
                                      <label>Counter DC</label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={cfg.counterDc}
                                        onChange={(e) =>
                                          patchNanomancyConfig(effect, { counterDc: Number(e.target.value || 0) })
                                        }
                                      />
                                    </div>
                                  ) : null}
                                  <div>
                                    <label>Target Token</label>
                                    <input
                                      value={nanomancyTargets[effect.id] ?? ""}
                                      placeholder="No target selected"
                                      onChange={(e) =>
                                        setNanomancyTargets((prev) => ({ ...prev, [effect.id]: e.target.value }))
                                      }
                                    />
                                  </div>
                                </div>
                                <p className="muted">
                                  Stress +{derived.stressCost}. Effective ND {derived.effectiveNd}.
                                </p>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {nanomancyRollResult ? <p className="muted">{nanomancyRollResult}</p> : null}
                </div>

                {nanomancyAddOpen ? (
                  <div
                    className="modal"
                    onPointerDown={handleModalBackdropPointerDown}
                    onPointerUp={(event) => handleModalBackdropPointerUp(event, () => setNanomancyAddOpen(false))}
                    onPointerCancel={handleModalBackdropPointerCancel}
                  >
                    <div className="modal-card cut-corner-padded" onClick={(event) => event.stopPropagation()}>
                      <div className="modal-header">
                        <h3>Add Nanomantic Effect</h3>
                        <button className="ghost" onClick={() => setNanomancyAddOpen(false)}>Close</button>
                      </div>
                      <div className="stack">
                        <div>
                          <label>Effect</label>
                          <select
                            value={nanomancyAddEffectId}
                            onChange={(e) => setNanomancyAddEffectId(e.target.value)}
                          >
                            {availableNanomancyEffects.map((effect) => (
                              <option key={effect.id} value={effect.id}>
                                {effect.name} ({fieldLabel(effect.field)})
                              </option>
                            ))}
                          </select>
                        </div>
                        {nanomancyAddEffectId ? (
                          (() => {
                            const selected = NANOMANCY_EFFECTS.find((effect) => effect.id === nanomancyAddEffectId);
                            if (!selected) return null;
                            return (
                              <>
                                <p className="muted">{nanomancyEffectMeta(selected)}</p>
                                <p>{selected.summary}</p>
                              </>
                            );
                          })()
                        ) : null}
                        <div className="inline wrap">
                          <button
                            className="ghost"
                            onClick={() => addKnownNanomancyEffect(nanomancyAddEffectId)}
                            disabled={!nanomancyAddEffectId}
                          >
                            Add Effect
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
                {nanomancyUseEffectId ? (
                  (() => {
                    const effect = NANOMANCY_EFFECTS.find((entry) => entry.id === nanomancyUseEffectId);
                    if (!effect) return null;
                    const cfg = getNanomancyConfig(effect);
                    const derived = deriveNanomancyStats(effect, cfg);
                    const targetName = resolveNanomancyTarget(effect.id);
                    return (
                      <div
                        className="modal"
                        onPointerDown={handleModalBackdropPointerDown}
                        onPointerUp={(event) => handleModalBackdropPointerUp(event, () => setNanomancyUseEffectId(""))}
                        onPointerCancel={handleModalBackdropPointerCancel}
                      >
                        <div className="modal-card cut-corner-padded" onClick={(event) => event.stopPropagation()}>
                          <div className="modal-header">
                            <h3>Use {effect.name}</h3>
                            <button className="ghost" onClick={() => setNanomancyUseEffectId("")}>Close</button>
                          </div>
                          <div className="stack">
                            <p>{resolveNanomancyUseSummary(effect, derived.effectiveNd, derived.actions)}</p>
                            <p className="muted">
                              Using {effect.name} on {targetName || "no target"} at {cfg.rangeBand} range. DC {derived.dc}.
                            </p>
                            <p className="muted">
                              Range: effect {effect.range}; configured {cfg.rangeBand}; {targetName ? `target ${targetName}.` : "no target selected."}
                            </p>
                            <div className="inline wrap">
                              <button
                                className="ghost"
                                onClick={() => {
                                  rollNanomancyEffect(effect.id);
                                  setNanomancyUseEffectId("");
                                }}
                              >
                                Use
                              </button>
                              {targetName ? (
                                <button
                                  className="ghost"
                                  onClick={() => setNanomancyTargets((prev) => ({ ...prev, [effect.id]: "" }))}
                                >
                                  Untarget
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()
                ) : null}
              </>
            )}
          </div>
        )}

        {step === "skills" && (
          <div className="stack">
            <h3>Attributes</h3>
            <div className="metric-cards">
              {Object.entries(ATTRIBUTE_FULL_LABELS).map(([key, label]) => (
                <div key={key} className="metric-card">
                  <span className="metric-label">{label}</span>
                  <strong className="metric-value">{sheet.attributes[key as AttributeKey]}</strong>
                </div>
              ))}
            </div>
            <div className="metric-cards">
              <div className="metric-card">
                <span className="metric-label">Cool Under Fire</span>
                <strong className="metric-value">{sheet.stress?.cuf ?? 0}</strong>
              </div>
              <div className="metric-card">
                <span className="metric-label">Speed</span>
                <strong className="metric-value">{derivedStats.speed}</strong>
              </div>
              <div className="metric-card">
                <span className="metric-label">Carrying Capacity</span>
                <strong className="metric-value">{derivedStats.capacity}</strong>
              </div>
            </div>
            <h3>Skills</h3>
            {skillsStatus === "loading" ? (
              <p className="muted">Loading skills from the Rules API...</p>
            ) : null}
            {skillsStatus === "error" ? <p className="error">{skillsError}</p> : null}
            {skillsStatus === "ready" && skillsData ? (
              <>
                <div className="skill-points-panel">
                  <h4>Skill Points</h4>
                  <div className="skill-budget">
                    <label>Budget</label>
                    <div className="budget-line inline wrap">
                      <span><strong>Remaining: {skillValidation?.remaining ?? "-"}</strong></span>
                      <span>Total: {sheet.skillPoints ?? 0}</span>
                      <span>Spent: {skillValidation?.spent ?? "-"}</span>
                      <button
                        className="ghost"
                        onClick={() => {
                          setSkillPointsAdjustError("");
                          setSkillPointsModalOpen(true);
                        }}
                      >
                        Add / Remove
                      </button>
                    </div>
                    {skillValidation ? (
                      skillValidation.valid ? (
                        <span className="muted">Within limits</span>
                      ) : (
                        <span className="error">Invalid allocation</span>
                      )
                    ) : (
                      <span className="muted">Checking...</span>
                    )}
                  </div>
                </div>
                <div className="grid two">
                  <div>
                    <label>Learning Focus</label>
                    <select
                      value={learningFocus}
                      onChange={(e) =>
                        updateSheet({
                          ...sheet,
                          learningFocus: e.target.value as LearningFocus,
                        })
                      }
                    >
                      <option value="combat">Combat</option>
                      <option value="education">Education</option>
                      <option value="vehicles">Vehicles</option>
                    </select>
                  </div>
                  <div>
                    <label>Search Skills</label>
                    <input
                      value={skillSearch}
                      onChange={(e) => setSkillSearch(e.target.value)}
                      placeholder="Search by name"
                    />
                  </div>
                </div>

                {skillValidation?.errors?.length ? (
                  <div className="validation">
                    <p className="error">Skill errors:</p>
                    <ul>
                      {skillValidation.errors.map((err, idx) => (
                        <li key={`${err}-${idx}`}>{err}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {skillValidation?.warnings?.length ? (
                  <div className="validation">
                    <p className="muted">Skill warnings:</p>
                    <ul>
                      {skillValidation.warnings.map((warn, idx) => (
                        <li key={`${warn}-${idx}`}>{warn}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="skills-section">
                  <h3>Inherent Skills</h3>
                  {(Object.keys(inherentSkillGroups) as AttributeKey[]).map((attrKey) => {
                    const groupKey = `inherent-${attrKey}`;
                    const filtered = inherentSkillGroups[attrKey].filter((skill) => {
                      const q = skillSearch.trim().toLowerCase();
                      if (!q) return true;
                      return skill.label.toLowerCase().includes(q);
                    });
                    if (!filtered.length) return null;
                    return (
                      <div key={groupKey} className="skills-subsection">
                        <button className="skill-group-header" onClick={() => toggleSkillGroup(groupKey)}>
                          <span className="skill-group-title">
                            <span className={`skill-icon skill-icon-${attrKey}`}>
                              {renderSkillIcon(attrKey)}
                            </span>
                            {ATTRIBUTE_GROUP_META[attrKey].title}
                          </span>
                          <span className="muted">{skillGroupsCollapsed[groupKey] ? "▸" : "▾"}</span>
                        </button>
                        {skillGroupsCollapsed[groupKey] ? null : (
                          <div className="skills-table">
                            {filtered.map((skill) => {
                              const tooltip = resolveSkillTooltip(skill);
                              return (
                                <div className="skill-row" key={skill.id}>
                                  <div className="skill-meta">
                                    <strong>{skill.label}</strong>
                                    <span className="skill-hint">{ATTRIBUTE_GROUP_META[attrKey].short}</span>
                                    <button
                                      className="skill-info"
                                      title={tooltip || "No tooltip published for this skill yet."}
                                      aria-label={`${skill.label} info`}
                                    >
                                      i
                                    </button>
                                  </div>
                                  <div className="skill-controls-wrap">
                                    {renderSkillPips(displayedSkillRank(skill.id))}
                                    <div className="skill-rank-controls">
                                      <button
                                        className="ghost"
                                        onClick={() => nudgeSkillRank(skill.id, -1, MAX_RANK_INHERENT)}
                                      >
                                        -
                                      </button>
                                      <input
                                        type="number"
                                        min={0}
                                        max={MAX_RANK_INHERENT}
                                        value={displayedSkillRank(skill.id)}
                                        onChange={(e) =>
                                          updateSkillRank(
                                            skill.id,
                                            (Number(e.target.value) || 0) - gameplaySkillDelta(skill.id),
                                            MAX_RANK_INHERENT
                                          )
                                        }
                                      />
                                      <button
                                        className="ghost"
                                        onClick={() => nudgeSkillRank(skill.id, 1, MAX_RANK_INHERENT)}
                                      >
                                        +
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="skills-section">
                  <h3>Learning Focus Skills</h3>
                  {(Object.entries(skillsData.learned) as Array<[LearningFocus, SkillEntry[]]>).map(
                    ([focus, list]) => {
                      const maxRank = focus === learningFocus ? MAX_RANK_ON_FOCUS : MAX_RANK_OFF_FOCUS;
                      const groupKey = `focus-${focus}`;
                      const filtered = list.filter((skill) => {
                        const q = skillSearch.trim().toLowerCase();
                        if (!q) return true;
                        return skill.label.toLowerCase().includes(q);
                      });
                      if (!filtered.length) return null;
                      return (
                        <div key={focus} className="skills-subsection">
                          <button className="skill-group-header" onClick={() => toggleSkillGroup(groupKey)}>
                            <span className="skill-group-title">
                              <span className={`skill-icon skill-icon-${focus}`}>{renderSkillIcon(focus)}</span>
                              {FOCUS_META[focus].title}
                              {focus === learningFocus ? " (Selected Focus)" : ""}
                            </span>
                            <span className="muted">{skillGroupsCollapsed[groupKey] ? "▸" : "▾"}</span>
                          </button>
                          {skillGroupsCollapsed[groupKey] ? null : (
                            <div className="skills-table">
                              {filtered.map((skill) => {
                                const tooltip = resolveSkillTooltip(skill);
                                return (
                                  <div className="skill-row" key={skill.id}>
                                    <div className="skill-meta">
                                      <strong>{skill.label}</strong>
                                      <span className="skill-hint">
                                        {focus.charAt(0).toUpperCase() + focus.slice(1)}
                                      </span>
                                      <button
                                        className="skill-info"
                                        title={tooltip || "No tooltip published for this skill yet."}
                                        aria-label={`${skill.label} info`}
                                      >
                                        i
                                      </button>
                                    </div>
                                  <div className="skill-controls-wrap">
                                    {renderSkillPips(displayedSkillRank(skill.id))}
                                    <div className="skill-rank-controls">
                                      <button className="ghost" onClick={() => nudgeSkillRank(skill.id, -1, maxRank)}>
                                        -
                                      </button>
                                      <input
                                        type="number"
                                        min={0}
                                        max={maxRank}
                                        value={displayedSkillRank(skill.id)}
                                        onChange={(e) =>
                                          updateSkillRank(
                                            skill.id,
                                            (Number(e.target.value) || 0) - gameplaySkillDelta(skill.id),
                                            maxRank
                                          )
                                        }
                                      />
                                      <button className="ghost" onClick={() => nudgeSkillRank(skill.id, 1, maxRank)}>
                                        +
                                      </button>
                                    </div>
                                  </div>
                                </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    }
                  )}
                </div>
              </>
            ) : null}
          </div>
        )}

        {step === "equipment" && (
          <div className="stack">
            {gearStatus === "loading" ? (
              <p className="muted">Loading gear catalogs from the Rules API...</p>
            ) : null}
            {gearStatus === "error" ? <p className="error">{gearError}</p> : null}
            {gearStatus === "ready" && gearData ? (
              <>
                <div className="gear-summary gear-economy">
                  <span>Total Bulk: {gearTotals.bulk}</span>
                  <div className="inline wrap">
                    <span>Credits: {sheet.credits ?? 0}</span>
                    <button className="ghost" onClick={() => setCreditsModalOpen(true)}>
                      Add/Remove
                    </button>
                  </div>
                  <div className="gear-mode-toggle switch-wrap" aria-label="Gear mode">
                    <span className={gearAcquisitionMode === "acquire" ? "mode-active" : "muted"}>Acquire</span>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={gearAcquisitionMode === "buy"}
                        onChange={(e) => {
                          setGearAcquisitionMode(e.target.checked ? "buy" : "acquire");
                          setGearActionError("");
                        }}
                      />
                      <span className="slider round" />
                    </label>
                    <span className={gearAcquisitionMode === "buy" ? "mode-active" : "muted"}>Buy</span>
                  </div>
                </div>
                {gearActionError ? <p className="error">{gearActionError}</p> : null}

                <div className="gear-arsenal">
                  <div className="gear-section stack">
                    <h3>Weapons</h3>
                    <div className="gear-picker">
                      <div>
                        <label>Search Weapons</label>
                        <input
                          value={weaponSearch}
                          onChange={(e) => {
                            const next = e.target.value;
                            setWeaponSearch(next);
                            const options = buildWeaponOptions(next);
                            if (!options.find((opt) => opt.key === weaponPickId)) {
                              setWeaponPickId(options[0]?.key ?? "");
                            }
                          }}
                          placeholder="Search weapons"
                        />
                      </div>
                      <div>
                        <label>Weapon Catalog</label>
                        <select value={weaponPickId} onChange={(e) => setWeaponPickId(e.target.value)}>
                          {buildWeaponOptions(weaponSearch).map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="gear-actions">
                        <label>&nbsp;</label>
                        <div className="inline wrap catalog-actions">
                          <button
                            className="ghost"
                            onClick={() => openCatalogPreview("weapon")}
                            disabled={!selectedWeaponEntry}
                          >
                            Preview
                          </button>
                          <button
                            className="ghost"
                            onClick={addSelectedWeapon}
                            disabled={
                              gearAcquisitionMode === "buy" &&
                              !purchasePreview(selectedWeaponEntry?.cost).affordable
                            }
                          >
                            {gearAcquisitionMode === "buy"
                              ? "Buy Weapon"
                              : "Add Weapon"}
                          </button>
                        </div>
                      </div>
                    </div>
                    {filteredWeaponRows.length === 0 ? (
                      <p className="muted">
                        {(sheet.weapons ?? []).length === 0
                          ? "No weapons equipped."
                          : "No weapons match your search."}
                      </p>
                    ) : (
                      <div className="gear-list">
                        <div className="gear-row gear-row-header weapon-row">
                          <span>Name</span>
                          <span>Skill</span>
                          <span>Use DC</span>
                          <span>Damage</span>
                          <span>Range</span>
                          <span>Dmg Type</span>
                          <span>Ammo</span>
                          <span>Keywords</span>
                          <span>Actions</span>
                        </div>
                        {filteredWeaponRows.map(({ weapon, index: weaponIndex }) => {
                          const key = weaponRowKey(weapon, weaponIndex);
                          const expanded = Boolean(weaponExpanded[key]);
                          const draft = weaponGameplayDrafts[key] ?? defaultDraft(false);
                          const ammoEditable = isWeaponAmmoEditable(weapon);
                          const ammoCap = getWeaponAmmoCap(weapon);
                          const equipped = isWeaponEquipped(weapon);
                          return (
                            <div
                              className={`gear-card cut-corner-padded ${expanded ? "expanded" : "collapsed"}${
                                draggingWeaponIndex === weaponIndex ? " dragging" : ""
                              }${weaponDragOverIndex === weaponIndex ? " drag-over" : ""}`}
                              key={key}
                              onDragOver={(event) => {
                                event.preventDefault();
                                event.dataTransfer.dropEffect = "move";
                                const fromRaw = event.dataTransfer.getData("text/plain");
                                const parsed = Number(fromRaw);
                                const from = Number.isFinite(parsed) ? parsed : draggingWeaponIndex;
                                if (from === null) return;
                                const now = Date.now();
                                if (
                                  from !== weaponIndex &&
                                  weaponDragOverIndex !== weaponIndex &&
                                  now - weaponDragReorderAt.current > 80
                                ) {
                                  reorderWeapons(from, weaponIndex);
                                  setDraggingWeaponIndex(weaponIndex);
                                  weaponDragReorderAt.current = now;
                                }
                                setWeaponDragOverIndex(weaponIndex);
                              }}
                              onDragLeave={() => setWeaponDragOverIndex(null)}
                              onDrop={(event) => {
                                const fromRaw = event.dataTransfer.getData("text/plain");
                                const parsed = Number(fromRaw);
                                const from = Number.isFinite(parsed) ? parsed : draggingWeaponIndex;
                                if (from === null) return;
                                setDraggingWeaponIndex(null);
                                setWeaponDragOverIndex(null);
                              }}
                            >
                              <div
                                className="gear-row gear-row-interactive weapon-row"
                                draggable
                                onDragStart={(event) => {
                                  if (isInteractiveDragTarget(event.target)) {
                                    event.preventDefault();
                                    return;
                                  }
                                  event.dataTransfer.effectAllowed = "move";
                                  event.dataTransfer.setData("text/plain", String(weaponIndex));
                                  setDraggingWeaponIndex(weaponIndex);
                                }}
                                onDragEnd={() => {
                                  setDraggingWeaponIndex(null);
                                  setWeaponDragOverIndex(null);
                                }}
                                onClick={(event) => {
                                  const target = event.target as HTMLElement;
                                  if (target.closest("[data-no-expand='true']")) return;
                                  setWeaponExpanded((prev) => ({ ...prev, [key]: !expanded }));
                                }}
                              >
                                <span>{weapon.name || "Unnamed"}</span>
                                <span>{skillLabelById[weapon.skillId ?? ""] ?? weapon.skillId ?? "-"}</span>
                                <span>{weapon.useDC ?? 0}</span>
                                <span>{weapon.damage ?? 0}</span>
                                <span>{weapon.range ?? "-"}</span>
                                <span>{weapon.damageType || "-"}</span>
                                {ammoEditable ? (
                                  <div className="inline row-controls" data-no-expand="true">
                                    <button className="ghost" onClick={() => nudgeWeaponAmmo(weaponIndex, -1)}>
                                      -
                                    </button>
                                    <span>{weapon.ammo ?? 0}</span>
                                    <button
                                      className="ghost icon-only"
                                      onClick={() => reloadWeaponAmmo(weaponIndex)}
                                      title="Reload"
                                      aria-label="Reload"
                                    >
                                      <svg viewBox="0 0 24 24" aria-hidden="true">
                                        <path
                                          d="M20 12a8 8 0 1 1-2.4-5.7"
                                          fill="none"
                                          stroke="currentColor"
                                          strokeWidth="2"
                                          strokeLinecap="round"
                                        />
                                        <path d="M20 4v5h-5" fill="none" stroke="currentColor" strokeWidth="2" />
                                      </svg>
                                    </button>
                                  </div>
                                ) : (
                                  <span>-</span>
                                )}
                                <div className="weapon-keywords-inline" data-no-expand="true">
                                  {(weapon.keywords ?? []).length ? (weapon.keywords ?? []).map((keyword) => (
                                    <button
                                      type="button"
                                      key={keyword}
                                      className="keyword-chip"
                                      title={resolveWeaponKeywordTooltip(keyword)}
                                      aria-label={`${keyword}: ${resolveWeaponKeywordTooltip(keyword)}`}
                                    >
                                      {keyword}
                                    </button>
                                  )) : (
                                    <span>-</span>
                                  )}
                                </div>
                                <div className="inline row-controls" data-no-expand="true">
                                  <button
                                    className={`${equipped ? "primary" : "ghost"} weapon-action-btn`}
                                    onClick={() => toggleWeaponEquip(weaponIndex)}
                                  >
                                    {equipped ? "Unequip" : "Equip"}
                                  </button>
                                  <button
                                    className="ghost danger weapon-action-btn"
                                    title={
                                      gearAcquisitionMode === "buy"
                                        ? `Sell (${unitCost(weapon.cost)} credits)`
                                        : "Remove"
                                    }
                                    onClick={() =>
                                      removeWeapon(weaponIndex, { sell: gearAcquisitionMode === "buy" })
                                    }
                                  >
                                    {gearAcquisitionMode === "buy"
                                      ? `Sell (${unitCost(weapon.cost)} credits)`
                                      : "Remove"}
                                  </button>
                                </div>
                              </div>
                              {expanded ? (
                                <div className="gear-expand">
                                  <div className="grid three">
                                    <div>
                                      <label>Name</label>
                                      <input
                                        value={weapon.name ?? ""}
                                        onChange={(e) => updateWeapon(weaponIndex, { name: e.target.value })}
                                      />
                                    </div>
                                    <div>
                                      <label>Skill</label>
                                      <select
                                        value={weapon.skillId ?? ""}
                                        onChange={(e) => updateWeapon(weaponIndex, { skillId: e.target.value })}
                                      >
                                        <option value="">Unspecified</option>
                                        {Object.entries(skillLabelById)
                                          .sort((a, b) => a[1].localeCompare(b[1]))
                                          .map(([id, label]) => (
                                            <option key={id} value={id}>
                                              {label}
                                            </option>
                                          ))}
                                      </select>
                                    </div>
                                    <div>
                                      <label>Use DC</label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={weapon.useDC ?? 0}
                                        onChange={(e) =>
                                          updateWeapon(weaponIndex, { useDC: Number(e.target.value) || 0 })
                                        }
                                      />
                                    </div>
                                    <div>
                                      <label>Damage</label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={weapon.damage ?? 0}
                                        onChange={(e) =>
                                          updateWeapon(weaponIndex, { damage: Number(e.target.value) || 0 })
                                        }
                                      />
                                    </div>
                                    <div>
                                      <label>Range</label>
                                      <input
                                        value={weapon.range ?? ""}
                                        onChange={(e) => updateWeapon(weaponIndex, { range: e.target.value })}
                                      />
                                    </div>
                                    <div>
                                      <label>Damage Type</label>
                                      <input
                                        value={weapon.damageType ?? ""}
                                        onChange={(e) => updateWeapon(weaponIndex, { damageType: e.target.value })}
                                        placeholder="Ballistic / Blade / Energy / Explosive"
                                      />
                                    </div>
                                    <div>
                                      <label>Ammo</label>
                                      {ammoEditable ? (
                                        <input
                                          type="number"
                                          min={0}
                                          max={typeof ammoCap === "number" ? ammoCap : undefined}
                                          value={weapon.ammo ?? 0}
                                          onChange={(e) =>
                                            updateWeapon(weaponIndex, { ammo: Number(e.target.value) || 0 })
                                          }
                                        />
                                      ) : (
                                        <input type="text" value="-" readOnly />
                                      )}
                                    </div>
                                    <div>
                                      <label>Bulk</label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={weapon.bulk ?? 0}
                                        onChange={(e) =>
                                          updateWeapon(weaponIndex, { bulk: Number(e.target.value) || 0 })
                                        }
                                      />
                                    </div>
                                    <div>
                                      <label>Cost</label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={weapon.cost ?? 0}
                                        onChange={(e) =>
                                          updateWeapon(weaponIndex, { cost: Number(e.target.value) || 0 })
                                        }
                                      />
                                    </div>
                                    <div>
                                      <label>Req</label>
                                      <input
                                        value={weapon.req ?? ""}
                                        onChange={(e) => updateWeapon(weaponIndex, { req: e.target.value })}
                                      />
                                    </div>
                                  </div>
                                  <div className="gameplay-block">
                                    {renderGameplayTags(weapon.gameplayEffects, (effectIndex) => {
                                      const next = [...(weapon.gameplayEffects ?? [])];
                                      next.splice(effectIndex, 1);
                                      setWeaponGameplayEffects(weaponIndex, next);
                                    })}
                                    {draft.open ? (
                                      <div className="gameplay-editor">
                                        <select
                                          value={draft.category}
                                          onChange={(e) => {
                                            const category = e.target.value as GameplayCategory;
                                            const target = categoryTargetOptions(category)[0]?.key ?? "";
                                            setWeaponGameplayDrafts((prev) => ({
                                              ...prev,
                                              [key]: { ...draft, category, target },
                                            }));
                                          }}
                                        >
                                          <option value="attribute">Attribute</option>
                                          <option value="inherent_skill">Inherent Skill</option>
                                          <option value="learning_focus_skill">Learning Focus Skill</option>
                                          <option value="other">Other</option>
                                        </select>
                                        <select
                                          value={draft.target}
                                          onChange={(e) =>
                                            setWeaponGameplayDrafts((prev) => ({
                                              ...prev,
                                              [key]: { ...draft, target: e.target.value },
                                            }))
                                          }
                                        >
                                          {categoryTargetOptions(draft.category).map((opt) => (
                                            <option key={opt.key} value={opt.key}>
                                              {opt.label}
                                            </option>
                                          ))}
                                        </select>
                                        <div className="skill-rank-controls">
                                          <button
                                            className="ghost"
                                            onClick={() =>
                                              setWeaponGameplayDrafts((prev) => ({
                                                ...prev,
                                                [key]: { ...draft, amount: Math.max(-5, draft.amount - 1) },
                                              }))
                                            }
                                          >
                                            -
                                          </button>
                                          <input type="number" min={-5} max={5} value={draft.amount} readOnly />
                                          <button
                                            className="ghost"
                                            onClick={() =>
                                              setWeaponGameplayDrafts((prev) => ({
                                                ...prev,
                                                [key]: { ...draft, amount: Math.min(5, draft.amount + 1) },
                                              }))
                                            }
                                          >
                                            +
                                          </button>
                                        </div>
                                        <button
                                          className="ghost"
                                          onClick={() => {
                                            const next = [
                                              ...(weapon.gameplayEffects ?? []),
                                              toGameplayEffect(draft.target, draft.amount),
                                            ];
                                            setWeaponGameplayEffects(weaponIndex, next);
                                            setWeaponGameplayDrafts((prev) => ({
                                              ...prev,
                                              [key]: { ...draft, open: false, amount: 0 },
                                            }));
                                          }}
                                        >
                                          Add
                                        </button>
                                        <button
                                          className="ghost"
                                          onClick={() =>
                                            setWeaponGameplayDrafts((prev) => ({
                                              ...prev,
                                              [key]: { ...draft, open: false, amount: 0 },
                                            }))
                                          }
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : null}
                                    <button
                                      className="ghost"
                                      onClick={() =>
                                        setWeaponGameplayDrafts((prev) => ({
                                          ...prev,
                                          [key]: defaultDraft(true),
                                        }))
                                      }
                                    >
                                      Add Gameplay Effect
                                    </button>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="gear-section stack">
                    <h3>Armour</h3>
                    <div className="gear-picker">
                      <div>
                        <label>Search Armour</label>
                        <input
                          value={armourSearch}
                          onChange={(e) => {
                            const next = e.target.value;
                            setArmourSearch(next);
                            const options = buildArmourOptions(next);
                            if (!options.find((opt) => opt.key === armourPickId)) {
                              setArmourPickId(options[0]?.key ?? "");
                            }
                          }}
                          placeholder="Search armour"
                        />
                      </div>
                      <div>
                        <label>Armour Catalog</label>
                        <select value={armourPickId} onChange={(e) => setArmourPickId(e.target.value)}>
                          {buildArmourOptions(armourSearch).map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="gear-actions">
                        <label>&nbsp;</label>
                        <div className="inline wrap catalog-actions">
                          <button
                            className="ghost"
                            onClick={() => openCatalogPreview("armour")}
                            disabled={!selectedArmourEntry}
                          >
                            Preview
                          </button>
                          <button
                            className="ghost"
                            onClick={equipArmour}
                            disabled={
                              gearAcquisitionMode === "buy" &&
                              !purchasePreview(selectedArmourEntry?.cost).affordable
                            }
                          >
                            {gearAcquisitionMode === "buy"
                              ? "Buy Armour"
                              : "Add Armour"}
                          </button>
                        </div>
                      </div>
                    </div>
                    {filteredArmourRows.length === 0 ? (
                      <p className="muted">
                        {(armourCollection ?? []).length === 0
                          ? "No armour equipped."
                          : "No armour matches your search."}
                      </p>
                    ) : (
                      <div className="gear-list">
                        <div className="gear-row gear-row-header armour-row">
                          <span>Name</span>
                          <span>Protection</span>
                          <span>Bulk</span>
                          <span>Cost</span>
                          <span>Actions</span>
                        </div>
                        {filteredArmourRows.map(({ armor, key }) => {
                          const expanded = Boolean(armourExpanded[key]);
                          const isEquipped =
                            sheet.equippedArmourId === armor.id ||
                            (!sheet.equippedArmourId && activeArmour?.id === armor.id);
                          const draft = armourGameplayDrafts[key] ?? defaultDraft(false);
                          return (
                            <div
                              key={key}
                              className={`gear-card cut-corner-padded ${expanded ? "expanded" : "collapsed"}${
                                isEquipped ? " equipped" : ""
                              }`}
                              onClick={() =>
                                setArmourExpanded((prev) => ({ ...prev, [key]: !expanded }))
                              }
                            >
                              <div className="gear-row armour-row gear-row-interactive">
                                <span>{armor.name || "Armour"}</span>
                                <span>{armor.protection ?? 0}</span>
                                <span>{armor.bulk ?? 0}</span>
                                <span>{armor.cost ?? 0}</span>
                                <div className="row-controls" data-no-expand="true">
                                  <button
                                    className={`${isEquipped ? "primary" : "ghost"} armour-action-btn`}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      setEquippedArmourById(armor.id);
                                    }}
                                  >
                                    {isEquipped ? "Equipped" : "Equip"}
                                  </button>
                                  <button
                                    className="ghost danger armour-action-btn"
                                    title={
                                      gearAcquisitionMode === "buy"
                                        ? `Sell (${unitCost(armor.cost)} credits)`
                                        : "Remove"
                                    }
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      removeArmourById(armor.id, { sell: gearAcquisitionMode === "buy" });
                                    }}
                                  >
                                    {gearAcquisitionMode === "buy"
                                      ? `Sell (${unitCost(armor.cost)} credits)`
                                      : "Remove"}
                                  </button>
                                </div>
                              </div>
                              {expanded ? (
                                <div className="gear-expand" onClick={(event) => event.stopPropagation()}>
                                  <div className="grid three">
                                    <div>
                                      <label>Name</label>
                                      <input
                                        value={armor.name ?? ""}
                                        onChange={(e) => updateArmourById(armor.id, { name: e.target.value })}
                                      />
                                    </div>
                                    <div>
                                      <label>Protection</label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={armor.protection ?? 0}
                                        onChange={(e) =>
                                          updateArmourById(armor.id, {
                                            protection: Number(e.target.value) || 0,
                                          })
                                        }
                                      />
                                    </div>
                                    <div>
                                      <label>Bulk</label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={armor.bulk ?? 0}
                                        onChange={(e) =>
                                          updateArmourById(armor.id, { bulk: Number(e.target.value) || 0 })
                                        }
                                      />
                                    </div>
                                    <div>
                                      <label>Durability</label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={armor.durability?.current ?? 0}
                                        onChange={(e) =>
                                          updateArmourById(armor.id, {
                                            durability: {
                                              current: Number(e.target.value) || 0,
                                              max: armor.durability?.max ?? 0,
                                            },
                                          })
                                        }
                                      />
                                    </div>
                                    <div>
                                      <label>Durability (max)</label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={armor.durability?.max ?? 0}
                                        onChange={(e) =>
                                          updateArmourById(armor.id, {
                                            durability: {
                                              current: armor.durability?.current ?? 0,
                                              max: Number(e.target.value) || 0,
                                            },
                                          })
                                        }
                                      />
                                    </div>
                                    <div>
                                      <label>Cost</label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={armor.cost ?? 0}
                                        onChange={(e) =>
                                          updateArmourById(armor.id, { cost: Number(e.target.value) || 0 })
                                        }
                                      />
                                    </div>
                                    <div>
                                      <label>Req</label>
                                      <input
                                        value={armor.req ?? ""}
                                        onChange={(e) => updateArmourById(armor.id, { req: e.target.value })}
                                      />
                                    </div>
                                    <div className="span-2">
                                      <label>Special</label>
                                      <textarea
                                        value={armor.special ?? ""}
                                        onChange={(e) =>
                                          updateArmourById(armor.id, { special: e.target.value })
                                        }
                                      />
                                    </div>
                                  </div>
                                  <div className="gameplay-block">
                                    {renderGameplayTags(armor.gameplayEffects, (effectIndex) => {
                                      const next = [...(armor.gameplayEffects ?? [])];
                                      next.splice(effectIndex, 1);
                                      setArmourGameplayEffectsById(armor.id, next);
                                    })}
                                    {draft.open ? (
                                      <div className="gameplay-editor">
                                        <select
                                          value={draft.category}
                                          onChange={(e) => {
                                            const category = e.target.value as GameplayCategory;
                                            const target = categoryTargetOptions(category)[0]?.key ?? "";
                                            setArmourGameplayDrafts((prev) => ({
                                              ...prev,
                                              [key]: { ...draft, category, target },
                                            }));
                                          }}
                                        >
                                          <option value="attribute">Attribute</option>
                                          <option value="inherent_skill">Inherent Skill</option>
                                          <option value="learning_focus_skill">Learning Focus Skill</option>
                                          <option value="other">Other</option>
                                        </select>
                                        <select
                                          value={draft.target}
                                          onChange={(e) =>
                                            setArmourGameplayDrafts((prev) => ({
                                              ...prev,
                                              [key]: { ...draft, target: e.target.value },
                                            }))
                                          }
                                        >
                                          {categoryTargetOptions(draft.category).map((opt) => (
                                            <option key={opt.key} value={opt.key}>
                                              {opt.label}
                                            </option>
                                          ))}
                                        </select>
                                        <div className="skill-rank-controls">
                                          <button
                                            className="ghost"
                                            onClick={() =>
                                              setArmourGameplayDrafts((prev) => ({
                                                ...prev,
                                                [key]: { ...draft, amount: Math.max(-5, draft.amount - 1) },
                                              }))
                                            }
                                          >
                                            -
                                          </button>
                                          <input type="number" min={-5} max={5} value={draft.amount} readOnly />
                                          <button
                                            className="ghost"
                                            onClick={() =>
                                              setArmourGameplayDrafts((prev) => ({
                                                ...prev,
                                                [key]: { ...draft, amount: Math.min(5, draft.amount + 1) },
                                              }))
                                            }
                                          >
                                            +
                                          </button>
                                        </div>
                                        <button
                                          className="ghost"
                                          onClick={() => {
                                            setArmourGameplayEffectsById(armor.id, [
                                              ...(armor.gameplayEffects ?? []),
                                              toGameplayEffect(draft.target, draft.amount),
                                            ]);
                                            setArmourGameplayDrafts((prev) => ({
                                              ...prev,
                                              [key]: { ...draft, open: false, amount: 0 },
                                            }));
                                          }}
                                        >
                                          Add
                                        </button>
                                        <button
                                          className="ghost"
                                          onClick={() =>
                                            setArmourGameplayDrafts((prev) => ({
                                              ...prev,
                                              [key]: { ...draft, open: false, amount: 0 },
                                            }))
                                          }
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : null}
                                    <button
                                      className="ghost"
                                      onClick={() =>
                                        setArmourGameplayDrafts((prev) => ({
                                          ...prev,
                                          [key]: defaultDraft(true),
                                        }))
                                      }
                                    >
                                      Add Gameplay Effect
                                    </button>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="gear-section stack">
                    <h3>Items</h3>
                    <div className="gear-picker">
                      <div>
                        <label>Gear Type</label>
                        <select
                          value={gearPickType}
                          onChange={(e) => {
                            const nextType = e.target.value as GearType;
                            setGearPickType(nextType);
                            const options = buildGearOptions(nextType, gearSearch);
                            setGearPickName(options[0]?.key ?? "");
                          }}
                        >
                          <option value="item">Item</option>
                          <option value="cyberware">Cyberware</option>
                          <option value="narcotics">Narcotics</option>
                          <option value="hacker_gear">Hacker Gear</option>
                        </select>
                      </div>
                      <div>
                        <label>Catalog</label>
                        <select value={gearPickName} onChange={(e) => setGearPickName(e.target.value)}>
                          {buildGearOptions(gearPickType, gearSearch).map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="gear-actions">
                        <label>&nbsp;</label>
                        <div className="inline wrap catalog-actions">
                          <button
                            className="ghost"
                            onClick={() => openCatalogPreview("gear")}
                            disabled={!selectedGearEntry}
                          >
                            Preview
                          </button>
                          <button
                            className="ghost"
                            onClick={addSelectedGear}
                            disabled={
                              gearAcquisitionMode === "buy" &&
                              !purchasePreview(selectedGearEntry?.cost).affordable
                            }
                          >
                            {gearAcquisitionMode === "buy"
                              ? "Buy Gear"
                              : "Add Gear"}
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className="gear-tools">
                      <div>
                        <label>Search Catalog</label>
                        <input
                          value={gearSearch}
                          onChange={(e) => {
                            const next = e.target.value;
                            setGearSearch(next);
                            const options = buildGearOptions(gearPickType, next);
                            if (!options.find((opt) => opt.key === gearPickName)) {
                              setGearPickName(options[0]?.key ?? "");
                            }
                          }}
                          placeholder="Search gear"
                        />
                      </div>
                      <div>
                        <label>Custom Gear Type</label>
                        <select
                          value={customGearType}
                          onChange={(e) => setCustomGearType(e.target.value as GearType)}
                        >
                          <option value="item">Item</option>
                          <option value="cyberware">Cyberware</option>
                          <option value="narcotics">Narcotics</option>
                          <option value="hacker_gear">Hacker Gear</option>
                        </select>
                      </div>
                      <div className="gear-actions">
                        <label>&nbsp;</label>
                        <button className="ghost" onClick={addCustomGear}>
                          Add Custom
                        </button>
                      </div>
                    </div>
                    {filteredInventoryRows.length === 0 ? (
                      <p className="muted">
                        {(sheet.inventory ?? []).length === 0
                          ? "No inventory items yet."
                          : "No inventory items match your search."}
                      </p>
                    ) : (
                      <div className="gear-list">
                        <div className="gear-row gear-row-header">
                          <span>Name</span>
                          <span>Type</span>
                          <span>Bulk</span>
                          <span>Quantity</span>
                          <span>Uses</span>
                          <span>Cost</span>
                          <span>Actions</span>
                        </div>
                        {filteredInventoryRows.map(({ gear, index: inventoryIndex }) => {
                          const key = inventoryRowKey(gear, inventoryIndex);
                          const expanded = Boolean(inventoryExpanded[key]);
                          const draft = inventoryGameplayDrafts[key] ?? defaultDraft(false);
                          return (
                            <div
                              className={`gear-card cut-corner-padded ${expanded ? "expanded" : "collapsed"}${
                                draggingInventoryIndex === inventoryIndex ? " dragging" : ""
                              }${inventoryDragOverIndex === inventoryIndex ? " drag-over" : ""}`}
                              key={key}
                              onDragOver={(event) => {
                                event.preventDefault();
                                event.dataTransfer.dropEffect = "move";
                                const fromRaw = event.dataTransfer.getData("text/plain");
                                const parsed = Number(fromRaw);
                                const from = Number.isFinite(parsed) ? parsed : draggingInventoryIndex;
                                if (from === null) return;
                                const now = Date.now();
                                if (
                                  from !== inventoryIndex &&
                                  inventoryDragOverIndex !== inventoryIndex &&
                                  now - inventoryDragReorderAt.current > 80
                                ) {
                                  reorderInventory(from, inventoryIndex);
                                  setDraggingInventoryIndex(inventoryIndex);
                                  inventoryDragReorderAt.current = now;
                                }
                                setInventoryDragOverIndex(inventoryIndex);
                              }}
                              onDragLeave={() => setInventoryDragOverIndex(null)}
                              onDrop={(event) => {
                                const fromRaw = event.dataTransfer.getData("text/plain");
                                const parsed = Number(fromRaw);
                                const from = Number.isFinite(parsed) ? parsed : draggingInventoryIndex;
                                if (from === null) return;
                                setDraggingInventoryIndex(null);
                                setInventoryDragOverIndex(null);
                              }}
                            >
                              <div
                                className="gear-row gear-row-interactive"
                                draggable
                                onDragStart={(event) => {
                                  if (isInteractiveDragTarget(event.target)) {
                                    event.preventDefault();
                                    return;
                                  }
                                  event.dataTransfer.effectAllowed = "move";
                                  event.dataTransfer.setData("text/plain", String(inventoryIndex));
                                  setDraggingInventoryIndex(inventoryIndex);
                                }}
                                onDragEnd={() => {
                                  setDraggingInventoryIndex(null);
                                  setInventoryDragOverIndex(null);
                                }}
                                onClick={(event) => {
                                  const target = event.target as HTMLElement;
                                  if (target.closest("[data-no-expand='true']")) return;
                                  setInventoryExpanded((prev) => ({ ...prev, [key]: !expanded }));
                                }}
                              >
                                <span>{gear.name || "Unnamed"}</span>
                                <span>{gear.type}</span>
                                <span>{gear.bulk ?? 0}</span>
                                <div className="inline row-controls" data-no-expand="true">
                                  <button
                                    className="ghost"
                                    title={
                                      gearAcquisitionMode === "buy"
                                        ? `Sell (${unitCost(gear.cost)} credits)`
                                        : "Decrease quantity"
                                    }
                                    onClick={() => adjustInventoryQuantity(inventoryIndex, -1)}
                                  >
                                    -
                                  </button>
                                  <span>{gear.quantity ?? 1}</span>
                                  <button
                                    className="ghost"
                                    title={
                                      gearAcquisitionMode === "buy"
                                        ? `Buy (${unitCost(gear.cost)} credits)`
                                        : "Increase quantity"
                                    }
                                    disabled={
                                      gearAcquisitionMode === "buy" && !canAffordCost(unitCost(gear.cost))
                                    }
                                    onClick={() => adjustInventoryQuantity(inventoryIndex, 1)}
                                  >
                                    +
                                  </button>
                                </div>
                                <span>{"uses" in gear ? gear.uses ?? "-" : "-"}</span>
                                <span>{gear.cost ?? 0}</span>
                                <button
                                  data-no-expand="true"
                                  className="ghost danger"
                                  title={
                                    gearAcquisitionMode === "buy"
                                      ? `Sell (${unitCost(gear.cost) * Math.max(1, gear.quantity ?? 1)} credits)`
                                      : "Remove"
                                  }
                                  onClick={() =>
                                    removeInventoryItem(inventoryIndex, { sell: gearAcquisitionMode === "buy" })
                                  }
                                >
                                  {gearAcquisitionMode === "buy"
                                    ? `Sell (${unitCost(gear.cost) * Math.max(1, gear.quantity ?? 1)} credits)`
                                    : "Remove"}
                                </button>
                              </div>
                              {expanded ? (
                                <div className="gear-expand">
                                  <div className="grid three">
                                    <div>
                                      <label>Name</label>
                                      <input
                                        value={gear.name ?? ""}
                                        onChange={(e) =>
                                          updateInventoryItem(inventoryIndex, { name: e.target.value })
                                        }
                                      />
                                    </div>
                                    <div>
                                      <label>Quantity</label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={gear.quantity ?? 1}
                                        onChange={(e) =>
                                          updateInventoryItem(inventoryIndex, {
                                            quantity: Math.max(0, Number(e.target.value) || 0),
                                          })
                                        }
                                      />
                                    </div>
                                    <div>
                                      <label>Bulk</label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={gear.bulk ?? 0}
                                        onChange={(e) =>
                                          updateInventoryItem(inventoryIndex, { bulk: Number(e.target.value) || 0 })
                                        }
                                      />
                                    </div>
                                    <div>
                                      <label>Cost</label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={gear.cost ?? 0}
                                        onChange={(e) =>
                                          updateInventoryItem(inventoryIndex, { cost: Number(e.target.value) || 0 })
                                        }
                                      />
                                    </div>
                                    {gear.type === "item" ? (
                                      <>
                                        <div>
                                          <label>Uses</label>
                                          <input
                                            value={gear.uses ?? ""}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, { uses: e.target.value })
                                            }
                                          />
                                        </div>
                                        <div className="span-2">
                                          <label>Effect</label>
                                          <textarea
                                            value={gear.effect ?? ""}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, { effect: e.target.value })
                                            }
                                          />
                                        </div>
                                      </>
                                    ) : null}
                                    {gear.type === "cyberware" ? (
                                      <>
                                        <div>
                                          <label>Tier</label>
                                          <input
                                            type="number"
                                            min={0}
                                            value={gear.tier ?? 0}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, {
                                                tier: Number(e.target.value) || 0,
                                              })
                                            }
                                          />
                                        </div>
                                        <div>
                                          <label>Install Difficulty</label>
                                          <input
                                            type="number"
                                            min={0}
                                            value={gear.installationDifficulty ?? 0}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, {
                                                installationDifficulty: Number(e.target.value) || 0,
                                              })
                                            }
                                          />
                                        </div>
                                        <div>
                                          <label>Requirements</label>
                                          <input
                                            value={gear.requirements ?? ""}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, {
                                                requirements: e.target.value,
                                              })
                                            }
                                          />
                                        </div>
                                        <div>
                                          <label>Physical Impact</label>
                                          <input
                                            value={gear.physicalImpact ?? ""}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, {
                                                physicalImpact: e.target.value,
                                              })
                                            }
                                          />
                                        </div>
                                        <div className="span-2">
                                          <label>Effect</label>
                                          <textarea
                                            value={gear.effect ?? ""}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, { effect: e.target.value })
                                            }
                                          />
                                        </div>
                                      </>
                                    ) : null}
                                    {gear.type === "narcotics" ? (
                                      <>
                                        <div>
                                          <label>Uses</label>
                                          <input
                                            type="number"
                                            min={0}
                                            value={gear.uses ?? 0}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, {
                                                uses: Number(e.target.value) || 0,
                                              })
                                            }
                                          />
                                        </div>
                                        <div>
                                          <label>Addiction Score</label>
                                          <input
                                            type="number"
                                            min={0}
                                            value={gear.addictionScore ?? 0}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, {
                                                addictionScore: Number(e.target.value) || 0,
                                              })
                                            }
                                          />
                                        </div>
                                        <div>
                                          <label>Legality</label>
                                          <input
                                            value={gear.legality ?? ""}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, { legality: e.target.value })
                                            }
                                          />
                                        </div>
                                        <div className="span-2">
                                          <label>Effect</label>
                                          <textarea
                                            value={gear.effect ?? ""}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, { effect: e.target.value })
                                            }
                                          />
                                        </div>
                                      </>
                                    ) : null}
                                    {gear.type === "hacker_gear" ? (
                                      <>
                                        <div>
                                          <label>System Tier Access</label>
                                          <input
                                            type="number"
                                            min={0}
                                            value={gear.systemTierAccess ?? 0}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, {
                                                systemTierAccess: Number(e.target.value) || 0,
                                              })
                                            }
                                          />
                                        </div>
                                        <div>
                                          <label>Max Software Tier</label>
                                          <input
                                            type="number"
                                            min={0}
                                            value={gear.maxSoftwareTier ?? 0}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, {
                                                maxSoftwareTier: Number(e.target.value) || 0,
                                              })
                                            }
                                          />
                                        </div>
                                        <div>
                                          <label>Tier</label>
                                          <input
                                            type="number"
                                            min={0}
                                            value={gear.tier ?? 0}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, {
                                                tier: Number(e.target.value) || 0,
                                              })
                                            }
                                          />
                                        </div>
                                        <div className="span-2">
                                          <label>Notes</label>
                                          <textarea
                                            value={gear.notes ?? ""}
                                            onChange={(e) =>
                                              updateInventoryItem(inventoryIndex, { notes: e.target.value })
                                            }
                                          />
                                        </div>
                                      </>
                                    ) : null}
                                  </div>
                                  <div className="gameplay-block">
                                    {renderGameplayTags(gear.gameplayEffects, (effectIndex) => {
                                      const next = [...(gear.gameplayEffects ?? [])];
                                      next.splice(effectIndex, 1);
                                      setInventoryGameplayEffects(inventoryIndex, next);
                                    })}
                                    {draft.open ? (
                                      <div className="gameplay-editor">
                                        <select
                                          value={draft.category}
                                          onChange={(e) => {
                                            const category = e.target.value as GameplayCategory;
                                            const target = categoryTargetOptions(category)[0]?.key ?? "";
                                            setInventoryGameplayDrafts((prev) => ({
                                              ...prev,
                                              [key]: { ...draft, category, target },
                                            }));
                                          }}
                                        >
                                          <option value="attribute">Attribute</option>
                                          <option value="inherent_skill">Inherent Skill</option>
                                          <option value="learning_focus_skill">Learning Focus Skill</option>
                                          <option value="other">Other</option>
                                        </select>
                                        <select
                                          value={draft.target}
                                          onChange={(e) =>
                                            setInventoryGameplayDrafts((prev) => ({
                                              ...prev,
                                              [key]: { ...draft, target: e.target.value },
                                            }))
                                          }
                                        >
                                          {categoryTargetOptions(draft.category).map((opt) => (
                                            <option key={opt.key} value={opt.key}>
                                              {opt.label}
                                            </option>
                                          ))}
                                        </select>
                                        <div className="skill-rank-controls">
                                          <button
                                            className="ghost"
                                            onClick={() =>
                                              setInventoryGameplayDrafts((prev) => ({
                                                ...prev,
                                                [key]: { ...draft, amount: Math.max(-5, draft.amount - 1) },
                                              }))
                                            }
                                          >
                                            -
                                          </button>
                                          <input type="number" min={-5} max={5} value={draft.amount} readOnly />
                                          <button
                                            className="ghost"
                                            onClick={() =>
                                              setInventoryGameplayDrafts((prev) => ({
                                                ...prev,
                                                [key]: { ...draft, amount: Math.min(5, draft.amount + 1) },
                                              }))
                                            }
                                          >
                                            +
                                          </button>
                                        </div>
                                        <button
                                          className="ghost"
                                          onClick={() => {
                                            const next = [
                                              ...(gear.gameplayEffects ?? []),
                                              toGameplayEffect(draft.target, draft.amount),
                                            ];
                                            setInventoryGameplayEffects(inventoryIndex, next);
                                            setInventoryGameplayDrafts((prev) => ({
                                              ...prev,
                                              [key]: { ...draft, open: false, amount: 0 },
                                            }));
                                          }}
                                        >
                                          Add
                                        </button>
                                        <button
                                          className="ghost"
                                          onClick={() =>
                                            setInventoryGameplayDrafts((prev) => ({
                                              ...prev,
                                              [key]: { ...draft, open: false, amount: 0 },
                                            }))
                                          }
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : null}
                                    <button
                                      className="ghost"
                                      onClick={() =>
                                        setInventoryGameplayDrafts((prev) => ({
                                          ...prev,
                                          [key]: defaultDraft(true),
                                        }))
                                      }
                                    >
                                      Add Gameplay Effect
                                    </button>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        )}

        {step === "review" && (
          <div className="stack review-layout">
            <div className="review-hero">
              <h2>{sheet.name || "Unnamed Character"}</h2>
              <p className="muted">{sheet.motivation || "Motivation missing"}</p>
              <div className="review-hero-meta">
                <span className="review-tag">Background: {reviewBackgroundTag}</span>
                <span className="review-tag">Focus: {learningFocusLabel}</span>
                <span className="review-tag">Loadout: {reviewLoadoutCount} entries</span>
              </div>
            </div>

            <div className="review-metrics">
              <div className="review-pill">
                <span>Credits</span>
                <strong>{sheet.credits ?? 0}</strong>
              </div>
              <div className="review-pill">
                <span>Total Bulk</span>
                <strong>{gearTotals.bulk}</strong>
              </div>
              <div className="review-pill">
                <span>CUF</span>
                <strong>{sheet.stress?.cuf ?? 0}</strong>
              </div>
              <div className="review-pill">
                <span>Speed</span>
                <strong>{derivedStats.speed}</strong>
              </div>
              <div className="review-pill">
                <span>Capacity</span>
                <strong>{derivedStats.capacity}</strong>
              </div>
              <div className="review-pill">
                <span>Skill Remaining</span>
                <strong>{reviewSkillRemaining}</strong>
              </div>
              <div className="review-pill">
                <span>Skill Spent</span>
                <strong>{reviewSkillSpent}</strong>
              </div>
            </div>

            <div className="review-grid">
              <section className="review-card">
                <h3>Attributes</h3>
                <ul className="review-list">
                  {Object.entries(ATTRIBUTE_LABELS).map(([key, short]) => (
                    <li key={key}>
                      <span>{ATTRIBUTE_FULL_LABELS[key as AttributeKey]}</span>
                      <strong>{sheet.attributes[key as AttributeKey]}</strong>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="review-card">
                <h3>Skills</h3>
                <ul className="review-list">
                  {Object.keys(sheet.skills ?? {}).length ? (
                    Object.entries(sheet.skills ?? {})
                      .sort((a, b) => a[0].localeCompare(b[0]))
                      .map(([key, rank]) => (
                        <li key={key}>
                          <span>{skillLabelById[key] ?? key}</span>
                          <strong>{rank}</strong>
                        </li>
                      ))
                  ) : (
                    <li>
                      <span>None</span>
                    </li>
                  )}
                </ul>
              </section>

              <section className="review-card">
                <h3>Equipment</h3>
                <ul className="review-list">
                  {(sheet.weapons ?? []).map((weapon, idx) => (
                    <li key={`weapon-${weapon.id ?? idx}`}>
                      <span>{weapon.name || "Unnamed Weapon"}</span>
                      <strong>Weapon</strong>
                    </li>
                  ))}
                  {armourCollection.map((armor, idx) => (
                    <li key={`armour-${armor.id ?? idx}`}>
                      <span>{armor.name || "Armour"}</span>
                      <strong>{activeArmour?.id === armor.id ? "Armour (Equipped)" : "Armour"}</strong>
                    </li>
                  ))}
                  {(sheet.inventory ?? []).map((gear, idx) => (
                    <li key={gear.id ?? String(idx)}>
                      <span>{gear.name || "Unnamed Item"}</span>
                      <strong>{gear.type}</strong>
                    </li>
                  ))}
                  {(sheet.weapons ?? []).length === 0 && armourCollection.length === 0 && (sheet.inventory ?? []).length === 0 ? (
                    <li>
                      <span>None</span>
                    </li>
                  ) : null}
                </ul>
              </section>

              <section className="review-card">
                <h3>Health</h3>
                <ul className="review-list">
                  <li>
                    <span>Stress (Current)</span>
                    <strong>{sheet.stress?.current ?? 0}</strong>
                  </li>
                  <li>
                    <span>Wounds (Light)</span>
                    <strong>{sheet.wounds?.light ?? 0}</strong>
                  </li>
                  <li>
                    <span>Wounds (Moderate)</span>
                    <strong>{sheet.wounds?.moderate ?? 0}</strong>
                  </li>
                  <li>
                    <span>Wounds (Heavy)</span>
                    <strong>{sheet.wounds?.heavy ?? 0}</strong>
                  </li>
                </ul>
              </section>

              <section className="review-card">
                <h3>Nanomancy</h3>
                <ul className="review-list">
                  <li>
                    <span>Feat</span>
                    <strong>{nanomancyUnlocked ? "Unlocked" : "Not learned"}</strong>
                  </li>
                  <li>
                    <span>Primary Field</span>
                    <strong>
                      {sheet.nanomancy?.primaryField
                        ? fieldLabel(sheet.nanomancy.primaryField as NanomancyField)
                        : "-"}
                    </strong>
                  </li>
                  <li>
                    <span>Preferred ND</span>
                    <strong>{sheet.nanomancy?.preferredND ?? "-"}</strong>
                  </li>
                  <li>
                    <span>Known Effects</span>
                    <strong>{(sheet.nanomancy?.knownEffects ?? []).length}</strong>
                  </li>
                </ul>
              </section>
            </div>

            <div className="review-card">
              <h3>Notes</h3>
              <textarea
                value={sheet.notes}
                onChange={(e) => updateSheet({ ...sheet, notes: e.target.value })}
              />
            </div>
          </div>
        )}
        <div className="steps-nav in-card">
          <button className="ghost" onClick={goPrev} disabled={currentStepIndex === 0}>
            Previous
          </button>
          <button
            className="primary"
            onClick={() => {
              if (currentStepIndex === visibleSteps.length - 1) {
                void openSaveMenu();
                return;
              }
              goNext();
            }}
          >
            {currentStepIndex === visibleSteps.length - 1 ? "Save" : "Next"}
          </button>
        </div>
      </section>


      {renderFooter()}

      {randomWizardOpen ? (
        <div
          className="modal"
          onPointerDown={handleModalBackdropPointerDown}
          onPointerUp={(event) => handleModalBackdropPointerUp(event, () => setRandomWizardOpen(false))}
          onPointerCancel={handleModalBackdropPointerCancel}
        >
          <div className="modal-card cut-corner-padded" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2>Random Character Wizard</h2>
              <button className="ghost" onClick={() => setRandomWizardOpen(false)}>
                Close
              </button>
            </div>
            <p className="muted">
              Generate a full draft character from skill budget + learning focus.
            </p>
            <div className="grid two">
              <div>
                <label>Skill Points To Spend</label>
                <input
                  type="number"
                  min={0}
                  value={randomWizardSkillPoints}
                  onChange={(event) => setRandomWizardSkillPoints(Math.max(0, Math.trunc(Number(event.target.value) || 0)))}
                />
              </div>
              <div>
                <label>Learning Focus</label>
                <select
                  value={randomWizardFocus}
                  onChange={(event) => setRandomWizardFocus(event.target.value as LearningFocus)}
                >
                  <option value="combat">Combat</option>
                  <option value="education">Education</option>
                  <option value="vehicles">Vehicles</option>
                </select>
              </div>
            </div>
            <p className="muted">
              Focused skills receive most of the points. Inherent skills are also weighted by focus
              (for example, combat favors PHYS/REF, education favors MENT).
            </p>
            {randomWizardError ? <p className="error">{randomWizardError}</p> : null}
            <div className="inline wrap">
              <button className="ghost" onClick={() => setRandomWizardOpen(false)}>
                Cancel
              </button>
              <button className="primary" onClick={generateRandomCharacter}>
                Generate Character
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {saveMenuOpen ? (
        <div
          className="modal"
          onPointerDown={handleModalBackdropPointerDown}
          onPointerUp={(event) => handleModalBackdropPointerUp(event, () => setSaveMenuOpen(false))}
          onPointerCancel={handleModalBackdropPointerCancel}
        >
          <div className="modal-card cut-corner-padded" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2>Save Character</h2>
              <button className="ghost" onClick={() => setSaveMenuOpen(false)}>
                Close
              </button>
            </div>
            <div className="stack">
              <button
                className="primary"
                onClick={() => {
                  if (!user) {
                    setSaveMenuOpen(false);
                    setAuthPostLoginAction("save");
                    setAuthDialogOpen(true);
                    return;
                  }
                  void openSaveOptions("cloud");
                }}
              >
                Save
              </button>
              <button className="ghost" onClick={() => void openSaveOptions("local")}>
                Save (LocalStorage)
              </button>
              <button className="ghost" onClick={() => downloadCharacter(sheet)}>
                Export Whisperspace Character JSON
              </button>
              <button
                className="ghost"
                disabled={!skillsData}
                onClick={() => {
                  if (!skillsData) return;
                  void openPrintPreview(sheet, derivedStats.speed);
                  setSaveMenuOpen(false);
                }}
              >
                Preview Print PDF
              </button>
              <button
                className="ghost"
                disabled={!skillsData}
                onClick={() => {
                  if (!skillsData) return;
                  void exportCharacterPdf(sheet, skillsData, { speed: derivedStats.speed });
                }}
              >
                Export Print PDF
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {renderPrintPreviewModal()}

      {renderAuthDialog()}

      {saveOptionsOpen ? (
        <div
          className="modal"
          onPointerDown={handleModalBackdropPointerDown}
          onPointerUp={(event) => handleModalBackdropPointerUp(event, () => setSaveOptionsOpen(false))}
          onPointerCancel={handleModalBackdropPointerCancel}
        >
          <div className="modal-card cut-corner-padded" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2>{saveTarget === "cloud" ? "Save" : "Save (LocalStorage)"}</h2>
              <button className="ghost" onClick={() => setSaveOptionsOpen(false)}>
                Close
              </button>
            </div>
            <div className="stack">
              {saveTarget === "cloud" ? (
                <div>
                  <label>Visibility</label>
                  <select
                    value={saveVisibility}
                    onChange={(e) => setSaveVisibility(e.target.value as "private" | "public")}
                  >
                    <option value="private">Private (just you)</option>
                    <option value="public">Public</option>
                  </select>
                  <p className="muted">
                    {saveVisibility === "private"
                      ? "Private characters can be viewed only by you."
                      : "Public characters can be viewed by anyone."}
                  </p>
                </div>
              ) : null}
              {saveNewAvailable ? (
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={saveNew}
                    onChange={(e) => setSaveNew(e.target.checked)}
                  />
                  <span>Save as new character</span>
                </label>
              ) : null}
              <button className="primary" onClick={() => void executeSave()}>
                Save
              </button>
            </div>
            {saveError ? <p className="error">{saveError}</p> : null}
          </div>
        </div>
      ) : null}

      {importDialogOpen ? (
        <div
          className="modal"
          onPointerDown={handleModalBackdropPointerDown}
          onPointerUp={(event) => handleModalBackdropPointerUp(event, () => setImportDialogOpen(false))}
          onPointerCancel={handleModalBackdropPointerCancel}
        >
          <div className="modal-card cut-corner-padded" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2>Import Character</h2>
              <button className="ghost" onClick={() => setImportDialogOpen(false)}>
                Close
              </button>
            </div>
            <div
              className={`dropzone ${importDragActive ? "active" : ""}`}
              onDragOver={(event) => {
                event.preventDefault();
                setImportDragActive(true);
              }}
              onDragLeave={(event) => {
                event.preventDefault();
                setImportDragActive(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setImportDragActive(false);
                const file = event.dataTransfer.files?.[0] ?? null;
                void handleImportDrop(file);
              }}
            >
              <p>Drag and drop a character JSON file here</p>
              <label className="ghost">
                Choose File
                <input
                  type="file"
                  accept="application/json"
                  onChange={(event) => void handleImportDrop(event.target.files?.[0] ?? null)}
                />
              </label>
            </div>
          </div>
        </div>
      ) : null}

      {catalogPreview ? (
        <div
          className="modal"
          onPointerDown={handleModalBackdropPointerDown}
          onPointerUp={(event) => handleModalBackdropPointerUp(event, () => setCatalogPreview(null))}
          onPointerCancel={handleModalBackdropPointerCancel}
        >
          <div className="modal-card cut-corner-padded preview-modal-card" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2>{catalogPreview.title}</h2>
              <button className="ghost" onClick={() => setCatalogPreview(null)}>
                Close
              </button>
            </div>
            {(() => {
              const nameRow = catalogPreview.rows.find((row) => row.label === "Name");
              const detailRows = catalogPreview.rows.filter((row) => row.label !== "Name");
              return (
                <>
                  {nameRow ? (
                    <div className="preview-row preview-name-row">
                      <span className="muted">{nameRow.label}</span>
                      <strong>{nameRow.value}</strong>
                    </div>
                  ) : null}
                  <div className="preview-grid two-col">
                    {detailRows.map((row) => (
                      <div key={row.label} className="preview-row">
                        <span className="muted">{row.label}</span>
                        <strong>{row.value}</strong>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      ) : null}

      {creditsModalOpen ? (
        <div
          className="modal"
          onPointerDown={handleModalBackdropPointerDown}
          onPointerUp={(event) => handleModalBackdropPointerUp(event, () => setCreditsModalOpen(false))}
          onPointerCancel={handleModalBackdropPointerCancel}
        >
          <div className="modal-card cut-corner-padded credits-modal-card" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2>Adjust Credits</h2>
              <button className="ghost" onClick={() => setCreditsModalOpen(false)}>
                Close
              </button>
            </div>
            <div className="credits-modal-grid">
              <p><strong>Credits:</strong> {sheet.credits ?? 0}</p>
              <input
                type="number"
                min={0}
                value={creditsAdjustAmount}
                onChange={(e) => setCreditsAdjustAmount(Math.max(0, Number(e.target.value) || 0))}
                placeholder="Amount"
              />
              <button className="ghost" onClick={() => adjustCredits("add")}>
                Add
              </button>
              <button className="ghost" onClick={() => adjustCredits("remove")}>
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {skillPointsModalOpen ? (
        <div
          className="modal"
          onPointerDown={handleModalBackdropPointerDown}
          onPointerUp={(event) =>
            handleModalBackdropPointerUp(event, () => {
              setSkillPointsModalOpen(false);
              setSkillPointsAdjustError("");
            })
          }
          onPointerCancel={handleModalBackdropPointerCancel}
        >
          <div className="modal-card cut-corner-padded credits-modal-card" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2>Adjust Skill Points</h2>
              <button
                className="ghost"
                onClick={() => {
                  setSkillPointsModalOpen(false);
                  setSkillPointsAdjustError("");
                }}
              >
                Close
              </button>
            </div>
            <div className="credits-modal-grid">
              <p><strong>Total:</strong> {sheet.skillPoints ?? 0}</p>
              <p><strong>Spent:</strong> {skillValidation?.spent ?? 0}</p>
              <p><strong>Remaining:</strong> {skillValidation?.remaining ?? 0}</p>
              <input
                type="number"
                min={0}
                value={skillPointsAdjustAmount}
                onChange={(e) => {
                  setSkillPointsAdjustAmount(Math.max(0, Number(e.target.value) || 0));
                  setSkillPointsAdjustError("");
                }}
                placeholder="Amount"
              />
              <button className="ghost" onClick={() => adjustSkillPoints("add")}>
                Add
              </button>
              <button className="ghost" onClick={() => adjustSkillPoints("remove")}>
                Remove
              </button>
              {skillPointsAdjustError ? <span className="error">{skillPointsAdjustError}</span> : null}
            </div>
          </div>
        </div>
      ) : null}


      {renderUnsavedPrompt()}
    </div>
  );
}
