// Nanomancy and Empathy checks worked out for a character (the roll helper on /character/:id): what can be
// rolled, and from the moment's numbers the DC, dice and modifier. The rules are the sdk's.
import {
  CHECK_OUTCOME_LABELS,
  EMPATHIC_ABILITIES,
  NANOMANCY_EFFECTS,
  checkOutcome,
  empathPathKeyLabel,
  empathyDc,
  extremeSuccessBy,
  nanomancyBacklash,
  nanomancyFieldLabel,
  nanomancyNdBoost,
  nanomancyTextForNd,
  resolveNanomancyDC,
  resolveNanomancyOutcome,
  stressPenalty,
  type CustomEmpathicAbility,
  type NanomancyEffect,
} from "@whisperspace/sdk";
import type { CharacterSheet } from "./character";
import { empathPathsFor } from "./empathy";
import { hasNanomancyFeat } from "./nanomancy";

export type AbilityCheck = { id: string; name: string; group: string } & ({ kind: "nanomancy"; effect: NanomancyEffect } | { kind: "empathy"; ability: CustomEmpathicAbility });

/** The effects and abilities a character rolls for (passive ones have no roll). */
export function abilityChecksFor(sheet: CharacterSheet): AbilityCheck[] {
  const known = new Set(sheet.nanomancy?.knownEffects ?? []);
  const effects = hasNanomancyFeat(sheet) ? [...NANOMANCY_EFFECTS.filter((e) => known.has(e.id)), ...(sheet.nanomancy?.customEffects ?? [])] : [];
  const paths = empathPathsFor(sheet);
  const abilities: CustomEmpathicAbility[] = [...EMPATHIC_ABILITIES, ...(sheet.empathy?.abilities ?? [])].filter((a) => paths.includes(a.path) && empathyDc(a.dc, { stress: 0 }) !== null);
  return [
    ...effects.map((effect): AbilityCheck => ({ kind: "nanomancy", id: `n:${effect.id}`, name: effect.name, group: `Nanomancy: ${nanomancyFieldLabel(effect.field)}`, effect })),
    ...abilities.map((ability): AbilityCheck => ({ kind: "empathy", id: `e:${ability.id}`, name: ability.name, group: `Empathy: ${empathPathKeyLabel(ability.path)}`, ability })),
  ];
}

/** What's true at the moment of the roll. */
export type CheckMoment = {
  stress: number;
  /** The Stress Penalty is on this roll. */
  penalty: boolean;
  /** Bonus (+) or penalty (-) dice from the situation. */
  dice: number;
  modifier: number;
  actions: number;
  // Nanomancy
  nd: number;
  fartherBands: number;
  counterDc: number;
  // Empathy
  target: "willing" | "unwilling" | "neither";
  targetStress: number;
  composure: number;
};

export type CheckPlan = { dc: number; netDice: number; modifier: number; parts: string[]; nd: number };

const signed = (n: number) => (n < 0 ? String(n) : `+${n}`);
const cufOf = (sheet: CharacterSheet) => Math.max(0, Number(sheet.stress?.cuf ?? 0) - Number(sheet.stress?.cufLoss ?? 0));

export const penaltyFor = (sheet: CharacterSheet, stress: number) => stressPenalty({ stress, cuf: cufOf(sheet) });

export function planCheck(sheet: CharacterSheet, check: AbilityCheck, at: CheckMoment): CheckPlan {
  const penalty = at.penalty ? penaltyFor(sheet, at.stress) : 0;
  const attribute = Number((check.kind === "nanomancy" ? sheet.attributes?.ment : sheet.attributes?.soc) ?? 0);
  const parts = [`${check.kind === "nanomancy" ? "MENT" : "SOC"} ${signed(attribute)}`];
  if (check.kind === "nanomancy") parts.push(`Stress ${signed(at.stress)}`);
  if (penalty) parts.push(`Stress Penalty ${penalty}`);
  if (at.modifier) parts.push(`other ${signed(at.modifier)}`);
  const modifier = attribute + (check.kind === "nanomancy" ? at.stress : 0) + penalty + at.modifier;
  if (check.kind === "empathy") {
    const dc = empathyDc(check.ability.dc, { stress: at.stress, targetStress: at.targetStress, composure: at.target === "unwilling" ? at.composure : 0 }) ?? 0;
    return { dc, netDice: at.dice + (at.target === "willing" ? 1 : 0), modifier, parts, nd: 0 };
  }
  const nd = Math.max(0, at.nd - at.fartherBands);
  const offField = sheet.nanomancy?.primaryField && sheet.nanomancy.primaryField !== check.effect.field ? -1 : 0;
  return { dc: resolveNanomancyDC(check.effect.dc, nd, at.counterDc), netDice: at.dice + offField, modifier, parts, nd };
}

export type CheckResultText = { total: number; label: string; good: boolean; text: string; notes: string[] };

/** The outcome in words: what happens, with the numbers filled in, and what it costs. */
export function describeCheck(sheet: CharacterSheet, check: AbilityCheck, at: CheckMoment, plan: CheckPlan, kept: number): CheckResultText {
  const attribute = Number((check.kind === "nanomancy" ? sheet.attributes?.ment : sheet.attributes?.soc) ?? 0);
  // "No skill check can have a result lower than its related attribute."
  const total = Math.max(kept + plan.modifier, attribute);
  const extremeBy = extremeSuccessBy(at.stress);
  if (check.kind === "empathy") {
    const outcome = checkOutcome(total, plan.dc, extremeBy);
    const good = outcome === "success" || outcome === "extreme_success";
    return { total, good, label: CHECK_OUTCOME_LABELS[outcome], text: check.ability.text, notes: [good ? (outcome === "extreme_success" ? "It resolves and is Heightened." : "It resolves.") : "It doesn't resolve.", ...(outcome === "extreme_failure" ? ["Gain 1 stress."] : [])] };
  }
  const outcome = resolveNanomancyOutcome(total, plan.dc, plan.nd, extremeBy);
  const good = outcome === "success" || outcome === "extreme_success";
  const boost = nanomancyNdBoost(outcome, total - plan.dc);
  const cost = check.effect.stressBase + check.effect.stressPerAction * at.actions;
  const back = nanomancyBacklash(outcome, at.stress, cost);
  return {
    total,
    good,
    label: outcome === "auto_fail_nd0" ? "Automatic failure (Nanite Density 0)" : CHECK_OUTCOME_LABELS[outcome],
    text: nanomancyTextForNd(check.effect.summary, plan.nd + boost),
    notes: [
      ...(boost ? [`Heightened: the effect's Nanite Density is ${plan.nd + boost}.`] : []),
      ...(back.stress ? [`Gain ${back.stress} stress.`] : []),
      ...(back.damage ? [`Take ${back.damage} unmitigated damage.`] : []),
    ],
  };
}
