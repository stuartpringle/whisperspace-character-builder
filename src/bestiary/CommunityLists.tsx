import { MODULES_PATH } from "../app/paths";
import { useEffect, useState } from "react";
import type { CommunityNpcList } from "@whisperspace/sdk/platform-client";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";
import { alertDialog } from "../ui/dialogs";
import { listContentsText } from "./NpcLists";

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

export function CommunityListsView({
  client,
  signedIn,
  onOpen,
  onFollowChanged,
  onRequestLogin,
}: {
  client: PlatformClient;
  signedIn: boolean;
  onOpen: (id: string) => void;
  onFollowChanged: () => void;
  onRequestLogin: () => void;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"popular" | "new">("popular");
  const [items, setItems] = useState<CommunityNpcList[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    // A short pause while typing, so each key doesn't start a search.
    const timer = window.setTimeout(async () => {
      const result = await client.listCommunityLists({ q: query.trim() || undefined, sort });
      if (!active) return;
      if (result.ok) {
        setItems(result.data.items);
        setError("");
      } else {
        setError(describeNpcError(result));
      }
    }, query ? 250 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [client, query, sort]);

  const follow = async (list: CommunityNpcList) => {
    if (!signedIn) return onRequestLogin();
    const updated = await toggleFollow(client, list);
    if (!updated) return;
    setItems((prev) => prev?.map((l) => (l.id === updated.id ? updated : l)) ?? prev);
    onFollowChanged();
  };

  return (
    <div className="community-lists">
      <div className="bestiary-filters">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search lists or authors" aria-label="Search lists or authors" />
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as "popular" | "new")}>
          <option value="popular">Most followed</option>
          <option value="new">Newest</option>
        </select>
      </div>
      {error ? <p className="npc-error">{error}</p> : null}
      {items === null && !error ? <p className="muted">Loading…</p> : null}
      {items?.length === 0 ? (
        <p className="muted bestiary-empty">
          {query.trim() ? "No public lists match that search." : "No one has shared a list yet. Share one of yours from its ⋯ menu."}
        </p>
      ) : null}
      <ul className="community-list-grid">
        {items?.map((list) => (
          <li key={list.id} className="community-list-card">
            <button type="button" className="community-list-open" onClick={() => (list.isModule ? window.location.assign(`${MODULES_PATH}/${encodeURIComponent(list.id)}`) : onOpen(list.id))}>
              <strong>{list.name}{list.isModule ? <span className="tag-chip"> Module{list.latestVersion ? ` v${list.latestVersion.label}` : ""}</span> : null}</strong>
              <span className="muted">{listByline(list)}</span>
              {list.description ? <span className="community-list-description">{list.description}</span> : null}
            </button>
            {list.owned ? (
              <span className="tag-chip">Yours</span>
            ) : (
              <button type="button" className={list.following ? "ghost" : "primary"} aria-pressed={list.following}
                aria-label={`${list.following ? "Following" : "Follow"} ${list.name}`} onClick={() => void follow(list)}>
                {list.following ? "Following ✓" : "Follow"}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
