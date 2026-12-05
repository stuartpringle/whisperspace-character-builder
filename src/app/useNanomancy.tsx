import { useEffect, useMemo, useState } from "react";
import type { CharacterSheet } from "../model/character";
import { NANOMANCY_EFFECTS, isNanomancyFeat, type NanomancyEffect } from "../model/nanomancy";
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
  updateSheet: (next: CharacterSheet | ((prev: CharacterSheet) => CharacterSheet)) => void;
}) {
  const { sheet, updateSheet } = deps;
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
      },
    });
  };

  const nanomancyEffectMeta = (effect: NanomancyEffect) =>
    `${nanomancyFieldLabel(effect.field)} · DC ${nanomancyDcLabel(effect.dc)} · Range ${effect.range} · Stress ${nanomancyStressLabel(effect)} · Actions ${effect.actionLabel}`;

  /** The feat can be taken more than once; each grants two effects. */
  const nanomancyEffectsKnown =
    (sheet.feats ?? []).filter((feat) => isNanomancyFeat(feat.name)).length * EFFECTS_PER_NANOMANCY_FEAT;

  const knownNanomancyEffects = useMemo(() => {
    const known = new Set(sheet.nanomancy?.knownEffects ?? []);
    return NANOMANCY_EFFECTS.filter((effect) => known.has(effect.id));
  }, [sheet.nanomancy?.knownEffects]);

  const availableNanomancyEffects = useMemo(() => {
    const known = new Set(sheet.nanomancy?.knownEffects ?? []);
    return NANOMANCY_EFFECTS.filter((effect) => !known.has(effect.id));
  }, [sheet.nanomancy?.knownEffects]);

  useEffect(() => {
    if (!nanomancyAddOpen) return;
    if (!availableNanomancyEffects.some((effect) => effect.id === nanomancyAddEffectId)) {
      setNanomancyAddEffectId(availableNanomancyEffects[0]?.id ?? "");
    }
  }, [nanomancyAddOpen, nanomancyAddEffectId, availableNanomancyEffects]);

  const addKnownNanomancyEffect = (effectId: string) => {
    if (!effectId) return;
    updateNanomancy({ knownEffects: [...(sheet.nanomancy?.knownEffects ?? []), effectId] });
    setNanomancyAddOpen(false);
  };

  const removeKnownNanomancyEffect = (effectId: string) => {
    updateNanomancy({ knownEffects: (sheet.nanomancy?.knownEffects ?? []).filter((id) => id !== effectId) });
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
