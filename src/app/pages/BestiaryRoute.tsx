import { PageShell } from "../chrome/PageShell";
import { BestiaryPage } from "../../bestiary/BestiaryPage";
import type { BuilderApp } from "../useBuilderApp";

/** The bestiary (NPC list, view and editor) inside the site frame; its views title themselves. */
export function BestiaryRoute({ app }: { app: BuilderApp }) {
  const { platformClient, user, setAuthDialogOpen, setAuthPostLoginAction, gearData, navigate } = app;
  return (
    <PageShell app={app}>
      <BestiaryPage
        client={platformClient}
        user={user}
        gear={{ weapons: gearData?.weapons.weapons ?? [], armour: gearData?.armour.armor ?? [] }}
        onNavigate={(path) => void navigate(path)}
        onHomebrewMade={app.homebrew.upsert}
        onRequestLogin={() => {
          setAuthPostLoginAction("none");
          setAuthDialogOpen(true);
        }}
      />
    </PageShell>
  );
}
