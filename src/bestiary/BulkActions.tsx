import { useState } from "react";
import { ENCOUNTER_MAX_GROUPS, NPC_AI_DRAFT_TAG, buildNpcImagePrompt, type NpcSummary } from "@whisperspace/sdk";
import { homebrewEntryPath } from "../catalog/catalogLinks";
import type { HomebrewItem, NpcList } from "@whisperspace/sdk/platform-client";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { Menu } from "../ui/Menu";
import { Modal } from "../ui/Modal";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";
import { NPC_LIST_NAME_MAX, listContentsText } from "./NpcLists";

// The bestiary's bulk actions: what can be done to the selected NPCs. Each action only touches
// the NPCs it applies to (you can delete your own, not official or community ones) and says
// what it did.

type Props = {
  client: PlatformClient;
  selected: NpcSummary[];
  isAdmin: boolean;
  lists: NpcList[];
  /** The list being viewed, if any (its "Remove from" action). */
  activeList: NpcList | null;
  /** Someone else's list being viewed (a followed module): copies are taken from the version you see. */
  viewedList?: string;
  /** After an action: refresh the bestiary (and lists). */
  onChanged: () => void;
  onClear: () => void;
  /** What the last action did, shown by the page (it outlives the selection). */
  onStatus: (message: string) => void;
  /** Open another page of the app (e.g. the encounter just made). */
  onOpen?: (path: string) => void;
  /** Homebrew an action made (e.g. an encounter), so the app's homebrew has it at once. */
  onHomebrewMade?: (item: HomebrewItem) => void;
};

type Failure = { name: string; error: string };

/** Runs one request per NPC in turn; stops early on a rate limit. */
async function eachNpc(
  items: NpcSummary[],
  run: (item: NpcSummary) => Promise<{ ok: true } | { ok: false; status: number; error: string; details?: unknown }>
) {
  let done = 0;
  const failures: Failure[] = [];
  for (const item of items) {
    const result = await run(item);
    if (result.ok) done++;
    else {
      failures.push({ name: item.name, error: describeNpcError(result) });
      if (result.error === "rate_limited") break;
    }
  }
  return { done, failures };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function BulkActions({ client, selected, isAdmin, lists, activeList, viewedList, onChanged, onClear, onStatus, onOpen, onHomebrewMade }: Props) {
  const [busy, setBusy] = useState("");
  const [listPicker, setListPicker] = useState(false);

  const deletable = selected.filter((n) => n.editable && (n.visibility !== "official" || isAdmin));
  const notOwned = selected.filter((n) => !n.owned);
  const ownedShared = selected.filter((n) => n.owned && n.visibility !== "official");
  const drafts = selected.filter((n) => n.editable && n.tags?.includes(NPC_AI_DRAFT_TAG));
  const missingPictures = selected.filter((n) => n.editable && (!n.images.portrait || !n.images.token));

  /** Runs an action, then reports: a short line when all went well, a dialog listing failures. */
  const act = async (label: string, work: () => Promise<{ message: string; failures?: Failure[] }>) => {
    setBusy(label);
    onStatus("");
    try {
      const { message, failures = [] } = await work();
      onStatus(message);
      if (failures.length) {
        await alertDialog({
          title: `${plural(failures.length, "NPC")} not changed`,
          message: (
            <ul className="bulk-failures">
              {failures.slice(0, 12).map((f, i) => <li key={i}><strong>{f.name}</strong>: {f.error}</li>)}
              {failures.length > 12 ? <li>…and {failures.length - 12} more.</li> : null}
            </ul>
          ),
        });
      }
    } finally {
      setBusy("");
      onChanged();
    }
  };

  const addToList = (list: NpcList) =>
    act("add", async () => {
      const result = await client.changeNpcListMembers(list.id, { add: selected.map((n) => n.id) }, csrfToken());
      if (!result.ok) return { message: "", failures: [{ name: list.name, error: describeNpcError(result) }] };
      const { added, skipped } = result.data;
      const already = selected.length - added - skipped.length;
      return {
        message: `Added ${plural(added, "NPC")} to ${list.name}${already ? ` (${already} already there)` : ""}.`,
        failures: selected.filter((n) => skipped.includes(n.id)).map((n) => ({ name: n.name, error: "You can't see this NPC any more." })),
      };
    });

  const removeFromList = (list: NpcList) =>
    act("remove", async () => {
      const result = await client.changeNpcListMembers(list.id, { remove: selected.map((n) => n.id) }, csrfToken());
      if (!result.ok) return { message: "", failures: [{ name: list.name, error: describeNpcError(result) }] };
      onClear();
      return { message: `Removed ${plural(result.data.removed, "NPC")} from ${list.name}.` };
    });

  const copy = () =>
    act("copy", async () => {
      const { done, failures } = await eachNpc(notOwned, (n) => client.copyNpc(n.id, csrfToken(), viewedList ? { list: viewedList } : undefined));
      return { message: `Copied ${plural(done, "NPC")} to your NPCs.`, failures };
    });

  const setVisibility = (visibility: "public" | "module" | "private") =>
    act(visibility, async () => {
      const targets = ownedShared.filter((n) => n.visibility !== visibility);
      const { done, failures } = await eachNpc(targets, async (n) => {
        const got = await client.getNpc(n.id);
        if (!got.ok) return got;
        return client.updateNpc(n.id, got.data.record, { csrfToken: csrfToken(), visibility, ifUnmodifiedSince: got.data.record.updatedAt });
      });
      return { message: `Made ${plural(done, "NPC")} ${visibility === "public" ? "public (community)" : visibility === "module" ? "part of your modules only" : "private"}.`, failures };
    });

  // One of each selected NPC (their stat blocks as they are now), as a new private encounter to tune.
  const makeEncounter = () =>
    act("encounter", async () => {
      const groups: Array<{ npc: { id: string; record: unknown }; count: number }> = [];
      const failures: Failure[] = [];
      for (const n of selected.slice(0, ENCOUNTER_MAX_GROUPS)) {
        const got = await client.getNpc(n.id, viewedList ? { list: viewedList } : undefined);
        if (got.ok) groups.push({ npc: { id: n.id, record: got.data.record }, count: 1 });
        else failures.push({ name: n.name, error: describeNpcError(got) });
      }
      if (!groups.length) return { message: "", failures };
      const name = selected.slice(0, ENCOUNTER_MAX_GROUPS).map((n) => n.name).join(", ").slice(0, 80);
      const made = await client.createHomebrew({ kind: "encounter", entry: { name, groups } as never }, csrfToken());
      if (!made.ok) return { message: "", failures: [{ name, error: describeNpcError(made) }] };
      onHomebrewMade?.(made.data.item);
      onClear();
      const path = homebrewEntryPath("encounter", made.data.item.id);
      if (path && onOpen) onOpen(path);
      return { message: `Made the encounter "${name}" (private). Set how many of each on its page.`, failures };
    });

  const markChecked = () =>
    act("checked", async () => {
      const { done, failures } = await eachNpc(drafts, async (n) => {
        const got = await client.getNpc(n.id);
        if (!got.ok) return got;
        const record = { ...got.data.record, tags: (got.data.record.tags ?? []).filter((t) => t !== NPC_AI_DRAFT_TAG) };
        return client.updateNpc(n.id, record, { csrfToken: csrfToken(), ifUnmodifiedSince: record.updatedAt });
      });
      return { message: `Marked ${plural(done, "AI draft")} as checked.`, failures };
    });

  const drawMissing = () =>
    act("draw", async () => {
      const { done, failures } = await eachNpc(missingPictures, async (n) => {
        const got = await client.getNpc(n.id);
        if (!got.ok) return got;
        return client.generateMissingNpcImages(n.id, buildNpcImagePrompt(got.data.record), csrfToken());
      });
      return {
        message: `Drawing pictures for ${plural(done, "NPC")}: about a minute per picture. They appear when they're ready.`,
        failures,
      };
    });

  const remove = async () => {
    const left = selected.length - deletable.length;
    const ok = await confirmDialog({
      title: `Delete ${plural(deletable.length, "NPC")}?`,
      message: (
        <>
          <p>This can't be undone. They're removed from every list too.</p>
          {left ? <p className="muted">{plural(left, "selected NPC")} you don't own (official or community) will be left alone.</p> : null}
        </>
      ),
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    await act("delete", async () => {
      const { done, failures } = await eachNpc(deletable, (n) => client.deleteNpc(n.id, csrfToken()));
      onClear();
      return { message: `Deleted ${plural(done, "NPC")}.`, failures };
    });
  };

  const disabled = Boolean(busy);
  /** "(n)" only when the action touches fewer than all the selected NPCs. */
  const of = (n: number) => (n === selected.length ? "" : ` (${n})`);
  return (
    <>
      <span className="bulk-count">{busy ? "Working…" : `${selected.length} selected`}</span>
      <button type="button" className="ghost" disabled={disabled} onClick={() => setListPicker(true)}>Add to list…</button>
      {activeList ? (
        <button type="button" className="ghost" disabled={disabled} onClick={() => void removeFromList(activeList)}>
          Remove from list
        </button>
      ) : null}
      {deletable.length ? (
        <button type="button" className="ghost danger" disabled={disabled} onClick={() => void remove()}>Delete{of(deletable.length)}</button>
      ) : null}
      <Menu
        label="More ▾"
        disabled={disabled}
        items={[
          { label: "Make an encounter", hint: selected.length > ENCOUNTER_MAX_GROUPS ? `From the first ${ENCOUNTER_MAX_GROUPS}` : "One of each, to tune", onSelect: () => void makeEncounter() },
          notOwned.length > 0 && { label: `Make my versions${of(notOwned.length)}`, hint: "Copies in your NPCs to change", onSelect: () => void copy() },
          ownedShared.some((n) => n.visibility !== "public") && { label: "Make public", hint: "Share in Community", onSelect: () => void setVisibility("public") },
          ownedShared.some((n) => n.visibility !== "module") && { label: "Share in modules only", hint: "Not in Community; GMs with your modules and places have them", onSelect: () => void setVisibility("module") },
          ownedShared.some((n) => n.visibility !== "private") && { label: "Make private", hint: "Only you can see them", onSelect: () => void setVisibility("private") },
          drafts.length > 0 && { label: `Mark checked${of(drafts.length)}`, hint: "Clears the AI draft label", onSelect: () => void markChecked() },
          isAdmin && missingPictures.length > 0 && {
            label: `Draw missing pictures${of(missingPictures.length)}`,
            hint: "About a minute per picture",
            onSelect: () => void drawMissing(),
          },
        ]}
      />
      <button type="button" className="ghost icon-button bulk-clear" disabled={disabled} onClick={onClear} aria-label="Clear selection" title="Clear selection">
        ✕
      </button>
      {listPicker ? (
        <BulkListDialog
          client={client}
          lists={lists}
          count={selected.length}
          onClose={() => setListPicker(false)}
          onPick={(list) => {
            setListPicker(false);
            void addToList(list);
          }}
        />
      ) : null}
    </>
  );
}

/** Pick one of your lists, or make a new one, to add the selection to. what: "3 entries" (default "3 NPCs"). */
export function BulkListDialog({
  client,
  lists,
  count,
  what,
  onClose,
  onPick,
}: {
  client: PlatformClient;
  lists: NpcList[];
  count: number;
  what?: string;
  onClose: () => void;
  onPick: (list: NpcList) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    const made = await client.createNpcList({ name: name.trim() }, csrfToken());
    setBusy(false);
    if (!made.ok) return setError(describeNpcError(made));
    onPick(made.data.list);
  };

  return (
    <Modal title={`Add ${what ?? plural(count, "NPC")} to a list`} onClose={onClose} cardClassName="dialog-card" titleAs="h3">
      <div className="stack">
        {lists.length ? (
          <ul className="npc-list-picker">
            {lists.map((list) => (
              <li key={list.id}>
                <button type="button" className="ghost bulk-list-choice" onClick={() => onPick(list)}>
                  <span>{list.name}</span>
                  <span className="muted">{listContentsText(list)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">You have no lists yet: make one below.</p>
        )}
        <form className="inline wrap npc-list-new" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <input aria-label="New list name" value={name} maxLength={NPC_LIST_NAME_MAX} placeholder="New list" onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="ghost" disabled={busy || !name.trim()}>{busy ? "Creating…" : "Create and add"}</button>
        </form>
        {error && <p className="npc-error">{error}</p>}
        <div className="inline wrap dialog-actions">
          <button type="button" className="ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
