import { useEffect, useState } from "react";
import type { IntegrationToken, PlatformClient } from "@whisperspace/sdk/platform-client";
import { csrfToken, describeNpcError } from "../../bestiary/client";
import { confirmDialog } from "../../ui/dialogs";

// Settings → Connections: keys that let another app (The Transcribinator, a Discord
// session-notes bot) read your bestiary and add NPCs to it. A key is shown once, when it's made.

const DEFAULT_NAME = "The Transcribinator";

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "never";

export function ConnectionsSection({ client }: { client: PlatformClient }) {
  const [items, setItems] = useState<IntegrationToken[] | null>(null);
  const [name, setName] = useState(DEFAULT_NAME);
  const [created, setCreated] = useState<{ token: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = async () => {
    const result = await client.listIntegrationTokens();
    if (result.ok) setItems(result.data.items);
    else setError(describeNpcError(result));
  };
  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  const create = async () => {
    setBusy(true);
    setError("");
    const result = await client.createIntegrationToken(name.trim() || DEFAULT_NAME, csrfToken());
    setBusy(false);
    if (!result.ok) {
      setError(result.error === "too_many_tokens" ? "You have 20 connections already: revoke one you no longer use." : describeNpcError(result));
      return;
    }
    setCreated({ token: result.data.token, name: result.data.item.name });
    setCopied(false);
    setName(DEFAULT_NAME);
    void refresh();
  };

  const revoke = async (item: IntegrationToken) => {
    const ok = await confirmDialog({
      title: `Revoke "${item.name}"?`,
      message: "Anything using this key loses access to your bestiary straight away. You can make a new one later.",
      confirmLabel: "Revoke",
      danger: true,
    });
    if (!ok) return;
    const result = await client.revokeIntegrationToken(item.id, csrfToken());
    if (!result.ok) return setError(describeNpcError(result));
    void refresh();
  };

  const copy = async () => {
    if (!created) return;
    await navigator.clipboard.writeText(created.token);
    setCopied(true);
  };

  return (
    <section className="card cut-corner-padded stack connections">
      <h3>Connections</h3>
      <p className="muted">
        Let The Transcribinator (the Discord session-notes bot) read your bestiary and add NPCs to it: it spells
        your NPCs' names right in transcripts, links them in session notes, and can start a stat block for a new
        NPC. Make a key here and paste it into your campaign's settings there. Revoke it any time.
      </p>

      {created ? (
        <div className="connection-new" role="status">
          <p>
            <strong>Key for "{created.name}".</strong> Copy it now: it won't be shown again.
          </p>
          <div className="inline wrap connection-key-row">
            <code className="connection-key">{created.token}</code>
            <button type="button" className="primary" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button>
          </div>
          <button type="button" className="ghost" onClick={() => setCreated(null)}>I've saved it</button>
        </div>
      ) : (
        <form className="inline wrap connection-create" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <div className="connection-name">
            <label htmlFor="connection-name">Name</label>
            <input id="connection-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </div>
          <button type="submit" className="primary" disabled={busy}>{busy ? "Creating…" : "Create key"}</button>
        </form>
      )}

      {error && <p className="npc-error">{error}</p>}

      {items === null ? (
        <p className="muted">Loading…</p>
      ) : items.length ? (
        <ul className="connection-list">
          {items.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.name}</strong>
                <p className="muted">Created {formatDate(item.createdAt)} · Last used {formatDate(item.lastUsedAt)}</p>
              </div>
              <button type="button" className="ghost danger" onClick={() => void revoke(item)}>Revoke</button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No connections yet.</p>
      )}
    </section>
  );
}
