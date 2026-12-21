import { useEffect, useState, type KeyboardEvent } from "react";

export type PageTab<T extends string> = { id: T; label: string; note?: string };

/**
 * The tab a page shows, kept in the URL's ?tab= (so a reload or a shared link opens the same
 * one); the first tab is the default and leaves the URL bare.
 */
export function useTabParam<T extends string>(ids: readonly T[]): [T, (tab: T) => void] {
  const read = () => {
    const raw = new URLSearchParams(window.location.search).get("tab");
    return (ids as readonly string[]).includes(raw ?? "") ? (raw as T) : ids[0];
  };
  const [tab, setTab] = useState<T>(read);
  useEffect(() => {
    const onPop = () => setTab(read());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const choose = (next: T) => {
    const url = new URL(window.location.href);
    if (next === ids[0]) url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(window.history.state, "", url);
    setTab(next);
  };
  return [tab, choose];
}

/** A row of tabs (arrow keys move between them). Pair each panel with <div hidden={tab !== id}>. */
export function PageTabs<T extends string>({ tabs, active, onChange, label }: { tabs: PageTab<T>[]; active: T; onChange: (tab: T) => void; label: string }) {
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length];
    onChange(next.id);
    (e.currentTarget.parentElement?.children[(i + step + tabs.length) % tabs.length] as HTMLElement | undefined)?.focus();
  };
  return (
    <div className="page-tabs" role="tablist" aria-label={label}>
      {tabs.map((t, i) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === active}
          tabIndex={t.id === active ? 0 : -1}
          className={`page-tab${t.id === active ? " active" : ""}`}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => onKey(e, i)}
        >
          {t.label}
          {t.note ? <small className="muted"> {t.note}</small> : null}
        </button>
      ))}
    </div>
  );
}
