// Stripe's own script, loaded only on the page where someone pays (Stripe asks that it always come from them).
// Its version goes with STRIPE_VERSION in rules-api purchases.php.
const SCRIPT = "https://js.stripe.com/endive/stripe.js";

export type EmbeddedCheckout = { mount: (el: HTMLElement) => void; destroy: () => void };
type StripeJs = { createEmbeddedCheckoutPage: (options: { fetchClientSecret: () => Promise<string>; onComplete: () => void }) => Promise<EmbeddedCheckout> };

let loading: Promise<(key: string) => StripeJs> | null = null;

/** Rejects when it can't be loaded (offline, or something blocks it); asking again tries again. */
export function loadStripe(key: string): Promise<StripeJs> {
  loading ??= new Promise<(key: string) => StripeJs>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    const failed = () => {
      loading = null;
      script.remove();
      reject(new Error("Stripe's script didn't load"));
    };
    script.onload = () => {
      const stripe = (window as unknown as { Stripe?: (key: string) => StripeJs }).Stripe;
      if (stripe) resolve(stripe);
      else failed();
    };
    script.onerror = failed;
    document.head.append(script);
  });
  return loading.then((stripe) => stripe(key));
}
