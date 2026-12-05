// One "you have unsaved changes" guard for in-app navigation, the browser's Back/Forward
// and closing or reloading the tab. A page with unsaved work registers a guard; navigation
// code calls confirmLeave() before moving on.

type Guard = { message: string };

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

// Registered at import, before any React effect, so a refused Back stops the app's own
// popstate handlers from switching pages.
window.addEventListener("popstate", (event) => {
  if (guard && !window.confirm(guard.message)) {
    event.stopImmediatePropagation();
    window.history.pushState(window.history.state, "", lastUrl);
    return;
  }
  guard = null;
  lastUrl = window.location.href;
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
export function confirmLeave(): boolean {
  if (!guard) return true;
  if (!window.confirm(guard.message)) return false;
  guard = null;
  return true;
}
