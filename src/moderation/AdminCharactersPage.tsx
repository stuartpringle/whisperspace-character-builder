import { useCallback, useEffect, useState } from "react";
import type { AdminCharacterSummary } from "@whisperspace/sdk/platform-client";
import { PageShell } from "../app/chrome/PageShell";
import type { BuilderApp } from "../app/useBuilderApp";
import { MODERATION_PATH } from "../app/paths";
import { readCsrfCookie } from "../platform/characterApi";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { PageHeader } from "../ui/PageHeader";
import { useDocumentTitle } from "../ui/useDocumentTitle";

const PAGE = 50;
const when = (iso: string) => (iso ? new Date(iso).toLocaleString() : "–");

/**
 * /admin/characters: every account's characters, newest first, for support and cleanup. Find one
 * by its name, its owner's display name, or exactly the owner's email (emails are never shown);
 * open it, or remove it after a confirm. There's no "delete all" here on purpose.
 */
export function AdminCharactersPage({ app }: { app: BuilderApp }) {
  const { platformClient: client, user, navigate } = app;
  useDocumentTitle("All characters");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<AdminCharacterSummary[] | null>(null);
  const [count, setCount] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(
    async (offset = 0) => {
      setError("");
      try {
        const result = await client.listAdminCharacters({ q: search || undefined, limit: PAGE, offset });
        setCount(result.count);
        setItems((prev) => (offset ? [...(prev ?? []), ...result.items] : result.items));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't load the characters.");
        if (!offset) setItems([]);
      }
    },
    [client, search]
  );
  useEffect(() => {
    if (user?.isAdmin) void load();
  }, [load, user?.isAdmin]);

  const remove = async (c: AdminCharacterSummary) => {
    const from = c.owner?.displayName ? `${c.owner.displayName}'s account` : "its owner's account";
    if (!(await confirmDialog({ title: `Remove ${c.name || "this character"}?`, message: `It's deleted from ${from}, with its pictures. This can't be undone.`, confirmLabel: "Remove", danger: true }))) return;
    setBusy(c.id);
    try {
      await client.deleteCharacter(c.id, readCsrfCookie());
      setItems((prev) => prev?.filter((i) => i.id !== c.id) ?? prev);
      setCount((n) => Math.max(0, n - 1));
    } catch (e) {
      await alertDialog({ title: "Couldn't remove it", message: e instanceof Error ? e.message : "Try again." });
    } finally {
      setBusy(null);
    }
  };

  if (!user?.isAdmin) {
    return (
      <PageShell app={app}>
        <PageHeader title="All characters" />
        <section data-aos="fade-up" className="card cut-corner-padded"><p>{user ? "Only admins can see this page." : "Log in as an admin to see this page."}</p></section>
      </PageShell>
    );
  }

  return (
    <PageShell app={app}>
      <PageHeader
        title="All characters"
        subtitle="Every account's characters, newest first. Find one by name, by its owner's display name, or by the owner's exact email."
        actions={<button type="button" className="ghost" onClick={() => void navigate(MODERATION_PATH)}>Moderation</button>}
      />
      <section data-aos="fade-up" className="card cut-corner-padded moderation">
        <form className="inline wrap bestiary-filters" onSubmit={(e) => { e.preventDefault(); setSearch(query.trim()); }}>
          <input type="search" value={query} placeholder="Name, display name or email" aria-label="Find characters" onChange={(e) => setQuery(e.target.value)} />
          <button type="submit" className="ghost">Find</button>
          {search ? <button type="button" className="link-button" onClick={() => { setQuery(""); setSearch(""); }}>Show all</button> : null}
          <span className="muted">{items === null ? "" : `${count} character${count === 1 ? "" : "s"}${search ? ` matching "${search}"` : ""}`}</span>
        </form>
        {error ? <p className="npc-error">{error}</p> : null}
        {items === null ? <p className="muted">Loading…</p> : null}
        {items?.length === 0 && !error ? <p className="muted">No characters{search ? " match" : " yet"}.</p> : null}
        <ul className="moderation-list">
          {(items ?? []).map((c) => (
            <li key={c.id} className="moderation-entry">
              <div className="moderation-entry-head">
                <a href={`/character/${encodeURIComponent(c.id)}`} onClick={(e) => { if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); void navigate(`/character/${encodeURIComponent(c.id)}`); }}>
                  <strong>{c.name || "Unnamed Character"}</strong>
                </a>
                <span className="muted">
                  {c.owner ? c.owner.displayName ?? "(no display name)" : "(no account)"} · {c.visibility === "public" ? "shared by link" : "private"} · updated {when(c.updated_at)}
                </span>
              </div>
              <div className="inline wrap moderation-actions">
                <button type="button" className="ghost danger" disabled={busy === c.id} onClick={() => void remove(c)}>{busy === c.id ? "Removing…" : "Remove"}</button>
              </div>
            </li>
          ))}
        </ul>
        {items && items.length < count ? <button type="button" className="ghost" onClick={() => void load(items.length)}>Load more</button> : null}
      </section>
    </PageShell>
  );
}
