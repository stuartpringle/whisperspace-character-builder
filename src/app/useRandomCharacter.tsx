import { useState } from "react";
import { type BackgroundOption, type MotivationOption } from "../model/rulesTables";
import type { AttributeKey, BuilderStep, CharacterSheet } from "../model/character";
import { createBlankCharacter, startingCreditsFor } from "../model/character";
import { MAX_RANK_INHERENT, MAX_RANK_OFF_FOCUS, MAX_RANK_ON_FOCUS, type LearningFocus, type SkillEntry, type SkillsData } from "../model/skills";
import { type GearData } from "../model/gearCatalog";
import { pick, generateSciFiName } from "../model/names";
import type { Dispatch, SetStateAction } from "react";

/** The Random button: a small wizard (skill points, focus) that rolls a complete starting character. */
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
  const [randomWizardSkillPoints, setRandomWizardSkillPoints] = useState<number>(20);
  const [randomWizardFocus, setRandomWizardFocus] = useState<LearningFocus>("combat");
  const [randomWizardError, setRandomWizardError] = useState<string>("");
  const openRandomWizard = () => {
    setRandomWizardSkillPoints(Math.max(0, sheet.skillPoints ?? 20));
    setRandomWizardFocus((sheet.learningFocus ?? "combat") as LearningFocus);
    setRandomWizardError("");
    setRandomWizardOpen(true);
  };

  const generateRandomCharacter = () => {
    if (!skillsData) {
      setRandomWizardError("Skills data is still loading.");
      return;
    }
    if (!confirmReplaceUnsaved("Generate a random character")) return;
    const totalPoints = Math.max(0, Math.trunc(Number(randomWizardSkillPoints) || 0));
    const focus = randomWizardFocus;
    const nextSkills: Record<string, number> = {};
    const inherentEntries = skillsData.inherent;
    const focusEntries = skillsData.learned[focus] ?? [];
    const offFocusEntries = (Object.entries(skillsData.learned) as Array<[LearningFocus, SkillEntry[]]>)
      .filter(([entryFocus]) => entryFocus !== focus)
      .flatMap(([, list]) => list);
    const attributeBiasByFocus: Record<LearningFocus, Record<AttributeKey, number>> = {
      combat: { phys: 5, ref: 5, ment: 2, soc: 1 },
      education: { ment: 6, soc: 3, ref: 2, phys: 1 },
      vehicles: { ref: 5, ment: 4, phys: 3, soc: 1 },
    };
    const attributeBias = attributeBiasByFocus[focus];
    const pickWeighted = (candidates: Array<{ id: string; max: number; weight: number }>): boolean => {
      const viable = candidates.filter((entry) => (nextSkills[entry.id] ?? 0) < entry.max && entry.weight > 0);
      if (viable.length <= 0) return false;
      const totalWeight = viable.reduce((sum, entry) => sum + entry.weight, 0);
      let roll = Math.random() * totalWeight;
      let selected = viable[viable.length - 1];
      for (const candidate of viable) {
        roll -= candidate.weight;
        if (roll <= 0) {
          selected = candidate;
          break;
        }
      }
      nextSkills[selected.id] = (nextSkills[selected.id] ?? 0) + 1;
      return true;
    };
    const spendBudget = (
      points: number,
      candidatesFactory: () => Array<{ id: string; max: number; weight: number }>
    ) => {
      let left = Math.max(0, points);
      let guard = 0;
      while (left > 0 && guard < 20000) {
        guard += 1;
        if (!pickWeighted(candidatesFactory())) break;
        left -= 1;
      }
      return left;
    };

    let remaining = totalPoints;
    const focusRatio = focus === "combat" ? 0.52 : 0.46;
    const inherentRatio = focus === "education" ? 0.36 : 0.32;
    const spendFocus = Math.min(remaining, Math.round(totalPoints * focusRatio));
    remaining -= spendFocus - spendBudget(
      spendFocus,
      () => focusEntries.map((entry) => ({ id: entry.id, max: MAX_RANK_ON_FOCUS, weight: 6 + (attributeBias[entry.attribute] ?? 1) }))
    );

    const spendInherent = Math.min(remaining, Math.round(totalPoints * inherentRatio));
    remaining -= spendInherent - spendBudget(
      spendInherent,
      () =>
        inherentEntries.map((entry) => ({
          id: entry.id,
          max: MAX_RANK_INHERENT,
          weight: 2 + (attributeBias[entry.attribute] ?? 1),
        }))
    );

    let guard = 0;
    while (remaining > 0 && guard < 20000) {
      guard += 1;
      const blended = [
        ...focusEntries.map((entry) => ({ id: entry.id, max: MAX_RANK_ON_FOCUS, weight: 5 + (attributeBias[entry.attribute] ?? 1) })),
        ...inherentEntries.map((entry) => ({ id: entry.id, max: MAX_RANK_INHERENT, weight: 3 + (attributeBias[entry.attribute] ?? 1) })),
        ...offFocusEntries.map((entry) => ({
          id: entry.id,
          max: MAX_RANK_OFF_FOCUS,
          weight: 1.5 + Math.max(0, (attributeBias[entry.attribute] ?? 1) - 1) * 0.35,
        })),
      ];
      if (!pickWeighted(blended)) break;
      remaining -= 1;
    }

    const baseline = createBlankCharacter();
    const generatedName = generateSciFiName();
    const motivation = motivationOptions.length > 0 ? pick(motivationOptions).name : "Survive the next contract";
    const backgroundEntry =
      backgroundOptions.length > 0 ? pick(backgroundOptions) : { name: "Spacer", description: "Independent contractor." };
    const startingCredits = startingCreditsFor(Math.floor(Math.random() * 12) + 1);
    const generatedWeapon =
      focus === "combat" && gearData?.weapons?.weapons?.length
        ? pick(gearData.weapons.weapons)
        : null;
    const generatedArmour =
      focus === "combat" && gearData?.armour?.armor?.length
        ? pick(gearData.armour.armor)
        : null;
    const generatedItem = gearData?.items?.items?.length ? pick(gearData.items.items) : null;

    const generated: CharacterSheet = {
      ...baseline,
      name: generatedName,
      motivation,
      background: `${backgroundEntry.name}: ${backgroundEntry.description}`,
      learningFocus: focus,
      skillPoints: totalPoints,
      skills: nextSkills,
      credits: startingCredits,
      weapons: generatedWeapon
        ? [{
            id: generatedWeapon.id ?? crypto.randomUUID(),
            name: generatedWeapon.name,
            skillId: generatedWeapon.skillId,
            useDC: generatedWeapon.useDC,
            damage: generatedWeapon.damage,
            range: generatedWeapon.range,
            ammo: generatedWeapon.ammo,
            bulk: generatedWeapon.bulk,
            req: generatedWeapon.req,
            cost: generatedWeapon.cost,
            damageType: generatedWeapon.damageType,
            keywords: [...(generatedWeapon.keywords ?? [])],
          }]
        : [],
      armours: generatedArmour
        ? [{
            id: crypto.randomUUID(),
            name: generatedArmour.name,
            protection: generatedArmour.protection,
            durability: {
              current: generatedArmour.durability,
              max: generatedArmour.durability,
            },
            bulk: generatedArmour.bulk,
            req: generatedArmour.req,
            cost: generatedArmour.cost,
            special: generatedArmour.special,
            keywords: [...(generatedArmour.keywords ?? [])],
          }]
        : [],
      equippedArmourId: undefined,
      inventory: generatedItem
        ? [{
            id: crypto.randomUUID(),
            type: "item",
            name: generatedItem.name,
            quantity: 1,
            uses: generatedItem.uses,
            bulk: generatedItem.bulk,
            effect: generatedItem.effect,
            cost: generatedItem.cost,
          }]
        : [],
      notes: "Generated character draft. Tweak as needed.",
    };
    if (generated.armours?.[0]?.id) {
      generated.equippedArmourId = generated.armours[0].id;
    }
    setSheet(generated);
    setBaselineSheetJson(JSON.stringify(generated));
    setRandomWizardOpen(false);
    setStep("review");
    setRandomWizardError("");
  };

  return { generateRandomCharacter, openRandomWizard, randomWizardError, randomWizardFocus, randomWizardOpen, randomWizardSkillPoints, setRandomWizardFocus, setRandomWizardOpen, setRandomWizardSkillPoints };
}
