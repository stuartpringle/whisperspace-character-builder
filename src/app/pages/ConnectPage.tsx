import { useState } from "react";
import { useDocumentTitle } from "../../ui/useDocumentTitle";
import { PageShell } from "../chrome/PageShell";
import { PageHeader } from "../../ui/PageHeader";
import { Section } from "../../ui/Section";
import { readCsrfCookie } from "../../platform/characterApi";
import { OWLBEAR_PATH } from "../paths";
import type { BuilderApp } from "../useBuilderApp";

// /connect?code=ABCD-EFGH: confirming Owlbear's "Sign in" (the session link, rules-api
// session-link.php). Owlbear opens this page with the code it shows; confirming gives that Owlbear
// its own session, so it works in browsers that keep the builder's cookie from it.

export function ConnectPage({ app }: { app: BuilderApp }) {
  const { user, sessionChecked, platformClient, setAuthDialogOpen, setAuthPostLoginAction, navigate } = app;
  useDocumentTitle("Connect Owlbear");
  const code = new URLSearchParams(window.location.search).get("code")?.trim().toUpperCase() ?? "";
  const [state, setState] = useState<{ step: "ask" | "busy" | "done" } | { step: "failed"; message: string }>({ step: "ask" });

  const connect = async () => {
    setState({ step: "busy" });
    const result = await platformClient.approveSessionLink(code, readCsrfCookie());
    if (result.ok) return setState({ step: "done" });
    setState({ step: "failed", message: result.message ?? (result.status === 404 ? "That code has expired or was already used. Press Sign in in Owlbear again for a new one." : "Couldn't connect. Try again.") });
  };
  const logIn = () => {
    setAuthPostLoginAction("none");
    setAuthDialogOpen(true);
  };

  let body;
  if (!code) {
    body = (
      <p>
        This page confirms signing in from Owlbear Rodeo. In Owlbear, press <strong>Sign in</strong> in the Whisperspace window: it opens this page with a code.{" "}
        <a href={OWLBEAR_PATH} onClick={(e) => { e.preventDefault(); navigate(OWLBEAR_PATH); }}>How to play in Owlbear</a>
      </p>
    );
  } else if (!sessionChecked) {
    body = <p className="muted">Checking your account…</p>;
  } else if (!user) {
    body = (
      <>
        <p>Log in (or sign up) to connect Owlbear to your Whisperspace account. You'll come back here.</p>
        <p><button type="button" className="primary" onClick={logIn}>Log in</button></p>
      </>
    );
  } else if (state.step === "done") {
    body = (
      <p className="success" role="status">
        Connected. Go back to Owlbear: Whisperspace is signed in as {user.email} there. You can close this tab.
      </p>
    );
  } else {
    body = (
      <>
        <p>
          Connect Owlbear Rodeo to <strong>{user.email}</strong>? Your characters, NPCs, lists and homebrew will be available there.
        </p>
        <p className="connect-code" aria-label="Code">{code}</p>
        <p className="muted">Check this is the code Whisperspace shows in Owlbear. Only connect if you just pressed Sign in there yourself.</p>
        {state.step === "failed" ? <p className="error">{state.message}</p> : null}
        <p className="inline">
          <button type="button" className="primary" disabled={state.step === "busy"} onClick={() => void connect()}>
            {state.step === "busy" ? "Connecting…" : "Connect"}
          </button>
        </p>
      </>
    );
  }

  return (
    <PageShell app={app}>
      <PageHeader title="Connect Owlbear" />
      <Section title="Sign in from Owlbear Rodeo">{body}</Section>
    </PageShell>
  );
}
