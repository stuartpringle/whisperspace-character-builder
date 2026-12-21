import type { HomebrewKind } from "@whisperspace/sdk/platform-client";
import { ENCOUNTERS_PATH, FEATS_PATH, HANDOUTS_PATH, TABLES_PATH, GEAR_PATH, PREGENS_PATH } from "../app/paths";
import { GEAR_KINDS } from "../gear/gearKinds";
import { homebrewCatalogId } from "../model/homebrew";

/** Where a homebrew entry opens: its row on the Feats page or its kind's tab on the Gear page. */
export function homebrewEntryPath(kind: HomebrewKind | undefined, id: string): string | null {
  return catalogEntryPath(kind, homebrewCatalogId({ id }));
}

/** Where a catalog row opens, by its kind and row id (an official entry's id, or a homebrew one's "hb-<id>"). */
export function catalogEntryPath(kind: HomebrewKind | undefined, rowId: string): string | null {
  const catalogId = encodeURIComponent(rowId);
  if (kind === "feat") return `${FEATS_PATH}/${catalogId}`;
  if (kind === "pregen") return `${PREGENS_PATH}/${catalogId}`;
  if (kind === "encounter") return `${ENCOUNTERS_PATH}/${catalogId}`;
  if (kind === "handout") return `${HANDOUTS_PATH}/${catalogId}`;
  if (kind === "rolltable") return `${TABLES_PATH}/${catalogId}`;
  if (kind === "nanomancy") return `${FEATS_PATH}/nanomantic-effects/${catalogId}`;
  if (kind === "empathy") return `${FEATS_PATH}/empathic-abilities/${catalogId}`;
  const tab = GEAR_KINDS.find((k) => kind && k.homebrewKinds.includes(kind));
  return tab ? `${GEAR_PATH}/${tab.id}/${catalogId}` : null;
}
