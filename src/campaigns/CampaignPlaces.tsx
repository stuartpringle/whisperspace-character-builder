// Where a campaign is set: its modules' places, ones the GM adds, and what those are inside. The GM shows a
// place to the players when the crew gets there: they see its description, and the lore and shops its author
// lets players read. Its shops and lore can be copied into the campaign, to change and to run at the table.
import { useEffect, useState } from "react";
import { PLACE_KIND_LABEL, isPlaceList, shopSummary, type Campaign, type CampaignMerchant, type CampaignPlace } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { PLACES_PATH } from "../app/paths";
import { LoreText } from "../lore/LoreText";
import { MerchantsView } from "./CampaignMerchants";

/** What the GM changed: shown to players, or added to (taken out of) the campaign. */
export type PlaceChange = { listId: string; shown?: boolean; added?: boolean };

export function CampaignPlacesEditor({ app, campaign, merchants, onChange, onAddMerchant }: { app: BuilderApp; campaign: Campaign; /** The campaign's own shops, as being edited. */ merchants: CampaignMerchant[]; onChange: (change: PlaceChange) => void; onAddMerchant: (merchant: CampaignMerchant) => void }) {
  const places = campaign.places ?? [];
  const [choices, setChoices] = useState<Array<{ id: string; name: string }>>([]);
  useEffect(() => {
    void app.platformClient.listNpcLists().then((r) => {
      if (r.ok) setChoices([...r.data.items, ...(r.data.following ?? [])].filter(isPlaceList).map((l) => ({ id: l.id, name: l.name })));
    });
  }, [app.platformClient]);
  const have = new Set(places.map((p) => p.listId));
  const free = choices.filter((c) => !have.has(c.id));
  return (
    <div className="stack">
      {places.map((p) => (
        <div key={p.listId} className="card-inset campaign-place">
          <div className="inline wrap">
            <a href={`${PLACES_PATH}/${encodeURIComponent(p.listId)}`} target="_blank" rel="noopener"><strong>{p.name}</strong></a>
            <small className="muted">{[placeFacts(p), p.from ? `from ${p.from}` : ""].filter(Boolean).join(" · ")}</small>
            <span className="inline" style={{ marginLeft: "auto" }}>
              <label className="inline-check" title="Players see its description, and the lore and shops its author lets players read">
                <input type="checkbox" checked={p.shown} aria-label={`${p.name}: shown to players`} onChange={(e) => onChange({ listId: p.listId, shown: e.target.checked })} /> Shown
              </label>
              {p.added ? <button type="button" className="ghost icon-button" aria-label={`Take ${p.name} out`} title="Take it out of the campaign" onClick={() => onChange({ listId: p.listId, added: false, shown: false })}>×</button> : null}
            </span>
          </div>
          {p.place.about ? <LoreText text={p.place.about} className="pre-wrap muted" /> : null}
          {(p.place.merchants ?? []).map((m) => (
            <div key={m.id} className="inline wrap">
              <span className="tag-chip">Shop</span> {m.name} {shopSummary(m.shop) ? <small className="muted">{shopSummary(m.shop)}</small> : null}
              {merchants.some((x) => x.name === m.name) ? null : <button type="button" className="ghost small" title="A copy of your own: change its stock and open it at the table" onClick={() => onAddMerchant(m)}>Add to your merchants</button>}
            </div>
          ))}
        </div>
      ))}
      {free.length ? (
        <select className="place-add" value="" aria-label="Add a place" onChange={(e) => e.target.value && onChange({ listId: e.target.value, added: true })}>
          <option value="">+ Add a place you have or follow…</option>
          {free.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      ) : places.length ? null : (
        <p className="muted">None yet. Make or follow one on the Places page, or run a module that's set in one.</p>
      )}
    </div>
  );
}

const placeFacts = (p: CampaignPlace) => `${PLACE_KIND_LABEL[p.place.kind]}${p.place.parentName ? ` in ${p.place.parentName}` : ""}`;

/** The places the players have been shown. */
export function CampaignPlacesView({ places }: { places: CampaignPlace[] }) {
  return (
    <ul className="campaign-list">
      {places.map((p) => (
        <li key={p.listId}>
          <strong>{p.name}</strong> <small className="muted">{placeFacts(p)}</small>
          {p.cover ? <img className="module-cover" src={p.cover} alt="" /> : null}
          {p.place.about ?? p.blurb ? <LoreText text={p.place.about ?? p.blurb ?? ""} className="pre-wrap" /> : null}
          {p.place.merchants?.length ? <MerchantsView merchants={p.place.merchants} /> : null}
        </li>
      ))}
    </ul>
  );
}
