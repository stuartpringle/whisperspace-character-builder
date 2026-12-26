import { useCallback, useEffect, useRef, useState } from "react";
import { priceText, type CommunityNpcList, type Currency, type Price, type Purchase, type Shop } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { MODULES_PATH, REDEEM_PATH, buyPath } from "../app/paths";
import { PageShell } from "../app/chrome/PageShell";
import { describeNpcError } from "../bestiary/client";
import { readCsrfCookie } from "../platform/characterApi";
import { AppLink } from "../ui/AppLink";
import { LoadError } from "../ui/LoadError";
import { PageHeader } from "../ui/PageHeader";
import { Section } from "../ui/Section";
import { useDocumentTitle } from "../ui/useDocumentTitle";
import { loadStripe, type EmbeddedCheckout } from "./stripe";

// /buy/:moduleId and /buy/supporter: what it is and costs, then Stripe's payment form on this page (rules-api purchases.php).
// ?purchase= is where Stripe sends people back to, when their way of paying took them elsewhere (a bank's check).

export const SUPPORTER = "supporter";
const inAddress = () => ({ what: decodeURIComponent(window.location.pathname.split("/")[2] ?? ""), purchase: new URLSearchParams(window.location.search).get("purchase") });

export function BuyPage({ app }: { app: BuilderApp }) {
  const { user, sessionChecked, platformClient: client, setAuthDialogOpen, setAuthPostLoginAction, refreshSession, navigate } = app;
  const [{ what, purchase: returned }] = useState(inAddress);
  const supporter = what === SUPPORTER;
  const [shop, setShop] = useState<Shop | null>(null);
  const [list, setList] = useState<CommunityNpcList | null>(null);
  const [failed, setFailed] = useState(false);
  const [currency, setCurrency] = useState<Currency | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState<{ purchase: Purchase; clientSecret: string; key: string } | null>(null);
  /** Paid, or at least sent: what we know of it. */
  const [done, setDone] = useState<Purchase | null>(null);
  const title = supporter ? "Whisperspace supporter" : list?.name ?? "";
  useDocumentTitle(title ? `Buy ${title}` : "Buy");

  const userId = user?.id;
  const load = useCallback(async () => {
    if (!sessionChecked) return;
    setFailed(false);
    const [s, l] = await Promise.all([client.getShop(), supporter ? null : client.getCommunityList(what)]);
    if (!s.ok || (l && !l.ok)) return setFailed(true);
    setShop(s.data);
    setCurrency((now) => now ?? s.data.currency);
    if (l?.ok) setList(l.data.list);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, sessionChecked, supporter, what, userId]);
  useEffect(() => void load(), [load]);

  const onPage = useRef(true);
  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
    };
  }, []);
  /** Stripe took the payment; ask our side until it knows: often at first, then less, for as long as the page is open. */
  const settle = useCallback(async (id: string) => {
    for (let tries = 0; onPage.current; tries++) {
      const r = await client.getPurchase(id);
      if (!onPage.current) return;
      if (r.ok) {
        setDone(r.data.purchase);
        if (r.data.purchase.status !== "open") {
          void refreshSession(); // a supporter's limits come with the account
          return void load();
        }
      }
      await new Promise((resolve) => setTimeout(resolve, tries < 6 ? 1500 : tries < 20 ? 6000 : 60000));
    }
  }, [client, load]);
  useEffect(() => {
    if (!returned || !userId) return;
    window.history.replaceState(window.history.state, "", buyPath(what));
    void settle(returned);
  }, [returned, userId, settle, what]);

  const price: Price | undefined = supporter ? shop?.supporter.price : list?.product?.price;
  const have = supporter ? !!shop?.supporter.have : !!list?.product?.have;
  const buy = async () => {
    if (!user) {
      setAuthPostLoginAction("none");
      return setAuthDialogOpen(true);
    }
    if (!shop?.publishableKey || !currency) return;
    setBusy(true);
    setError(null);
    const r = await client.startPurchase({ ...(supporter ? { item: "supporter" as const } : { item: "module" as const, listId: what }), currency }, readCsrfCookie());
    setBusy(false);
    if (r.ok) return setPaying({ purchase: r.data.purchase, clientSecret: r.data.clientSecret, key: shop.publishableKey });
    setError(describeNpcError(r));
    if (r.error === "already_have") void load();
  };
  const paid = useCallback(() => {
    if (!paying) return;
    setDone(paying.purchase);
    setPaying(null);
    void settle(paying.purchase.id);
  }, [paying, settle]);
  const noForm = useCallback(() => {
    setPaying(null);
    setError("The payment form didn't load. Something in your browser may be blocking Stripe (js.stripe.com): allow it, then try again. Nothing was charged.");
  }, []);

  let body;
  if (failed) body = <LoadError message="Couldn't load this." onRetry={() => void load()} />;
  else if (!shop || !currency || (!supporter && !list)) body = <p className="muted">Loading…</p>;
  else if (done?.status === "paid" || (have && !paying)) {
    body = (
      <>
        <p className="success" role="status">
          {done?.status === "paid" ? "Thank you! " : ""}
          {supporter ? "You're a Whisperspace supporter: your higher limits are on." : done?.status === "paid" ? "It's yours: all of it, and its updates. It's with your modules, and in Owlbear and Foundry when you're signed in there." : "You have this module."}
        </p>
        {done?.status === "paid" ? <p className="muted">Your receipt comes by email from Link, the part of Stripe that sells it for us.</p> : null}
        {supporter ? null : <p><AppLink className="button" href={`${MODULES_PATH}/${encodeURIComponent(what)}`} navigate={navigate}>Open it</AppLink></p>}
      </>
    );
  } else if (done?.status === "open") {
    body = <p role="status">Your payment is on its way. It can take a minute (longer for some ways of paying): it opens here by itself once it arrives, even if you close this page.</p>;
  } else if (!price) {
    body = <p>{supporter || shop.mode === null ? "Nothing is for sale yet." : "This module isn't for sale."}{supporter ? null : <> <AppLink href={REDEEM_PATH} navigate={navigate}>Got a code for it?</AppLink></>}</p>;
  } else if (paying) {
    body = (
      <>
        <StripeForm key={paying.purchase.id} clientSecret={paying.clientSecret} publishableKey={paying.key} onPaid={paid} onFailed={noForm} />
        <p><button type="button" className="ghost" onClick={() => setPaying(null)}>Back</button></p>
      </>
    );
  } else {
    body = (
      <>
        {supporter ? (
          <ul>
            <li>Up to 30 characters saved to your account, instead of 10.</li>
            <li>Up to 48 seats in each campaign you run, instead of 12.</li>
            <li>2 GB for your modules' files instead of 200 MB, and PDFs up to 300 MB.</li>
            <li>You help pay for the art and the servers.</li>
          </ul>
        ) : (
          <>
            {list?.module?.cover ? <img className="module-cover" src={list.module.cover} alt="" /> : null}
            {list?.module?.blurb ? <p>{list.module.blurb}</p> : null}
            <p className="muted">The PDF if it has one, its maps, everything in the builder, Owlbear and Foundry, and its updates. Your players don't need to buy it.</p>
          </>
        )}
        <p className="buy-price">
          <strong>{priceText(price[currency], currency)}</strong> <span className="muted">once, tax included</span>
        </p>
        <p className="muted">Full refund within 14 days, no questions asked: <a href="https://whisperspace.com/refunds">how refunds work</a>. Sold through Link, part of Stripe. By buying you agree to our <a href="https://whisperspace.com/terms">terms</a>.</p>
        <p className="inline wrap">
          <button type="button" className="primary" disabled={busy} onClick={() => void buy()}>{busy ? "Opening the payment form…" : user ? "Buy it" : "Log in or sign up to buy it"}</button>
          <button type="button" className="link-button" onClick={() => setCurrency(currency === "usd" ? "cad" : "usd")}>Pay in {currency === "usd" ? "Canadian" : "US"} dollars ({priceText(price[currency === "usd" ? "cad" : "usd"], currency === "usd" ? "cad" : "usd")})</button>
        </p>
      </>
    );
  }

  return (
    <PageShell app={app}>
      <PageHeader title={title || "Buy"} subtitle={list?.author ? `By ${list.author}` : undefined} />
      {shop?.mode === "test" ? <p className="notice">Test mode: only admins see this, and no money moves. Pay with card 4242 4242 4242 4242, any future date and any CVC.</p> : null}
      {shop?.mode === "live" && shop.adminsOnly ? <p className="notice">Only admins can buy for now, but this is real: your card is charged.</p> : null}
      <Section title={paying ? "Pay" : supporter ? "One payment, no subscription" : "Buy this module"}>
        {body}
        {error ? <p className="error" role="alert">{error}</p> : null}
      </Section>
    </PageShell>
  );
}

/** Stripe's form, in a frame of theirs: card details go to them and never touch this page. */
function StripeForm({ clientSecret, publishableKey, onPaid, onFailed }: { clientSecret: string; publishableKey: string; onPaid: () => void; onFailed: () => void }) {
  const box = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  const done = useRef({ onPaid, onFailed });
  done.current = { onPaid, onFailed };
  useEffect(() => {
    let live = true;
    let form: EmbeddedCheckout | null = null;
    void loadStripe(publishableKey)
      .then((stripe) => (live ? stripe.createEmbeddedCheckoutPage({ fetchClientSecret: async () => clientSecret, onComplete: () => done.current.onPaid() }) : null))
      .then((made) => {
        if (!made) return;
        if (!live || !box.current) return made.destroy();
        form = made;
        made.mount(box.current);
        setReady(true);
      })
      .catch(() => live && done.current.onFailed());
    return () => {
      live = false;
      form?.destroy();
    };
  }, [clientSecret, publishableKey]);
  return (
    <>
      {ready ? null : <p className="muted">Loading the payment form…</p>}
      <div ref={box} className="buy-form" />
    </>
  );
}
