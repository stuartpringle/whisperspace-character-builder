import { lazy, Suspense, type ReactNode } from "react";
import { useBuilderApp } from "./app/useBuilderApp";
import { BuilderPage } from "./app/pages/BuilderPage";
import { PageShell } from "./app/chrome/PageShell";
import { PageErrorBoundary } from "./ui/PageErrorBoundary";

// The builder (the front page) is in the main bundle; every other page is its own file, loaded
// the first time it's opened.
const named = <K extends string, M extends Record<K, (props: any) => ReactNode>>(load: () => Promise<M>, name: K) =>
  lazy(() => load().then((module) => ({ default: module[name] })));
const BestiaryRoute = named(() => import("./app/pages/BestiaryRoute"), "BestiaryRoute");
const CharactersPage = named(() => import("./app/pages/CharactersPage"), "CharactersPage");
const SettingsPage = named(() => import("./app/pages/SettingsPage"), "SettingsPage");
const ViewPage = named(() => import("./app/pages/ViewPage"), "ViewPage");
const GearPage = named(() => import("./gear/GearPage"), "GearPage");
const FeatsPage = named(() => import("./feats/FeatsPage"), "FeatsPage");
const PregensPage = named(() => import("./pregens/PregensPage"), "PregensPage");
const EncountersPage = named(() => import("./encounters/EncountersPage"), "EncountersPage");
const HandoutsPage = named(() => import("./encounters/HandoutsPage"), "HandoutsPage");
const RollTablesPage = named(() => import("./tables/RollTablesPage"), "RollTablesPage");
const ModulesPage = named(() => import("./modules/ModulesPage"), "ModulesPage");
const PlacesPage = named(() => import("./places/PlacesPage"), "PlacesPage");
const CampaignsPage = named(() => import("./campaigns/CampaignsPage"), "CampaignsPage");
const ModerationPage = named(() => import("./moderation/ModerationPage"), "ModerationPage");
const AdminCharactersPage = named(() => import("./moderation/AdminCharactersPage"), "AdminCharactersPage");
const ConnectPage = named(() => import("./app/pages/ConnectPage"), "ConnectPage");
const OwlbearPage = named(() => import("./app/pages/OwlbearPage"), "OwlbearPage");
const BuyPage = named(() => import("./shop/BuyPage"), "BuyPage");
const RedeemPage = named(() => import("./modules/RedeemPage"), "RedeemPage");
const NotFoundPage = named(() => import("./app/pages/NotFoundPage"), "NotFoundPage");

/** Routes between the builder's pages; state and actions live in useBuilderApp. */
export default function App() {
  const app = useBuilderApp();
  const { page, viewId } = app;
  const shell = (node: ReactNode) => <PageShell app={app}>{node}</PageShell>;
  const lazyPage = (node: ReactNode) => (
    <PageErrorBoundary key={page} wrap={shell}>
      <Suspense fallback={shell(<p className="muted page-loading">Loading…</p>)}>{node}</Suspense>
    </PageErrorBoundary>
  );
  if (page === "view" && viewId) return lazyPage(<ViewPage app={app} />);
  if (page === "bestiary") return lazyPage(<BestiaryRoute app={app} />);
  if (page === "gear") return lazyPage(<GearPage app={app} />);
  if (page === "feats") return lazyPage(<FeatsPage app={app} />);
  if (page === "pregens") return lazyPage(<PregensPage app={app} />);
  if (page === "encounters") return lazyPage(<EncountersPage app={app} />);
  if (page === "handouts") return lazyPage(<HandoutsPage app={app} />);
  if (page === "tables") return lazyPage(<RollTablesPage app={app} />);
  if (page === "modules") return lazyPage(<ModulesPage app={app} />);
  if (page === "places") return lazyPage(<PlacesPage app={app} />);
  if (page === "campaigns") return lazyPage(<CampaignsPage app={app} />);
  if (page === "moderation") return lazyPage(<ModerationPage app={app} />);
  if (page === "adminCharacters") return lazyPage(<AdminCharactersPage app={app} />);
  if (page === "settings") return lazyPage(<SettingsPage app={app} />);
  if (page === "characters") return lazyPage(<CharactersPage app={app} />);
  if (page === "connect") return lazyPage(<ConnectPage app={app} />);
  if (page === "owlbear") return lazyPage(<OwlbearPage app={app} />);
  if (page === "buy") return lazyPage(<BuyPage app={app} />);
  if (page === "redeem") return lazyPage(<RedeemPage app={app} />);
  if (page === "notFound") return lazyPage(<NotFoundPage app={app} />);
  return <BuilderPage app={app} />;
}
