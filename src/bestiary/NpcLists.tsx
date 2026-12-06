import { useEffect, useState } from "react";
import type { NpcList } from "@whisperspace/sdk/platform-client";
import { Modal } from "../ui/Modal";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";

// NPC lists: your own groupings of NPCs (one per campaign, say). A list can hold any NPC you can
// see, including official and community ones; The Transcribinator can be pointed at one.

export const NPC_LIST_NAME_MAX = 80;
export const NPC_LIST_DESCRIPTION_MAX = 500;

type ListFields = { name: string; description: string | null };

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

  const submit = async () => {
    if (!name.trim()) return setError("Give the list a name.");
    setBusy(true);
    const message = await onSubmit({ name: name.trim(), description: description.trim() || null });
    setBusy(false);
    if (message) setError(message);
    else onClose();
  };

  return (
    <Modal title={title} onClose={onClose} cardClassName="dialog-card" titleAs="h3">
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
          <button type="button" className="ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? "Saving…" : submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Ticks which of your lists hold one NPC; changes save straight away. */
export function ListPickerDialog({
  client,
  npcId,
  npcName,
  onClose,
  onChanged,
}: {
  client: PlatformClient;
  npcId: string;
  npcName: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [lists, setLists] = useState<NpcList[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    const result = await client.listNpcLists(npcId);
    if (result.ok) setLists(result.data.items);
    else setError(describeNpcError(result));
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, npcId]);

  const toggle = async (list: NpcList) => {
    setBusy(list.id);
    setError("");
    const result = list.contains
      ? await client.removeNpcFromList(list.id, npcId, csrfToken())
      : await client.addNpcToList(list.id, npcId, csrfToken());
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
    const added = await client.addNpcToList(made.data.list.id, npcId, csrfToken());
    setBusy(null);
    if (!added.ok) setError(describeNpcError(added));
    setNewName("");
    await load();
    onChanged();
  };

  return (
    <Modal title={`Lists for ${npcName || "this NPC"}`} onClose={onClose} cardClassName="dialog-card" titleAs="h3">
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
                  <span className="muted">{list.count} NPC{list.count === 1 ? "" : "s"}</span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">You have no lists yet. Make one for a campaign, a location or a faction.</p>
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
