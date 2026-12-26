import { useDocumentTitle } from "../../ui/useDocumentTitle";
import { PageShell } from "../chrome/PageShell";
import { PageHeader } from "../../ui/PageHeader";
import { chooseDisplayName } from "../../ui/displayName";
import { Section } from "../../ui/Section";
import { PurchasesSection } from "../../shop/PurchasesSection";
import { ConnectionsSection } from "./ConnectionsSection";
import { useAccountDialogs } from "./AccountDialogs";
import { SaveBar } from "../../ui/SaveBar";

import type { BuilderApp } from "../useBuilderApp";

/** Account settings: default visibility, landing page and automatic updates, and connections to other apps. */
export function SettingsPage({ app }: { app: BuilderApp }) {
  const {
    user,
    characterLimit,
    settingsVisibilityDefault,
    setSettingsVisibilityDefault,
    settingsLandingPage,
    setSettingsLandingPage,
    settingsAutoUpdate,
    setSettingsAutoUpdate,
    settingsChangeCount,
    settingsSaving,
    settingsError,
    discardSettings,
    saveSettings,
    platformClient,
    setAuthDialogOpen,
  } = app;
  useDocumentTitle("Settings");
  const account = useAccountDialogs(app);
  if (!user) {
    // Stays on /settings: once logged in, the settings show here.
    return (
      <PageShell app={app}>
        <PageHeader title="Settings" />
        <Section title="Account">
          <p>
            <button type="button" className="link-button" onClick={() => setAuthDialogOpen(true)}>Log in</button> to see your account settings.
          </p>
        </Section>
      </PageShell>
    );
  }
  return (
    <PageShell app={app}>
      <PageHeader title="Settings" />
      <Section title="Account">
        <dl className="settings-facts">
          <dt>Email</dt>
          <dd className="inline wrap">
            <span>{user.email}</span>
            <button type="button" className="ghost" onClick={() => account.openDialog("email")}>Change…</button>
          </dd>
          <dt>Password</dt>
          <dd className="inline wrap">
            {user.hasPassword === false ? <span className="muted">None (you log in with Google)</span> : <span>Set</span>}
            <button type="button" className="ghost" onClick={() => account.openDialog("password")}>
              {user.hasPassword === false ? "Set a password…" : "Change…"}
            </button>
          </dd>
          {user ? (
            <>
              <dt>Display name</dt>
              <dd className="inline wrap">
                <span>{user.displayName || <span className="muted">None yet (needed to share NPCs and lists)</span>}</span>
                <button type="button" className="ghost" onClick={() => void chooseDisplayName({ current: user.displayName })}>
                  {user.displayName ? "Change…" : "Choose…"}
                </button>
              </dd>
            </>
          ) : null}
          <dt>Characters</dt>
          <dd>Up to {characterLimit} saved to your account</dd>
        </dl>
      </Section>
      <Section title="Builder preferences">
        <div className="settings-fields">
          <div>
            <label htmlFor="settings-visibility">New characters are</label>
            <select
              id="settings-visibility"
              value={settingsVisibilityDefault}
              onChange={(e) => setSettingsVisibilityDefault(e.target.value as "private" | "public")}
            >
              <option value="private">Private (only you can open them)</option>
              <option value="public">Public (anyone with the link)</option>
            </select>
          </div>
          <div>
            <label htmlFor="settings-landing">After logging in, open</label>
            <select
              id="settings-landing"
              value={settingsLandingPage}
              onChange={(e) => setSettingsLandingPage(e.target.value as "builder" | "characters")}
            >
              <option value="builder">The builder</option>
              <option value="characters">My Characters</option>
            </select>
          </div>
          <div>
            <label htmlFor="settings-updates">Modules and places you follow</label>
            <select
              id="settings-updates"
              value={settingsAutoUpdate ? "auto" : "manual"}
              onChange={(e) => setSettingsAutoUpdate(e.target.value === "auto")}
            >
              <option value="auto">Update by themselves</option>
              <option value="manual">Wait for me to update them</option>
            </select>
          </div>
        </div>
      </Section>
      <PurchasesSection client={platformClient} navigate={app.navigate} onRefunded={() => void app.refreshSession()} />
      {user ? <ConnectionsSection client={platformClient} canSell={!!user.isAdmin} /> : null}
      <Section title="Delete account">
        <p className="inline wrap">
          <span className="muted">Deletes your account and everything you made with it. It can&apos;t be undone.</span>
          <button type="button" className="ghost danger" onClick={() => account.openDialog("delete")}>Delete account…</button>
        </p>
      </Section>
      <SaveBar
        count={settingsChangeCount}
        saving={settingsSaving}
        error={settingsError}
        onSave={() => void saveSettings()}
        onDiscard={discardSettings}
        leaveMessage="Discard your unsaved preferences?"
      />
      {account.dialog}
    </PageShell>
  );
}
