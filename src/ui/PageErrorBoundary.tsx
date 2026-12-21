import { Component, type ReactNode } from "react";
import { hasLeaveGuard } from "./leaveGuard";

// After a deploy the old page files are gone, so a tab opened before it can't load a page it
// hasn't loaded yet. Vite reports that as "vite:preloadError": reload once to pick up the new
// files, unless there's unsaved work (then the page's error message offers Reload instead).
const RELOADED_KEY = "ws:stale-build-reload";
window.addEventListener("vite:preloadError", (event) => {
  if (hasLeaveGuard()) return;
  const last = Number(sessionStorage.getItem(RELOADED_KEY) || 0);
  if (Date.now() - last < 30_000) return; // just reloaded and still failing: show the error
  sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  event.preventDefault();
  window.location.reload();
});

type Props = { children: ReactNode; wrap: (node: ReactNode) => ReactNode };
type State = { error: Error | null };

/** Shows a message with Reload instead of a blank page when a page fails to load or draw. */
export class PageErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const stale = /dynamically imported module|Importing a module script failed|Failed to fetch/i.test(this.state.error.message);
    return this.props.wrap(
      <div className="page-error" role="alert">
        <p>
          {stale
            ? "This page couldn't load: the site was probably just updated."
            : "Something went wrong showing this page."}
        </p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
