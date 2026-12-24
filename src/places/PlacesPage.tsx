import { useState } from "react";
import { isModuleList, isPlaceList } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { PLACES_PATH } from "../app/paths";
import { PageShell } from "../app/chrome/PageShell";
import { PageHeader } from "../ui/PageHeader";
import { Section } from "../ui/Section";
import { Redirect } from "../ui/Redirect";
import { LoadError } from "../ui/LoadError";
import { useDocumentTitle } from "../ui/useDocumentTitle";
import { ModuleEditor } from "../modules/ModuleEditor";
import { ModuleView } from "../modules/ModuleView";
import { FindModules } from "../modules/FindModules";
import { ModulePrint } from "../modules/print/ModulePrint";
import { ModuleCard, ModuleCards, authorByline, modulePath, ownByline } from "../modules/ModuleCard";
import { useListRoute, useModuleLists } from "../modules/useModuleLists";
import { NewPlaceDialog } from "./NewPlaceDialog";

// /places: stations, planets, cities, ruins (rules-api places.php). A place is a list like a module, so the
// module editor and reader show it, with its own parts (PlaceParts.tsx). /places/:id edits your own, or reads
// someone else's; players looking one up see only what they may read.
export function PlacesPage({ app }: { app: BuilderApp }) {
  const { platformClient: client, user, navigate } = app;
  const { id, view } = useListRoute();
  const { own, following, loaded, loadError, load } = useModuleLists(app);
  const [creating, setCreating] = useState(false);
  useDocumentTitle("Places");
  const loadFailed = <LoadError message="Couldn't load your places." onRetry={() => void load()} />;

  if (id) {
    const ownList = own.find((l) => l.id === id);
    if (ownList && isModuleList(ownList)) return <Redirect to={modulePath(ownList)} navigate={navigate} />;
    const loading = <p className="muted page-loading">Loading…</p>;
    if (view === "print") {
      if (user && !loaded) return loading;
      return <ModulePrint app={app} listId={id} own={ownList?.module ? { name: ownList.name, author: user?.displayName ?? null, module: ownList.module, official: ownList.official } : undefined} />;
    }
    if (loadError && !ownList) return <PageShell app={app}>{loadFailed}</PageShell>;
    return (
      <PageShell app={app}>
        {user && !loaded ? loading : ownList && view !== "preview" ? <ModuleEditor key={id} app={app} list={ownList} places={[...own, ...following].filter(isPlaceList)} onChanged={load} /> : <ModuleView key={id} app={app} listId={id} onChanged={load} preview={view === "preview"} />}
      </PageShell>
    );
  }

  const places = own.filter(isPlaceList);
  return (
    <PageShell app={app}>
      <PageHeader title="Places" subtitle="Stations, planets, cities and ruins: who's there, what's for sale, what's really going on. Make one once and set as many adventures there as you like." />
      {!user ? (
        <Section title="Your places">
          <p className="muted">Log in to make places and follow other people's.</p>
        </Section>
      ) : (
        <>
          <Section title="Your places">
            {loadError ? loadFailed : <ModuleCards lists={places} byline={ownByline} none="None yet." navigate={navigate} />}
            <div className="inline wrap module-new">
              <button type="button" onClick={() => setCreating(true)}>+ New place…</button>
            </div>
            {creating ? (
              <NewPlaceDialog
                client={client}
                places={[...own, ...following].filter(isPlaceList)}
                onClose={() => setCreating(false)}
                onCreated={async (listId) => {
                  setCreating(false);
                  await load();
                  void navigate(`${PLACES_PATH}/${encodeURIComponent(listId)}`);
                }}
              />
            ) : null}
          </Section>
          {loadError ? null : (
            <Section title="Places you follow">
              <ModuleCards lists={following.filter(isPlaceList)} byline={authorByline} none="None yet: find one below." navigate={navigate} />
            </Section>
          )}
        </>
      )}
      <Section title="Find places" description="Everyone's shared places. Open one to look around; follow it to set a place of yours inside it.">
        <FindModules client={client} type="place" card={(l) => <ModuleCard key={l.id} list={l} byline={authorByline(l)} navigate={navigate} />} />
      </Section>
    </PageShell>
  );
}
