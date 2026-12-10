import type { BuilderApp } from "../app/useBuilderApp";
import { CatalogPage, type CatalogConfig } from "../catalog/CatalogPage";
import { FEAT_KINDS, RULES_FEATS_URL } from "./featKinds";

// /feats: the rules' feats (Archetypes and Feats chapter), nanomantic effects and empathic abilities,
// plus homebrew of each. A homebrew feat named "Empath: <Path>" makes a new Empath path.

import { FEATS_PATH } from "../app/paths";

export { FEATS_PATH };

const FEATS_CATALOG: CatalogConfig = {
  path: FEATS_PATH,
  title: "Feats & abilities",
  subtitle: (
    <>
      Every feat, nanomantic effect and empathic ability in the rules, plus homebrew.{" "}
      <a href={RULES_FEATS_URL} target="_blank" rel="noreferrer">How feats work ↗</a>
    </>
  ),
  allLabel: "All",
  kinds: FEAT_KINDS,
  bareFirstKind: true,
  status: (app) =>
    app.featOptions.length
      ? { ready: true }
      : { ready: false, message: app.rulesStatus === "error" ? app.rulesError || "Couldn't load the rules." : undefined },
};

export function FeatsPage({ app }: { app: BuilderApp }) {
  return <CatalogPage app={app} config={FEATS_CATALOG} />;
}
