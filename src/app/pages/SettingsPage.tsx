import { useDocumentTitle } from "../../ui/useDocumentTitle";
import { AppHeader } from "../chrome/AppHeader";
import { AppFooter } from "../chrome/AppFooter";
import { ConnectionsSection } from "./ConnectionsSection";

import type { BuilderApp } from "../useBuilderApp";

/** Account settings: default visibility and landing page, and connections to other apps. */
export function SettingsPage({ app }: { app: BuilderApp }) {
  const {
    user,
    characterLimit,
    settingsVisibilityDefault,
    setSettingsVisibilityDefault,
    settingsLandingPage,
    setSettingsLandingPage,
    settingsStatus,
    saveSettings,
    platformClient,
  } = app;
  useDocumentTitle("Settings");
  return (
    <div className="app">
      {<AppHeader app={app} title={"Settings"} />}
      <section className="card cut-corner-padded">
        <div className="grid two">
          <div className="stack">
            <h3>Account</h3>
            <p className="muted">Email: {user?.email || "Not signed in"}</p>
            <p className="muted">Character limit: {characterLimit}</p>
          </div>
          <div className="stack">
            <h3>Builder Preferences</h3>
            <div>
              <label>Default Save Visibility</label>
              <select aria-label="Default Save Visibility"
                value={settingsVisibilityDefault}
                onChange={(e) =>
                  setSettingsVisibilityDefault(e.target.value as "private" | "public")
                }
              >
                <option value="private">Private</option>
                <option value="public">Public</option>
              </select>
            </div>
            <div>
              <label>Default Landing Page</label>
              <select aria-label="Default Landing Page"
                value={settingsLandingPage}
                onChange={(e) =>
                  setSettingsLandingPage(e.target.value as "builder" | "characters")
                }
              >
                <option value="builder">Builder</option>
                <option value="characters">My Characters</option>
              </select>
            </div>
            <button className="primary" onClick={saveSettings}>
              Save Settings
            </button>
            {settingsStatus ? <span className="success">Settings saved.</span> : null}
          </div>
        </div>
      </section>
      {user ? <ConnectionsSection client={platformClient} /> : null}
      {<AppFooter app={app} />}
    </div>
  );
}
