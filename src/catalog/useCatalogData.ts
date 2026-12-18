import { useMemo } from "react";
import { empathPathKeyForFeat } from "@whisperspace/sdk";
import type { BuilderApp } from "../app/useBuilderApp";
import type { GearData } from "../model/gearCatalog";
import {
  mergeEncounters,
  mergeHandouts,
  mergeRollTables,
  mergeHomebrew,
  mergeHomebrewEmpathy,
  mergeHomebrewFeats,
  mergeHomebrewNanomancy,
  mergeLootTables,
  mergePregens,
  type HomebrewItem,
} from "../model/homebrew";
import type { CatalogData } from "./catalogTypes";
import type { HomebrewEditor } from "./HomebrewEditor";
import { lootItemOptions } from "./lootTableItems";

const NO_GEAR: GearData = {
  weapons: { weapons: [] },
  armour: { armor: [] },
  items: { items: [] },
  cyberware: { cyberware: [] },
  narcotics: { narcotics: [] },
  hacking: { rigs: [], software: [] },
};

type EditorProps = Parameters<typeof HomebrewEditor>[0];
/** What HomebrewEditor needs besides what to edit and what to do after. */
export type HomebrewEditorSetup = Omit<EditorProps, "start" | "onSaved" | "onClose">;

/**
 * The rules data a catalog works with: official only (the editor's choices and stat ranges), and
 * official + the given homebrew (the lists), plus what the homebrew editor needs. Shared by the
 * catalog pages and the module editor (which makes homebrew in place).
 */
export function useCatalogData(app: BuilderApp, items: HomebrewItem[]) {
  const { gearData, featOptions, platformClient, user, skillLabelById, weaponKeywordTooltips, armourKeywords } = app;
  const official = useMemo<CatalogData>(
    () => ({ gear: gearData ?? NO_GEAR, feats: featOptions, nanomancy: mergeHomebrewNanomancy([]), empathy: mergeHomebrewEmpathy([]), pregens: [], lootTables: [], encounters: [], handouts: [], rollTables: [] }),
    [gearData, featOptions]
  );
  const all = useMemo<CatalogData>(
    () => ({
      gear: mergeHomebrew(official.gear, items),
      feats: mergeHomebrewFeats(official.feats, items),
      nanomancy: mergeHomebrewNanomancy(items),
      empathy: mergeHomebrewEmpathy(items),
      pregens: mergePregens(items),
      lootTables: mergeLootTables(items),
      encounters: mergeEncounters(items),
      handouts: mergeHandouts(items),
      rollTables: mergeRollTables(items),
    }),
    [official, items]
  );
  // What loot table rows can name: official gear, then the homebrew gear given.
  const lootOptions = useMemo(() => lootItemOptions(official.gear, items), [official.gear, items]);
  // Homebrew Empath paths (feats named "Empath: <Path>") that abilities can belong to.
  const homebrewPaths = useMemo(
    () => [...new Set(all.feats.filter((f) => f.homebrew).map((f) => empathPathKeyForFeat(f.name)).filter((k): k is string => Boolean(k)))],
    [all.feats]
  );
  const editorSetup: HomebrewEditorSetup = {
    client: platformClient,
    official,
    extraChoices: { path: homebrewPaths },
    isAdmin: Boolean(user?.isAdmin),
    lootOptions,
    lootTables: all.lootTables,
    skillLabelById,
    keywordTables: { weapon: weaponKeywordTooltips, armour: armourKeywords },
    gameplayTargets: app.gameplayTargets,
    gameplayLabel: app.gameplayLabel,
  };
  return { official, all, editorSetup };
}
