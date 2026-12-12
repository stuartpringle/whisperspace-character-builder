import { useRef } from "react";
import { confirmDialog } from "./dialogs";

/** Whether `snapshot` (some work, as a string) differs from what it was on the first render. */
export function useChangedSince(snapshot: string): boolean {
  const initial = useRef(snapshot);
  return snapshot !== initial.current;
}

/** A dialog's close (Close, Escape, backdrop, Cancel) that asks first while it holds unsaved work. */
export function useGuardedClose(dirty: boolean, onClose: () => void, message = "Close without saving? What you've entered is lost.") {
  const asking = useRef(false);
  return async () => {
    if (!dirty) return onClose();
    if (asking.current) return;
    asking.current = true;
    const ok = await confirmDialog({ title: "Unsaved changes", message, confirmLabel: "Discard", cancelLabel: "Keep editing", danger: true });
    asking.current = false;
    if (ok) onClose();
  };
}
