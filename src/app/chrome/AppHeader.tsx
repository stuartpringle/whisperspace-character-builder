import { rememberCloudRevision } from "../../storage/local";
import { AccountMenu } from "./AccountMenu";
import type { BuilderApp } from "../useBuilderApp";
import { confirmDialog } from "../../ui/dialogs";

/** Shared site header with nav, page title and account menu. */
export function AppHeader({ app, title, subtitle, builderControls = false }: { app: BuilderApp; title: string; subtitle?: string; builderControls?: boolean }) {
  const {
    sheet,
    user,
    setImportDialogOpen,
    quickSave,
    validationErrors,
    handleCloudSave,
    conflictSheet,
    sharedNavItems,
    setConflictSheet,
    lastCloudSavedId,
    setBaselineSheetJson,
    isSharedNavActive,
    setStep,
    setSheet,
    importError,
    saveStatus,
    resetToLastSaved,
    setSaveStatus,
    setSaveError,
    openRandomWizard,
    openSaveMenu,
    setExportMenuOpen,
  } = app;
  return (
    <header className="header cut-corner-padded">
      <nav className="shared-nav-strip" aria-label="Whisperspace navigation">
        {sharedNavItems.map((item) => (
          <a
            key={item.id}
            href={item.href}
            className={`shared-nav-link${item.cta ? " cta" : ""}${isSharedNavActive(item) ? " active" : ""}`}
          >
            {item.label}
          </a>
        ))}
      </nav>
      <div className="eyebrow">Whisperspace</div>
      <div className="header-row">
        <div className="header-title-stack">
          <h1>{title}</h1>
          {subtitle ? <p className="status">{subtitle}</p> : null}
          {builderControls ? (
            <div className="builder-title-actions">
              <button className="primary" onClick={() => void quickSave()} title={user ? "Save to your account" : "Save on this device or log in"}>
                Save
              </button>
              <button className="ghost" onClick={() => void openSaveMenu()}>
                Save options…
              </button>
              <button className="ghost" onClick={() => setExportMenuOpen(true)}>
                Export…
              </button>
              <button className="ghost" onClick={() => setImportDialogOpen(true)}>
                Import
              </button>
              <button className="ghost" onClick={openRandomWizard}>
                Random
              </button>
              <button
                className="ghost danger builder-title-actions-end"
                onClick={() => void resetToLastSaved()}
                title="Discard unsaved changes and go back to the last saved copy"
              >
                Revert to saved
              </button>
            </div>
          ) : null}
        </div>
        <div className="auth-chip">{<AccountMenu app={app} builderControls={builderControls} />}</div>
      </div>
      {builderControls && importError ? <p className="error">{importError}</p> : null}
      {builderControls && saveStatus ? (
        <p className="muted" role="status">
          Save: {saveStatus}
          {saveStatus === "saved" && lastCloudSavedId === sheet.id ? (
            <>
              {" · "}
              <a href={`/character/${sheet.id}`}>View character sheet</a>
            </>
          ) : null}
        </p>
      ) : null}
      {builderControls && validationErrors.length > 0 ? (
        <div className="validation">
          <p className="error">Validation errors:</p>
          <ul>
            {validationErrors.map((err, idx) => (
              <li key={`${err}-${idx}`}>{err}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {builderControls && conflictSheet ? (
        <div className="conflict">
          <p className="error">Conflict detected. Remote version is newer.</p>
          <div className="inline">
            <button
              className="ghost"
              onClick={() => {
                rememberCloudRevision(conflictSheet.id, conflictSheet.updatedAt);
                setSheet(conflictSheet);
                setBaselineSheetJson(JSON.stringify(conflictSheet));
                setConflictSheet(null);
                setSaveError("");
                setSaveStatus("loaded the saved copy");
                setStep("review");
              }}
            >
              Load Remote
            </button>
            <button
              className="ghost danger"
              onClick={async () => {
                const ok = await confirmDialog({
                  title: "Overwrite the saved copy?",
                  message: "Your version replaces the saved copy. Changes saved elsewhere will be lost.",
                  confirmLabel: "Overwrite",
                  danger: true,
                });
                if (ok) void handleCloudSave({ force: true });
              }}
            >
              Overwrite Remote
            </button>
          </div>
        </div>
      ) : null}
    </header>
  );
}
