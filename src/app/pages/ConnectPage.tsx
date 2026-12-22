import { useEffect, useState } from "react";
import { SESSION_LINK_HANDOFF, type PlatformClient, type SessionLinkCheck } from "@whisperspace/sdk/platform-client";
import { useDocumentTitle } from "../../ui/useDocumentTitle";
import { PageShell } from "../chrome/PageShell";
import { PageHeader } from "../../ui/PageHeader";
import { Section } from "../../ui/Section";
import { readCsrfCookie } from "../../platform/characterApi";
import { OWLBEAR_PATH } from "../paths";
import type { BuilderApp } from "../useBuilderApp";

// /connect: confirming "Sign in" from Owlbear or a Foundry server (the session link, rules-api
// session-link.php). Confirming gives that table its own session, so it works where the builder's
// cookie can't reach. The page shows where the code was made (POST /auth/link/check) first. The extension that opened this tab hands over its code (SESSION_LINK_HANDOFF);
// opened any other way, the person types the code Owlbear shows. Never from the address: a link
// with a code in it would connect whoever sent it to the account of whoever opened it.

/** The code the Owlbear extension that opened this tab sends, or "" until (unless) it does. */
function useHandedOverCode(): string {
  const [code, setCode] = useState("");
  useEffect(() => {
    const opener = window.opener as Window | null;
    if (!opener) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== opener || !SESSION_LINK_HANDOFF.extensionOrigins.includes(e.origin)) return;
      const data = e.data as { type?: unknown; code?: unknown } | null;
      if (data?.type === SESSION_LINK_HANDOFF.code && typeof data.code === "string") setCode(data.code.trim().toUpperCase());
    };
    window.addEventListener("message", onMessage);
    // "ready" carries nothing secret; the extension may still be starting the link, so ask a few times.
    let tries = 0;
    const ask = () => {
      try {
        opener.postMessage({ type: SESSION_LINK_HANDOFF.ready }, "*");
      } catch {
        // The opener went away.
      }
    };
    ask();
    const timer = window.setInterval(() => (++tries >= 10 ? window.clearInterval(timer) : ask()), 1000);
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearInterval(timer);
    };
  }, []);
  return code;
}

/** Where a whole code's link was started, or null until one is typed (and for a bad code, why). */
function useCodeSource(code: string, platformClient: PlatformClient, signedIn: boolean): SessionLinkCheck | null {
  const [check, setCheck] = useState<SessionLinkCheck | null>(null);
  const whole = code.replace(/[^A-Z0-9]/g, "").length === 8;
  useEffect(() => {
    setCheck(null);
    if (!whole || !signedIn) return;
    let live = true;
    void platformClient.checkSessionLink(code, readCsrfCookie()).then((r) => live && setCheck(r)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [code, whole, signedIn, platformClient]);
  return check;
}

const APP_NAME = { owlbear: "Owlbear", foundry: "Foundry" } as const;

/** "Owlbear Rodeo", "a Foundry VTT server at http://…", "a page at https://…". */
function sourceText(check: Extract<SessionLinkCheck, { ok: true }>): string {
  if (check.app === "owlbear") return "Owlbear Rodeo";
  if (check.app === "foundry") return `a Foundry VTT server at ${check.origin ?? "an unknown address"}`;
  return check.origin ? `a page at ${check.origin}` : "somewhere that didn't say where it is";
}

export function ConnectPage({ app }: { app: BuilderApp }) {
  const { user, sessionChecked, platformClient, setAuthDialogOpen, setAuthPostLoginAction, navigate } = app;
  useDocumentTitle("Connect Owlbear or Foundry");
  const handedOver = useHandedOverCode();
  const [typed, setTyped] = useState("");
  const code = handedOver || typed.trim().toUpperCase();
  const source = useCodeSource(code, platformClient, !!user);
  const known = source?.ok ? source : null;
  const place = known && known.app !== "other" ? APP_NAME[known.app] : "your table";
  const [state, setState] = useState<{ step: "ask" | "busy" | "done" } | { step: "failed"; message: string }>({ step: "ask" });

  const connect = async () => {
    setState({ step: "busy" });
    const result = await platformClient.approveSessionLink(code, readCsrfCookie());
    if (!result.ok && result.status === 404 && !handedOver) {
      return setState({ step: "failed", message: "That code doesn't match one waiting to connect. Check it, or press Sign in again for a new one." });
    }
    if (result.ok) return setState({ step: "done" });
    setState({ step: "failed", message: result.message ?? (result.status === 404 ? "That code has expired or was already used. Press Sign in again for a new one." : "Couldn't connect. Try again.") });
  };
  const logIn = () => {
    setAuthPostLoginAction("none");
    setAuthDialogOpen(true);
  };

  let body;
  if (!sessionChecked) {
    body = <p className="muted">Checking your account…</p>;
  } else if (!user) {
    body = (
      <>
        <p>Log in (or sign up) to connect Owlbear or Foundry to your Whisperspace account. You'll come back here.</p>
        <p><button type="button" className="primary" onClick={logIn}>Log in</button></p>
      </>
    );
  } else if (state.step === "done") {
    body = (
      <p className="success" role="status">
        Connected. Go back to {place}: Whisperspace is signed in as {user.email} there. You can close this tab.
      </p>
    );
  } else {
    body = (
      <>
        <p>
          Connect {known ? sourceText(known) : "your virtual tabletop"} to <strong>{user.email}</strong>? Your characters, NPCs, lists and homebrew will be available there.
        </p>
        {handedOver ? (
          <>
            <p className="connect-code" aria-label="Code">{handedOver}</p>
            <p className="muted">Check this is the code Whisperspace shows in Owlbear. Only connect if you just pressed Sign in there yourself.</p>
          </>
        ) : (
          <>
            <p>
              In Owlbear or Foundry, press <strong>Sign in</strong> in Whisperspace, then type the code it shows. Never use a code someone else gave you: it would connect their table to your account.{" "}
              <a href={OWLBEAR_PATH} onClick={(e) => { e.preventDefault(); navigate(OWLBEAR_PATH); }}>How to play in Owlbear</a>
            </p>
            <p>
              <label>
                Code shown there
                <input
                  type="text"
                  className="connect-code-input"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && code) void connect(); }}
                  placeholder="ABCD-EFGH"
                  maxLength={12}
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus
                />
              </label>
            </p>
          </>
        )}
        {known ? (
          <p className="connect-source">
            This code is from <strong>{sourceText(known)}</strong>. Only connect if that's yours and you just pressed Sign in there.
          </p>
        ) : null}
        {source && !source.ok && source.status === 404 && state.step !== "failed" ? (
          <p className="error">That code doesn't match one waiting to connect. Check it, or press Sign in again for a new one.</p>
        ) : null}
        {state.step === "failed" ? <p className="error">{state.message}</p> : null}
        <p className="inline">
          <button type="button" className="primary" disabled={state.step === "busy" || !code} onClick={() => void connect()}>
            {state.step === "busy" ? "Connecting…" : "Connect"}
          </button>
        </p>
      </>
    );
  }

  return (
    <PageShell app={app}>
      <PageHeader title="Connect Owlbear or Foundry" />
      <Section title="Sign in from your virtual tabletop">{body}</Section>
    </PageShell>
  );
}
