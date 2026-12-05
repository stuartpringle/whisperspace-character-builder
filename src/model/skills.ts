import type { AttributeKey } from "./character";

export type LearningFocus = "combat" | "education" | "vehicles";

export type SkillEntry = {
  id: string;
  label: string;
  attribute: AttributeKey;
};

export type SkillsData = {
  version: number;
  inherent: SkillEntry[];
  learned: Record<LearningFocus, SkillEntry[]>;
};

/** Rank caps: inherent skills, learned skills in the chosen focus, and outside it. */
export const MAX_RANK_INHERENT = 5;
export const MAX_RANK_ON_FOCUS = 5;
export const MAX_RANK_OFF_FOCUS = 2;
