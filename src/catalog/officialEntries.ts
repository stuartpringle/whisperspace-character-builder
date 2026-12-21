import { useMemo } from "react";
import { officialKey, officialKeyName, parseOfficialKey, type OfficialEntryKind } from "@whisperspace/sdk";
import type { BuilderApp } from "../app/useBuilderApp";
import { FEAT_KINDS } from "../feats/featKinds";
import { GEAR_KINDS } from "../gear/gearKinds";
import { catalogEntryPath } from "./catalogLinks";
import type { CatalogRow } from "./catalogTypes";
import { useCatalogData } from "./useCatalogData";

// Official rules entries (the core rules' gear and feats) by the key lists and modules hold them
// under ("<kind>:<id>", officialKey): what the bestiary's list view, the module editor and the
// module's print need to name and show them.

export type OfficialEntry = { key: string; kind: OfficialEntryKind; name: string; entry: CatalogRow["entry"]; text?: string; path: string | null };

/** An official catalog row's key, or null for a homebrew row or a kind lists can't hold. */
export function officialRowKey(row: CatalogRow): string | null {
  if (row.homebrew) return null; // homebrew, official homebrew too, is held as a homebrew entry
  const key = officialKey(row.homebrewKind as OfficialEntryKind, row.id);
  return parseOfficialKey(key) ? key : null;
}

/** Every official entry by key (empty until the rules data loads). */
const NO_ITEMS: never[] = [];

export function useOfficialEntries(app: BuilderApp): Map<string, OfficialEntry> {
  const { official } = useCatalogData(app, NO_ITEMS);
  const { skillLabelById } = app;
  return useMemo(() => {
    const out = new Map<string, OfficialEntry>();
    for (const kind of [...GEAR_KINDS, ...FEAT_KINDS]) {
      for (const row of kind.rows(official, { skillLabelById })) {
        const key = officialRowKey(row);
        if (!key || out.has(key)) continue;
        out.set(key, { key, kind: row.homebrewKind as OfficialEntryKind, name: row.name, entry: row.entry, text: row.text, path: catalogEntryPath(row.homebrewKind, row.id) });
      }
    }
    return out;
  }, [official, skillLabelById]);
}

/** "Assault Rifle", or a name made from the key when the rules no longer have it. */
export const officialEntryName = (entries: Map<string, OfficialEntry>, key: string) => entries.get(key)?.name ?? officialKeyName(key);
