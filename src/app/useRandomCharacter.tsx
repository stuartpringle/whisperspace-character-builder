import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { type BackgroundOption, type MotivationOption } from "../model/rulesTables";
import type { BuilderStep, CharacterSheet } from "../model/character";
import { createBlankCharacter, DEFAULT_SKILL_POINTS } from "../model/character";
import { type LearningFocus, type SkillsData } from "../model/skills";
import { type GearData } from "../model/gearCatalog";
import { pick, generateSciFiName } from "../model/names";
import { allocateSkills, attributesFor, rollGear, type SkillStyle } from "../model/randomCharacter";

/** Which part of the preview to roll again. */
export type RandomPart = "all" | "name" | "story" | "skills" | "gear";

/**
 * The Random button: a wizard (skill points, learning focus, skill style) that rolls a
 * complete starting character into a preview. Parts can be rerolled; nothing replaces the
 * current character until "Use this character".
 */
export function useRandomCharacter(deps: {
  sheet: CharacterSheet;
  setSheet: Dispatch<SetStateAction<CharacterSheet>>;
  setStep: Dispatch<SetStateAction<BuilderStep>>;
  skillsData: SkillsData | null;
  backgroundOptions: BackgroundOption[];
  motivationOptions: MotivationOption[];
  setBaselineSheetJson: Dispatch<SetStateAction<string>>;
  gearData: GearData | null;
  confirmReplaceUnsaved: (action: string) => boolean;
}) {
  const { sheet, setSheet, setStep, skillsData, backgroundOptions, motivationOptions, setBaselineSheetJson, gearData, confirmReplaceUnsaved } = deps;
  const [randomWizardOpen, setRandomWizardOpen] = useState<boolean>(false);
  const [randomWizardSkillPoints, setRandomWizardSkillPoints] = useState<number>(DEFAULT_SKILL_POINTS);
  const [randomWizardFocus, setRandomWizardFocus] = useState<LearningFocus>("combat");
  const [randomWizardStyle, setRandomWizardStyle] = useState<SkillStyle>("balanced");
  const [randomWizardError, setRandomWizardError] = useState<string>("");
  const [randomPreview, setRandomPreview] = useState<CharacterSheet | null>(null);

  const openRandomWizard = () => {
    setRandomWizardSkillPoints(sheet.skillPoints && sheet.skillPoints > 0 ? sheet.skillPoints : DEFAULT_SKILL_POINTS);
    setRandomWizardFocus((sheet.learningFocus ?? "combat") as LearningFocus);
    setRandomWizardError("");
    setRandomPreview(null);
    setRandomWizardOpen(true);
  };

  const rollStory = () => {
    const background =
      backgroundOptions.length > 0 ? pick(backgroundOptions) : { name: "Spacer", description: "Independent contractor." };
    return {
      background: `${background.name}: ${background.description}`,
      motivation: motivationOptions.length > 0 ? pick(motivationOptions).name : "Survive the next contract",
    };
  };

  const rollSkills = (data: SkillsData) => {
    const skills = allocateSkills(randomWizardSkillPoints, randomWizardFocus, randomWizardStyle, data);
    return { skills, attributes: attributesFor(skills, data) };
  };

  /** Roll a new preview, or reroll one part of it. New skills also get new gear to match. */
  const rollRandomPreview = (part: RandomPart = "all") => {
    if (!skillsData) {
      setRandomWizardError("Skills data is still loading.");
      return;
    }
    setRandomWizardError("");
    const current = part === "all" ? null : randomPreview;
    const base: CharacterSheet = current ?? {
      ...createBlankCharacter(),
      learningFocus: randomWizardFocus,
      skillPoints: randomWizardSkillPoints,
      notes: "Generated character draft. Tweak as needed.",
    };
    const next: CharacterSheet = { ...base };
    if (!current || part === "name") next.name = generateSciFiName();
    if (!current || part === "story") Object.assign(next, rollStory());
    if (!current || part === "skills") {
      // Settings may have changed since the last roll.
      Object.assign(next, rollSkills(skillsData), { learningFocus: randomWizardFocus, skillPoints: randomWizardSkillPoints });
    }
    if (!current || part === "skills" || part === "gear") {
      Object.assign(next, rollGear(randomWizardFocus, next.skills, gearData));
    }
    setRandomPreview(next);
  };

  /** Replace the current character with the preview (asks first if it has unsaved changes). */
  const acceptRandomPreview = () => {
    if (!randomPreview) return;
    if (!confirmReplaceUnsaved("Use this random character")) return;
    const now = new Date().toISOString();
    const generated = { ...randomPreview, createdAt: now, updatedAt: now };
    setSheet(generated);
    setBaselineSheetJson(JSON.stringify(generated));
    setRandomPreview(null);
    setRandomWizardOpen(false);
    setStep("review");
  };

  return {
    acceptRandomPreview,
    openRandomWizard,
    randomPreview,
    randomWizardError,
    randomWizardFocus,
    randomWizardOpen,
    randomWizardSkillPoints,
    randomWizardStyle,
    rollRandomPreview,
    setRandomPreview,
    setRandomWizardFocus,
    setRandomWizardOpen,
    setRandomWizardSkillPoints,
    setRandomWizardStyle,
  };
}
