import { useEffect, useMemo, useState } from "react";
import type { HomebrewItem, HomebrewKind, NpcSummary, PlatformClient } from "@whisperspace/sdk/platform-client";
import { HOMEBREW_KIND_LABEL, withMyNpcVersions } from "@whisperspace/sdk/platform-client";
import { withMyVersions } from "@whisperspace/sdk";
import { Modal } from "../ui/Modal";
import { memberKey } from "./moduleMembers";

/** What a module section can have made for it in place (NPCs open the Bestiary's editor). */
export const MODULE_NEW_KINDS: Array<{ kind: "npc" | HomebrewKind; label: string }> = [
  { kind: "npc", label: "NPC" },
  { kind: "encounter", label: "Encounter" },
  { kind: "handout", label: "Handout" },
  { kind: "loottable", label: "Loot table" },
  { kind: "pregen", label: "Pregen" },
];

type Filter = "all" | "npc" | "encounter" | "handout" | "loottable" | "pregen" | "other";
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "All" },
  { id: "npc", label: "NPCs" },
  { id: "encounter", label: "Encounters" },
  { id: "handout", label: "Handouts" },
  { id: "loottable", label: "Loot tables" },
  { id: "pregen", label: "Pregens" },
  { id: "other", label: "Gear & feats" },
];
const MAIN_KINDS = new Set<string>(["encounter", "handout", "loottable", "pregen"]);

type Choice = { type: "npc" | "homebrew"; id: string; name: string; filter: Filter; detail: string };

/**
 * A module section's "+ Add": make something new for it, or tick existing NPCs and homebrew (yours,
 * official, and what's in your lists) to add. Adding puts them in the module too.
 */
export function AddContentDialog({
  client,
  homebrew,
  sectionTitle,
  inSection,
  sectionOf,
  onAdd,
  onCreate,
  onClose,
}: {
  client: PlatformClient;
  homebrew: HomebrewItem[];
  sectionTitle: string;
  /** Member keys already in this section. */
  inSection: Set<string>;
  /** Which other section a member key is in, if any. */
  sectionOf: (key: string) => string | null;
  onAdd: (items: Array<{ type: "npc" | "homebrew"; id: string }>) => Promise<string | null>;
  onCreate: (kind: "npc" | HomebrewKind) => void;
  onClose: () => void;
}) {
  const [npcs, setNpcs] = useState<NpcSummary[] | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void client.listNpcs("default").then((r) => {
      if (live) setNpcs(r.ok ? withMyNpcVersions(r.data.items, r.data.items) : []);
    });
    return () => {
      live = false;
    };
  }, [client]);

  const choices = useMemo<Choice[]>(() => {
    const fromNpcs = (npcs ?? []).map<Choice>((n) => ({
      type: "npc",
      id: n.id,
      name: n.name,
      filter: "npc",
      detail: `NPC · tier ${n.tier}${n.visibility === "official" ? " · official" : n.owned ? (n.visibility === "private" ? " · private" : "") : " · community"}`,
    }));
    const fromHomebrew = withMyVersions(homebrew).map<Choice>((h) => ({
      type: "homebrew",
      id: h.id,
      name: h.name,
      filter: MAIN_KINDS.has(h.kind) ? (h.kind as Filter) : "other",
      detail: `${HOMEBREW_KIND_LABEL[h.kind] ?? h.kind}${h.visibility === "official" ? " · official" : h.owned ? (h.visibility === "private" ? " · private" : "") : h.author ? ` · by ${h.author}` : ""}`,
    }));
    return [...fromNpcs, ...fromHomebrew].sort((a, b) => a.name.localeCompare(b.name));
  }, [npcs, homebrew]);

  const q = query.trim().toLowerCase();
  const shown = choices.filter((c) => (filter === "all" || c.filter === filter) && (!q || c.name.toLowerCase().includes(q) || c.detail.toLowerCase().includes(q)));
  const toggle = (key: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const add = async () => {
    setBusy(true);
    const items = choices.filter((c) => picked.has(memberKey(c))).map(({ type, id }) => ({ type, id }));
    const problem = await onAdd(items);
    setBusy(false);
    if (problem) setError(problem);
  };

  return (
    <Modal title={`Add to ${sectionTitle}`} onClose={onClose} closeDisabled={busy} cardClassName="add-content-card">
      <div className="add-content-new">
        <span className="muted">Make a new</span>
        {MODULE_NEW_KINDS.map((k) => (
          <button key={k.kind} type="button" className="ghost" onClick={() => onCreate(k.kind)}>+ {k.label}</button>
        ))}
      </div>
      <div className="add-content-filters">
        <input type="search" value={query} placeholder="Find NPCs and homebrew…" aria-label="Find NPCs and homebrew" data-autofocus onChange={(e) => setQuery(e.target.value)} />
        <div className="inline wrap catalog-source-chips" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" className={`ghost${filter === f.id ? " active" : ""}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>
          ))}
        </div>
      </div>
      <ul className="add-content-list">
        {!npcs ? <li className="muted">Loading…</li> : null}
        {npcs && !shown.length ? <li className="muted">Nothing matches.</li> : null}
        {shown.map((c) => {
          const key = memberKey(c);
          const here = inSection.has(key);
          const elsewhere = here ? null : sectionOf(key);
          return (
            <li key={key}>
              <label className={here ? "muted" : undefined}>
                <input type="checkbox" checked={here || picked.has(key)} disabled={here} onChange={() => toggle(key)} />
                <span className="add-content-name">{c.name}</span>
                <small className="muted">{c.detail}{here ? " · already here" : elsewhere ? ` · in ${elsewhere}` : ""}</small>
              </label>
            </li>
          );
        })}
      </ul>
      {error ? <p className="error">{error}</p> : null}
      <div className="inline">
        <button type="button" className="primary" disabled={!picked.size || busy} onClick={() => void add()}>
          {busy ? "Adding…" : picked.size ? `Add ${picked.size} to ${sectionTitle}` : "Tick what to add"}
        </button>
        <button type="button" className="ghost" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}
