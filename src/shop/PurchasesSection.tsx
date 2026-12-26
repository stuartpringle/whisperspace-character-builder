import { useEffect, useState } from "react";
import { priceText, type PlatformClient, type Purchase, type Shop } from "@whisperspace/sdk/platform-client";
import { MODULES_PATH, buyPath } from "../app/paths";
import { AppLink } from "../ui/AppLink";
import { Section } from "../ui/Section";
import { SUPPORTER } from "./BuyPage";

/** Settings: the supporter unlock, and what you've bought. Nothing while there's nothing to buy or show. */
export function PurchasesSection({ client, navigate }: { client: PlatformClient; navigate: (href: string) => unknown }) {
  const [shop, setShop] = useState<Shop | null>(null);
  useEffect(() => {
    void client.getShop().then((r) => r.ok && setShop(r.data));
  }, [client]);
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
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}
