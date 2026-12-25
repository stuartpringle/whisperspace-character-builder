import { useCallback, useEffect, useRef, useState } from "react";
import { redeemPath, type ModuleCodeCheck } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { MODULES_PATH, REDEEM_PATH } from "../app/paths";
import { PageShell } from "../app/chrome/PageShell";
import { describeNpcError } from "../bestiary/client";
import { readCsrfCookie } from "../platform/characterApi";
import { AppLink } from "../ui/AppLink";
import { PageHeader } from "../ui/PageHeader";
import { Section } from "../ui/Section";
import { useDocumentTitle } from "../ui/useDocumentTitle";

// /redeem: using a code for a module (rules-api product-codes.php). /redeem#CODE fills it in; after the # it stays
// in the browser. It says what the code opens first, account or not; adding it needs one.

const codeInAddress = () => {
  try {
    return decodeURIComponent(window.location.hash.slice(1)).slice(0, 40);
  } catch {
    return "";
  }
};

export function RedeemPage({ app }: { app: BuilderApp }) {
  const { user, sessionChecked, platformClient: client, setAuthDialogOpen, setAuthPostLoginAction, navigate } = app;
  useDocumentTitle("Use a code");
  const [code, setCode] = useState(codeInAddress);
  /** What a code opens, with that code: it's the one that's used, whatever is in the box by then. */
  const [found, setFound] = useState<(ModuleCodeCheck & { code: string }) | null>(null);
  /** The latest check: an earlier one's answer, or one for a code since changed, is dropped. */
  const asking = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  /** Pressed Add while logged out: carry on once they're in. */
  const [addAfterLogin, setAddAfterLogin] = useState(false);

  const check = useCallback(async (typed: string) => {
    const turn = ++asking.current;
    setBusy(true);
    setError(null);
    setFound(null);
    setAdded(false);
    const r = await client.checkModuleCode(typed);
    if (turn !== asking.current) return;
    setBusy(false);
    if (r.ok) setFound({ ...r.data, code: typed });
    else setError(r.error === "rate_limited" ? "That's a lot of codes. Try again in an hour." : describeNpcError(r));
  }, [client]);

  // A link's code looks itself up, once we know who's asking (they may have it already).
  useEffect(() => {
    const look = () => {
      const given = codeInAddress();
      if (!given || !sessionChecked) return;
      setCode(given);
      void check(given);
    };
    look();
    window.addEventListener("hashchange", look);
    return () => window.removeEventListener("hashchange", look);
  }, [check, sessionChecked]);

  const add = async () => {
    if (!found) return;
    if (!user) {
      // Logging in with Google leaves the page and comes back to this address: the code waits in it.
      window.history.replaceState(window.history.state, "", redeemPath(found.code));
      setAddAfterLogin(true);
      setAuthPostLoginAction("none");
      return setAuthDialogOpen(true);
    }
    setBusy(true);
    setError(null);
    const r = await client.redeemModuleCode(found.code, readCsrfCookie());
    setBusy(false);
    if (!r.ok) {
      // Logged in to an account that has it: say so, with the way to it.
      if (r.error === "already_have" || r.error === "own_list") setFound((now) => now && { ...now, yours: r.error === "own_list" ? "own" : "have" });
      return setError(describeNpcError(r));
    }
    // It's spent: a reload or a bookmark needn't try it again.
    window.history.replaceState(window.history.state, "", REDEEM_PATH);
    setFound({ ...r.data, code: found.code });
    setAdded(true);
  };
  const userId = user?.id;
  useEffect(() => {
    if (!userId || !addAfterLogin) return;
    setAddAfterLogin(false);
    void add();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, addAfterLogin]);

  const module = found?.module;
  return (
    <PageShell app={app}>
      <PageHeader title="Use a code" subtitle="A code from a shop, a backer reward or an author adds a module to your account." />
      <Section title="Your code">
        <form className="inline wrap" onSubmit={(e) => { e.preventDefault(); void check(code); }}>
          <input
            className="module-code-input"
            value={code}
            aria-label="Code"
            placeholder="XXXX-XXXX-XXXX-XXXX"
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              asking.current++;
              setBusy(false);
              setCode(e.target.value.toUpperCase());
              setFound(null);
              setError(null);
              setAdded(false);
            }}
          />
          <button type="submit" disabled={busy || !code.trim() || !!found}>{busy && !found ? "Checking…" : "Check it"}</button>
        </form>
        {error ? <p className="error" role="alert">{error}</p> : null}
      </Section>
      {module ? (
        <Section title={module.name} description={module.author ? `By ${module.author}` : undefined}>
          {module.cover ? <img className="module-cover" src={module.cover} alt="" /> : null}
          {module.blurb ? <p>{module.blurb}</p> : null}
          {added ? (
            <p className="success" role="status">It's yours: all of it, its updates, and your players see what you show them. It's with your modules, and in Owlbear and Foundry when you're signed in there.</p>
          ) : found.yours === "new" ? (
            <p className="muted">{user ? <>It's added to <strong>{user.email}</strong>. Your players don't need codes of their own.</> : "You need a free account to keep it in. Your players don't need codes of their own."}</p>
          ) : (
            <p>{found.yours === "own" ? "This is your own module." : "You already have this module."}</p>
          )}
          <p className="inline wrap">
            {found.yours === "new" ? (
              <button type="button" className="primary" disabled={busy} onClick={() => void add()}>{busy ? "Adding it…" : user ? "Add it to my modules" : "Log in or sign up to add it"}</button>
            ) : (
              <AppLink className="button" href={`${MODULES_PATH}/${encodeURIComponent(module.id)}`} navigate={navigate}>Open it</AppLink>
            )}
          </p>
        </Section>
      ) : null}
    </PageShell>
  );
}
