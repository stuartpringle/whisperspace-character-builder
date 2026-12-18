import { HandoutText } from "../catalog/HandoutText";
import type { BuilderApp } from "../app/useBuilderApp";
import { HANDOUTS_PATH } from "../app/paths";
import { CatalogPage, type CatalogConfig } from "../catalog/CatalogPage";
import { NAME, column, plural, type CatalogKind } from "../catalog/catalogTypes";

// /handouts: text and pictures for the GM to show the players (homebrew kind "handout"). Made for
// modules, so the Modules page leads here and the header lights up Modules (SiteHeader). Shown from
// Owlbear's GM window (Handouts tab, or a module section). Was /encounters/handouts, which still
// redirects here (useBuilderApp).

const HANDOUT_KIND: CatalogKind = {
  id: "handouts",
  label: "Handouts",
  noun: plural("handout"),
  homebrewKinds: ["handout"],
  rulesLink: () => "https://rules.whisperspace.com/",
  columns: [NAME, column("contents", "Contents")],
  rows: (data) =>
    data.handouts.map((h) => ({
      id: h.id,
      name: h.name,
      values: { name: h.name, contents: [h.text ? "Text" : "", h.image ? "Picture" : ""].filter(Boolean).join(" + ") },
      text: h.text,
      body: h.text ? <HandoutText text={h.text} font={h.font} /> : undefined,
      image: h.image,
      keywords: [],
      facts: [],
      searchText: h.text ?? "",
      homebrew: h.homebrew,
      homebrewKind: "handout" as const,
      entry: { name: h.name, ...(h.text ? { text: h.text } : {}), ...(h.image ? { image: h.image } : {}), ...(h.font ? { font: h.font } : {}) },
    })),
};

export function HandoutsPage({ app }: { app: BuilderApp }) {
  const config: CatalogConfig = {
    path: HANDOUTS_PATH,
    title: "Handouts",
    subtitle: "Text and pictures to show your players: letters, wanted posters, maps, clues. Add them to a module's sections, or show them from Owlbear's GM window (Handouts tab).",
    allLabel: "All handouts",
    kinds: [HANDOUT_KIND],
    sourceChips: true,
    newLabelFromKind: true,
    status: () => ({ ready: true }),
  };
  return <CatalogPage app={app} config={config} />;
}
