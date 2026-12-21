import { useEffect, useState } from "react";
import { CAMPAIGN_LIMITS, type CampaignSummary } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { CAMPAIGNS_PATH } from "../app/paths";
import { readCsrfCookie } from "../platform/characterApi";
import { Modal } from "../ui/Modal";
import { LoadError } from "../ui/LoadError";

/** Add a module to one of the campaigns you run, then open that campaign. */
export function RunInCampaignDialog({ app, listId, name, onClose }: { app: BuilderApp; listId: string; name: string; onClose: () => void }) {
  const { platformClient: client, navigate } = app;
  const [campaigns, setCampaigns] = useState<CampaignSummary[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    setLoadFailed(false);
    const r = await client.listCampaigns();
    if (!r.ok) return setLoadFailed(true);
    setCampaigns(r.data.items.filter((c) => c.role === "gm"));
  };
  useEffect(() => void load(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (id: string) => void navigate(`${CAMPAIGNS_PATH}/${encodeURIComponent(id)}`);
  const run = async (campaign: CampaignSummary) => {
    setBusy(true);
    setError(null);
    const r = await client.changeCampaignProgress(campaign.id, { listId }, readCsrfCookie());
    setBusy(false);
    if (!r.ok) return setError(r.error === "too_many_modules" ? `${campaign.name} already runs ${CAMPAIGN_LIMITS.modules} modules, the most a campaign can.` : r.message ?? "Couldn't add it. Try again in a moment.");
    open(campaign.id);
  };

  return (
    <Modal title={`Run ${name} in a campaign`} onClose={onClose} closeDisabled={busy}>
      <div className="stack">
        {loadFailed ? (
          <LoadError message="Couldn't load your campaigns." onRetry={() => void load()} />
        ) : campaigns === null ? (
          <p className="muted">Loading…</p>
        ) : campaigns.length ? (
          <>
            <p className="muted">It's added to the campaign's modules, where you keep track of the sections played and clues found.</p>
            <ul className="run-in-campaign">
              {campaigns.map((c) => (
                <li key={c.id}>
                  <button type="button" className="ghost" disabled={busy} onClick={() => void run(c)}>
                    {c.name}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>
            You don't run a campaign yet.{" "}
            <button type="button" className="link-button" onClick={() => void navigate(CAMPAIGNS_PATH)}>
              Start one on the Campaigns page
            </button>
            , then add this module to it.
          </p>
        )}
        {error ? <p className="error">{error}</p> : null}
      </div>
    </Modal>
  );
}
