import { useState } from "react";
import type { HomebrewItem, NpcList, PlatformClient } from "@whisperspace/sdk/platform-client";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { BulkListDialog } from "../bestiary/BulkActions";
import { csrfToken, withDisplayName } from "../bestiary/client";
import { describeHomebrewError } from "./homebrewForm";

// The catalogs' bulk actions for your own homebrew (as the bestiary's BulkActions for NPCs): add to
// a list, share or unshare, delete. Each goes one entry at a time and reports what didn't work.

const entries = (n: number) => `${n} ${n === 1 ? "entry" : "entries"}`;
type Result = { ok: true } | { ok: false; status: number; error: string; details?: unknown };

export function HomebrewBulkActions({
  client,
  selected,
  onChanged,
  onClear,
}: {
  client: PlatformClient;
  /** Your own entries (official ones and others' are never selectable). */
  selected: HomebrewItem[];
  /** After a change: the entries changed (deleted: null), so the page can update them. */
  onChanged: (updates: Array<{ id: string; item: HomebrewItem | null }>) => void;
  onClear: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [lists, setLists] = useState<NpcList[] | null>(null);

  const each = async (items: HomebrewItem[], run: (item: HomebrewItem) => Promise<Result>, done: string) => {
    setBusy(true);
    let count = 0;
    const failures: string[] = [];
    for (const item of items) {
      const result = await run(item);
      if (result.ok) count++;
      else {
        failures.push(`${item.name}: ${describeHomebrewError(result)}`);
        if (result.error === "rate_limited") break;
      }
    }
    setBusy(false);
    if (failures.length) await alertDialog({ title: `${entries(failures.length)} not changed`, message: <ul>{failures.map((f) => <li key={f}>{f}</li>)}</ul> });
    else await alertDialog({ title: "Done", message: `${done.replace("{n}", entries(count))}.` });
  };

  const setVisibility = (visibility: "public" | "module" | "private") => {
    const items = selected.filter((i) => i.visibility !== visibility);
    const updates: Array<{ id: string; item: HomebrewItem | null }> = [];
    return each(
      items,
      async (item) => {
        const run = () => client.updateHomebrew(item.id, { kind: item.kind, entry: item.entry, description: item.description, visibility }, csrfToken());
        const result = visibility !== "private" ? await withDisplayName(run, "Shared homebrew is credited to your display name.") : await run();
        if (result.ok) updates.push({ id: item.id, item: result.data.item });
        return result;
      },
      visibility === "public" ? "Shared {n} with the community" : visibility === "module" ? "{n} now in your modules only" : "Made {n} private"
    ).then(() => onChanged(updates));
  };

  const remove = async () => {
    const ok = await confirmDialog({
      title: `Delete ${entries(selected.length)}?`,
      message: "This can't be undone. They're taken out of every list too; characters that already have them keep their copy.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    const updates: Array<{ id: string; item: HomebrewItem | null }> = [];
    await each(selected, async (item) => {
      const result = await client.deleteHomebrew(item.id, csrfToken());
      if (result.ok) updates.push({ id: item.id, item: null });
      return result;
    }, "Deleted {n}");
    onChanged(updates);
    onClear();
  };

  const openLists = async () => {
    const result = await client.listNpcLists();
    if (!result.ok) return alertDialog({ title: "Couldn't load your lists", message: describeHomebrewError(result) });
    setLists(result.data.items);
  };

  return (
    <>
      <span className="bulk-count">{busy ? "Working…" : `${entries(selected.length)} selected`}</span>
      <button type="button" className="ghost" disabled={busy} onClick={() => void openLists()}>Add to list…</button>
      {selected.some((i) => i.visibility !== "public") ? <button type="button" className="ghost" disabled={busy} onClick={() => void setVisibility("public")}>Make public</button> : null}
      {selected.some((i) => i.visibility !== "module") ? <button type="button" className="ghost" disabled={busy} title="Not in the community; GMs with your modules and places have them" onClick={() => void setVisibility("module")}>Modules only</button> : null}
      {selected.some((i) => i.visibility !== "private") ? <button type="button" className="ghost" disabled={busy} onClick={() => void setVisibility("private")}>Make private</button> : null}
      <button type="button" className="ghost danger" disabled={busy} onClick={() => void remove()}>Delete</button>
      <button type="button" className="ghost icon-button bulk-clear" disabled={busy} onClick={onClear} aria-label="Clear selection" title="Clear selection">✕</button>
      {lists ? (
        <BulkListDialog
          client={client}
          lists={lists}
          count={selected.length}
          what={entries(selected.length)}
          onClose={() => setLists(null)}
          onPick={(list) => {
            setLists(null);
            void each(selected, (item) => client.addHomebrewToList(list.id, item.id, csrfToken()), `Added {n} to ${list.name}`);
          }}
        />
      ) : null}
    </>
  );
}
