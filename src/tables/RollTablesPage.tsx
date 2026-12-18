import type { BuilderApp } from "../app/useBuilderApp";
import { TABLES_PATH } from "../app/paths";
import { CatalogPage, type CatalogConfig } from "../catalog/CatalogPage";
import { NAME, column, plural, type CatalogKind } from "../catalog/catalogTypes";
import { RollTableView } from "../catalog/RollTableView";
import { rollTableDie, rollTableToEntry } from "@whisperspace/sdk";

// /tables: roll tables (homebrew kind "rolltable"): rumours, complications, random encounters,
// names. Weights that add up to a die read as its ranges. Rolled here (Roll) and in Owlbear's GM
// window; they go into modules like any homebrew.

const ROLL_TABLE_KIND: CatalogKind = {
  id: "all",
  label: "Roll tables",
  noun: plural("roll table"),
  homebrewKinds: ["rolltable"],
  rulesLink: () => "https://rules.whisperspace.com/running-the-game/",
  columns: [NAME, column("die", "Die"), column("results", "Results", { numeric: true })],
  rows: (data) =>
    data.rollTables.map((t) => {
      const die = rollTableDie(t);
      return {
        id: t.id,
        name: t.name,
        values: { name: t.name, die: die ? `d${die}` : "—", results: t.rows.length },
        text: t.description,
        body: <RollTableView table={t} />,
        keywords: [],
        facts: [],
        searchText: `${t.description ?? ""} ${t.rows.map((r) => r.text).join(" ")}`,
        homebrew: t.homebrew,
        homebrewKind: "rolltable" as const,
        entry: rollTableToEntry(t),
      };
    }),
};

export function RollTablesPage({ app }: { app: BuilderApp }) {
  const config: CatalogConfig = {
    path: TABLES_PATH,
    title: "Roll tables",
    subtitle: "Rumours, complications, random encounters, names: roll for a result. Add them to a module's sections, or roll them from Owlbear's GM window.",
    allLabel: "All roll tables",
    kinds: [ROLL_TABLE_KIND],
    sourceChips: true,
    newLabelFromKind: true,
    status: () => ({ ready: true }),
  };
  return <CatalogPage app={app} config={config} />;
}
