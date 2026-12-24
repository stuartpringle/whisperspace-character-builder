// Each member's journal in a campaign: their own notes, private (only they see them) or shared
// with the table. GMs can remove what was shared (tidying up), never read what wasn't.
import { useCallback, useEffect, useState } from "react";
import { CAMPAIGN_LIMITS, type Campaign, type CampaignJournalEntry, type PlatformClient } from "@whisperspace/sdk/platform-client";
import { readCsrfCookie } from "../platform/characterApi";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { LoreText } from "../lore/LoreText";

type Draft = { title: string; text: string; shared: boolean };

export function CampaignJournalSection({ client, campaign }: { client: PlatformClient; campaign: Campaign }) {
  const gm = campaign.role === "gm";
  const [items, setItems] = useState<CampaignJournalEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await client.listCampaignJournal(campaign.id);
    setFailed(!r.ok);
    if (r.ok) setItems(r.data.items);
  }, [client, campaign.id]);
  useEffect(() => void load(), [load]);

  const problem = (r: { error: string; message?: string }) =>
    void alertDialog({ title: "Couldn't save that", message: r.error === "journal_full" ? `Up to ${CAMPAIGN_LIMITS.journalEntries} entries each in a campaign: remove one first.` : r.message ?? "Try again in a moment." });
  const save = async (entry: CampaignJournalEntry | null, d: Draft) => {
    setBusy(true);
    const r = entry ? await client.updateCampaignJournal(campaign.id, entry.id, d, readCsrfCookie()) : await client.addCampaignJournal(campaign.id, d, readCsrfCookie());
    setBusy(false);
    if (!r.ok) return problem(r);
    setItems((list) => [r.data.entry, ...(list ?? []).filter((e) => e.id !== r.data.entry.id)]);
    setEditing(null);
  };
  const remove = async (entry: CampaignJournalEntry) => {
    const message = entry.mine ? "It goes for good." : `It was ${entry.authorName ?? "a player"}'s, shared with the table. It goes for good, for them too.`;
    if (!(await confirmDialog({ title: `Remove "${entry.title}"?`, message, confirmLabel: "Remove", danger: true }))) return;
    const r = await client.removeCampaignJournal(campaign.id, entry.id, readCsrfCookie());
    if (!r.ok) return problem(r);
    setItems((list) => (list ?? []).filter((e) => e.id !== entry.id));
  };

  if (failed && !items) return <p className="muted">Couldn't load the journal. <button type="button" className="link-button" onClick={() => void load()}>Try again</button></p>;
  if (!items) return <p className="muted">Loading…</p>;
  const mine = items.filter((e) => e.mine).length;
  return (
    <div className="stack">
      {editing === "new" ? (
        <JournalEditor initial={{ title: "", text: "", shared: false }} busy={busy} onCancel={() => setEditing(null)} onSave={(d) => void save(null, d)} />
      ) : (
        <div>
          <button type="button" className="ghost" disabled={mine >= CAMPAIGN_LIMITS.journalEntries} onClick={() => setEditing("new")}>Write an entry</button>
        </div>
      )}
      {items.map((e) =>
        editing === e.id ? (
          <JournalEditor key={e.id} initial={{ title: e.title, text: e.text, shared: e.shared }} busy={busy} onCancel={() => setEditing(null)} onSave={(d) => void save(e, d)} />
        ) : (
          <article key={e.id} className="card-inset campaign-journal-entry">
            <div className="inline wrap">
              <strong>{e.title}</strong>
              <small className="muted">
                {e.mine ? "You" : e.authorName ?? "A player"} · {new Date(e.updatedAt).toLocaleDateString()} · {e.shared ? "shared with the table" : "only you"}
              </small>
              <span className="inline" style={{ marginLeft: "auto" }}>
                {e.mine ? <button type="button" className="ghost small" onClick={() => setEditing(e.id)}>Edit</button> : null}
                {e.mine || (gm && e.shared) ? <button type="button" className="ghost small danger" onClick={() => void remove(e)}>Remove</button> : null}
              </span>
            </div>
            {e.text ? <LoreText text={e.text} /> : null}
          </article>
        ),
      )}
      {!items.length && editing !== "new" ? <p className="muted">No entries yet. Your notes stay yours unless you share them with the table.</p> : null}
    </div>
  );
}

function JournalEditor({ initial, busy, onSave, onCancel }: { initial: Draft; busy: boolean; onSave: (d: Draft) => void; onCancel: () => void }) {
  const [d, setD] = useState(initial);
  return (
    <form
      className="card-inset stack"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ ...d, title: d.title.trim() || "Untitled", text: d.text.trim() });
      }}
    >
      <input value={d.title} maxLength={200} placeholder="Title" aria-label="Title" autoFocus onChange={(e) => setD({ ...d, title: e.target.value })} />
      <textarea value={d.text} maxLength={CAMPAIGN_LIMITS.journalText} rows={6} placeholder="Notes, theories, what you'd do next. [[Lore name]] links a lore entry." aria-label="Entry" onChange={(e) => setD({ ...d, text: e.target.value })} />
      <div className="inline wrap">
        <label className="inline-check">
          <input type="checkbox" checked={d.shared} onChange={(e) => setD({ ...d, shared: e.target.checked })} /> Share with the table
        </label>
        <button type="submit" className="small" disabled={busy || (!d.title.trim() && !d.text.trim())}>Save</button>
        <button type="button" className="ghost small" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
