// Who GMs a campaign: the owner and up to 5 co-GMs. Co-GMs do everything the owner does but delete
// the campaign, hand it on and choose who's a GM. Seats follow the owner's limit (12, or 48 for
// supporters). The owner makes a signed-in player a co-GM (their seat opens up) or a player again.
import { useState } from "react";
import { CAMPAIGN_LIMITS, type Campaign, type PlatformClient } from "@whisperspace/sdk/platform-client";
import { readCsrfCookie } from "../platform/characterApi";
import { alertDialog, confirmDialog } from "../ui/dialogs";

const failText: Record<string, string> = {
  too_many_gms: `A campaign has up to ${CAMPAIGN_LIMITS.coGms} co-GMs.`,
  campaign_full: "There's no seat free for them.",
  too_many_campaigns: "They already run as many campaigns as an account can.",
  not_a_cogm: "Make them a co-GM first.",
};

export function CampaignGms({ client, campaign, onChange }: { client: PlatformClient; campaign: Campaign; onChange: (c: Campaign) => void }) {
  const [busy, setBusy] = useState(false);
  const gms = campaign.gms ?? [{ ...campaign.gm, owner: true }];
  const coGms = gms.filter((g) => !g.owner);
  const run = async <T,>(task: () => Promise<{ ok: true; data: T } | { ok: false; error: string; message?: string }>, done: (data: T) => void) => {
    setBusy(true);
    const r = await task();
    setBusy(false);
    if (r.ok) done(r.data);
    else await alertDialog({ title: "Couldn't do that", message: failText[r.error] ?? r.message ?? "Try again in a moment." });
  };
  const players = campaign.seats.filter((s) => s.userId);
  return (
    <div className="card-inset campaign-gms stack">
      <div className="inline wrap">
        <span className="muted">GMs</span>
        {gms.map((g) => (
          <span key={g.userId} className="tag-chip">
            {g.name ?? "A GM"}
            {g.owner ? " (owner)" : ""}
          </span>
        ))}
      </div>
      {campaign.isOwner ? (
        <>
          {coGms.map((g) => (
            <div key={g.userId} className="inline wrap">
              <span>{g.name ?? "A co-GM"}</span>
              <button
                type="button"
                className="ghost small"
                disabled={busy}
                onClick={async () => {
                  if (!(await confirmDialog({ title: `Make ${g.name ?? "them"} a player?`, message: "They stop being a GM and get a seat at the table.", confirmLabel: "Make a player" }))) return;
                  await run(() => client.setCampaignMemberRole(campaign.id, g.userId, "player", readCsrfCookie()), (d) => onChange(d.campaign));
                }}
              >
                Make a player
              </button>
              <button
                type="button"
                className="ghost small"
                disabled={busy}
                onClick={async () => {
                  if (!(await confirmDialog({ title: `Hand ${campaign.name} to ${g.name ?? "them"}?`, message: "They own it from now on: they can delete it, and choose who's a GM. You stay on as a co-GM. Seats follow their limit (if they have fewer, nobody loses a seat, but no more can be added).", confirmLabel: "Hand it over" }))) return;
                  await run(() => client.transferCampaign(campaign.id, g.userId, readCsrfCookie()), (d) => onChange(d.campaign));
                }}
              >
                Hand the campaign over
              </button>
              <button
                type="button"
                className="ghost small danger"
                disabled={busy}
                onClick={async () => {
                  if (!(await confirmDialog({ title: `Remove ${g.name ?? "them"}?`, message: "They leave the campaign (they can join again with a current invite code).", confirmLabel: "Remove", danger: true }))) return;
                  await run(() => client.removeCampaignMember(campaign.id, g.userId, readCsrfCookie()), async () => {
                    const fresh = await client.getCampaign(campaign.id);
                    if (fresh.ok) onChange(fresh.data.campaign);
                  });
                }}
              >
                Remove
              </button>
            </div>
          ))}
          {players.length && coGms.length < CAMPAIGN_LIMITS.coGms ? (
            <label className="inline wrap">
              <span>Make a co-GM</span>
              <select
                value=""
                disabled={busy}
                style={{ maxWidth: 320 }}
                onChange={async (e) => {
                  const seat = players.find((s) => s.userId === e.target.value);
                  if (!seat?.userId) return;
                  if (!(await confirmDialog({ title: `Make ${seat.accountName ?? seat.name} a co-GM?`, message: "They can run the campaign with you: edit it, record progress from their Owlbear room, manage players. Their seat opens up (its character stays on it). Only you can delete the campaign or change who's a GM.", confirmLabel: "Make a co-GM" }))) return;
                  await run(() => client.setCampaignMemberRole(campaign.id, seat.userId!, "gm", readCsrfCookie()), (d) => onChange(d.campaign));
                }}
              >
                <option value="">Pick a signed-in player…</option>
                {players.map((s) => <option key={s.id} value={s.userId!}>{s.accountName ?? s.name}</option>)}
              </select>
            </label>
          ) : null}
          {!players.length && !coGms.length ? <small className="muted">To add a co-GM, have them join with the invite code, then make them a co-GM here.</small> : null}
        </>
      ) : (
        <small className="muted">You're a co-GM: {campaign.gm.name ?? "the owner"} can delete the campaign and choose who's a GM. Leave from the top of the page.</small>
      )}
    </div>
  );
}
