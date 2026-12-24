// Merchants: named shops the GM sets up ahead (prices, what's for sale) and opens in Owlbear's Loot
// tab Shop when the crew walks in. A curated stock offers only those items; "Roll stock" picks some
// at random, cheaper gear more often. Shown ones: players see the name, notes and prices.
import { useMemo, useState } from "react";
import {
  CAMPAIGN_LIMITS,
  DEFAULT_SHOP,
  SHOP_CATEGORIES,
  SHOP_CATEGORY_LABEL,
  SHOP_MODE_LABEL,
  SHOP_MODES,
  SHOP_PRESETS,
  SHOP_PRESET_IDS,
  SHOP_STOCK_MAX,
  applyShopPreset,
  newCampaignItemId,
  randomShopStock,
  shopPresetOf,
  shopSummary,
  type CampaignMerchant,
  type ShopMode,
  type ShopPresetId,
  type ShopSettings,
} from "@whisperspace/sdk/platform-client";
import { MoveButtons, moveItem } from "../ui/MoveButtons";
import { LoreText } from "../lore/LoreText";
import { shopCatalog, type PartyCatalogEntry } from "./partyCatalog";

export function MerchantsEditor({ merchants, catalog, onChange }: { merchants: CampaignMerchant[]; catalog: PartyCatalogEntry[]; onChange: (m: CampaignMerchant[]) => void }) {
  const patch = (id: string, p: Partial<CampaignMerchant>) => onChange(merchants.map((m) => (m.id === id ? { ...m, ...p } : m)));
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="stack">
      {merchants.map((m, i) => (
        <div key={m.id} className="campaign-row card-inset">
          <div className="story-row">
            <input value={m.name} maxLength={120} aria-label="Merchant" onChange={(e) => patch(m.id, { name: e.target.value })} />
            <MoveButtons label={m.name} index={i} count={merchants.length} onMove={(to) => onChange(moveItem(merchants, i, to))} />
            <label className="inline-check" title="Players see its name, notes and prices">
              <input type="checkbox" checked={m.shown} onChange={(e) => patch(m.id, { shown: e.target.checked })} /> Shown
            </label>
            <button type="button" className="ghost icon-button" aria-label={`Remove ${m.name}`} onClick={() => onChange(merchants.filter((x) => x.id !== m.id))}>×</button>
          </div>
          <textarea value={m.notes ?? ""} maxLength={CAMPAIGN_LIMITS.text} rows={2} placeholder="Who runs it, where, what they want" onChange={(e) => patch(m.id, { notes: e.target.value || undefined })} />
          <div className="inline wrap">
            <button type="button" className="link-button" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>
              {open === m.id ? "▾" : "▸"} Prices and stock
            </button>
            <small className="muted">{shopSummary(m.shop) || "List prices, everything for sale"}</small>
          </div>
          {open === m.id ? <ShopEditor shop={m.shop} catalog={catalog} onChange={(shop) => patch(m.id, { shop })} /> : null}
        </div>
      ))}
      <div>
        <button type="button" className="ghost" disabled={merchants.length >= CAMPAIGN_LIMITS.merchants} onClick={() => onChange([...merchants, { id: newCampaignItemId(), name: "New merchant", shop: { ...DEFAULT_SHOP, mode: "buy" }, shown: false }])}>
          Add a merchant
        </button>
      </div>
    </div>
  );
}

function ShopEditor({ shop, catalog, onChange }: { shop: ShopSettings; catalog: PartyCatalogEntry[]; onChange: (s: ShopSettings) => void }) {
  const preset = shopPresetOf(shop);
  const stock = shop.stock ?? [];
  const [adding, setAdding] = useState("");
  const [rollCount, setRollCount] = useState(12);
  const names = useMemo(() => [...new Set(catalog.map((e) => e.item.name))], [catalog]);
  const setStock = (next: string[]) => {
    const { stock: _old, ...rest } = shop;
    onChange(next.length ? { ...rest, stock: next.slice(0, SHOP_STOCK_MAX) } : rest);
  };
  const num = (raw: string, min: number, max: number) => Math.max(min, Math.min(max, Math.round(Number(raw) || 0)));
  return (
    <div className="stack campaign-shop">
      <div className="inline wrap">
        <label className="inline">
          <span>Wealth</span>
          <select value={preset ?? ""} onChange={(e) => e.target.value && onChange(applyShopPreset(shop, e.target.value as ShopPresetId))}>
            {preset ? null : <option value="">Set by hand</option>}
            {SHOP_PRESET_IDS.map((id) => <option key={id} value={id}>{SHOP_PRESETS[id].label}: {SHOP_PRESETS[id].hint}</option>)}
          </select>
        </label>
        <label className="inline">
          <span>Players</span>
          <select value={shop.mode} onChange={(e) => onChange({ ...shop, mode: e.target.value as ShopMode })}>
            {SHOP_MODES.map((m) => <option key={m} value={m}>{SHOP_MODE_LABEL[m]}</option>)}
          </select>
        </label>
      </div>
      <div className="inline wrap">
        <label className="inline">
          <span>Prices %</span>
          <input type="number" min={10} max={500} value={shop.pricePercent} style={{ width: 80 }} onChange={(e) => onChange({ ...shop, pricePercent: num(e.target.value, 10, 500) })} />
        </label>
        <label className="inline">
          <span>Buys back at %</span>
          <input type="number" min={0} max={100} value={shop.sellPercent} style={{ width: 80 }} onChange={(e) => onChange({ ...shop, sellPercent: num(e.target.value, 0, 100) })} />
        </label>
        <label className="inline">
          <span>Nothing over (cr, 0 = no limit)</span>
          <input type="number" min={0} max={1000000} value={shop.maxCost} style={{ width: 110 }} onChange={(e) => onChange({ ...shop, maxCost: num(e.target.value, 0, 1000000) })} />
        </label>
      </div>
      <div className="inline wrap">
        <span className="muted">Doesn't sell</span>
        {SHOP_CATEGORIES.map((c) => (
          <label key={c} className="inline-check">
            <input type="checkbox" checked={shop.hiddenCategories.includes(c)} onChange={(e) => onChange({ ...shop, hiddenCategories: e.target.checked ? [...shop.hiddenCategories, c] : shop.hiddenCategories.filter((x) => x !== c) })} />
            {SHOP_CATEGORY_LABEL[c]}
          </label>
        ))}
      </div>
      <div className="stack">
        <span>
          Stock <small className="muted">{stock.length ? `only these ${stock.length} (the rules above still apply)` : "everything the rules above allow"}</small>
        </span>
        {stock.length ? (
          <div className="inline wrap">
            {stock.map((n) => (
              <span key={n} className="tag-chip">
                {n} <button type="button" className="ghost icon-button" aria-label={`Remove ${n}`} onClick={() => setStock(stock.filter((x) => x !== n))}>×</button>
              </span>
            ))}
            <button type="button" className="ghost small" onClick={() => setStock([])}>Clear the stock</button>
          </div>
        ) : null}
        <form
          className="inline wrap"
          onSubmit={(e) => {
            e.preventDefault();
            const name = adding.trim();
            if (name && !stock.some((n) => n.toLowerCase() === name.toLowerCase())) setStock([...stock, name]);
            setAdding("");
          }}
        >
          <input list="merchant-stock-catalog" value={adding} maxLength={200} placeholder="Add an item by name" aria-label="Add to the stock" onChange={(e) => setAdding(e.target.value)} />
          <datalist id="merchant-stock-catalog">
            {names.map((n) => <option key={n} value={n} />)}
          </datalist>
          <button type="submit" className="ghost small" disabled={!adding.trim() || stock.length >= SHOP_STOCK_MAX}>Add</button>
          <span className="muted">or</span>
          <input type="number" min={1} max={SHOP_STOCK_MAX} value={rollCount} aria-label="How many to roll" style={{ width: 70, flex: "0 0 70px" }} onChange={(e) => setRollCount(num(e.target.value, 1, SHOP_STOCK_MAX))} />
          <button type="button" className="ghost small" disabled={!catalog.length} onClick={() => setStock(randomShopStock(shopCatalog(catalog), shop, rollCount))} title="Replaces the stock: a random pick of what the rules above allow, cheaper gear more often">
            Roll stock
          </button>
        </form>
      </div>
    </div>
  );
}

/** Merchants to read. `markHidden`: a GM is reading, so say which ones players can't see. */
export function MerchantsView({ merchants, markHidden = false }: { merchants: CampaignMerchant[]; markHidden?: boolean }) {
  if (!merchants.length) return <p className="muted">No merchants yet.</p>;
  return (
    <ul className="campaign-list">
      {merchants.map((m) => (
        <li key={m.id}>
          <strong>{m.name}</strong> {shopSummary(m.shop) ? <small className="muted">{shopSummary(m.shop)}</small> : null}{markHidden && !m.shown ? <span className="tag-chip"> GM only</span> : null}
          {m.notes ? <LoreText text={m.notes} className="pre-wrap muted" /> : null}
          {m.shop.stock?.length ? <p className="muted">Sells: {m.shop.stock.join(", ")}</p> : null}
        </li>
      ))}
    </ul>
  );
}
