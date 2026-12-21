import { confirmDialog } from "./dialogs";

// One "you have unsaved changes" guard for in-app navigation, the browser's Back/Forward
// and closing or reloading the tab. A page with unsaved work registers a guard; navigation
// code awaits confirmLeave() before moving on. Closing or reloading the tab can only use the
// browser's own prompt (browsers don't allow anything else there).

type Guard = { message: string };

const ask = (message: string) =>
  confirmDialog({ title: "Unsaved changes", message, confirmLabel: "Discard changes", cancelLabel: "Keep editing", danger: true });
let asking = false;

let guard: Guard | null = null;
let lastUrl = window.location.href;

// Remember the URL before each popstate, so a refused Back can put it back.
for (const method of ["pushState", "replaceState"] as const) {
  const original = window.history[method].bind(window.history);
  window.history[method] = (...args: Parameters<History["pushState"]>) => {
    original(...args);
    lastUrl = window.location.href;
  };
}

// Registered at import, before any React effect, so it can stop the app's own popstate
// handlers. With a guard, Back/Forward is undone at once (the URL goes back to the page with
// the unsaved work) and the dialog asks; on Discard the guard is dropped and the move is
// replayed: the destination is now one entry back.
window.addEventListener("popstate", (event) => {
  if (!guard) {
    lastUrl = window.location.href;
    return;
  }
  event.stopImmediatePropagation();
  window.history.pushState(window.history.state, "", lastUrl);
  if (asking) return;
  asking = true;
  const mine = guard;
  void ask(mine.message).then((ok) => {
    asking = false;
    if (!ok || guard !== mine) return;
    guard = null;
    window.history.back();
  });
});

window.addEventListener("beforeunload", (event) => {
  if (!guard) return;
  event.preventDefault();
  event.returnValue = "";
});

/** Guard navigation while unsaved work exists. Returns the function that removes it. */
export function setLeaveGuard(message: string): () => void {
  const mine: Guard = { message };
  guard = mine;
  return () => {
    if (guard === mine) guard = null;
  };
}

/** Ask before leaving unsaved work; true when it's fine to go (and the guard is dropped). */
export async function confirmLeave(): Promise<boolean> {
  if (!guard) return true;
  const mine = guard;
  if (!(await ask(mine.message))) return false;
  if (guard === mine) guard = null;
  return true;
}

/** Drop the guard without asking (the unsaved work is gone anyway, e.g. its NPC was deleted). */
export function clearLeaveGuard(): void {
  guard = null;
}

/** True while a page has unsaved work. */
export function hasLeaveGuard(): boolean {
  return guard !== null;
}
