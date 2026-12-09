// Homebrew gear in the builder: entries from the character API (/homebrew) are templates in the
// rules data's shape, so they merge into GearData and show and buy like official gear.
import type { HomebrewEntry, HomebrewItem, HomebrewKind } from "@whisperspace/sdk/platform-client";
import type { GearData, HomebrewMark } from "./gearCatalog";
import type { FeatOption } from "./rulesTables";

/** A feat in the catalog: a rules feat-table row, or homebrew (with an id, mark and effects). */
export type FeatEntry = FeatOption & { id?: string; homebrew?: HomebrewMark; gameplayEffects?: string[] };

export type { HomebrewEntry, HomebrewItem, HomebrewKind };

/** Catalog id of a homebrew entry: never clashes with official ids (slugs of names). */
export const homebrewCatalogId = (item: Pick<HomebrewItem, "id">) => `hb-${item.id}`;
export const homebrewIdFromCatalogId = (catalogId: string) => (catalogId.startsWith("hb-") ? catalogId.slice(3) : null);

export const homebrewMark = (item: HomebrewItem): HomebrewMark => ({
  id: item.id,
  visibility: item.visibility,
  author: item.author,
  owned: item.owned,
  hidden: item.hidden,
  lists: item.lists?.map((l) => l.name),
});

/** Official gear plus homebrew entries (each once, by id), appended to the matching lists. */
export function mergeHomebrew(gear: GearData, items: HomebrewItem[]): GearData {
  if (!items.length) return gear;
  const seen = new Set<string>();
  // Feats merge separately (mergeHomebrewFeats).
  const add = { weapon: [], armour: [], item: [], cyberware: [], narcotic: [], rig: [], software: [], feat: [] } as Record<HomebrewKind, unknown[]>;
  for (const item of items) {
    if (seen.has(item.id) || !add[item.kind]) continue;
    seen.add(item.id);
    add[item.kind].push({ ...item.entry, name: item.entry.name || item.name, id: homebrewCatalogId(item), homebrew: homebrewMark(item) });
  }
  type Of<T> = T extends Array<infer E> ? E[] : never;
  const join = <T extends unknown[]>(base: T, extra: unknown[]) => (extra.length ? ([...base, ...extra] as Of<T>) : base);
  return {
    weapons: { ...gear.weapons, weapons: join(gear.weapons.weapons, add.weapon) },
    armour: { ...gear.armour, armor: join(gear.armour.armor, add.armour) },
    items: { ...gear.items, items: join(gear.items.items, add.item) },
    cyberware: { ...gear.cyberware, cyberware: join(gear.cyberware.cyberware, add.cyberware) },
    narcotics: { ...gear.narcotics, narcotics: join(gear.narcotics.narcotics, add.narcotic) },
    hacking: { ...gear.hacking, rigs: join(gear.hacking.rigs, add.rig), software: join(gear.hacking.software, add.software) },
  };
}

/** Rules feats plus homebrew feats (each once, by id). */
export function mergeHomebrewFeats(feats: FeatOption[], items: HomebrewItem[]): FeatEntry[] {
  const seen = new Set<string>();
  const extra: FeatEntry[] = [];
  for (const item of items) {
    if (item.kind !== "feat" || seen.has(item.id)) continue;
    seen.add(item.id);
    const e = item.entry;
    const str = (v: unknown) => (typeof v === "string" ? v : "");
    extra.push({
      name: e.name || item.name,
      category: str(e.category),
      requirement: str(e.requirement),
      description: str(e.description),
      gameplayEffects: Array.isArray(e.gameplayEffects) ? e.gameplayEffects : undefined,
      id: homebrewCatalogId(item),
      homebrew: homebrewMark(item),
    });
  }
  return extra.length ? [...feats, ...extra] : feats;
}

/** A short "who made it" label for a homebrew catalog entry. */
export function homebrewLabel(mark: HomebrewMark | undefined): string | null {
  if (!mark) return null;
  if (mark.visibility === "official") return null;
  if (mark.owned) return mark.hidden ? "My homebrew · hidden by a moderator" : mark.visibility === "public" ? "My homebrew · shared" : "My homebrew";
  const by = mark.author ? `Homebrew by ${mark.author}` : "Homebrew";
  return mark.lists?.length ? `${by} · in ${mark.lists.join(", ")}` : by;
}
