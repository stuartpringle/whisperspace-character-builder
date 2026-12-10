import { useState } from "react";
import type { BuilderStep, CharacterSheet } from "../model/character";
import { createBlankCharacter } from "../model/character";
import { loadLastSaved, loadLocalSaves, cloudRevision, rememberCloudRevision, saveDraft, saveLastSaved, saveLocalSaves } from "../storage/local";
import { fetchCharacter, listCharacters, saveCharacter, type AuthUser } from "../platform/characterApi";
import { clampInt, describeCharacterSaveError, type SaveTarget, type EditorAction } from "./constants";
import type { Dispatch, SetStateAction } from "react";
import { confirmDialog } from "../ui/dialogs";

/** Saving: one-click save, the save options dialog, cloud saves with conflict handling, local saves on this device, and Reset. */
export function useSave(deps: {
  setStep: Dispatch<SetStateAction<BuilderStep>>;
  writeCharacterVisibilityPreference: (id: string, visibility: "private" | "public") => void;
  sheet: CharacterSheet;
  setSheet: Dispatch<SetStateAction<CharacterSheet>>;
  user: AuthUser | null;
  setAuthError: Dispatch<SetStateAction<string>>;
  characterLimit: 20;
  pendingEditorAction: EditorAction | null;
  setPendingEditorAction: Dispatch<SetStateAction<EditorAction | null>>;
  setBaselineSheetJson: Dispatch<SetStateAction<string>>;
  settingsVisibilityDefault: "private" | "public";
  setDeriveManualTick: Dispatch<SetStateAction<number>>;
  readCharacterVisibilityPreferences: () => Record<string, "private" | "public">;
  fetchSession: () => Promise<void>;
  applyEditorAction: (action: EditorAction) => Promise<void>;
}) {
  const { setStep, writeCharacterVisibilityPreference, sheet, setSheet, user, setAuthError, characterLimit, pendingEditorAction, setPendingEditorAction, setBaselineSheetJson, settingsVisibilityDefault, setDeriveManualTick, readCharacterVisibilityPreferences, fetchSession, applyEditorAction } = deps;
  const [saveStatus, setSaveStatus] = useState<string>("");
  const [conflictSheet, setConflictSheet] = useState<CharacterSheet | null>(null);
  /** Id of the character last saved to the account, for the "View character sheet" link. */
  const [lastCloudSavedId, setLastCloudSavedId] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [saveMenuOpen, setSaveMenuOpen] = useState<boolean>(false);
  const [saveOptionsOpen, setSaveOptionsOpen] = useState<boolean>(false);
  const [saveTarget, setSaveTarget] = useState<SaveTarget>("cloud");
  const [saveVisibility, setSaveVisibility] = useState<"private" | "public">(
    () => ((localStorage.getItem("ws_pref_visibility") as "private" | "public") || "private")
  );
  const [saveNew, setSaveNew] = useState<boolean>(false);
  const [saveNewAvailable, setSaveNewAvailable] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string>("");
  const [saveExistingRecord, setSaveExistingRecord] = useState<boolean>(false);
  const saveToLocalStorage = (targetSheet: CharacterSheet) => {
    const saves = loadLocalSaves();
    saves[targetSheet.id] = targetSheet;
    saveLocalSaves(saves);
    saveLastSaved(targetSheet);
    saveDraft(targetSheet);
    setSaveStatus("saved locally");
    setSheet(targetSheet);
    setBaselineSheetJson(JSON.stringify(targetSheet));
  };

  /** Characters saved with "Save on this device", newest first, for the My Characters page. */
  const [localSaveList, setLocalSaveList] = useState<CharacterSheet[]>([]);
  const refreshLocalSaveList = () =>
    setLocalSaveList(
      Object.values(loadLocalSaves()).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
    );
  const deleteLocalSave = async (entry: CharacterSheet) => {
    const ok = await confirmDialog({
      title: `Delete "${entry.name || "Unnamed Character"}"?`,
      message: "It's removed from this device. This can't be undone.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    const saves = loadLocalSaves();
    delete saves[entry.id];
    saveLocalSaves(saves);
    refreshLocalSaveList();
  };

  const localSaveExists = (id: string) => {
    const saves = loadLocalSaves();
    return Boolean(saves[id]);
  };

  const checkCloudExists = async (id: string): Promise<boolean> => {
    try {
      await fetchCharacter(id);
      return true;
    } catch {
      return false;
    }
  };

  /**
   * Save to the account. `asNew`/`visibility` default to the Save options dialog's choices.
   * Stays on the page; the header then links to the character sheet.
   */
  const handleCloudSave = async (opts?: {
    force?: boolean;
    asNew?: boolean;
    visibility?: "private" | "public";
  }): Promise<boolean> => {
    const asNew = opts?.asNew ?? saveNew;
    const visibility = opts?.visibility ?? saveVisibility;
    setSaveStatus("saving...");
    setSaveError("");
    setConflictSheet(null);
    setValidationErrors([]);
    const safeSkills =
      sheet.skills && !Array.isArray(sheet.skills)
        ? Object.fromEntries(Object.entries(sheet.skills))
        : {};
    const normalized: CharacterSheet = {
      ...sheet,
      skills: safeSkills,
      attributes: sheet.attributes ?? { phys: 0, ref: 0, soc: 0, ment: 0 },
      stress: sheet.stress ?? { current: 0, cuf: 0, cufLoss: 0 },
      wounds: sheet.wounds ?? { light: 0, moderate: 0, heavy: 0 },
      weapons: sheet.weapons ?? [],
      inventory: sheet.inventory ?? [],
      nanomancy: sheet.nanomancy
        ? {
            primaryField: sheet.nanomancy.primaryField,
            knownEffects: [...new Set(sheet.nanomancy.knownEffects ?? [])],
            preferredND: clampInt(Number(sheet.nanomancy.preferredND ?? 2), 0, 4),
            ...(sheet.nanomancy.customEffects?.length ? { customEffects: sheet.nanomancy.customEffects } : {}),
          }
        : undefined,
    };
    const id = asNew ? crypto.randomUUID() : sheet.id;
    try {
      const result = await saveCharacter(
        { ...normalized, id },
        {
          visibility,
          create: asNew,
          fallbackToCreate: !asNew,
          useOptimisticLock: !asNew,
          force: opts?.force,
        }
      );
      if (!result.ok) {
        if (result.error === "conflict") {
          setSaveStatus("conflict");
          setSaveError("This character was saved somewhere else since you opened it.");
          setConflictSheet(result.conflict ?? null);
          return false;
        }
        if (result.error === "validation_failed" && Array.isArray(result.details)) {
          setSaveStatus("invalid");
          setSaveError("This character can't be saved yet. See the problems below.");
          setValidationErrors(result.details.map(String));
          return false;
        }
        setSaveStatus("failed");
        setSaveError(describeCharacterSaveError(result));
        return false;
      }
      const saved = result.sheet;
      rememberCloudRevision(saved.id, result.sheet.updatedAt);
      writeCharacterVisibilityPreference(saved.id, visibility);
      // Keep edits made while the save was in flight: they stay unsaved (dirty).
      const sentSheet = sheet;
      setSheet((prev) => (prev === sentSheet ? saved : { ...prev, id: saved.id, createdAt: saved.createdAt }));
      saveLastSaved(saved);
      setBaselineSheetJson(JSON.stringify(saved));
      setSaveStatus("saved");
      setLastCloudSavedId(saved.id);
      return true;
    } catch (err) {
      setSaveStatus("failed");
      setSaveError(err instanceof Error ? err.message : "Save failed");
      return false;
    }
  };

  /** Whether one more cloud character fits; sets the error message when it doesn't. */
  const cloudCreateAllowed = async (): Promise<boolean> => {
    try {
      const count = (await listCharacters()).length;
      if (count < characterLimit) return true;
      setSaveError(`Character limit reached (${characterLimit}). Delete one before creating a new copy.`);
    } catch {
      setSaveError("Unable to verify character limit right now.");
    }
    return false;
  };

  /**
   * The main Save button: one click saves to the account (same character, its usual
   * visibility) and stays here. Logged out, it opens the save menu (device save / log in).
   * `continueWith` is an editor action to run after a successful save.
   */
  const quickSave = async (continueWith?: EditorAction | null) => {
    if (!user) {
      await openSaveMenu();
      if (continueWith) setPendingEditorAction(continueWith);
      return;
    }
    setSaveError("");
    setDeriveManualTick((tick) => tick + 1);
    const known = Boolean(cloudRevision(sheet.id)) || (await checkCloudExists(sheet.id));
    if (!known && !(await cloudCreateAllowed())) return;
    const visibility = readCharacterVisibilityPreferences()[sheet.id] ?? settingsVisibilityDefault;
    const ok = await handleCloudSave({ asNew: false, visibility });
    if (ok && continueWith) await applyEditorAction(continueWith);
  };

  const openSaveMenu = async () => {
    await fetchSession();
    setSaveError("");
    setAuthError("");
    setSaveMenuOpen(true);
  };

  const openSaveOptions = async (target: SaveTarget) => {
    setSaveTarget(target);
    setSaveNew(false);
    if (target === "cloud") {
      const exists = await checkCloudExists(sheet.id);
      setSaveExistingRecord(exists);
      setSaveNewAvailable(exists);
      const perCharacterVisibility = readCharacterVisibilityPreferences()[sheet.id];
      setSaveVisibility(perCharacterVisibility ?? settingsVisibilityDefault);
    } else {
      const exists = localSaveExists(sheet.id);
      setSaveExistingRecord(exists);
      setSaveNewAvailable(exists);
    }
    setSaveMenuOpen(false);
    setSaveOptionsOpen(true);
  };

  const executeSave = async () => {
    setDeriveManualTick((tick) => tick + 1);
    if (saveTarget === "cloud") {
      const creatingNew = saveNew || !saveExistingRecord;
      if (creatingNew && !(await cloudCreateAllowed())) return;
      const continueAction = pendingEditorAction;
      const ok = await handleCloudSave();
      if (ok) {
        setSaveOptionsOpen(false);
        setSaveMenuOpen(false);
        if (continueAction) {
          setPendingEditorAction(null);
          await applyEditorAction(continueAction);
        }
      }
      return;
    }
    if (saveNew || !saveExistingRecord) {
      const used = Object.keys(loadLocalSaves()).length;
      if (used >= characterLimit) {
        setSaveError(`Character limit reached (${characterLimit}). Delete one under My Characters → Saved on this device, then try again.`);
        return;
      }
    }
    const targetSheet = saveNew
      ? {
          ...sheet,
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }
      : { ...sheet };
    saveToLocalStorage(targetSheet);
    setSaveOptionsOpen(false);
    setSaveMenuOpen(false);
    if (pendingEditorAction) {
      const continueAction = pendingEditorAction;
      setPendingEditorAction(null);
      await applyEditorAction(continueAction);
    }
  };

  /**
   * Throw away unsaved changes: go back to this character's saved copy (cloud first when logged
   * in, else this device). Only a character that was never saved anywhere resets to blank.
   */
  const resetToLastSaved = async () => {
    const discard = await confirmDialog({
      title: "Discard unsaved changes?",
      message: "The character goes back to its last saved copy.",
      confirmLabel: "Discard changes",
      danger: true,
    });
    if (!discard) return;
    const restore = (saved: CharacterSheet, status: string) => {
      setSheet(saved);
      setBaselineSheetJson(JSON.stringify(saved));
      setSaveStatus(status);
    };
    if (user) {
      try {
        const remote = await fetchCharacter(sheet.id);
        rememberCloudRevision(remote.id, remote.updatedAt);
        saveLastSaved(remote);
        restore(remote, "reset to cloud saved copy");
        return;
      } catch (err) {
        const notInCloud = err instanceof Error && /\) 40[34]:/.test(err.message);
        if (!notInCloud) {
          setSaveError("Couldn't load the saved copy right now, so nothing was reset. Try again in a moment.");
          return;
        }
      }
    }
    const localMatch = loadLocalSaves()[sheet.id];
    if (localMatch) {
      restore(localMatch, "reset to local saved copy");
      return;
    }
    const lastSaved = loadLastSaved();
    if (lastSaved?.id === sheet.id) {
      restore(lastSaved, "reset to last saved copy");
      return;
    }
    const blankOk = await confirmDialog({
      title: "Start a blank character?",
      message: "This character was never saved, so resetting starts a blank character.",
      confirmLabel: "Start blank",
      danger: true,
    });
    if (!blankOk) return;
    const blank = createBlankCharacter();
    restore(blank, "reset to blank sheet");
    setStep("origin");
  };

  return { conflictSheet, deleteLocalSave, executeSave, handleCloudSave, lastCloudSavedId, localSaveList, openSaveMenu, openSaveOptions, quickSave, refreshLocalSaveList, resetToLastSaved, saveError, saveMenuOpen, saveNew, saveNewAvailable, saveOptionsOpen, saveStatus, saveTarget, saveVisibility, setConflictSheet, setSaveError, setSaveMenuOpen, setSaveNew, setSaveOptionsOpen, setSaveStatus, setSaveVisibility, validationErrors };
}
