// The table in a campaign: seats (players who joined with the invite code, and ones the GM added
// who never sign in), the characters in them (players' own, or the GM's pregens), their VTT
// links (Owlbear's player; Foundry's user, once linked there), the invite code, and what was shown to the players at the table.
import { useEffect, useState } from "react";
import {
  CAMPAIGN_CHARACTER_RULE_LABEL,
  formatInviteCode,
  type Campaign,
  type CampaignCharacterRule,
  type CampaignSeat,
  type CampaignShown,
  type CampaignVtt,
  type PlatformClient,
} from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { listCharacters, readCsrfCookie } from "../platform/characterApi";

type CharacterChoice = { id: string; name: string };

function useMyCharacters(): CharacterChoice[] | null {
  const [characters, setCharacters] = useState<CharacterChoice[] | null>(null);
  useEffect(() => {
    void listCharacters().then((items) => setCharacters(items.map((c) => ({ id: c.id, name: c.name || "Unnamed" }))));
  }, []);
  return characters;
}

const failText = (error: string, fallback: string): string =>
  ({
    campaign_full: "The campaign has no seats left.",
    pregen_taken: "Someone else is playing that character.",
    own_characters_only: "The GM asks players to bring their own characters.",
    pregens_only: "The GM asks players to pick one of the campaign's characters.",
    character_limit: "You have as many characters as an account can hold; delete one to take this.",
  })[error] ?? fallback;

/** The character's sheet, for whoever may open it: its owner (`mine`), or anyone when it's shared. */
/** A seat's VTT links, each with its own Unlink. */
const VTT_LINKS: Array<{ vtt: CampaignVtt; label: string }> = [
  { vtt: "obr", label: "Owlbear" },
  { vtt: "foundry", label: "Foundry" },
];

const characterLink = (c: NonNullable<CampaignSeat["character"]>, mine: boolean) =>
  mine || c.shared ? <a href={`/character/${encodeURIComponent(c.id)}`}>{c.name}</a> : <>{c.name}</>;

/** GM: the seats, with their characters and Owlbear links; adding players who don't sign in. */
export function GmSeats({ client, campaign, onChange }: { client: PlatformClient; campaign: Campaign; onChange: (c: Campaign) => void }) {
  const mine = useMyCharacters();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (task: () => ReturnType<PlatformClient["addCampaignSeat"]>, fallback: string) => {
    setBusy(true);
    const r = await task();
    setBusy(false);
    if (r.ok) onChange(r.data.campaign);
    else await alertDialog({ title: "Couldn't do that", message: failText(r.error, fallback) });
    return r.ok;
  };
  const full = campaign.seats.length >= campaign.limits.seats;
  const pregens = new Set(campaign.pregens.map((p) => p.id));
  return (
    <>
      <InviteCode client={client} campaign={campaign} onChange={(inviteCode) => onChange({ ...campaign, inviteCode })} />
      <ul className="campaign-players">
        {campaign.seats.map((seat) => (
          <li key={seat.id}>
            <div className="campaign-seat-name">
              <strong>{seat.name}</strong>
              <small className="muted">
                {seat.userId ? `signed in as ${seat.accountName ?? "a player"}` : "doesn't sign in: you keep their character"}
                {seat.obr ? ` · Owlbear: ${seat.obr.name || "linked"}` : " · not linked in Owlbear yet"}
                {seat.foundry ? ` · Foundry: ${seat.foundry.name || "linked"}` : ""}
              </small>
            </div>
            <label className="inline">
              <span className="muted">Plays</span>
              <select
                value={seat.character?.id ?? ""}
                disabled={busy || mine === null}
                aria-label={`${seat.name}'s character`}
                onChange={(e) => void act(() => client.updateCampaignSeat(campaign.id, seat.id, { characterId: e.target.value || null }, readCsrfCookie()), "Couldn't give them that character.")}
              >
                <option value="">No character yet</option>
                {seat.character && !seat.character.gmHeld ? <option value={seat.character.id}>{seat.character.name} (theirs)</option> : null}
                {(mine ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}{pregens.has(c.id) ? " (pregen)" : " (yours)"}</option>)}
              </select>
            </label>
            {seat.character ? characterLink(seat.character, seat.character.gmHeld) : null}
            <span className="campaign-seat-actions">
              <button
                type="button"
                className="ghost small"
                disabled={busy}
                onClick={async () => {
                  const renamed = await renameDialog(seat.name);
                  if (renamed && renamed !== seat.name) await act(() => client.updateCampaignSeat(campaign.id, seat.id, { name: renamed }, readCsrfCookie()), "Couldn't rename them.");
                }}
              >
                Rename
              </button>
              {VTT_LINKS.map(({ vtt, label }) =>
                seat[vtt] ? (
                  <button key={vtt} type="button" className="ghost small" disabled={busy} onClick={() => void act(() => client.updateCampaignSeat(campaign.id, seat.id, { [vtt]: null }, readCsrfCookie()), "Couldn't unlink them.")}>
                    Unlink {label}
                  </button>
                ) : null,
              )}
              <button
                type="button"
                className="ghost small danger"
                disabled={busy}
                onClick={async () => {
                  const message = seat.userId ? "They leave the campaign (they can join again with a current invite code). Their characters stay theirs." : "The seat goes; the character stays in your characters.";
                  if (!(await confirmDialog({ title: `Remove ${seat.name}?`, message, confirmLabel: "Remove", danger: true }))) return;
                  await act(() => client.removeCampaignSeat(campaign.id, seat.id, readCsrfCookie()), "Couldn't remove them.");
                }}
              >
                Remove
              </button>
            </span>
          </li>
        ))}
        {!campaign.seats.length ? <li className="muted">No players yet.</li> : null}
      </ul>
      <form
        className="inline wrap campaign-add-seat"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await act(() => client.addCampaignSeat(campaign.id, name.trim(), readCsrfCookie()), "Couldn't add them.")) setName("");
        }}
      >
        <input value={name} maxLength={80} placeholder="A player who won't sign in" aria-label="Player's name" onChange={(e) => setName(e.target.value)} style={{ maxWidth: 280 }} />
        <button type="submit" className="small" disabled={busy || !name.trim() || full}>Add player</button>
        <small className="muted">
          {campaign.seats.length} of {campaign.limits.seats} seats.
          {full && campaign.limits.seats < 48 ? " Supporters get 48." : ""}
        </small>
      </form>
      <p className="muted small-print">Link players to their Owlbear players from Owlbear's Module tab (Campaign: Players). A player who joins later can take the seat you made for them.</p>
    </>
  );
}

/** A small rename prompt (no browser dialogs): the shared confirm dialog with a field. */
async function renameDialog(current: string): Promise<string | null> {
  let value = current;
  const ok = await confirmDialog({
    title: "Rename",
    message: <input defaultValue={current} maxLength={80} aria-label="Name" autoFocus onChange={(e) => (value = e.target.value)} />,
    confirmLabel: "Rename",
  });
  return ok ? value.trim() || null : null;
}

/** GM: which characters players may pick, and the campaign's pregens (saved with the save bar). */
export function PregensEditor({ rule, pregens, onChange }: { rule: CampaignCharacterRule; pregens: string[]; onChange: (rule: CampaignCharacterRule, pregens: string[]) => void }) {
  const mine = useMyCharacters();
  const chosen = new Set(pregens);
  return (
    <div className="campaign-pregens card-inset">
      <label className="inline wrap">
        <span>Players play</span>
        <select value={rule} onChange={(e) => onChange(e.target.value as CampaignCharacterRule, pregens)}>
          {(Object.keys(CAMPAIGN_CHARACTER_RULE_LABEL) as CampaignCharacterRule[]).map((r) => <option key={r} value={r}>{CAMPAIGN_CHARACTER_RULE_LABEL[r]}</option>)}
        </select>
      </label>
      {rule !== "own" ? (
        <>
          <p className="muted">Pregens: your saved characters players can pick (each player gets their own copy). Ready-made ones are under Pregens: use one to save a copy here first.</p>
          {mine === null ? <p className="muted">Loading your characters…</p> : mine.length ? (
            <div className="campaign-pregen-list">
              {mine.map((c) => (
                <label key={c.id} className="inline-check">
                  <input type="checkbox" checked={chosen.has(c.id)} onChange={(e) => onChange(rule, e.target.checked ? [...pregens, c.id] : pregens.filter((id) => id !== c.id))} />
                  {c.name}
                </label>
              ))}
            </div>
          ) : (
            <p className="muted">Save characters in the builder to offer them as pregens.</p>
          )}
        </>
      ) : null}
    </div>
  );
}

/** A player: the character they play, by the GM's rule. */
export function MyCharacter({ app, campaign, onChange }: { app: BuilderApp; campaign: Campaign; onChange: (c: Campaign) => void }) {
  const { platformClient: client } = app;
  const characters = useMyCharacters();
  const [busy, setBusy] = useState(false);
  const seat = campaign.seats.find((s) => s.id === campaign.mySeatId) ?? null;
  const rule = campaign.state.characterRule;
  const pick = async (choice: { characterId: string | null } | { pregenId: string }) => {
    setBusy(true);
    const r = await client.setCampaignCharacter(campaign.id, choice, readCsrfCookie());
    setBusy(false);
    if (r.ok) onChange(r.data.campaign);
    else await alertDialog({ title: "Couldn't do that", message: failText(r.error, "That didn't work; try again.") });
  };
  if (!seat) return <p className="muted">You don't have a seat in this campaign.</p>;
  const held = seat.character?.gmHeld ? seat.character : null;
  const open = campaign.pregens.filter((p) => !p.taken);
  return (
    <div className="campaign-my-character card-inset">
      <p>
        You're <strong>{seat.name}</strong>
        {seat.character ? <>, playing {characterLink(seat.character, !seat.character.gmHeld)}</> : ", with no character yet"}.
      </p>
      {held ? (
        <div className="inline wrap">
          <span className="muted">Your GM gave you {held.name}.</span>
          <button type="button" className="small" disabled={busy} onClick={() => void pick({ pregenId: held.id })}>Make it mine</button>
          <small className="muted">A copy goes into your characters, to play and level up.</small>
        </div>
      ) : null}
      {rule !== "pregens" ? (
        <label className="inline wrap">
          <span>Play one of yours</span>
          <select value={seat.character && !seat.character.gmHeld ? seat.character.id : ""} disabled={busy} style={{ maxWidth: 320 }} onChange={(e) => void pick({ characterId: e.target.value || null })}>
            <option value="">{seat.character && !seat.character.gmHeld ? "None" : "Pick a character"}</option>
            {(characters ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {characters && !characters.length ? <small className="muted">Save a character in the builder to pick it here.</small> : null}
        </label>
      ) : null}
      {rule !== "own" && open.length ? (
        <div className="inline wrap">
          <span>{rule === "pregens" ? "Pick a character" : "Or take a pregen"}</span>
          {open.map((p) => (
            <button key={p.id} type="button" className="ghost small" disabled={busy} onClick={() => void pick({ pregenId: p.id })}>{p.name}</button>
          ))}
          <small className="muted">You get your own copy.</small>
        </div>
      ) : rule === "pregens" && !held ? (
        <p className="muted">No characters are free to pick; ask your GM.</p>
      ) : null}
    </div>
  );
}

/** What was shown to the players at the table (from Owlbear), newest first. */
export function ShownList({ items, gm, onRemove }: { items: CampaignShown[]; gm: boolean; onRemove?: (id: string) => void }) {
  if (!items.length) return <p className="muted">{gm ? "Handouts, clues and portraits you show players in Owlbear land here, for them to read again." : "Nothing yet. What the GM shows you in Owlbear lands here."}</p>;
  return (
    <ul className="campaign-list campaign-shown">
      {[...items].reverse().map((s) => (
        <li key={s.id}>
          <div className="inline wrap">
            <strong>{s.title}</strong>
            <small className="muted">{s.kind === "clue" ? "Clue" : s.kind === "portrait" ? "Portrait" : "Handout"} · {new Date(s.at).toLocaleDateString()}{gm && s.to?.length ? " · to some players" : ""}</small>
            {gm && onRemove ? <button type="button" className="ghost small" onClick={() => onRemove(s.id)}>Remove</button> : null}
          </div>
          {s.imageUrl ? <img src={s.imageUrl} alt="" loading="lazy" className="campaign-shown-image" /> : null}
          {s.text ? <p className="pre-wrap">{s.text}</p> : null}
        </li>
      ))}
    </ul>
  );
}

function InviteCode({ client, campaign, onChange }: { client: PlatformClient; campaign: Campaign; onChange: (code: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const code = campaign.inviteCode ?? null;
  const link = code ? `${window.location.origin}/campaigns/join?code=${code}` : "";
  const setInvite = async (on: boolean) => {
    if (on && code && !(await confirmDialog({ title: "Make a new code?", message: "The current code and link stop working. Players already in the campaign stay.", confirmLabel: "New code" }))) return;
    setBusy(true);
    const r = await client.setCampaignInvite(campaign.id, on, readCsrfCookie());
    setBusy(false);
    if (r.ok) onChange(r.data.code);
  };
  return (
    <div className="campaign-invite card-inset">
      {code ? (
        <>
          <p>
            Invite code <strong className="campaign-code">{formatInviteCode(code)}</strong>
          </p>
          <div className="inline wrap">
            <button
              type="button"
              className="ghost small"
              onClick={async () => {
                await navigator.clipboard?.writeText(link).catch(() => undefined);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? "Copied" : "Copy invite link"}
            </button>
            <button type="button" className="ghost small" disabled={busy} onClick={() => void setInvite(true)}>New code</button>
            <button type="button" className="ghost small" disabled={busy} onClick={() => void setInvite(false)}>Turn invites off</button>
          </div>
        </>
      ) : (
        <div className="inline wrap">
          <span className="muted">Invites are off.</span>
          <button type="button" className="small" disabled={busy} onClick={() => void setInvite(true)}>Make an invite code</button>
        </div>
      )}
    </div>
  );
}
