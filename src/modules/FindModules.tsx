import { useEffect, useState, type ReactNode } from "react";
import { MODULE_LENGTHS, MODULE_LENGTH_LABEL, PLACE_KINDS, PLACE_KIND_LABEL, type CommunityNpcList, type ModuleLength, type PlaceKind, type PlatformClient } from "@whisperspace/sdk/platform-client";

const PAGE = 24;

/**
 * Everyone's public modules on /modules, or places on /places: search (name, description, author), length or
 * kind, most followed or newest first, and Load more. `card` draws each one as the page's own cards do.
 */
export function FindModules({ client, type, card }: { client: PlatformClient; type: "module" | "place"; card: (list: CommunityNpcList) => ReactNode }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"popular" | "new">("popular");
  const what = type === "place" ? "places" : "modules";
  const [length, setLength] = useState<ModuleLength | "">("");
  const [kind, setKind] = useState<PlaceKind | "">("");
  const [noAi, setNoAi] = useState(false);
  const [hideMature, setHideMature] = useState(false);
  const [items, setItems] = useState<CommunityNpcList[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = (offset: number) => client.listCommunityLists({ type, q: query.trim() || undefined, sort, length: length || undefined, kind: kind || undefined, ...(noAi ? { ai: "none" as const } : {}), ...(hideMature ? { mature: "hide" as const } : {}), limit: PAGE, offset });

  useEffect(() => {
    let live = true;
    // Typing settles before asking.
    const timer = window.setTimeout(async () => {
      const result = await fetchPage(0);
      if (!live) return;
      if (!result.ok) return setError(`Couldn't load ${what}. Try again in a moment.`);
      setError(null);
      setItems(result.data.items);
      setMore(result.data.items.length === PAGE);
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, query, sort, type, length, kind, noAi, hideMature]);

  const loadMore = async () => {
    const result = await fetchPage(items?.length ?? 0);
    if (!result.ok) return setError("Couldn't load more.");
    setItems((prev) => [...(prev ?? []), ...result.data.items]);
    setMore(result.data.items.length === PAGE);
  };

  return (
    <>
      <div className="bestiary-filters">
        <input type="search" value={query} placeholder={`Search ${what} or authors`} aria-label={`Search ${what}`} onChange={(e) => setQuery(e.target.value)} />
        {type === "place" ? (
          <select aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value as PlaceKind | "")}>
            <option value="">Any kind</option>
            {PLACE_KINDS.map((k) => <option key={k} value={k}>{PLACE_KIND_LABEL[k]}</option>)}
          </select>
        ) : (
          <select aria-label="Length" value={length} onChange={(e) => setLength(e.target.value as ModuleLength | "")}>
            <option value="">Any length</option>
            {MODULE_LENGTHS.map((l) => <option key={l} value={l}>{MODULE_LENGTH_LABEL[l]}</option>)}
          </select>
        )}
        <select aria-label="AI content" value={noAi ? "none" : ""} onChange={(e) => setNoAi(e.target.value === "none")}>
          <option value="">With or without AI</option>
          <option value="none">Made without AI</option>
        </select>
        <select aria-label="Mature content" value={hideMature ? "hide" : ""} onChange={(e) => setHideMature(e.target.value === "hide")}>
          <option value="">Mature included</option>
          <option value="hide">Hide mature</option>
        </select>
        <select aria-label="Order" value={sort} onChange={(e) => setSort(e.target.value as "popular" | "new")}>
          <option value="popular">Most followed first</option>
          <option value="new">Newest first</option>
        </select>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {items === null ? (
        <p className="muted">Loading…</p>
      ) : items.length ? (
        <div className="module-cards">{items.map(card)}</div>
      ) : (
        <p className="muted">{query.trim() || length || kind || noAi || hideMature ? `No ${what} match that search.` : `No one has shared a ${type} yet.`}</p>
      )}
      {more ? <p><button type="button" className="ghost" onClick={() => void loadMore()}>Load more</button></p> : null}
    </>
  );
}
