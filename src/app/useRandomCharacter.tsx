import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { featFromOption, type BackgroundOption, type FeatOption, type MotivationOption } from "../model/rulesTables";
import type { BuilderStep, CharacterSheet } from "../model/character";
import { createBlankCharacter, DEFAULT_SKILL_POINTS } from "../model/character";
import { type LearningFocus, type SkillsData } from "../model/skills";
import { type GearData } from "../model/gearCatalog";
import { pick, generateSciFiName } from "../model/names";
import {
  allocateSkills,
  attributesFor,
  featRequirementMet,
  NANOMANCER_MIN_ATTRIBUTES,
  NANOMANCER_MIN_POINTS,
  rollFeat,
  rollGear,
  rollIsNanomancer,
  rollIsEmpath,
  type EmpathChoice,
  rollNanomancy,
  type NanomancerChoice,
  type SkillStyle,
} from "../model/randomCharacter";
import { hasNanomancyFeat } from "../model/nanomancy";
import { hasEmpathFeat } from "../model/empathy";

/** Which part of the preview to roll again. */
export type RandomPart = "all" | "name" | "story" | "skills" | "gear" | "feat" | "nanomancy";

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
  confirmReplaceUnsaved: (action: string) => Promise<boolean>;
  featOptions: FeatOption[];
}) {
  const { sheet, setSheet, setStep, skillsData, backgroundOptions, motivationOptions, setBaselineSheetJson, gearData, confirmReplaceUnsaved, featOptions } = deps;
  const [randomWizardOpen, setRandomWizardOpen] = useState<boolean>(false);
  const [randomWizardSkillPoints, setRandomWizardSkillPoints] = useState<number>(DEFAULT_SKILL_POINTS);
  const [randomWizardFocus, setRandomWizardFocus] = useState<LearningFocus>("combat");
  const [randomWizardStyle, setRandomWizardStyle] = useState<SkillStyle>("balanced");
  const [randomWizardNanomancer, setRandomWizardNanomancer] = useState<NanomancerChoice>("no");
  const [randomWizardEmpath, setRandomWizardEmpath] = useState<EmpathChoice>("no");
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

  const rollSkills = (data: SkillsData, nanomancer: boolean) => {
    const skills = allocateSkills(
      randomWizardSkillPoints,
      randomWizardFocus,
      randomWizardStyle,
      data,
      Math.random,
      nanomancer ? NANOMANCER_MIN_ATTRIBUTES : {}
    );
    return { skills, attributes: attributesFor(skills, data) };
  };

  /** Roll a new preview, or reroll one part of it. New skills also get new gear to match. */
  const rollRandomPreview = (part: RandomPart = "all") => {
    if (!skillsData) {
      setRandomWizardError("Skills data is still loading.");
      return;
    }
    const current = part === "all" ? null : randomPreview;
    const wasNanomancer = current ? hasNanomancyFeat(current) : false;
    // "Random" is rolled with each new character and kept through part rerolls.
    const nanomancer =
      !current || part === "skills"
        ? randomWizardNanomancer === "yes" || (randomWizardNanomancer === "random" && (current ? wasNanomancer : rollIsNanomancer("random")))
        : wasNanomancer;
    // One starting feat, so a nanomancer is not also an Empath.
    if (randomWizardNanomancer === "yes" && randomWizardEmpath === "yes") {
      setRandomWizardError("A starting character has one feat: choose Nanomancer or Empath, not both.");
      return;
    }
    const wasEmpath = current ? hasEmpathFeat(current) : false;
    const empath =
      !nanomancer &&
      (!current || part === "skills"
        ? randomWizardEmpath === "yes" || (randomWizardEmpath === "random" && (current ? wasEmpath : rollIsEmpath("random")))
        : wasEmpath);
    if (nanomancer && randomWizardSkillPoints < NANOMANCER_MIN_POINTS) {
      setRandomWizardError(`A nanomancer needs at least ${NANOMANCER_MIN_POINTS} skill points (the Nanomancy feat requires MENT 2).`);
      return;
    }
    setRandomWizardError("");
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
      Object.assign(next, rollSkills(skillsData, nanomancer), { learningFocus: randomWizardFocus, skillPoints: randomWizardSkillPoints });
    }
    if (!current || part === "skills" || part === "gear") {
      Object.assign(next, rollGear(randomWizardFocus, next.skills, gearData));
    }
    // A new feat when asked, or when new skills no longer meet the old one's requirement.
    const keptFeat = current?.feats?.[0];
    const keptOption = featOptions.find((f) => f.name === keptFeat?.name);
    const featStillFits =
      !!keptFeat && nanomancer === wasNanomancer && empath === wasEmpath && (!keptOption || featRequirementMet(keptOption.requirement, next.attributes, []));
    if (!current || part === "feat" || (part === "skills" && !featStillFits)) {
      const feat = rollFeat(featOptions, randomWizardFocus, next.attributes, nanomancer ? "nanomancer" : empath ? "empath" : "any");
      next.feats = feat ? [featFromOption(feat)] : [];
    }
    if (!nanomancer) next.nanomancy = createBlankCharacter().nanomancy;
    else if (!current || part === "nanomancy" || !wasNanomancer) next.nanomancy = rollNanomancy(randomWizardFocus);
    setRandomPreview(next);
  };

  /** Replace the current character with the preview (asks first if it has unsaved changes). */
  const acceptRandomPreview = async () => {
    if (!randomPreview) return;
    if (!(await confirmReplaceUnsaved("Use this random character"))) return;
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
    randomWizardNanomancer,
    randomWizardEmpath,
    setRandomWizardEmpath,
    setRandomWizardNanomancer,
    rollRandomPreview,
    setRandomPreview,
    setRandomWizardFocus,
    setRandomWizardOpen,
    setRandomWizardSkillPoints,
    setRandomWizardStyle,
  };
}
