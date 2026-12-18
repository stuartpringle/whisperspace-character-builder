import { useCallback, useEffect, useState, type MouseEvent } from "react";
import type { CommunityNpcList, NpcList } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { MODULES_PATH, BESTIARY_PATH, HANDOUTS_PATH } from "../app/paths";
import { PageShell } from "../app/chrome/PageShell";
import { PageHeader } from "../ui/PageHeader";
import { Section } from "../ui/Section";
import { useDocumentTitle } from "../ui/useDocumentTitle";
import { readCsrfCookie } from "../platform/characterApi";
import { ModuleEditor } from "./ModuleEditor";
import { ModuleView } from "./ModuleView";
import { moduleFacts } from "./moduleMembers";
import { FindModules } from "./FindModules";

// /modules: adventures and campaigns. A module is one of your lists with a cover, blurb, sections
// and published versions (rules-api modules.php). /modules/:id edits your own, or reads someone
// else's (follow it, pick a version, see what changed).

const plainClick = (e: MouseEvent) => e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
const routeId = () => {
  const [, , id] = window.location.pathname.split("/");
  return id ? decodeURIComponent(id) : null;
};

export function ModulesPage({ app }: { app: BuilderApp }) {
  const { platformClient: client, user, navigate } = app;
  const [id, setId] = useState<string | null>(routeId);
  useEffect(() => {
    const onPop = () => setId(routeId());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const [own, setOwn] = useState<NpcList[]>([]);
  const [following, setFollowing] = useState<CommunityNpcList[]>([]);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    if (!user) return setLoaded(true);
    const result = await client.listNpcLists();
    if (result.ok) {
      setOwn(result.data.items);
      setFollowing(result.data.following ?? []);
    }
    setLoaded(true);
  }, [client, user]);
  useEffect(() => void load(), [load]);
  useDocumentTitle("Modules");
  const [pick, setPick] = useState("");
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const ownList = id ? own.find((l) => l.id === id) : undefined;
  if (id && (!loaded || ownList)) {
    return (
      <PageShell app={app}>
        {ownList ? <ModuleEditor app={app} list={ownList} onChanged={load} /> : <p className="muted page-loading">Loading…</p>}
      </PageShell>
    );
  }
  if (id) return <PageShell app={app}><ModuleView app={app} listId={id} onChanged={load} /></PageShell>;

  const link = (href: string) => (e: MouseEvent) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    void navigate(href);
  };
  const card = (list: NpcList | CommunityNpcList, byline: string) => {
    // Browsing gives a card (the module's details without sections) instead of the module.
    const details = list.module ?? ("card" in list ? list.card : null);
    return (
    <a key={list.id} className="module-card" href={`${MODULES_PATH}/${encodeURIComponent(list.id)}`} onClick={link(`${MODULES_PATH}/${encodeURIComponent(list.id)}`)}>
      {details?.cover ? <img src={details.cover} alt="" /> : <div className="module-card-cover-empty" aria-hidden="true" />}
      <div>
        <strong>{list.name}</strong>
        <small className="muted">{[byline, details ? moduleFacts(details) : "", list.version ? `v${list.version.label}` : list.latestVersion ? `v${list.latestVersion.label}` : "Not published"].filter(Boolean).join(" · ")}</small>
        {details?.blurb ? <p>{details.blurb.length > 160 ? `${details.blurb.slice(0, 160)}…` : details.blurb}</p> : null}
      </div>
    </a>
    );
  };
  const plainLists = own.filter((l) => !l.module);
  const makeModule = async (listId: string) => {
    const result = await client.setListModule(listId, { sections: [] }, readCsrfCookie());
    if (!result.ok) return setError("Couldn't make it a module.");
    await load();
    void navigate(`${MODULES_PATH}/${encodeURIComponent(listId)}`);
  };
  const createModule = async () => {
    const name = newName.trim();
    if (!name) return;
    const made = await client.createNpcList({ name }, readCsrfCookie());
    if (!made.ok) return setError("Couldn't create it.");
    await makeModule(made.data.list.id);
  };

  return (
    <PageShell app={app}>
      <PageHeader title="Modules" subtitle="Adventures and campaigns: everything a GM needs (NPCs, encounters, handouts, loot, pregens) in sections, published in versions players' tables can stay on." />
      {!user ? (
        <Section title="Your modules">
          <p className="muted">Log in to make modules and follow other people's.</p>
        </Section>
      ) : (
        <>
          <Section title="Your modules">
            {own.some((l) => l.module) ? <div className="module-cards">{own.filter((l) => l.module).map((l) => card(l, l.visibility === "public" ? "Public" : "Private"))}</div> : <p className="muted">None yet.</p>}
            <div className="inline wrap module-new">
              <input value={newName} maxLength={80} placeholder="New module name" aria-label="New module name" onChange={(e) => setNewName(e.target.value)} />
              <button type="button" disabled={!newName.trim()} onClick={() => void createModule()}>+ New module</button>
              {plainLists.length ? (
                <>
                  <span className="muted">or turn a list into one:</span>
                  <select value={pick} aria-label="List to turn into a module" onChange={(e) => setPick(e.target.value)}>
                    <option value="">Pick a list…</option>
                    {plainLists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                  <button type="button" className="ghost" disabled={!pick} onClick={() => void makeModule(pick)}>Make it a module</button>
                </>
              ) : null}
            </div>
            {error ? <p className="error">{error}</p> : null}
          </Section>
          <Section title="Modules you follow">
            {following.some((l) => l.module) ? <div className="module-cards">{following.filter((l) => l.module).map((l) => card(l, l.author ? `By ${l.author}` : ""))}</div> : <p className="muted">None yet: find one below.</p>}
          </Section>
        </>
      )}
      <Section title="Handouts" description="Text and pictures to show your players: letters, wanted posters, maps, clues. Make them, then add them to a module's sections; a GM can also show them straight from Owlbear.">
        <p>
          <a href={HANDOUTS_PATH} onClick={link(HANDOUTS_PATH)}>Open handouts →</a>
        </p>
      </Section>
      <Section title="Find modules" description="Everyone's shared modules. Open one to look it over, then follow it to use it.">
        <FindModules client={client} card={(l) => card(l, l.author ? `By ${l.author}` : "")} />
      </Section>
    </PageShell>
  );
}
