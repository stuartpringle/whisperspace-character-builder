import { useState, type MouseEvent } from "react";
import { isModuleList, isPlaceList } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { MODULES_PATH, HANDOUTS_PATH, REDEEM_PATH } from "../app/paths";
import { PageShell } from "../app/chrome/PageShell";
import { PageHeader } from "../ui/PageHeader";
import { Section } from "../ui/Section";
import { useDocumentTitle } from "../ui/useDocumentTitle";
import { ModuleEditor } from "./ModuleEditor";
import { ModuleView } from "./ModuleView";
import { FindModules } from "./FindModules";
import { NewModuleDialog } from "./NewModuleDialog";
import { ModulePrint } from "./print/ModulePrint";
import { ModuleCard, ModuleCards, authorByline, modulePath, ownByline } from "./ModuleCard";
import { useListRoute, useModuleLists } from "./useModuleLists";
import { Redirect } from "../ui/Redirect";
import { LoadError } from "../ui/LoadError";
import { AppLink, plainClick } from "../ui/AppLink";

// /modules: adventures and campaigns. A module is one of your lists with a cover, blurb, sections
// and published versions (rules-api modules.php). /modules/:id edits your own, or reads someone
// else's (follow it, pick a version, see what changed).

export function ModulesPage({ app }: { app: BuilderApp }) {
  const { platformClient: client, user, navigate } = app;
  const { id, view } = useListRoute();
  const print = view === "print";
  const preview = view === "preview";
  const { own, following, loaded, loadError, load } = useModuleLists(app);
  const loadFailed = <LoadError message="Couldn't load your modules." onRetry={() => void load()} />;
  useDocumentTitle("Modules");
  const [creating, setCreating] = useState(false);

  const ownList = id ? own.find((l) => l.id === id) : undefined;
  // Places have a page of their own (an old link, a report's).
  if (ownList && isPlaceList(ownList)) return <Redirect to={`${modulePath(ownList)}${view ? `/${view}` : ""}`} navigate={navigate} />;
  if (id && print) {
    if (user && !loaded) return <p className="muted page-loading">Loading…</p>;
    return <ModulePrint app={app} listId={id} own={ownList?.module ? { name: ownList.name, author: user?.displayName ?? null, module: ownList.module, official: ownList.official } : undefined} />;
  }
  if (id && preview) return <PageShell app={app}><ModuleView app={app} listId={id} onChanged={load} preview /></PageShell>;
  if (id && loadError && !ownList) return <PageShell app={app}>{loadFailed}</PageShell>;
  if (id && (!loaded || ownList)) {
    return (
      <PageShell app={app}>
        {ownList ? <ModuleEditor app={app} list={ownList} places={[...own, ...following].filter(isPlaceList)} onChanged={load} /> : <p className="muted page-loading">Loading…</p>}
      </PageShell>
    );
  }
  if (id) return <PageShell app={app}><ModuleView app={app} listId={id} onChanged={load} /></PageShell>;

  const link = (href: string) => (e: MouseEvent) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    void navigate(href);
  };
  const plainLists = own.filter((l) => !l.module);
  const created = async (listId: string) => {
    setCreating(false);
    await load();
    void navigate(`${MODULES_PATH}/${encodeURIComponent(listId)}`);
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
            {loadError ? loadFailed : <ModuleCards lists={own.filter(isModuleList)} byline={ownByline} none="None yet." navigate={navigate} />}
            <div className="inline wrap module-new">
              <button type="button" onClick={() => setCreating(true)}>+ New module…</button>
              <span className="muted">Start from a structure (one-shot, heist, investigation, sandbox, campaign){plainLists.length ? ", or turn one of your lists into a module" : ""}.</span>
            </div>
            {creating ? <NewModuleDialog client={client} lists={plainLists} onCreated={(id) => void created(id)} onClose={() => setCreating(false)} /> : null}
          </Section>
          {loadError ? null : <Section title="Modules you follow">
            <ModuleCards lists={following.filter(isModuleList)} byline={authorByline} none="None yet: find one below." navigate={navigate} />
            <p><AppLink href={REDEEM_PATH} navigate={navigate}>Got a code for a module?</AppLink></p>
          </Section>}
        </>
      )}
      <Section title="Handouts" description="Text and pictures to show your players: letters, wanted posters, maps, clues. Make them, then add them to a module's sections; a GM can also show them straight from Owlbear.">
        <p>
          <a href={HANDOUTS_PATH} onClick={link(HANDOUTS_PATH)}>Open handouts →</a>
        </p>
      </Section>
      <Section title="Find modules" description="Everyone's shared modules. Open one to look it over, then follow it to use it.">
        <FindModules client={client} type="module" card={(l) => <ModuleCard key={l.id} list={l} byline={authorByline(l)} navigate={navigate} />} />
      </Section>
    </PageShell>
  );
}
