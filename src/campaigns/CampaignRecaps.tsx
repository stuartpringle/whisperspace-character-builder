// Session recaps from The Transcribinator (the Discord session-notes bot). They live there; this
// reads them live (GET /campaigns/:id/recaps) and links to its pages. A GM links one of their
// Transcribinator campaigns once their account is connected to it (Settings → Connections).
import { useCallback, useEffect, useState } from "react";
import type { Campaign, CampaignRecaps, CampaignTranscribinator, PlatformClient } from "@whisperspace/sdk/platform-client";
import { readCsrfCookie } from "../platform/characterApi";
import { AppLink } from "../ui/AppLink";
import { alertDialog } from "../ui/dialogs";
import { Section } from "../ui/Section";

const SHOWN_AT_FIRST = 5;

const formatDate = (date: string | null) => {
  if (!date) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T12:00:00` : date);
  return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString([], { dateStyle: "medium" });
};

export function CampaignRecapsSection({ client, campaign, navigate }: { client: PlatformClient; campaign: Campaign; navigate: (href: string) => unknown }) {
  const gm = campaign.role === "gm";
  const [recaps, setRecaps] = useState<CampaignRecaps | null>(null);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [picking, setPicking] = useState(false);
  const load = useCallback(async () => {
    const r = await client.getCampaignRecaps(campaign.id);
    setFailed(!r.ok);
    if (r.ok) setRecaps(r.data);
  }, [client, campaign.id]);
  useEffect(() => void load(), [load]);

  // Players see the section only once a GM has linked a campaign.
  if (!gm && !recaps?.linked) return null;
  const description = gm
    ? "Recaps from The Transcribinator, the Discord bot that writes up your sessions. They stay there; players in this campaign can read them here."
    : "What happened each session, from The Transcribinator.";

  let body;
  if (failed && !recaps) body = <p className="muted">Couldn't load the recaps. <button type="button" className="link-button" onClick={() => void load()}>Try again</button></p>;
  else if (!recaps) body = <p className="muted">Loading…</p>;
  else {
    const sessions = showAll ? recaps.sessions : recaps.sessions.slice(0, SHOWN_AT_FIRST);
    body = (
      <div className="stack">
        {recaps.linked && recaps.campaign ? (
          <p className="inline wrap">
            <span>
              From <strong>{recaps.campaign.name}</strong>
              {recaps.campaign.url ? <> · <a href={recaps.campaign.url} target="_blank" rel="noreferrer">All recaps on The Transcribinator ↗</a></> : null}
            </span>
            {gm && !picking ? <button type="button" className="ghost small" onClick={() => setPicking(true)}>Change</button> : null}
          </p>
        ) : gm && !picking ? (
          <div>
            <button type="button" className="ghost" onClick={() => setPicking(true)}>Link a Transcribinator campaign</button>
          </div>
        ) : null}
        {gm && picking ? (
          <TranscribinatorPicker
            client={client}
            campaign={campaign}
            navigate={navigate}
            onDone={() => {
              setPicking(false);
              void load();
            }}
          />
        ) : null}
        {recaps.status === "relink" ? (
          <p className="muted">
            {gm
              ? "The Transcribinator no longer lets us read this campaign's recaps. Link your Whisperspace account in its campaign settings again, then pick the campaign here."
              : "The recaps can't be read right now: the GM needs to link The Transcribinator again."}
          </p>
        ) : recaps.status === "unavailable" ? (
          <p className="muted">The Transcribinator didn't answer. <button type="button" className="link-button" onClick={() => void load()}>Try again</button></p>
        ) : recaps.linked && !recaps.sessions.length ? (
          <p className="muted">No sessions written up yet.</p>
        ) : null}
        {sessions.map((s) => (
          <article key={s.id} className="card-inset campaign-recap">
            {s.thumb ? <img className="campaign-recap-thumb" src={s.thumb} alt="" loading="lazy" /> : null}
            <div className="stack">
              <div className="inline wrap">
                <strong>{s.n ? `Session ${s.n}: ${s.title}` : s.title}</strong>
                {s.date ? <span className="muted">{formatDate(s.date)}</span> : null}
              </div>
              {s.summary && s.summary !== s.title ? <p className="campaign-recap-summary">{s.summary}</p> : null}
              {s.url ? (
                <div>
                  <a href={s.url} target="_blank" rel="noreferrer">{s.hasNotes ? "Full notes on The Transcribinator ↗" : "On The Transcribinator ↗"}</a>
                </div>
              ) : null}
            </div>
          </article>
        ))}
        {recaps.sessions.length > SHOWN_AT_FIRST ? (
          <div>
            <button type="button" className="link-button" onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `Show all ${recaps.sessions.length}`}</button>
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <Section title="Session recaps" description={description}>
      {body}
    </Section>
  );
}

function TranscribinatorPicker({ client, campaign, navigate, onDone }: { client: PlatformClient; campaign: Campaign; navigate: (href: string) => unknown; onDone: () => void }) {
  const [state, setState] = useState<CampaignTranscribinator | null>(null);
  const [failed, setFailed] = useState(false);
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await client.getCampaignTranscribinator(campaign.id);
    setFailed(!r.ok);
    if (r.ok) {
      setState(r.data);
      setChoice(r.data.linked?.campaignId ?? "");
    }
  }, [client, campaign.id]);
  useEffect(() => void load(), [load]);

  const save = async (campaignId: string | null) => {
    setBusy(true);
    const r = await client.setCampaignTranscribinator(campaign.id, campaignId, readCsrfCookie());
    setBusy(false);
    if (!r.ok) return void alertDialog({ title: "Couldn't link it", message: r.message ?? "Try again in a moment." });
    onDone();
  };

  if (failed && !state) return <p className="muted">Couldn't reach The Transcribinator. <button type="button" className="link-button" onClick={() => void load()}>Try again</button></p>;
  if (!state) return <p className="muted">Asking The Transcribinator…</p>;
  if (!state.connected) {
    return (
      <div className="card-inset stack">
        <p>
          First link your Whisperspace account to The Transcribinator: make a key in <AppLink href="/settings" navigate={navigate}>Settings → Connections</AppLink> and paste it into your campaign's settings there. Then come back and pick the campaign.
        </p>
        <div className="inline wrap">
          <button type="button" className="ghost small" onClick={() => void load()}>I've linked it</button>
          <button type="button" className="link-button" onClick={onDone}>Cancel</button>
        </div>
      </div>
    );
  }
  const campaigns = state.campaigns ?? [];
  return (
    <div className="card-inset stack">
      {state.error ? <p className="npc-error">{state.error}</p> : null}
      {campaigns.length ? (
        <label className="inline wrap">
          Transcribinator campaign
          <select value={choice} disabled={busy} onChange={(e) => setChoice(e.target.value)}>
            <option value="">Choose…</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
      ) : !state.error ? (
        <p className="muted">Your account isn't linked to any Transcribinator campaign yet. Paste your key into a campaign's settings there first.</p>
      ) : null}
      <div className="inline wrap">
        <button type="button" className="primary small" disabled={busy || !choice || choice === state.linked?.campaignId} onClick={() => void save(choice)}>Link</button>
        {state.linked ? <button type="button" className="ghost small" disabled={busy} onClick={() => void save(null)}>Unlink</button> : null}
        <button type="button" className="link-button" disabled={busy} onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}
