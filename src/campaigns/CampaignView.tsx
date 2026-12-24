import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CAMPAIGN_LIMITS,
  CAMPAIGN_QUEST_STATUS_LABEL,
  CAMPAIGN_STANDING_LABEL,
  campaignModule,
  campaignModuleProgress,
  formatInviteCode,
  newCampaignItemId,
  todayIso,
  withCampaignProgress,
  type Campaign,
  type CampaignFaction,
  type CampaignLogEntry,
  type CampaignProgressChange,
  type CampaignQuest,
  type CampaignQuestStatus,
  type CampaignState,
  type CampaignCharacterRule,
  type CampaignLore,
  type CampaignMerchant,
  type CommunityNpcList,
  type NpcList,
  type PlatformClient,
  findLore, missingLore,
  isModuleList,
  withCampaignPlace,
} from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { CAMPAIGNS_PATH, MODULES_PATH } from "../app/paths";
import { PageHeader } from "../ui/PageHeader";
import { Section } from "../ui/Section";
import { SaveBar } from "../ui/SaveBar";
import { countChanges } from "../ui/countChanges";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { useDocumentTitle } from "../ui/useDocumentTitle";
import { readCsrfCookie } from "../platform/characterApi";
import { GmSeats, MyCharacter, PregensEditor, ShownList } from "./CampaignSeats";
import { Unavailable } from "../ui/Unavailable";
import { MoveButtons, moveItem } from "../ui/MoveButtons";
import { AppLink } from "../ui/AppLink";
import { campaignToMarkdown } from "./campaignExport";
import { downloadText, fileSlug } from "../model/csv";
import { Menu } from "../ui/Menu";
import { LoreProvider, LoreText } from "../lore/LoreText";
import { CampaignPartySection } from "./CampaignParty";
import { CampaignDowntimeSection } from "./CampaignDowntime";
import { CampaignJournalSection } from "./CampaignJournal";
import { CampaignRecapsSection } from "./CampaignRecaps";
import { CampaignPlacesEditor, CampaignPlacesView, type PlaceChange } from "./CampaignPlaces";
import { MerchantsEditor, MerchantsView } from "./CampaignMerchants";
import { LoreEditor, LoreView } from "../lore/LoreEditor";
import { CampaignGms } from "./CampaignGms";
import { partyCatalog } from "./partyCatalog";

/** What the GM edits with the save bar; module progress is saved as it's ticked (like Owlbear does). */
type Draft = {
  name: string;
  description: string;
  quests: CampaignQuest[];
  log: CampaignLogEntry[];
  factions: CampaignFaction[];
  notes: string;
  characterRule: CampaignCharacterRule;
  pregens: string[];
  merchants: CampaignMerchant[];
  lore: CampaignLore[];
};
const draftOf = (c: Campaign): Draft => ({
  name: c.name,
  description: c.description ?? "",
  quests: c.state.quests,
  log: c.state.log,
  factions: c.state.factions,
  notes: c.state.notes ?? "",
  characterRule: c.state.characterRule,
  pregens: c.state.pregens ?? [],
  merchants: c.state.merchants ?? [],
  lore: c.state.lore ?? [],
});
type ModuleInfo = Pick<CommunityNpcList, "id" | "name" | "module" | "owned">;

/**
 * Saves the campaign's state built from the latest copy: on a clash (someone, or Owlbear, saved
 * meanwhile) it takes the server's copy and applies the change again, once.
 */
async function saveCampaign(client: PlatformClient, base: Campaign, change: (latest: Campaign) => { name?: string; description?: string | null; state: CampaignState }) {
  let latest = base;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await client.updateCampaign(latest.id, { ...change(latest), revision: latest.revision }, readCsrfCookie());
    if (r.ok) return r;
    if (r.error !== "campaign_changed") return r;
    const fresh = await client.getCampaign(latest.id);
    if (!fresh.ok) return fresh;
    latest = fresh.data.campaign;
  }
  return { ok: false as const, error: "campaign_changed", status: 409 };
}

export function CampaignView({ app, campaignId, onChanged, onGone }: { app: BuilderApp; campaignId: string; onChanged: () => Promise<void> | void; onGone: () => void }) {
  const { platformClient: client, user, navigate } = app;
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [missing, setMissing] = useState<number | null>(null); // the failed load's status
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [modules, setModules] = useState<Map<string, ModuleInfo>>(new Map());
  useDocumentTitle(campaign?.name ?? "Campaign");
  const catalog = useMemo(() => partyCatalog(app.shopGearData, app.homebrew.items), [app.shopGearData, app.homebrew.items]);

  const load = useCallback(async () => {
    const r = await client.getCampaign(campaignId);
    if (!r.ok) return setMissing(r.status);
    setMissing(null);
    setCampaign(r.data.campaign);
    setDraft(draftOf(r.data.campaign));
  }, [client, campaignId]);
  useEffect(() => void load(), [load]);

  // The modules being run (names and sections; players get names of shared ones).
  const moduleIds = useMemo(() => (campaign?.state.modules ?? []).map((m) => m.listId), [campaign?.state.modules]);
  const moduleKey = moduleIds.join(",");
  useEffect(() => {
    let active = true;
    void Promise.all(moduleIds.map((id) => client.getCommunityList(id))).then((results) => {
      if (!active) return;
      setModules(new Map(results.flatMap((r) => (r.ok ? [[r.data.list.id, r.data.list] as const] : []))));
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, moduleKey]);

  if (missing !== null) return <Unavailable status={missing} gone="This campaign doesn't exist, or you're not in it." failed="Couldn't load the campaign." back={{ href: CAMPAIGNS_PATH, label: "Campaigns" }} navigate={navigate} onRetry={() => void load()} />;
  if (!campaign || !draft) return <p className="muted page-loading">Loading…</p>;
  const gm = campaign.role === "gm";
  const saved = draftOf(campaign);
  const changeCount = gm ? countChanges(saved, draft) : 0;

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    const d = draft;
    const r = await saveCampaign(client, campaign, (latest) => ({
      name: d.name.trim() || latest.name,
      description: d.description.trim() || null,
      state: { ...latest.state, quests: d.quests, log: d.log, factions: d.factions, notes: d.notes.trim() || undefined, characterRule: d.characterRule, pregens: d.pregens, merchants: d.merchants, lore: d.lore },
    }));
    setSaving(false);
    if (!r.ok) return setSaveError(r.error === "campaign_too_large" ? "The campaign is too large to save: shorten the log or notes." : "Couldn't save the campaign.");
    setCampaign(r.data.campaign);
    setDraft(draftOf(r.data.campaign));
    await onChanged();
  };
  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  // A change saved on its own (seats, characters): take the server's campaign, keeping unsaved edits.
  const adopt = (next: Campaign) => {
    setCampaign(next);
    setDraft((d) => (d && changeCount ? d : draftOf(next)));
  };
  const failed = (title: string, r: { message?: string }) => void alertDialog({ title, message: r.message ?? "Something went wrong. Try again in a moment." });
  const removeShown = async (itemId: string) => {
    const r = await client.removeCampaignShown(campaign.id, itemId, readCsrfCookie());
    if (!r.ok) return failed("Couldn't remove it", r);
    setCampaign((c) => (c ? { ...c, state: { ...c.state, shown: c.state.shown.filter((x) => x.id !== itemId) } } : c));
  };

  // Progress is saved as it's ticked; the change shows at once.
  const progress = async (change: CampaignProgressChange) => {
    setCampaign((c) => (c ? { ...c, state: withCampaignProgress(c.state, change) } : c));
    const r = await client.changeCampaignProgress(campaign.id, change, readCsrfCookie());
    if (!r.ok) {
      await alertDialog({ title: "Couldn't save that", message: r.error === "too_many_modules" ? `A campaign runs up to ${CAMPAIGN_LIMITS.modules} modules.` : "The change didn't save; the page shows what's saved now." });
      await load();
      return;
    }
    setCampaign((c) => (c ? { ...c, revision: r.data.revision, state: { ...c.state, modules: c.state.modules.map((m) => (m.listId === change.listId ? r.data.module : m)) } } : c));
  };
  const removeModule = async (listId: string) => {
    const name = modules.get(listId)?.name ?? "this module";
    if (!(await confirmDialog({ title: `Stop running ${name}?`, message: "Its progress in this campaign (sections done, clues found) goes. The module itself stays as it is.", confirmLabel: "Remove it", danger: true }))) return;
    const r = await saveCampaign(client, campaign, (latest) => ({ state: { ...latest.state, modules: latest.state.modules.filter((m) => m.listId !== listId) } }));
    if (!r.ok) return failed(`Couldn't remove ${name}`, r);
    setCampaign(r.data.campaign);
    setDraft((d) => (d && changeCount ? d : draftOf(r.data.campaign)));
  };

  const changePlace = async ({ listId, ...patch }: PlaceChange) => {
    const r = await saveCampaign(client, campaign, (latest) => ({ state: { ...latest.state, places: withCampaignPlace(latest.state.places ?? [], listId, patch) } }));
    if (!r.ok) return failed("Couldn't change that place", r);
    adopt(r.data.campaign);
  };

  const leave = async () => {
    if (!user) return;
    const message = gm ? "You stop GMing it. The owner can invite you again." : "You can join again with an invite code from the GM.";
    if (!(await confirmDialog({ title: `Leave ${campaign.name}?`, message, confirmLabel: "Leave", danger: true }))) return;
    const r = await client.removeCampaignMember(campaign.id, user.id, readCsrfCookie());
    if (!r.ok) return failed("Couldn't leave the campaign", r);
    await onChanged();
    onGone();
  };
  const remove = async () => {
    if (!(await confirmDialog({ title: `Delete ${campaign.name}?`, message: "Its quests, log, faction standing and progress go for good, and the players are no longer in it. Modules and characters stay.", confirmLabel: "Delete campaign", danger: true }))) return;
    const r = await client.deleteCampaign(campaign.id, readCsrfCookie());
    if (!r.ok) return failed("Couldn't delete the campaign", r);
    await onChanged();
    onGone();
  };

  const owner = campaign.isOwner ?? gm;
  const lore = gm ? draft.lore : campaign.state.lore ?? [];
  // Its modules' lore, then its places': the campaign's entry of the same name comes first.
  const places = campaign.places ?? [];
  const moduleLore = [...(campaign.moduleLore ?? []), ...places].filter((m) => m.lore.length);
  const allLore = [...lore, ...moduleLore.flatMap((m) => m.lore)];
  const missingNames = gm
    ? missingLore([draft.description, draft.notes, ...draft.quests.map((q) => q.notes), ...draft.log.map((e) => e.text), ...draft.factions.map((f) => f.notes), ...draft.lore.map((l) => l.text), ...draft.merchants.map((m) => m.notes)], allLore)
    : [];
  const setParty = (party: CampaignState["party"]) => setCampaign((c) => (c ? { ...c, state: { ...c.state, party } } : c));

  return (
    <LoreProvider lore={allLore} author={gm} note={(l) => (gm && !l.shown ? "Players don't see this entry." : null)}>
      <PageHeader
        title={gm ? <input className="module-title-input" value={draft.name} maxLength={120} aria-label="Campaign name" onChange={(e) => set({ name: e.target.value })} /> : campaign.name}
        subtitle={
          gm
            ? `${owner ? "You run this campaign" : `You co-GM this campaign with ${campaign.gm.name ?? "its owner"}`} · ${campaign.seats.length === 1 ? "1 player" : `${campaign.seats.length} players`}`
            : `Run by ${(campaign.gms ?? [campaign.gm]).map((g) => g.name ?? "your GM").join(" and ")}`
        }
        actions={
          <>
            <Menu
              label="Export ▾"
              buttonClassName="ghost"
              align="end"
              items={[
                { label: "Markdown", hint: gm ? "About, quests, session log and factions (as saved), for a recap or a backup" : "What you can see: about, quests, session log, factions", onSelect: () => downloadText(`${fileSlug(campaign.name, "campaign")}.md`, campaignToMarkdown(campaign), "text/markdown;charset=utf-8") },
                gm && { label: "Markdown with GM notes", hint: "Only for you", onSelect: () => downloadText(`${fileSlug(campaign.name, "campaign")}-gm.md`, campaignToMarkdown(campaign, { gmNotes: true }), "text/markdown;charset=utf-8") },
              ]}
            />
            {owner ? <button type="button" className="ghost danger" onClick={() => void remove()}>Delete…</button> : <button type="button" className="ghost" onClick={() => void leave()}>Leave</button>}
          </>
        }
      />

      <Section title="About" description={gm ? "What the players see about the game." : undefined}>
        {gm ? (
          <textarea value={draft.description} maxLength={CAMPAIGN_LIMITS.text} aria-label="About the campaign" placeholder="When you play, where, what to expect, house rules." onChange={(e) => set({ description: e.target.value })} />
        ) : campaign.description ? (
          <LoreText text={campaign.description} />
        ) : (
          <p className="muted">Nothing here yet.</p>
        )}
      </Section>

      <Section title="Players" description={gm ? "Players join with the invite code (or link) and pick their character. Add the ones who won't sign in yourself: you keep their characters, and Owlbear still knows who they are." : undefined}>
        {gm ? (
          <>
            <CampaignGms client={client} campaign={campaign} onChange={adopt} />
            <GmSeats client={client} campaign={campaign} onChange={adopt} />
            <PregensEditor rule={draft.characterRule} pregens={draft.pregens} onChange={(characterRule, pregens) => set({ characterRule, pregens })} />
          </>
        ) : (
          <>
            <MyCharacter app={app} campaign={campaign} onChange={adopt} />
            <ul className="campaign-players">
              {campaign.seats.filter((s) => s.id !== campaign.mySeatId).map((s) => (
                <li key={s.id}>
                  <strong>{s.name}</strong>
                  {s.character ? <> playing {s.character.shared ? <a href={`/character/${encodeURIComponent(s.character.id)}`}>{s.character.name}</a> : s.character.name}</> : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>

      <Section title="The party" description="The crew's shared stash, credits and ship. Anyone in the campaign can change them; recent changes say who did what. In Owlbear, the GM's Loot tab moves things between the stash and loot piles.">
        <CampaignPartySection app={app} campaign={campaign} onParty={setParty} />
      </Section>

      <Section title="Seen at the table" description={gm ? "What you've shown players in Owlbear (handouts, clues, portraits). Players see what was shown to them." : "What the GM has shown you, to read again."}>
        <ShownList items={campaign.state.shown} gm={gm} onRemove={(id) => void removeShown(id)} />
      </Section>

      {gm ? (
        <Section title="Modules" description="The modules you're running, and how far the table has got. Owlbear's Module tab ticks clues and sections here as you play once the room is linked to this campaign.">
          <ModulesProgress app={app} campaign={campaign} modules={modules} onProgress={(c) => void progress(c)} onRemove={(id) => void removeModule(id)} onOpen={(id) => void navigate(`${MODULES_PATH}/${encodeURIComponent(id)}`)} />
        </Section>
      ) : moduleIds.some((id) => modules.has(id)) ? (
        <Section title="Modules">
          <ul>
            {moduleIds.filter((id) => modules.has(id)).map((id) => (
              <li key={id}>
                <AppLink href={`${MODULES_PATH}/${encodeURIComponent(id)}`} navigate={navigate}>{modules.get(id)!.name}</AppLink>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {gm ? (
        <Section title="Places" description="Where it's set: your modules' places, what those are inside, and any you add. Tick Shown when the crew gets there: players then see its description, and the lore and shops its author lets players read.">
          <CampaignPlacesEditor app={app} campaign={campaign} merchants={draft.merchants} onChange={(c) => void changePlace(c)} onAddMerchant={(m) => set({ merchants: [...draft.merchants, { ...m, id: newCampaignItemId(), shown: false }] })} />
        </Section>
      ) : places.length ? (
        <Section title="Places"><CampaignPlacesView places={places} /></Section>
      ) : null}

      <Section title="Quests" description={gm ? "Ticked Shown: players see it." : undefined}>
        {gm ? <QuestsEditor quests={draft.quests} onChange={(quests) => set({ quests })} /> : <QuestsView quests={campaign.state.quests} />}
      </Section>

      <Section title="Session log" description={gm ? "What happened each session, and milestones. Ticked Shown: players see it." : undefined}>
        {gm ? <LogEditor log={draft.log} onChange={(log) => set({ log })} /> : <LogView log={campaign.state.log} />}
      </Section>

      <CampaignRecapsSection client={client} campaign={campaign} navigate={navigate} />

      <Section title="Factions" description={gm ? "Where the party stands with each faction. Ticked Shown: players see it." : undefined}>
        {gm ? <FactionsEditor factions={draft.factions} onChange={(factions) => set({ factions })} /> : <FactionsView factions={campaign.state.factions} />}
      </Section>

      <Section title="Lore" description={gm ? "People, places, things and rumours. Ticked Shown: players see it. Link one from any text with [[Name]]." : undefined}>
        {gm ? (
          <LoreEditor
            lore={draft.lore}
            missing={missingNames}
            onChange={(lore) => set({ lore })}
            shown={{ label: "Shown", hint: "Players see it" }}
            placeholder="What the crew knows (or what's true, if it isn't shown)"
            where="any text here (quests, the log, factions, notes, journals)"
          />
        ) : lore.length || !moduleLore.length ? <LoreView lore={lore} /> : null}
        {moduleLore.map((m) => (
          <details key={m.listId} className="module-lore" open={!gm}>
            <summary>From {m.name}</summary>
            <LoreView
              lore={m.lore}
              mark={gm ? (l) => (l.shown ? "Players know it" : null) : undefined}
              action={gm ? (l) => (findLore(draft.lore, l.name) ? null : <button type="button" className="ghost small" title="A copy of your own, to change or show to players" onClick={() => set({ lore: [...draft.lore, { id: newCampaignItemId(), name: l.name, ...(l.text ? { text: l.text } : {}), shown: false }] })}>Add to the campaign</button>) : undefined}
            />
          </details>
        ))}
      </Section>

      {gm || (campaign.state.merchants ?? []).length ? (
        <Section title="Merchants" description={gm ? "Shops to open in Owlbear's Loot tab when the crew walks in: prices, what's for sale. Ticked Shown: players see the name, notes and prices." : undefined}>
          {gm ? <MerchantsEditor merchants={draft.merchants} catalog={catalog} onChange={(merchants) => set({ merchants })} /> : <MerchantsView merchants={campaign.state.merchants ?? []} />}
        </Section>
      ) : null}

      <Section title="Downtime" description={gm ? "Between sessions: open it, players write what their characters do, you answer each. Players see only their own." : "What your character does between sessions."}>
        <CampaignDowntimeSection client={client} campaign={campaign} onChange={adopt} />
      </Section>

      <Section title="Journal" description="Your own notes on the campaign. Only you see an entry unless you share it with the table.">
        <CampaignJournalSection client={client} campaign={campaign} />
      </Section>

      {gm ? (
        <Section title="GM notes" description={owner ? "Only you and your co-GMs see these." : "Only the GMs see these."}>
          <textarea value={draft.notes} maxLength={CAMPAIGN_LIMITS.notes} rows={8} aria-label="GM notes" onChange={(e) => set({ notes: e.target.value })} />
        </Section>
      ) : null}

      {gm ? <SaveBar count={changeCount} saving={saving} error={saveError} onSave={() => void save()} onDiscard={() => setDraft(draftOf(campaign))} leaveMessage="Discard your unsaved changes to this campaign?" /> : null}
    </LoreProvider>
  );
}

function ModulesProgress(props: { app: BuilderApp; campaign: Campaign; modules: Map<string, ModuleInfo>; onProgress: (c: CampaignProgressChange) => void; onRemove: (listId: string) => void; onOpen: (listId: string) => void }) {
  const { app, campaign, modules } = props;
  const [choices, setChoices] = useState<Array<Pick<NpcList, "id" | "name">>>([]);
  const [adding, setAdding] = useState("");
  useEffect(() => {
    void app.platformClient.listNpcLists().then((r) => {
      if (!r.ok) return;
      const all = [...r.data.items.filter(isModuleList), ...(r.data.following ?? []).filter(isModuleList)];
      setChoices(all.map((l) => ({ id: l.id, name: l.name })));
    });
  }, [app.platformClient]);
  const running = new Set(campaign.state.modules.map((m) => m.listId));
  const [open, setOpen] = useState<string | null>(null);
  const firstOpen = useRef(false);
  useEffect(() => {
    if (!firstOpen.current && campaign.state.modules.length === 1) {
      firstOpen.current = true;
      setOpen(campaign.state.modules[0].listId);
    }
  }, [campaign.state.modules]);

  return (
    <div className="stack">
      {campaign.state.modules.map((m) => {
        const info = modules.get(m.listId);
        const sections = info?.module?.sections ?? [];
        const { done, total } = campaignModuleProgress(campaignModule(campaign.state, m.listId), sections.map((s) => s.id));
        const clueCount = sections.reduce((n, s) => n + s.blocks.filter((b) => b.type === "clue").length, 0);
        return (
          <div key={m.listId} className="campaign-module card-inset">
            <div className="inline wrap">
              <button type="button" className="link-button" aria-expanded={open === m.listId} onClick={() => setOpen(open === m.listId ? null : m.listId)}>
                {open === m.listId ? "▾" : "▸"} <strong>{info?.name ?? "A module you can't open any more"}</strong>
              </button>
              <span className="muted">
                {total ? `${done} of ${total} sections done` : "No sections"}
                {clueCount ? ` · ${m.found.length} of ${clueCount} clues found` : ""}
                {m.current && sections.find((s) => s.id === m.current) ? ` · now at ${sections.find((s) => s.id === m.current)!.title}` : ""}
              </span>
              {total ? <progress max={total} value={done} aria-label="Sections done" /> : null}
              <span style={{ marginLeft: "auto" }} className="inline">
                {info ? <button type="button" className="ghost small" onClick={() => props.onOpen(m.listId)}>Open</button> : null}
                <button type="button" className="ghost small" onClick={() => props.onRemove(m.listId)}>Remove</button>
              </span>
            </div>
            {open === m.listId && sections.length ? (
              <ul className="campaign-sections">
                {sections.map((s) => {
                  const isDone = m.sectionsDone.includes(s.id);
                  const clues = s.blocks.filter((b) => b.type === "clue");
                  return (
                    <li key={s.id} className={m.current === s.id ? "current" : undefined}>
                      <label className="inline-check">
                        <input type="checkbox" checked={isDone} onChange={(e) => props.onProgress({ listId: m.listId, sectionsDone: e.target.checked ? { add: [s.id] } : { remove: [s.id] } })} />
                        {s.title}
                      </label>
                      {clues.length ? <small className="muted"> {clues.filter((c) => m.found.includes(c.id)).length}/{clues.length} clues</small> : null}
                      {m.current === s.id ? (
                        <span className="tag-chip">Now</span>
                      ) : (
                        <button type="button" className="link-button small" onClick={() => props.onProgress({ listId: m.listId, current: s.id })}>Play is here</button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        );
      })}
      <div className="inline wrap">
        <select value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Module to add">
          <option value="">Add a module you have or follow…</option>
          {choices.filter((c) => !running.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button
          type="button"
          disabled={!adding}
          onClick={() => {
            props.onProgress({ listId: adding });
            setAdding("");
          }}
        >
          Add
        </button>
      </div>
    </div>
  );
}

// ---- quests, log, factions ------------------------------------------------------------------------

function ShownToggle({ shown, onChange }: { shown: boolean; onChange: (shown: boolean) => void }) {
  return (
    <label className="inline-check" title="Players see it">
      <input type="checkbox" checked={shown} onChange={(e) => onChange(e.target.checked)} /> Shown
    </label>
  );
}

function QuestsEditor({ quests, onChange }: { quests: CampaignQuest[]; onChange: (q: CampaignQuest[]) => void }) {
  const patch = (id: string, p: Partial<CampaignQuest>) => onChange(quests.map((q) => (q.id === id ? { ...q, ...p } : q)));
  return (
    <div className="stack">
      {quests.map((q, i) => (
        <div key={q.id} className="campaign-row card-inset">
          <div className="story-row">
            <input value={q.title} maxLength={200} aria-label="Quest" onChange={(e) => patch(q.id, { title: e.target.value })} />
            <MoveButtons label={q.title} index={i} count={quests.length} onMove={(to) => onChange(moveItem(quests, i, to))} />
            <select value={q.status} aria-label={`${q.title} status`} onChange={(e) => patch(q.id, { status: e.target.value as CampaignQuestStatus })}>
              {(Object.keys(CAMPAIGN_QUEST_STATUS_LABEL) as CampaignQuestStatus[]).map((s) => <option key={s} value={s}>{CAMPAIGN_QUEST_STATUS_LABEL[s]}</option>)}
            </select>
            <ShownToggle shown={q.shown} onChange={(shown) => patch(q.id, { shown })} />
            <button type="button" className="ghost icon-button" aria-label={`Remove ${q.title}`} onClick={() => onChange(quests.filter((x) => x.id !== q.id))}>×</button>
          </div>
          <textarea value={q.notes ?? ""} maxLength={CAMPAIGN_LIMITS.text} placeholder="Notes (who gave it, the reward)" rows={2} onChange={(e) => patch(q.id, { notes: e.target.value || undefined })} />
        </div>
      ))}
      <div>
        <button type="button" className="ghost" disabled={quests.length >= CAMPAIGN_LIMITS.quests} onClick={() => onChange([...quests, { id: newCampaignItemId(), title: "New quest", status: "open", shown: false }])}>Add a quest</button>
      </div>
    </div>
  );
}

function QuestsView({ quests }: { quests: CampaignQuest[] }) {
  if (!quests.length) return <p className="muted">No quests yet.</p>;
  return (
    <ul className="campaign-list">
      {quests.map((q) => (
        <li key={q.id}>
          <span className="tag-chip">{CAMPAIGN_QUEST_STATUS_LABEL[q.status]}</span> <strong>{q.title}</strong>
          {q.notes ? <LoreText text={q.notes} className="pre-wrap muted" /> : null}
        </li>
      ))}
    </ul>
  );
}

function LogEditor({ log, onChange }: { log: CampaignLogEntry[]; onChange: (l: CampaignLogEntry[]) => void }) {
  const patch = (id: string, p: Partial<CampaignLogEntry>) => onChange(log.map((e) => (e.id === id ? { ...e, ...p } : e)));
  const add = (kind: CampaignLogEntry["kind"]) =>
    onChange([{ id: newCampaignItemId(), kind, date: todayIso(), title: kind === "milestone" ? "Milestone" : `Session ${log.filter((e) => e.kind === "session").length + 1}`, shown: false }, ...log]);
  return (
    <div className="stack">
      <div className="inline wrap">
        <button type="button" className="ghost" disabled={log.length >= CAMPAIGN_LIMITS.log} onClick={() => add("session")}>Add a session</button>
        <button type="button" className="ghost" disabled={log.length >= CAMPAIGN_LIMITS.log} onClick={() => add("milestone")}>Add a milestone</button>
      </div>
      {log.map((e) => (
        <div key={e.id} className="campaign-row card-inset">
          <div className="story-row">
            <span className="tag-chip">{e.kind === "milestone" ? "Milestone" : "Session"}</span>
            <input type="date" value={e.date} aria-label="Date" style={{ maxWidth: 170 }} onChange={(x) => patch(e.id, { date: x.target.value || todayIso() })} />
            <input value={e.title} maxLength={200} aria-label="Title" onChange={(x) => patch(e.id, { title: x.target.value })} />
            <ShownToggle shown={e.shown} onChange={(shown) => patch(e.id, { shown })} />
            <button type="button" className="ghost icon-button" aria-label={`Remove ${e.title}`} onClick={() => onChange(log.filter((x) => x.id !== e.id))}>×</button>
          </div>
          <textarea value={e.text ?? ""} maxLength={CAMPAIGN_LIMITS.text} rows={3} placeholder="What happened" onChange={(x) => patch(e.id, { text: x.target.value || undefined })} />
        </div>
      ))}
    </div>
  );
}

function LogView({ log }: { log: CampaignLogEntry[] }) {
  if (!log.length) return <p className="muted">Nothing logged yet.</p>;
  return (
    <ul className="campaign-list">
      {log.map((e) => (
        <li key={e.id}>
          <small className="muted">{e.date}</small> {e.kind === "milestone" ? <span className="tag-chip">Milestone</span> : null} <strong>{e.title}</strong>
          {e.text ? <LoreText text={e.text} /> : null}
        </li>
      ))}
    </ul>
  );
}

function FactionsEditor({ factions, onChange }: { factions: CampaignFaction[]; onChange: (f: CampaignFaction[]) => void }) {
  const patch = (id: string, p: Partial<CampaignFaction>) => onChange(factions.map((f) => (f.id === id ? { ...f, ...p } : f)));
  return (
    <div className="stack">
      {factions.map((f, i) => (
        <div key={f.id} className="campaign-row card-inset">
          <div className="story-row">
            <input value={f.name} maxLength={120} aria-label="Faction" onChange={(e) => patch(f.id, { name: e.target.value })} />
            <MoveButtons label={f.name} index={i} count={factions.length} onMove={(to) => onChange(moveItem(factions, i, to))} />
            <label className="inline">
              <input type="range" min={-3} max={3} step={1} value={f.standing} aria-label={`Standing with ${f.name}`} onChange={(e) => patch(f.id, { standing: Number(e.target.value) })} style={{ width: 140 }} />
              <span className="campaign-standing" data-standing={f.standing}>{CAMPAIGN_STANDING_LABEL[f.standing]}</span>
            </label>
            <ShownToggle shown={f.shown} onChange={(shown) => patch(f.id, { shown })} />
            <button type="button" className="ghost icon-button" aria-label={`Remove ${f.name}`} onClick={() => onChange(factions.filter((x) => x.id !== f.id))}>×</button>
          </div>
          <textarea value={f.notes ?? ""} maxLength={CAMPAIGN_LIMITS.text} rows={2} placeholder="Why they feel that way" onChange={(e) => patch(f.id, { notes: e.target.value || undefined })} />
        </div>
      ))}
      <div>
        <button type="button" className="ghost" disabled={factions.length >= CAMPAIGN_LIMITS.factions} onClick={() => onChange([...factions, { id: newCampaignItemId(), name: "New faction", standing: 0, shown: false }])}>Add a faction</button>
      </div>
    </div>
  );
}

function FactionsView({ factions }: { factions: CampaignFaction[] }) {
  if (!factions.length) return <p className="muted">No factions yet.</p>;
  return (
    <ul className="campaign-list">
      {factions.map((f) => (
        <li key={f.id}>
          <strong>{f.name}</strong> <span className="campaign-standing" data-standing={f.standing}>{CAMPAIGN_STANDING_LABEL[f.standing]}</span>
          {f.notes ? <LoreText text={f.notes} className="pre-wrap muted" /> : null}
        </li>
      ))}
    </ul>
  );
}
