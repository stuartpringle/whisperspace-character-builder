import { useBuilderApp } from "./app/useBuilderApp";
import { BestiaryRoute } from "./app/pages/BestiaryRoute";
import { BuilderPage } from "./app/pages/BuilderPage";
import { CharactersPage } from "./app/pages/CharactersPage";
import { SettingsPage } from "./app/pages/SettingsPage";
import { ViewPage } from "./app/pages/ViewPage";
import { GearPage } from "./gear/GearPage";
import { FeatsPage } from "./feats/FeatsPage";
import { ModerationPage } from "./moderation/ModerationPage";

/** Routes between the builder's pages; state and actions live in useBuilderApp. */
export default function App() {
  const app = useBuilderApp();
  const { page, viewId } = app;
  if (page === "view" && viewId) return <ViewPage app={app} />;
  if (page === "bestiary") return <BestiaryRoute app={app} />;
  if (page === "gear") return <GearPage app={app} />;
  if (page === "feats") return <FeatsPage app={app} />;
  if (page === "moderation") return <ModerationPage app={app} />;
  if (page === "settings") return <SettingsPage app={app} />;
  if (page === "characters") return <CharactersPage app={app} />;
  return <BuilderPage app={app} />;
}
