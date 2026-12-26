import { useCallback, useEffect, useState } from "react";
import { priceText, type PlatformClient, type Purchase, type Shop } from "@whisperspace/sdk/platform-client";
import { MODULES_PATH, buyPath } from "../app/paths";
import { AppLink } from "../ui/AppLink";
import { Section } from "../ui/Section";
import { SUPPORTER } from "./BuyPage";
import { RefundDialog, SUPPORT_ADDRESS } from "./RefundDialog";

/** Settings: the supporter unlock, and what you've bought, with a refund for 14 days. Nothing while there's nothing to buy or show. */
export function PurchasesSection({ client, navigate, onRefunded }: { client: PlatformClient; navigate: (href: string) => unknown; onRefunded: () => void }) {
  const [shop, setShop] = useState<Shop | null>(null);
  const [refunding, setRefunding] = useState<Purchase | null>(null);
  const load = useCallback(() => void client.getShop().then((r) => r.ok && setShop(r.data)), [client]);
  useEffect(load, [load]);
  if (!shop || (shop.mode === null && !shop.items.length && !shop.supporter.have)) return null;
  const { supporter, items } = shop;
  const line = (p: Purchase) => [priceText(p.amount, p.currency), new Date(p.paidAt ?? p.createdAt).toLocaleDateString(), p.status === "refunded" ? "refunded" : "", p.test ? "a test" : ""].filter(Boolean).join(" · ");
  return (
    <Section title="Purchases" description="You pay once for things here; there are no subscriptions.">
      {supporter.have ? (
        <p>You're a Whisperspace supporter: your higher limits are on.</p>
      ) : shop.mode ? (
        <p>Whisperspace supporters can save more characters, and get more seats in their campaigns and more room for files. <AppLink href={buyPath(SUPPORTER)} navigate={navigate}>Become a supporter</AppLink></p>
      ) : null}
      {items.length ? (
        <ul className="module-versions">
          {items.map((p) => (
            <li key={p.id}>
              <strong>{p.listId && p.status === "paid" ? <AppLink href={`${MODULES_PATH}/${encodeURIComponent(p.listId)}`} navigate={navigate}>{p.title}</AppLink> : p.title}</strong> <small className="muted">{line(p)}</small>
              {p.refundUntil ? <> <button type="button" className="link-button" aria-label={`Refund ${p.title}`} onClick={() => setRefunding(p)}>Refund</button> <small className="muted">until {new Date(p.refundUntil).toLocaleDateString()}</small></> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {items.length ? <p className="muted">Something wrong with a purchase? Write to <a href={`mailto:${SUPPORT_ADDRESS}`}>{SUPPORT_ADDRESS}</a>. <a href="https://whisperspace.com/refunds">How refunds work</a></p> : null}
      {refunding ? <RefundDialog client={client} purchase={refunding} onClose={() => setRefunding(null)} onRefunded={() => { load(); onRefunded(); }} /> : null}
    </Section>
  );
}
