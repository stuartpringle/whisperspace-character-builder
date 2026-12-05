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
    renderHeader,
    renderAuthDialog,
  } = app;
  return (
    <div className="app">
      {renderHeader("Bestiary")}
      <BestiaryPage
        client={platformClient}
        user={user}
        gear={{ weapons: gearData?.weapons.weapons ?? [], armour: gearData?.armour.armor ?? [] }}
        onRequestLogin={() => {
          setAuthPostLoginAction("none");
          setAuthDialogOpen(true);
        }}
      />
      {renderAuthDialog()}
    </div>
  );
}
