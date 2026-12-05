import { useEffect, useMemo, useState } from "react";
import type { CharacterSheet } from "../model/character";
import { NANOMANCY_EFFECTS, toBandIndex, resolveNanomancyDC, type RangeBand, type NanomancyEffect, type NanomancyEffectConfig } from "../model/nanomancy";
import { clampInt } from "./constants";

/** Nanomancy step state and actions: known effects, per-effect settings, targets and rolls. */
export function useNanomancy(deps: {
  sheet: CharacterSheet;
  nanomancyUnlocked: boolean;
  updateSheet: (next: CharacterSheet | ((prev: CharacterSheet) => CharacterSheet)) => void;
}) {
  const { sheet, nanomancyUnlocked, updateSheet } = deps;
  const [nanomancyNetDice, setNanomancyNetDice] = useState<-2 | -1 | 0 | 1 | 2>(0);
  const [nanomancyEffectsKnown, setNanomancyEffectsKnown] = useState<number>(2);
  const [nanomancyConfigs, setNanomancyConfigs] = useState<Record<string, NanomancyEffectConfig>>({});
  const [nanomancyExpanded, setNanomancyExpanded] = useState<Record<string, boolean>>({});
  const [nanomancyTargets, setNanomancyTargets] = useState<Record<string, string>>({});
  const [nanomancyAddOpen, setNanomancyAddOpen] = useState<boolean>(false);
  const [nanomancyAddEffectId, setNanomancyAddEffectId] = useState<string>("");
  const [nanomancyUseEffectId, setNanomancyUseEffectId] = useState<string>("");
  const [nanomancyRollResult, setNanomancyRollResult] = useState<string>("");
  const updateNanomancy = (next: Partial<NonNullable<CharacterSheet["nanomancy"]>>) => {
    const current = sheet.nanomancy ?? { primaryField: undefined, knownEffects: [], preferredND: 2 };
    const merged = { ...current, ...next };
    const sanitized = {
      primaryField: merged.primaryField,
      knownEffects: [...new Set((merged.knownEffects ?? []).filter(Boolean))],
      preferredND: clampInt(Number(merged.preferredND ?? 2), 0, 4),
    };
    updateSheet({ ...sheet, nanomancy: sanitized });
  };

  const nanomancyEffectMeta = (effect: NanomancyEffect) => {
    return `DC ${effect.dc === "9-nd" ? "9 - ND" : effect.dc === "counter" ? "counter roll" : effect.dc}, Range ${effect.range}, Stress ${effect.stressBase}${effect.stressPerAction ? ` + ${effect.stressPerAction}/action` : ""}, Actions ${effect.actionLabel}`;
  };

  const resolveNanomancyTarget = (effectId: string) => (nanomancyTargets[effectId] ?? "").trim();

  const deriveNanomancyStats = (effect: NanomancyEffect, config: NanomancyEffectConfig) => {
    const baseNd = clampInt(Number(sheet.nanomancy?.preferredND ?? 2), 0, 4);
    const rangeDelta = Math.max(0, toBandIndex(config.rangeBand) - toBandIndex(effect.range));
    const effectiveNd = Math.max(0, baseNd - rangeDelta);
    const actions = clampInt(config.actionsUsed, effect.actionMin, effect.actionMax);
    const stressCost = Math.max(0, effect.stressBase + effect.stressPerAction * actions);
    const dc = resolveNanomancyDC(effect.dc, effectiveNd, config.counterDc);
    const isOffField =
      !!sheet.nanomancy?.primaryField && sheet.nanomancy?.primaryField !== effect.field;
    const netDice = clampInt(nanomancyNetDice + (isOffField ? -1 : 0), -3, 3);
    return {
      baseNd,
      rangeDelta,
      effectiveNd,
      actions,
      stressCost,
      dc,
      isOffField,
      netDice,
    };
  };

  const resolveNanomancyUseSummary = (effect: NanomancyEffect, effectiveNd: number, actions: number) => {
    const halfNdUp = Math.ceil(effectiveNd / 2);
    switch (effect.id) {
      case "thermal-bloom":
        return `Burst of heat. Deal ${halfNdUp} damage within Very Near of the target location.`;
      case "absolute-zero":
        return `Remove heat. Deal ${2 * effectiveNd} damage within melee range of the target location.`;
      case "static-burst":
        return `Chain electricity. Deal ${effectiveNd} to first target and ${halfNdUp} to others; apply EMP ${effectiveNd}.`;
      case "nullify":
        return "Counter another Nanomantic Effect. DC equals the incoming Nanomancy roll.";
      case "regenerative-cloud":
        return `Area healing over rounds. Heal ${halfNdUp} light wounds each turn in area.`;
      case "knit-together":
        return `Heal ${1 + halfNdUp} light/moderate wounds (heavy on extreme success).`;
      case "exsanguinate":
        return `Give target Bleeding ${effectiveNd}.`;
      case "horrifying-hallucinations":
        return `Impose Blinded for ${effectiveNd} rounds; target gains stress each turn while affected.`;
      case "push-pull":
        return `Move object up to ${10 * effectiveNd} ft; collision deals ${effectiveNd} damage.`;
      case "crush":
        return `Deal ${1 + effectiveNd} damage (double if target is Immobile).`;
      case "hold":
        return `Impose Immobile for ${effectiveNd} rounds; target can check to break free.`;
      case "shrapnel":
        return `Deal ${1 + effectiveNd} damage in area; actions used ${actions} (extra actions increase effect range by bands).`;
      default:
        return effect.summary;
    }
  };

  const knownNanomancyEffects = useMemo(() => {
    const known = new Set(sheet.nanomancy?.knownEffects ?? []);
    return NANOMANCY_EFFECTS.filter((effect) => known.has(effect.id));
  }, [sheet.nanomancy?.knownEffects]);

  const availableNanomancyEffects = useMemo(() => {
    const known = new Set(sheet.nanomancy?.knownEffects ?? []);
    return NANOMANCY_EFFECTS.filter((effect) => !known.has(effect.id));
  }, [sheet.nanomancy?.knownEffects]);

  useEffect(() => {
    if (!nanomancyUnlocked) return;
    setNanomancyEffectsKnown((prev) => Math.max(prev, (sheet.nanomancy?.knownEffects ?? []).length || 2));
  }, [nanomancyUnlocked, sheet.nanomancy?.knownEffects]);

  useEffect(() => {
    if (!nanomancyAddOpen) return;
    if (availableNanomancyEffects.length <= 0) {
      setNanomancyAddEffectId("");
      return;
    }
    if (!availableNanomancyEffects.some((effect) => effect.id === nanomancyAddEffectId)) {
      setNanomancyAddEffectId(availableNanomancyEffects[0]?.id ?? "");
    }
  }, [nanomancyAddOpen, nanomancyAddEffectId, availableNanomancyEffects]);

  const getNanomancyConfig = (effect: NanomancyEffect): NanomancyEffectConfig => {
    const config = nanomancyConfigs[effect.id];
    return {
      rangeBand: (config?.rangeBand ?? effect.range) as RangeBand,
      actionsUsed: clampInt(Number(config?.actionsUsed ?? effect.actionMin), effect.actionMin, effect.actionMax),
      counterDc: Math.max(0, Math.trunc(Number(config?.counterDc ?? 0))),
    };
  };

  const patchNanomancyConfig = (effect: NanomancyEffect, patch: Partial<NanomancyEffectConfig>) => {
    const current = getNanomancyConfig(effect);
    setNanomancyConfigs((prev) => ({
      ...prev,
      [effect.id]: {
        rangeBand: (patch.rangeBand ?? current.rangeBand) as RangeBand,
        actionsUsed: clampInt(
          Number(patch.actionsUsed ?? current.actionsUsed),
          effect.actionMin,
          effect.actionMax
        ),
        counterDc: Math.max(0, Math.trunc(Number(patch.counterDc ?? current.counterDc))),
      },
    }));
  };

  const addKnownNanomancyEffect = (effectId: string) => {
    if (!effectId) return;
    const next = [...new Set([...(sheet.nanomancy?.knownEffects ?? []), effectId])];
    updateNanomancy({ knownEffects: next });
    setNanomancyAddOpen(false);
  };

  const removeKnownNanomancyEffect = (effectId: string) => {
    const next = (sheet.nanomancy?.knownEffects ?? []).filter((id) => id !== effectId);
    updateNanomancy({ knownEffects: next });
    setNanomancyExpanded((prev) => {
      const updated = { ...prev };
      delete updated[effectId];
      return updated;
    });
    setNanomancyTargets((prev) => {
      const updated = { ...prev };
      delete updated[effectId];
      return updated;
    });
    setNanomancyConfigs((prev) => {
      const updated = { ...prev };
      delete updated[effectId];
      return updated;
    });
    setNanomancyUseEffectId((prev) => (prev === effectId ? "" : prev));
  };

  const rollNanomancyEffect = (effectId: string) => {
    if (!nanomancyUnlocked) {
      setNanomancyRollResult("Nanomancy feat is required before this check can be rolled.");
      return;
    }
    const effect = NANOMANCY_EFFECTS.find((entry) => entry.id === effectId);
    if (!effect) {
      setNanomancyRollResult("Select a Nanomantic Effect.");
      return;
    }
    const config = getNanomancyConfig(effect);
    const { baseNd, rangeDelta, effectiveNd, stressCost, dc, isOffField, netDice } =
      deriveNanomancyStats(effect, config);
    const rollCount = 1 + Math.abs(netDice);
    const rolls = Array.from({ length: rollCount }, () => Math.floor(Math.random() * 12) + 1);
    const kept = netDice > 0 ? Math.max(...rolls) : netDice < 0 ? Math.min(...rolls) : rolls[0];
    const modifier = Number(sheet.attributes?.ment ?? 0) + Number(sheet.stress?.current ?? 0);
    const total = kept + modifier;
    const delta = total - dc;
    const currentStress = Number(sheet.stress?.current ?? 0);
    const projectedStress = currentStress + stressCost;
    const severeFailureStress = projectedStress + 1;
    let outcome = "";
    if (effectiveNd <= 0) {
      outcome = "Automatic failure (effective ND is 0).";
    } else if (delta >= 4) {
      outcome = "Extreme success.";
    } else if (delta >= 0) {
      outcome = "Success.";
    } else if (delta <= -4) {
      outcome = "Extreme failure.";
    } else {
      outcome = "Failure.";
    }

    const parts = [
      `${effect.name}: rolled ${kept} (raw ${rolls.join("/")}, net dice ${netDice}).`,
      `Total ${total} vs DC ${dc} -> ${outcome}`,
      `ND ${baseNd} with range attenuation ${rangeDelta} => effective ND ${effectiveNd}.`,
      `Stress cost: +${stressCost}.`,
    ];
    if (isOffField) {
      parts.push("Off-field cast: +1 penalty die applied.");
    }
    if (outcome === "Extreme failure.") {
      if (severeFailureStress > 4) {
        parts.push("Extreme failure rider: take 1 unmitigated damage (instead of the +1 stress).");
      } else {
        parts.push("Extreme failure rider: +1 extra stress.");
      }
    }
    if (currentStress >= 6) {
      parts.push("PTSD rule active: no fine control; effect must resolve at full listed magnitude/area.");
    }
    setNanomancyRollResult(parts.join(" "));
  };

  return { addKnownNanomancyEffect, availableNanomancyEffects, deriveNanomancyStats, getNanomancyConfig, knownNanomancyEffects, nanomancyAddEffectId, nanomancyAddOpen, nanomancyEffectMeta, nanomancyEffectsKnown, nanomancyExpanded, nanomancyNetDice, nanomancyRollResult, nanomancyTargets, nanomancyUseEffectId, patchNanomancyConfig, removeKnownNanomancyEffect, resolveNanomancyTarget, resolveNanomancyUseSummary, rollNanomancyEffect, setNanomancyAddEffectId, setNanomancyAddOpen, setNanomancyEffectsKnown, setNanomancyExpanded, setNanomancyNetDice, setNanomancyTargets, setNanomancyUseEffectId, updateNanomancy };
}
