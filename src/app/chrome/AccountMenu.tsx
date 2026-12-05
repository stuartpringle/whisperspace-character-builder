import { BESTIARY_PATH } from "../../bestiary/BestiaryPage";
import type { BuilderApp } from "../useBuilderApp";

/** Account area of the header: login/logout, My Characters, Settings and builder actions. */
export function AccountMenu({ app, builderControls = false }: { app: BuilderApp; builderControls?: boolean }) {
  const {
    page,
    user,
    setAuthDialogOpen,
    setAuthPostLoginAction,
    viewId,
    viewSheet,
    beginEditorAction,
    viewOwnedByUser,
    navigate,
    handleLogout,
    activeMenuPage,
  } = app;

    const builderIsActive = activeMenuPage === "builder";
    const builderLabelClass = builderIsActive ? "primary" : "ghost";
    const canEditViewedCharacter = !builderControls && page === "view" && Boolean(viewId) && viewOwnedByUser;
    const builderLabel = builderControls ? "Character Builder" : canEditViewedCharacter ? "Edit" : "Continue Building";
    const handleBuilderAction = () => {
      if (canEditViewedCharacter && viewId) {
        beginEditorAction({
          type: "edit",
          id: viewId,
          name: viewSheet?.name || "Unnamed Character",
        });
        return;
      }
      navigate("/");
    };

    const bestiaryMenuButton = (
      <button
        className={activeMenuPage === "bestiary" ? "primary account-menu-item" : "ghost account-menu-item"}
        onClick={() => navigate(BESTIARY_PATH)}
      >
        Bestiary
      </button>
    );

    if (!user) {
      return (
        <div className="account-block">
          <div className="account-links">
            <button className={builderLabelClass} onClick={handleBuilderAction}>
              {builderLabel}
            </button>
            <button
              className="ghost"
              onClick={() => {
                setAuthPostLoginAction("none");
                setAuthDialogOpen(true);
              }}
            >
              Log in / Sign up
            </button>
            <button
              className={activeMenuPage === "characters" ? "primary account-menu-item" : "ghost account-menu-item"}
              onClick={() => navigate("/characters")}
            >
              My Characters
            </button>
            {bestiaryMenuButton}
          </div>
        </div>
      );
    }

    return (
      <div className="account-block">
        <div className="account-links">
          <button className={builderLabelClass} onClick={handleBuilderAction}>
            {builderLabel}
          </button>
          <button
            className={activeMenuPage === "characters" ? "primary account-menu-item" : "ghost account-menu-item"}
            onClick={() => {
              navigate("/characters");
            }}
          >
            My Characters
          </button>
          {bestiaryMenuButton}
          <button
            className={activeMenuPage === "settings" ? "primary account-menu-item" : "ghost account-menu-item"}
            onClick={() => {
              navigate("/settings");
            }}
          >
            Settings
          </button>
          <button className="ghost danger account-menu-item" onClick={() => void handleLogout()}>
            Log out
          </button>
        </div>
      </div>
    );
}
