// Display names for attributes and learning focuses.
import type { AttributeKey } from "./character";
import type { LearningFocus } from "./skills";


export const ATTRIBUTE_LABELS: Record<AttributeKey, string> = {
  phys: "Phys",
  ref: "Ref",
  soc: "Soc",
  ment: "Ment",
};

export const ATTRIBUTE_FULL_LABELS: Record<AttributeKey, string> = {
  phys: "Physique",
  ref: "Reflex",
  soc: "Social",
  ment: "Mental",
};

export const ATTRIBUTE_GROUP_META: Record<AttributeKey, { title: string; short: string }> = {
  phys: { title: "Physique Skills", short: "Physique" },
  ref: { title: "Reflex Skills", short: "Reflex" },
  soc: { title: "Social Skills", short: "Social" },
  ment: { title: "Mental Skills", short: "Mental" },
};

export const FOCUS_META: Record<LearningFocus, { title: string }> = {
  combat: { title: "Combat Focus Skills" },
  education: { title: "Education Focus Skills" },
  vehicles: { title: "Vehicle Focus Skills" },
};
