// Nanomancy rules data used by the builder: fields, range bands and the nanomantic effects.
import type { CharacterSheet } from "./character";


export {
  NANOMANCY_EFFECTS,
  NANOMANCY_FIELDS,
  NANOMANCY_RANGE_BANDS as RANGE_BANDS,
  nanomancyFieldLabel as fieldLabel,
  type NanomancyEffect,
  type NanomancyField,
  type NanomancyRangeBand as RangeBand,
} from "@whisperspace/sdk";
import { NANOMANCY_FEAT_NAME, NANOMANCY_RANGE_BANDS, type NanomancyEffect, type NanomancyRangeBand } from "@whisperspace/sdk";
export { NANOMANCY_FEAT_NAME };

export type NanomancyEffectConfig = {
  rangeBand: NanomancyRangeBand;
  actionsUsed: number;
  counterDc: number;
};


export const isNanomancyFeat = (name?: string) =>
  String(name ?? "").trim().toLowerCase() === NANOMANCY_FEAT_NAME.toLowerCase();

export const hasNanomancyFeat = (sheet: CharacterSheet) =>
  (sheet.feats ?? []).some((feat) => isNanomancyFeat(feat.name));

export const toBandIndex = (band: NanomancyRangeBand) => NANOMANCY_RANGE_BANDS.indexOf(band);

export const resolveNanomancyDC = (dcRule: NanomancyEffect["dc"], nd: number, counterDc: number) => {
  if (dcRule === "9-nd") return Math.max(0, 9 - nd);
  if (dcRule === "counter") return Math.max(0, Math.round(counterDc));
  return dcRule;
};
