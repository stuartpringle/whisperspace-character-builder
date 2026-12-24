import { BESTIARY_PATH } from "../app/paths";
import { modulePath } from "../modules/ModuleCard";
import { useEffect, useState } from "react";
import type { CommunityNpcList } from "@whisperspace/sdk/platform-client";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";
import { alertDialog } from "../ui/dialogs";
import { listContentsText } from "./NpcLists";
import { LoadError } from "../ui/LoadError";
import { Menu } from "../ui/Menu";
import { plainClick } from "../ui/AppLink";
import { moderationItems } from "../ui/reportDialog";

// Community lists: public NPC lists shared by other players and GMs (a faction's roster, an
// encounter set). Following one shows its NPCs under "Following" as the author keeps them.

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "by Sela · 12 NPCs · 3 homebrew · 3 followers" */
export function listByline(list: Pick<CommunityNpcList, "author" | "count" | "homebrewCount" | "followers">): string {
  return [list.author ? `by ${list.author}` : null, listContentsText(list), plural(list.followers, "follower")].filter(Boolean).join(" · ");
}

/** Follow or unfollow; returns the updated list, or null after telling the user what went wrong. */
export async function toggleFollow(client: PlatformClient, list: Pick<CommunityNpcList, "id" | "following">): Promise<CommunityNpcList | null> {
  const result = list.following ? await client.unfollowList(list.id, csrfToken()) : await client.followList(list.id, csrfToken());
  if (result.ok) return result.data.list;
  await alertDialog({ title: "Something went wrong", message: describeNpcError(result) });
  return null;
}

const PAGE = 24;

export function CommunityListsView({
  client,
  user,
  onOpen,
  onOpenModule,
  onFollowChanged,
  onRequestLogin,
}: {
  client: PlatformClient;
  user: { isAdmin?: boolean } | null;
  onOpen: (id: string) => void;
  /** Modules open on the Modules page. */
  onOpenModule: (id: string) => void;
  onFollowChanged: () => void;
  onRequestLogin: () => void;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"popular" | "new">("popular");
  const [noAi, setNoAi] = useState(false);
  const [hideMature, setHideMature] = useState(false);
  const [items, setItems] = useState<CommunityNpcList[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const fetchPage = (offset: number) =>
    client.listCommunityLists({ q: query.trim() || undefined, sort, ...(noAi ? { ai: "none" as const } : {}), ...(hideMature ? { mature: "hide" as const } : {}), limit: PAGE, offset });

  useEffect(() => {
    let active = true;
    // A short pause while typing, so each key doesn't start a search.
    const timer = window.setTimeout(async () => {
      const result = await fetchPage(0);
      if (!active) return;
      if (result.ok) {
        setItems(result.data.items);
        setMore(result.data.items.length === PAGE);
        setError("");
      } else {
        setError(describeNpcError(result));
      }
    }, query ? 250 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, query, sort, noAi, hideMature, attempt]);

  const loadMore = async () => {
    const result = await fetchPage(items?.length ?? 0);
    if (!result.ok) return setError("Couldn't load more.");
    setItems((prev) => [...(prev ?? []), ...result.data.items]);
    setMore(result.data.items.length === PAGE);
  };

  const follow = async (list: CommunityNpcList) => {
    if (!user) return onRequestLogin();
    const updated = await toggleFollow(client, list);
    if (!updated) return;
    setItems((prev) => prev?.map((l) => (l.id === updated.id ? updated : l)) ?? prev);
    onFollowChanged();
  };
  const filtered = Boolean(query.trim() || noAi || hideMature);

  return (
    <div className="community-lists">
      <div className="bestiary-filters">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search lists or authors" aria-label="Search lists or authors" />
        <select aria-label="AI content" value={noAi ? "none" : ""} onChange={(e) => setNoAi(e.target.value === "none")}>
          <option value="">With or without AI</option>
          <option value="none">Modules made without AI</option>
        </select>
        <select aria-label="Mature content" value={hideMature ? "hide" : ""} onChange={(e) => setHideMature(e.target.value === "hide")}>
          <option value="">Mature included</option>
          <option value="hide">Hide mature</option>
        </select>
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as "popular" | "new")}>
          <option value="popular">Most followed</option>
          <option value="new">Newest</option>
        </select>
      </div>
      {error ? <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /> : null}
      {items === null && !error ? <p className="muted">Loading…</p> : null}
      {items?.length === 0 ? (
        <p className="muted bestiary-empty">
          {filtered ? "No public lists match that search." : "No one has shared a list yet. Share one of yours from its ⋯ menu."}
        </p>
      ) : null}
      <ul className="community-list-grid">
        {items?.map((list) => (
          <li key={list.id} className="community-list-card">
            <a
              className="community-list-open"
              href={list.isModule || list.isPlace ? modulePath(list) : `${BESTIARY_PATH}?list=${encodeURIComponent(list.id)}`}
              onClick={(e) => {
                if (!plainClick(e)) return;
                e.preventDefault();
                if (list.isModule || list.isPlace) onOpenModule(modulePath(list));
                else onOpen(list.id);
              }}
            >
              <strong>{list.name}{list.isModule || list.isPlace ? <span className="tag-chip"> {list.isPlace ? "Place" : "Module"}{list.latestVersion ? ` v${list.latestVersion.label}` : ""}</span> : null}</strong>
              <span className="muted">{listByline(list)}</span>
              {list.description ? <span className="community-list-description">{list.description}</span> : null}
            </a>
            {list.owned ? (
              <span className="tag-chip">Yours</span>
            ) : (
              <span className="inline">
                <button type="button" className={list.following ? "ghost" : "primary"} aria-pressed={list.following}
                  aria-label={`${list.following ? "Following" : "Follow"} ${list.name}`} onClick={() => void follow(list)}>
                  {list.following ? "Following ✓" : "Follow"}
                </button>
                <Menu
                  label="⋯"
                  ariaLabel={`More for ${list.name}`}
                  buttonClassName="ghost icon-button"
                  align="end"
                  items={moderationItems({ client, type: "list", id: list.id, name: list.name }, user, () => setItems((prev) => prev?.filter((l) => l.id !== list.id) ?? prev), onRequestLogin)}
                />
              </span>
            )}
          </li>
        ))}
      </ul>
      {more ? <p><button type="button" className="ghost" onClick={() => void loadMore()}>Load more</button></p> : null}
    </div>
  );
}
