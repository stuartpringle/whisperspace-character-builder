import { isRunningImplant } from "@whisperspace/sdk";
import { normalizeImportedCharacterRecord } from "@whisperspace/sdk";
import { useSave } from "./useSave";
import { empathPathsFor } from "../model/empathy";
import { repairResetGear } from "../model/gearRepair";
import { useRulesData } from "./useRulesData";
import { useCharacterList } from "./useCharacterList";
import { useRandomCharacter } from "./useRandomCharacter";
import { useGear } from "./useGear";
import { useNanomancy } from "./useNanomancy";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { confirmLeave } from "../ui/leaveGuard";
import { confirmDialog } from "../ui/dialogs";
import { type GameplayTargets } from "../ui/GameplayEffectEditor";
import { featFromOption, type FeatOption } from "../model/rulesTables";
import { createPlatformClient, toPlatformClientHttpError } from "@whisperspace/sdk/platform-client";
import type { AttributeKey, BuilderStep, CharacterSheet } from "../model/character";
import { createNewCharacter, startingCreditsFor, updateTimestamp } from "../model/character";
import { MAX_RANK_INHERENT, MAX_RANK_OFF_FOCUS, MAX_RANK_ON_FOCUS, type LearningFocus, type SkillEntry } from "../model/skills";
import { clearDraft, loadDraft, loadDraftSaved, loadLocalSaves, rememberCloudRevision, saveDraft, saveDraftSaved } from "../storage/local";
import { sheetChanges, startFromDraft, type ResumeOffer } from "./draftResume";
import { exportCharacterPdf, readCharacterFile } from "../storage/transfer";
import { onDisplayNameChanged } from "../ui/displayName";
import { readLoginRequest, withoutLoginRequest } from "./loginReturn";
import { CHARACTER_API_URL, PASSWORD_MIN_LENGTH, authenticate, fetchCharacter, getAuthSession, listCharacters, logout, requestPasswordReset, resetPassword as resetAccountPassword, type AuthUser } from "../platform/characterApi";
import { buildDerivedCalcPayloads, deriveCharacterStats } from "../platform/derive";
import { createMathRollProvider, ModularDiceRoller, type DiceRollRequest, type DiceRollResult } from "../ui/dice";
import { hasNanomancyFeat } from "../model/nanomancy";
import { mergeHomebrew, mergeHomebrewFeats } from "../model/homebrew";
import { useHomebrew } from "./useHomebrew";
import { activeArmour as findActiveArmour, armourList } from "../model/armour";
import { STEPS, STEP_KEY, STEP_PARAM, isBuilderStep, initialBuilderStep, CHARACTER_LIMIT, type AppPage, type EditorAction } from "./constants";
import { PREF_AUTO_UPDATE, updatesThemselves } from "@whisperspace/sdk/platform-client";
import { PREF_LANDING, PREF_VISIBILITY, accountPreference, saveAccountPreferences } from "./accountPreferences";

/**
 * All of the builder app's state and actions (the former body of App): rules data, the
 * character being edited, saving, accounts, the character list and page routing. Pages and
 * steps get the returned object and take what they need from it.
 */
export function useBuilderApp() {
  const detectPage = (): AppPage => {
    const path = window.location.pathname;
    if (path === "/" || path === "" || path === "/index.html") return "builder";
    if (/^\/character\/[^/]+$/.test(path)) return "view";
    if (path === "/characters" || path === "/characters/") return "characters";
    if (path === "/settings" || path === "/settings/") return "settings";
    if (path === "/bestiary" || path.startsWith("/bestiary/")) return "bestiary";
    if (path === "/gear" || path.startsWith("/gear/")) return "gear";
    if (path === "/feats" || path.startsWith("/feats/")) return "feats";
    if (path === "/pregens" || path.startsWith("/pregens/")) return "pregens";
    // Handouts were a tab of /encounters (Owlbear and old links still point there).
    if (path === "/encounters/handouts" || path.startsWith("/encounters/handouts/")) {
      window.history.replaceState(window.history.state, "", path.replace("/encounters/handouts", "/handouts") + window.location.search);
      return "handouts";
    }
    if (path === "/encounters" || path.startsWith("/encounters/")) return "encounters";
    if (path === "/handouts" || path.startsWith("/handouts/")) return "handouts";
    if (path === "/tables" || path.startsWith("/tables/")) return "tables";
    if (path === "/modules" || path.startsWith("/modules/")) return "modules";
    if (path === "/places" || path.startsWith("/places/")) return "places";
    if (path === "/campaigns" || path.startsWith("/campaigns/")) return "campaigns";
    if (path === "/moderation") return "moderation";
    if (path === "/admin/characters") return "adminCharacters";
    if (path === "/connect") return "connect";
    if (path === "/owlbear") return "owlbear";
    if (/^\/buy\/[^/]+\/?$/.test(path)) return "buy";
    if (path === "/redeem" || path === "/redeem/") return "redeem";
    return "notFound";
  };
  const [page, setPage] = useState<AppPage>(() => detectPage());
  const rulesBase = useMemo(
    () =>
      (import.meta as any).env?.VITE_RULES_API_BASE ||
      "https://rules-api.whisperspace.com/rules-api/latest",
    []
  );
  const calcBase = useMemo(
    () =>
      (import.meta as any).env?.VITE_CALC_API_BASE ||
      "https://rules-api.whisperspace.com/rules-api/calc",
    []
  );
  const apiBase = CHARACTER_API_URL;
  const platformClient = useMemo(
    () =>
      createPlatformClient({
        rulesApiBase: rulesBase,
        calcApiBase: calcBase,
        characterApiBase: apiBase,
        credentials: "include",
      }),
    [apiBase, calcBase, rulesBase]
  );
  const [start] = useState(() => startFromDraft(loadDraft(), loadDraftSaved(), createNewCharacter));
  const [sheet, setSheet] = useState<CharacterSheet>(start.sheet);
  /** Unsaved changes found on load, waiting for "pick up where you left off?" (app/draftResume.ts). */
  const [resumeOffer, setResumeOffer] = useState<ResumeOffer | null>(start.offer);
  const [step, setStep] = useState<BuilderStep>(initialBuilderStep);
  /** Set by goToStep so the next URL update adds a history entry (Back = previous step). */
  const stepPushRef = useRef(false);
  const stepCardRef = useRef<HTMLElement | null>(null);
  const nanomancyUnlocked = useMemo(() => hasNanomancyFeat(sheet), [sheet]);
  const empathPaths = useMemo(() => empathPathsFor(sheet), [sheet]);
  const [importError, setImportError] = useState<string>("");
  const [skillSearch, setSkillSearch] = useState<string>("");
  const [derivedStats, setDerivedStats] = useState<{ speed: number; capacity: number }>({
    speed: 0,
    capacity: 0,
  });
  /** Speed and capacity come from the rules API; false until they have for this character. */
  const [derivedReady, setDerivedReady] = useState(false);
  const [openSkillInfoId, setOpenSkillInfoId] = useState<string | null>(null);
  const [featPick, setFeatPick] = useState("");
  const {
    retryRulesData,
    archetypeIntro,
    backgroundOptions,
    conceptIntro,
    creditsIntro,
    featOptions,
    gearData,
    gearError,
    gearStatus,
    motivationOptions,
    resolveSkillTooltip,
    resolveWeaponKeywordTooltip,
    armourKeywords,
    weaponKeywordTooltips,
    rulesCacheNote,
    rulesError,
    rulesFetchedAt,
    rulesStatus,
    rulesVersion,
    skillLabelById,
    skillsData,
    skillsError,
    skillsStatus,
  } = useRulesData({ platformClient });
  const [skillPointsAdjustAmount, setSkillPointsAdjustAmount] = useState<number>(0);
  const [skillPointsModalOpen, setSkillPointsModalOpen] = useState<boolean>(false);
  const [skillPointsAdjustError, setSkillPointsAdjustError] = useState<string>("");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessionChecked, setSessionChecked] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>("");
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [authEmail, setAuthEmail] = useState<string>("");
  const [authPassword, setAuthPassword] = useState<string>("");
  const [showResetRequest, setShowResetRequest] = useState<boolean>(false);
  const [resetEmail, setResetEmail] = useState<string>("");
  const [resetPassword, setResetPassword] = useState<string>("");
  const [resetToken, setResetToken] = useState<string>("");
  const [authDialogOpen, setAuthDialogOpen] = useState<boolean>(false);
  const [authPostLoginAction, setAuthPostLoginAction] = useState<"none" | "save">("none");
  // Logging in for another Whisperspace site (loginReturn.ts): the page to go back to.
  const [loginReturnTo, setLoginReturnTo] = useState<string | null>(null);
  const [creditsModalOpen, setCreditsModalOpen] = useState<boolean>(false);
  const [skillGroupsCollapsed, setSkillGroupsCollapsed] = useState<Record<string, boolean>>({
    "inherent-phys": false,
    "inherent-ref": false,
    "inherent-soc": false,
    "inherent-ment": false,
    "focus-combat": false,
    "focus-education": false,
    "focus-vehicles": false,
  });
  const [importDialogOpen, setImportDialogOpen] = useState<boolean>(false);
  const [importDragActive, setImportDragActive] = useState<boolean>(false);
  const characterLimit = user?.characterLimit ?? CHARACTER_LIMIT;
  const [unsavedPromptOpen, setUnsavedPromptOpen] = useState<boolean>(false);
  const [pendingEditorAction, setPendingEditorAction] = useState<
    null | EditorAction
  >(null);
  const [baselineSheetJson, setBaselineSheetJson] = useState<string>(() => JSON.stringify(start.saved));
  const [settingsVisibilityDefault, setSettingsVisibilityDefault] = useState<"private" | "public">(
    () => ((localStorage.getItem("ws_pref_visibility") as "private" | "public") || "private")
  );
  const [settingsLandingPage, setSettingsLandingPage] = useState<"builder" | "characters">(
    () => ((localStorage.getItem("ws_pref_landing") as "builder" | "characters") || "characters")
  );
  // Followed modules and places update themselves: the account's alone (no copy on the device).
  const savedAutoUpdate = updatesThemselves(user?.preferences);
  const [settingsAutoUpdate, setSettingsAutoUpdate] = useState(savedAutoUpdate);
  useEffect(() => setSettingsAutoUpdate(savedAutoUpdate), [savedAutoUpdate, user?.id]);
  // The preferences as last saved (Settings counts its unsaved changes against these).
  const [savedPrefs, setSavedPrefs] = useState(() => ({ visibility: settingsVisibilityDefault, landing: settingsLandingPage }));
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [viewId, setViewId] = useState<string>("");
  const [viewSheet, setViewSheet] = useState<CharacterSheet | null>(null);
  const [viewError, setViewError] = useState<string>("");
  const [viewOwnedByUser, setViewOwnedByUser] = useState<boolean>(false);
  /** The viewed character's visibility, when it's yours. */
  const [viewVisibility, setViewVisibility] = useState<"private" | "public">("private");
  const [viewExportOpen, setViewExportOpen] = useState<boolean>(false);
  const [printPreview, setPrintPreview] = useState<null | { sheet: CharacterSheet; speed: number; title: string }>(null);
  const [skillValidation, setSkillValidation] = useState<{
    valid: boolean;
    errors: string[];
    warnings: string[];
    spent: number;
    remaining: number;
  } | null>(null);
  const [deriveManualTick, setDeriveManualTick] = useState<number>(0);
  const [diceBusy, setDiceBusy] = useState<boolean>(false);
  const skillCalcTimer = useRef<number | null>(null);
  const deriveTimer = useRef<number | null>(null);
  const deriveInFlight = useRef<boolean>(false);
  const deriveQueued = useRef(false);
  const [gameplaySkillDeltas, setGameplaySkillDeltas] = useState<Record<string, number>>({});
  const [deriveRetryTick, setDeriveRetryTick] = useState(0);
  const deriveLastKey = useRef<string>("");
  const deriveHandledManualTick = useRef<number>(0);
  const previousUserRef = useRef<AuthUser | null>(null);
  /** Set by Log out, so only an explicit logout clears the open account character. */
  const explicitLogoutRef = useRef(false);
  const activeSessionUserIdRef = useRef<string | null>(null);
  // Before useCharacterList: its effects read this ref, and effects run in declaration order, so
  // updating it in a later effect made the first list load after login see no user and skip.
  useEffect(() => {
    activeSessionUserIdRef.current = user?.id ?? null;
  }, [user?.id]);

  const {
    addCharacterGroup,
    availableCharacterGroups,
    characterGroupDraft,
    characterGroupFilter,
    characterGroupMembers,
    characterListError,
    characterListLoading,
    characterListViewMode,
    characterSearch,
    characterSheetsById,
    characterSummaries,
    characterTagsById,
    characterVisibilitySavingId,
    confirmRemoveGroup,
    copiedCharacterId,
    draggingGroupName,
    duplicateCharacter,
    saveCharacterCopy,
    moveCharacterGroup,
    renameCharacterGroup,
    characterSortKey,
    characterSortDirection,
    duplicatingCharacterId,
    groupDragOverName,
    groupRemovalBusy,
    groupRemovalTarget,
    groupsManagerOpen,
    handleGroupDrop,
    handleUngroupedDrop,
    readCharacterVisibilityPreferences,
    refreshCharacterList,
    reorderCharacterGroups,
    setCharacterGroup,
    setCharacterGroupDraft,
    setCharacterGroupFilter,
    setCharacterListError,
    setCharacterListViewMode,
    setCharacterSearch,
    setCharacterSheetsById,
    setCharacterSummaries,
    setCharacterTagsById,
    setCopiedCharacterId,
    setDraggedCharacterId,
    setDraggingGroupName,
    setGroupDragOverName,
    setGroupRemovalTarget,
    setGroupsManagerOpen,
    sortHeaderLabel,
    sortedFilteredCharacters,
    sortedSearchedCharacters,
    syncCharacterViewModeQuery,
    toggleCharacterVisibility,
    toggleSort,
    writeCharacterVisibilityPreference,
  } = useCharacterList({
    page,
    user,
    characterLimit,
    activeSessionUserIdRef,
  });
  const diceRoller = useMemo(() => {
    const roller = new ModularDiceRoller();
    roller.register(createMathRollProvider());
    return roller;
  }, []);

  const runDiceRoll = useCallback(
    async (request: DiceRollRequest): Promise<DiceRollResult | null> => {
      if (diceBusy) return null;
      try {
        setDiceBusy(true);
        return await diceRoller.roll(request);
      } finally {
        setDiceBusy(false);
      }
    },
    [diceBusy, diceRoller]
  );

  /** Downloads a character's printable PDF with its speed worked out now (not a stale value). */
  const downloadCharacterPdf = useCallback(
    async (targetSheet: CharacterSheet) => {
      if (!skillsData) return;
      let speed = derivedStats.speed;
      try {
        speed = (await deriveCharacterStats(platformClient, targetSheet, skillsData, derivedStats)).speed;
      } catch {
        // keep the last known speed
      }
      await exportCharacterPdf(targetSheet, skillsData, { speed });
    },
    [platformClient, skillsData, derivedStats]
  );

  const openPrintPreview = useCallback(
    (targetSheet: CharacterSheet, fallbackSpeed: number) => {
      if (!skillsData) return;
      setPrintPreview({
        sheet: targetSheet,
        speed: fallbackSpeed,
        title: targetSheet.name?.trim() || "Unnamed Character",
      });
      void deriveCharacterStats(platformClient, targetSheet, skillsData, derivedStats)
        .then((derived) => {
          setPrintPreview((current) => {
            if (!current || current.sheet.id !== targetSheet.id) return current;
            return {
              ...current,
              speed: derived.speed,
            };
          });
        })
        .catch(() => {
          // Keep the fallback speed already shown in the preview.
        });
    },
    [derivedStats, platformClient, skillsData]
  );

  useEffect(() => {
    const url = new URL(window.location.href);
    const token = url.searchParams.get("token") || "";
    if (token) {
      setResetToken(token);
      setAuthDialogOpen(true);
    }
    if (url.pathname.startsWith("/character/")) {
      setViewId(url.pathname.replace("/character/", ""));
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(STEP_KEY, step);
  }, [step]);

  // Mirror the step into the builder's URL: a new history entry when the user moved
  // (goToStep), otherwise (loads, resets, arriving at "/") replace the current one.
  useEffect(() => {
    if (page !== "builder") return;
    const url = new URL(window.location.href);
    if (step === "origin") url.searchParams.delete(STEP_PARAM);
    else url.searchParams.set(STEP_PARAM, step);
    const push = stepPushRef.current;
    stepPushRef.current = false;
    if (url.href === window.location.href) return;
    if (push) window.history.pushState({}, "", url);
    else window.history.replaceState(window.history.state, "", url);
  }, [page, step]);

  // Nanomancy and Empathy steps only exist with their feats.
  useEffect(() => {
    if ((step === "nanomancy" && !nanomancyUnlocked) || (step === "empathy" && empathPaths.length === 0)) setStep("feats");
  }, [step, nanomancyUnlocked, empathPaths.length]);

  useEffect(() => {
    const onPop = () => {
      setPage(detectPage());
      const urlStep = new URLSearchParams(window.location.search).get(STEP_PARAM);
      if (detectPage() === "builder") setStep(isBuilderStep(urlStep) ? urlStep : "origin");
      if (window.location.pathname.startsWith("/character/")) {
        setViewId(window.location.pathname.replace("/character/", ""));
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // The saved copy is kept beside the draft, so a reload can tell the draft's unsaved changes.
  useEffect(() => {
    try {
      saveDraftSaved(JSON.parse(baselineSheetJson) as CharacterSheet);
    } catch {
      // ignore
    }
  }, [baselineSheetJson]);

  // What the Origin step's pickers show: the rules entry the character's own text is (a rolled
  // double motivation is "First + Second"; a background is "Name — description"), or "" when
  // it's empty or the player's own words.
  const motivationPick = useMemo(() => {
    const current = (sheet.motivation ?? "").trim();
    if (!current) return "";
    const first = current.split(" + ")[0]?.trim();
    return motivationOptions.find((opt) => opt.name === current || opt.name === first)?.name ?? "";
  }, [motivationOptions, sheet.motivation]);
  const backgroundPick = useMemo(() => {
    const current = (sheet.background ?? "").trim().split(" — ")[0]?.trim();
    if (!current) return "";
    return backgroundOptions.find((opt) => opt.name === current)?.name ?? "";
  }, [backgroundOptions, sheet.background]);

  // A display name chosen anywhere (Settings, or when sharing asks for one) updates the user.
  useEffect(() => onDisplayNameChanged((displayName) => setUser((u) => (u ? { ...u, displayName } : u))), []);

  /** Who is logged in (the session cookie decides). */
  const fetchSession = async () => {
    try {
      const { user: sessionUser } = await getAuthSession();
      setUser(sessionUser);
    } catch {
      // Network or server trouble says nothing about the session: keep who we think is signed in
      // (treating it as a logout used to clear the open character).
    }
  };

  useEffect(() => {
    let active = true;
    setSessionChecked(false);
    const run = async () => {
      await fetchSession();
      if (active) setSessionChecked(true);
    };
    void run();
    return () => {
      active = false;
    };
  }, [apiBase]);

  useEffect(() => {
    // Opening another character answers the offer: start from the saved one.
    if (resumeOffer && sheet.id !== resumeOffer.draft.id) setResumeOffer(null);
    // Nothing is written over unsaved changes found on load until they're picked up or dropped.
    else if (!resumeOffer) saveDraft(sheet);
  }, [sheet, resumeOffer]);
  const resumeDraft = (pickUp: boolean) => {
    if (pickUp && resumeOffer) setSheet(resumeOffer.draft);
    setResumeOffer(null);
  };

  // Cloud sync is now handled through the Save dialog and authenticated sessions.

  const gameplayFieldSignature = useMemo(
    () =>
      JSON.stringify({
        weapons: (sheet.weapons ?? []).map((weapon, idx) => ({
          key: weapon.id ?? idx,
          gameplayEffects: weapon.gameplayEffects ?? "",
        })),
        armours: (sheet.armours ?? []).map((armour, idx) => ({
          key: armour.id ?? idx,
          gameplayEffects: armour.gameplayEffects ?? "",
        })),
        equippedArmourId: sheet.equippedArmourId,
        armour: sheet.armour
          ? {
              key: sheet.armour.name ?? "armour",
              gameplayEffects: sheet.armour.gameplayEffects ?? "",
            }
          : null,
        items: (sheet.inventory ?? []).map((item, idx) => ({
          key: item.id ?? idx,
          gameplayEffects: item.gameplayEffects ?? "",
          running: isRunningImplant(item),
        })),
        feats: (sheet.feats ?? []).map((feat, idx) => ({
          key: feat.name ?? idx,
          gameplayEffects: feat.gameplayEffects ?? "",
        })),
      }),
    [sheet.weapons, sheet.armour, sheet.armours, sheet.equippedArmourId, sheet.inventory, sheet.feats]
  );

  useEffect(() => {
    if (!skillsData) return;
    if (skillCalcTimer.current) window.clearTimeout(skillCalcTimer.current);
    skillCalcTimer.current = window.setTimeout(async () => {
      try {
        const { normalizedWeapons, normalizedItems, normalizedArmour, normalizedFeats, gameplayEffects } =
          buildDerivedCalcPayloads(sheet, skillsData);
        const data = (await platformClient.calcPost("validate-sheet", {
          sheet: {
            ...sheet,
            learningFocus: sheet.learningFocus ?? "combat",
            skillPoints: sheet.skillPoints ?? 0,
          },
          learnedByFocus: skillsData.learned,
          inherentSkills: skillsData.inherent,
          maxRankInherent: MAX_RANK_INHERENT,
          maxRankOnFocus: MAX_RANK_ON_FOCUS,
          maxRankOffFocus: MAX_RANK_OFF_FOCUS,
          gameplayEffects,
          weapons: normalizedWeapons,
          armour: normalizedArmour,
          items: normalizedItems,
          feats: normalizedFeats,
        })) as {
          valid: boolean;
          errors: string[];
          warnings: string[];
          spent: number;
          remaining: number;
        };
        setSkillValidation(data);
      } catch {
        setSkillValidation(null);
      }
    }, 300);
    return () => {
      if (skillCalcTimer.current) window.clearTimeout(skillCalcTimer.current);
    };
    // gameplayFieldSignature: gear/feat effects change skill ranks too.
  }, [platformClient, skillsData, sheet.skills, sheet.skillPoints, sheet.learningFocus, gameplayFieldSignature]);

  useEffect(() => {
    if (!skillsData) return;
    const activeStep = step === "skills" || step === "review";
    const manualRequested = deriveManualTick > deriveHandledManualTick.current;
    if (!activeStep && !manualRequested) return;
    if (manualRequested) deriveHandledManualTick.current = deriveManualTick;
    if (deriveTimer.current) window.clearTimeout(deriveTimer.current);
    deriveTimer.current = window.setTimeout(async () => {
      if (deriveInFlight.current) {
        // Run again once the current request finishes, so the latest change is derived too.
        deriveQueued.current = true;
        return;
      }
      try {
        const {
          normalizedWeapons,
          normalizedItems,
          normalizedArmour,
          normalizedFeats,
          gameplayEffects,
        } = buildDerivedCalcPayloads(sheet, skillsData);
        const deriveKey = JSON.stringify({
          triggerStep: activeStep ? step : "manual",
          skills: sheet.skills ?? {},
          inherentSkills: skillsData.inherent,
          weapons: normalizedWeapons,
          armour: normalizedArmour ?? null,
          items: normalizedItems,
          feats: normalizedFeats,
          gameplayEffects,
        });
        if (deriveKey === deriveLastKey.current) return;
        deriveInFlight.current = true;
        const derived = await deriveCharacterStats(platformClient, sheet, skillsData, derivedStats);
        setGameplaySkillDeltas(derived.skillDeltas);
        const speedApplied = derived.speed;
        const capacityApplied = derived.capacity;
        setDerivedStats({
          speed: speedApplied,
          capacity: capacityApplied,
        });
        setDerivedReady(true);
        const appliedAttrs = derived.attributes;
        const appliedCuf = derived.cuf;
        const attrsChanged =
          appliedAttrs.phys !== sheet.attributes.phys ||
          appliedAttrs.ref !== sheet.attributes.ref ||
          appliedAttrs.soc !== sheet.attributes.soc ||
          appliedAttrs.ment !== sheet.attributes.ment;
        const cufChanged = appliedCuf !== sheet.stress.cuf;
        if (attrsChanged || cufChanged) {
          // Onto the latest sheet: the user may have edited other fields while this ran.
          updateSheet((prev) => ({
            ...prev,
            attributes: appliedAttrs,
            stress: { ...prev.stress, cuf: appliedCuf },
          }));
        }
        deriveLastKey.current = deriveKey;
      } catch {
        // ignore derive failures
        deriveLastKey.current = "";
      } finally {
        deriveInFlight.current = false;
        if (deriveQueued.current) {
          deriveQueued.current = false;
          setDeriveRetryTick((tick) => tick + 1);
        }
      }
    }, 900);
    return () => {
      if (deriveTimer.current) window.clearTimeout(deriveTimer.current);
    };
  }, [
    platformClient,
    skillsData,
    step,
    sheet.id,
    sheet.skills,
    gameplayFieldSignature,
    deriveManualTick,
    deriveRetryTick,
  ]);



  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);
  const visibleSteps = useMemo(
    () => STEPS.filter((s) => (s.id !== "nanomancy" || nanomancyUnlocked) && (s.id !== "empathy" || empathPaths.length > 0)),
    [nanomancyUnlocked, empathPaths.length]
  );
  const currentStepIndex = useMemo(
    () => Math.max(0, visibleSteps.findIndex((s) => s.id === step)),
    [visibleSteps, step]
  );
  // gameplaySkillDeltas (state, set by the derive effect): rank changes from gear and feats.
  const displayedSkillRank = (id: string) => {
    const base = sheet.skills?.[id] ?? 0;
    const delta = gameplaySkillDeltas[id] ?? 0;
    return Math.max(0, Math.min(MAX_RANK_INHERENT, base + delta));
  };
  const gameplaySkillDelta = (id: string) => gameplaySkillDeltas[id] ?? 0;
  const savedSheet = useMemo(() => JSON.parse(baselineSheetJson) as CharacterSheet, [baselineSheetJson]);
  /** Unsaved changes, as the save bar counts them. */
  const changeCount = useMemo(() => sheetChanges(savedSheet, sheet), [savedSheet, sheet]);
  const isDirty = changeCount > 0;
  /** The save bar's Discard: back to the saved copy. */
  const discardChanges = () => setSheet(savedSheet);
  const inherentSkillGroups = useMemo(() => {
    const grouped: Record<AttributeKey, SkillEntry[]> = {
      phys: [],
      ref: [],
      soc: [],
      ment: [],
    };
    (skillsData?.inherent ?? []).forEach((skill) => {
      grouped[skill.attribute].push(skill);
    });
    return grouped;
  }, [skillsData]);

  const gameplayTargets = useMemo<GameplayTargets>(() => {
    const base = {
      attribute: [
        { key: "phys", label: "Physique" },
        { key: "ref", label: "Reflex" },
        { key: "soc", label: "Social" },
        { key: "ment", label: "Mental" },
      ],
      inherent_skill: (skillsData?.inherent ?? []).map((skill) => ({
        key: skill.id,
        label: skill.label,
      })),
      learning_focus_skill: Object.values(skillsData?.learned ?? {})
        .flat()
        .map((skill) => ({ key: skill.id, label: skill.label })),
      other: [
        { key: "cool_under_fire", label: "Cool Under Fire" },
        { key: "speed", label: "Speed" },
        { key: "carrying_capacity", label: "Carrying Capacity" },
      ],
    };
    return base;
  }, [skillsData]);

  const gameplayLabel = (target: string) =>
    gameplayTargets.attribute.find((entry) => entry.key === target)?.label ??
    gameplayTargets.other.find((entry) => entry.key === target)?.label ??
    skillLabelById[target] ??
    target;

  /** User moves to a step: adds a history entry, and brings the step's top into view. */
  const goToStep = (next: BuilderStep) => {
    if (next === step) return;
    stepPushRef.current = true;
    setStep(next);
    window.requestAnimationFrame(() => {
      const card = stepCardRef.current;
      if (!card) return;
      // Its top is under the sticky shared header (or above the screen): bring it into view.
      const headerBottom = document.querySelector("ws-header")?.getBoundingClientRect().bottom ?? 0;
      if (card.getBoundingClientRect().top < headerBottom) card.scrollIntoView({ block: "start" });
      card.focus({ preventScroll: true });
    });
  };

  const goNext = () => {
    if (currentStepIndex < visibleSteps.length - 1) {
      goToStep(visibleSteps[currentStepIndex + 1].id);
    }
  };

  const goPrev = () => {
    if (currentStepIndex > 0) {
      goToStep(visibleSteps[currentStepIndex - 1].id);
    }
  };

  /** Change the sheet and stamp it as edited. Pass an updater when called after an await, so edits made meanwhile survive. */
  const updateSheet = (next: CharacterSheet | ((prev: CharacterSheet) => CharacterSheet)) =>
    setSheet((prev) => updateTimestamp(typeof next === "function" ? next(prev) : next));

  /** Before replacing the open character: asks only when it has unsaved changes. */
  const confirmReplaceUnsaved = async (action: string) =>
    !isDirty ||
    (await confirmDialog({
      title: `${action}?`,
      message: `It replaces ${sheet.name || "the current character"}, and its unsaved changes will be lost.`,
      confirmLabel: action,
      danger: true,
    }));

  /** Put a character into the builder (after the unsaved-changes check), at Review. */
  const loadIntoBuilder = async (next: CharacterSheet, action: string): Promise<boolean> => {
    if (!(await confirmReplaceUnsaved(action))) return false;
    setSheet(next);
    setBaselineSheetJson(JSON.stringify(next));
    setStep("review");
    return true;
  };

  const handleImport = async (file: File | null) => {
    setImportError("");
    if (!file) return;
    try {
      const imported = await readCharacterFile(file);
      await loadIntoBuilder({ ...imported, id: imported.id || crypto.randomUUID() }, `Import "${imported.name || "Unnamed Character"}"`);
    } catch {
      setImportError("Could not read that file.");
    }
  };

  /** "Use this pregen": a new character from its snapshot, opened in the builder to save as your own. */
  const startFromPregen = async (snapshot: Record<string, unknown>) => {
    const now = new Date().toISOString();
    const record = normalizeImportedCharacterRecord(snapshot) as CharacterSheet;
    const next = { ...record, id: crypto.randomUUID(), createdAt: now, updatedAt: now, tags: [] };
    if (await loadIntoBuilder(next, `Use "${record.name || "this pregen"}"`)) await navigate("/");
  };

  const learningFocus = (sheet.learningFocus ?? "combat") as LearningFocus;
  const learningFocusLabel =
    learningFocus === "vehicles"
      ? "Vehicles"
      : learningFocus === "education"
        ? "Education"
        : "Combat";
  const allocatedSkillPoints = useMemo(
    () =>
      Object.values(sheet.skills ?? {}).reduce(
        (sum, rank) => sum + Math.max(0, Number(rank) || 0),
        0
      ),
    [sheet.skills]
  );
  const reviewSkillSpent = skillValidation?.spent ?? allocatedSkillPoints;
  const reviewSkillRemaining = skillValidation?.remaining ?? Math.max(0, (sheet.skillPoints ?? 0) - reviewSkillSpent);
  const reviewBackgroundSummary = (sheet.background ?? "").trim();
  const reviewBackgroundTag = reviewBackgroundSummary
    ? reviewBackgroundSummary.length > 36
      ? `${reviewBackgroundSummary.slice(0, 36)}...`
      : reviewBackgroundSummary
    : "Not set";
  const armourCollection = useMemo(() => armourList(sheet), [sheet.armour, sheet.armours]);
  const activeArmour = useMemo(
    () => findActiveArmour(sheet),
    [sheet.armour, sheet.armours, sheet.equippedArmourId]
  );
  const reviewLoadoutCount =
    (sheet.weapons ?? []).length + armourCollection.length + (sheet.inventory ?? []).length;
  const authFeedback = useMemo(() => {
    if (!authError) return null;
    if (authError === "reset_email_sent") {
      return {
        tone: "success" as const,
        text: "If that email exists, a reset link has been sent.",
      };
    }
    if (authError === "password_reset_ok") {
      return {
        tone: "success" as const,
        text: "Password updated. You can now sign in.",
      };
    }
    if (authError === "logout_failed") {
      return {
        tone: "error" as const,
        text: "Could not sign out right now. Try again.",
      };
    }
    if (authError === "reset_request_failed") {
      return {
        tone: "error" as const,
        text: "Could not send reset email. Check the address and try again.",
      };
    }
    if (authError === "reset_failed") {
      return {
        tone: "error" as const,
        text: "Reset link is invalid or expired. Request a new link.",
      };
    }
    if (authError === "auth_failed") {
      return {
        tone: "error" as const,
        text: "Sign in failed. Check email/password and try again.",
      };
    }
    if (authError === "invalid_credentials") {
      return {
        tone: "error" as const,
        text: "Username or Password incorrect",
      };
    }
    if (authError === "password_too_short") {
      return { tone: "error" as const, text: `Use at least ${PASSWORD_MIN_LENGTH} characters for your password.` };
    }
    if (authError === "password_too_long") {
      return { tone: "error" as const, text: "That password is too long (200 characters at most)." };
    }
    if (authError === "user_exists") {
      return { tone: "error" as const, text: "There's already an account with that email. Log in, or reset its password." };
    }
    if (authError === "rate_limited") {
      return { tone: "error" as const, text: "Too many tries. Wait a few minutes and try again." };
    }
    return { tone: "error" as const, text: authError };
  }, [authError]);

  const updateSkillRank = (id: string, next: number, max: number) => {
    const clamped = Math.max(0, Math.min(max, next));
    const nextSkills = { ...(sheet.skills ?? {}) };
    if (clamped <= 0) {
      delete nextSkills[id];
    } else {
      nextSkills[id] = clamped;
    }
    updateSheet({ ...sheet, skills: nextSkills });
  };

  const nudgeSkillRank = (id: string, delta: number, max: number) => {
    const current = sheet.skills?.[id] ?? 0;
    updateSkillRank(id, current + delta, max);
  };

  const toggleSkillGroup = (key: string) => {
    setSkillGroupsCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const adjustSkillPoints = (direction: "add" | "remove") => {
    const delta = Math.max(0, Number(skillPointsAdjustAmount) || 0);
    if (!delta) return;
    const currentTotal = Math.max(0, sheet.skillPoints ?? 0);
    const spent =
      typeof skillValidation?.spent === "number"
        ? Math.max(0, skillValidation.spent)
        : Object.values(sheet.skills ?? {}).reduce((sum, rank) => sum + Math.max(0, Number(rank) || 0), 0);
    if (direction === "remove") {
      const next = Math.max(0, currentTotal - delta);
      if (next < spent) {
        setSkillPointsAdjustError(`Cannot reduce total below spent points (${spent} spent).`);
        return;
      }
      updateSheet({ ...sheet, skillPoints: next });
      setSkillPointsAdjustError("");
      setSkillPointsAdjustAmount(0);
      return;
    }
    updateSheet({ ...sheet, skillPoints: currentTotal + delta });
    setSkillPointsAdjustError("");
    setSkillPointsAdjustAmount(0);
  };

  const applyBackground = (name: string) => {
    const entry = backgroundOptions.find((opt) => opt.name === name);
    if (!entry) return;
    const text = entry.description ? `${entry.name} — ${entry.description}` : entry.name;
    updateSheet({ ...sheet, background: text });
  };

  const rollBackground = async () => {
    if (!backgroundOptions.length) return;
    const outcome = await runDiceRoll({
      count: 1,
      sides: backgroundOptions.length,
      label: "Background",
    });
    if (!outcome) return;
    const index = ((outcome.rolls[0] ?? 1) - 1) % backgroundOptions.length;
    applyBackground(backgroundOptions[index].name);
  };

  const applyMotivation = (name: string) => {
    if (!name) return;
    updateSheet({ ...sheet, motivation: name });
  };

  const rollMotivation = async () => {
    if (!motivationOptions.length) return;
    const firstResult = await runDiceRoll({
      count: 1,
      sides: motivationOptions.length,
      label: "Motivation",
    });
    if (!firstResult) return;
    const firstIndex = ((firstResult.rolls[0] ?? 1) - 1) % motivationOptions.length;
    const first = motivationOptions[firstIndex].name;
    let result = first;
    const twiceCheck = await runDiceRoll({ count: 1, sides: 12, label: "Roll Twice Check" });
    if (twiceCheck?.total === 12) {
      const secondResult = await runDiceRoll({
        count: 1,
        sides: motivationOptions.length,
        label: "Motivation (Second Roll)",
      });
      if (secondResult) {
        let secondIndex = ((secondResult.rolls[0] ?? 1) - 1) % motivationOptions.length;
        if (motivationOptions.length > 1 && secondIndex === firstIndex) {
          secondIndex = (secondIndex + 1) % motivationOptions.length;
        }
        const second = motivationOptions[secondIndex].name;
        result = `${first} + ${second}`;
      }
    }

    updateSheet((prev) => ({ ...prev, motivation: result }));
  };

  const rollStartingCredits = async () => {
    const outcome = await runDiceRoll({ count: 1, sides: 12, label: "Starting Money" });
    if (!outcome) return;
    const credits = startingCreditsFor(outcome.total);
    updateSheet((prev) => ({ ...prev, credits }));
  };

  const addRulesFeat = (option: FeatOption & { gameplayEffects?: string[] }) => {
    updateSheet((prev) => ({ ...prev, feats: [...(prev.feats ?? []), featFromOption(option)] }));
    setFeatPick("");
  };

  const addFeat = () => {
    updateSheet({
      ...sheet,
      feats: [...(sheet.feats ?? []), { name: "", description: "", gameplayEffects: [] }],
    });
  };

  const updateFeat = (index: number, next: Partial<CharacterSheet["feats"][number]>) => {
    const feats = [...(sheet.feats ?? [])];
    const current = feats[index];
    if (!current) return;
    feats[index] = { ...current, ...next };
    updateSheet({ ...sheet, feats });
  };

  const removeFeat = (index: number) => {
    const feats = [...(sheet.feats ?? [])];
    feats.splice(index, 1);
    updateSheet({ ...sheet, feats });
  };

  useEffect(() => {
    if (page === "characters") refreshLocalSaveList();
  }, [page]);

  const navigate = async (path: string) => {
    if (!(await confirmLeave())) return;
    window.history.pushState({}, "", path);
    // Pages with their own sub-routes (the bestiary's list / NPC / editor) follow the URL through
    // popstate, so header links work from inside them too (e.g. Bestiary from an NPC's editor).
    window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
    setPage(detectPage());
    if (path.startsWith("/character/")) {
      setViewId(path.replace("/character/", ""));
    }
  };

  const applyEditorAction = async (action: EditorAction) => {
    if (action.type === "local") {
      const local = loadLocalSaves()[action.id];
      if (!local) {
        setSaveError("That local save no longer exists.");
        return;
      }
      setSheet(local);
      setBaselineSheetJson(JSON.stringify(local));
      setStep("origin");
      navigate("/");
      return;
    }
    if (action.type === "add") {
      const blank = createNewCharacter();
      setSheet(blank);
      setBaselineSheetJson(JSON.stringify(blank));
      setStep("origin");
      navigate("/");
      return;
    }
    try {
      const loaded = await fetchCharacter(action.id);
      rememberCloudRevision(loaded.id, loaded.updatedAt);
      setSheet(loaded);
      setBaselineSheetJson(JSON.stringify(loaded));
      setStep("origin");
      navigate("/");
    } catch {
      setSaveError("Failed to load character for edit.");
    }
  };

  const {
    conflictSheet,
    deleteLocalSave,
    removeLocalSave,
    executeSave,
    handleCloudSave,
    lastCloudSavedId,
    localSaveList,
    openSaveMenu,
    openSaveOptions,
    quickSave,
    refreshLocalSaveList,
    saveError,
    saveMenuOpen,
    saveNew,
    saveNewAvailable,
    saveOptionsOpen,
    saveStatus,
    saveTarget,
    saveVisibility,
    setConflictSheet,
    setSaveError,
    setSaveMenuOpen,
    setSaveNew,
    setSaveOptionsOpen,
    setSaveStatus,
    setSaveVisibility,
    validationErrors,
  } = useSave({
    writeCharacterVisibilityPreference,
    sheet,
    setSheet,
    user,
    setAuthError,
    characterLimit,
    pendingEditorAction,
    setPendingEditorAction,
    setBaselineSheetJson,
    settingsVisibilityDefault,
    setDeriveManualTick,
    readCharacterVisibilityPreferences,
    fetchSession,
    applyEditorAction,
  });

  // Gear damaged by the old reload bug: refilled from the catalog once per opened character and
  // left unsaved, so the player sees what changed and saves to keep it.
  const gearRepairCheckedRef = useRef("");
  useEffect(() => {
    if (!gearData || gearRepairCheckedRef.current === sheet.id) return;
    gearRepairCheckedRef.current = sheet.id;
    const { sheet: repaired, repairs } = repairResetGear(sheet, gearData);
    if (!repairs.length) return;
    setSheet(repaired);
    setSaveStatus(
      `restored catalog stats for ${repairs.map((r) => r.name).join(", ")} (reset by an old bug). Save to keep the fix.`
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gearData, sheet.id]);

  // Another character: its speed and capacity aren't known until the rules API answers again.
  useEffect(() => {
    setDerivedReady(false);
    deriveLastKey.current = "";
  }, [sheet.id]);
  const shownViewSheet = useMemo(
    () => (viewSheet && gearData ? repairResetGear(viewSheet, gearData).sheet : viewSheet),
    [viewSheet, gearData]
  );
  const beginEditorAction = (action: EditorAction) => {
    if (isDirty) {
      setPendingEditorAction(action);
      setUnsavedPromptOpen(true);
      return;
    }
    void applyEditorAction(action);
  };

  /** Builder preferences: this device keeps a copy; a signed-in account keeps them for every device. */
  const applyPrefs = (visibility: "private" | "public", landing: "builder" | "characters") => {
    localStorage.setItem("ws_pref_visibility", visibility);
    localStorage.setItem("ws_pref_landing", landing);
    setSettingsVisibilityDefault(visibility);
    setSettingsLandingPage(landing);
    setSaveVisibility(visibility);
    setSavedPrefs({ visibility, landing });
  };
  const settingsChangeCount = Number(settingsVisibilityDefault !== savedPrefs.visibility) + Number(settingsLandingPage !== savedPrefs.landing) + Number(settingsAutoUpdate !== savedAutoUpdate);
  const discardSettings = () => {
    setSettingsVisibilityDefault(savedPrefs.visibility);
    setSettingsLandingPage(savedPrefs.landing);
    setSettingsAutoUpdate(savedAutoUpdate);
    setSettingsError(null);
  };
  const saveSettings = async () => {
    setSettingsSaving(true);
    setSettingsError(null);
    // On is the default: only "off" is kept.
    const changes = { [PREF_VISIBILITY]: settingsVisibilityDefault, [PREF_LANDING]: settingsLandingPage, [PREF_AUTO_UPDATE]: settingsAutoUpdate ? null : false };
    const error = user ? await saveAccountPreferences(changes) : null;
    setSettingsSaving(false);
    // Not saved to the account: they stay unsaved, with the save bar saying why (Save tries again).
    if (error) return setSettingsError(error);
    applyPrefs(settingsVisibilityDefault, settingsLandingPage);
    setUser((u) => (u ? { ...u, preferences: { ...u.preferences, ...changes } } : u));
  };
  // Signing in brings the account's preferences.
  useEffect(() => {
    const visibility = accountPreference(user, PREF_VISIBILITY);
    const landing = accountPreference(user, PREF_LANDING);
    if (visibility !== "private" && visibility !== "public" && landing !== "builder" && landing !== "characters") return;
    applyPrefs(
      visibility === "private" || visibility === "public" ? visibility : savedPrefs.visibility,
      landing === "builder" || landing === "characters" ? landing : savedPrefs.landing
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleAuth = async () => {
    setAuthError("");
    setAuthLoading(true);
    try {
      const payload = await authenticate(authMode as "signup" | "login", authEmail, authPassword);
      if (payload.error || !payload.user) {
        setAuthError(payload.error || "auth_failed");
      } else {
        const postLoginAction = authPostLoginAction;
        setUser(payload.user ?? null);
        setAuthEmail("");
        setAuthPassword("");
        localStorage.setItem("ws_auth_session", JSON.stringify({ user: payload.user ?? null }));
        localStorage.setItem("ws_auth_session_at", String(Date.now()));
        setAuthDialogOpen(false);
        if (loginReturnTo) {
          window.location.assign(loginReturnTo);
          return;
        }
        if (postLoginAction === "save") {
          setSaveMenuOpen(true);
        } else if (settingsLandingPage === "characters" && page === "builder" && !isDirty && !sheet.name?.trim()) {
          // Only from an empty builder: a character in progress stays open.
          navigate("/characters");
        }
        setAuthPostLoginAction("none");
      }
    } catch {
      setAuthError("auth_failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    setAuthError("");
    // Logging out takes the open account character off this device (shared computers): ask first
    // when it has unsaved changes.
    if (
      page === "builder" &&
      isDirty &&
      !(await confirmDialog({
        title: "Log out?",
        message: `${sheet.name || "The open character"} has unsaved changes. Logging out removes them from this device.`,
        confirmLabel: "Log out",
        danger: true,
      }))
    )
      return;
    try {
      const ok = await logout();
      if (ok) {
        explicitLogoutRef.current = true;
        setUser(null);
        setCharacterSummaries([]);
        setCharacterSheetsById({});
        setCharacterTagsById({});
        setCharacterGroupFilter("all");
        setDraggedCharacterId(null);
        setCharacterListError("");
        localStorage.removeItem("ws_auth_session");
        localStorage.removeItem("ws_auth_session_at");
        if (page !== "builder") {
          navigate("/");
        }
      }
    } catch {
      setAuthError("logout_failed");
    }
  };

  const handlePasswordRequest = async () => {
    setAuthError("");
    setAuthLoading(true);
    try {
      const payload = await requestPasswordReset(resetEmail);
      if (payload.error) {
        setAuthError(payload.error || "reset_request_failed");
      } else {
        setAuthError("reset_email_sent");
      }
    } catch {
      setAuthError("reset_request_failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!resetToken) return;
    setAuthError("");
    setAuthLoading(true);
    try {
      const payload = await resetAccountPassword(resetToken, resetPassword);
      if (payload.error) {
        setAuthError(payload.error || "reset_failed");
      } else {
        setAuthError("password_reset_ok");
        setResetToken("");
        setResetPassword("");
      }
    } catch {
      setAuthError("reset_failed");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleImportDrop = async (file: File | null) => {
    if (!file) return;
    await handleImport(file);
    setImportDialogOpen(false);
    setImportDragActive(false);
  };

  const handleViewLoad = async (id: string) => {
    if (!id) return;
    setViewSheet(null);
    setViewError("");
    try {
      const data = await fetchCharacter(id);
      setViewSheet(data);
    } catch (err) {
      const status = toPlatformClientHttpError(err).status;
      setViewError(
        status === 404 || status === 403
          ? "There's no character here you can see. It may have been deleted or made private, or the link may be wrong."
          : "Couldn't load this character. Check your connection and try again."
      );
    }
  };

  useEffect(() => {
    if (viewId) void handleViewLoad(viewId);
  }, [viewId]);

  useEffect(() => {
    if (page !== "view" || !viewId || !user) {
      setViewOwnedByUser(false);
      return;
    }
    let active = true;
    const checkOwnership = async () => {
      try {
        const summaries = await listCharacters();
        if (!active) return;
        const mine = summaries.find((entry) => entry.id === viewId);
        setViewOwnedByUser(Boolean(mine));
        setViewVisibility(mine?.visibility === "public" ? "public" : "private");
      } catch {
        if (!active) return;
        setViewOwnedByUser(false);
      }
    };
    void checkOwnership();
    return () => {
      active = false;
    };
  }, [page, user, viewId]);

  useEffect(() => {
    const previousUser = previousUserRef.current;
    const loggedOut = Boolean(previousUser) && !user;
    previousUserRef.current = user;

    if (!loggedOut || page !== "builder") return;
    const explicit = explicitLogoutRef.current;
    explicitLogoutRef.current = false;
    if (!explicit) {
      // The session ended by itself (expired, signed out elsewhere): never throw work away.
      setSaveStatus("signed out; your changes are still here: log in again to save them, or save on this device");
      return;
    }

    const saves = loadLocalSaves();
    const explicitLocal = saves[sheet.id];
    if (explicitLocal) {
      setSheet(explicitLocal);
      setBaselineSheetJson(JSON.stringify(explicitLocal));
      setStep("origin");
      saveDraft(explicitLocal);
      setSaveStatus("signed out; loaded explicit local save");
      return;
    }

    const blank = createNewCharacter();
    setSheet(blank);
    setBaselineSheetJson(JSON.stringify(blank));
    setStep("origin");
    clearDraft();
    setSaveStatus("signed out; unsaved cloud draft removed");
  }, [user, page, sheet.id]);

  useEffect(() => {
    if (!sessionChecked) return;
    const request = readLoginRequest(window.location.search);
    if (!request) return;
    if (user && request.returnTo) {
      window.location.replace(request.returnTo);
      return;
    }
    // The request stays in the address while there's somewhere to go back to: "Continue with
    // Google" returns to this address, signed in, and lands here again.
    if (user || !request.returnTo) {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${withoutLoginRequest(window.location.search)}${window.location.hash}`);
    }
    if (user) return;
    setLoginReturnTo(request.returnTo);
    setAuthPostLoginAction("none");
    setAuthDialogOpen(true);
    // Once, when the session is first known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionChecked]);

  // A character's sheet belongs under My Characters.
  const activeMenuPage = page === "view" ? "characters" : page;
  /** No skill points left (per the rules API's last check), so ranks can't go up. */
  const outOfSkillPoints = typeof skillValidation?.remaining === "number" && skillValidation.remaining <= 0;
  /** Steps with problems to fix, shown as a badge on the step tab. */
  const stepIssues: Partial<Record<BuilderStep, string>> = {
    ...(skillValidation && !skillValidation.valid
      ? { skills: skillValidation.errors[0] ?? "Skill allocation is over the limits" }
      : {}),
  };

  // A pending "open another character" only lives while the prompt or save dialogs are up:
  // backing out of them cancels it, so a later ordinary save doesn't jump to that character.
  useEffect(() => {
    if (!unsavedPromptOpen && !saveMenuOpen && !saveOptionsOpen && !authDialogOpen) setPendingEditorAction(null);
  }, [unsavedPromptOpen, saveMenuOpen, saveOptionsOpen, authDialogOpen]);

  /** Asked before leaving a character with unsaved changes for another one (or a new one). */
  const closeUnsavedPrompt = () => {
    setUnsavedPromptOpen(false);
    setPendingEditorAction(null);
  };
  const homebrew = useHomebrew(platformClient, user?.id ?? null);
  const {
    addKnownNanomancyEffect,
    availableNanomancyEffects,
    knownNanomancyEffects,
    nanomancyAddEffectId,
    nanomancyAddOpen,
    nanomancyEffectMeta,
    nanomancyEffectsKnown,
    removeKnownNanomancyEffect,
    setNanomancyAddEffectId,
    setNanomancyAddOpen,
    updateNanomancy,
  } = useNanomancy({
    sheet,
    nanomancyUnlocked,
    homebrewItems: homebrew.items,
    updateSheet,
  });
  const shopGearData = useMemo(() => (gearData ? mergeHomebrew(gearData, homebrew.items) : null), [gearData, homebrew.items]);
  // The Feats step offers your homebrew feats too (random characters stay official-only).
  const pickableFeats = useMemo(() => mergeHomebrewFeats(featOptions, homebrew.items), [featOptions, homebrew.items]);
  const {
    addCatalogArmour,
    addCatalogGear,
    addCatalogWeapon,
    addCustomGear,
    adjustCredits,
    adjustInventoryQuantity,
    armourExpanded,
    armourRows,
    canAffordCost,
    catalogEntries,
    creditsAdjustAmount,
    customGearType,
    gearAcquisitionMode,
    gearActionError,
    gearPickType,
    gearTotals,
    getWeaponAmmoCap,
    inventoryExpanded,
    inventoryRowKey,
    inventoryRows,
    isWeaponAmmoEditable,
    isWeaponEquipped,
    nudgeWeaponAmmo,
    reloadWeaponAmmo,
    removeArmourById,
    removeInventoryItem,
    setImplantInstalled,
    removeWeapon,
    reorder,
    reorderInventory,
    reorderWeapons,
    setArmourExpanded,
    setArmourGameplayEffectsById,
    setCreditsAdjustAmount,
    setCustomGearType,
    setEquippedArmourById,
    setGearAcquisitionMode,
    setGearActionError,
    setGearPickType,
    setInventoryExpanded,
    setInventoryGameplayEffects,
    setWeaponExpanded,
    setWeaponGameplayEffects,
    toggleWeaponEquip,
    unitCost,
    updateArmourById,
    updateInventoryItem,
    updateWeapon,
    weaponExpanded,
    weaponRowKey,
    weaponRows,
  } = useGear({
    sheet,
    // The shop offers homebrew too; gear repair, random characters and NPCs stay official-only.
    gearData: shopGearData,
    skillLabelById,
    updateSheet,
    armourCollection,
    activeArmour,
  });
  const {
    rollRandomPreview,
    acceptRandomPreview,
    randomPreview,
    setRandomPreview,
    randomWizardStyle,
    setRandomWizardStyle,
    randomWizardNanomancer,
    setRandomWizardNanomancer,
    randomWizardEmpath,
    setRandomWizardEmpath,
    openRandomWizard,
    randomWizardError,
    randomWizardFocus,
    randomWizardOpen,
    randomWizardSkillPoints,
    setRandomWizardFocus,
    setRandomWizardOpen,
    setRandomWizardSkillPoints,
  } = useRandomCharacter({
    sheet,
    setSheet,
    setStep,
    skillsData,
    backgroundOptions,
    motivationOptions,
    setBaselineSheetJson,
    gearData,
    confirmReplaceUnsaved,
    featOptions,
  });
  return {
    homebrew,
    pickableFeats,
    /** The gear catalog with your homebrew (shop, CSV lookups). */
    shopGearData,
    empathPaths,
    exportMenuOpen,
    setExportMenuOpen,
    stepIssues,
    setCharacterGroup,
    duplicateCharacter,
    saveCharacterCopy,
    moveCharacterGroup,
    renameCharacterGroup,
    characterSortKey,
    characterSortDirection,
    duplicatingCharacterId,
    catalogEntries,
    page,
    platformClient,
    sheet,
    step,
    stepCardRef,
    nanomancyUnlocked,
    nanomancyEffectsKnown,
    nanomancyAddOpen,
    setNanomancyAddOpen,
    nanomancyAddEffectId,
    setNanomancyAddEffectId,
    skillsData,
    skillsStatus,
    skillsError,
    skillSearch,
    setSkillSearch,
    derivedStats,
    backgroundOptions,
    motivationOptions,
    conceptIntro,
    creditsIntro,
    archetypeIntro,
    featOptions,
    featPick,
    setFeatPick,
    rulesStatus,
    rulesError,
    backgroundPick,
    motivationPick,
    skillPointsAdjustAmount,
    setSkillPointsAdjustAmount,
    skillPointsModalOpen,
    setSkillPointsModalOpen,
    skillPointsAdjustError,
    setSkillPointsAdjustError,
    creditsAdjustAmount,
    setCreditsAdjustAmount,
    user,
    /** Reads the session again (e.g. after an email address is confirmed). */
    refreshSession: fetchSession,
    /** The session check at load has finished (user is null for "signed out", not "not known yet"). */
    sessionChecked,
    loginReturnTo,
    isDirty,
    changeCount,
    discardChanges,
    resumeOffer,
    resumeDraft,
    saveMenuOpen,
    setSaveMenuOpen,
    randomWizardOpen,
    setRandomWizardOpen,
    randomWizardSkillPoints,
    setRandomWizardSkillPoints,
    randomWizardFocus,
    setRandomWizardFocus,
    randomWizardError,
    setAuthDialogOpen,
    setAuthPostLoginAction,
    saveOptionsOpen,
    setSaveOptionsOpen,
    saveTarget,
    creditsModalOpen,
    setCreditsModalOpen,
    saveVisibility,
    setSaveVisibility,
    saveNew,
    setSaveNew,
    saveNewAvailable,
    saveError,
    skillGroupsCollapsed,
    importDialogOpen,
    setImportDialogOpen,
    importDragActive,
    setImportDragActive,
    characterLimit,
    characterSummaries,
    characterSheetsById,
    characterListLoading,
    characterListError,
    setCharacterListError,
    characterVisibilitySavingId,
    characterSearch,
    setCharacterSearch,
    characterGroupFilter,
    setCharacterGroupFilter,
    characterTagsById,
    characterGroupDraft,
    setCharacterGroupDraft,
    groupsManagerOpen,
    setGroupsManagerOpen,
    draggingGroupName,
    setDraggingGroupName,
    groupDragOverName,
    setGroupDragOverName,
    setDraggedCharacterId,
    characterListViewMode,
    setCharacterListViewMode,
    copiedCharacterId,
    setCopiedCharacterId,
    groupRemovalTarget,
    setGroupRemovalTarget,
    groupRemovalBusy,
    settingsVisibilityDefault,
    setSettingsVisibilityDefault,
    settingsLandingPage,
    settingsAutoUpdate,
    setSettingsAutoUpdate,
    setSettingsLandingPage,
    settingsChangeCount,
    settingsSaving,
    settingsError,
    discardSettings,
    viewId,
    viewSheet: shownViewSheet,
    viewError,
    viewExportOpen,
    setViewExportOpen,
    gearData,
    gearStatus,
    gearError,
    gearPickType,
    setGearPickType,
    gearAcquisitionMode,
    setGearAcquisitionMode,
    gearActionError,
    setGearActionError,
    customGearType,
    setCustomGearType,
    inventoryExpanded,
    setInventoryExpanded,
    weaponExpanded,
    setWeaponExpanded,
    armourExpanded,
    setArmourExpanded,
    skillValidation,
    diceBusy,
    syncCharacterViewModeQuery,
    openPrintPreview,
    downloadCharacterPdf,
    derivedReady,
    visibleSteps,
    currentStepIndex,
    inherentSkillGroups,
    skillLabelById,
    gameplayTargets,
    gameplayLabel,
    availableCharacterGroups,
    sortedSearchedCharacters,
    sortedFilteredCharacters,
    characterGroupMembers,
    goToStep,
    goNext,
    goPrev,
    updateSheet,
    learningFocus,
    learningFocusLabel,
    reviewSkillSpent,
    reviewSkillRemaining,
    reviewBackgroundTag,
    armourCollection,
    activeArmour,
    reviewLoadoutCount,
    gearTotals,
    toggleSkillGroup,
    canAffordCost,
    unitCost,
    adjustSkillPoints,
    adjustCredits,
    rollRandomPreview,
    acceptRandomPreview,
    randomPreview,
    setRandomPreview,
    randomWizardStyle,
    setRandomWizardStyle,
    randomWizardNanomancer,
    setRandomWizardNanomancer,
    randomWizardEmpath,
    setRandomWizardEmpath,
    inventoryRowKey,
    weaponRowKey,
    updateInventoryItem,
    removeInventoryItem,
    setImplantInstalled,
    adjustInventoryQuantity,
    reorder,
    reorderInventory,
    addCatalogGear,
    addCustomGear,
    addCatalogWeapon,
    getWeaponAmmoCap,
    isWeaponAmmoEditable,
    updateWeapon,
    removeWeapon,
    setInventoryGameplayEffects,
    setWeaponGameplayEffects,
    setEquippedArmourById,
    updateArmourById,
    removeArmourById,
    setArmourGameplayEffectsById,
    reorderWeapons,
    nudgeWeaponAmmo,
    isWeaponEquipped,
    toggleWeaponEquip,
    reloadWeaponAmmo,
    addCatalogArmour,
    applyBackground,
    rollBackground,
    applyMotivation,
    rollMotivation,
    rollStartingCredits,
    addRulesFeat,
    addFeat,
    updateFeat,
    removeFeat,
    updateNanomancy,
    nanomancyEffectMeta,
    knownNanomancyEffects,
    availableNanomancyEffects,
    addKnownNanomancyEffect,
    removeKnownNanomancyEffect,
    localSaveList,
    deleteLocalSave,
    removeLocalSave,
    refreshCharacterList,
    addCharacterGroup,
    reorderCharacterGroups,
    handleGroupDrop,
    handleUngroupedDrop,
    confirmRemoveGroup,
    beginEditorAction,
    toggleSort,
    sortHeaderLabel,
    saveSettings,
    toggleCharacterVisibility,
    quickSave,
    openSaveOptions,
    executeSave,
    handleImportDrop,
    startFromPregen,
    resolveWeaponKeywordTooltip,
    armourKeywords,
    weaponKeywordTooltips,
    inventoryRows,
    weaponRows,
    armourRows,
    printPreview,
    setPrintPreview,
    retryRulesData,
    viewOwnedByUser,
    viewVisibility,
    setViewVisibility,
    navigate,
    handleLogout,
    activeMenuPage,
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
    openRandomWizard,
    openSaveMenu,
    rulesVersion,
    rulesFetchedAt,
    rulesCacheNote,
    gameplaySkillDelta,
    setOpenSkillInfoId,
    updateSkillRank,
    displayedSkillRank,
    outOfSkillPoints,
    resolveSkillTooltip,
    openSkillInfoId,
    nudgeSkillRank,
    unsavedPromptOpen,
    setUnsavedPromptOpen,
    pendingEditorAction,
    closeUnsavedPrompt,
    applyEditorAction,
    authLoading,
    authEmail,
    resetToken,
    setAuthMode,
    showResetRequest,
    setAuthPassword,
    authFeedback,
    handleAuth,
    resetEmail,
    handlePasswordReset,
    authMode,
    handlePasswordRequest,
    setAuthEmail,
    setResetEmail,
    setResetPassword,
    apiBase,
    setShowResetRequest,
    authDialogOpen,
    authPassword,
    setAuthError,
    resetPassword,
  };
}

export type BuilderApp = ReturnType<typeof useBuilderApp>;
