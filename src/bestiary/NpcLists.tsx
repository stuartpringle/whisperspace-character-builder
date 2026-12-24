import { listNoun } from "./shareList";
import { useEffect, useState } from "react";
import type { NpcList } from "@whisperspace/sdk/platform-client";
import { Modal } from "../ui/Modal";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";
import { useChangedSince, useGuardedClose } from "../ui/useGuardedClose";

// Lists: your own groupings of NPCs and homebrew gear and feats (one per campaign, say). A list can
// hold anything you can see, including official and community entries; The Transcribinator can be
// pointed at one, and following someone's public list brings its homebrew into your builder.

export const NPC_LIST_NAME_MAX = 80;
export const NPC_LIST_DESCRIPTION_MAX = 500;

type ListFields = { name: string; description: string | null };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "3 NPCs · 2 homebrew · 4 rules entries" (NPCs left out of a list without any, the others when there are some). */
export function listContentsText(list: { count: number; homebrewCount?: number; official?: string[] }): string {
  const homebrew = list.homebrewCount ? `${list.homebrewCount} homebrew` : null;
  const official = list.official?.length ? plural(list.official.length, "rules entry").replace(/entrys$/, "entries") : null;
  return [list.count || (!homebrew && !official) ? plural(list.count, "NPC") : null, homebrew, official].filter(Boolean).join(" · ");
}

/**
 * For a delete confirm: " It's also taken out of: Ashfall campaign, Dock Heist (module)." naming
 * your lists and modules that hold it, or "" when none do (or they can't be checked).
 */
export async function inListsText(client: PlatformClient, target: Pick<ListTarget, "kind" | "id">): Promise<string> {
  const result = await listMembership(client, target).lists();
  if (!result.ok) return "";
  const names = result.data.items.filter((l) => l.contains).map((l) => (l.module ? `${l.name} (${listNoun(l)})` : l.name));
  return names.length ? ` It's also taken out of: ${names.join(", ")}.` : "";
}

/** What a list picker adds: an NPC, a homebrew entry (gear or feat), or an official rules entry (id: its key, officialKey). */
export type ListTarget = { kind: "npc" | "homebrew" | "official"; id: string; name: string };

type MemberRef = Pick<ListTarget, "kind" | "id">;

/** Adds an NPC, homebrew entry or official entry to one of your lists. */
export const addListMember = (client: PlatformClient, listId: string, { kind, id }: MemberRef, csrf = csrfToken()) =>
  kind === "npc" ? client.addNpcToList(listId, id, csrf) : kind === "homebrew" ? client.addHomebrewToList(listId, id, csrf) : client.addOfficialToList(listId, id, csrf);
/** Takes it out again. */
export const removeListMember = (client: PlatformClient, listId: string, { kind, id }: MemberRef, csrf = csrfToken()) =>
  kind === "npc" ? client.removeNpcFromList(listId, id, csrf) : kind === "homebrew" ? client.removeHomebrewFromList(listId, id, csrf) : client.removeOfficialFromList(listId, id, csrf);

/** Your lists (each saying whether it holds the target), and adding it to or taking it out of one. */
export function listMembership(client: PlatformClient, target: MemberRef) {
  const { kind, id } = target;
  return {
    lists: () => client.listNpcLists(kind === "npc" ? id : kind === "homebrew" ? { homebrew: id } : { official: id }),
    add: (listId: string) => addListMember(client, listId, target),
    remove: (listId: string) => removeListMember(client, listId, target),
  };
}

/** New list / Rename: name and an optional description. Resolves with an error message or "". */
export function ListFormDialog({
  title,
  submitLabel,
  initial,
  onSubmit,
  onClose,
}: {
  title: string;
  submitLabel: string;
  initial?: ListFields;
  onSubmit: (fields: ListFields) => Promise<string>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const close = useGuardedClose(useChangedSince(`${name}\n${description}`), onClose);

  const submit = async () => {
    if (!name.trim()) return setError("Give the list a name.");
    setBusy(true);
    const message = await onSubmit({ name: name.trim(), description: description.trim() || null });
    setBusy(false);
    if (message) setError(message);
    else onClose();
  };

  return (
    <Modal title={title} onClose={() => void close()} cardClassName="dialog-card" titleAs="h3">
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div>
          <label htmlFor="npc-list-name">Name</label>
          <input id="npc-list-name" value={name} maxLength={NPC_LIST_NAME_MAX} placeholder="e.g. Ashfall campaign" onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label htmlFor="npc-list-description">Description (optional)</label>
          <textarea id="npc-list-description" rows={3} value={description} maxLength={NPC_LIST_DESCRIPTION_MAX} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {error && <p className="npc-error">{error}</p>}
        <div className="inline wrap dialog-actions">
          <button type="button" className="ghost" onClick={() => void close()}>Cancel</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? "Saving…" : submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Ticks which of your lists hold one NPC or homebrew entry; changes save straight away. */
export function ListPickerDialog({
  client,
  target,
  onClose,
  onChanged,
}: {
  client: PlatformClient;
  target: ListTarget;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { id } = target;
  const isNpc = target.kind === "npc";
  const membership = listMembership(client, target);
  const add = membership.add;
  const [lists, setLists] = useState<NpcList[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    const result = await membership.lists();
    if (result.ok) setLists(result.data.items);
    else setError(describeNpcError(result));
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, id]);

  const toggle = async (list: NpcList) => {
    setBusy(list.id);
    setError("");
    const result = list.contains ? await membership.remove(list.id) : await add(list.id);
    setBusy(null);
    if (!result.ok) return setError(describeNpcError(result));
    setLists((prev) => prev?.map((l) => (l.id === list.id ? { ...result.data.list, contains: !list.contains } : l)) ?? null);
    onChanged();
  };

  const createAndAdd = async () => {
    const name = newName.trim();
    if (!name) return;
    setBusy("new");
    setError("");
    const made = await client.createNpcList({ name }, csrfToken());
    if (!made.ok) {
      setBusy(null);
      return setError(describeNpcError(made));
    }
    const added = await add(made.data.list.id);
    setBusy(null);
    if (!added.ok) setError(describeNpcError(added));
    setNewName("");
    await load();
    onChanged();
  };

  return (
    <Modal title={`Lists for ${target.name || (isNpc ? "this NPC" : "this entry")}`} onClose={onClose} cardClassName="dialog-card" titleAs="h3">
      <div className="stack">
        {lists === null ? (
          <p className="muted">{error || "Loading…"}</p>
        ) : lists.length ? (
          <ul className="npc-list-picker">
            {lists.map((list) => (
              <li key={list.id}>
                <label className="npc-check">
                  <input type="checkbox" checked={Boolean(list.contains)} disabled={busy !== null} onChange={() => void toggle(list)} />
                  <span>{list.name}</span>
                  <span className="muted">{listContentsText(list)}</span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">You have no lists yet. Make one for a campaign, a location, a faction or a shop.</p>
        )}
        <form className="inline wrap npc-list-new" onSubmit={(e) => { e.preventDefault(); void createAndAdd(); }}>
          <input aria-label="New list name" value={newName} maxLength={NPC_LIST_NAME_MAX} placeholder="New list" onChange={(e) => setNewName(e.target.value)} />
          <button type="submit" className="ghost" disabled={busy !== null || !newName.trim()}>{busy === "new" ? "Adding…" : "Create and add"}</button>
        </form>
        {lists !== null && error && <p className="npc-error">{error}</p>}
        <div className="inline wrap dialog-actions">
          <button type="button" className="primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </Modal>
  );
}
