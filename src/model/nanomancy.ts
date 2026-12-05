// Nanomancy in the builder: the rules data lives in the sdk; this adds the feat checks.
import type { CharacterSheet } from "./character";
import { NANOMANCY_FEAT_NAME } from "@whisperspace/sdk";

export {
  NANOMANCY_EFFECTS,
  NANOMANCY_FEAT_NAME,
  NANOMANCY_FIELDS,
  nanomancyFieldLabel as fieldLabel,
  type NanomancyEffect,
  type NanomancyField,
} from "@whisperspace/sdk";

export const isNanomancyFeat = (name?: string) =>
  String(name ?? "").trim().toLowerCase() === NANOMANCY_FEAT_NAME.toLowerCase();

export const hasNanomancyFeat = (sheet: CharacterSheet) =>
  (sheet.feats ?? []).some((feat) => isNanomancyFeat(feat.name));
