import { useCallback, useEffect, useMemo, useState } from "react";
import { moduleMemberKey, withSectionMembers, type HomebrewItem, type HomebrewKind, type ModuleDetails, type NpcSummary, type PlatformClient } from "@whisperspace/sdk/platform-client";
import { HOMEBREW_KIND_LABEL } from "../catalog/homebrewForm";
import { homebrewEntryPath } from "../catalog/catalogLinks";
import { BESTIARY_PATH } from "../app/paths";
import { officialEntryName, type OfficialEntry } from "../catalog/officialEntries";
import { parseOfficialKey } from "@whisperspace/sdk";
import { addListMember } from "../bestiary/NpcLists";
import { fetchListMembers } from "../bestiary/listContents";
import type { ContentsEntry } from "../bestiary/contentsCsv";

/** A list member as a module shows it (an official rules entry's id is its key). */
export type ModuleMember = { type: "npc" | "homebrew" | "official"; id: string; name: string; kindLabel: string; kind?: HomebrewKind; tier?: number; href: string | null; shared: boolean; /** Not the module's own: from this place it uses. */ place?: { id: string; name: string } };

export const memberKey = moduleMemberKey;

export function fromNpc(n: Pick<NpcSummary, "id" | "name" | "tier" | "visibility">): ModuleMember {
  return { type: "npc", id: n.id, name: n.name, kindLabel: `NPC · tier ${n.tier}`, tier: n.tier, href: `${BESTIARY_PATH}/${encodeURIComponent(n.id)}`, shared: n.visibility !== "private" };
}

/** A member as its contents CSV row (contentsCsv.ts). */
export const memberEntry = (m: ModuleMember): ContentsEntry => ({ type: m.type, id: m.id, name: m.name, kind: m.kind, tier: m.tier, shared: m.shared });

/** An entry a CSV named, as a member (until the module is saved and its members load again). */
export function entryMember(e: ContentsEntry, entries: Map<string, OfficialEntry>): ModuleMember {
  if (e.type === "official") return fromOfficial(e.id, entries);
  if (e.type === "npc") return fromNpc({ id: e.id, name: e.name, tier: (e.tier ?? 1) as NpcSummary["tier"], visibility: e.shared ? "public" : "private" });
  const kind = e.kind as HomebrewKind;
  return { type: "homebrew", id: e.id, name: e.name, kindLabel: HOMEBREW_KIND_LABEL[kind] ?? "Homebrew", kind, href: homebrewEntryPath(kind, e.id), shared: Boolean(e.shared) };
}

/** An NPC just saved (its record and visibility), as a module member. */
export const fromNpcRecord = (record: Pick<NpcSummary, "id" | "name" | "tier">, visibility: NpcSummary["visibility"]): ModuleMember => fromNpc({ ...record, visibility });

export function fromHomebrew(h: HomebrewItem): ModuleMember {
  return { type: "homebrew", id: h.id, name: h.name, kindLabel: HOMEBREW_KIND_LABEL[h.kind] ?? h.kind, kind: h.kind, href: homebrewEntryPath(h.kind, h.id), shared: h.visibility !== "private" };
}

/** An official rules entry (by its key) as a module member; named by its key's id if the rules no longer have it. */
export function fromOfficial(key: string, entries: Map<string, OfficialEntry>): ModuleMember {
  const entry = entries.get(key);
  const kind = entry?.kind ?? parseOfficialKey(key)?.kind;
  return { type: "official", id: key, name: officialEntryName(entries, key), kindLabel: `${kind ? HOMEBREW_KIND_LABEL[kind] ?? kind : "Entry"} · core rules`, kind, href: entry?.path ?? null, shared: true };
}

const byKindAndName = (a: ModuleMember, b: ModuleMember) => a.kindLabel.localeCompare(b.kindLabel) || a.name.localeCompare(b.name);

/**
 * The members of a list (as the viewer sees it: a module version for others than its owner).
 * official: the list's official entries' keys (on the list object), named from `entries`.
 */
const NO_ENTRIES = new Map<string, OfficialEntry>();

export function useModuleMembers(client: PlatformClient, listId: string | null, official: string[] = [], entries: Map<string, OfficialEntry> = NO_ENTRIES) {
  const [fetched, setMembers] = useState<ModuleMember[]>([]);
  const officialKeys = official.join("\n");
  const members = useMemo(
    () => [...fetched, ...(officialKeys ? officialKeys.split("\n").map((key) => fromOfficial(key, entries)) : [])].sort(byKindAndName),
    [fetched, officialKeys, entries]
  );
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!listId) {
      setMembers([]);
      return setLoading(false);
    }
    setLoading(true);
    const got = await fetchListMembers(client, listId);
    setMembers(got ? [...got.npcs.map(fromNpc), ...got.homebrew.map(fromHomebrew)] : []);
    setLoading(false);
  }, [client, listId]);
  useEffect(() => void load(), [load]);
  return { members, loading, reload: load };
}

export { rangeText, moduleFacts } from "@whisperspace/sdk/platform-client";

/**
 * Put content in one of your module's sections (adding it to the module's list first when it isn't
 * in it yet). Used by the module editor's Add dialog and by "+ New NPC" coming back from the Bestiary.
 */
export async function addToModuleSection(
  client: PlatformClient,
  listId: string,
  sectionId: string | null,
  items: Array<{ type: "npc" | "homebrew" | "official"; id: string }>,
  csrfToken: string | undefined,
  module?: ModuleDetails
): Promise<{ ok: boolean; module?: ModuleDetails }> {
  const npcIds = items.filter((i) => i.type === "npc").map((i) => i.id);
  const results = await Promise.all([
    ...(npcIds.length ? [client.changeNpcListMembers(listId, { add: npcIds }, csrfToken)] : []),
    ...items.filter((i) => i.type !== "npc").map((i) => addListMember(client, listId, { kind: i.type, id: i.id }, csrfToken)),
  ]);
  if (results.some((r) => !r.ok)) return { ok: false };
  if (!sectionId) return { ok: true };
  let current = module;
  if (!current) {
    const lists = await client.listNpcLists();
    current = lists.ok ? lists.data.items.find((l) => l.id === listId)?.module ?? undefined : undefined;
  }
  if (!current) return { ok: true };
  const next: ModuleDetails = {
    ...current,
    sections: current.sections.map((s) =>
      s.id === sectionId ? withSectionMembers(s, items) : s
    ),
  };
  if (module) return { ok: true, module: next };
  const saved = await client.setListModule(listId, next, csrfToken);
  return { ok: saved.ok, module: saved.ok ? saved.data.list.module ?? next : undefined };
}
