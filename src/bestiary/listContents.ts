// Loading and adding what a list or module holds, for its contents CSV (contentsCsv.ts) and the
// module editor's member list.
import type { HomebrewItem, NpcSummary, PlatformClient } from "@whisperspace/sdk/platform-client";
import type { OfficialEntry } from "../catalog/officialEntries";
import { addListMember } from "./NpcLists";
import type { ContentsEntry } from "./contentsCsv";

export const npcEntry = (n: Pick<NpcSummary, "id" | "name" | "tier" | "visibility">): ContentsEntry => ({ type: "npc", id: n.id, name: n.name, tier: n.tier, shared: n.visibility !== "private" });
export const homebrewEntry = (h: Pick<HomebrewItem, "id" | "name" | "kind" | "visibility">): ContentsEntry => ({ type: "homebrew", id: h.id, name: h.name, kind: h.kind, shared: h.visibility !== "private" });
export const officialEntry = (e: OfficialEntry): ContentsEntry => ({ type: "official", id: e.key, name: e.name, kind: e.kind, shared: true });

/** A list's NPCs and homebrew (as you can see them, GM content and all); null when they couldn't be loaded. */
export async function fetchListMembers(client: PlatformClient, listId: string): Promise<{ npcs: NpcSummary[]; homebrew: HomebrewItem[] } | null> {
  const [npcs, homebrew] = await Promise.all([client.listNpcs("default", { list: listId, gm: true }), client.listHomebrew({ list: listId, gm: true })]);
  return npcs.ok && homebrew.ok ? { npcs: npcs.data.items, homebrew: homebrew.data.items } : null;
}

/** Everything in a list, for its contents CSV: NPCs, homebrew, then rules entries (by `official` keys). */
export async function listContents(client: PlatformClient, listId: string, official: string[], entries: Map<string, OfficialEntry>): Promise<ContentsEntry[] | null> {
  const members = await fetchListMembers(client, listId);
  if (!members) return null;
  const rules = official.map((key) => {
    const entry = entries.get(key);
    return entry ? officialEntry(entry) : { type: "official" as const, id: key, name: key.split(":")[1] ?? key, kind: key.split(":")[0] };
  });
  const byName = (a: ContentsEntry, b: ContentsEntry) => a.name.localeCompare(b.name);
  return [...members.npcs.map(npcEntry).sort(byName), ...members.homebrew.map(homebrewEntry).sort(byName), ...rules.sort(byName)];
}

/** Where a contents CSV's rows are looked for by name: the rules, and your NPCs and homebrew. */
export async function knownEntries(client: PlatformClient, entries: Map<string, OfficialEntry>): Promise<ContentsEntry[]> {
  const [npcs, homebrew] = await Promise.all([client.listNpcs("mine"), client.listHomebrew({ scope: "mine" })]);
  return [
    ...[...entries.values()].map(officialEntry),
    ...(npcs.ok ? npcs.data.items.map(npcEntry) : []),
    ...(homebrew.ok ? homebrew.data.items.map(homebrewEntry) : []),
  ];
}

/** Adds entries to one of your lists. Returns the ones that couldn't be added, with why. */
export async function addContents(client: PlatformClient, listId: string, add: ContentsEntry[], csrf: string | undefined): Promise<Array<{ entry: ContentsEntry; why: string }>> {
  const failed: Array<{ entry: ContentsEntry; why: string }> = [];
  const npcs = add.filter((e) => e.type === "npc");
  if (npcs.length) {
    const result = await client.changeNpcListMembers(listId, { add: npcs.map((e) => e.id) }, csrf);
    if (!result.ok) failed.push(...npcs.map((entry) => ({ entry, why: result.message ?? "Couldn't add the NPCs." })));
  }
  for (const entry of add.filter((e) => e.type !== "npc")) {
    const result = await addListMember(client, listId, { kind: entry.type, id: entry.id }, csrf);
    if (!result.ok) failed.push({ entry, why: result.message ?? (result.status === 404 ? "Not found, or not shared with you." : "Couldn't add it.") });
  }
  return failed;
}
