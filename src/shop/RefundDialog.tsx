import { useState } from "react";
import { priceText, type PlatformClient, type Purchase } from "@whisperspace/sdk/platform-client";
import { describeNpcError } from "../bestiary/client";
import { readCsrfCookie } from "../platform/characterApi";
import { Modal } from "../ui/Modal";

/** Where to write about a purchase, and for a refund the button can't give (whisperspace.com/refunds). */
export const SUPPORT_ADDRESS = "support@whisperspace.com";

/** Your money back for something you bought: what you lose, then done. No reason needed. */
export function RefundDialog({ client, purchase: p, onClose, onRefunded }: { client: PlatformClient; purchase: Purchase; onClose: () => void; onRefunded: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const amount = priceText(p.amount, p.currency);
  const refund = async () => {
    setBusy(true);
    setError(null);
    const r = await client.refundPurchase(p.id, note.trim(), readCsrfCookie());
    setBusy(false);
    if (!r.ok) return setError(describeNpcError(r));
    setDone(true);
    onRefunded();
  };
  return (
    <Modal title={done ? "Refunded" : `Refund ${p.title}?`} onClose={onClose} cardClassName="dialog-card" titleAs="h3" closeDisabled={busy}>
      {done ? (
        <div className="stack">
          <p role="status">Your {amount} is on its way back to the way you paid. Banks usually take 5 to 10 business days to show it.</p>
          <div className="inline wrap dialog-actions"><button type="button" className="primary" data-autofocus onClick={onClose}>Done</button></div>
        </div>
      ) : (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void refund(); }}>
          <p>You get all {amount} back. You can do this once for each thing you buy.</p>
          <p>
            {p.item === "supporter"
              ? "Your account goes back to the free limits. Nothing you've made is deleted: if you have more than 10 characters you keep them all, but can't add another until you're under 10."
              : "The module closes for you, and in the campaigns you run."}
          </p>
          <div>
            <label htmlFor="refund-note">What went wrong? <span className="muted">(optional: it helps us do better)</span></label>
            <textarea id="refund-note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <div className="inline wrap dialog-actions">
            <button type="button" className="ghost" disabled={busy} onClick={onClose}>Keep it</button>
            <button type="submit" className="ghost danger" disabled={busy}>{busy ? "Refunding…" : `Refund ${amount}`}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
