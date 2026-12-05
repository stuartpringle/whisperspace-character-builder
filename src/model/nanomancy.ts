// Nanomancy rules data used by the builder: fields, range bands and the nanomantic effects.
import type { CharacterSheet } from "./character";


export type NanomancyField = "burner" | "physic" | "kinetic";

export type RangeBand = "Melee" | "Very Near" | "Near" | "Medium" | "Long" | "Very Long" | "Extreme";

export type NanomancyEffect = {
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

export type NanomancyEffectConfig = {
  rangeBand: RangeBand;
  actionsUsed: number;
  counterDc: number;
};

export const RANGE_BANDS: RangeBand[] = ["Melee", "Very Near", "Near", "Medium", "Long", "Very Long", "Extreme"];

export const NANOMANCY_FIELDS: NanomancyField[] = ["burner", "physic", "kinetic"];

export const NANOMANCY_EFFECTS: NanomancyEffect[] = [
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

export const fieldLabel = (field: NanomancyField) => `${field.charAt(0).toUpperCase()}${field.slice(1)}`;

export const NANOMANCY_FEAT_NAME = "Nanomancy";

export const isNanomancyFeat = (name?: string) =>
  String(name ?? "").trim().toLowerCase() === NANOMANCY_FEAT_NAME.toLowerCase();

export const hasNanomancyFeat = (sheet: CharacterSheet) =>
  (sheet.feats ?? []).some((feat) => isNanomancyFeat(feat.name));

export const toBandIndex = (band: RangeBand) => RANGE_BANDS.indexOf(band);

export const resolveNanomancyDC = (dcRule: NanomancyEffect["dc"], nd: number, counterDc: number) => {
  if (dcRule === "9-nd") return Math.max(0, 9 - nd);
  if (dcRule === "counter") return Math.max(0, Math.round(counterDc));
  return dcRule;
};
