import type { BuilderApp } from "../app/useBuilderApp";
import { CatalogPage, type CatalogConfig } from "../catalog/CatalogPage";
import { FEAT_KINDS, RULES_FEATS_URL } from "./featKinds";

// /feats: the rules' feats (Archetypes and Feats chapter) plus homebrew feats.

import { FEATS_PATH } from "../app/paths";

export { FEATS_PATH };

const FEATS_CATALOG: CatalogConfig = {
  path: FEATS_PATH,
  title: "Feats",
  subtitle: (
    <>
      Every feat in the rules, plus homebrew. <a href={RULES_FEATS_URL} target="_blank" rel="noreferrer">How feats work ↗</a>
    </>
  ),
  allLabel: "All feats",
  kinds: FEAT_KINDS,
  status: (app) =>
    app.featOptions.length
      ? { ready: true }
      : { ready: false, message: app.rulesStatus === "error" ? app.rulesError || "Couldn't load the rules." : undefined },
};

export function FeatsPage({ app }: { app: BuilderApp }) {
  return <CatalogPage app={app} config={FEATS_CATALOG} />;
}
