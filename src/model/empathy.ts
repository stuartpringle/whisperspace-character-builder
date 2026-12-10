// Empathy in the builder: the rules data lives in the sdk; this adds the sheet checks.
import type { CharacterSheet } from "./character";
import { EMPATH_PATHS, empathPathKeyForFeat } from "@whisperspace/sdk";

/**
 * The Empath paths a character's feats unlock, by key: official paths in rules order, then
 * homebrew paths (a homebrew feat "Empath: Shade" unlocks "shade") in feat order.
 */
export function empathPathsFor(sheet: Pick<CharacterSheet, "feats">): string[] {
  const taken = [...new Set((sheet.feats ?? []).map((feat) => empathPathKeyForFeat(feat.name)).filter((k): k is string => Boolean(k)))];
  const official: string[] = EMPATH_PATHS.filter((path) => taken.includes(path));
  return [...official, ...taken.filter((k) => !official.includes(k))];
}

export const hasEmpathFeat = (sheet: Pick<CharacterSheet, "feats">) => empathPathsFor(sheet).length > 0;
