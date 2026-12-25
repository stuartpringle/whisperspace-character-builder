import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isModuleList, isPlaceList, moduleFlow, moduleHasTool, newerVersion, sectionMembers, settingLore, updatesThemselves, versionNotes, type CommunityNpcList, type ModuleChanges, type ModuleVersion } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { PageHeader } from "../ui/PageHeader";
import { MODULES_PATH, PLACES_PATH } from "../app/paths";
import { Redirect } from "../ui/Redirect";
import { MerchantsView } from "../campaigns/CampaignMerchants";
import { PlacePath, PlacesInside, PlayerMaps, usePlaceSurroundings } from "../places/PlaceParts";
import { useShowGm } from "../ui/showGm";
import { modulePath } from "./ModuleCard";
import { Section } from "../ui/Section";
import { Modal } from "../ui/Modal";
import { readCsrfCookie } from "../platform/characterApi";
import { memberKey, moduleFacts, useModuleMembers, type ModuleMember } from "./moduleMembers";
import { membersByKey, useOuterLore, useSetting, useSettingSources } from "../places/useSetting";
import { useOfficialEntries } from "../catalog/officialEntries";
import { LoreProvider, LoreText } from "../lore/LoreText";
import { LoreView } from "../lore/LoreEditor";
import { SectionLeadsView, StoryView, WaysIn } from "./ModuleStory";
import { SectionBlocksView } from "./SectionBlocks";
import { SectionOnMaps } from "./MapKey";
import { ModuleFilesView, useOpenModuleFile } from "./ModuleFiles";
import { BuyModuleLink, LockedModuleView } from "./ModuleAccess";
import { hiddenNote, moderationItems } from "../ui/reportDialog";
import { Menu } from "../ui/Menu";
import { copyLink } from "../ui/copyLink";
import { AppLink } from "../ui/AppLink";
import { RunInCampaignDialog } from "./RunInCampaign";
import { Unavailable } from "../ui/Unavailable";
import { alertDialog } from "../ui/dialogs";
import { useFlash } from "../ui/useFlash";

/** Someone else's module or place: what's in it, following it, and which version you're on. A place's GM content waits to be asked for. */
export function ModuleView({ app, listId, onChanged, preview = false }: { app: BuilderApp; listId: string; onChanged: () => Promise<void> | void; preview?: boolean }) {
  const { platformClient: client, user, homebrew, setAuthDialogOpen, navigate } = app;
  const [list, setList] = useState<CommunityNpcList | null>(null);
  const [missing, setMissing] = useState<number | null>(null); // the failed load's status
  const [versions, setVersions] = useState<ModuleVersion[]>([]);
  const officialEntries = useOfficialEntries(app);
  const { members, reload: reloadMembers } = useModuleMembers(client, list && !list.gmHidden && !list.locked ? listId : null, list?.official, officialEntries);
  const [changes, setChanges] = useState<{ from: ModuleVersion; to: ModuleVersion; changes: ModuleChanges } | null>(null);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [copied, flashCopied] = useFlash();
  /** Your own NPCs copied from somewhere (sourceNpcId): "my version" of this module's NPCs. */
  const [myNpcCopies, setMyNpcCopies] = useState<Array<{ name: string; sourceId: string }>>([]);
  useEffect(() => {
    if (!user) return setMyNpcCopies([]);
    let active = true;
    void client.listNpcs("mine").then((r) => {
      if (active && r.ok) setMyNpcCopies(r.data.items.filter((n) => n.sourceNpcId).map((n) => ({ name: n.name, sourceId: n.sourceNpcId! })));
    });
    return () => {
      active = false;
    };
  }, [client, user]);

  const [showGm, setShowGm] = useShowGm();
  // Your own, previewed: as players see it, until asked.
  const [previewGm, setPreviewGm] = useState(false);
  const gm = preview ? previewGm : showGm;
  // Only the latest load counts: a late answer with the GM content mustn't replace one without it.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const turn = ++latest.current;
    const [got, vs] = await Promise.all([client.getCommunityList(listId, { gm }), client.getModuleVersions(listId)]);
    if (turn !== latest.current) return;
    if (!got.ok) return setMissing(got.status);
    setMissing(null);
    setList(got.data.list);
    if (vs.ok) setVersions(vs.data.items);
  }, [client, listId, gm]);
  useEffect(() => void load(), [load]);

  // Where it's set: the places it uses, and what those are inside.
  const { setting } = useSetting(client, list?.module?.places);
  const sources = useSettingSources(setting, officialEntries);
  const byKey = useMemo(() => membersByKey(members, sources), [members, sources]);
  const memberHref = (m: ModuleMember) => (m.href ? `${m.href}?list=${encodeURIComponent(m.place?.id ?? listId)}` : null);
  const memberName = (m: ModuleMember) => {
    const href = memberHref(m);
    return <><span className="tag-chip">{m.kindLabel}</span> {href ? <a href={href}>{m.name}</a> : m.name}{m.place ? <small className="muted"> in {m.place.name}</small> : null}</>;
  };
  const flow = useMemo(() => moduleFlow({ sections: list?.module?.sections ?? [] }), [list?.module?.sections]);
  const paths = !!list?.module && moduleHasTool(list.module, "paths");
  const openFile = useOpenModuleFile(client, listId);
  const isPlace = list ? isPlaceList(list) : window.location.pathname.startsWith(PLACES_PATH);
  const noun = isPlace ? "place" : "module";
  const base = isPlace ? PLACES_PATH : MODULES_PATH;
  const around = usePlaceSurroundings(client, listId, isPlace);
  const outerLore = useOuterLore(client, listId, gm, isPlace);
  if (missing !== null) return <Unavailable status={missing} gone={`This ${noun} doesn't exist or isn't shared.`} failed={`Couldn't load the ${noun}.`} back={{ href: base, label: isPlace ? "Places" : "Modules" }} navigate={navigate} onRetry={() => void load()} />;
  if (!list) return <p className="muted page-loading">Loading…</p>;
  // Places and modules have pages of their own (an old link, a report's).
  if (!window.location.pathname.startsWith(base) && (isPlace || isModuleList(list))) return <Redirect to={modulePath(list)} navigate={navigate} />;
  const module = list.module;
  const place = module?.place;
  /** A place's GM content is on the page (a module's always is). */
  const gmShown = !list.gmHidden;
  const reportTarget = { client, type: "list" as const, id: listId, name: list.name };
  const newer = list.following ? newerVersion(list) : null;
  const updated = list.updated ?? [];
  const automatic = updatesThemselves(user?.preferences);

  const follow = async (versionId?: string, stay?: boolean) => {
    if (!user) return setAuthDialogOpen(true);
    setBusy(true);
    const result = await client.followList(listId, readCsrfCookie(), versionId, stay);
    setBusy(false);
    if (!result.ok) return void alertDialog({ title: "Couldn't follow it", message: result.message ?? "Something went wrong. Try again in a moment." });
    if (isPlace) await load();
    else setList(result.data.list);
    setChanges(null);
    await reloadMembers();
    await onChanged();
  };
  /** They've read what's new, up to the version on the page. */
  const markRead = async () => {
    setBusy(true);
    const result = await client.markListSeen(listId, readCsrfCookie(), list.version?.id);
    setBusy(false);
    if (!result.ok) return void alertDialog({ title: "Couldn't save that", message: result.message ?? "Something went wrong. Try again in a moment." });
    setList({ ...list, updated: undefined, updatedFrom: undefined });
    setChanges(null);
    await onChanged();
  };
  const unfollow = async () => {
    const result = await client.unfollowList(listId, readCsrfCookie());
    if (!result.ok) return void alertDialog({ title: "Couldn't unfollow it", message: result.message ?? "Something went wrong. Try again in a moment." });
    if (isPlace) await load();
    else setList(result.data.list);
    await onChanged();
  };
  const showChanges = async (from: ModuleVersion, to: ModuleVersion) => {
    const result = await client.getModuleChanges(listId, from.id, to.id, { gm: !isPlace || gmShown });
    if (!result.ok) return void alertDialog({ title: "Couldn't load the changes", message: "Try again in a moment." });
    setChanges({ from, to, changes: result.data });
  };

  const lore = module?.lore ?? [];
  const inSections = new Set((module?.sections ?? []).flatMap((sec) => sectionMembers(sec).map(memberKey)));
  const unplaced = members.filter((m) => !inSections.has(memberKey(m)));
  return (
    <LoreProvider lore={[...lore, ...settingLore(setting.places), ...outerLore]} author={false} note={(l) => (l.shown ? (gmShown ? (isPlace ? "Players may read this." : "Players know this from the start.") : null) : null)}>
      {around ? <PlacePath path={around.path} navigate={navigate} /> : null}
      <PageHeader
        title={list.name}
        subtitle={[list.author ? `By ${list.author}` : null, module ? moduleFacts({ ...module, places: undefined }) : null, list.version ? `Version ${list.version.label}` : null, `${list.followers} following`].filter(Boolean).join(" · ")}
        actions={
          <>
            {copied ? <span className="muted" role="status">Link copied</span> : null}
            {place ? (
              <button type="button" className="ghost" aria-pressed={gmShown} title={gmShown ? undefined : "What's really going on, NPCs, sections: spoilers if you're playing here"} onClick={() => (preview ? setPreviewGm : setShowGm)(!gmShown)}>
                {gmShown ? "Hide GM content" : "Show GM content"}
              </button>
            ) : null}
            {module && gmShown && !list.locked ? <a className="button ghost" href={`${base}/${encodeURIComponent(listId)}/print`} target="_blank" rel="noopener">Export (PDF, Markdown)</a> : null}
            {preview ? null : list.following ? (
              <button type="button" className="ghost" onClick={() => void unfollow()}>Unfollow</button>
            ) : list.visibility === "public" && !list.locked ? (
              <button type="button" disabled={busy} onClick={() => void follow()}>Follow</button>
            ) : null}
            <Menu
              label="⋯"
              ariaLabel={`More for ${list.name}`}
              buttonClassName="ghost icon-button"
              align="end"
              items={[
                { label: "Copy link", hint: list.visibility === "public" ? undefined : "Private: only you can open it", onSelect: () => void copyLink(`${window.location.origin}${base}/${encodeURIComponent(listId)}`, `Link to this ${noun}`).then((ok) => ok && flashCopied()) },
                module && !isPlace && !list.locked && { label: "Run in a campaign…", hint: "Track the sections played and clues found", onSelect: () => (user ? setRunning(true) : setAuthDialogOpen(true)) },
                ...(preview ? [] : moderationItems(list.hidden ? null : reportTarget, user, () => void load(), () => setAuthDialogOpen(true))),
              ]}
            />
          </>
        }
      />
      {preview ? (
        <p className="notice">
          This is how others see your {noun}.{" "}
          <AppLink href={`${base}/${encodeURIComponent(listId)}`} navigate={navigate}>Back to editing</AppLink>
        </p>
      ) : null}
      {updated.length ? (
        <div className="notice module-update" role="status">
          <p>Updated to version {updated[0]!.label} since you last looked.</p>
          <ul>{versionNotes(updated).slice(0, 6).map((n) => <li key={n}>{n}</li>)}</ul>
          <div className="inline wrap">
            <button type="button" disabled={busy} onClick={() => void markRead()}>Got it</button>
            {list.updatedFrom ? <button type="button" className="ghost" onClick={() => void showChanges(list.updatedFrom!, updated[0]!)}>See what changed</button> : null}
          </div>
        </div>
      ) : null}
      {newer ? (
        <p className="notice module-update">
          Version {newer.label} is out ({list.stay ? "you're staying on" : "you're on"} {list.version!.label}).{" "}
          <button type="button" className="link-button" onClick={() => void showChanges(list.version!, newer)}>What changed?</button>
        </p>
      ) : null}
      {module?.cover ? <img className="module-cover" src={module.cover} alt="" /> : null}
      {list.hidden ? <p className="npc-error" role="note">{hiddenNote(list.owned)}</p> : null}
      {module?.blurb ? <p className="module-blurb">{module.blurb}</p> : list.description ? <p className="module-blurb">{list.description}</p> : null}
      {module?.places?.length ? (
        <p>
          Set in {module.places.map((p, i) => <span key={p.id}>{i ? ", " : ""}<AppLink href={`${PLACES_PATH}/${encodeURIComponent(p.id)}`} navigate={navigate}>{p.name}</AppLink></span>)}.
        </p>
      ) : null}
      {place?.about ? <LoreText text={place.about} className="module-notes" /> : null}
      {!isPlace && !preview && !list.following && !list.locked && list.visibility === "public" ? <p className="muted">Open anything below to look it over. Follow it to use its NPCs, encounters, handouts and loot in the builder and in Owlbear. {automatic ? "New versions reach you by themselves, with a note on what changed." : "You stay on the version you follow until you update it."}</p> : null}

      {list.product?.have ? <p><span className="tag-chip">You have this module</span></p> : null}
      <BuyModuleLink list={list} navigate={navigate} />
      {list.locked ? <LockedModuleView list={list} navigate={navigate} /> : null}

      {module && !list.locked ? (
        <StoryView
          module={module}
          handoutLink={(id) => {
            const m = byKey.get(memberKey({ type: "homebrew", id }));
            return m ? { name: m.name, href: memberHref(m) } : null;
          }}
        />
      ) : null}

      {place && !gmShown ? <PlayerMaps client={client} listId={listId} files={module?.files ?? []} /> : null}
      {around ? <PlacesInside inside={around.inside} navigate={navigate} /> : null}
      {place?.merchants?.length ? (
        <Section title="For sale here"><MerchantsView merchants={place.merchants} markHidden={gmShown} /></Section>
      ) : null}

      {module?.files?.length && gmShown ? (
        <Section title="Files">
          <ModuleFilesView client={client} listId={listId} files={module.files} sections={module.sections} mapKey={moduleHasTool(module, "mapkey")} />
        </Section>
      ) : null}

      {(list.locked ? [] : module?.sections ?? []).map((section) => (
        <Section key={section.id} title={section.title}>
          {paths ? <WaysIn links={flow.links.get(section.id)} /> : null}
          {module && moduleHasTool(module, "mapkey") ? <SectionOnMaps module={module} sectionId={section.id} /> : null}
          <SectionBlocksView
            section={section}
            sections={module?.sections ?? []}
            paths={paths}
            source={{ module: module ?? {}, setting: setting.places }}
            onOpenFile={(f, from) => void openFile(f, from)}
            member={(ref) => {
              const m = byKey.get(memberKey(ref));
              return m ? memberName(m) : null;
            }}
          />
          {paths ? <SectionLeadsView section={section} sections={module?.sections ?? []} /> : null}
        </Section>
      ))}

      {place && gmShown && unplaced.length ? (
        <Section title="Who and what's here">
          <ul className="module-items">
            {unplaced.map((m) => (
              <li key={memberKey(m)} className="module-item">{memberName(m)}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      {lore.length ? (
        <Section title="Lore">
          <LoreView lore={lore} mark={gmShown ? (l) => (l.shown ? (isPlace ? "Players may read it" : "Players know it") : null) : undefined} />
        </Section>
      ) : null}

      {versions.length ? (
        <Section title="Versions">
          {list.following ? (
            <p className="muted">
              {list.stay
                ? <>You're staying on version {list.version?.label}. <button type="button" className="link-button" disabled={busy} onClick={() => void follow()}>Keep it up to date instead</button></>
                : automatic
                  ? <>New versions reach you by themselves. Pick an older one to stay on it{list.version ? <>, or <button type="button" className="link-button" disabled={busy} onClick={() => void follow(list.version!.id, true)}>stay on this one</button></> : null}.</>
                  : <>You stay on your version until you update it (<AppLink href="/settings" navigate={navigate}>Settings</AppLink>).</>}
            </p>
          ) : null}
          <ul className="module-versions">
            {versions.map((v) => (
              <li key={v.id}>
                <strong>{v.label}</strong> <small className="muted">{new Date(v.createdAt).toLocaleDateString()}</small>
                {list.version?.id === v.id ? <span className="tag-chip">{list.following ? (list.stay ? "You're staying on this one" : "You're on this one") : "Showing"}</span> : list.following ? (
                  <button type="button" className="ghost" disabled={busy} onClick={() => void follow(v.id)}>Use this version</button>
                ) : null}
                {v.changelog ? <p>{v.changelog}</p> : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {changes ? (
        <ChangesDialog
          changes={changes.changes}
          from={changes.from.label}
          to={changes.to.label}
          changelog={versionNotes(versions.filter((v) => v.number > changes.from.number && v.number <= changes.to.number))}
          mine={[...homebrew.items.filter((i) => i.owned && i.sourceId).map((i) => ({ name: i.name, sourceId: i.sourceId! })), ...myNpcCopies]}
          busy={busy}
          // Already on the new one: read, or go back. Otherwise: update, or stay.
          yes={changes.to.id === list.version?.id ? { label: "Got it", run: markRead } : { label: `Update to ${changes.to.label}`, run: () => follow() }}
          no={changes.to.id === list.version?.id ? { label: `Go back to ${changes.from.label} and stay on it`, run: () => follow(changes.from.id) } : { label: `Stay on ${changes.from.label}`, run: () => setChanges(null) }}
          onClose={() => setChanges(null)}
        />
      ) : null}
      {running ? <RunInCampaignDialog app={app} listId={listId} name={list.name} onClose={() => setRunning(false)} /> : null}
    </LoreProvider>
  );
}

function ChangesDialog(props: {
  changes: ModuleChanges;
  from: string;
  to: string;
  changelog: string[];
  mine: Array<{ name: string; sourceId: string }>;
  busy: boolean;
  yes: { label: string; run: () => void };
  no: { label: string; run: () => void };
  onClose: () => void;
}) {
  const { changes } = props;
  const touched = new Set([...changes.changed, ...changes.removed].map((c) => c.id));
  const yours = props.mine.filter((m) => touched.has(m.sourceId));
  const group = (label: string, items: ModuleChanges["added"]) =>
    items.length ? (
      <div>
        <strong>{label}</strong>
        <ul>{items.map((i) => <li key={`${i.type}:${i.id}`}>{i.name}</li>)}</ul>
      </div>
    ) : null;
  return (
    <Modal title={`What changed: ${props.from} → ${props.to}`} onClose={props.onClose}>
      <div className="module-changes">
        {props.changelog.length ? <ul className="muted">{props.changelog.map((c) => <li key={c}>{c}</li>)}</ul> : null}
        {group("New", changes.added)}
        {group("Changed", changes.changed)}
        {group("Removed", changes.removed)}
        {changes.gmHidden ? <p className="muted">{changes.gmHidden === 1 ? "One more thing" : `${changes.gmHidden} more things`} for GMs changed. Show GM content to see {changes.gmHidden === 1 ? "it" : "them"}.</p> : null}
        {changes.sectionsChanged ? <p className="muted">The module itself changed: its details, story, clocks or sections.</p> : null}
        {yours.length ? (
          <p className="notice">
            You have your own version of {yours.map((y) => y.name).join(", ")}, which the author changed or removed. Yours stays as it is; discard yours to use the new one.
          </p>
        ) : null}
        <div className="inline">
          <button type="button" disabled={props.busy} onClick={props.yes.run}>{props.yes.label}</button>
          <button type="button" className="ghost" disabled={props.busy} onClick={props.no.run}>{props.no.label}</button>
        </div>
      </div>
    </Modal>
  );
}
