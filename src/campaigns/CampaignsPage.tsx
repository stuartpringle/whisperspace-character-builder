import { useCallback, useEffect, useState, type MouseEvent } from "react";
import type { CampaignJoinPreview, CampaignSummary } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { CAMPAIGNS_PATH } from "../app/paths";
import { PageShell } from "../app/chrome/PageShell";
import { PageHeader } from "../ui/PageHeader";
import { Section } from "../ui/Section";
import { Modal } from "../ui/Modal";
import { useDocumentTitle } from "../ui/useDocumentTitle";
import { readCsrfCookie } from "../platform/characterApi";
import { CampaignView } from "./CampaignView";
import { LoadError } from "../ui/LoadError";
import { plainClick } from "../ui/AppLink";
import { useGuardedClose } from "../ui/useGuardedClose";

// /campaigns: your games, as GM or player. /campaigns/:id is one of them; /campaigns/join?code=
// is where an invite link lands (rules-api campaigns.php).

const route = () => {
  const [, , id] = window.location.pathname.split("/");
  return id ? decodeURIComponent(id) : null;
};

export function CampaignsPage({ app }: { app: BuilderApp }) {
  const { platformClient: client, user, navigate, setAuthDialogOpen } = app;
  const [id, setId] = useState<string | null>(route);
  useEffect(() => {
    const onPop = () => setId(route());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const [items, setItems] = useState<CampaignSummary[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const load = useCallback(async () => {
    if (!user) return setItems([]);
    const r = await client.listCampaigns();
    setLoadError(!r.ok);
    setItems(r.ok ? r.data.items : []);
  }, [client, user]);
  useEffect(() => void load(), [load]);
  useDocumentTitle("Campaigns");
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState(() => (id === "join" ? new URLSearchParams(window.location.search).get("code") ?? "" : ""));
  const [joinError, setJoinError] = useState<string | null>(null);

  const open = (campaignId: string) => void navigate(`${CAMPAIGNS_PATH}/${encodeURIComponent(campaignId)}`);
  // Seats the GM made for players who hadn't joined yet: someone joining may be one of them.
  const [seatChoice, setSeatChoice] = useState<CampaignJoinPreview | null>(null);
  // Join pressed while logged out: log in first, then carry on joining.
  const [joinAfterLogin, setJoinAfterLogin] = useState(false);
  const join = async (seatId?: string) => {
    if (!user) {
      setJoinAfterLogin(true);
      return setAuthDialogOpen(true);
    }
    setJoinError(null);
    if (seatId === undefined && !seatChoice) {
      const preview = await client.previewCampaignJoin(code);
      if (!preview.ok) return setJoinError(preview.error === "invalid_code" ? "That code doesn't work. Ask your GM for the current one." : "Couldn't join it.");
      if (preview.data.member) return open(preview.data.campaign.id);
      if (preview.data.seats.length) return setSeatChoice(preview.data);
    }
    const r = await client.joinCampaign(code, readCsrfCookie(), seatId || undefined);
    setSeatChoice(null);
    if (!r.ok) return setJoinError(r.error === "invalid_code" ? "That code doesn't work. Ask your GM for the current one." : r.error === "campaign_full" ? "That campaign is full." : r.error === "seat_taken" ? "Someone already took that seat; pick another." : "Couldn't join it.");
    await load();
    open(r.data.campaign.id);
  };

  useEffect(() => {
    if (!user || !joinAfterLogin) return;
    setJoinAfterLogin(false);
    void join();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, joinAfterLogin]);

  if (id && id !== "join") {
    return (
      <PageShell app={app}>
        {user ? <CampaignView app={app} campaignId={id} onChanged={load} onGone={() => void navigate(CAMPAIGNS_PATH)} /> : <SignInFirst onSignIn={() => setAuthDialogOpen(true)} />}
      </PageShell>
    );
  }

  const link = (campaignId: string) => (e: MouseEvent) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    open(campaignId);
  };
  const run = (items ?? []).filter((c) => c.role === "gm");
  const play = (items ?? []).filter((c) => c.role === "player");
  const card = (c: CampaignSummary) => (
    <a key={c.id} className="module-card" href={`${CAMPAIGNS_PATH}/${encodeURIComponent(c.id)}`} onClick={link(c.id)}>
      <div>
        <strong>{c.name}</strong>
        <small className="muted">{c.players === 1 ? "1 player" : `${c.players} players`} · updated {new Date(c.updatedAt).toLocaleDateString()}</small>
        {c.description ? <p>{c.description.length > 160 ? `${c.description.slice(0, 160)}…` : c.description}</p> : null}
      </div>
    </a>
  );

  return (
    <PageShell app={app}>
      <PageHeader
        title="Campaigns"
        subtitle="Your games: the modules you're running, quests, the session log and where everyone stands. Players join with your invite code."
        actions={user ? <button type="button" className="primary" onClick={() => setCreating(true)}>New campaign</button> : null}
      />
      {!user ? <SignInFirst onSignIn={() => setAuthDialogOpen(true)} /> : null}
      <Section title="Join a campaign" description="Got an invite code from your GM? Enter it here.">
        <form
          className="inline wrap"
          onSubmit={(e) => {
            e.preventDefault();
            void join();
          }}
        >
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCDE-FGHJK" aria-label="Invite code" maxLength={20} style={{ maxWidth: 220 }} />
          <button type="submit" disabled={!code.trim() || !!seatChoice}>Join</button>
        </form>
        {seatChoice ? (
          <div className="campaign-seat-choice card-inset">
            <p>
              <strong>{seatChoice.campaign.name}</strong>
              {seatChoice.campaign.gm ? ` (run by ${seatChoice.campaign.gm})` : ""}: your GM already added some players. Are you one of them?
            </p>
            <div className="inline wrap">
              {seatChoice.seats.map((seat) => (
                <button key={seat.id} type="button" className="small" onClick={() => void join(seat.id)}>I'm {seat.name}</button>
              ))}
              <button type="button" className="ghost small" onClick={() => void join("")}>None of these</button>
              <button type="button" className="ghost small" onClick={() => setSeatChoice(null)}>Cancel</button>
            </div>
          </div>
        ) : null}
        {joinError ? <p className="notice">{joinError}</p> : null}
      </Section>
      {user ? (
        <>
          <Section title="Campaigns you run">
            {loadError ? <LoadError message="Couldn't load your campaigns." onRetry={() => void load()} /> : items === null ? <p className="muted">Loading…</p> : run.length ? <div className="module-cards">{run.map(card)}</div> : <p className="muted">None yet. Start one, add the modules you're running and send your players the invite code.</p>}
          </Section>
          {play.length ? (
            <Section title="Campaigns you play in">
              <div className="module-cards">{play.map(card)}</div>
            </Section>
          ) : null}
        </>
      ) : null}
      {creating ? (
        <NewCampaignDialog
          onClose={() => setCreating(false)}
          onCreate={async (name, description) => {
            const r = await client.createCampaign({ name, description: description || null }, readCsrfCookie());
            if (!r.ok) return r.error === "too_many_campaigns" ? "You have as many campaigns as you can (20). Delete one first." : "Couldn't create it.";
            setCreating(false);
            await load();
            open(r.data.campaign.id);
            return null;
          }}
        />
      ) : null}
    </PageShell>
  );
}

function SignInFirst({ onSignIn }: { onSignIn: () => void }) {
  return (
    <p className="notice">
      <button type="button" className="link-button" onClick={onSignIn}>Log in</button> to run or join a campaign.
    </p>
  );
}

function NewCampaignDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string, description: string) => Promise<string | null> }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = useGuardedClose(name.trim() !== "" || description.trim() !== "", onClose);
  return (
    <Modal title="New campaign" onClose={() => void close()}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(await onCreate(name.trim(), description.trim()));
          setBusy(false);
        }}
      >
        <label>
          Name
          <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoFocus required />
        </label>
        <label>
          For the players (optional)
          <textarea value={description} maxLength={4000} onChange={(e) => setDescription(e.target.value)} placeholder="When you play, where, what to expect." />
        </label>
        {error ? <p className="notice">{error}</p> : null}
        <div className="inline">
          <button type="submit" className="primary" disabled={busy || !name.trim()}>Create</button>
          <button type="button" className="ghost" onClick={() => void close()}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
