import { AppHeader } from "../chrome/AppHeader";
import { AuthDialog } from "../chrome/AuthDialog";
import { BestiaryPage } from "../../bestiary/BestiaryPage";
import type { BuilderApp } from "../useBuilderApp";

/** The bestiary (NPC list, view and editor) inside the builder chrome. */
export function BestiaryRoute({ app }: { app: BuilderApp }) {
  const {
    platformClient,
    user,
    setAuthDialogOpen,
    setAuthPostLoginAction,
    gearData,
  } = app;
  return (
    <div className="app">
      {<AppHeader app={app} title={"Bestiary"} />}
      <BestiaryPage
        client={platformClient}
        user={user}
        gear={{ weapons: gearData?.weapons.weapons ?? [], armour: gearData?.armour.armor ?? [] }}
        onRequestLogin={() => {
          setAuthPostLoginAction("none");
          setAuthDialogOpen(true);
        }}
      />
      {<AuthDialog app={app} />}
    </div>
  );
}
