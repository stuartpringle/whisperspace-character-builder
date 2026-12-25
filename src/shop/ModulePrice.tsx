// What a locked module costs, for its owner: a price in each currency, what it's sold, and suggestions for pricing.
import { useState } from "react";
import { MODULE_LENGTHS, MODULE_LENGTH_LABEL, PRICE_SUGGESTIONS, priceText, priceToReceive, receivedFromSale, type Currency, type ModuleAccess, type ModuleLength, type Price } from "@whisperspace/sdk/platform-client";
import { AppLink } from "../ui/AppLink";
import { buyPath } from "../app/paths";

const LABEL: Record<Currency, string> = { usd: "US dollars", cad: "Canadian dollars" };
const typed = (cents: number | undefined) => (cents === undefined ? "" : String(cents / 100));
/** "15" or "15.50" in cents; null when it isn't a price. */
const cents = (text: string) => (/^\d{1,3}(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : null);
const dollars = (n: number) => `$${n / 100}`;

export function ModulePrice({ access, listId, length, busy, onSave, navigate }: { access: ModuleAccess; listId: string; length?: ModuleLength; busy: boolean; onSave: (price: Price | null) => Promise<boolean>; navigate: (href: string) => unknown }) {
  const price = access.product?.price ?? null;
  const [text, setText] = useState<Record<Currency, string>>({ usd: typed(price?.usd), cad: typed(price?.cad) });
  const usd = cents(text.usd);
  const cad = cents(text.cad);
  const [want, setWant] = useState("");
  const [wantIn, setWantIn] = useState<Currency>("cad");
  const wanted = cents(want);
  const suggested = wanted ? priceToReceive(wanted, wantIn) : null;
  const good = usd !== null && cad !== null && Math.min(usd, cad) >= 100 && Math.max(usd, cad) <= 50000;
  const changed = usd !== (price?.usd ?? null) || cad !== (price?.cad ?? null);
  return (
    <>
      <h3>Price</h3>
      <p className="muted">{price ? "On sale, on its own page and under Find modules." : "Not for sale: people get it from you or with a code. Give it a price to sell it."}</p>
      <form className="inline wrap" onSubmit={(e) => { e.preventDefault(); if (good && changed) void onSave({ usd: usd!, cad: cad! }); }}>
        {(["usd", "cad"] as const).map((c) => (
          <div key={c} className="price-field">
            <label htmlFor={`price-${c}`}>{LABEL[c]}</label>
            <input id={`price-${c}`} inputMode="decimal" value={text[c]} maxLength={6} placeholder="0" onChange={(e) => setText((now) => ({ ...now, [c]: e.target.value }))} />
          </div>
        ))}
        <button type="submit" disabled={busy || !good || !changed}>{price ? "Change the price" : "Put it on sale"}</button>
        {price ? <button type="button" className="ghost" disabled={busy} onClick={() => void onSave(null).then((ok) => ok && setText({ usd: "", cad: "" }))}>Stop selling it</button> : null}
        {price ? <AppLink href={buyPath(listId)} navigate={navigate}>See its buying page</AppLink> : null}
      </form>
      {(text.usd || text.cad) && !good ? <p className="muted">Both prices, from $1 to $500.</p> : null}
      {good ? (
        <p className="muted">
          Buyers pay exactly this, tax included. After tax and fees you'd get about {priceText(receivedFromSale(cad!, "cad", 0.13), "cad")} from a sale in Ontario, {priceText(receivedFromSale(usd!, "usd", 0), "usd")} where there's no sales tax and {priceText(receivedFromSale(usd!, "usd", 0.2), "usd")} in the UK.
        </p>
      ) : null}
      <form className="inline wrap price-want" onSubmit={(e) => { e.preventDefault(); if (suggested) setText({ usd: typed(suggested.usd), cad: typed(suggested.cad) }); }}>
        <div className="price-field">
          <label htmlFor="price-want">What I want to receive</label>
          <input id="price-want" inputMode="decimal" value={want} maxLength={6} placeholder="0" onChange={(e) => setWant(e.target.value)} />
        </div>
        <div className="price-field">
          <label htmlFor="price-want-in">In</label>
          <select id="price-want-in" value={wantIn} onChange={(e) => setWantIn(e.target.value as Currency)}>
            <option value="cad">{LABEL.cad}</option>
            <option value="usd">{LABEL.usd}</option>
          </select>
        </div>
        <button type="submit" className="ghost" disabled={!suggested || Math.max(suggested.usd, suggested.cad) > 50000}>{suggested ? `Use ${dollars(suggested.usd)} US and ${dollars(suggested.cad)} Canadian` : "Work out the prices"}</button>
      </form>
      <details className="price-suggestions">
        <summary>Suggestions for pricing</summary>
        <p>Price the evenings of play rather than the pages. By length, a place to start:</p>
        <table>
          <thead><tr><th>Length</th><th>US</th><th>Canadian</th><th>Usually (US)</th><th /></tr></thead>
          <tbody>
            {MODULE_LENGTHS.map((l) => {
              const { start, from, to } = PRICE_SUGGESTIONS[l];
              return (
                <tr key={l} aria-current={l === length || undefined}>
                  <td>{MODULE_LENGTH_LABEL[l]}{l === length ? <small className="muted"> (this one)</small> : null}</td>
                  <td>{dollars(start.usd)}</td>
                  <td>{dollars(start.cad)}</td>
                  <td>{dollars(from)} to {dollars(to)}</td>
                  <td><button type="button" className="ghost small" aria-label={`Use the prices for ${MODULE_LENGTH_LABEL[l]}`} onClick={() => setText({ usd: typed(start.usd), cad: typed(start.cad) })}>Use these</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <ul>
          <li><strong>Higher in the range:</strong> battle maps, commissioned art, a laid-out PDF, handouts, NPCs and gear ready for the tabletop.</li>
          <li><strong>Lower:</strong> mostly text, few maps, art used elsewhere.</li>
          <li><strong>Under $4 US,</strong> card fees take a large share: consider giving a short one away instead.</li>
          <li><strong>Tax comes out of the price:</strong> where there's sales tax it's taken from what the buyer pays (13% in Ontario, around 20% in much of Europe). "What I want to receive" allows for a usual amount.</li>
          <li>One price covers everything: PDF, maps, Owlbear, Foundry and the GM's whole table.</li>
        </ul>
      </details>
      {access.sales.length ? (
        <p>{access.sales.map((s) => `${s.test ? "Tests: " : ""}${s.count} sold, ${priceText(s.amount, s.currency)}`).join(" · ")} <span className="muted">as paid, before tax and fees come out</span></p>
      ) : null}
    </>
  );
}
