// Downtime: between sessions the GM opens it (with a note: "Two weeks pass on Kepler Station"),
// players write what their characters do, and the GM answers each. Two modes: players see only their
// own ("private"), or everyone's actions with answers kept to their player ("table"). Either way the GM
// can show an answer to everyone.
import { useState } from "react";
import { CAMPAIGN_LIMITS, type Campaign, type CampaignDowntimeAction, type PlatformClient } from "@whisperspace/sdk/platform-client";
import { readCsrfCookie } from "../platform/characterApi";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { LoreText } from "../lore/LoreText";

const failText: Record<string, string> = {
  downtime_closed: "The GM has closed downtime.",
  too_many_actions: `Up to ${CAMPAIGN_LIMITS.downtimePerSeat} actions each.`,
  action_done: "The GM has answered that one.",
  no_seat: "You don't have a seat in this campaign.",
};

type Act = (task: () => ReturnType<PlatformClient["setCampaignDowntime"]>) => Promise<boolean>;

export function CampaignDowntimeSection({ client, campaign, onChange }: { client: PlatformClient; campaign: Campaign; onChange: (c: Campaign) => void }) {
  const gm = campaign.role === "gm";
  const downtime = campaign.state.downtime ?? { open: false, actions: [] };
  const [busy, setBusy] = useState(false);
  const act: Act = async (task) => {
    setBusy(true);
    const r = await task();
    setBusy(false);
    if (r.ok) onChange(r.data.campaign);
    else await alertDialog({ title: "Couldn't do that", message: failText[r.error] ?? r.message ?? "That didn't save; try again." });
    return r.ok;
  };
  const csrf = readCsrfCookie;
  const seatName = (seatId: string) => campaign.seats.find((s) => s.id === seatId)?.name ?? "A seat that's gone";

  if (gm) {
    const bySeat = campaign.seats.map((s) => ({ seat: s, actions: downtime.actions.filter((a) => a.seatId === s.id) }));
    const orphans = downtime.actions.filter((a) => !campaign.seats.some((s) => s.id === a.seatId));
    const answered = downtime.actions.filter((a) => a.done).length;
    return (
      <div className="stack">
        <div className="inline wrap">
          <label className="inline-check">
            <input type="checkbox" checked={downtime.open} disabled={busy} onChange={(e) => void act(() => client.setCampaignDowntime(campaign.id, { open: e.target.checked }, csrf()))} />
            Open: players can add what they do
          </label>
          <label className="inline">
            Players see
            <select value={downtime.visibility ?? "private"} disabled={busy} onChange={(e) => void act(() => client.setCampaignDowntime(campaign.id, { visibility: e.target.value as "private" | "table" }, csrf()))}>
              <option value="private">only their own</option>
              <option value="table">everyone's actions (answers stay private)</option>
            </select>
          </label>
          {answered ? (
            <button
              type="button"
              className="ghost small"
              disabled={busy}
              onClick={async () => {
                if (await confirmDialog({ title: "Clear the answered actions?", message: `${answered} answered ${answered === 1 ? "action goes" : "actions go"}; unanswered ones stay. Put anything worth keeping in the session log first.`, confirmLabel: "Clear them" })) {
                  await act(() => client.setCampaignDowntime(campaign.id, { clearDone: true }, csrf()));
                }
              }}
            >
              Clear answered
            </button>
          ) : null}
        </div>
        <NoteField note={downtime.note ?? ""} busy={busy} onSave={(note) => act(() => client.setCampaignDowntime(campaign.id, { note: note || null }, csrf()))} />
        {bySeat.map(({ seat, actions }) => (
          <div key={seat.id} className="card-inset">
            <strong>{seat.name}</strong>
            {actions.map((a) => <GmAction key={a.id} action={a} busy={busy} onSave={(change) => act(() => client.updateCampaignDowntimeAction(campaign.id, a.id, change, csrf()))} onRemove={() => act(() => client.removeCampaignDowntimeAction(campaign.id, a.id, csrf()))} />)}
            <AddAction busy={busy} placeholder={`What ${seat.name} does`} onAdd={(text) => act(() => client.addCampaignDowntimeAction(campaign.id, { text, seatId: seat.id }, csrf()))} />
          </div>
        ))}
        {orphans.length ? (
          <div className="card-inset">
            <strong>Seats that are gone</strong>
            {orphans.map((a) => <GmAction key={a.id} action={a} busy={busy} label={seatName(a.seatId)} onSave={(change) => act(() => client.updateCampaignDowntimeAction(campaign.id, a.id, change, csrf()))} onRemove={() => act(() => client.removeCampaignDowntimeAction(campaign.id, a.id, csrf()))} />)}
          </div>
        ) : null}
        {!campaign.seats.length ? <p className="muted">Add players first.</p> : null}
      </div>
    );
  }

  const mine = downtime.actions.filter((a) => a.seatId === campaign.mySeatId);
  const others = downtime.actions.filter((a) => a.seatId !== campaign.mySeatId);
  return (
    <div className="stack">
      {downtime.note ? <LoreText text={downtime.note} /> : null}
      {mine.map((a) => (
        <div key={a.id} className="card-inset">
          {a.done ? (
            <>
              <LoreText text={a.text} />
              {a.result ? (
                <p className="pre-wrap">
                  <strong>GM: </strong>
                  <LoreText text={a.result} as="span" className="" />
                  {a.resultShown ? <small className="muted"> (shown to everyone)</small> : null}
                </p>
              ) : <p className="muted">Done.</p>}
            </>
          ) : (
            <PlayerAction action={a} busy={busy} open={downtime.open} onSave={(text) => act(() => client.updateCampaignDowntimeAction(campaign.id, a.id, { text }, csrf()))} onRemove={() => act(() => client.removeCampaignDowntimeAction(campaign.id, a.id, csrf()))} />
          )}
        </div>
      ))}
      {downtime.open ? (
        <AddAction busy={busy || mine.length >= CAMPAIGN_LIMITS.downtimePerSeat} placeholder="What your character does: train, work a job, chase a lead, rest up" onAdd={(text) => act(() => client.addCampaignDowntimeAction(campaign.id, { text }, csrf()))} />
      ) : !mine.length ? (
        <p className="muted">Downtime isn't open. When the GM opens it, write here what your character does between sessions.</p>
      ) : null}
      {others.length ? (
        <div className="stack">
          <strong>The rest of the table</strong>
          {others.map((a) => (
            <div key={a.id} className="card-inset">
              <small className="muted">{seatName(a.seatId)}</small>
              <LoreText text={a.text} />
              {a.resultShown && a.result ? (
                <p className="pre-wrap">
                  <strong>GM: </strong>
                  <LoreText text={a.result} as="span" className="" />
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function NoteField({ note, busy, onSave }: { note: string; busy: boolean; onSave: (note: string) => Promise<boolean> }) {
  const [value, setValue] = useState(note);
  const [base, setBase] = useState(note);
  if (note !== base) {
    setBase(note);
    setValue(note);
  }
  return (
    <div className="inline wrap">
      <input value={value} maxLength={1000} placeholder="What players see: how long, where, what's going on" aria-label="Downtime note" style={{ flex: 1, minWidth: 260 }} onChange={(e) => setValue(e.target.value)} />
      <button type="button" className="ghost small" disabled={busy || value.trim() === note} onClick={() => void onSave(value.trim())}>Save note</button>
    </div>
  );
}

function AddAction({ busy, placeholder, onAdd }: { busy: boolean; placeholder: string; onAdd: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onAdd(text.trim())) setText("");
      }}
    >
      <textarea value={text} maxLength={2000} rows={2} placeholder={placeholder} aria-label="Downtime action" onChange={(e) => setText(e.target.value)} />
      <div>
        <button type="submit" className="small" disabled={busy || !text.trim()}>Add</button>
      </div>
    </form>
  );
}

function PlayerAction({ action, busy, open, onSave, onRemove }: { action: CampaignDowntimeAction; busy: boolean; open: boolean; onSave: (text: string) => Promise<boolean>; onRemove: () => Promise<boolean> }) {
  const [text, setText] = useState(action.text);
  return (
    <div className="stack">
      <textarea value={text} maxLength={2000} rows={2} aria-label="What your character does" disabled={!open} onChange={(e) => setText(e.target.value)} />
      <div className="inline wrap">
        <small className="muted">Waiting for the GM.</small>
        {open ? <button type="button" className="ghost small" disabled={busy || !text.trim() || text.trim() === action.text} onClick={() => void onSave(text.trim())}>Save</button> : null}
        {open ? <button type="button" className="ghost small danger" disabled={busy} onClick={() => void onRemove()}>Remove</button> : null}
      </div>
    </div>
  );
}

function GmAction({ action, busy, label, onSave, onRemove }: { action: CampaignDowntimeAction; busy: boolean; label?: string; onSave: (change: Partial<Pick<CampaignDowntimeAction, "text" | "result" | "done" | "resultShown">>) => Promise<boolean>; onRemove: () => Promise<boolean> }) {
  const [result, setResult] = useState(action.result ?? "");
  return (
    <div className="campaign-downtime-action stack">
      {label ? <small className="muted">{label}</small> : null}
      <LoreText text={action.text} />
      <textarea value={result} maxLength={2000} rows={2} placeholder="What comes of it" aria-label="Your answer" onChange={(e) => setResult(e.target.value)} />
      <div className="inline wrap">
        <button type="button" className="small" disabled={busy} onClick={() => void onSave({ result: result.trim(), done: true })}>{action.done ? "Save answer" : "Answer"}</button>
        {action.done ? <button type="button" className="ghost small" disabled={busy} onClick={() => void onSave({ done: false })}>Reopen</button> : <small className="muted">Unanswered</small>}
        {action.done && action.result ? (
          <button type="button" className="ghost small" disabled={busy} title={action.resultShown ? "Only this player sees the answer again" : "Every player sees this action and your answer"} onClick={() => void onSave({ resultShown: !action.resultShown })}>
            {action.resultShown ? "Shown to everyone: hide" : "Show to everyone"}
          </button>
        ) : null}
        <button type="button" className="ghost small danger" disabled={busy} onClick={() => void onRemove()}>Remove</button>
      </div>
    </div>
  );
}
