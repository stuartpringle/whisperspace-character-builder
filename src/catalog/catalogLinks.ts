import type { HomebrewKind } from "@whisperspace/sdk/platform-client";
import { FEATS_PATH } from "../feats/FeatsPage";
import { GEAR_PATH } from "../gear/GearPage";
import { GEAR_KINDS } from "../gear/gearKinds";
import { homebrewCatalogId } from "../model/homebrew";

/** Where a homebrew entry opens: its row on the Feats page or its kind's tab on the Gear page. */
export function homebrewEntryPath(kind: HomebrewKind | undefined, id: string): string | null {
  const catalogId = encodeURIComponent(homebrewCatalogId({ id }));
  if (kind === "feat") return `${FEATS_PATH}/${catalogId}`;
  const tab = GEAR_KINDS.find((k) => kind && k.homebrewKinds.includes(kind));
  return tab ? `${GEAR_PATH}/${tab.id}/${catalogId}` : null;
}
