import { useState, useSyncExternalStore } from "react";
import type { PlatformClient, ReportReason, ReportType } from "@whisperspace/sdk/platform-client";
import { csrfToken, describeNpcError } from "../bestiary/client";
import { alertDialog, confirmDialog } from "./dialogs";
import { Modal } from "./Modal";
import { useGuardedClose } from "./useGuardedClose";

// Reporting something another player shared (a community NPC, homebrew entry or public list) to
// the moderators, and the admin's direct "Hide from community". reportEntry() can be called from
// anywhere; <ReportHost />, mounted once in main.tsx, draws the dialog. The reporter isn't shown to
// the owner. Signed out, reportEntry(target, signIn) offers signing in or an email to reports@ (no
// account needed) with what and where already filled in.

export type ReportTarget = { client: PlatformClient; type: ReportType; id: string; name: string };

export const REPORT_REASONS: Array<{ id: ReportReason; label: string }> = [
  { id: "attack", label: "Attacks or harassment" },
  { id: "spam", label: "Spam or advertising" },
  { id: "broken", label: "Broken or wildly unbalanced" },
  { id: "stolen", label: "Copied from someone else without credit" },
  { id: "ai", label: "Breaks the AI policy (or its AI label is wrong)" },
  { id: "other", label: "Something else" },
];

type Request = ReportTarget & { key: number; resolve: (sent: boolean) => void; signIn?: () => void };

export const REPORTS_ADDRESS = "reports@whisperspace.com";

/** A mailto: link to reports@ that already says what is being reported and where. */
export function reportEmailHref(target: Pick<ReportTarget, "type" | "id" | "name">): string {
  const body = [
    `I'm reporting: ${target.name}`,
    `Page: ${window.location.href}`,
    `Reference: ${target.type} ${target.id}`,
    "",
    "What's wrong with it:",
    "",
  ].join("\n");
  return `mailto:${REPORTS_ADDRESS}?subject=${encodeURIComponent(`Report: ${target.name}`)}&body=${encodeURIComponent(body)}`;
}

let nextKey = 1;
let request: Request | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/**
 * Opens the report dialog; resolves true once the report is sent. Pass signIn when nobody is signed
 * in: the dialog then offers signing in or emailing reports@ instead of the form.
 */
export function reportEntry(target: ReportTarget, signIn?: () => void): Promise<boolean> {
  request?.resolve(false);
  return new Promise((resolve) => {
    request = { ...target, key: nextKey++, resolve, signIn };
    emit();
  });
}

function settle(sent: boolean) {
  const done = request;
  request = null;
  emit();
  done?.resolve(sent);
}

/** The note on something a moderator hid: what it means for its owner, or for an admin reading it. */
export const hiddenNote = (owned: boolean) =>
  owned
    ? "A moderator hid this from the community. It's still yours to use and edit, but it can't be shared again unless a moderator restores it."
    : "A moderator hid this from the community: only its author and admins can see it. Restore it from the Moderation page.";

/** Admin: hide a shared entry from the community at once (it goes private; its owner keeps it). */
export async function hideEntry(target: ReportTarget): Promise<boolean> {
  const ok = await confirmDialog({
    title: `Hide ${target.name}?`,
    message: "It goes back to private for its owner, who can't share it again until you restore it (Moderation page). Open reports on it close.",
    confirmLabel: "Hide",
    danger: true,
  });
  if (!ok) return false;
  const result = await target.client.resolveReport({ type: target.type, id: target.id, action: "hide" }, csrfToken());
  if (!result.ok) {
    await alertDialog({ title: "Couldn't hide it", message: describeNpcError(result) });
    return false;
  }
  return true;
}

export function ReportHost() {
  const current = useSyncExternalStore(subscribe, () => request);
  if (!current) return null;
  return current.signIn ? <SignedOutReport key={current.key} request={current} /> : <ReportDialog key={current.key} request={current} />;
}

function SignedOutReport({ request: r }: { request: Request }) {
  return (
    <Modal title={`Report ${r.name}`} onClose={() => settle(false)} cardClassName="dialog-card" titleAs="h3">
      <div className="stack">
        <p>Sign in to report it here, or email <strong>{REPORTS_ADDRESS}</strong>: you don't need an account for that.</p>
        <p className="muted">The email already says what you're reporting and where. Add what's wrong with it.</p>
        <div className="inline wrap dialog-actions">
          <button type="button" className="ghost" onClick={() => settle(false)}>Cancel</button>
          <a className="button ghost" href={reportEmailHref(r)} onClick={() => settle(false)}>Email a report</a>
          <button type="button" className="primary" data-autofocus onClick={() => { settle(false); r.signIn?.(); }}>Sign in</button>
        </div>
      </div>
    </Modal>
  );
}

function ReportDialog({ request: r }: { request: Request }) {
  const [reason, setReason] = useState<ReportReason | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const cancel = useGuardedClose(!sent && (reason !== "" || note.trim() !== ""), () => settle(false), "Close without sending the report?");
  const submit = async () => {
    if (!reason) return;
    setBusy(true);
    setError("");
    const result = await r.client.reportContent({ type: r.type, id: r.id, reason, note: note.trim() || undefined }, csrfToken());
    setBusy(false);
    if (result.ok) setSent(true);
    else setError(result.error === "own_content" ? "That's yours." : describeNpcError(result));
  };
  return (
    <Modal title={`Report ${r.name}`} onClose={() => (sent ? settle(true) : void cancel())} cardClassName="dialog-card" titleAs="h3" closeDisabled={busy}>
      {sent ? (
        <div className="stack">
          <p>Thanks. A moderator will take a look. The person who shared it won't see who reported it.</p>
          <div className="inline wrap dialog-actions">
            <button type="button" className="primary" data-autofocus onClick={() => settle(true)}>Done</button>
          </div>
        </div>
      ) : (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <fieldset className="report-reasons">
            <legend>What's wrong with it?</legend>
            {REPORT_REASONS.map((option) => (
              <label key={option.id} className="inline">
                <input type="radio" name="report-reason" value={option.id} checked={reason === option.id} onChange={() => setReason(option.id)} />
                {option.label}
              </label>
            ))}
          </fieldset>
          <div>
            <label htmlFor="report-note">Anything a moderator should know? <span className="muted">(optional)</span></label>
            <textarea id="report-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {error ? <p className="npc-error" role="alert">{error}</p> : null}
          <div className="inline wrap dialog-actions">
            <button type="button" className="ghost" onClick={() => void cancel()} disabled={busy}>Cancel</button>
            <button type="submit" className="primary" disabled={busy || !reason}>{busy ? "Sending…" : "Send report"}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/**
 * Report (or, for admins, Hide) menu items for someone else's shared entry; none when target is
 * null. Signing in first when needed.
 */
export function moderationItems(target: ReportTarget | null, user: { isAdmin?: boolean } | null | undefined, onHidden: () => void, onRequestLogin: () => void) {
  if (!target) return [];
  return user?.isAdmin
    ? [{ label: "Hide from community", hint: "Moderator", danger: true, onSelect: () => void hideEntry(target).then((hidden) => hidden && onHidden()) }]
    : [{ label: "Report…", hint: "Tell the moderators", onSelect: () => void reportEntry(target, user ? undefined : onRequestLogin) }];
}
