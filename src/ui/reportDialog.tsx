import { useState, useSyncExternalStore } from "react";
import type { PlatformClient, ReportReason, ReportType } from "@whisperspace/sdk/platform-client";
import { csrfToken, describeNpcError } from "../bestiary/client";
import { alertDialog, confirmDialog } from "./dialogs";
import { Modal } from "./Modal";

// Reporting something another player shared (a community NPC, homebrew entry or public list) to
// the moderators, and the admin's direct "Hide from community". reportEntry() can be called from
// anywhere; <ReportHost />, mounted once in main.tsx, draws the dialog. The reporter isn't shown to
// the owner.

export type ReportTarget = { client: PlatformClient; type: ReportType; id: string; name: string };

export const REPORT_REASONS: Array<{ id: ReportReason; label: string }> = [
  { id: "attack", label: "Racism or another attack on real people or groups" },
  { id: "private_info", label: "Someone's private information" },
  { id: "sexual", label: "Sexual content or nudity" },
  { id: "illegal", label: "Illegal or dangerous" },
  { id: "spam", label: "Spam or advertising" },
  { id: "broken", label: "Broken or wildly unbalanced" },
  { id: "stolen", label: "Copied from someone else without credit" },
  { id: "ai", label: "Breaks the AI policy (or its AI label is wrong)" },
  { id: "other", label: "Something else" },
];

type Request = ReportTarget & { key: number; resolve: (sent: boolean) => void };

let nextKey = 1;
let request: Request | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Opens the report dialog; resolves true once the report is sent. */
export function reportEntry(target: ReportTarget): Promise<boolean> {
  request?.resolve(false);
  return new Promise((resolve) => {
    request = { ...target, key: nextKey++, resolve };
    emit();
  });
}

function settle(sent: boolean) {
  const done = request;
  request = null;
  emit();
  done?.resolve(sent);
}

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
  return current ? <ReportDialog key={current.key} request={current} /> : null;
}

function ReportDialog({ request: r }: { request: Request }) {
  const [reason, setReason] = useState<ReportReason | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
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
    <Modal title={`Report ${r.name}`} onClose={() => settle(sent)} cardClassName="dialog-card" titleAs="h3" closeDisabled={busy}>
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
            <button type="button" className="ghost" onClick={() => settle(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="primary" disabled={busy || !reason}>{busy ? "Sending…" : "Send report"}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
