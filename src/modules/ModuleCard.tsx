// A module or a place on a page of them: its cover, what it is, its blurb.
import type { MouseEvent } from "react";
import { isPlaceList, moduleFacts, updatedLine, type CommunityNpcList, type NpcList } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { MODULES_PATH, PLACES_PATH } from "../app/paths";
import { plainClick } from "../ui/AppLink";

/** The page a module or place opens on. */
export const modulePath = (list: Parameters<typeof isPlaceList>[0] & { id: string }) => `${isPlaceList(list) ? PLACES_PATH : MODULES_PATH}/${encodeURIComponent(list.id)}`;

export function ModuleCard({ list, byline, navigate }: { list: NpcList | CommunityNpcList; byline: string; navigate: BuilderApp["navigate"] }) {
  // Browsing gives a card (the details without sections) instead of the module.
  const details = list.module ?? ("card" in list ? list.card : null);
  const href = modulePath(list);
  const updated = updatedLine(list);
  return (
    <a
      className="module-card"
      href={href}
      onClick={(e: MouseEvent) => {
        if (!plainClick(e)) return;
        e.preventDefault();
        void navigate(href);
      }}
    >
      {details?.cover ? <img src={details.cover} alt="" /> : <div className="module-card-cover-empty" aria-hidden="true" />}
      <div>
        <strong>{list.name}</strong>
        {"product" in list && list.product ? <span><span className="tag-chip">{list.product.have ? "You have it" : "owned" in list && list.owned ? "Locked: yours" : "price" in list.product && list.product.price ? "For sale" : "Locked"}</span></span> : null}
        <small className="muted">{[byline, details ? moduleFacts(details) : "", list.version ? `v${list.version.label}` : list.latestVersion ? `v${list.latestVersion.label}` : "Not published"].filter(Boolean).join(" · ")}</small>
        {updated ? <p className="module-updated">{updated}</p> : null}
        {details?.blurb ? <p>{details.blurb.length > 160 ? `${details.blurb.slice(0, 160)}…` : details.blurb}</p> : null}
      </div>
    </a>
  );
}

/** A page's own or followed ones as cards, or a line saying there are none. */
export function ModuleCards({ lists, byline, none, navigate }: { lists: Array<NpcList | CommunityNpcList>; byline: (list: NpcList | CommunityNpcList) => string; none: string; navigate: BuilderApp["navigate"] }) {
  return lists.length ? <div className="module-cards">{lists.map((l) => <ModuleCard key={l.id} list={l} byline={byline(l)} navigate={navigate} />)}</div> : <p className="muted">{none}</p>;
}
export const ownByline = (l: NpcList | CommunityNpcList) => (l.visibility === "public" ? "Public" : "Private");
export const authorByline = (l: NpcList | CommunityNpcList) => ("author" in l && l.author ? `By ${l.author}` : "");
