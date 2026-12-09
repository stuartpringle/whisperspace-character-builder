import { useMemo, useState, type ReactNode } from "react";

export type CatalogEntry = {
  key: string;
  name: string;
  cost: number;
  /** One line of key stats shown under the name. */
  summary: string;
  /** A small label next to the name, e.g. who made a homebrew entry. */
  tag?: string;
  /** Full details, shown when the row is opened. */
  details: Array<{ label: string; value: string }>;
};

type Props = {
  /** e.g. "weapons": used in the search placeholder and empty message. */
  noun: string;
  entries: CatalogEntry[];
  /** "buy" spends credits; "acquire" adds for free. */
  mode: "buy" | "acquire";
  credits: number;
  onAdd: (key: string) => void;
  /** Extra controls next to the search box (e.g. a type filter). */
  filters?: ReactNode;
};

/**
 * A searchable catalog list with a Buy/Add button on every row: one click per item.
 * Click a name to see its full details. Its search only filters the catalog, not owned gear.
 */
export function CatalogBrowser({ noun, entries, mode, credits, onAdd, filters }: Props) {
  const [query, setQuery] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((entry) => `${entry.name} ${entry.summary}`.toLowerCase().includes(q));
  }, [entries, query]);

  return (
    <div className="catalog-browser">
      <div className="catalog-browser-tools">
        <input
          type="search"
          aria-label={`Search ${noun} catalog`}
          placeholder={`Search ${noun} catalog`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {filters}
      </div>
      <ul className="catalog-browser-list">
        {shown.map((entry) => {
          const open = openKey === entry.key;
          const tooExpensive = mode === "buy" && entry.cost > credits;
          return (
            <li key={entry.key} className={`catalog-browser-row${open ? " open" : ""}`}>
              <button
                className="catalog-browser-name"
                aria-expanded={open}
                onClick={() => setOpenKey(open ? null : entry.key)}
              >
                <strong>{entry.name}</strong>
                {entry.tag ? <span className="tag-chip catalog-browser-tag">{entry.tag}</span> : null}
                {entry.summary ? <span className="muted">{entry.summary}</span> : null}
              </button>
              <span className="catalog-browser-cost">{entry.cost} cr</span>
              <button
                className="ghost"
                disabled={tooExpensive}
                title={tooExpensive ? `Not enough credits (${credits})` : undefined}
                aria-label={`${mode === "buy" ? "Buy" : "Add"} ${entry.name}`}
                onClick={() => onAdd(entry.key)}
              >
                {mode === "buy" ? "Buy" : "Add"}
              </button>
              {open ? (
                <dl className="catalog-browser-details">
                  {entry.details.map((row) => (
                    <div key={row.label}>
                      <dt>{row.label}</dt>
                      <dd>{row.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </li>
          );
        })}
        {shown.length === 0 ? <li className="muted">No {noun} match “{query}”.</li> : null}
      </ul>
    </div>
  );
}
