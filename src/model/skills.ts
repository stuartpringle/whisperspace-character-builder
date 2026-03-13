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
