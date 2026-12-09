import { useState, useSyncExternalStore } from "react";
import { setDisplayName } from "../platform/characterApi";
import { Modal } from "./Modal";

// Choosing the public display name that shared content is credited to (never the email).
// chooseDisplayName() can be called from anywhere (e.g. when sharing needs a name first);
// <DisplayNameHost />, mounted once in main.tsx, draws the dialog. The app listens with
// onDisplayNameChanged() to update the signed-in user.

type Request = { id: number; current: string | null; reason?: string; resolve: (name: string | null) => void };

let nextId = 1;
let request: Request | null = null;
const listeners = new Set<() => void>();
const changeListeners = new Set<(name: string) => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Opens the dialog; resolves to the saved name, or null if cancelled. */
export function chooseDisplayName(options: { current?: string | null; reason?: string } = {}): Promise<string | null> {
  request?.resolve(null);
  return new Promise((resolve) => {
    request = { id: nextId++, current: options.current ?? null, reason: options.reason, resolve };
    emit();
  });
}

/** Called with the new name whenever one is saved. */
export function onDisplayNameChanged(listener: (name: string) => void): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

function settle(name: string | null) {
  const done = request;
  request = null;
  emit();
  if (name) changeListeners.forEach((listener) => listener(name));
  done?.resolve(name);
}

const ERRORS: Record<string, string> = {
  display_name_taken: "Someone already uses that name.",
  display_name_reserved: "That name is reserved. Try another.",
  rate_limited: "Too many name changes today. Try again tomorrow.",
  unauthenticated: "Please log in first.",
};

export function DisplayNameHost() {
  const current = useSyncExternalStore(subscribe, () => request);
  if (!current) return null;
  return <DisplayNameDialog key={current.id} request={current} />;
}

function DisplayNameDialog({ request: r }: { request: Request }) {
  const [name, setName] = useState(r.current ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError("");
    const result = await setDisplayName(name);
    setBusy(false);
    if ("displayName" in result) return settle(result.displayName);
    setError(ERRORS[result.error] ?? result.message ?? "Couldn't save that name. Try again.");
  };
  return (
    <Modal title={r.current ? "Change display name" : "Choose a display name"} onClose={() => settle(null)} cardClassName="dialog-card" titleAs="h3">
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {r.reason ? <p>{r.reason}</p> : null}
        <p className="muted">
          Shared NPCs and lists are credited to this name. Your email is never shown. 3 to 24 letters or numbers;
          spaces, dots, dashes, underscores and apostrophes are fine between them.
        </p>
        <div>
          <label htmlFor="display-name-input">Display name</label>
          <input id="display-name-input" value={name} maxLength={24} autoComplete="nickname" data-autofocus onChange={(e) => setName(e.target.value)} />
        </div>
        {error ? <p className="npc-error" role="alert">{error}</p> : null}
        <div className="inline wrap dialog-actions">
          <button type="button" className="ghost" onClick={() => settle(null)}>Cancel</button>
          <button type="submit" className="primary" disabled={busy || name.trim().length < 3}>{busy ? "Saving…" : "Save name"}</button>
        </div>
      </form>
    </Modal>
  );
}
