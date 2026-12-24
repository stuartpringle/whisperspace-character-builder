// Homebrew gear in the builder: entries from the character API (/homebrew) are templates in the
// rules data's shape, so they merge into GearData and show and buy like official gear.
import type { HomebrewEntry, HomebrewItem, HomebrewKind } from "@whisperspace/sdk/platform-client";
import type { GearData, HomebrewMark } from "./gearCatalog";
import type { FeatOption } from "./rulesTables";
import {
  EMPATHIC_ABILITIES,
  NANOMANCY_EFFECTS,
  empathicAbilityFromEntry,
  lootTableFromEntry,
  encounterFromEntry,
  handoutFromEntry,
  rollTableFromEntry,
  type Encounter,
  type RollTable,
  type Handout,
  type LootTable,
  nanomancyEffectFromEntry,
  type CustomEmpathicAbility,
  type NanomancyEffect,
} from "@whisperspace/sdk";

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
  ...(item.aiUse ? { aiUse: item.aiUse, ...(item.aiNote ? { aiNote: item.aiNote } : {}) } : {}),
  ...(item.versionOf
    ? { versionOf: item.versionOf.author ? `${item.versionOf.name} by ${item.versionOf.author}` : item.versionOf.name, ...(item.versionOf.updated ? { originalUpdated: true } : {}) }
    : {}),
});

/** Official gear plus homebrew entries (each once, by id), appended to the matching lists. */
export function mergeHomebrew(gear: GearData, items: HomebrewItem[]): GearData {
  if (!items.length) return gear;
  const seen = new Set<string>();
  // Feats merge separately (mergeHomebrewFeats).
  const add = { weapon: [], armour: [], item: [], cyberware: [], narcotic: [], rig: [], software: [] } as Partial<Record<HomebrewKind, unknown[]>>;
  for (const item of items) {
    if (seen.has(item.id) || !add[item.kind]) continue;
    seen.add(item.id);
    add[item.kind]!.push({ ...item.entry, name: item.entry.name || item.name, id: homebrewCatalogId(item), homebrew: homebrewMark(item) });
  }
  type Of<T> = T extends Array<infer E> ? E[] : never;
  const join = <T extends unknown[]>(base: T, extra: unknown[]) => (extra.length ? ([...base, ...extra] as Of<T>) : base);
  return {
    weapons: { ...gear.weapons, weapons: join(gear.weapons.weapons, add.weapon!) },
    armour: { ...gear.armour, armor: join(gear.armour.armor, add.armour!) },
    items: { ...gear.items, items: join(gear.items.items, add.item!) },
    cyberware: { ...gear.cyberware, cyberware: join(gear.cyberware.cyberware, add.cyberware!) },
    narcotics: { ...gear.narcotics, narcotics: join(gear.narcotics.narcotics, add.narcotic!) },
    hacking: { ...gear.hacking, rigs: join(gear.hacking.rigs, add.rig!), software: join(gear.hacking.software, add.software!) },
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
      gameplayEffects: Array.isArray(e.gameplayEffects) ? e.gameplayEffects.filter((x): x is string => typeof x === "string") : undefined,
      id: homebrewCatalogId(item),
      homebrew: homebrewMark(item),
    });
  }
  return extra.length ? [...feats, ...extra] : feats;
}

/** A nanomantic effect in the catalog and the Nanomancy step: official, or homebrew (marked). */
export type NanomancyEntry = NanomancyEffect & { homebrew?: HomebrewMark };
/** An empathic ability: official (automatic with its path's feat), or homebrew (opt-in; any path). */
export type EmpathyEntry = CustomEmpathicAbility & { homebrew?: HomebrewMark };

/** Official nanomantic effects plus homebrew ones (each once, by id). */
export function mergeHomebrewNanomancy(items: HomebrewItem[]): NanomancyEntry[] {
  const seen = new Set<string>();
  const extra: NanomancyEntry[] = [];
  for (const item of items) {
    if (item.kind !== "nanomancy" || seen.has(item.id)) continue;
    seen.add(item.id);
    extra.push({ ...nanomancyEffectFromEntry(homebrewCatalogId(item), { ...item.entry, name: item.entry.name || item.name }), homebrew: homebrewMark(item) });
  }
  return [...NANOMANCY_EFFECTS, ...extra];
}

/** Official empathic abilities plus homebrew ones (each once, by id). */
export function mergeHomebrewEmpathy(items: HomebrewItem[]): EmpathyEntry[] {
  const seen = new Set<string>();
  const extra: EmpathyEntry[] = [];
  for (const item of items) {
    if (item.kind !== "empathy" || seen.has(item.id)) continue;
    seen.add(item.id);
    extra.push({ ...empathicAbilityFromEntry(homebrewCatalogId(item), { ...item.entry, name: item.entry.name || item.name }), homebrew: homebrewMark(item) });
  }
  return [...EMPATHIC_ABILITIES, ...extra];
}

/** A pregen in the catalog: a character snapshot others copy (official pregens are admin-made homebrew). */
export type PregenEntry = { id: string; name: string; role: string; summary: string; character: Record<string, unknown>; homebrew: HomebrewMark };

/** Pregens from homebrew (each once, by id), official ones first. */
export function mergePregens(items: HomebrewItem[]): PregenEntry[] {
  const seen = new Set<string>();
  const out: PregenEntry[] = [];
  for (const item of items) {
    if (item.kind !== "pregen" || seen.has(item.id)) continue;
    const character = item.entry.character;
    if (!character || typeof character !== "object" || Array.isArray(character)) continue;
    seen.add(item.id);
    const str = (v: unknown) => (typeof v === "string" ? v : "");
    out.push({ id: homebrewCatalogId(item), name: item.entry.name || item.name, role: str(item.entry.role), summary: str(item.entry.summary), character, homebrew: homebrewMark(item) });
  }
  const rank = (p: PregenEntry) => (p.homebrew.visibility === "official" ? 0 : 1);
  return out.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** One kind's homebrew as catalog entries (each once, by id; by name), via the sdk's `fromEntry`. */
function mergeKind<T extends { name: string }>(items: HomebrewItem[], kind: HomebrewKind, fromEntry: (entry: Record<string, unknown>) => T): Array<T & { id: string; homebrew: HomebrewMark }> {
  const seen = new Set<string>();
  const out: Array<T & { id: string; homebrew: HomebrewMark }> = [];
  for (const item of items) {
    if (item.kind !== kind || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push({ ...fromEntry({ ...item.entry, name: item.entry.name || item.name }), id: homebrewCatalogId(item), homebrew: homebrewMark(item) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** A loot table in the catalog (homebrew kind "loottable"; official ones are admin-made). */
export type LootTableEntry = LootTable & { id: string; homebrew: HomebrewMark };

/** Loot tables from homebrew (each once, by id). */
export const mergeLootTables = (items: HomebrewItem[]): LootTableEntry[] => mergeKind(items, "loottable", lootTableFromEntry);

/** A handout in the catalog (homebrew kind "handout"). */
export type HandoutEntry = Handout & { id: string; homebrew: HomebrewMark };

/** Handouts from homebrew (each once, by id). */
export const mergeHandouts = (items: HomebrewItem[]): HandoutEntry[] => mergeKind(items, "handout", handoutFromEntry);

/** An encounter in the catalog (homebrew kind "encounter"). */
export type EncounterEntry = Encounter & { id: string; homebrew: HomebrewMark };

/** Encounters from homebrew (each once, by id). */
export const mergeEncounters = (items: HomebrewItem[]): EncounterEntry[] => mergeKind(items, "encounter", encounterFromEntry);

/** A roll table in the catalog (homebrew kind "rolltable"). */
export type RollTableEntry = RollTable & { id: string; homebrew: HomebrewMark };

/** Roll tables from homebrew (each once, by id). */
export const mergeRollTables = (items: HomebrewItem[]): RollTableEntry[] => mergeKind(items, "rolltable", rollTableFromEntry);

/** An entry as the character keeps it: a plain copy without the catalog's homebrew mark. */
export function withoutMark<T extends { homebrew?: unknown }>(entry: T): Omit<T, "homebrew"> {
  const { homebrew: _h, ...rest } = entry;
  return rest;
}

/** A short "who made it" label for a homebrew catalog entry. */
export function homebrewLabel(mark: HomebrewMark | undefined): string | null {
  if (!mark) return null;
  if (mark.visibility === "official") return null;
  if (mark.owned && mark.versionOf)
    return `My version (of ${mark.versionOf})${mark.originalUpdated ? " · original updated since" : ""}${mark.lists?.length ? ` · in ${mark.lists.join(", ")}` : ""}`;
  if (mark.owned) return mark.hidden ? "My homebrew · hidden by a moderator" : mark.visibility === "public" ? "My homebrew · shared" : mark.visibility === "module" ? "My homebrew · modules only" : "My homebrew";
  const by = mark.author ? `Homebrew by ${mark.author}` : "Homebrew";
  return mark.lists?.length ? `${by} · in ${mark.lists.join(", ")}` : by;
}
