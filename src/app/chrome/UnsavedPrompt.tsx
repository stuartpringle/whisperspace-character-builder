import { Modal } from "../../ui/Modal";
import type { BuilderApp } from "../useBuilderApp";

/** "Unsaved changes" dialog shown before leaving the current character. */
export function UnsavedPrompt({ app }: { app: BuilderApp }) {
  const {
    page,
    sheet,
    quickSave,
    navigate,
    unsavedPromptOpen,
    setUnsavedPromptOpen,
    pendingEditorAction,
    closeUnsavedPrompt,
    applyEditorAction,
  } = app;
  return unsavedPromptOpen ? (
      <Modal title="You have unsaved changes" onClose={closeUnsavedPrompt}>
        <p className="muted">
          {sheet.name || "The current character"} has changes that aren't saved. Save them first, or discard them and{" "}
          {pendingEditorAction?.type === "add" ? "start a new character" : `open ${pendingEditorAction?.name ?? "the other character"}`}?
        </p>
        <div className="stack">
          <button
            className="primary"
            onClick={() => {
              // A successful save then continues to the pending action.
              const action = pendingEditorAction;
              setUnsavedPromptOpen(false);
              if (page !== "builder") navigate("/");
              void quickSave(action);
            }}
          >
            Save
          </button>
          <button
            className="ghost danger"
            onClick={() => {
              const action = pendingEditorAction;
              closeUnsavedPrompt();
              if (action) void applyEditorAction(action);
            }}
          >
            Discard changes
          </button>
        </div>
      </Modal>
    ) : null;
}
