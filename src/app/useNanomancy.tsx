import { useEffect, useMemo, useState } from "react";
import type { CharacterSheet } from "../model/character";
import { NANOMANCY_EFFECTS, isNanomancyFeat, type NanomancyEffect } from "../model/nanomancy";
import { homebrewLabel, mergeHomebrewNanomancy, withoutMark, type HomebrewItem, type NanomancyEntry } from "../model/homebrew";
import { clampInt } from "./constants";
import { nanomancyDcLabel, nanomancyFieldLabel, nanomancyStressLabel } from "@whisperspace/sdk";

/** Effects each Nanomancy feat grants: "one from your field and one from another field". */
export const EFFECTS_PER_NANOMANCY_FEAT = 2;

/**
 * Nanomancy step: primary field and known effects. (Rolling lives elsewhere: the roll helper
 * that was here is planned for the character view page.)
 */
export function useNanomancy(deps: {
  sheet: CharacterSheet;
  nanomancyUnlocked: boolean;
  /** Homebrew the user can use (own, lists): its nanomantic effects can be learned too. */
  homebrewItems: HomebrewItem[];
  updateSheet: (next: CharacterSheet | ((prev: CharacterSheet) => CharacterSheet)) => void;
}) {
  const { sheet, updateSheet, homebrewItems } = deps;
  const [nanomancyAddOpen, setNanomancyAddOpen] = useState<boolean>(false);
  const [nanomancyAddEffectId, setNanomancyAddEffectId] = useState<string>("");

  const updateNanomancy = (next: Partial<NonNullable<CharacterSheet["nanomancy"]>>) => {
    const current = sheet.nanomancy ?? { primaryField: undefined, knownEffects: [], preferredND: 2 };
    const merged = { ...current, ...next };
    updateSheet({
      ...sheet,
      nanomancy: {
        primaryField: merged.primaryField,
        knownEffects: [...new Set((merged.knownEffects ?? []).filter(Boolean))],
        preferredND: clampInt(Number(merged.preferredND ?? 2), 0, 4),
        ...(merged.customEffects?.length ? { customEffects: merged.customEffects } : {}),
      },
    });
  };

  const nanomancyEffectMeta = (effect: NanomancyEntry) =>
    [
      nanomancyFieldLabel(effect.field),
      `DC ${nanomancyDcLabel(effect.dc)}`,
      `Range ${effect.range}`,
      `Stress ${nanomancyStressLabel(effect)}`,
      `Actions ${effect.actionLabel}`,
      ...(effect.homebrew ? [homebrewLabel(effect.homebrew) ?? "Homebrew"] : effect.id.startsWith("hb-") ? ["Homebrew"] : []),
    ].join(" · ");

  /** The feat can be taken more than once; each grants two effects. */
  const nanomancyEffectsKnown =
    (sheet.feats ?? []).filter((feat) => isNanomancyFeat(feat.name)).length * EFFECTS_PER_NANOMANCY_FEAT;

  // Official effects by id, then the character's own copies of homebrew effects.
  const knownNanomancyEffects = useMemo<NanomancyEntry[]>(() => {
    const known = new Set(sheet.nanomancy?.knownEffects ?? []);
    return [...NANOMANCY_EFFECTS.filter((effect) => known.has(effect.id)), ...(sheet.nanomancy?.customEffects ?? [])];
  }, [sheet.nanomancy?.knownEffects, sheet.nanomancy?.customEffects]);

  const availableNanomancyEffects = useMemo(() => {
    const known = new Set(knownNanomancyEffects.map((e) => e.id));
    return mergeHomebrewNanomancy(homebrewItems).filter((effect) => !known.has(effect.id));
  }, [knownNanomancyEffects, homebrewItems]);

  useEffect(() => {
    if (!nanomancyAddOpen) return;
    if (!availableNanomancyEffects.some((effect) => effect.id === nanomancyAddEffectId)) {
      setNanomancyAddEffectId(availableNanomancyEffects[0]?.id ?? "");
    }
  }, [nanomancyAddOpen, nanomancyAddEffectId, availableNanomancyEffects]);

  const addKnownNanomancyEffect = (effectId: string) => {
    const effect = availableNanomancyEffects.find((e) => e.id === effectId);
    if (!effect) return;
    // Homebrew is kept as a copy, so the character never changes when its author edits it.
    if (effect.homebrew) updateNanomancy({ customEffects: [...(sheet.nanomancy?.customEffects ?? []), withoutMark(effect) as NanomancyEffect] });
    else updateNanomancy({ knownEffects: [...(sheet.nanomancy?.knownEffects ?? []), effectId] });
    setNanomancyAddOpen(false);
  };

  const removeKnownNanomancyEffect = (effectId: string) => {
    updateNanomancy({
      knownEffects: (sheet.nanomancy?.knownEffects ?? []).filter((id) => id !== effectId),
      customEffects: (sheet.nanomancy?.customEffects ?? []).filter((e) => e.id !== effectId),
    });
  };

  return {
    addKnownNanomancyEffect,
    availableNanomancyEffects,
    knownNanomancyEffects,
    nanomancyAddEffectId,
    nanomancyAddOpen,
    nanomancyEffectMeta,
    nanomancyEffectsKnown,
    removeKnownNanomancyEffect,
    setNanomancyAddEffectId,
    setNanomancyAddOpen,
    updateNanomancy,
  };
}
