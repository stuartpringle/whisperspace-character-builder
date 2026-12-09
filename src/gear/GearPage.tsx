import { Fragment, useEffect, useMemo, useState, type MouseEvent } from "react";
import { PageShell } from "../app/chrome/PageShell";
import type { BuilderApp } from "../app/useBuilderApp";
import { PageHeader } from "../ui/PageHeader";
import { useDocumentTitle } from "../ui/useDocumentTitle";
import { findKeywordText, type KeywordTable } from "../model/keywords";
import { GEAR_KINDS, type GearKind, type GearKindId, type GearRow } from "./gearKinds";

// The gear catalog: every official weapon, armour piece, item, cyberware, narcotic and piece of
// hacking gear from the rules (the rules API's data files, rebuilt by the rules pipeline), to
// browse without making a character. /gear/<kind> lists one kind; /gear/<kind>/<id> opens one
// entry (shareable). Homebrew will join these lists later with a source filter.

export const GEAR_PATH = "/gear";
const RULES_GEAR_URL = "https://rules.whisperspace.com/equipment-gear/";
/** The rules site's gear page, scrolled to the kind's table with the entry highlighted. */
export const rulesGearLink = (kind: GearKind, name: string) =>
  `${RULES_GEAR_URL}?search=${encodeURIComponent(name)}#${kind.rulesAnchor}`;

type Route = { kind: GearKindId; id: string | null };

function parseRoute(pathname: string): Route {
  const [, , kind, id] = pathname.split("/").map((p) => decodeURIComponent(p));
  const known = GEAR_KINDS.find((k) => k.id === kind);
  return { kind: known?.id ?? "weapons", id: known && id ? id : null };
}

const plainClick = (event: MouseEvent) => event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

export function GearPage({ app }: { app: BuilderApp }) {
  const { gearData, gearStatus, gearError, skillLabelById, weaponKeywordTooltips, armourKeywords } = app;
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.pathname));
  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = (next: Route, replace = false) => {
    const path = `${GEAR_PATH}/${next.kind}${next.id ? `/${encodeURIComponent(next.id)}` : ""}`;
    if (replace) window.history.replaceState({}, "", path);
    else window.history.pushState({}, "", path);
    setRoute(next);
  };

  const kind = GEAR_KINDS.find((k) => k.id === route.kind) ?? GEAR_KINDS[0];
  const rows = useMemo(() => (gearData ? kind.rows(gearData, { skillLabelById }) : []), [gearData, kind, skillLabelById]);
  const keywordText = useMemo(() => {
    const table: KeywordTable = kind.id === "armour" ? armourKeywords : weaponKeywordTooltips;
    return (keyword: string) => findKeywordText(table, keyword);
  }, [kind.id, armourKeywords, weaponKeywordTooltips]);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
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
        (!q || row.name.toLowerCase().includes(q) || row.searchText.toLowerCase().includes(q))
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
  }, [rows, query, filter, sort, kind]);

  const open = route.id ? rows.find((row) => row.id === route.id) ?? null : null;
  useDocumentTitle(open ? `${open.name} · Gear` : `${kind.label} · Gear`);
  const filterOptions = useMemo(
    () => (kind.filterLabel ? [...new Set(rows.map((r) => r.filterValue).filter((v): v is string => Boolean(v)))].sort() : []),
    [rows, kind.filterLabel]
  );

  const toggle = (row: GearRow) => go({ kind: kind.id, id: route.id === row.id ? null : row.id }, true);
  const sortBy = (columnId: string) =>
    setSort((prev) => (prev?.column === columnId ? (prev.descending ? null : { column: columnId, descending: true }) : { column: columnId, descending: false }));

  return (
    <PageShell app={app}>
      <PageHeader
        title="Gear"
        subtitle={<>Every weapon, armour piece and item in the rules. <a href={RULES_GEAR_URL} target="_blank" rel="noreferrer">How gear works ↗</a></>}
      />
      <section className="card cut-corner-padded gear-catalog">
        <nav className="gear-kind-tabs" aria-label="Kinds of gear">
          {GEAR_KINDS.map((k) => (
            <a
              key={k.id}
              href={`${GEAR_PATH}/${k.id}`}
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
          <select value={kind.id} onChange={(e) => go({ kind: e.target.value as GearKindId, id: null })}>
            {GEAR_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </label>

        <div className="bestiary-filters gear-catalog-filters">
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${kind.label.toLowerCase()}`} aria-label={`Search ${kind.label.toLowerCase()}`} />
          {kind.filterLabel ? (
            <select aria-label={kind.filterLabel} value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All {kind.filterLabel.toLowerCase()}</option>
              {filterOptions.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          ) : null}
          <span className="muted">{shown.length === rows.length ? `${rows.length} ${kind.noun(rows.length)}` : `${shown.length} of ${rows.length}`}</span>
        </div>

        {!gearData ? (
          <p className="muted">{gearStatus === "error" ? gearError || "Couldn't load the gear lists." : "Loading…"}</p>
        ) : shown.length === 0 ? (
          <p className="muted bestiary-empty">Nothing matches that search.</p>
        ) : (
          <GearTable kind={kind} rows={shown} openId={route.id} sort={sort} onSort={sortBy} onToggle={toggle} keywordText={keywordText} />
        )}
        {route.id && gearData && !open ? <p className="npc-error">That {kind.noun(1)} isn't in the rules any more.</p> : null}
      </section>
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
  keywordText,
}: {
  kind: GearKind;
  rows: GearRow[];
  openId: string | null;
  sort: { column: string; descending: boolean } | null;
  onSort: (columnId: string) => void;
  onToggle: (row: GearRow) => void;
  keywordText: (keyword: string) => string | null;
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
          return (
            <Fragment key={row.id}>
              <tr id={`gear-${row.id}`} className={`gear-catalog-row${isOpen ? " open" : ""}`}>
                <th scope="row" data-label="Name">
                  <button type="button" className="gear-catalog-name" aria-expanded={isOpen} onClick={() => onToggle(row)}>
                    <span aria-hidden="true" className="gear-catalog-caret">{isOpen ? "▾" : "▸"}</span>
                    {row.name}
                  </button>
                </th>
                {kind.columns.filter((c) => c.id !== "name").map((c) => (
                  <td key={c.id} data-label={c.label} className={c.numeric ? "num" : undefined}>{c.display(row)}</td>
                ))}
              </tr>
              {isOpen ? (
                <tr className="gear-catalog-detail">
                  <td colSpan={span}>
                    <GearDetail row={row} keywordText={keywordText} rulesHref={rulesGearLink(kind, row.name)} />
                  </td>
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

function GearDetail({ row, keywordText, rulesHref }: { row: GearRow; keywordText: (keyword: string) => string | null; rulesHref: string }) {
  const [copied, setCopied] = useState(false);
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="gear-detail">
      {row.text ? <p>{row.text}</p> : null}
      {row.keywords.length ? (
        <dl className="gear-keywords">
          {row.keywords.map((k) => (
            <Fragment key={k}>
              <dt>{k}</dt>
              <dd>{keywordText(k) ?? <span className="muted">No rules text found for this keyword.</span>}</dd>
            </Fragment>
          ))}
        </dl>
      ) : null}
      {row.facts.length ? (
        <dl className="settings-facts gear-facts">
          {row.facts.map((f) => (
            <Fragment key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </Fragment>
          ))}
        </dl>
      ) : null}
      <div className="inline wrap">
        <span className="tag-chip" title="From the rules">Official</span>
        <a href={rulesHref} target="_blank" rel="noreferrer">In the rules ↗</a>
        <button type="button" className="link-button" onClick={() => void copyLink()}>{copied ? "Link copied" : "Copy link"}</button>
      </div>
    </div>
  );
}
