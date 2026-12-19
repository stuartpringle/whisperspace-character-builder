import { useCallback, useEffect, useState } from "react";
import { moduleMemberKey, withSectionMembers, type HomebrewItem, type HomebrewKind, type ModuleDetails, type NpcSummary, type PlatformClient } from "@whisperspace/sdk/platform-client";
import { HOMEBREW_KIND_LABEL } from "../catalog/homebrewForm";
import { homebrewEntryPath } from "../catalog/catalogLinks";
import { BESTIARY_PATH } from "../app/paths";

/** A list member as a module shows it. */
export type ModuleMember = { type: "npc" | "homebrew"; id: string; name: string; kindLabel: string; kind?: HomebrewKind; href: string | null; shared: boolean };

export const memberKey = moduleMemberKey;

export function fromNpc(n: Pick<NpcSummary, "id" | "name" | "tier" | "visibility">): ModuleMember {
  return { type: "npc", id: n.id, name: n.name, kindLabel: `NPC · tier ${n.tier}`, href: `${BESTIARY_PATH}/${encodeURIComponent(n.id)}`, shared: n.visibility !== "private" };
}

/** An NPC just saved (its record and visibility), as a module member. */
export const fromNpcRecord = (record: Pick<NpcSummary, "id" | "name" | "tier">, visibility: NpcSummary["visibility"]): ModuleMember => fromNpc({ ...record, visibility });

export function fromHomebrew(h: HomebrewItem): ModuleMember {
  return { type: "homebrew", id: h.id, name: h.name, kindLabel: HOMEBREW_KIND_LABEL[h.kind] ?? h.kind, kind: h.kind, href: homebrewEntryPath(h.kind, h.id), shared: h.visibility !== "private" };
}

/** The members of a list (as the viewer sees it: a module version for others than its owner). */
export function useModuleMembers(client: PlatformClient, listId: string | null) {
  const [members, setMembers] = useState<ModuleMember[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!listId) return;
    setLoading(true);
    const [npcs, homebrew] = await Promise.all([client.listNpcs("default", { list: listId }), client.listHomebrew({ list: listId })]);
    setMembers([...(npcs.ok ? npcs.data.items.map(fromNpc) : []), ...(homebrew.ok ? homebrew.data.items.map(fromHomebrew) : [])].sort((a, b) => a.kindLabel.localeCompare(b.kindLabel) || a.name.localeCompare(b.name)));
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
  items: Array<{ type: "npc" | "homebrew"; id: string }>,
  csrfToken: string | undefined,
  module?: ModuleDetails
): Promise<{ ok: boolean; module?: ModuleDetails }> {
  const npcIds = items.filter((i) => i.type === "npc").map((i) => i.id);
  const homebrewIds = items.filter((i) => i.type === "homebrew").map((i) => i.id);
  const results = await Promise.all([
    ...(npcIds.length ? [client.changeNpcListMembers(listId, { add: npcIds }, csrfToken)] : []),
    ...homebrewIds.map((id) => client.addHomebrewToList(listId, id, csrfToken)),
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
