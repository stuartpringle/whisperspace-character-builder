import { Fragment, useCallback, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { PageShell } from "../app/chrome/PageShell";
import type { BuilderApp } from "../app/useBuilderApp";
import { csrfToken } from "../bestiary/client";
import type { GearData } from "../model/gearCatalog";
import { empathPathKeyForFeat, withMyVersions } from "@whisperspace/sdk";
import {
  homebrewLabel,
  mergeHomebrew,
  mergeHomebrewEmpathy,
  mergeHomebrewFeats,
  mergeHomebrewNanomancy,
  mergePregens,
  mergeLootTables,
  mergeEncounters,
  homebrewCatalogId,
  type HomebrewItem,
} from "../model/homebrew";
import { findKeywordText, type KeywordTable } from "../model/keywords";
import { confirmDialog, alertDialog } from "../ui/dialogs";
import { hideEntry, reportEntry } from "../ui/reportDialog";
import { ListPickerDialog, type ListTarget } from "../bestiary/NpcLists";
import { parseGameplayEffect } from "../ui/GameplayEffectEditor";
import { PageHeader } from "../ui/PageHeader";
import { useDocumentTitle } from "../ui/useDocumentTitle";
import type { CatalogData, CatalogKind, CatalogRow } from "./catalogTypes";
import { HomebrewEditor, type EditorStart } from "./HomebrewEditor";
import { lootItemOptions } from "./lootTableItems";
import { describeHomebrewError } from "./homebrewForm";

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

const NO_GEAR: GearData = {
  weapons: { weapons: [] },
  armour: { armor: [] },
  items: { items: [] },
  cyberware: { cyberware: [] },
  narcotics: { narcotics: [] },
  hacking: { rigs: [], software: [] },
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

const plainClick = (event: MouseEvent) => event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

const rowSource = (row: CatalogRow): Exclude<Source, "" | "lists"> =>
  !row.homebrew || row.homebrew.visibility === "official" ? "official" : row.homebrew.owned ? "mine" : "community";
const matchesSource = (row: CatalogRow, source: Source) =>
  !source || (source === "lists" ? Boolean(row.homebrew?.lists?.length) : rowSource(row) === source);

export function CatalogPage({ app, config }: { app: BuilderApp; config: CatalogConfig }) {
  const { gearData, featOptions, skillLabelById, weaponKeywordTooltips, armourKeywords, homebrew, platformClient, user } = app;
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
      setCommunityError("Couldn't load community gear.");
    }
  }, [platformClient]);
  useEffect(() => {
    void loadCommunity();
  }, [loadCommunity, user?.id]);

  // Your versions (copies) replace the originals they were made from.
  const items = useMemo(() => withMyVersions([...homebrew.items, ...community.filter((c) => !c.owned)]), [homebrew.items, community]);
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const status = config.status(app);
  // Official only (the editor's choices and stat ranges), and official + homebrew (the lists).
  const official = useMemo<CatalogData>(
    () => ({ gear: gearData ?? NO_GEAR, feats: featOptions, nanomancy: mergeHomebrewNanomancy([]), empathy: mergeHomebrewEmpathy([]), pregens: [], lootTables: [], encounters: [] }),
    [gearData, featOptions]
  );
  const all = useMemo<CatalogData>(
    () => ({
      gear: mergeHomebrew(official.gear, items),
      feats: mergeHomebrewFeats(official.feats, items),
      nanomancy: mergeHomebrewNanomancy(items),
      empathy: mergeHomebrewEmpathy(items),
      pregens: mergePregens(items),
      lootTables: mergeLootTables(items),
      encounters: mergeEncounters(items),
    }),
    [official, items]
  );
  // What loot table rows can name: official gear, then homebrew gear (own, lists, community).
  const lootOptions = useMemo(() => lootItemOptions(official.gear, items), [official.gear, items]);
  // Homebrew Empath paths (feats named "Empath: <Path>") that abilities can belong to.
  const homebrewPaths = useMemo(
    () => [...new Set(all.feats.filter((f) => f.homebrew).map((f) => empathPathKeyForFeat(f.name)).filter((k): k is string => Boolean(k)))],
    [all.feats]
  );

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
  useEffect(() => {
    setFilter("");
    setSort(null);
  }, [kind.id]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter(
      (row) =>
        (!filter || row.filterValue === filter) &&
        matchesSource(row, source) &&
        (!q || row.name.toLowerCase().includes(q) || row.searchText.toLowerCase().includes(q) || (row.homebrew?.author ?? "").toLowerCase().includes(q))
    );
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
  }, [rows, query, filter, source, sort, kind]);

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
        ? { title: `Delete your version of ${item.name}?`, message: "The original comes back in its place. Characters that already have yours keep their copy.", confirmLabel: "Delete my version", danger: true }
        : { title: `Delete ${item.name}?`, message: "Characters that already have it keep their copy.", confirmLabel: "Delete", danger: true }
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
  const copy = async (item: HomebrewItem) => {
    if (!requireLogin()) return;
    const result = await platformClient.copyHomebrew(item.id, csrfToken());
    if (!result.ok) {
      await alertDialog({ title: "Couldn't copy it", message: describeHomebrewError(result) });
      return;
    }
    homebrew.upsert(result.data.item);
    go({ kind: kind.id, id: homebrewCatalogId(result.data.item) }, true);
  };

  /** Your version back to the original's current entry (yours stays, with the same id). */
  const resetToOriginal = async (item: HomebrewItem) => {
    if (!item.versionOf) return;
    const ok = await confirmDialog({ title: `Reset ${item.name}?`, message: `Your changes are replaced by the original's current version (${item.versionOf.name}).`, confirmLabel: "Reset to original" });
    if (!ok) return;
    const source = await platformClient.getHomebrew(item.versionOf.id);
    const result = source.ok
      ? await platformClient.updateHomebrew(item.id, { kind: item.kind, entry: source.data.item.entry, description: source.data.item.description, visibility: item.visibility }, csrfToken())
      : source;
    if (!result.ok) {
      await alertDialog({ title: "Couldn't reset it", message: describeHomebrewError(result) });
      return;
    }
    homebrew.upsert(result.data.item);
  };

  // Lists hold homebrew too: a campaign's gear, a shop, a faction's kit.
  const [listPicker, setListPicker] = useState<ListTarget | null>(null);
  const addToList = (item: HomebrewItem) => (
    <button type="button" className="ghost" onClick={() => requireLogin() && setListPicker({ kind: "homebrew", id: item.id, name: item.name })}>Add to list…</button>
  );

  const detailActions = (row: CatalogRow): ReactNode => {
    const item = row.homebrew ? itemById.get(row.homebrew.id) : undefined;
    const extra = config.extraActions?.(row, item);
    return extra ? <>{extra}{baseActions(row, item)}</> : baseActions(row, item);
  };
  const baseActions = (row: CatalogRow, item: HomebrewItem | undefined): ReactNode => {
    if (item && item.editable && item.visibility !== "official") {
      return (
        <>
          <button type="button" className="ghost" onClick={() => setEditor({ kinds: [item.kind], existing: item })}>Edit</button>
          {item.versionOf ? <button type="button" className="ghost" onClick={() => void resetToOriginal(item)}>Reset to original</button> : null}
          {addToList(item)}
          <button type="button" className="ghost danger" onClick={() => void remove(item)}>{item.versionOf ? "Delete my version" : "Delete"}</button>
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
            <button type="button" className="ghost" title="Your own copy to change as you like; it replaces this one for you, and you can reset or delete it" onClick={() => void copy(item)}>
              Make my version
            </button>
          )}
          {addToList(item)}
          {item.editable ? <button type="button" className="ghost" onClick={() => setEditor({ kinds: [item.kind], existing: item })}>Edit (admin)</button> : null}
          {shared && user?.isAdmin ? (
            <button type="button" className="ghost danger" onClick={() => void hideEntry(target).then((hidden) => hidden && void loadCommunity())}>Hide from community</button>
          ) : shared ? (
            <button type="button" className="link-button" onClick={() => (requireLogin() ? void reportEntry(target) : undefined)}>Report</button>
          ) : null}
        </>
      );
    }
    return (
      <>
        <a href={kind.rulesLink(row.name)} target="_blank" rel="noreferrer">In the rules ↗</a>
        {vary}
      </>
    );
  };

  const noun = kind.noun(rows.length);
  // "homebrew weapons", but just "pregens" (every pregen is shared content).
  const hbWord = config.markOfficial ? "" : "homebrew ";
  return (
    <PageShell app={app}>
      <PageHeader
        title={config.title}
        subtitle={config.subtitle}
        actions={<button type="button" onClick={() => startNew()}>{config.newLabel ?? "+ New homebrew"}</button>}
      />
      <section className="card cut-corner-padded gear-catalog">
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
          <span className="muted">{shown.length === rows.length ? `${rows.length} ${noun}` : `${shown.length} of ${rows.length}`}</span>
        </div>
        {communityError || homebrew.error ? <p className="muted">{communityError || homebrew.error}</p> : null}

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
                  : "Nothing matches that search."}
          </p>
        ) : (
          <GearTable kind={kind} rows={shown} openId={route.id} sort={sort} onSort={sortBy} onToggle={toggle} markOfficial={config.markOfficial}>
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
        )}
        {route.id && status.ready && !open ? <p className="npc-error">That {kind.noun(1)} isn't in the rules, or isn't shared with you.</p> : null}
      </section>
      {listPicker ? (
        <ListPickerDialog client={platformClient} target={listPicker} onClose={() => setListPicker(null)} onChanged={() => void homebrew.reload()} />
      ) : null}
      {editor ? (
        <HomebrewEditor
          start={editor}
          client={platformClient}
          official={official}
          extraChoices={{ path: homebrewPaths }}
          isAdmin={Boolean(user?.isAdmin)}
          lootOptions={lootOptions}
          lootTables={all.lootTables}
          skillLabelById={skillLabelById}
          keywordTables={{ weapon: weaponKeywordTooltips, armour: armourKeywords }}
          gameplayTargets={app.gameplayTargets}
          gameplayLabel={app.gameplayLabel}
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
  children,
}: {
  kind: CatalogKind;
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
          <th scope="col">
            <SortButton label="Name" active={sort?.column === "name" ? sort.descending : null} onClick={() => onSort("name")} />
          </th>
          {kind.columns.filter((c) => c.id !== "name").map((c) => (
            <th key={c.id} scope="col" className={c.numeric ? "num" : undefined}>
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
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const effects = Array.isArray(row.entry.gameplayEffects) ? (row.entry.gameplayEffects as string[]) : [];
  const official = !row.homebrew || row.homebrew.visibility === "official";
  return (
    <div className="gear-detail">
      {row.text ? <p>{row.text}</p> : null}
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
        <p className="npc-error" role="note">A moderator hid this from the community. It's still yours to use and edit, but it can't be shared again unless a moderator restores it.</p>
      ) : null}
      {item?.description ? (
        <p className="gear-notes"><span className="muted">Notes: </span>{item.description}</p>
      ) : null}
      <div className="inline wrap gear-detail-actions">
        <span className="tag-chip" title={official ? "Part of the game" : "Made by a player"}>{official ? "Official" : homebrewLabel(row.homebrew)}</span>
        {item?.uses ? <span className="muted" title="Others who copied it or put it in a list">Used by {item.uses}</span> : null}
        {actions}
        <button type="button" className="link-button" onClick={() => void copyLink()}>{copied ? "Link copied" : "Copy link"}</button>
      </div>
    </div>
  );
}
