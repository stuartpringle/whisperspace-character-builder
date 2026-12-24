import { useCallback, useEffect, useState } from "react";
import type { ModerationAction, ModerationEntry, ModerationReview, ModerationTarget, ReportEmail, ReportType, SuspendedUser } from "@whisperspace/sdk/platform-client";
import { PageShell } from "../app/chrome/PageShell";
import type { BuilderApp } from "../app/useBuilderApp";
import { BESTIARY_PATH, MODERATION_PATH, MODULES_PATH, PLACES_PATH } from "../app/paths";
import { csrfToken, describeNpcError } from "../bestiary/client";
import { homebrewEntryPath } from "../catalog/catalogLinks";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { Modal } from "../ui/Modal";
import { PageHeader } from "../ui/PageHeader";
import { REPORT_REASONS } from "../ui/reportDialog";
import { useDocumentTitle } from "../ui/useDocumentTitle";
import { useGuardedClose } from "../ui/useGuardedClose";

// /moderation (admins): what players reported, one entry per reported NPC, homebrew entry or list,
// with every report on it. Hide sends it back to private (its owner can't share it again until
// it's restored); Make official promotes it; Dismiss closes the reports and changes nothing.
// Each entry shows the AI's first look (rules-api moderation-review.php): its priority, notes and
// suggestion; high and critical come first. Below: reports emailed to reports@whisperspace.com,
// and suspended accounts (Suspend author on an entry; Lift here).


const TYPE_LABEL: Record<ReportType, string> = { npc: "NPC", homebrew: "Homebrew", list: "NPC list" };
const REASON_LABEL = Object.fromEntries(REPORT_REASONS.map((r) => [r.id, r.label])) as Record<string, string>;
const RESOLUTION_LABEL: Record<string, string> = { hidden: "Hidden", restored: "Restored", promoted: "Made official", dismissed: "Dismissed" };

/** Where an entry opens in the builder (null when only its owner can see it now). */
/** Where to open an entry: the module page, the bestiary, or the catalog (admins can read hidden and private ones). */
function entryLink(type: ReportType, id: string, target: ModerationTarget | null): string | null {
  if (!target) return null;
  if (type === "npc") return `${BESTIARY_PATH}/${encodeURIComponent(id)}`;
  if (type === "list") return target.isModule || target.isPlace ? `${target.isPlace ? PLACES_PATH : MODULES_PATH}/${encodeURIComponent(id)}` : `${BESTIARY_PATH}?list=${encodeURIComponent(id)}`;
  return homebrewEntryPath(target.kind, id);
}

const typeLabel = (type: ReportType, target: ModerationTarget | null) => (type === "list" && target?.isPlace ? "Place" : type === "list" && target?.isModule ? "Module" : TYPE_LABEL[type]);

/** An entry's type chip and name, linked to its page when it has one (opens in the builder). */
function EntryName({ type, id, target, navigate }: { type: ReportType; id: string; target: ModerationTarget | null; navigate: (path: string) => unknown }) {
  const link = entryLink(type, id, target);
  const name = <strong>{target?.name ?? "(deleted)"}</strong>;
  return (
    <>
      <span className="tag-chip">{typeLabel(type, target)}</span>
      {link ? (
        <a href={link} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); void navigate(link); } }}>{name}</a>
      ) : name}
    </>
  );
}

function describeTarget(entry: ModerationEntry): string {
  const t = entry.target;
  if (!t) return "Deleted by its owner";
  const what = entry.type === "homebrew" ? t.kind ?? "homebrew" : entry.type === "npc" ? `tier ${t.tier} ${t.npcType ?? "NPC"}` : t.isPlace ? "place" : t.isModule ? "module" : "NPC list";
  const state = t.hidden ? "hidden" : t.visibility === "public" ? "shared" : t.visibility;
  return [what, t.author ? `by ${t.author}` : null, state].filter(Boolean).join(" · ");
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "");

const emailSender = (email: ReportEmail) => `${email.fromName ? `${email.fromName} ` : ""}<${email.from}>`;
const replyHref = (email: ReportEmail) => `mailto:${email.from}?subject=${encodeURIComponent(`Re: ${email.subject ?? "your report"}`)}`;
const emailResolution = (email: ReportEmail) => (email.resolution ? `${email.resolution === "handled" ? "Handled" : "Dismissed"} ${when(email.resolvedAt)}` : "");

const PRIORITY_LABEL: Record<string, string> = { critical: "Critical", high: "High", normal: "Normal", low: "Low" };
const SUGGESTION_LABEL: Record<string, string> = { hide: "Suggests hiding it", dismiss: "Suggests dismissing", look_closer: "Suggests a closer look" };
const SUSPEND_OPTIONS: Array<{ days: number | null; label: string }> = [
  { days: 7, label: "1 week" },
  { days: 30, label: "1 month" },
  { days: 90, label: "3 months" },
  { days: 180, label: "6 months" },
  { days: 365, label: "1 year" },
  { days: null, label: "Close to sharing (no end date)" },
];

/** The AI's first look at an entry or email, with "Ask again". */
function ReviewNotes({ review, onAskAgain, busy }: { review: ModerationReview | null | undefined; onAskAgain: () => void; busy: boolean }) {
  const r = review?.result;
  let body;
  if (!review) body = <span className="muted">No AI look yet.</span>;
  else if (review.status === "queued" || review.status === "running") body = <span className="muted">The AI is looking at it…</span>;
  else if (review.status === "failed") body = <span className="muted">The AI couldn't look at it: {review.error ?? "unknown error"}</span>;
  else if (r) {
    body = (
      <>
        <div className="inline wrap moderation-review-head">
          <span className={`tag-chip moderation-priority moderation-priority-${r.priority}`}>{PRIORITY_LABEL[r.priority] ?? r.priority}</span>
          <span className="muted">{SUGGESTION_LABEL[r.suggestion] ?? r.suggestion}</span>
          {r.guidelines.length ? <span className="muted">· {r.guidelines.join("; ")}</span> : null}
        </div>
        <p className="moderation-note">{r.summary}</p>
        {r.assessment ? <p className="moderation-note">{r.assessment}</p> : null}
        <p className="muted small-print">AI notes ({r.model ?? "Claude"}, {when(review.finishedAt)}); it read the text only{r.truncated ? ", and only the start of it" : ""}. You decide.</p>
      </>
    );
  }
  return (
    <div className="moderation-review">
      {body}
      {review?.status !== "queued" && review?.status !== "running" ? (
        <button type="button" className="link-button" disabled={busy} onClick={onAskAgain}>{review ? "Ask the AI again" : "Ask the AI"}</button>
      ) : null}
    </div>
  );
}

/** Entries per page of the queue (the API's most). */
const QUEUE_PAGE = 100;

function SuspendDialog({ name, onCancel, onSuspend }: { name: string; onCancel: () => void; onSuspend: (input: { days: number | null; reason: string; hideShared: boolean }) => Promise<string | null> }) {
  const [days, setDays] = useState<number | null>(30);
  const [reason, setReason] = useState("");
  const [hideShared, setHideShared] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cancel = useGuardedClose(reason.trim() !== "", onCancel, "Close without suspending? The reason you wrote is lost.");
  const submit = async () => {
    setBusy(true);
    const problem = await onSuspend({ days, reason, hideShared });
    setBusy(false);
    if (problem) setError(problem);
  };
  return (
    <Modal title={`Suspend ${name}?`} onClose={() => void cancel()} cardClassName="dialog-card" titleAs="h3" closeDisabled={busy}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <p>A suspended account can still sign in, play and export, but can't share anything until the suspension ends.</p>
        <div>
          <label htmlFor="suspend-length">How long</label>
          <select id="suspend-length" value={days === null ? "closed" : String(days)} onChange={(e) => setDays(e.target.value === "closed" ? null : Number(e.target.value))}>
            {SUSPEND_OPTIONS.map((o) => <option key={o.label} value={o.days === null ? "closed" : String(o.days)}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="suspend-reason">Reason <span className="muted">(they see it when they try to share)</span></label>
          <textarea id="suspend-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <label className="inline">
          <input type="checkbox" checked={hideShared} onChange={(e) => setHideShared(e.target.checked)} />
          Also hide everything they share now
        </label>
        {error ? <p className="npc-error" role="alert">{error}</p> : null}
        <div className="inline wrap dialog-actions">
          <button type="button" className="ghost" onClick={() => void cancel()} disabled={busy}>Cancel</button>
          <button type="submit" className="primary danger" disabled={busy}>{busy ? "Suspending…" : "Suspend"}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ModerationPage({ app }: { app: BuilderApp }) {
  const { platformClient: client, user, navigate } = app;
  useDocumentTitle("Moderation");
  const [status, setStatus] = useState<"open" | "closed">("open");
  const [items, setItems] = useState<ModerationEntry[] | null>(null);
  const [openCount, setOpenCount] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [emails, setEmails] = useState<ReportEmail[]>([]);
  const [emailOpenCount, setEmailOpenCount] = useState(0);
  const [suspended, setSuspended] = useState<SuspendedUser[]>([]);
  const [suspending, setSuspending] = useState<{ userId: string; name: string } | null>(null);

  const [more, setMore] = useState(false);
  const load = useCallback(async () => {
    const [result, accounts] = await Promise.all([client.listReports({ status, limit: QUEUE_PAGE }), client.listSuspendedUsers()]);
    if (result.ok) {
      setItems(result.data.items);
      setMore(result.data.items.length === QUEUE_PAGE);
      setOpenCount(result.data.openCount);
      setEmails(result.data.emails ?? []);
      setEmailOpenCount(result.data.emailOpenCount ?? 0);
      setError("");
    } else {
      setItems([]);
      setError(describeNpcError(result));
    }
    setSuspended(accounts.ok ? accounts.data.users : []);
  }, [client, status]);
  const loadMore = async () => {
    const result = await client.listReports({ status, limit: QUEUE_PAGE, offset: items?.length ?? 0 });
    if (!result.ok) return setError(describeNpcError(result));
    setItems((prev) => [...(prev ?? []), ...result.data.items.filter((e) => !prev?.some((p) => p.type === e.type && p.id === e.id))]);
    setMore(result.data.items.length === QUEUE_PAGE);
  };

  const askAgain = async (type: ReportType | "email", id: string) => {
    setBusy(`${type}:${id}`);
    const result = await client.reviewReport({ type, id }, csrfToken());
    setBusy(null);
    if (!result.ok) return alertDialog({ title: "Couldn't ask the AI", message: describeNpcError(result) });
    void load();
  };

  const closeEmail = async (email: ReportEmail, action: "handled" | "dismissed") => {
    setBusy(`email:${email.id}`);
    const result = await client.resolveReportEmail({ id: email.id, action }, csrfToken());
    setBusy(null);
    if (!result.ok) return alertDialog({ title: "Couldn't do that", message: describeNpcError(result) });
    void load();
  };

  const suspend = async (input: { days: number | null; reason: string; hideShared: boolean }): Promise<string | null> => {
    if (!suspending) return null;
    const result = await client.suspendUser({ userId: suspending.userId, days: input.days, reason: input.reason.trim() || undefined, hideShared: input.hideShared }, csrfToken());
    if (!result.ok) return describeNpcError(result);
    setSuspending(null);
    void load();
    return null;
  };

  const lift = async (account: SuspendedUser) => {
    const ok = await confirmDialog({ title: `Lift ${account.displayName ?? "this account"}'s suspension?`, message: "They can share again at once. Anything that was hidden stays hidden until you restore it.", confirmLabel: "Lift" });
    if (!ok) return;
    const result = await client.unsuspendUser(account.id, csrfToken());
    if (!result.ok) return alertDialog({ title: "Couldn't lift it", message: describeNpcError(result) });
    void load();
  };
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
        <section data-aos="fade-up" className="card cut-corner-padded"><p>{user ? "Only admins can moderate." : "Log in as an admin to moderate."}</p></section>
      </PageShell>
    );
  }

  return (
    <PageShell app={app}>
      <PageHeader title="Moderation" subtitle="Community NPCs, homebrew and lists that players reported, and reports emailed to reports@whisperspace.com." />
      <section data-aos="fade-up" className="card cut-corner-padded moderation">
        <div className="inline wrap bestiary-filters">
          <select aria-label="Show" value={status} onChange={(e) => setStatus(e.target.value as "open" | "closed")}>
            <option value="open">Waiting ({openCount})</option>
            <option value="closed">Dealt with</option>
          </select>
          <button type="button" className="ghost" onClick={() => void load()}>Refresh</button>
        </div>
        {error ? <p className="npc-error">{error}</p> : null}
        {items === null ? <p className="muted">Loading…</p> : null}
        {items?.length === 0 && !error ? <p className="muted">{status === "open" ? "Nothing waiting." : "No reports dealt with yet."}</p> : null}
        <ul className="moderation-list">
          {items?.map((entry) => {
            const t = entry.target;
            const key = `${entry.type}:${entry.id}`;
            return (
              <li key={key} className="moderation-entry">
                <div className="moderation-entry-head">
                  <EntryName type={entry.type} id={entry.id} target={t} navigate={navigate} />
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
                  {entry.emails?.map((email) => (
                    <li key={`email:${email.id}`}>
                      <strong>Emailed report</strong>
                      <span className="muted"> · {emailSender(email)} · {when(email.createdAt)}</span>
                      {email.resolution ? <span className="muted"> · {emailResolution(email)}</span> : null}
                      {email.subject ? <p className="moderation-note"><strong>{email.subject}</strong></p> : null}
                      <p className="moderation-note">{email.text}</p>
                      <a href={replyHref(email)}>Reply</a>
                    </li>
                  ))}
                </ul>
                <ReviewNotes review={entry.review} busy={busy === key} onAskAgain={() => void askAgain(entry.type, entry.id)} />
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
                    {t.authorId && !suspended.some((s) => s.id === t.authorId) ? (
                      <button type="button" className="ghost danger" onClick={() => setSuspending({ userId: t.authorId!, name: t.author ?? "this author" })}>Suspend author</button>
                    ) : t.authorId ? <span className="muted">Author suspended</span> : null}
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
        {more ? <p><button type="button" className="ghost" onClick={() => void loadMore()}>Load more</button></p> : null}
      </section>

      <section data-aos="fade-up" className="card cut-corner-padded moderation">
        <h2>Emailed reports{status === "open" ? ` (${emailOpenCount})` : ""}</h2>
        {emails.length === 0 ? <p className="muted">{status === "open" ? "No emailed reports waiting." : "None dealt with yet."}</p> : null}
        <ul className="moderation-list">
          {emails.map((email) => {
            const key = `email:${email.id}`;
            return (
              <li key={key} className="moderation-entry">
                <div className="moderation-entry-head">
                  <span className="tag-chip">Email</span>
                  <strong>{email.subject || "(no subject)"}</strong>
                  <span className="muted">{emailSender(email)} · {when(email.createdAt)}</span>
                  {email.resolution ? <span className="muted">· {emailResolution(email)}</span> : null}
                </div>
                {email.about?.length ? (
                  <p className="inline wrap moderation-about">
                    <span className="muted">About:</span>
                    {email.about.map((a) => (
                      <span key={`${a.type}:${a.id}`} className="inline">
                        <EntryName type={a.type} id={a.id} target={a} navigate={navigate} />
                        <span className="muted">{a.hidden ? "hidden" : a.visibility === "public" ? "shared" : a.visibility}</span>
                      </span>
                    ))}
                  </p>
                ) : null}
                <p className="moderation-note">{email.text}</p>
                <ReviewNotes review={email.review} busy={busy === key} onAskAgain={() => void askAgain("email", email.id)} />
                {status === "open" ? (
                  <div className="inline wrap moderation-actions">
                    <a className="button ghost" href={replyHref(email)}>Reply</a>
                    <button type="button" className="ghost" disabled={busy === key} onClick={() => void closeEmail(email, "handled")}>Mark handled</button>
                    <button type="button" className="ghost" disabled={busy === key} onClick={() => void closeEmail(email, "dismissed")}>Dismiss</button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      <section data-aos="fade-up" className="card cut-corner-padded moderation">
        <h2>Suspended accounts</h2>
        {suspended.length === 0 ? <p className="muted">No one is suspended.</p> : null}
        <ul className="moderation-list">
          {suspended.map((account) => (
            <li key={account.id} className="moderation-entry">
              <div className="moderation-entry-head">
                <strong>{account.displayName ?? "(no display name)"}</strong>
                <span className="muted">
                  {account.suspension?.until ? `until ${new Date(account.suspension.until).toLocaleDateString()}` : "closed to sharing"} · since {when(account.suspension?.since ?? null)}
                </span>
              </div>
              {account.suspension?.reason ? <p className="moderation-note">{account.suspension.reason}</p> : null}
              <div className="inline wrap moderation-actions">
                <button type="button" className="ghost" onClick={() => void lift(account)}>Lift suspension</button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      {suspending ? <SuspendDialog name={suspending.name} onCancel={() => setSuspending(null)} onSuspend={suspend} /> : null}
    </PageShell>
  );
}
