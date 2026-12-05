// Empathy in the builder: the rules data lives in the sdk; this adds the sheet checks.
import type { CharacterSheet } from "./character";
import { EMPATH_PATHS, empathPathForFeat, type EmpathPath } from "@whisperspace/sdk";

/** The Empath paths a character's feats unlock, in rules order. */
export function empathPathsFor(sheet: Pick<CharacterSheet, "feats">): EmpathPath[] {
  const taken = new Set((sheet.feats ?? []).map((feat) => empathPathForFeat(feat.name)).filter(Boolean));
  return EMPATH_PATHS.filter((path) => taken.has(path));
}

export const hasEmpathFeat = (sheet: Pick<CharacterSheet, "feats">) => empathPathsFor(sheet).length > 0;
