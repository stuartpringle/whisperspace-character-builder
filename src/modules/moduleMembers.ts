import { useCallback, useEffect, useState } from "react";
import type { HomebrewItem, HomebrewKind, NpcSummary, PlatformClient } from "@whisperspace/sdk/platform-client";
import { HOMEBREW_KIND_LABEL } from "../catalog/homebrewForm";
import { homebrewEntryPath } from "../catalog/catalogLinks";
import { BESTIARY_PATH } from "../app/paths";

/** A list member as a module shows it. */
export type ModuleMember = { type: "npc" | "homebrew"; id: string; name: string; kindLabel: string; kind?: HomebrewKind; href: string | null; shared: boolean };

export const memberKey = (m: { type: string; id: string }) => `${m.type}:${m.id}`;

function fromNpc(n: NpcSummary): ModuleMember {
  return { type: "npc", id: n.id, name: n.name, kindLabel: `NPC · tier ${n.tier}`, href: `${BESTIARY_PATH}/${encodeURIComponent(n.id)}`, shared: n.visibility !== "private" };
}

function fromHomebrew(h: HomebrewItem): ModuleMember {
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

export function rangeText(min?: number, max?: number, unit = ""): string | null {
  if (min == null && max == null) return null;
  if (min != null && max != null && min !== max) return `${min}–${max}${unit}`;
  return `${min ?? max}${unit}`;
}

/** "Tier 1–3 · 3–5 players" */
export function moduleFacts(module: { tierMin?: number; tierMax?: number; playersMin?: number; playersMax?: number }): string {
  const tier = rangeText(module.tierMin, module.tierMax);
  const players = rangeText(module.playersMin, module.playersMax);
  return [tier ? `Tier ${tier}` : null, players ? `${players} players` : null].filter(Boolean).join(" · ");
}
