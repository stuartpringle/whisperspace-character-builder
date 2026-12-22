// The party: the stash everyone shares (gear as the VTT's loot items, so Owlbear's Loot tab can move
// it to and from loot piles), credits, the ship, and who changed what. Any member changes it; each
// change is merged on the server, so people at the same table don't overwrite each other.
import { useMemo, useState } from "react";
import {
  CAMPAIGN_LIMITS,
  emptyCampaignParty,
  partyItemText,
  withCampaignPartyChange,
  type Campaign,
  type CampaignParty,
  type CampaignPartyChange,
} from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { readCsrfCookie } from "../platform/characterApi";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { partyCatalog } from "./partyCatalog";

const failText: Record<string, string> = {
  not_enough_credits: "The party doesn't have that many credits.",
  party_full: `The stash holds up to ${CAMPAIGN_LIMITS.partyItems} things.`,
  item_not_found: "That's no longer in the stash (someone took it).",
};

export function CampaignPartySection({ app, campaign, onParty }: { app: BuilderApp; campaign: Campaign; onParty: (party: CampaignParty) => void }) {
  const { platformClient: client } = app;
  const party = campaign.state.party ?? emptyCampaignParty();
  const [busy, setBusy] = useState(false);
  const catalog = useMemo(() => partyCatalog(app.shopGearData, app.homebrew.items), [app.shopGearData, app.homebrew.items]);
  const byLabel = useMemo(() => new Map(catalog.map((e) => [e.label.toLowerCase(), e])), [catalog]);
  const [adding, setAdding] = useState("");
  const [addCount, setAddCount] = useState(1);
  const [credits, setCredits] = useState("");
  const [showHistory, setShowHistory] = useState(false);

  const change = async (c: CampaignPartyChange) => {
    // Shown at once; the server's answer replaces it.
    const preview = withCampaignPartyChange(party, c);
    if (!preview) return void alertDialog({ title: "Couldn't do that", message: failText.not_enough_credits });
    onParty(preview);
    setBusy(true);
    const r = await client.changeCampaignParty(campaign.id, c, readCsrfCookie());
    setBusy(false);
    if (r.ok) return onParty(r.data.party), true;
    onParty(party);
    await alertDialog({ title: "Couldn't do that", message: failText[r.error] ?? r.message ?? "The change didn't save; try again." });
    return false;
  };

  const add = async () => {
    const name = adding.trim();
    if (!name) return;
    const found = byLabel.get(name.toLowerCase());
    const quantity = Math.max(1, Math.min(999, Math.trunc(addCount) || 1));
    const item = found ? { ...found.item } : { kind: "gear" as const, name };
    // Weapons and armour are one each (like loot piles); gear stacks.
    const items = item.kind === "gear" ? [{ ...item, ...(quantity > 1 ? { quantity } : {}) }] : Array.from({ length: Math.min(quantity, 20) }, () => ({ ...item }));
    if (await change({ op: "add", items })) {
      setAdding("");
      setAddCount(1);
    }
  };
  const moveCredits = async (sign: 1 | -1) => {
    const n = Math.trunc(Number(credits.replace(/[^\d]/g, "")));
    if (!n) return;
    if (await change({ op: "credits", add: sign * n })) setCredits("");
  };
  const editShip = async () => {
    let name = party.ship?.name ?? "";
    let notes = party.ship?.notes ?? "";
    const ok = await confirmDialog({
      title: party.ship ? "The ship" : "Name the ship",
      message: (
        <div className="stack">
          <label className="field">
            <span>Name</span>
            <input defaultValue={name} maxLength={120} autoFocus onChange={(e) => (name = e.target.value)} />
          </label>
          <label className="field">
            <span>Notes</span>
            <textarea defaultValue={notes} maxLength={CAMPAIGN_LIMITS.text} rows={4} placeholder="Class, what's wrong with her, where she's docked." onChange={(e) => (notes = e.target.value)} />
          </label>
        </div>
      ),
      confirmLabel: "Save",
    });
    if (ok && name.trim()) await change({ op: "ship", ship: { name: name.trim(), ...(notes.trim() ? { notes: notes.trim() } : {}) } });
  };

  return (
    <div className="stack campaign-party">
      <div className="inline wrap campaign-party-credits">
        <strong className="campaign-credits">{party.credits.toLocaleString()} cr</strong>
        <input inputMode="numeric" value={credits} placeholder="Credits" aria-label="Credits to put in or take out" style={{ maxWidth: 120 }} onChange={(e) => setCredits(e.target.value)} />
        <button type="button" className="ghost small" disabled={busy || !credits.trim()} onClick={() => void moveCredits(1)}>Put in</button>
        <button type="button" className="ghost small" disabled={busy || !credits.trim()} onClick={() => void moveCredits(-1)}>Take out</button>
      </div>

      {party.items.length ? (
        <ul className="campaign-list campaign-stash">
          {party.items.map((item) => (
            <li key={item.id} className="inline wrap">
              <span>
                <strong>{item.name}</strong>
                {item.homebrew ? <small className="muted"> homebrew</small> : !item.ref ? <small className="muted"> custom</small> : null}
                {item.ammo !== undefined ? <small className="muted"> · ammo {item.ammo}</small> : null}
                {item.durability !== undefined ? <small className="muted"> · durability {item.durability}</small> : null}
              </span>
              {item.kind === "gear" ? (
                <span className="inline">
                  <button type="button" className="ghost icon-button" aria-label={`One fewer ${item.name}`} disabled={busy} onClick={() => void change({ op: "quantity", itemId: item.id, quantity: (item.quantity ?? 1) - 1 })}>−</button>
                  <span aria-label="How many">{item.quantity ?? 1}</span>
                  <button type="button" className="ghost icon-button" aria-label={`One more ${item.name}`} disabled={busy || (item.quantity ?? 1) >= 999} onClick={() => void change({ op: "quantity", itemId: item.id, quantity: (item.quantity ?? 1) + 1 })}>+</button>
                </span>
              ) : null}
              <button
                type="button"
                className="ghost small"
                style={{ marginLeft: "auto" }}
                disabled={busy}
                onClick={async () => {
                  if (await confirmDialog({ title: `Take ${partyItemText(item)} out of the stash?`, message: "It's gone from the stash; note it on your sheet (in Owlbear, the GM can move stash items to a loot pile for you to claim).", confirmLabel: "Take it out" })) {
                    await change({ op: "quantity", itemId: item.id, quantity: 0 });
                  }
                }}
              >
                Take out
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">The stash is empty.</p>
      )}

      <form
        className="inline wrap"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input list={`stash-catalog-${campaign.id}`} value={adding} maxLength={200} placeholder="Gear from the catalogue, or anything" aria-label="Put in the stash" style={{ minWidth: 260, flex: 1 }} onChange={(e) => setAdding(e.target.value)} />
        <datalist id={`stash-catalog-${campaign.id}`}>
          {catalog.map((e) => <option key={`${e.group}:${e.label}`} value={e.label}>{e.group}</option>)}
        </datalist>
        <input type="number" min={1} max={999} value={addCount} aria-label="How many" style={{ width: 70, flex: "0 0 70px" }} onChange={(e) => setAddCount(Number(e.target.value))} />
        <button type="submit" className="small" disabled={busy || !adding.trim() || party.items.length >= CAMPAIGN_LIMITS.partyItems}>Put in the stash</button>
      </form>
      {adding.trim() && !byLabel.has(adding.trim().toLowerCase()) ? <small className="muted">Not in the catalogue: it goes in as custom gear.</small> : null}

      <div className="card-inset campaign-ship">
        {party.ship ? (
          <>
            <div className="inline wrap">
              <span className="muted">Ship</span> <strong>{party.ship.name}</strong>
              <button type="button" className="ghost small" disabled={busy} onClick={() => void editShip()}>Edit</button>
            </div>
            {party.ship.notes ? <p className="pre-wrap">{party.ship.notes}</p> : null}
          </>
        ) : (
          <div className="inline wrap">
            <span className="muted">No ship yet.</span>
            <button type="button" className="ghost small" disabled={busy} onClick={() => void editShip()}>Name the ship</button>
          </div>
        )}
      </div>

      {party.history.length ? (
        <div>
          <button type="button" className="link-button" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}>
            {showHistory ? "▾" : "▸"} Recent changes
          </button>
          {showHistory ? (
            <ul className="campaign-list campaign-party-history">
              {[...party.history].reverse().map((h, i) => (
                <li key={`${h.at}-${i}`}>
                  <small className="muted">{new Date(h.at).toLocaleString()}</small> {h.by} {h.text}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
