import { useEffect, useState } from "react";
import { resendEmailConfirmation, verifyEmail } from "../../platform/characterApi";
import { alertDialog } from "../../ui/dialogs";
import type { BuilderApp } from "../useBuilderApp";

const VERIFY_PARAM = "verify";
const DISMISS_KEY = "ws_email_confirm_dismissed";
// The emailed link works once: handle it once per page load (effects can run twice).
let verifyHandled = false;

/**
 * Email confirmation: follows the emailed link (?verify=<token>), and reminds a signed-in account
 * whose address isn't confirmed yet, with a way to send the link again.
 */
export function EmailConfirmBanner({ app }: { app: BuilderApp }) {
  const { user, refreshSession } = app;
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(DISMISS_KEY) === "1");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");

  useEffect(() => {
    const url = new URL(window.location.href);
    const token = url.searchParams.get(VERIFY_PARAM);
    if (!token || verifyHandled) return;
    verifyHandled = true;
    url.searchParams.delete(VERIFY_PARAM);
    window.history.replaceState(window.history.state, "", url);
    void verifyEmail(token).then(async (result) => {
      if (result.error) {
        await alertDialog({
          title: "That link didn't work",
          message: 'It may be old or already used. Log in and choose "Email me a link" in the reminder to get a new one.',
        });
        return;
      }
      await refreshSession();
      await alertDialog({ title: "Email confirmed", message: "Thanks! Your address is confirmed." });
    });
  }, [refreshSession]);

  if (!user || user.emailVerified !== false || dismissed) return null;

  const resend = async () => {
    setState("sending");
    const result = await resendEmailConfirmation();
    if (result.error === "already_verified") {
      await refreshSession();
      return;
    }
    setState(result.error ? "failed" : "sent");
  };

  return (
    <div className="email-confirm-banner" role="note">
      <span>
        <strong>Confirm your email</strong> ({user.email}) so the account stays yours.
        {state === "sent" ? " Link sent: check your inbox." : state === "failed" ? " Couldn't send it just now; try again later." : ""}
      </span>
      <span className="inline">
        <button type="button" className="ghost" disabled={state === "sending" || state === "sent"} onClick={() => void resend()}>
          {state === "sending" ? "Sending…" : "Email me a link"}
        </button>
        <button
          type="button"
          className="ghost icon-button"
          aria-label="Hide this reminder"
          onClick={() => {
            sessionStorage.setItem(DISMISS_KEY, "1");
            setDismissed(true);
          }}
        >
          ×
        </button>
      </span>
    </div>
  );
}
