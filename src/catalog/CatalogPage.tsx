import { HomebrewBulkActions } from "./HomebrewBulkActions";
import { copyName } from "../ui/copyName";
import { Fragment, useCallback, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { PageShell } from "../app/chrome/PageShell";
import type { BuilderApp } from "../app/useBuilderApp";
import { csrfToken } from "../bestiary/client";
import { withMyVersions } from "@whisperspace/sdk";
import { officialRowKey } from "./officialEntries";
import { homebrewLabel, homebrewCatalogId, homebrewIdFromCatalogId, type HomebrewItem } from "../model/homebrew";
import { findKeywordText, type KeywordTable } from "../model/keywords";
import { confirmDialog, alertDialog } from "../ui/dialogs";
import { hiddenNote, hideEntry, reportEntry } from "../ui/reportDialog";
import { ListPickerDialog, inListsText, type ListTarget } from "../bestiary/NpcLists";
import { parseGameplayEffect } from "../ui/GameplayEffectEditor";
import { PageHeader } from "../ui/PageHeader";
import { useDocumentTitle } from "../ui/useDocumentTitle";
import type { CatalogKind, CatalogRow } from "./catalogTypes";
import { HomebrewEditor, type EditorStart } from "./HomebrewEditor";
import { useCatalogData } from "./useCatalogData";
import { describeHomebrewError } from "./homebrewForm";
import { catalogToCsv, csvToHomebrew } from "./catalogCsv";
import { csvFilename, downloadText } from "../model/csv";
import { plainClick } from "../ui/AppLink";
import { copyLink } from "../ui/copyLink";
import { LoadError } from "../ui/LoadError";
import { AddToCharacterDialog, sheetAddition } from "./AddToCharacter";

// A catalog page (Gear, Feats): official entries from the rules data plus homebrew (your own and
// what the community shares, from the character API's /homebrew). Anyone can browse; signed-in
// players make homebrew (from scratch or from an official entry), share it, and copy others'.
// <path>/<kind>/<id> opens one entry (shareable); with a single kind (or bareFirstKind, for the
// first kind), <path>/<id>.

export type CatalogConfig = {
  path: string;
  title: string;
  subtitle: ReactNode;
  /** "All gear" etc. in the source filter. */
  allLabel: string;
  kinds: CatalogKind[];
  /** The first kind's entries are <path>/<id> (no kind segment), e.g. /feats/<id> beside /feats/nanomantic-effects/<id>. */
  bareFirstKind?: boolean;
  /** The header button that makes a new entry ("+ New homebrew"). */
  newLabel?: string;
  /** Name the header button after the kind showing ("+ New encounter"), where entries aren't "homebrew" of rules. */
  newLabelFromKind?: boolean;
  /** Sources as one-click chips (All / Official / …) instead of a dropdown. */
  sourceChips?: boolean;
  /** Leave out "Copy to my homebrew" (pregens: "Use this pregen" is the copy that matters). */
  noCopy?: boolean;
  /** Rows of official homebrew say "Official" (pregens: all rows are homebrew, so it matters). */
  markOfficial?: boolean;
  /** More actions for an entry (e.g. a pregen's "Use this pregen"). */
  extraActions?: (row: CatalogRow, item: HomebrewItem | undefined) => ReactNode;
  /** Open the editor from the address, e.g. /pregens?share=<characterId>; called once on load. */
  startFromQuery?: (params: URLSearchParams) => EditorStart | null;
  /** Whether the rules data this catalog needs has loaded, or why not. */
  status: (app: BuilderApp) => { ready: boolean; message?: string };
};


type Route = { kind: string; id: string | null };
type Source = "" | "official" | "mine" | "community" | "lists";
const SOURCES: Array<{ id: Source; label: string }> = [
  { id: "", label: "All" },
  { id: "official", label: "Official" },
  { id: "mine", label: "My homebrew" },
  { id: "community", label: "Community" },
  { id: "lists", label: "In my lists" },
];

function parseRoute(kinds: CatalogKind[], pathname: string, bareFirstKind = false): Route {
  const [, , first, second] = pathname.split("/").map((p) => decodeURIComponent(p));
  if (kinds.length === 1) return { kind: kinds[0].id, id: first || null };
  const known = kinds.find((k, i) => k.id === first && !(bareFirstKind && i === 0));
  if (!known && bareFirstKind) return { kind: kinds[0].id, id: first || null };
  return { kind: known?.id ?? kinds[0].id, id: known && second ? second : null };
}


const rowSource = (row: CatalogRow): Exclude<Source, "" | "lists"> =>
  !row.homebrew || row.homebrew.visibility === "official" ? "official" : row.homebrew.owned ? "mine" : "community";
const matchesSource = (row: CatalogRow, source: Source) =>
  !source || (source === "lists" ? Boolean(row.homebrew?.lists?.length) : rowSource(row) === source);

export function CatalogPage({ app, config }: { app: BuilderApp; config: CatalogConfig }) {
  const { skillLabelById, weaponKeywordTooltips, armourKeywords, homebrew, platformClient, user } = app;
  const { kinds } = config;
  const [route, setRoute] = useState<Route>(() => parseRoute(kinds, window.location.pathname, config.bareFirstKind));
  useEffect(() => {
    const onPop = () => setRoute(parseRoute(kinds, window.location.pathname, config.bareFirstKind));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = (next: Route, replace = false) => {
    const kindPart = kinds.length === 1 || (config.bareFirstKind && next.kind === kinds[0].id) ? "" : `/${next.kind}`;
    const path = `${config.path}${kindPart}${next.id ? `/${encodeURIComponent(next.id)}` : ""}`;
    if (replace) window.history.replaceState({}, "", path);
    else window.history.pushState({}, "", path);
    setRoute(next);
  };

  // What the community shares (your own shared entries come with your homebrew).
  const [community, setCommunity] = useState<HomebrewItem[]>([]);
  const [communityError, setCommunityError] = useState("");
  const loadCommunity = useCallback(async () => {
    const result = await platformClient.listHomebrew({ scope: "public" });
    if (result.ok) {
      setCommunity(result.data.items);
      setCommunityError("");
    } else {
      setCommunityError(`Couldn't load community ${config.title.toLowerCase()}.`);
    }
  }, [platformClient, config.title]);
  useEffect(() => {
    void loadCommunity();
  }, [loadCommunity, user?.id]);

  // An entry the URL names that none of those include: one an admin opens from the moderation
  // queue (hidden, or someone's private entry; the API lets admins read any). Fetched on its own.
  const [linked, setLinked] = useState<HomebrewItem | null>(null);
  const linkedId = route.id ? homebrewIdFromCatalogId(route.id) : null;
  const loaded = useMemo(() => new Set([...homebrew.items, ...community].map((i) => i.id)), [homebrew.items, community]);
  useEffect(() => {
    if (!user?.isAdmin || !linkedId || loaded.has(linkedId) || linked?.id === linkedId) return;
    void platformClient.getHomebrew(linkedId).then((r) => { if (r.ok) setLinked(r.data.item); });
  }, [user?.isAdmin, linkedId, loaded, linked?.id, platformClient]);

  // Your versions (copies) replace the originals they were made from.
  const items = useMemo(() => {
    const extra = linked && !loaded.has(linked.id) ? [linked] : [];
    return withMyVersions([...homebrew.items, ...community.filter((c) => !c.owned), ...extra]);
  }, [homebrew.items, community, linked, loaded]);
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const status = config.status(app);
  const { all, editorSetup } = useCatalogData(app, items);

  const kind = kinds.find((k) => k.id === route.kind) ?? kinds[0];
  const rows = useMemo(() => (status.ready ? kind.rows(all, { skillLabelById }) : []), [status.ready, all, kind, skillLabelById]);
  const keywordText = useMemo(() => {
    const table: KeywordTable = kind.keywordTable === "armour" ? armourKeywords : weaponKeywordTooltips;
    return (keyword: string) => findKeywordText(table, keyword);
  }, [kind.keywordTable, armourKeywords, weaponKeywordTooltips]);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [source, setSource] = useState<Source>("");
  const [sort, setSort] = useState<{ column: string; descending: boolean } | null>(null);
  /** Newest (shared or made) or most used (copied or put in lists) first; a column sort replaces it. */
  const [order, setOrder] = useState<"" | "new" | "popular">("");
  /** Your own homebrew ticked for bulk actions (ids). */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    setFilter("");
    setSort(null);
    setSelected(new Set());
  }, [kind.id]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter(
      (row) =>
        (!filter || row.filterValue === filter) &&
        matchesSource(row, source) &&
        (!q || row.name.toLowerCase().includes(q) || row.searchText.toLowerCase().includes(q) || (row.homebrew?.author ?? "").toLowerCase().includes(q))
    );
    if (order && !sort) {
      // Rules entries (no homebrew) keep their place after homebrew, by name.
      const key = (row: CatalogRow): number => {
        const item = row.homebrew ? itemById.get(row.homebrew.id) : undefined;
        if (!item) return -Infinity;
        return order === "new" ? Date.parse(item.publishedAt ?? item.createdAt) || 0 : item.uses ?? 0;
      };
      return [...list].sort((a, b) => key(b) - key(a) || a.name.localeCompare(b.name));
    }
    if (!sort) return list;
    const column = kind.columns.find((c) => c.id === sort.column);
    if (!column) return list;
    const sign = sort.descending ? -1 : 1;
    return [...list].sort((a, b) => {
      const x = column.sortValue(a);
      const y = column.sortValue(b);
      if (typeof x === "number" && typeof y === "number") return (x - y) * sign;
      return String(x).localeCompare(String(y)) * sign;
    });
  }, [rows, query, filter, source, sort, kind, order, itemById]);

  /** Your own homebrew (not official) behind a row: what bulk actions may touch. */
  const selectableItem = (row: CatalogRow): HomebrewItem | undefined => {
    const item = row.homebrew ? itemById.get(row.homebrew.id) : undefined;
    return item && item.owned && item.editable && item.visibility !== "official" ? item : undefined;
  };
  // Only what's shown counts, so a search or filter can't hide what an action touches.
  const selectedItems = useMemo(
    () => shown.map(selectableItem).filter((item): item is HomebrewItem => Boolean(item && selected.has(item.id))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown, selected, itemById]
  );

  const open = route.id ? rows.find((row) => row.id === route.id) ?? null : null;
  useDocumentTitle(open ? `${open.name} · ${config.title}` : kinds.length === 1 ? config.title : `${kind.label} · ${config.title}`);
  const filterOptions = useMemo(
    () => (kind.filterLabel ? [...new Set(rows.map((r) => r.filterValue).filter((v): v is string => Boolean(v)))].sort() : []),
    [rows, kind.filterLabel]
  );

  const toggle = (row: CatalogRow) => go({ kind: kind.id, id: route.id === row.id ? null : row.id }, true);
  const sortBy = (columnId: string) =>
    setSort((prev) => (prev?.column === columnId ? (prev.descending ? null : { column: columnId, descending: true }) : { column: columnId, descending: false }));

  // ---- homebrew actions ----
  const [editor, setEditor] = useState<EditorStart | null>(null);
  const signedIn = Boolean(user);
  const requireLogin = () => {
    if (signedIn) return true;
    app.setAuthDialogOpen(true);
    return false;
  };
  useEffect(() => {
    const start = config.startFromQuery?.(new URLSearchParams(window.location.search));
    if (!start) return;
    window.history.replaceState({}, "", window.location.pathname);
    if (requireLogin()) setEditor(start);
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const startNew = (template?: EditorStart["template"]) => {
    if (!requireLogin()) return;
    setEditor({ kinds: kind.homebrewKinds, existing: null, template: template ?? null });
  };
  const saved = (item: HomebrewItem) => {
    homebrew.upsert(item);
    setCommunity((prev) => prev.filter((c) => c.id !== item.id));
    setEditor(null);
    go({ kind: kind.id, id: homebrewCatalogId(item) }, true);
  };
  const remove = async (item: HomebrewItem) => {
    const ok = await confirmDialog(
      item.versionOf
        ? {
            title: `Discard your version of ${item.name}?`,
            message: `You'll use the original again${item.versionOf.updated ? ", including its updates since you made yours" : ""}. Characters that already have yours keep their copy.`,
            confirmLabel: "Discard my version",
            danger: true,
          }
        : {
            title: `Delete ${item.name}?`,
            message: `Characters that already have it keep their copy.${await inListsText(platformClient, { kind: "homebrew", id: item.id })}`,
            confirmLabel: "Delete",
            danger: true,
          }
    );
    if (!ok) return;
    const result = await platformClient.deleteHomebrew(item.id, csrfToken());
    if (!result.ok) {
      await alertDialog({ title: "Couldn't delete it", message: describeHomebrewError(result) });
      return;
    }
    homebrew.remove(item.id);
    go({ kind: kind.id, id: null }, true);
  };
  // ---- CSV (catalogCsv.ts) ----
  const exportCsv = () => {
    const kindsHere = kind.homebrewKinds;
    downloadText(csvFilename(kinds.length > 1 ? `${config.title} ${kind.label}` : config.title), catalogToCsv(kindsHere, shown, (row) => (row.homebrew ? itemById.get(row.homebrew.id) : undefined)));
  };
  const [importing, setImporting] = useState(false);
  const importCsv = async (file: File) => {
    if (!requireLogin()) return;
    const kindsHere = kind.homebrewKinds;
    const parsed = csvToHomebrew(await file.text(), kindsHere, (id) => {
      const item = itemById.get(id);
      return item?.owned && item.editable ? item : undefined;
    });
    const problemList = parsed.problems.length ? (
      <ul className="csv-problems">
        {parsed.problems.slice(0, 8).map((p) => <li key={p}>{p}</li>)}
        {parsed.problems.length > 8 ? <li>…and {parsed.problems.length - 8} more.</li> : null}
      </ul>
    ) : null;
    if (!parsed.rows.length) {
      await alertDialog({ title: "Nothing to import", message: problemList ?? "The file has no rows." });
      return;
    }
    const updates = parsed.rows.filter((r) => r.id).length;
    const adds = parsed.rows.length - updates;
    const ok = await confirmDialog({
      title: `Import ${file.name}?`,
      message: (
        <>
          <p>
            {[adds ? `${adds} new ${kind.noun(adds)} (private)` : "", updates ? `${updates} of yours updated` : ""].filter(Boolean).join(", ")}.
            {parsed.problems.length ? " These rows are skipped:" : ""}
          </p>
          {problemList}
        </>
      ),
      confirmLabel: "Import",
    });
    if (!ok) return;
    setImporting(true);
    const failed: string[] = [];
    let done = 0;
    for (const row of parsed.rows) {
      const result = row.id ? await platformClient.updateHomebrew(row.id, row.input, csrfToken()) : await platformClient.createHomebrew(row.input, csrfToken());
      if (result.ok) {
        done += 1;
        homebrew.upsert(result.data.item);
        continue;
      }
      failed.push(`Row ${row.line} (${row.input.entry.name}): ${describeHomebrewError(result)}`);
      if (result.error === "homebrew_limit") break;
    }
    setImporting(false);
    await alertDialog({
      title: failed.length ? "Imported some of it" : "Imported",
      message: (
        <>
          <p>{done} {kind.noun(done)} saved.{failed.length ? " These weren't:" : ""}</p>
          {failed.length ? <ul className="csv-problems">{failed.slice(0, 8).map((f) => <li key={f}>{f}</li>)}{failed.length > 8 ? <li>…and {failed.length - 8} more.</li> : null}</ul> : null}
        </>
      ),
    });
  };

  /** Your own entry, again: private, and a new entry (not "your version" of it, as a copy would be). */
  const duplicate = async (item: HomebrewItem) => {
    const result = await platformClient.createHomebrew(
      { kind: item.kind, entry: { ...item.entry, name: copyName(item.name) }, description: item.description ?? null, visibility: "private" },
      csrfToken()
    );
    if (!result.ok) {
      await alertDialog({ title: "Couldn't duplicate it", message: describeHomebrewError(result) });
      return;
    }
    homebrew.upsert(result.data.item);
    go({ kind: kind.id, id: homebrewCatalogId(result.data.item) }, true);
  };
  const copy = async (item: HomebrewItem) => {
    if (!requireLogin()) return;
    // From a module you follow: the entry as your version of the module has it. The module it was
    // opened from (?list=, the module page's links) wins over the first one that holds it.
    const fromUrl = new URLSearchParams(window.location.search).get("list");
    const list = item.lists?.find((l) => l.id === fromUrl) ?? item.lists?.[0];
    const result = await platformClient.copyHomebrew(item.id, csrfToken(), list ? { list: list.id } : undefined);
    if (!result.ok) {
      await alertDialog({ title: "Couldn't copy it", message: describeHomebrewError(result) });
      return;
    }
    homebrew.upsert(result.data.item);
    go({ kind: kind.id, id: homebrewCatalogId(result.data.item) }, true);
  };

  // Lists hold homebrew too: a campaign's gear, a shop, a faction's kit.
  const [listPicker, setListPicker] = useState<ListTarget | null>(null);
  const addToList = (item: HomebrewItem) => (
    <button type="button" className="ghost" onClick={() => requireLogin() && setListPicker({ kind: "homebrew", id: item.id, name: item.name })}>Add to list…</button>
  );
  // And official rules entries, by key: a module's shop can list the core rulebook's rifles.
  const addOfficialToList = (row: CatalogRow) => {
    const key = officialRowKey(row);
    if (!key) return null;
    return <button type="button" className="ghost" onClick={() => requireLogin() && setListPicker({ kind: "official", id: key, name: row.name })}>Add to list…</button>;
  };

  // Gear and feats go straight onto one of your saved characters.
  const [adding, setAdding] = useState<{ row: CatalogRow; addition: NonNullable<ReturnType<typeof sheetAddition>> } | null>(null);
  const addToCharacter = (row: CatalogRow) => {
    const addition = sheetAddition(row, all.gear);
    if (!addition) return null;
    return (
      <button type="button" className="ghost" onClick={() => requireLogin() && setAdding({ row, addition })}>
        Add to my character…
      </button>
    );
  };
  const detailActions = (row: CatalogRow): ReactNode => {
    const item = row.homebrew ? itemById.get(row.homebrew.id) : undefined;
    const extra = config.extraActions?.(row, item);
    return (
      <>
        {extra}
        {addToCharacter(row)}
        {baseActions(row, item)}
      </>
    );
  };
  const baseActions = (row: CatalogRow, item: HomebrewItem | undefined): ReactNode => {
    if (item && item.editable && item.visibility !== "official") {
      return (
        <>
          <button type="button" className="ghost" onClick={() => setEditor({ kinds: [item.kind], existing: item })}>Edit</button>
          {addToList(item)}
          {item.owned && !item.versionOf ? <button type="button" className="ghost" onClick={() => void duplicate(item)}>Duplicate</button> : null}
          <button type="button" className="ghost danger" onClick={() => void remove(item)}>{item.versionOf ? "Discard my version" : "Delete"}</button>
        </>
      );
    }
    const vary = (
      <button type="button" className="ghost" onClick={() => startNew({ kind: row.homebrewKind, entry: { ...row.entry, name: `${row.name} (homebrew)` } })}>
        Make a homebrew version
      </button>
    );
    if (item) {
      const shared = item.visibility === "public" && !item.owned;
      const target = { client: platformClient, type: "homebrew" as const, id: item.id, name: item.name };
      return (
        <>
          {config.noCopy ? null : (
            <button type="button" className="ghost" title="Your own copy to change as you like; it replaces this one for you until you discard it" onClick={() => void copy(item)}>
              Make my version
            </button>
          )}
          {addToList(item)}
          {item.editable ? <button type="button" className="ghost" onClick={() => setEditor({ kinds: [item.kind], existing: item })}>Edit (admin)</button> : null}
          {shared && user?.isAdmin ? (
            <button type="button" className="ghost danger" onClick={() => void hideEntry(target).then((hidden) => hidden && void loadCommunity())}>Hide from community</button>
          ) : shared ? (
            <button type="button" className="link-button" onClick={() => void reportEntry(target, signedIn ? undefined : () => app.setAuthDialogOpen(true))}>Report</button>
          ) : null}
        </>
      );
    }
    return (
      <>
        <a href={kind.rulesLink(row.name)} target="_blank" rel="noreferrer">In the rules ↗</a>
        {addOfficialToList(row)}
        {vary}
      </>
    );
  };

  const noun = kind.noun(rows.length);
  // "homebrew weapons", but just "pregens" (every pregen is shared content) and "encounters".
  const hbWord = config.markOfficial || config.newLabelFromKind ? "" : "homebrew ";
  return (
    <PageShell app={app}>
      <PageHeader
        title={config.title}
        subtitle={config.subtitle}
        actions={
          <>
            <button type="button" className="ghost" disabled={!shown.length} title={`The ${shown.length} ${kind.noun(shown.length)} shown, as a spreadsheet`} onClick={exportCsv}>Export CSV</button>
            <label className={`ghost${importing ? " disabled" : ""}`} title="Add or update your homebrew from a spreadsheet (export one first to see the columns)">
              {importing ? "Importing…" : "Import CSV"}
              <input
                type="file"
                accept=".csv,text/csv"
                disabled={importing}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void importCsv(file);
                }}
              />
            </label>
            <button type="button" onClick={() => startNew()}>{config.newLabel ?? (config.newLabelFromKind ? `+ New ${kind.noun(1)}` : "+ New homebrew")}</button>
          </>
        }
      />
      <section data-aos="fade-up" className="card cut-corner-padded gear-catalog">
        {kinds.length > 1 ? (
          <>
        <nav className="gear-kind-tabs" aria-label="Kinds of gear">
          {kinds.map((k) => (
            <a
              key={k.id}
              href={`${config.path}/${k.id}`}
              className={`gear-kind-tab${k.id === kind.id ? " active" : ""}`}
              aria-current={k.id === kind.id ? "page" : undefined}
              onClick={(e) => {
                if (!plainClick(e)) return;
                e.preventDefault();
                go({ kind: k.id, id: null });
              }}
            >
              {k.label}
            </a>
          ))}
        </nav>
        <label className="gear-kind-select">
          <span className="muted">Showing</span>
          <select value={kind.id} onChange={(e) => go({ kind: e.target.value, id: null })}>
            {kinds.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </label>

          </>
        ) : null}
        {config.sourceChips ? (
          <div className="inline wrap catalog-source-chips" role="group" aria-label="Source">
            {SOURCES.map((s) => (
              <button key={s.id} type="button" className={`ghost${source === s.id ? " active" : ""}`} aria-pressed={source === s.id} onClick={() => setSource(s.id)}>
                {s.id === "mine" ? "Mine" : s.id ? s.label : "All"}
              </button>
            ))}
          </div>
        ) : null}
        <div className={`bestiary-filters gear-catalog-filters${config.sourceChips ? " no-source" : ""}`}>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${kind.label.toLowerCase()}`} aria-label={`Search ${kind.label.toLowerCase()}`} />
          {config.sourceChips ? null : (
            <select aria-label="Source" value={source} onChange={(e) => setSource(e.target.value as Source)}>
              {SOURCES.map((s) => <option key={s.id} value={s.id}>{s.id ? s.label : config.allLabel}</option>)}
            </select>
          )}
          {kind.filterLabel ? (
            <select aria-label={kind.filterLabel} value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All {kind.filterLabel.toLowerCase()}</option>
              {filterOptions.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          ) : null}
          <select
            aria-label="Order"
            value={sort ? `${sort.column}:${sort.descending ? "desc" : "asc"}` : order}
            onChange={(e) => {
              const [column, way] = e.target.value.split(":");
              if (way) {
                setSort({ column, descending: way === "desc" });
                return;
              }
              setSort(null);
              setOrder(e.target.value as "" | "new" | "popular");
            }}
          >
            <option value="">Usual order</option>
            <option value="new">Newest first</option>
            <option value="popular">Most used first</option>
            {/* The columns too: on phones the table's headers (and so column sorting) are hidden. */}
            {kind.columns.map((c) => (
              <Fragment key={c.id}>
                <option value={`${c.id}:asc`}>{c.label} {c.numeric ? "(low to high)" : "(A to Z)"}</option>
                <option value={`${c.id}:desc`}>{c.label} {c.numeric ? "(high to low)" : "(Z to A)"}</option>
              </Fragment>
            ))}
          </select>
          <span className="muted">{shown.length === rows.length ? `${rows.length} ${noun}` : `${shown.length} of ${rows.length}`}</span>
        </div>
        {communityError ? <LoadError message={communityError} onRetry={() => void loadCommunity()} /> : homebrew.error ? <p className="muted">{homebrew.error}</p> : null}

        {!status.ready ? (
          <p className="muted">{status.message ?? "Loading…"}</p>
        ) : shown.length === 0 ? (
          <p className="muted bestiary-empty">
            {source === "mine" && !query && !filter
              ? signedIn ? `You haven't made any ${hbWord}${kind.label.toLowerCase()} yet.` : `Log in to make your own ${hbWord}${kind.label.toLowerCase()}.`
              : source === "official" && !query && !filter
                ? `No official ${kind.label.toLowerCase()} yet.`
                : source === "community" && !query && !filter
                ? `No one has shared ${hbWord}${kind.label.toLowerCase()} yet.`
                : source === "lists" && !query && !filter
                  ? `None of your lists (or lists you follow) hold ${hbWord}${kind.label.toLowerCase()}.`
                  : !source && !query && !filter
                    ? `No ${kind.label.toLowerCase()} yet.`
                    : "Nothing matches that search."}
          </p>
        ) : (
          <>
          {selectedItems.length ? (
            <div className="bestiary-results selecting catalog-bulk" role="region" aria-label="Selected homebrew">
              <HomebrewBulkActions
                client={platformClient}
                selected={selectedItems}
                onChanged={(updates) => {
                  for (const u of updates) {
                    if (u.item) homebrew.upsert(u.item);
                    else homebrew.remove(u.id);
                  }
                }}
                onClear={() => setSelected(new Set())}
              />
            </div>
          ) : null}
          <GearTable
            kind={kind}
            rows={shown}
            openId={route.id}
            sort={sort}
            onSort={sortBy}
            onToggle={toggle}
            markOfficial={config.markOfficial}
            selection={signedIn ? { selectable: (row) => Boolean(selectableItem(row)), selected, onSelect: (row, on) => setSelected((prev) => { const next = new Set(prev); if (on) next.add(row.homebrew!.id); else next.delete(row.homebrew!.id); return next; }) } : undefined}
          >
            {(row) => (
              <GearDetail
                row={row}
                item={row.homebrew ? itemById.get(row.homebrew.id) : undefined}
                keywordText={keywordText}
                effectLabel={app.gameplayLabel}
                actions={detailActions(row)}
              />
            )}
          </GearTable>
          </>
        )}
        {route.id && status.ready && !open ? <p className="npc-error">That {kind.noun(1)} isn't in the rules, or isn't shared with you.</p> : null}
      </section>
      {adding ? <AddToCharacterDialog row={adding.row} addition={adding.addition} onClose={() => setAdding(null)} /> : null}
      {listPicker ? (
        <ListPickerDialog client={platformClient} target={listPicker} onClose={() => setListPicker(null)} onChanged={() => void homebrew.reload()} />
      ) : null}
      {editor ? (
        <HomebrewEditor
          {...editorSetup}
          start={editor}
          onSaved={saved}
          onClose={() => setEditor(null)}
        />
      ) : null}
    </PageShell>
  );
}

function GearTable({
  kind,
  rows,
  openId,
  sort,
  onSort,
  onToggle,
  markOfficial,
  selection,
  children,
}: {
  kind: CatalogKind;
  /** Tick boxes on the rows that can be (your own homebrew), for bulk actions; selected holds homebrew ids. */
  selection?: { selectable: (row: CatalogRow) => boolean; selected: Set<string>; onSelect: (row: CatalogRow, on: boolean) => void };
  markOfficial?: boolean;
  rows: CatalogRow[];
  openId: string | null;
  sort: { column: string; descending: boolean } | null;
  onSort: (columnId: string) => void;
  onToggle: (row: CatalogRow) => void;
  /** The opened row's details. */
  children: (row: CatalogRow) => ReactNode;
}) {
  // Opening a shared link scrolls to that entry.
  useEffect(() => {
    if (openId) document.getElementById(`gear-${openId}`)?.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const span = kind.columns.length + 1;
  return (
    <table className="gear-catalog-table">
      <thead>
        <tr>
          <th scope="col" aria-sort={ariaSort(sort, "name")}>
            <SortButton label="Name" active={sort?.column === "name" ? sort.descending : null} onClick={() => onSort("name")} />
          </th>
          {kind.columns.filter((c) => c.id !== "name").map((c) => (
            <th key={c.id} scope="col" className={c.numeric ? "num" : undefined} aria-sort={ariaSort(sort, c.id)}>
              <SortButton label={c.label} active={sort?.column === c.id ? sort.descending : null} onClick={() => onSort(c.id)} />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const isOpen = row.id === openId;
          const label = homebrewLabel(row.homebrew) ?? (markOfficial && row.homebrew?.visibility === "official" ? "Official" : null);
          return (
            <Fragment key={row.id}>
              <tr id={`gear-${row.id}`} className={`gear-catalog-row${isOpen ? " open" : ""}${row.homebrew ? " homebrew" : ""}`}>
                <th scope="row" data-label="Name">
                  {selection?.selectable(row) ? (
                    <input type="checkbox" className="catalog-select" aria-label={`Select ${row.name}`} checked={selection.selected.has(row.homebrew!.id)} onChange={(e) => selection.onSelect(row, e.target.checked)} />
                  ) : null}
                  <button type="button" className="gear-catalog-name" aria-expanded={isOpen} onClick={() => onToggle(row)}>
                    <span aria-hidden="true" className="gear-catalog-caret">{isOpen ? "▾" : "▸"}</span>
                    <span>
                      {row.name}
                      {label ? <span className="gear-catalog-source">{label}</span> : null}
                    </span>
                  </button>
                </th>
                {kind.columns.filter((c) => c.id !== "name").map((c) => (
                  <td key={c.id} data-label={c.label} className={c.numeric ? "num" : undefined}>{c.display(row)}</td>
                ))}
              </tr>
              {isOpen ? (
                <tr className="gear-catalog-detail">
                  <td colSpan={span}>{children(row)}</td>
                </tr>
              ) : null}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

/** A column header's aria-sort: which column is sorted, and which way. */
const ariaSort = (sort: { column: string; descending: boolean } | null, column: string) =>
  sort?.column === column ? (sort.descending ? "descending" : "ascending") : undefined;

function SortButton({ label, active, onClick }: { label: string; active: boolean | null; onClick: () => void }) {
  return (
    <button type="button" className="gear-sort" onClick={onClick} aria-label={`Sort by ${label}`}>
      {label}
      {active === null ? null : <span aria-hidden="true">{active ? " ↓" : " ↑"}</span>}
    </button>
  );
}

function GearDetail({
  row,
  item,
  keywordText,
  effectLabel,
  actions,
}: {
  row: CatalogRow;
  item: HomebrewItem | undefined;
  keywordText: (keyword: string) => string | null;
  effectLabel: (target: string) => string;
  actions: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const copyEntryLink = async () => setCopied(await copyLink(window.location.href, "Link to this entry"));
  const effects = Array.isArray(row.entry.gameplayEffects) ? (row.entry.gameplayEffects as string[]) : [];
  const official = !row.homebrew || row.homebrew.visibility === "official";
  return (
    <div className="gear-detail">
      {row.body ?? (row.text ? <p className="catalog-detail-text">{row.text}</p> : null)}
      {row.image ? <img className="catalog-detail-image" src={row.image} alt={row.name} /> : null}
      {row.keywords.length ? (
        <dl className="gear-keywords">
          {row.keywords.map((k) => (
            <Fragment key={k}>
              <dt>{k}</dt>
              <dd>{keywordText(k) ?? <span className="muted">{official ? "No rules text found for this keyword." : "Not a rules keyword (see the notes)."}</span>}</dd>
            </Fragment>
          ))}
        </dl>
      ) : null}
      {row.facts.length || effects.length ? (
        <dl className="settings-facts gear-facts">
          {row.facts.map((f, i) => (
            <Fragment key={`${i}-${f.label}`}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </Fragment>
          ))}
          {effects.length ? (
            <>
              <dt>Gameplay effects</dt>
              <dd>
                {effects
                  .map((e) => {
                    const parsed = parseGameplayEffect(e);
                    return `${effectLabel(parsed.target)} ${parsed.amount >= 0 ? `+${parsed.amount}` : parsed.amount}`;
                  })
                  .join(", ")}
              </dd>
            </>
          ) : null}
        </dl>
      ) : null}
      {item?.hidden ? (
        <p className="npc-error" role="note">{hiddenNote(!!item.owned)}</p>
      ) : null}
      {item?.description ? (
        <p className="gear-notes"><span className="muted">Notes: </span>{item.description}</p>
      ) : null}
      <div className="inline wrap gear-detail-actions">
        <span className="tag-chip" title={official ? "Part of the game" : "Made by a player"}>{official ? "Official" : homebrewLabel(row.homebrew)}</span>
        {item?.uses ? <span className="muted" title="Others who copied it or put it in a list">Used by {item.uses}</span> : null}
        {actions}
        <button
          type="button"
          className="link-button"
          title={row.homebrew && row.homebrew.visibility === "private" ? "Private: only you can open it" : undefined}
          onClick={() => void copyEntryLink()}
        >
          {copied ? (row.homebrew?.visibility === "private" ? "Link copied (private: only you can open it)" : "Link copied") : "Copy link"}
        </button>
      </div>
    </div>
  );
}
