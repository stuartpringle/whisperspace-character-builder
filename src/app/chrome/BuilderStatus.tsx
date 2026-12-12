import { rememberCloudRevision } from "../../storage/local";
import { confirmDialog } from "../../ui/dialogs";
import type { BuilderApp } from "../useBuilderApp";
import { OWLBEAR_PATH } from "../paths";

/** The builder's save state: last save, import errors, validation problems and save conflicts. */
export function BuilderStatus({ app }: { app: BuilderApp }) {
  const {
    sheet,
    validationErrors,
    handleCloudSave,
    conflictSheet,
    setConflictSheet,
    lastCloudSavedId,
    setBaselineSheetJson,
    setStep,
    setSheet,
    importError,
    saveStatus,
    setSaveStatus,
    setSaveError,
  } = app;
  if (!importError && !saveStatus && !validationErrors.length && !conflictSheet) return null;
  return (
    <div className="builder-status">
      {importError ? <p className="error">{importError}</p> : null}
      {saveStatus ? (
        <p className="muted" role="status">
          Save: {saveStatus}
          {saveStatus === "saved" && lastCloudSavedId === sheet.id ? (
            <>
              {" · "}
              <a href={`/character/${sheet.id}`}>View character sheet</a>
              {" · "}
              <a href={OWLBEAR_PATH}>Play it in Owlbear</a>
            </>
          ) : null}
        </p>
      ) : null}
      {validationErrors.length > 0 ? (
        <div className="validation">
          <p className="error">Validation errors:</p>
          <ul>
            {validationErrors.map((err, idx) => (
              <li key={`${err}-${idx}`}>{err}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {conflictSheet ? (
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
    </div>
  );
}
