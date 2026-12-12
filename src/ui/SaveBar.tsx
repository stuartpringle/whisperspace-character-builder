import { useEffect } from "react";
import { setLeaveGuard } from "./leaveGuard";

// The save bar: a page that edits something with Save rather than saving as you go shows how many
// changes aren't saved, with Discard and Save changes, floating at the bottom while there are any
// (the same flow as loreport's page save bar). While there are, leaving the page asks first.
// Count the changes with ui/countChanges.ts.

type Props = {
  count: number;
  saving?: boolean;
  error?: string | null;
  onSave: () => void;
  onDiscard: () => void;
  /** What leaving asks, e.g. "Discard your unsaved changes to this module?" */
  leaveMessage?: string;
};

export function SaveBar({ count, saving = false, error, onSave, onDiscard, leaveMessage = "Discard your unsaved changes?" }: Props) {
  const dirty = count > 0;
  useEffect(() => (dirty ? setLeaveGuard(leaveMessage) : undefined), [dirty, leaveMessage]);
  if (!dirty && !saving) return null;
  return (
    <>
    <div className="save-bar-spacer" aria-hidden="true" />
    <div className="save-bar" role="region" aria-label="Unsaved changes">
      <div className="save-bar-card">
        <span className="save-bar-icon" aria-hidden="true">!</span>
        <span className="save-bar-count" aria-live="polite">{saving ? "Saving…" : `${count} unsaved change${count === 1 ? "" : "s"}`}</span>
        {error ? <span className="error save-bar-error">{error}</span> : null}
        <button type="button" className="ghost" disabled={saving} onClick={onDiscard}>Discard</button>
        <button type="button" className="primary" disabled={saving} onClick={onSave}>Save changes</button>
      </div>
    </div>
    </>
  );
}
