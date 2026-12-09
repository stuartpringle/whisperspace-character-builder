import { useCallback, useEffect, useState } from "react";
import type { ModerationAction, ModerationEntry, ReportType } from "@whisperspace/sdk/platform-client";
import { PageShell } from "../app/chrome/PageShell";
import type { BuilderApp } from "../app/useBuilderApp";
import { BESTIARY_PATH } from "../bestiary/BestiaryPage";
import { csrfToken, describeNpcError } from "../bestiary/client";
import { FEATS_PATH } from "../feats/FeatsPage";
import { GEAR_PATH } from "../gear/GearPage";
import { GEAR_KINDS } from "../gear/gearKinds";
import { homebrewCatalogId } from "../model/homebrew";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { PageHeader } from "../ui/PageHeader";
import { REPORT_REASONS } from "../ui/reportDialog";
import { useDocumentTitle } from "../ui/useDocumentTitle";

// /moderation (admins): what players reported, one entry per reported NPC, homebrew entry or list,
// with every report on it. Hide sends it back to private (its owner can't share it again until
// it's restored); Make official promotes it; Dismiss closes the reports and changes nothing.

export const MODERATION_PATH = "/moderation";

const TYPE_LABEL: Record<ReportType, string> = { npc: "NPC", homebrew: "Homebrew", list: "NPC list" };
const REASON_LABEL = Object.fromEntries(REPORT_REASONS.map((r) => [r.id, r.label])) as Record<string, string>;
const RESOLUTION_LABEL: Record<string, string> = { hidden: "Hidden", restored: "Restored", promoted: "Made official", dismissed: "Dismissed" };

/** Where an entry opens in the builder (null when only its owner can see it now). */
function entryLink(entry: ModerationEntry): string | null {
  const target = entry.target;
  if (!target) return null;
  if (entry.type === "npc") return `${BESTIARY_PATH}/${encodeURIComponent(entry.id)}`;
  if (entry.type === "list") return `${BESTIARY_PATH}?list=${encodeURIComponent(entry.id)}`;
  // The catalog lists shared and official homebrew (and the admin's own), not others' private entries.
  if (target.visibility === "private") return null;
  const catalogId = encodeURIComponent(homebrewCatalogId({ id: entry.id }));
  if (target.kind === "feat") return `${FEATS_PATH}/${catalogId}`;
  const tab = GEAR_KINDS.find((k) => target.kind && k.homebrewKinds.includes(target.kind));
  return tab ? `${GEAR_PATH}/${tab.id}/${catalogId}` : null;
}

function describeTarget(entry: ModerationEntry): string {
  const t = entry.target;
  if (!t) return "Deleted by its owner";
  const what = entry.type === "homebrew" ? t.kind ?? "homebrew" : entry.type === "npc" ? `tier ${t.tier} ${t.npcType ?? "NPC"}` : "NPC list";
  const state = t.hidden ? "hidden" : t.visibility === "public" ? "shared" : t.visibility;
  return [what, t.author ? `by ${t.author}` : null, state].filter(Boolean).join(" · ");
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "");

export function ModerationPage({ app }: { app: BuilderApp }) {
  const { platformClient: client, user, navigate } = app;
  useDocumentTitle("Moderation");
  const [status, setStatus] = useState<"open" | "closed">("open");
  const [items, setItems] = useState<ModerationEntry[] | null>(null);
  const [openCount, setOpenCount] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await client.listReports({ status, limit: 100 });
    if (result.ok) {
      setItems(result.data.items);
      setOpenCount(result.data.openCount);
      setError("");
    } else {
      setItems([]);
      setError(describeNpcError(result));
    }
  }, [client, status]);
  useEffect(() => {
    if (user?.isAdmin) void load();
  }, [load, user?.isAdmin]);

  const act = async (entry: ModerationEntry, action: ModerationAction) => {
    const name = entry.target?.name ?? "this entry";
    if (action === "promote") {
      const ok = await confirmDialog({
        title: `Make ${name} official?`,
        message: "It becomes part of the game for everyone. Only admins can edit it from then on, and it's no longer credited to its author.",
        confirmLabel: "Make official",
      });
      if (!ok) return;
    }
    setBusy(`${entry.type}:${entry.id}`);
    const result = await client.resolveReport({ type: entry.type, id: entry.id, action }, csrfToken());
    setBusy(null);
    if (!result.ok) return alertDialog({ title: "Couldn't do that", message: describeNpcError(result) });
    void load();
  };

  if (!user?.isAdmin) {
    return (
      <PageShell app={app}>
        <PageHeader title="Moderation" />
        <section className="card cut-corner-padded"><p>{user ? "Only admins can moderate." : "Log in as an admin to moderate."}</p></section>
      </PageShell>
    );
  }

  return (
    <PageShell app={app}>
      <PageHeader title="Moderation" subtitle="Community NPCs, homebrew and lists that players reported." />
      <section className="card cut-corner-padded moderation">
        <div className="inline wrap bestiary-filters">
          <select aria-label="Show" value={status} onChange={(e) => setStatus(e.target.value as "open" | "closed")}>
            <option value="open">Waiting ({openCount})</option>
            <option value="closed">Dealt with</option>
          </select>
          <button type="button" className="ghost" onClick={() => void load()}>Refresh</button>
        </div>
        {error ? <p className="npc-error">{error}</p> : null}
        {items === null ? <p className="muted">Loading…</p> : null}
        {items?.length === 0 && !error ? <p className="muted">{status === "open" ? "Nothing waiting. 🎉" : "No reports dealt with yet."}</p> : null}
        <ul className="moderation-list">
          {items?.map((entry) => {
            const t = entry.target;
            const link = entryLink(entry);
            const key = `${entry.type}:${entry.id}`;
            return (
              <li key={key} className="moderation-entry">
                <div className="moderation-entry-head">
                  <span className="tag-chip">{TYPE_LABEL[entry.type]}</span>
                  {link ? (
                    <a href={link} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); void navigate(link); } }}>
                      <strong>{t?.name ?? "(deleted)"}</strong>
                    </a>
                  ) : (
                    <strong>{t?.name ?? "(deleted)"}</strong>
                  )}
                  <span className="muted">{describeTarget(entry)}</span>
                </div>
                <ul className="moderation-reports">
                  {entry.reports.map((r) => (
                    <li key={r.id}>
                      <strong>{REASON_LABEL[r.reason] ?? r.reason}</strong>
                      <span className="muted"> · {r.reporter ?? "a player without a display name"} · {when(r.createdAt)}</span>
                      {r.resolution ? <span className="muted"> · {RESOLUTION_LABEL[r.resolution] ?? r.resolution} {when(r.resolvedAt)}</span> : null}
                      {r.note ? <p className="moderation-note">{r.note}</p> : null}
                    </li>
                  ))}
                </ul>
                {t ? (
                  <div className="inline wrap moderation-actions">
                    {t.hidden ? (
                      <button type="button" className="ghost" disabled={busy === key} onClick={() => void act(entry, "restore")}>Restore</button>
                    ) : t.visibility === "public" ? (
                      <button type="button" className="ghost danger" disabled={busy === key} onClick={() => void act(entry, "hide")}>Hide</button>
                    ) : null}
                    {entry.type !== "list" && t.visibility !== "official" ? (
                      <button type="button" className="ghost" disabled={busy === key} onClick={() => void act(entry, "promote")}>Make official</button>
                    ) : null}
                    {status === "open" ? (
                      <button type="button" className="ghost" disabled={busy === key} onClick={() => void act(entry, "dismiss")}>Dismiss</button>
                    ) : null}
                  </div>
                ) : status === "open" ? (
                  <div className="inline wrap moderation-actions">
                    <button type="button" className="ghost" disabled={busy === key} onClick={() => void act(entry, "dismiss")}>Close reports</button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
    </PageShell>
  );
}
