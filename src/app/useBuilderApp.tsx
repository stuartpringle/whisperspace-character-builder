import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { confirmLeave } from "../ui/leaveGuard";
import { Modal } from "../ui/Modal";
import { type GameplayTargets } from "../ui/GameplayEffectEditor";
import { parseRulesTables, type BackgroundOption, type FeatOption, type MotivationOption } from "../model/rulesTables";
import { BESTIARY_PATH } from "../bestiary/BestiaryPage";
import { createPlatformClient } from "@whisperspace/sdk/platform-client";
import type { AttributeKey, BuilderStep, CharacterSheet } from "../model/character";
import { createBlankCharacter, startingCreditsFor, updateTimestamp } from "../model/character";
import { MAX_RANK_INHERENT, MAX_RANK_OFF_FOCUS, MAX_RANK_ON_FOCUS, type LearningFocus, type SkillEntry, type SkillsData } from "../model/skills";
import { clearDraft, loadDraft, loadLastSaved, loadLocalSaves, cloudRevision, rememberCloudRevision, saveDraft, saveLastSaved, saveLocalSaves } from "../storage/local";
import { downloadCharacter, exportCharacterPdf, readCharacterFile } from "../storage/transfer";
import { CHARACTER_API_URL, authenticate, fetchCharacter, getAuthSession, listCharacters, logout, mergeGameplayEffectsFromLocal, requestPasswordReset, resetPassword as resetAccountPassword, saveCharacter, type AuthUser } from "../platform/characterApi";
import { buildDerivedCalcPayloads, deriveCharacterStats } from "../platform/derive";
import { CharacterPrintPreview } from "../export/pdf/Preview";
import { createMathRollProvider, ModularDiceRoller, type DiceRollRequest, type DiceRollResult } from "../ui/dice";
import { NANOMANCY_EFFECTS, hasNanomancyFeat, toBandIndex, resolveNanomancyDC, type RangeBand, type NanomancyEffect, type NanomancyEffectConfig } from "../model/nanomancy";
import { type GearType, type ItemsData, type CyberwareData, type NarcoticsData, type HackingGearData, type WeaponsData, type ArmourData, type GearData, type SkillTooltips, type WeaponKeywordsData, type GearAcquisitionMode, type CatalogPreviewState, type SelectedGearEntry } from "../model/gearCatalog";
import { pick, generateSciFiName } from "../model/names";
import { STEPS, STEP_KEY, STEP_PARAM, isBuilderStep, initialBuilderStep, CHARACTER_LIMIT, CHARACTER_VISIBILITY_PREFS_KEY, CHARACTER_GROUPS_KEY, SHARED_NAV_SRC, SHARED_NAV_FALLBACK, clampInt, editableSheetKey, describeCharacterSaveError, type SaveTarget, type AppPage, type SharedNavItem, type SortDirection, type CharacterSortKey, type CharacterSummaryEntry, type EditorAction } from "../app/constants";

/**
 * All of the builder app's state and actions (the former body of App): rules data, the
 * character being edited, saving, accounts, the character list and page routing. Pages and
 * steps get the returned object and take what they need from it.
 */
export function useBuilderApp() {
  const detectPage = (): AppPage => {
    const path = window.location.pathname;
    if (path.startsWith("/character/")) return "view";
    if (path.startsWith("/characters")) return "characters";
    if (path.startsWith("/settings")) return "settings";
    if (path === "/bestiary" || path.startsWith("/bestiary/")) return "bestiary";
    return "builder";
  };
  const [page, setPage] = useState<AppPage>(() => detectPage());
  const [rulesVersion, setRulesVersion] = useState<string>("");
  const [rulesFetchedAt, setRulesFetchedAt] = useState<string>("");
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
  const [sheet, setSheet] = useState<CharacterSheet>(() => loadDraft() ?? createBlankCharacter());
  const [step, setStep] = useState<BuilderStep>(initialBuilderStep);
  /** Set by goToStep so the next URL update adds a history entry (Back = previous step). */
  const stepPushRef = useRef(false);
  const stepCardRef = useRef<HTMLElement | null>(null);
  const nanomancyUnlocked = useMemo(() => hasNanomancyFeat(sheet), [sheet]);
  const [nanomancyNetDice, setNanomancyNetDice] = useState<-2 | -1 | 0 | 1 | 2>(0);
  const [nanomancyEffectsKnown, setNanomancyEffectsKnown] = useState<number>(2);
  const [nanomancyConfigs, setNanomancyConfigs] = useState<Record<string, NanomancyEffectConfig>>({});
  const [nanomancyExpanded, setNanomancyExpanded] = useState<Record<string, boolean>>({});
  const [nanomancyTargets, setNanomancyTargets] = useState<Record<string, string>>({});
  const [nanomancyAddOpen, setNanomancyAddOpen] = useState<boolean>(false);
  const [nanomancyAddEffectId, setNanomancyAddEffectId] = useState<string>("");
  const [nanomancyUseEffectId, setNanomancyUseEffectId] = useState<string>("");
  const [nanomancyRollResult, setNanomancyRollResult] = useState<string>("");
  const [importError, setImportError] = useState<string>("");
  const [saveStatus, setSaveStatus] = useState<string>("");
  const [conflictSheet, setConflictSheet] = useState<CharacterSheet | null>(null);
  /** Id of the character last saved to the account, for the "View character sheet" link. */
  const [lastCloudSavedId, setLastCloudSavedId] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [skillsData, setSkillsData] = useState<SkillsData | null>(null);
  const [skillsStatus, setSkillsStatus] = useState<string>("idle");
  const [skillsError, setSkillsError] = useState<string>("");
  const [skillTooltips, setSkillTooltips] = useState<SkillTooltips | null>(null);
  const [weaponKeywordTooltips, setWeaponKeywordTooltips] = useState<Record<string, string>>({});
  const [skillSearch, setSkillSearch] = useState<string>("");
  const [derivedStats, setDerivedStats] = useState<{ speed: number; capacity: number }>({
    speed: 0,
    capacity: 0,
  });
  const [backgroundOptions, setBackgroundOptions] = useState<BackgroundOption[]>([]);
  const [motivationOptions, setMotivationOptions] = useState<MotivationOption[]>([]);
  const [conceptIntro, setConceptIntro] = useState<string>("");
  const [creditsIntro, setCreditsIntro] = useState<string>("");
  const [archetypeIntro, setArchetypeIntro] = useState<string>("");
  const [openSkillInfoId, setOpenSkillInfoId] = useState<string | null>(null);
  /** Feats listed in the rules (partial while the rules are being written); custom feats stay possible. */
  const [featOptions, setFeatOptions] = useState<FeatOption[]>([]);
  const [featPick, setFeatPick] = useState("");
  const [rulesStatus, setRulesStatus] = useState<string>("idle");
  const [rulesError, setRulesError] = useState<string>("");
  const [rulesCacheNote, setRulesCacheNote] = useState<string>("");
  const [backgroundPick, setBackgroundPick] = useState<string>("");
  const [motivationPick, setMotivationPick] = useState<string>("");
  const [skillPointsAdjustAmount, setSkillPointsAdjustAmount] = useState<number>(0);
  const [skillPointsModalOpen, setSkillPointsModalOpen] = useState<boolean>(false);
  const [skillPointsAdjustError, setSkillPointsAdjustError] = useState<string>("");
  const [creditsAdjustAmount, setCreditsAdjustAmount] = useState<number>(0);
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
  const [saveMenuOpen, setSaveMenuOpen] = useState<boolean>(false);
  const [randomWizardOpen, setRandomWizardOpen] = useState<boolean>(false);
  const [randomWizardSkillPoints, setRandomWizardSkillPoints] = useState<number>(20);
  const [randomWizardFocus, setRandomWizardFocus] = useState<LearningFocus>("combat");
  const [randomWizardError, setRandomWizardError] = useState<string>("");
  const [authDialogOpen, setAuthDialogOpen] = useState<boolean>(false);
  const [authPostLoginAction, setAuthPostLoginAction] = useState<"none" | "save">("none");
  const [saveOptionsOpen, setSaveOptionsOpen] = useState<boolean>(false);
  const [saveTarget, setSaveTarget] = useState<SaveTarget>("cloud");
  const [creditsModalOpen, setCreditsModalOpen] = useState<boolean>(false);
  const [catalogPreview, setCatalogPreview] = useState<CatalogPreviewState | null>(null);
  const [saveVisibility, setSaveVisibility] = useState<"private" | "public">(
    () => ((localStorage.getItem("ws_pref_visibility") as "private" | "public") || "private")
  );
  const [saveNew, setSaveNew] = useState<boolean>(false);
  const [saveNewAvailable, setSaveNewAvailable] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string>("");
  const [saveExistingRecord, setSaveExistingRecord] = useState<boolean>(false);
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
  const characterLimit = CHARACTER_LIMIT;
  const [characterSummaries, setCharacterSummaries] = useState<
    CharacterSummaryEntry[]
  >([]);
  const [characterSheetsById, setCharacterSheetsById] = useState<Record<string, CharacterSheet>>({});
  const [characterListLoading, setCharacterListLoading] = useState<boolean>(false);
  const [characterListError, setCharacterListError] = useState<string>("");
  const [characterVisibilitySavingId, setCharacterVisibilitySavingId] = useState<string | null>(null);
  const [characterSearch, setCharacterSearch] = useState<string>("");
  const [characterGroupFilter, setCharacterGroupFilter] = useState<string>("all");
  const [characterTagsById, setCharacterTagsById] = useState<Record<string, string[]>>({});
  const [customCharacterGroups, setCustomCharacterGroups] = useState<string[]>([]);
  const [characterGroupDraft, setCharacterGroupDraft] = useState<string>("");
  const [groupsManagerOpen, setGroupsManagerOpen] = useState<boolean>(false);
  const [draggingGroupName, setDraggingGroupName] = useState<string | null>(null);
  const [groupDragOverName, setGroupDragOverName] = useState<string | null>(null);
  const [draggedCharacterId, setDraggedCharacterId] = useState<string | null>(null);
  const [characterSortKey, setCharacterSortKey] = useState<CharacterSortKey>("name");
  const [characterSortDirection, setCharacterSortDirection] = useState<SortDirection>("asc");
  const [characterListViewMode, setCharacterListViewMode] = useState<"grouped" | "all">(() => {
    if (!window.location.pathname.startsWith("/characters")) return "grouped";
    const groupedParam = new URLSearchParams(window.location.search).get("grouped");
    return groupedParam === "false" ? "all" : "grouped";
  });
  const [copiedCharacterId, setCopiedCharacterId] = useState<string | null>(null);
  const [groupRemovalTarget, setGroupRemovalTarget] = useState<string | null>(null);
  const [groupRemovalBusy, setGroupRemovalBusy] = useState<boolean>(false);
  const [unsavedPromptOpen, setUnsavedPromptOpen] = useState<boolean>(false);
  const [pendingEditorAction, setPendingEditorAction] = useState<
    null | EditorAction
  >(null);
  const [baselineSheetJson, setBaselineSheetJson] = useState<string>("");
  const [settingsVisibilityDefault, setSettingsVisibilityDefault] = useState<"private" | "public">(
    () => ((localStorage.getItem("ws_pref_visibility") as "private" | "public") || "private")
  );
  const [settingsLandingPage, setSettingsLandingPage] = useState<"builder" | "characters">(
    () => ((localStorage.getItem("ws_pref_landing") as "builder" | "characters") || "characters")
  );
  const [settingsStatus, setSettingsStatus] = useState<string>("");
  const [viewId, setViewId] = useState<string>("");
  const [viewSheet, setViewSheet] = useState<CharacterSheet | null>(null);
  const [viewError, setViewError] = useState<string>("");
  const [viewOwnedByUser, setViewOwnedByUser] = useState<boolean>(false);
  const [viewExportOpen, setViewExportOpen] = useState<boolean>(false);
  const [printPreview, setPrintPreview] = useState<null | { sheet: CharacterSheet; speed: number; title: string }>(null);
  const [sharedNavItems, setSharedNavItems] = useState<SharedNavItem[]>(SHARED_NAV_FALLBACK);
  const [gearData, setGearData] = useState<GearData | null>(null);
  const [gearStatus, setGearStatus] = useState<string>("idle");
  const [gearError, setGearError] = useState<string>("");
  const [gearPickType, setGearPickType] = useState<GearType>("item");
  const [gearAcquisitionMode, setGearAcquisitionMode] = useState<GearAcquisitionMode>("acquire");
  const [gearActionError, setGearActionError] = useState<string>("");
  const [gearPickName, setGearPickName] = useState<string>("");
  const [gearSearch, setGearSearch] = useState<string>("");
  const [customGearType, setCustomGearType] = useState<GearType>("item");
  const [weaponPickId, setWeaponPickId] = useState<string>("");
  const [weaponSearch, setWeaponSearch] = useState<string>("");
  const [armourPickId, setArmourPickId] = useState<string>("");
  const [armourSearch, setArmourSearch] = useState<string>("");
  const [draggingInventoryIndex, setDraggingInventoryIndex] = useState<number | null>(null);
  const [draggingWeaponIndex, setDraggingWeaponIndex] = useState<number | null>(null);
  const [inventoryDragOverIndex, setInventoryDragOverIndex] = useState<number | null>(null);
  const [weaponDragOverIndex, setWeaponDragOverIndex] = useState<number | null>(null);
  const [inventoryExpanded, setInventoryExpanded] = useState<Record<string, boolean>>({});
  const [weaponExpanded, setWeaponExpanded] = useState<Record<string, boolean>>({});
  const [armourExpanded, setArmourExpanded] = useState<Record<string, boolean>>({});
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
  const weaponDragReorderAt = useRef<number>(0);
  const inventoryDragReorderAt = useRef<number>(0);
  const previousUserRef = useRef<AuthUser | null>(null);
  const activeSessionUserIdRef = useRef<string | null>(null);
  const previousCharacterListUserIdRef = useRef<string | null>(null);
  const syncCharacterViewModeQuery = useCallback((mode: "grouped" | "all") => {
    if (!window.location.pathname.startsWith("/characters")) return;
    const url = new URL(window.location.href);
    if (mode === "all") {
      url.searchParams.set("grouped", "false");
    } else {
      url.searchParams.delete("grouped");
    }
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, "", next);
  }, []);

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

  const renderPrintPreviewModal = () =>
    printPreview && skillsData ? (
      <Modal title="Print PDF Preview" onClose={() => setPrintPreview(null)} cardClassName="preview-modal-card">
        <p className="muted">
          Previewing the one-page print layout for {printPreview.title}. Use this to check placement before exporting the PDF.
        </p>
        <div className="print-preview-shell">
          <CharacterPrintPreview
            sheet={printPreview.sheet}
            skillsData={skillsData}
            derivedStats={{ speed: printPreview.speed }}
          />
        </div>
        <div className="catalog-actions">
          <button className="ghost" onClick={() => downloadCharacter(printPreview.sheet)}>
            Export Whisperspace Character JSON
          </button>
          <button
            className="primary"
            onClick={() => void exportCharacterPdf(printPreview.sheet, skillsData, { speed: printPreview.speed })}
          >
            Export Print PDF
          </button>
        </div>
      </Modal>
    ) : null;

  useEffect(() => {
    let active = true;
    const cachedMeta = localStorage.getItem("ws_rules_meta_json");
    if (cachedMeta) {
      try {
        const meta = JSON.parse(cachedMeta) as { version?: string };
        if (meta?.version) setRulesVersion(meta.version);
      } catch {
        // ignore cache errors
      }
    }

    platformClient
      .getRulesMeta()
      .then((meta) => {
        if (!active) return;
        setRulesVersion(meta.version ?? "");
        setRulesFetchedAt(new Date().toISOString());
        localStorage.setItem("ws_rules_meta_json", JSON.stringify(meta));
        localStorage.setItem("ws_rules_meta_fetched_at", new Date().toISOString());
      })
      .catch(() => {
        // offline: the footer shows the cached rules version
      });
    return () => {
      active = false;
    };
  }, [platformClient]);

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

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CHARACTER_GROUPS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;
      setCustomCharacterGroups(
        normalizeCharacterTags(parsed.map((value) => String(value)))
      );
    } catch {
      setCustomCharacterGroups([]);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(CHARACTER_GROUPS_KEY, JSON.stringify(customCharacterGroups));
  }, [customCharacterGroups]);

  useEffect(() => {
    if (step !== "nanomancy") return;
    if (nanomancyUnlocked) return;
    setStep("feats");
  }, [step, nanomancyUnlocked]);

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

  useEffect(() => {
    if (!baselineSheetJson) {
      setBaselineSheetJson(JSON.stringify(sheet));
    }
  }, [baselineSheetJson, sheet]);

  useEffect(() => {
    if (!motivationOptions.length) return;
    const current = (sheet.motivation ?? "").trim();
    if (!current) return;
    const exact = motivationOptions.find((opt) => opt.name === current)?.name;
    const firstPart = current.split(" + ")[0]?.trim();
    const partial = motivationOptions.find((opt) => opt.name === firstPart)?.name;
    const matched = exact ?? partial;
    if (matched && matched !== motivationPick) setMotivationPick(matched);
  }, [motivationOptions, motivationPick, sheet.motivation]);

  useEffect(() => {
    if (!backgroundOptions.length) return;
    const current = (sheet.background ?? "").trim();
    if (!current) return;
    const normalized = current.split(" — ")[0]?.trim();
    const matched = backgroundOptions.find((opt) => opt.name === normalized)?.name;
    if (matched && matched !== backgroundPick) setBackgroundPick(matched);
  }, [backgroundOptions, backgroundPick, sheet.background]);

  useEffect(() => {
    let active = true;
    fetch(SHARED_NAV_SRC)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("bad response"))))
      .then((payload) => {
        if (!active) return;
        const items = Array.isArray(payload?.items) ? (payload.items as SharedNavItem[]) : null;
        if (items?.length) setSharedNavItems(items);
      })
      .catch(() => {
        if (!active) return;
        setSharedNavItems(SHARED_NAV_FALLBACK);
      });
    return () => {
      active = false;
    };
  }, []);

  /** Who is logged in (the session cookie decides). */
  const fetchSession = async () => {
    try {
      const { user: sessionUser } = await getAuthSession();
      setUser(sessionUser);
    } catch {
      setUser(null);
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

  const extractRulesNarrative = (data: any) => {
    const paragraphs: string[] = [];
    const walk = (node: any) => {
      if (!node) return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (typeof node === "object") {
        if (typeof node.text === "string" && node.text.trim()) {
          paragraphs.push(node.text.trim());
        }
        if (node.type === "paragraph") {
          const text = Array.isArray(node.children)
            ? node.children
                .map((child: any) => (typeof child?.text === "string" ? child.text : ""))
                .join("")
                .trim()
            : "";
          if (text) paragraphs.push(text);
        }
        Object.values(node).forEach(walk);
      }
    };
    walk(data);
    const concept =
      paragraphs.find((p) => /modeling your character around a concept/i.test(p)) ??
      paragraphs.find((p) => /character concept/i.test(p)) ??
      "";
    const credits =
      paragraphs.find((p) => /1d12/i.test(p) && /50/.test(p) && /800/.test(p) && /credits/i.test(p)) ??
      "";
    const archetype =
      paragraphs.find((p) => /ripley from alien/i.test(p) && /archetype/i.test(p)) ??
      paragraphs.find((p) => /in whisperspace, an archetype is defined/i.test(p)) ??
      "";
    return { concept, credits, archetype };
  };

  useEffect(() => {
    let active = true;
    setRulesStatus("loading");
    setRulesError("");
    const cachedRules = localStorage.getItem("ws_rules_rules_json");
    let hasCachedRules = false;
    const cachedMetaAt = localStorage.getItem("ws_rules_meta_fetched_at");
    if (cachedMetaAt) setRulesFetchedAt(cachedMetaAt);
    if (cachedRules) {
      try {
        const data = JSON.parse(cachedRules);
        const { backgrounds: backgroundRows, motivations: motivationRows, feats: featRows } = parseRulesTables(data);
        const narrative = extractRulesNarrative(data);
        if (narrative.concept) setConceptIntro(narrative.concept);
        if (narrative.credits) setCreditsIntro(narrative.credits);
        if (narrative.archetype) setArchetypeIntro(narrative.archetype);
        if (backgroundRows.length) setBackgroundOptions(backgroundRows);
        if (motivationRows.length) setMotivationOptions(motivationRows);
        if (featRows.length) setFeatOptions(featRows);
        hasCachedRules = backgroundRows.length > 0 || motivationRows.length > 0;
        setRulesCacheNote("Using cached rules data.");
      } catch {
        // ignore cache errors
      }
    }

    platformClient
      .getRulesJson()
      .then((data) => {
        if (!active) return;
        localStorage.setItem("ws_rules_rules_json", JSON.stringify(data));
        const { backgrounds: backgroundRows, motivations: motivationRows, feats: featRows } = parseRulesTables(data);
        const narrative = extractRulesNarrative(data);
        setConceptIntro(narrative.concept);
        setCreditsIntro(narrative.credits);
        setArchetypeIntro(narrative.archetype);
        setBackgroundOptions(backgroundRows);
        setMotivationOptions(motivationRows);
        setFeatOptions(featRows);
        if (!backgroundPick && backgroundRows.length) {
          setBackgroundPick(backgroundRows[0].name);
        }
        if (!motivationPick && motivationRows.length) {
          setMotivationPick(motivationRows[0].name);
        }
        setRulesStatus("ready");
        setRulesCacheNote("");
      })
      .catch(() => {
        if (!active) return;
        setRulesError("Unable to load background/motivation tables from Rules API.");
        // (State read here would be this effect's first render, so use what the cache gave.)
        setRulesStatus(hasCachedRules ? "cached" : "error");
        if (hasCachedRules) {
          setRulesCacheNote("Can't connect to Rules API; using cached data.");
        }
      });
    return () => {
      active = false;
    };
  }, [platformClient]);

  useEffect(() => {
    let active = true;
    setSkillsStatus("loading");
    setSkillsError("");
    const cachedSkills = localStorage.getItem("ws_rules_skills_json");
    const cachedTooltips = localStorage.getItem("ws_rules_skill_tooltips_json");
    let hasCachedSkills = false;
    if (cachedSkills) {
      try {
        const data = JSON.parse(cachedSkills) as SkillsData;
        setSkillsData(data);
        setSkillsStatus("cached");
        setRulesCacheNote("Using cached rules data.");
        hasCachedSkills = true;
      } catch {
        // ignore cache errors
      }
    }
    if (cachedTooltips) {
      try {
        setSkillTooltips(JSON.parse(cachedTooltips) as SkillTooltips);
      } catch {
        // ignore cache errors
      }
    }

    const cachedWeaponKeywords = localStorage.getItem("ws_rules_weapon_keywords_json");
    if (cachedWeaponKeywords) {
      try {
        const parsed = JSON.parse(cachedWeaponKeywords) as WeaponKeywordsData;
        const map = (parsed.keywords ?? []).reduce<Record<string, string>>((acc: Record<string, string>, entry: { name?: string; description?: string }) => {
          const key = String(entry?.name ?? "").trim();
          if (key) acc[key] = String(entry?.description ?? "").trim();
          return acc;
        }, {});
        setWeaponKeywordTooltips(map);
      } catch {
        // ignore cache errors
      }
    }

    const run = async () => {
      try {
        const data = (await platformClient.getRulesAsset("skills.json")) as SkillsData;
        if (!active) return;
        localStorage.setItem("ws_rules_skills_json", JSON.stringify(data));
        setSkillsData(data);
        setSkillsStatus("ready");
        setRulesCacheNote("");
      } catch {
        if (!active) return;
        setSkillsError("Unable to load skills from the Rules API.");
        setSkillsStatus(hasCachedSkills ? "cached" : "error");
        if (hasCachedSkills) setRulesCacheNote("Can't connect to Rules API; using cached data.");
      }

      try {
        const tooltips = (await platformClient.getRulesAsset("skill_tooltips.json")) as SkillTooltips;
        if (!active) return;
        localStorage.setItem("ws_rules_skill_tooltips_json", JSON.stringify(tooltips));
        setSkillTooltips(tooltips);
      } catch {
        // keep skills usable even if tooltip file is unavailable
      }

      try {
        const payload = (await platformClient.getRulesAsset("weapon_keywords.json")) as WeaponKeywordsData;
        if (!active) return;
        localStorage.setItem("ws_rules_weapon_keywords_json", JSON.stringify(payload));
        const map = (payload.keywords ?? []).reduce<Record<string, string>>((acc: Record<string, string>, entry: { name?: string; description?: string }) => {
          const key = String(entry?.name ?? "").trim();
          if (key) acc[key] = String(entry?.description ?? "").trim();
          return acc;
        }, {});
        setWeaponKeywordTooltips(map);
      } catch {
        // keep weapons usable even if keyword tooltip file is unavailable
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [platformClient]);

  useEffect(() => {
    let active = true;
    setGearStatus("loading");
    setGearError("");
    const cachedGear = localStorage.getItem("ws_rules_gear_json");
    let hasCachedGear = false;
    if (cachedGear) {
      try {
        const data = JSON.parse(cachedGear) as GearData;
        setGearData(data);
        setGearStatus("cached");
        setRulesCacheNote("Using cached rules data.");
        hasCachedGear = true;
      } catch {
        // ignore cache errors
      }
    }

    const run = async () => {
      try {
        const items = (await platformClient.getRulesAsset("items.json")) as ItemsData;
        const cyberware = (await platformClient.getRulesAsset("cyberware.json")) as CyberwareData;
        const narcotics = (await platformClient.getRulesAsset("narcotics.json")) as NarcoticsData;
        const hacking = (await platformClient.getRulesAsset("hacking_gear.json")) as HackingGearData;
        const weapons = (await platformClient.getRulesAsset("weapons.json")) as WeaponsData;
        const armour = (await platformClient.getRulesAsset("armour.json")) as ArmourData;
        if (!active) return;
        const payload = { items, cyberware, narcotics, hacking, weapons, armour };
        localStorage.setItem("ws_rules_gear_json", JSON.stringify(payload));
        setGearData(payload);
        setGearStatus("ready");
        if (!gearPickName) {
          const firstItem = items.items?.[0]?.name ?? "";
          setGearPickName(firstItem);
        }
        if (!weaponPickId) {
          const firstWeapon = weapons.weapons?.[0]?.id ?? "";
          setWeaponPickId(firstWeapon);
        }
        if (!armourPickId) {
          const firstArmour = armour.armor?.[0]?.id ?? "";
          setArmourPickId(firstArmour);
        }
        setRulesCacheNote("");
      } catch {
        if (!active) return;
        setGearError("Unable to load gear catalogs from the Rules API.");
        setGearStatus(hasCachedGear ? "cached" : "error");
        if (hasCachedGear) setRulesCacheNote("Can't connect to Rules API; using cached data.");
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [platformClient]);

  useEffect(() => {
    saveDraft(sheet);
  }, [sheet]);

  // Cloud sync is now handled through the Save dialog and authenticated sessions.

  const gameplayFieldSignature = useMemo(
    () =>
      JSON.stringify({
        weapons: (sheet.weapons ?? []).map((weapon, idx) => ({
          key: weapon.id ?? idx,
          gameplayEffects: weapon.gameplayEffects ?? "",
        })),
        armour: sheet.armour
          ? {
              key: sheet.armour.name ?? "armour",
              gameplayEffects: sheet.armour.gameplayEffects ?? "",
            }
          : null,
        items: (sheet.inventory ?? []).map((item, idx) => ({
          key: item.id ?? idx,
          gameplayEffects: item.gameplayEffects ?? "",
        })),
        feats: (sheet.feats ?? []).map((feat, idx) => ({
          key: feat.name ?? idx,
          gameplayEffects: feat.gameplayEffects ?? "",
        })),
      }),
    [sheet.weapons, sheet.armour, sheet.inventory, sheet.feats]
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
    sheet.skills,
    gameplayFieldSignature,
    deriveManualTick,
    deriveRetryTick,
  ]);



  const visibleSteps = useMemo(
    () => STEPS.filter((s) => s.id !== "nanomancy" || nanomancyUnlocked),
    [nanomancyUnlocked]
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
  const isDirty = useMemo(() => {
    if (!baselineSheetJson) return false;
    try {
      return editableSheetKey(sheet) !== editableSheetKey(JSON.parse(baselineSheetJson) as CharacterSheet);
    } catch {
      return true;
    }
  }, [sheet, baselineSheetJson]);
  const renderSkillIcon = (key: string) => {
    if (key === "phys") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 15c1-2 3-3 5-3h3v3a5 5 0 0 1-5 5H7v-5Z" fill="currentColor" />
          <path d="M17 5h-2a3 3 0 0 0-3 3v2h3a4 4 0 0 0 4-4V5h-2Z" fill="currentColor" />
        </svg>
      );
    }
    if (key === "ref") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="2" fill="none" />
          <circle cx="12" cy="12" r="3" fill="currentColor" />
        </svg>
      );
    }
    if (key === "soc") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="9" cy="9" r="3" fill="currentColor" />
          <circle cx="16" cy="10" r="2.5" fill="currentColor" opacity="0.85" />
          <path d="M4 18a5 5 0 0 1 10 0H4Z" fill="currentColor" />
          <path d="M13.5 18a4 4 0 0 1 6.5-2.8V18h-6.5Z" fill="currentColor" opacity="0.85" />
        </svg>
      );
    }
    if (key === "ment") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3a7 7 0 0 0-7 7c0 3 2 4.5 3 5.5V19h8v-3.5c1-1 3-2.5 3-5.5a7 7 0 0 0-7-7Z" fill="currentColor" />
          <rect x="9" y="20" width="6" height="2" rx="1" fill="currentColor" />
        </svg>
      );
    }
    if (key === "combat") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 18 8-8 4 4-8 8H6v-4Z" fill="currentColor" />
          <path d="m13 7 2-2 4 4-2 2-4-4Z" fill="currentColor" opacity="0.85" />
        </svg>
      );
    }
    if (key === "education") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 9 12 4l9 5-9 5-9-5Z" fill="currentColor" />
          <path d="M6 12v4l6 3 6-3v-4l-6 3-6-3Z" fill="currentColor" opacity="0.85" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="4" y="10" width="16" height="8" rx="2" fill="currentColor" />
        <rect x="7" y="6" width="4" height="4" rx="1" fill="currentColor" opacity="0.85" />
        <rect x="13" y="6" width="4" height="4" rx="1" fill="currentColor" opacity="0.85" />
      </svg>
    );
  };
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

  const skillLabelById = useMemo(() => {
    const map: Record<string, string> = {};
    (skillsData?.inherent ?? []).forEach((skill) => {
      map[skill.id] = skill.label;
    });
    if (skillsData?.learned) {
      Object.values(skillsData.learned).forEach((list) => {
        list.forEach((skill) => {
          map[skill.id] = skill.label;
        });
      });
    }
    return map;
  }, [skillsData]);

  const tooltipBySkillId = useMemo(() => {
    const map = new Map<string, string>();
    Object.entries(skillTooltips?.skillsById ?? {}).forEach(([id, tooltip]) => {
      map.set(id.toLowerCase(), tooltip);
    });
    Object.entries(skillTooltips?.skills ?? {}).forEach(([id, tooltip]) => {
      map.set(id.toLowerCase(), tooltip);
    });
    return map;
  }, [skillTooltips]);

  const tooltipByLowerLabel = useMemo(() => {
    const map = new Map<string, string>();
    Object.entries(skillTooltips?.skillsByLabel ?? {}).forEach(([label, tooltip]) => {
      map.set(label.toLowerCase(), tooltip);
    });
    Object.entries(skillTooltips?.skills ?? {}).forEach(([label, tooltip]) => {
      map.set(label.toLowerCase(), tooltip);
    });
    return map;
  }, [skillTooltips]);

  const resolveSkillTooltip = (skill: { id: string; label: string }) => {
    const byId = tooltipBySkillId.get(skill.id.toLowerCase());
    if (byId) return byId;
    const direct = tooltipByLowerLabel.get(skill.label.toLowerCase());
    if (direct) return direct;
    const fromId = skill.id
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
    return tooltipByLowerLabel.get(fromId.toLowerCase()) ?? "";
  };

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

  const availableCharacterGroups = useMemo(() => {
    const fromTags = Array.from(new Set(Object.values(characterTagsById).flat())).sort((a, b) => a.localeCompare(b));
    const ordered: string[] = [];
    customCharacterGroups.forEach((group) => {
      const normalized = String(group).trim().replace(/\s+/g, " ").toLowerCase();
      if (!normalized || ordered.includes(normalized)) return;
      ordered.push(normalized);
    });
    fromTags.forEach((group) => {
      if (ordered.includes(group)) return;
      ordered.push(group);
    });
    return ordered;
  }, [characterTagsById, customCharacterGroups]);

  useEffect(() => {
    const groupedParam = new URLSearchParams(window.location.search).get("grouped");
    if (availableCharacterGroups.length <= 0) {
      setCharacterGroupFilter("all");
      setCharacterListViewMode("all");
      return;
    }
    setCharacterListViewMode(groupedParam === "false" ? "all" : "grouped");
  }, [availableCharacterGroups.length]);

  const sortedSearchedCharacters = useMemo(() => {
    const query = characterSearch.trim().toLowerCase();
    const filtered = characterSummaries.filter((entry) => {
      const tags = characterTagsById[entry.id] ?? [];
      if (!query) return true;
      const name = (entry.name || "Unnamed Character").toLowerCase();
      if (name.includes(query)) return true;
      return tags.some((tag) => tag.includes(query));
    });
    const getValue = (entry: CharacterSummaryEntry) => {
      const full = characterSheetsById[entry.id];
      if (characterSortKey === "name") return (entry.name || "").toLowerCase();
      if (characterSortKey === "updatedAt") return entry.updatedAt || "";
      if (characterSortKey === "skillPoints") return full?.skillPoints ?? 0;
      if (characterSortKey === "phys") return full?.attributes?.phys ?? 0;
      if (characterSortKey === "ref") return full?.attributes?.ref ?? 0;
      if (characterSortKey === "soc") return full?.attributes?.soc ?? 0;
      if (characterSortKey === "ment") return full?.attributes?.ment ?? 0;
      if (characterSortKey === "weapon") return full?.weapons?.[0]?.name ?? "";
      if (characterSortKey === "armour") return full?.armour?.name ?? "";
      return "";
    };
    filtered.sort((a, b) => {
      const av = getValue(a);
      const bv = getValue(b);
      if (typeof av === "number" && typeof bv === "number") {
        return characterSortDirection === "asc" ? av - bv : bv - av;
      }
      const result = String(av).localeCompare(String(bv));
      return characterSortDirection === "asc" ? result : -result;
    });
    return filtered;
  }, [
    characterSummaries,
    characterTagsById,
    characterSheetsById,
    characterSearch,
    characterSortKey,
    characterSortDirection,
  ]);

  const sortedFilteredCharacters = useMemo(() => {
    if (characterGroupFilter === "all") return sortedSearchedCharacters;
    return sortedSearchedCharacters.filter((entry) => (characterTagsById[entry.id] ?? []).includes(characterGroupFilter));
  }, [characterGroupFilter, characterTagsById, sortedSearchedCharacters]);

  const characterGroupMembers = useMemo(() => {
    const grouped: Record<string, CharacterSummaryEntry[]> = {};
    availableCharacterGroups.forEach((group) => {
      grouped[group] = [];
    });
    sortedFilteredCharacters.forEach((entry) => {
      const groups = characterTagsById[entry.id] ?? [];
      groups.forEach((group) => {
        if (!grouped[group]) grouped[group] = [];
        grouped[group].push(entry);
      });
    });
    return grouped;
  }, [availableCharacterGroups, characterTagsById, sortedFilteredCharacters]);

  /** User moves to a step: adds a history entry, and brings the step's top into view. */
  const goToStep = (next: BuilderStep) => {
    if (next === step) return;
    stepPushRef.current = true;
    setStep(next);
    window.requestAnimationFrame(() => {
      const card = stepCardRef.current;
      if (!card) return;
      if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: "start" });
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
  const confirmReplaceUnsaved = (action: string) =>
    !isDirty ||
    window.confirm(`${action}? It replaces ${sheet.name || "the current character"}, and its unsaved changes will be lost.`);

  const handleImport = async (file: File | null) => {
    setImportError("");
    if (!file) return;
    try {
      const imported = await readCharacterFile(file);
      if (!confirmReplaceUnsaved(`Import "${imported.name || "Unnamed Character"}"`)) return;
      const next = { ...imported, id: imported.id || crypto.randomUUID() };
      setSheet(next);
      setBaselineSheetJson(JSON.stringify(next));
      setStep("review");
    } catch {
      setImportError("Could not read that file.");
    }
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
  const armourCollection = useMemo(() => {
    const existing = (sheet.armours ?? []).map((entry, index) => ({
      ...entry,
      id: entry.id ?? `armour-${index}`,
    }));
    if (existing.length) return existing;
    if (sheet.armour) {
      return [{ ...sheet.armour, id: sheet.armour.id ?? "equipped" }];
    }
    return [];
  }, [sheet.armour, sheet.armours]);
  const activeArmour = useMemo(() => {
    const equippedId = sheet.equippedArmourId;
    if (equippedId) {
      const matched = armourCollection.find((entry) => entry.id === equippedId);
      if (matched) return matched;
    }
    return sheet.armour ?? armourCollection[0];
  }, [armourCollection, sheet.armour, sheet.equippedArmourId]);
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
    return { tone: "error" as const, text: authError };
  }, [authError]);

  const gearTotals = useMemo(() => {
    const inventory = sheet.inventory ?? [];
    const weapons = sheet.weapons ?? [];
    const armour = sheet.armour;
    const invBulk = inventory.reduce((sum, item) => {
      const bulk = typeof item.bulk === "number" ? item.bulk : 0;
      const qty = typeof item.quantity === "number" ? item.quantity : 1;
      return sum + bulk * Math.max(1, qty);
    }, 0);
    const invCost = inventory.reduce((sum, item) => {
      const cost = typeof item.cost === "number" ? item.cost : 0;
      const qty = typeof item.quantity === "number" ? item.quantity : 1;
      return sum + cost * Math.max(1, qty);
    }, 0);
    const weaponBulk = weapons.reduce((sum, weapon) => sum + (weapon.bulk ?? 0), 0);
    const weaponCost = weapons.reduce((sum, weapon) => sum + (weapon.cost ?? 0), 0);
    const armourBulk = armour?.bulk ?? 0;
    const armourCost = armour?.cost ?? 0;
    return {
      bulk: invBulk + weaponBulk + armourBulk,
      cost: invCost + weaponCost + armourCost,
    };
  }, [sheet.inventory, sheet.weapons, sheet.armour]);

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

  const normalizeCost = (value: number | undefined) => Math.max(0, Number(value) || 0);

  const canAffordCost = (cost: number) => (sheet.credits ?? 0) >= cost;

  const ensurePurchasable = (cost: number, label: string) => {
    if (gearAcquisitionMode !== "buy") return true;
    if (cost <= 0) return true;
    if (canAffordCost(cost)) return true;
    setGearActionError(`Not enough credits to buy ${label}.`);
    return false;
  };

  const spendCreditsForPurchase = (cost: number) =>
    gearAcquisitionMode === "buy" ? Math.max(0, (sheet.credits ?? 0) - cost) : (sheet.credits ?? 0);

  const creditAfterSale = (saleAmount: number) => Math.max(0, (sheet.credits ?? 0) + Math.max(0, saleAmount));

  const unitCost = (value: number | undefined) => normalizeCost(value);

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

  const adjustCredits = (direction: "add" | "remove") => {
    const delta = Math.max(0, Number(creditsAdjustAmount) || 0);
    if (!delta) return;
    const next =
      direction === "add"
        ? (sheet.credits ?? 0) + delta
        : Math.max(0, (sheet.credits ?? 0) - delta);
    updateSheet({ ...sheet, credits: next });
    setCreditsAdjustAmount(0);
  };

  const openRandomWizard = () => {
    setRandomWizardSkillPoints(Math.max(0, sheet.skillPoints ?? 20));
    setRandomWizardFocus((sheet.learningFocus ?? "combat") as LearningFocus);
    setRandomWizardError("");
    setRandomWizardOpen(true);
  };

  const generateRandomCharacter = () => {
    if (!skillsData) {
      setRandomWizardError("Skills data is still loading.");
      return;
    }
    if (!confirmReplaceUnsaved("Generate a random character")) return;
    const totalPoints = Math.max(0, Math.trunc(Number(randomWizardSkillPoints) || 0));
    const focus = randomWizardFocus;
    const nextSkills: Record<string, number> = {};
    const inherentEntries = skillsData.inherent;
    const focusEntries = skillsData.learned[focus] ?? [];
    const offFocusEntries = (Object.entries(skillsData.learned) as Array<[LearningFocus, SkillEntry[]]>)
      .filter(([entryFocus]) => entryFocus !== focus)
      .flatMap(([, list]) => list);
    const attributeBiasByFocus: Record<LearningFocus, Record<AttributeKey, number>> = {
      combat: { phys: 5, ref: 5, ment: 2, soc: 1 },
      education: { ment: 6, soc: 3, ref: 2, phys: 1 },
      vehicles: { ref: 5, ment: 4, phys: 3, soc: 1 },
    };
    const attributeBias = attributeBiasByFocus[focus];
    const pickWeighted = (candidates: Array<{ id: string; max: number; weight: number }>): boolean => {
      const viable = candidates.filter((entry) => (nextSkills[entry.id] ?? 0) < entry.max && entry.weight > 0);
      if (viable.length <= 0) return false;
      const totalWeight = viable.reduce((sum, entry) => sum + entry.weight, 0);
      let roll = Math.random() * totalWeight;
      let selected = viable[viable.length - 1];
      for (const candidate of viable) {
        roll -= candidate.weight;
        if (roll <= 0) {
          selected = candidate;
          break;
        }
      }
      nextSkills[selected.id] = (nextSkills[selected.id] ?? 0) + 1;
      return true;
    };
    const spendBudget = (
      points: number,
      candidatesFactory: () => Array<{ id: string; max: number; weight: number }>
    ) => {
      let left = Math.max(0, points);
      let guard = 0;
      while (left > 0 && guard < 20000) {
        guard += 1;
        if (!pickWeighted(candidatesFactory())) break;
        left -= 1;
      }
      return left;
    };

    let remaining = totalPoints;
    const focusRatio = focus === "combat" ? 0.52 : 0.46;
    const inherentRatio = focus === "education" ? 0.36 : 0.32;
    const spendFocus = Math.min(remaining, Math.round(totalPoints * focusRatio));
    remaining -= spendFocus - spendBudget(
      spendFocus,
      () => focusEntries.map((entry) => ({ id: entry.id, max: MAX_RANK_ON_FOCUS, weight: 6 + (attributeBias[entry.attribute] ?? 1) }))
    );

    const spendInherent = Math.min(remaining, Math.round(totalPoints * inherentRatio));
    remaining -= spendInherent - spendBudget(
      spendInherent,
      () =>
        inherentEntries.map((entry) => ({
          id: entry.id,
          max: MAX_RANK_INHERENT,
          weight: 2 + (attributeBias[entry.attribute] ?? 1),
        }))
    );

    let guard = 0;
    while (remaining > 0 && guard < 20000) {
      guard += 1;
      const blended = [
        ...focusEntries.map((entry) => ({ id: entry.id, max: MAX_RANK_ON_FOCUS, weight: 5 + (attributeBias[entry.attribute] ?? 1) })),
        ...inherentEntries.map((entry) => ({ id: entry.id, max: MAX_RANK_INHERENT, weight: 3 + (attributeBias[entry.attribute] ?? 1) })),
        ...offFocusEntries.map((entry) => ({
          id: entry.id,
          max: MAX_RANK_OFF_FOCUS,
          weight: 1.5 + Math.max(0, (attributeBias[entry.attribute] ?? 1) - 1) * 0.35,
        })),
      ];
      if (!pickWeighted(blended)) break;
      remaining -= 1;
    }

    const baseline = createBlankCharacter();
    const generatedName = generateSciFiName();
    const motivation = motivationOptions.length > 0 ? pick(motivationOptions).name : "Survive the next contract";
    const backgroundEntry =
      backgroundOptions.length > 0 ? pick(backgroundOptions) : { name: "Spacer", description: "Independent contractor." };
    const startingCredits = startingCreditsFor(Math.floor(Math.random() * 12) + 1);
    const generatedWeapon =
      focus === "combat" && gearData?.weapons?.weapons?.length
        ? pick(gearData.weapons.weapons)
        : null;
    const generatedArmour =
      focus === "combat" && gearData?.armour?.armor?.length
        ? pick(gearData.armour.armor)
        : null;
    const generatedItem = gearData?.items?.items?.length ? pick(gearData.items.items) : null;

    const generated: CharacterSheet = {
      ...baseline,
      name: generatedName,
      motivation,
      background: `${backgroundEntry.name}: ${backgroundEntry.description}`,
      learningFocus: focus,
      skillPoints: totalPoints,
      skills: nextSkills,
      credits: startingCredits,
      weapons: generatedWeapon
        ? [{
            id: generatedWeapon.id ?? crypto.randomUUID(),
            name: generatedWeapon.name,
            skillId: generatedWeapon.skillId,
            useDC: generatedWeapon.useDC,
            damage: generatedWeapon.damage,
            range: generatedWeapon.range,
            ammo: generatedWeapon.ammo,
            bulk: generatedWeapon.bulk,
            req: generatedWeapon.req,
            cost: generatedWeapon.cost,
            damageType: generatedWeapon.damageType,
            keywords: [...(generatedWeapon.keywords ?? [])],
          }]
        : [],
      armours: generatedArmour
        ? [{
            id: crypto.randomUUID(),
            name: generatedArmour.name,
            protection: generatedArmour.protection,
            durability: {
              current: generatedArmour.durability,
              max: generatedArmour.durability,
            },
            bulk: generatedArmour.bulk,
            req: generatedArmour.req,
            cost: generatedArmour.cost,
            special: generatedArmour.special,
            keywords: [...(generatedArmour.keywords ?? [])],
          }]
        : [],
      equippedArmourId: undefined,
      inventory: generatedItem
        ? [{
            id: crypto.randomUUID(),
            type: "item",
            name: generatedItem.name,
            quantity: 1,
            uses: generatedItem.uses,
            bulk: generatedItem.bulk,
            effect: generatedItem.effect,
            cost: generatedItem.cost,
          }]
        : [],
      notes: "Generated character draft. Tweak as needed.",
    };
    if (generated.armours?.[0]?.id) {
      generated.equippedArmourId = generated.armours[0].id;
    }
    setSheet(generated);
    setBaselineSheetJson(JSON.stringify(generated));
    setRandomWizardOpen(false);
    setStep("review");
    setRandomWizardError("");
  };

  const addInventoryItem = (
    item: CharacterSheet["inventory"][number],
    options?: { purchaseCost?: number }
  ): boolean => {
    const purchaseCost = normalizeCost(options?.purchaseCost);
    if (!ensurePurchasable(purchaseCost, item.name || "gear")) return false;
    const current = [...(sheet.inventory ?? [])];
    const signature = (entry: CharacterSheet["inventory"][number]) => {
      const clone: Record<string, unknown> = { ...entry };
      delete clone.id;
      delete clone.quantity;
      return JSON.stringify(clone);
    };
    const targetSignature = signature(item);
    const matchIndex = current.findIndex((entry) => signature(entry) === targetSignature);
    const nextInventory = [...current];
    if (matchIndex >= 0) {
      const existing = nextInventory[matchIndex];
      nextInventory[matchIndex] = {
        ...existing,
        quantity: (existing.quantity ?? 1) + (item.quantity ?? 1),
      } as CharacterSheet["inventory"][number];
    } else {
      nextInventory.push(item);
    }
    setGearActionError("");
    updateSheet({
      ...sheet,
      inventory: nextInventory,
      credits: spendCreditsForPurchase(purchaseCost),
    });
    return true;
  };

  const inventoryRowKey = (item: CharacterSheet["inventory"][number], idx: number) =>
    item.id ?? `inventory-${idx}`;
  const weaponRowKey = (weapon: CharacterSheet["weapons"][number], idx: number) =>
    `${weapon.id ?? "weapon"}-${idx}`;

  const updateInventoryItem = (
    index: number,
    next: Partial<CharacterSheet["inventory"][number]>
  ) => {
    const nextInventory = [...(sheet.inventory ?? [])];
    const current = nextInventory[index];
    if (!current) return;
    nextInventory[index] = { ...current, ...next } as CharacterSheet["inventory"][number];
    updateSheet({ ...sheet, inventory: nextInventory });
  };

  const removeInventoryItem = (index: number, options?: { sell?: boolean }) => {
    const nextInventory = [...(sheet.inventory ?? [])];
    const removed = nextInventory[index];
    if (!removed) return;
    const key = inventoryRowKey(removed, index);
    setInventoryExpanded((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    nextInventory.splice(index, 1);
    const qty = Math.max(1, removed.quantity ?? 1);
    const sellValue = options?.sell ? unitCost(removed.cost) * qty : 0;
    updateSheet({ ...sheet, inventory: nextInventory, credits: creditAfterSale(sellValue) });
  };

  const adjustInventoryQuantity = (index: number, delta: number) => {
    const current = sheet.inventory?.[index];
    if (!current || delta === 0) return;
    const currentQty = Math.max(0, current.quantity ?? 1);
    if (delta > 0) {
      if (gearAcquisitionMode === "buy") {
        const cost = unitCost(current.cost);
        if (!ensurePurchasable(cost, current.name || "gear")) return;
        setGearActionError("");
        updateSheet({
          ...sheet,
          inventory: (sheet.inventory ?? []).map((item, i) =>
            i === index ? ({ ...item, quantity: currentQty + delta } as CharacterSheet["inventory"][number]) : item
          ),
          credits: spendCreditsForPurchase(cost * delta),
        });
        return;
      }
      updateInventoryItem(index, { quantity: currentQty + delta });
      return;
    }

    const step = Math.abs(delta);
    const nextQty = Math.max(0, currentQty - step);
    if (gearAcquisitionMode === "buy") {
      const sale = unitCost(current.cost) * Math.min(step, currentQty);
      if (nextQty <= 0) {
        removeInventoryItem(index, { sell: true });
      } else {
        updateSheet({
          ...sheet,
          inventory: (sheet.inventory ?? []).map((item, i) =>
            i === index ? ({ ...item, quantity: nextQty } as CharacterSheet["inventory"][number]) : item
          ),
          credits: creditAfterSale(sale),
        });
      }
      return;
    }

    if (nextQty <= 0) {
      removeInventoryItem(index);
      return;
    }
    updateInventoryItem(index, { quantity: nextQty });
  };

  const reorder = <T,>(items: T[], from: number, to: number): T[] => {
    if (from === to) return items;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return next;
  };

  const reorderInventory = (from: number, to: number) => {
    const current = sheet.inventory ?? [];
    if (from < 0 || to < 0 || from >= current.length || to >= current.length) return;
    updateSheet({ ...sheet, inventory: reorder(current, from, to) });
  };

  const filterOptions = (options: Array<{ key: string; label: string }>, query: string) => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.label.toLowerCase().includes(q));
  };

  const buildGearOptions = (type: GearType, query = "") => {
    if (!gearData) return [];
    if (type === "item") {
      return filterOptions(
        gearData.items.items.map((entry) => ({
          key: entry.name,
          label: `${entry.name} (${unitCost(entry.cost)} credits)`,
        })),
        query
      );
    }
    if (type === "cyberware") {
      return filterOptions(
        gearData.cyberware.cyberware.map((entry) => ({
          key: entry.name,
          label: `${entry.name} (${unitCost(entry.cost)} credits)`,
        })),
        query
      );
    }
    if (type === "narcotics") {
      return filterOptions(
        gearData.narcotics.narcotics.map((entry) => ({
          key: entry.name,
          label: `${entry.name} (${unitCost(entry.cost)} credits)`,
        })),
        query
      );
    }
    return filterOptions(
      [
        ...gearData.hacking.rigs.map((entry) => ({
          key: `rig:${entry.name}`,
          label: `Rig: ${entry.name} (${unitCost(entry.cost)} credits)`,
        })),
        ...gearData.hacking.software.map((entry) => ({
          key: `software:${entry.name}`,
          label: `Software: ${entry.name} (${unitCost(entry.cost)} credits)`,
        })),
      ],
      query
    );
  };

  const buildWeaponOptions = (query = "") => {
    if (!gearData) return [];
    return filterOptions(
      gearData.weapons.weapons.map((entry) => ({
        key: entry.id ?? entry.name,
        label: `${entry.name} (${unitCost(entry.cost)} credits)`,
      })),
      query
    );
  };

  const buildArmourOptions = (query = "") => {
    if (!gearData) return [];
    return filterOptions(
      gearData.armour.armor.map((entry) => ({
        key: entry.id ?? entry.name,
        label: `${entry.name} (${unitCost(entry.cost)} credits)`,
      })),
      query
    );
  };

  const selectedWeaponEntry = useMemo(() => {
    if (!gearData || !weaponPickId) return null;
    return (
      gearData.weapons.weapons.find((weapon) => weapon.id === weaponPickId) ??
      gearData.weapons.weapons.find((weapon) => weapon.name === weaponPickId) ??
      null
    );
  }, [gearData, weaponPickId]);

  const selectedArmourEntry = useMemo(() => {
    if (!gearData || !armourPickId) return null;
    return (
      gearData.armour.armor.find((armor) => armor.id === armourPickId) ??
      gearData.armour.armor.find((armor) => armor.name === armourPickId) ??
      null
    );
  }, [gearData, armourPickId]);

  const selectedGearEntry = useMemo(() => {
    if (!gearData || !gearPickName) return null as SelectedGearEntry | null;
    if (gearPickType === "item") {
      const entry = gearData.items.items.find((item) => item.name === gearPickName);
      return entry
        ? { kind: "item", label: entry.name, cost: entry.cost, details: { ...entry } }
        : null;
    }
    if (gearPickType === "cyberware") {
      const entry = gearData.cyberware.cyberware.find((item) => item.name === gearPickName);
      return entry
        ? { kind: "cyberware", label: entry.name, cost: entry.cost, details: { ...entry } }
        : null;
    }
    if (gearPickType === "narcotics") {
      const entry = gearData.narcotics.narcotics.find((item) => item.name === gearPickName);
      return entry
        ? { kind: "narcotics", label: entry.name, cost: entry.cost, details: { ...entry } }
        : null;
    }
    if (gearPickName.startsWith("rig:")) {
      const name = gearPickName.replace("rig:", "");
      const entry = gearData.hacking.rigs.find((item) => item.name === name);
      return entry
        ? { kind: "hacker_rig", label: `Rig: ${entry.name}`, cost: entry.cost, details: { ...entry } }
        : null;
    }
    if (gearPickName.startsWith("software:")) {
      const name = gearPickName.replace("software:", "");
      const entry = gearData.hacking.software.find((item) => item.name === name);
      return entry
        ? {
            kind: "hacker_software",
            label: `Software: ${entry.name}`,
            cost: entry.cost,
            details: { ...entry },
          }
        : null;
    }
    return null;
  }, [gearData, gearPickName, gearPickType]);

  const formatPreviewValue = (value: unknown): string => {
    if (value === null || value === undefined || value === "") return "-";
    if (Array.isArray(value)) return value.length ? value.map((v) => String(v)).join(", ") : "-";
    if (typeof value === "object") {
      try {
        return JSON.stringify(value);
      } catch {
        return String(value);
      }
    }
    return String(value);
  };

  const previewLabel = (key: string) =>
    key
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase());

  const buildPreviewRows = (
    details: Record<string, unknown>,
    options?: { skillLabelById?: Record<string, string> }
  ) => {
    const rows = Object.entries(details)
      .filter(([key]) => key !== "id")
      .map(([key, value]) => {
        if (key === "skillId") {
          const skillKey = String(value ?? "");
          const pretty = options?.skillLabelById?.[skillKey] ?? skillKey;
          return {
            label: "Skill Used",
            value: formatPreviewValue(pretty),
          };
        }
        return {
          label: previewLabel(key),
          value: formatPreviewValue(value),
        };
      });
    rows.sort((a, b) => {
      if (a.label === "Name") return -1;
      if (b.label === "Name") return 1;
      return a.label.localeCompare(b.label);
    });
    return rows;
  };

  const openCatalogPreview = (kind: "weapon" | "armour" | "gear") => {
    if (kind === "weapon") {
      if (!selectedWeaponEntry) return;
      const rows = buildPreviewRows(selectedWeaponEntry as Record<string, unknown>, { skillLabelById });
      setCatalogPreview({ title: `Weapon Preview: ${selectedWeaponEntry.name ?? "Weapon"}`, rows });
      return;
    }
    if (kind === "armour") {
      if (!selectedArmourEntry) return;
      const rows = buildPreviewRows(selectedArmourEntry as Record<string, unknown>);
      setCatalogPreview({ title: `Armour Preview: ${selectedArmourEntry.name ?? "Armour"}`, rows });
      return;
    }
    if (!selectedGearEntry) return;
    const rows = buildPreviewRows(selectedGearEntry.details);
    setCatalogPreview({ title: `Gear Preview: ${selectedGearEntry.label}`, rows });
  };

  const purchasePreview = useCallback(
    (costValue: number | undefined) => {
      const cost = normalizeCost(costValue);
      const credits = sheet.credits ?? 0;
      const remaining = Math.max(0, credits - cost);
      const affordable = credits >= cost;
      return { cost, credits, remaining, affordable };
    },
    [sheet.credits]
  );

  const addSelectedGear = () => {
    if (!gearData || !gearPickName) return;
    if (gearPickType === "item") {
      const entry = gearData.items.items.find((item) => item.name === gearPickName);
      if (!entry) return;
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "item",
        name: entry.name,
        quantity: 1,
        uses: entry.uses,
        bulk: entry.bulk,
        effect: entry.effect,
        cost: entry.cost,
      }, { purchaseCost: entry.cost });
      return;
    }
    if (gearPickType === "cyberware") {
      const entry = gearData.cyberware.cyberware.find((item) => item.name === gearPickName);
      if (!entry) return;
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "cyberware",
        name: entry.name,
        quantity: 1,
        tier: entry.tier,
        installationDifficulty: entry.installationDifficulty,
        requirements: entry.requirements,
        physicalImpact: entry.physicalImpact,
        bulk: entry.bulk,
        effect: entry.effect,
        cost: entry.cost,
      }, { purchaseCost: entry.cost });
      return;
    }
    if (gearPickType === "narcotics") {
      const entry = gearData.narcotics.narcotics.find((item) => item.name === gearPickName);
      if (!entry) return;
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "narcotics",
        name: entry.name,
        quantity: 1,
        uses: entry.uses,
        addictionScore: entry.addictionScore,
        legality: entry.legality,
        bulk: entry.bulk,
        effect: entry.effect,
        cost: entry.cost,
      }, { purchaseCost: entry.cost });
      return;
    }
    if (gearPickType === "hacker_gear") {
      if (gearPickName.startsWith("rig:")) {
        const name = gearPickName.replace("rig:", "");
        const entry = gearData.hacking.rigs.find((item) => item.name === name);
        if (!entry) return;
        addInventoryItem({
          id: crypto.randomUUID(),
          type: "hacker_gear",
          name: entry.name,
          quantity: 1,
          systemTierAccess: entry.systemTierAccess,
          maxSoftwareTier: entry.maxSoftwareTier,
          bulk: entry.bulk,
          cost: entry.cost,
        }, { purchaseCost: entry.cost });
      return;
    }
      if (gearPickName.startsWith("software:")) {
        const name = gearPickName.replace("software:", "");
        const entry = gearData.hacking.software.find((item) => item.name === name);
        if (!entry) return;
        addInventoryItem({
          id: crypto.randomUUID(),
          type: "hacker_gear",
          name: entry.name,
          quantity: 1,
          tier: entry.tier,
          notes: entry.notes,
          cost: entry.cost,
        }, { purchaseCost: entry.cost });
      }
    }
  };

  const addCustomGear = () => {
    setGearActionError("");
    if (customGearType === "item") {
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "item",
        name: "",
        quantity: 1,
        uses: "",
        bulk: 0,
        effect: "",
        cost: 0,
      });
      return;
    }
    if (customGearType === "cyberware") {
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "cyberware",
        name: "",
        quantity: 1,
        tier: 0,
        installationDifficulty: 0,
        requirements: "",
        physicalImpact: "",
        bulk: 0,
        effect: "",
        cost: 0,
      });
      return;
    }
    if (customGearType === "narcotics") {
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "narcotics",
        name: "",
        quantity: 1,
        uses: 0,
        addictionScore: 0,
        legality: "",
        bulk: 0,
        effect: "",
        cost: 0,
      });
      return;
    }
    addInventoryItem({
      id: crypto.randomUUID(),
      type: "hacker_gear",
      name: "",
      quantity: 1,
      systemTierAccess: 0,
      maxSoftwareTier: 0,
      tier: 0,
      bulk: 0,
      cost: 0,
      notes: "",
    });
  };

  const addSelectedWeapon = () => {
    if (!gearData || !weaponPickId) return;
    const entry =
      gearData.weapons.weapons.find((weapon) => weapon.id === weaponPickId) ??
      gearData.weapons.weapons.find((weapon) => weapon.name === weaponPickId);
    if (!entry) return;
    const purchaseCost = normalizeCost(entry.cost);
    if (!ensurePurchasable(purchaseCost, entry.name)) return;
    setGearActionError("");
    updateSheet({
      ...sheet,
      weapons: [
        ...(sheet.weapons ?? []),
        {
          id: entry.id ?? crypto.randomUUID(),
          name: entry.name,
          skillId: entry.skillId,
          useDC: entry.useDC,
          damage: entry.damage,
          range: entry.range,
          ammo: entry.ammo,
          bulk: entry.bulk,
          cost: entry.cost,
          req: entry.req,
          damageType: entry.damageType,
          keywords: entry.keywords,
        },
      ],
      credits: spendCreditsForPurchase(purchaseCost),
    });
  };

  const getWeaponAmmoCap = (weapon: CharacterSheet["weapons"][number]): number | undefined => {
    if (!gearData) return undefined;
    const fromCatalog =
      gearData.weapons.weapons.find((entry) => entry.id === weapon.id) ??
      gearData.weapons.weapons.find((entry) => entry.name === weapon.name);
    return typeof fromCatalog?.ammo === "number" ? fromCatalog.ammo : undefined;
  };

  const isMeleeWeapon = (weapon: CharacterSheet["weapons"][number]) =>
    String(weapon.skillId ?? "").toLowerCase().includes("melee");

  const isWeaponAmmoEditable = (weapon: CharacterSheet["weapons"][number]) => {
    const cap = getWeaponAmmoCap(weapon);
    if (typeof cap === "number" && cap > 0) return true;
    if (isMeleeWeapon(weapon)) return false;
    return true;
  };

  const updateWeapon = (index: number, next: Partial<CharacterSheet["weapons"][number]>) => {
    const nextWeapons = [...(sheet.weapons ?? [])];
    const current = nextWeapons[index];
    if (!current) return;
    const candidate = { ...current, ...next };
    const cap = getWeaponAmmoCap(candidate);
    if (!isWeaponAmmoEditable(candidate)) {
      candidate.ammo = undefined;
    } else if (typeof candidate.ammo === "number") {
      const max = typeof cap === "number" ? cap : Number.MAX_SAFE_INTEGER;
      candidate.ammo = Math.max(0, Math.min(max, candidate.ammo));
    }
    nextWeapons[index] = candidate;
    updateSheet({ ...sheet, weapons: nextWeapons });
  };

  const removeWeapon = (index: number, options?: { sell?: boolean }) => {
    const nextWeapons = [...(sheet.weapons ?? [])];
    const removed = nextWeapons[index];
    if (removed) {
      const key = weaponRowKey(removed, index);
      setWeaponExpanded((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    nextWeapons.splice(index, 1);
    const sellValue = options?.sell && removed ? unitCost(removed.cost) : 0;
    updateSheet({ ...sheet, weapons: nextWeapons, credits: creditAfterSale(sellValue) });
  };

  const setInventoryGameplayEffects = (index: number, effects: string[]) => {
    const current = sheet.inventory?.[index];
    if (!current) return;
    updateInventoryItem(index, { gameplayEffects: effects });
  };

  const setWeaponGameplayEffects = (index: number, effects: string[]) => {
    const current = sheet.weapons?.[index];
    if (!current) return;
    updateWeapon(index, { gameplayEffects: effects });
  };

  const setEquippedArmourById = (id: string | undefined) => {
    const armours = armourCollection ?? [];
    const equipped = id ? armours.find((entry) => entry.id === id) : undefined;
    updateSheet({
      ...sheet,
      armours,
      equippedArmourId: equipped?.id,
      armour: equipped,
    });
  };

  const updateArmourById = (id: string | undefined, next: Partial<NonNullable<CharacterSheet["armour"]>>) => {
    if (!id) return;
    const armours = (armourCollection ?? []).map((entry) =>
      entry.id === id ? ({ ...entry, ...next }) : entry
    );
    const equipped = armours.find((entry) => entry.id === (sheet.equippedArmourId ?? id));
    updateSheet({
      ...sheet,
      armours,
      armour: equipped,
      equippedArmourId: equipped?.id,
    });
  };

  const removeArmourById = (id: string | undefined, options?: { sell?: boolean }) => {
    if (!id) return;
    const removed = (armourCollection ?? []).find((entry) => entry.id === id);
    const armours = (armourCollection ?? []).filter((entry) => entry.id !== id);
    const nextEquippedId = sheet.equippedArmourId === id ? armours[0]?.id : sheet.equippedArmourId;
    const equipped = armours.find((entry) => entry.id === nextEquippedId);
    const sellValue = options?.sell && removed ? unitCost(removed.cost) : 0;
    updateSheet({
      ...sheet,
      armours,
      equippedArmourId: equipped?.id,
      armour: equipped,
      credits: creditAfterSale(sellValue),
    });
  };

  const setArmourGameplayEffectsById = (id: string | undefined, effects: string[]) => {
    updateArmourById(id, { gameplayEffects: effects });
  };

  const reorderWeapons = (from: number, to: number) => {
    const current = sheet.weapons ?? [];
    if (from < 0 || to < 0 || from >= current.length || to >= current.length) return;
    updateSheet({ ...sheet, weapons: reorder(current, from, to) });
  };

  const isInteractiveDragTarget = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest("button, input, select, textarea, a, [data-no-drag='true']"));
  };

  const nudgeWeaponAmmo = (index: number, delta: number) => {
    const current = sheet.weapons?.[index];
    if (!current) return;
    if (!isWeaponAmmoEditable(current)) return;
    const cap = getWeaponAmmoCap(current);
    const max = typeof cap === "number" ? cap : Number.MAX_SAFE_INTEGER;
    updateWeapon(index, { ammo: Math.max(0, Math.min(max, (current.ammo ?? 0) + delta)) });
  };

  const isWeaponEquipped = (weapon: CharacterSheet["weapons"][number]) =>
    Boolean(weapon.keywordParams?.equipped);

  const isWeaponTwoHanded = (weapon: CharacterSheet["weapons"][number]) =>
    (weapon.keywords ?? []).some((keyword) => {
      const normalized = String(keyword).toLowerCase().replace(/[^a-z0-9]/g, "");
      return normalized === "twohanded";
    });

  const missingWeaponRequirements = (weapon: CharacterSheet["weapons"][number]) => {
    const req = String(weapon.req ?? "").trim();
    if (!req) return [] as string[];
    const matches = [...req.matchAll(/\b(PHYS|REF|SOC|MENT)\s*(\d+)\b/gi)];
    return matches
      .map((match) => {
        const key = String(match[1] ?? "").toLowerCase() as AttributeKey;
        const required = Number(match[2] ?? 0) || 0;
        const current = Number(sheet.attributes?.[key] ?? 0);
        if (current >= required) return "";
        return `${key.toUpperCase()} ${required}`;
      })
      .filter(Boolean);
  };

  const setWeaponEquipped = (index: number, equipped: boolean) => {
    const current = sheet.weapons?.[index];
    if (!current) return;
    const currentParams = { ...(current.keywordParams ?? {}) };
    if (equipped) currentParams.equipped = true;
    else delete currentParams.equipped;
    updateWeapon(index, { keywordParams: Object.keys(currentParams).length ? currentParams : undefined });
  };

  const toggleWeaponEquip = (index: number) => {
    const weapon = sheet.weapons?.[index];
    if (!weapon) return;
    if (isWeaponEquipped(weapon)) {
      setGearActionError("");
      setWeaponEquipped(index, false);
      return;
    }

    const missingReq = missingWeaponRequirements(weapon);
    if (missingReq.length) {
      setGearActionError(`You do not meet the requirements for this weapon: ${missingReq.join(", ")}.`);
      return;
    }

    const weapons = sheet.weapons ?? [];
    const equippedIndexes = weapons
      .map((entry, idx) => (isWeaponEquipped(entry) ? idx : -1))
      .filter((idx) => idx >= 0);
    const equippedTwoHanded = equippedIndexes.find((idx) => isWeaponTwoHanded(weapons[idx]));
    const targetTwoHanded = isWeaponTwoHanded(weapon);

    if (targetTwoHanded && equippedIndexes.length > 0) {
      setGearActionError("This weapon is two-handed and cannot be equipped with another weapon.");
      return;
    }
    if (!targetTwoHanded && equippedTwoHanded !== undefined) {
      setGearActionError("A two-handed weapon is already equipped. Unequip it before equipping another weapon.");
      return;
    }
    if (equippedIndexes.length >= 2) {
      setGearActionError("You may only have 2 weapons equipped at one time.");
      return;
    }

    setGearActionError("");
    setWeaponEquipped(index, true);
  };

  const reloadWeaponAmmo = (index: number) => {
    const weapon = sheet.weapons?.[index];
    if (!weapon || !gearData) return;
    if (!isWeaponAmmoEditable(weapon)) return;
    const fromCatalog =
      gearData.weapons.weapons.find((entry) => entry.id === weapon.id) ??
      gearData.weapons.weapons.find((entry) => entry.name === weapon.name);
    const cap = fromCatalog?.ammo;
    if (typeof cap === "number") {
      updateWeapon(index, { ammo: Math.max(0, cap) });
      return;
    }
    updateWeapon(index, { ammo: Math.max(0, weapon.ammo ?? 0) });
  };

  const equipArmour = () => {
    if (!gearData || !armourPickId) return;
    const entry =
      gearData.armour.armor.find((armor) => armor.id === armourPickId) ??
      gearData.armour.armor.find((armor) => armor.name === armourPickId);
    if (!entry) return;
    const purchaseCost = normalizeCost(entry.cost);
    if (!ensurePurchasable(purchaseCost, entry.name)) return;
    const candidate = {
      id: crypto.randomUUID(),
      name: entry.name,
      protection: entry.protection,
      durability: entry.durability
        ? { current: entry.durability, max: entry.durability }
        : undefined,
      bulk: entry.bulk,
      req: entry.req,
      cost: entry.cost,
      special: entry.special,
      keywords: entry.keywords,
    };
    const current = armourCollection ?? [];
    const armours = [...current, candidate];
    const equipped =
      (sheet.equippedArmourId ? armours.find((armor) => armor.id === sheet.equippedArmourId) : undefined) ??
      armours[0];
    setGearActionError("");
    updateSheet({
      ...sheet,
      armours,
      equippedArmourId: equipped?.id,
      armour: equipped,
      credits: spendCreditsForPurchase(purchaseCost),
    });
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
    const entry = backgroundOptions[index];
    setBackgroundPick(entry.name);
    applyBackground(entry.name);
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

    setMotivationPick(result);
    updateSheet((prev) => ({ ...prev, motivation: result }));
  };

  const rollStartingCredits = async () => {
    const outcome = await runDiceRoll({ count: 1, sides: 12, label: "Starting Money" });
    if (!outcome) return;
    const credits = startingCreditsFor(outcome.total);
    updateSheet((prev) => ({ ...prev, credits }));
  };

  const addRulesFeat = (option: FeatOption) => {
    const requirement = option.requirement ? `Requires: ${option.requirement}. ` : "";
    updateSheet((prev) => ({
      ...prev,
      feats: [...(prev.feats ?? []), { name: option.name, description: `${requirement}${option.description}`, gameplayEffects: [] }],
    }));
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

  const updateNanomancy = (next: Partial<NonNullable<CharacterSheet["nanomancy"]>>) => {
    const current = sheet.nanomancy ?? { primaryField: undefined, knownEffects: [], preferredND: 2 };
    const merged = { ...current, ...next };
    const sanitized = {
      primaryField: merged.primaryField,
      knownEffects: [...new Set((merged.knownEffects ?? []).filter(Boolean))],
      preferredND: clampInt(Number(merged.preferredND ?? 2), 0, 4),
    };
    updateSheet({ ...sheet, nanomancy: sanitized });
  };

  const nanomancyEffectMeta = (effect: NanomancyEffect) => {
    return `DC ${effect.dc === "9-nd" ? "9 - ND" : effect.dc === "counter" ? "counter roll" : effect.dc}, Range ${effect.range}, Stress ${effect.stressBase}${effect.stressPerAction ? ` + ${effect.stressPerAction}/action` : ""}, Actions ${effect.actionLabel}`;
  };

  const resolveNanomancyTarget = (effectId: string) => (nanomancyTargets[effectId] ?? "").trim();

  const deriveNanomancyStats = (effect: NanomancyEffect, config: NanomancyEffectConfig) => {
    const baseNd = clampInt(Number(sheet.nanomancy?.preferredND ?? 2), 0, 4);
    const rangeDelta = Math.max(0, toBandIndex(config.rangeBand) - toBandIndex(effect.range));
    const effectiveNd = Math.max(0, baseNd - rangeDelta);
    const actions = clampInt(config.actionsUsed, effect.actionMin, effect.actionMax);
    const stressCost = Math.max(0, effect.stressBase + effect.stressPerAction * actions);
    const dc = resolveNanomancyDC(effect.dc, effectiveNd, config.counterDc);
    const isOffField =
      !!sheet.nanomancy?.primaryField && sheet.nanomancy?.primaryField !== effect.field;
    const netDice = clampInt(nanomancyNetDice + (isOffField ? -1 : 0), -3, 3);
    return {
      baseNd,
      rangeDelta,
      effectiveNd,
      actions,
      stressCost,
      dc,
      isOffField,
      netDice,
    };
  };

  const resolveNanomancyUseSummary = (effect: NanomancyEffect, effectiveNd: number, actions: number) => {
    const halfNdUp = Math.ceil(effectiveNd / 2);
    switch (effect.id) {
      case "thermal-bloom":
        return `Burst of heat. Deal ${halfNdUp} damage within Very Near of the target location.`;
      case "absolute-zero":
        return `Remove heat. Deal ${2 * effectiveNd} damage within melee range of the target location.`;
      case "static-burst":
        return `Chain electricity. Deal ${effectiveNd} to first target and ${halfNdUp} to others; apply EMP ${effectiveNd}.`;
      case "nullify":
        return "Counter another Nanomantic Effect. DC equals the incoming Nanomancy roll.";
      case "regenerative-cloud":
        return `Area healing over rounds. Heal ${halfNdUp} light wounds each turn in area.`;
      case "knit-together":
        return `Heal ${1 + halfNdUp} light/moderate wounds (heavy on extreme success).`;
      case "exsanguinate":
        return `Give target Bleeding ${effectiveNd}.`;
      case "horrifying-hallucinations":
        return `Impose Blinded for ${effectiveNd} rounds; target gains stress each turn while affected.`;
      case "push-pull":
        return `Move object up to ${10 * effectiveNd} ft; collision deals ${effectiveNd} damage.`;
      case "crush":
        return `Deal ${1 + effectiveNd} damage (double if target is Immobile).`;
      case "hold":
        return `Impose Immobile for ${effectiveNd} rounds; target can check to break free.`;
      case "shrapnel":
        return `Deal ${1 + effectiveNd} damage in area; actions used ${actions} (extra actions increase effect range by bands).`;
      default:
        return effect.summary;
    }
  };

  const knownNanomancyEffects = useMemo(() => {
    const known = new Set(sheet.nanomancy?.knownEffects ?? []);
    return NANOMANCY_EFFECTS.filter((effect) => known.has(effect.id));
  }, [sheet.nanomancy?.knownEffects]);

  const availableNanomancyEffects = useMemo(() => {
    const known = new Set(sheet.nanomancy?.knownEffects ?? []);
    return NANOMANCY_EFFECTS.filter((effect) => !known.has(effect.id));
  }, [sheet.nanomancy?.knownEffects]);

  useEffect(() => {
    if (!nanomancyUnlocked) return;
    setNanomancyEffectsKnown((prev) => Math.max(prev, (sheet.nanomancy?.knownEffects ?? []).length || 2));
  }, [nanomancyUnlocked, sheet.nanomancy?.knownEffects]);

  useEffect(() => {
    if (!nanomancyAddOpen) return;
    if (availableNanomancyEffects.length <= 0) {
      setNanomancyAddEffectId("");
      return;
    }
    if (!availableNanomancyEffects.some((effect) => effect.id === nanomancyAddEffectId)) {
      setNanomancyAddEffectId(availableNanomancyEffects[0]?.id ?? "");
    }
  }, [nanomancyAddOpen, nanomancyAddEffectId, availableNanomancyEffects]);

  const getNanomancyConfig = (effect: NanomancyEffect): NanomancyEffectConfig => {
    const config = nanomancyConfigs[effect.id];
    return {
      rangeBand: (config?.rangeBand ?? effect.range) as RangeBand,
      actionsUsed: clampInt(Number(config?.actionsUsed ?? effect.actionMin), effect.actionMin, effect.actionMax),
      counterDc: Math.max(0, Math.trunc(Number(config?.counterDc ?? 0))),
    };
  };

  const patchNanomancyConfig = (effect: NanomancyEffect, patch: Partial<NanomancyEffectConfig>) => {
    const current = getNanomancyConfig(effect);
    setNanomancyConfigs((prev) => ({
      ...prev,
      [effect.id]: {
        rangeBand: (patch.rangeBand ?? current.rangeBand) as RangeBand,
        actionsUsed: clampInt(
          Number(patch.actionsUsed ?? current.actionsUsed),
          effect.actionMin,
          effect.actionMax
        ),
        counterDc: Math.max(0, Math.trunc(Number(patch.counterDc ?? current.counterDc))),
      },
    }));
  };

  const addKnownNanomancyEffect = (effectId: string) => {
    if (!effectId) return;
    const next = [...new Set([...(sheet.nanomancy?.knownEffects ?? []), effectId])];
    updateNanomancy({ knownEffects: next });
    setNanomancyAddOpen(false);
  };

  const removeKnownNanomancyEffect = (effectId: string) => {
    const next = (sheet.nanomancy?.knownEffects ?? []).filter((id) => id !== effectId);
    updateNanomancy({ knownEffects: next });
    setNanomancyExpanded((prev) => {
      const updated = { ...prev };
      delete updated[effectId];
      return updated;
    });
    setNanomancyTargets((prev) => {
      const updated = { ...prev };
      delete updated[effectId];
      return updated;
    });
    setNanomancyConfigs((prev) => {
      const updated = { ...prev };
      delete updated[effectId];
      return updated;
    });
    setNanomancyUseEffectId((prev) => (prev === effectId ? "" : prev));
  };

  const rollNanomancyEffect = (effectId: string) => {
    if (!nanomancyUnlocked) {
      setNanomancyRollResult("Nanomancy feat is required before this check can be rolled.");
      return;
    }
    const effect = NANOMANCY_EFFECTS.find((entry) => entry.id === effectId);
    if (!effect) {
      setNanomancyRollResult("Select a Nanomantic Effect.");
      return;
    }
    const config = getNanomancyConfig(effect);
    const { baseNd, rangeDelta, effectiveNd, stressCost, dc, isOffField, netDice } =
      deriveNanomancyStats(effect, config);
    const rollCount = 1 + Math.abs(netDice);
    const rolls = Array.from({ length: rollCount }, () => Math.floor(Math.random() * 12) + 1);
    const kept = netDice > 0 ? Math.max(...rolls) : netDice < 0 ? Math.min(...rolls) : rolls[0];
    const modifier = Number(sheet.attributes?.ment ?? 0) + Number(sheet.stress?.current ?? 0);
    const total = kept + modifier;
    const delta = total - dc;
    const currentStress = Number(sheet.stress?.current ?? 0);
    const projectedStress = currentStress + stressCost;
    const severeFailureStress = projectedStress + 1;
    let outcome = "";
    if (effectiveNd <= 0) {
      outcome = "Automatic failure (effective ND is 0).";
    } else if (delta >= 4) {
      outcome = "Extreme success.";
    } else if (delta >= 0) {
      outcome = "Success.";
    } else if (delta <= -4) {
      outcome = "Extreme failure.";
    } else {
      outcome = "Failure.";
    }

    const parts = [
      `${effect.name}: rolled ${kept} (raw ${rolls.join("/")}, net dice ${netDice}).`,
      `Total ${total} vs DC ${dc} -> ${outcome}`,
      `ND ${baseNd} with range attenuation ${rangeDelta} => effective ND ${effectiveNd}.`,
      `Stress cost: +${stressCost}.`,
    ];
    if (isOffField) {
      parts.push("Off-field cast: +1 penalty die applied.");
    }
    if (outcome === "Extreme failure.") {
      if (severeFailureStress > 4) {
        parts.push("Extreme failure rider: take 1 unmitigated damage (instead of the +1 stress).");
      } else {
        parts.push("Extreme failure rider: +1 extra stress.");
      }
    }
    if (currentStress >= 6) {
      parts.push("PTSD rule active: no fine control; effect must resolve at full listed magnitude/area.");
    }
    setNanomancyRollResult(parts.join(" "));
  };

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
  useEffect(() => {
    if (page === "characters") refreshLocalSaveList();
  }, [page]);

  const deleteLocalSave = (entry: CharacterSheet) => {
    if (!window.confirm(`Delete "${entry.name || "Unnamed Character"}" from this device? This can't be undone.`)) return;
    const saves = loadLocalSaves();
    delete saves[entry.id];
    saveLocalSaves(saves);
    refreshLocalSaveList();
  };

  const localSaveExists = (id: string) => {
    const saves = loadLocalSaves();
    return Boolean(saves[id]);
  };

  const readCharacterVisibilityPreferences = (): Record<string, "private" | "public"> => {
    try {
      const raw = localStorage.getItem(CHARACTER_VISIBILITY_PREFS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, "private" | "public">;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  };

  const writeCharacterVisibilityPreference = (id: string, visibility: "private" | "public") => {
    const prefs = readCharacterVisibilityPreferences();
    prefs[id] = visibility;
    localStorage.setItem(CHARACTER_VISIBILITY_PREFS_KEY, JSON.stringify(prefs));
  };

  const readSavedCharacterGroups = (): string[] => {
    try {
      const raw = localStorage.getItem(CHARACTER_GROUPS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return normalizeCharacterTags(parsed.map((value) => String(value)));
    } catch {
      return [];
    }
  };

  const normalizeCharacterTag = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
  const normalizeCharacterTags = (value: string[] | undefined) =>
    Array.from(new Set((value ?? []).map((tag) => normalizeCharacterTag(String(tag))).filter(Boolean)));

  const checkCloudExists = async (id: string): Promise<boolean> => {
    try {
      await fetchCharacter(id);
      return true;
    } catch {
      return false;
    }
  };

  const navigate = (path: string) => {
    if (!confirmLeave()) return;
    window.history.pushState({}, "", path);
    setPage(detectPage());
    if (path.startsWith("/character/")) {
      setViewId(path.replace("/character/", ""));
    }
  };

  const refreshCharacterList = async () => {
    const ownerUserId = activeSessionUserIdRef.current;
    if (!ownerUserId) return;
    setCharacterListLoading(true);
    setCharacterListError("");
    setCharacterSummaries([]);
    setCharacterSheetsById({});
    try {
      const summaries = await listCharacters();
      if (activeSessionUserIdRef.current !== ownerUserId) return;
      setCharacterSummaries(summaries);
      const summaryTags: Record<string, string[]> = {};
      summaries.forEach((entry) => {
        const tags = normalizeCharacterTags(entry.tags);
        if (tags.length > 0) summaryTags[entry.id] = tags;
      });
      setCharacterTagsById(summaryTags);
      setCharacterGroupFilter((current) => {
        if (current === "all") return "all";
        return Object.values(summaryTags).some((tags) => tags.includes(current)) ? current : "all";
      });
      const details = await Promise.all(
        summaries.map(async (entry) => {
          try {
            const full = await fetchCharacter(entry.id);
            return [entry.id, full] as const;
          } catch {
            return null;
          }
        })
      );
      if (activeSessionUserIdRef.current !== ownerUserId) return;
      const map: Record<string, CharacterSheet> = {};
      details.forEach((pair) => {
        if (!pair) return;
        map[pair[0]] = pair[1];
        const rawVisibility = (pair[1] as CharacterSheet & { visibility?: string }).visibility;
        if (rawVisibility === "private" || rawVisibility === "public") {
          writeCharacterVisibilityPreference(pair[0], rawVisibility);
        }
      });
      setCharacterSheetsById(map);
      const detailTags: Record<string, string[]> = {};
      Object.entries(map).forEach(([id, full]) => {
        const tags = normalizeCharacterTags(full.tags);
        if (tags.length > 0) detailTags[id] = tags;
      });
      setCharacterTagsById(detailTags);
      setCharacterGroupFilter((current) => {
        if (current === "all") return "all";
        return Object.values(detailTags).some((tags) => tags.includes(current)) ? current : "all";
      });
      setCustomCharacterGroups((current) => {
        const merged = normalizeCharacterTags([
          ...current,
          ...readSavedCharacterGroups(),
          ...Object.values(detailTags).flat(),
        ]);
        return merged;
      });
    } catch (err) {
      if (activeSessionUserIdRef.current !== ownerUserId) return;
      setCharacterListError(err instanceof Error ? err.message : "Failed to load characters");
    } finally {
      if (activeSessionUserIdRef.current === ownerUserId) {
        setCharacterListLoading(false);
      }
    }
  };

  const saveCharacterTags = async (characterId: string, tags: string[]): Promise<boolean> => {
    const nextTags = normalizeCharacterTags(tags);
    const current = characterSheetsById[characterId];
    if (!current) {
      setCharacterListError("Unable to update groups right now. Reload and try again.");
      return false;
    }

    setCharacterListError("");
    setCharacterTagsById((prev) => {
      if (nextTags.length === 0) {
        const { [characterId]: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, [characterId]: nextTags };
    });

    try {
      const result = await saveCharacter({ ...current, tags: nextTags }, { useOptimisticLock: false });
      if (!result.ok) {
        if (result.error === "conflict" && result.conflict) {
          const conflict = result.conflict;
          const conflictTags = normalizeCharacterTags(conflict.tags);
          setCharacterSheetsById((prev) => ({ ...prev, [characterId]: conflict }));
          setCharacterSummaries((prev) =>
            prev.map((row) =>
              row.id === characterId ? { ...row, updatedAt: conflict.updatedAt || row.updatedAt } : row
            )
          );
          setCharacterTagsById((prev) => {
            if (conflictTags.length === 0) {
              const { [characterId]: _removed, ...rest } = prev;
              return rest;
            }
            return { ...prev, [characterId]: conflictTags };
          });
          setCharacterListError("Character changed elsewhere. Groups were refreshed to latest.");
          return false;
        }
        setCharacterListError("Failed to update groups.");
        await refreshCharacterList();
        return false;
      }

      const persistedTags = normalizeCharacterTags(result.sheet.tags);
      setCharacterSheetsById((prev) => ({ ...prev, [characterId]: result.sheet }));
      setCharacterSummaries((prev) =>
        prev.map((row) =>
          row.id === characterId
            ? {
                ...row,
                updatedAt: result.sheet.updatedAt || row.updatedAt,
                tags: persistedTags,
              }
            : row
        )
      );
      setCharacterTagsById((prev) => {
        if (persistedTags.length === 0) {
          const { [characterId]: _removed, ...rest } = prev;
          return rest;
        }
        return { ...prev, [characterId]: persistedTags };
      });
      setCustomCharacterGroups((current) =>
        normalizeCharacterTags([...current, ...persistedTags])
      );
      return true;
    } catch {
      setCharacterListError("Failed to update groups.");
      await refreshCharacterList();
      return false;
    }
  };

  const addCharacterGroup = () => {
    const normalized = normalizeCharacterTag(characterGroupDraft);
    if (!normalized) return;
    if (normalized === "ungrouped") {
      setCharacterListError("Ungrouped is a reserved group name.");
      return;
    }
    setCustomCharacterGroups((current) => normalizeCharacterTags([...current, normalized]));
    setCharacterListViewMode("grouped");
    syncCharacterViewModeQuery("grouped");
    setCharacterGroupFilter("all");
    setCharacterGroupDraft("");
  };

  const reorderCharacterGroups = (fromGroup: string, toGroup: string) => {
    if (!fromGroup || !toGroup || fromGroup === toGroup) return;
    const order = [...availableCharacterGroups];
    const fromIndex = order.indexOf(fromGroup);
    const toIndex = order.indexOf(toGroup);
    if (fromIndex < 0 || toIndex < 0) return;
    const [moved] = order.splice(fromIndex, 1);
    order.splice(toIndex, 0, moved);
    setCustomCharacterGroups(order);
  };

  const assignCharacterToGroup = (characterId: string, group: string) => {
    const normalizedGroup = normalizeCharacterTag(group);
    if (!normalizedGroup) return;
    const current = characterTagsById[characterId] ?? [];
    if (current.length === 1 && current[0] === normalizedGroup) return;
    setCustomCharacterGroups((saved) => normalizeCharacterTags([...saved, normalizedGroup]));
    void saveCharacterTags(characterId, [normalizedGroup]);
  };

  const removeAllCharacterGroups = (characterId: string) => {
    void saveCharacterTags(characterId, []);
  };

  const handleGroupDrop = (event: React.DragEvent<HTMLDivElement>, group: string) => {
    event.preventDefault();
    const characterId = event.dataTransfer.getData("text/character-id") || draggedCharacterId;
    setDraggedCharacterId(null);
    if (!characterId) return;
    assignCharacterToGroup(characterId, group);
  };

  const handleUngroupedDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const characterId = event.dataTransfer.getData("text/character-id") || draggedCharacterId;
    setDraggedCharacterId(null);
    if (!characterId) return;
    removeAllCharacterGroups(characterId);
  };

  const confirmRemoveGroup = async () => {
    if (!groupRemovalTarget) return;
    if (groupRemovalTarget === "ungrouped") return;
    setGroupRemovalBusy(true);
    setCharacterListError("");
    const target = groupRemovalTarget;
    try {
      const affectedCharacterIds = characterSummaries
        .map((entry) => entry.id)
        .filter((id) => (characterTagsById[id] ?? []).includes(target));
      for (const id of affectedCharacterIds) {
        const current = characterTagsById[id] ?? [];
        const ok = await saveCharacterTags(id, current.filter((group) => group !== target));
        if (!ok) {
          setGroupRemovalBusy(false);
          return;
        }
      }
      setCustomCharacterGroups((current) => current.filter((group) => group !== target));
      setCharacterGroupFilter((current) => (current === target ? "all" : current));
      setGroupRemovalTarget(null);
    } finally {
      setGroupRemovalBusy(false);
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
      const blank = createBlankCharacter();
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

  const beginEditorAction = (action: EditorAction) => {
    if (isDirty) {
      setPendingEditorAction(action);
      setUnsavedPromptOpen(true);
      return;
    }
    void applyEditorAction(action);
  };

  const toggleSort = (key: CharacterSortKey) => {
    if (characterSortKey === key) {
      setCharacterSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      return;
    }
    setCharacterSortKey(key);
    setCharacterSortDirection("asc");
  };

  const sortHeaderLabel = (label: string, key: CharacterSortKey) => {
    if (characterSortKey !== key) return label;
    return `${label} ${characterSortDirection === "asc" ? "▲" : "▼"}`;
  };

  const saveSettings = () => {
    localStorage.setItem("ws_pref_visibility", settingsVisibilityDefault);
    localStorage.setItem("ws_pref_landing", settingsLandingPage);
    setSaveVisibility(settingsVisibilityDefault);
    setSettingsStatus("saved");
    window.setTimeout(() => setSettingsStatus(""), 1500);
  };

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
        if (postLoginAction === "save") {
          setSaveMenuOpen(true);
        } else if (settingsLandingPage === "characters" && page === "builder") {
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
    try {
      const ok = await logout();
      if (ok) {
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

  const toggleCharacterVisibility = async (entry: {
    id: string;
    visibility?: "private" | "public";
    name: string;
  }) => {
    const currentVisibility = entry.visibility === "public" ? "public" : "private";
    const nextVisibility = currentVisibility === "public" ? "private" : "public";
    const current = characterSheetsById[entry.id];
    if (!current) {
      setCharacterListError("Unable to update visibility right now. Reload and try again.");
      return;
    }
    setCharacterListError("");
    setCharacterVisibilitySavingId(entry.id);
    try {
      const result = await saveCharacter(current, {
        visibility: nextVisibility,
        useOptimisticLock: false,
      });
      if (!result.ok) {
        if (result.error === "conflict" && result.conflict) {
          const conflict = result.conflict;
          setCharacterSheetsById((prev) => ({ ...prev, [entry.id]: conflict }));
          setCharacterSummaries((prev) =>
            prev.map((row) =>
              row.id === entry.id
                ? {
                    ...row,
                    updatedAt: conflict.updatedAt || row.updatedAt,
                    visibility: nextVisibility,
                  }
                : row
            )
          );
          setCharacterListError("Character changed elsewhere. Visibility updated using latest version.");
        } else {
          setCharacterListError("Failed to update visibility.");
        }
        return;
      }
      setCharacterSheetsById((prev) => ({ ...prev, [entry.id]: result.sheet }));
      setCharacterSummaries((prev) =>
        prev.map((row) =>
          row.id === entry.id
            ? {
                ...row,
                updatedAt: result.sheet.updatedAt || row.updatedAt,
                visibility: nextVisibility,
              }
            : row
        )
      );
      writeCharacterVisibilityPreference(entry.id, nextVisibility);
    } catch {
      setCharacterListError("Failed to update visibility.");
    } finally {
      setCharacterVisibilitySavingId((currentId) => (currentId === entry.id ? null : currentId));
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
      const saved = mergeGameplayEffectsFromLocal(result.sheet, normalized);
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
    if (!window.confirm("Discard your unsaved changes to this character?")) return;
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
    if (!window.confirm("This character was never saved, so resetting starts a blank character. Continue?")) return;
    const blank = createBlankCharacter();
    restore(blank, "reset to blank sheet");
    setStep("origin");
  };

  const handleImportDrop = async (file: File | null) => {
    if (!file) return;
    await handleImport(file);
    setImportDialogOpen(false);
    setImportDragActive(false);
  };

  const handleViewLoad = async (id: string) => {
    if (!id) return;
    try {
      const data = await fetchCharacter(id);
      setViewSheet(data);
    } catch {
      setViewError("Unable to load character.");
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
        setViewOwnedByUser(summaries.some((entry) => entry.id === viewId));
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
    activeSessionUserIdRef.current = user?.id ?? null;
  }, [user]);

  useEffect(() => {
    const nextUserId = user?.id ?? null;
    const previousUserId = previousCharacterListUserIdRef.current;
    previousCharacterListUserIdRef.current = nextUserId;
    if (previousUserId === nextUserId) return;
    setCharacterSummaries([]);
    setCharacterSheetsById({});
    setCharacterTagsById({});
    setCharacterGroupFilter("all");
    setDraggedCharacterId(null);
    setCharacterListError("");
    setCharacterListLoading(false);
  }, [user]);

  useEffect(() => {
    if (page === "characters" && user) {
      void refreshCharacterList();
    }
  }, [page, user]);

  useEffect(() => {
    const previousUser = previousUserRef.current;
    const loggedOut = Boolean(previousUser) && !user;
    previousUserRef.current = user;

    if (!loggedOut || page !== "builder") return;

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

    const blank = createBlankCharacter();
    setSheet(blank);
    setBaselineSheetJson(JSON.stringify(blank));
    setStep("origin");
    clearDraft();
    setSaveStatus("signed out; unsaved cloud draft removed");
  }, [user, page, sheet.id]);

  useEffect(() => {
    // Public pages: builder + character view.
    // Protected pages: characters + settings.
    if (!sessionChecked) return;
    if (user) return;
    if (page === "settings") {
      navigate("/");
    }
  }, [page, sessionChecked, user]);

  const activeMenuPage = page === "view" ? "builder" : page;
  const normalizeHost = (host: string) => host.toLowerCase().replace(/^www\./, "");
  const normalizePath = (path: string) => {
    const trimmed = path.replace(/\/+$/, "");
    return trimmed || "/";
  };
  const isSharedNavActive = (item: SharedNavItem) => {
    const currentHost = normalizeHost(window.location.hostname || "");
    const currentPath = normalizePath(window.location.pathname || "/");
    const currentHash = window.location.hash || "";
    const hosts = (item.hosts ?? []).map(normalizeHost);
    if (hosts.length && !hosts.includes(currentHost)) return false;
    if (item.id === "builder" && hosts.includes(currentHost)) return true;
    if (item.path && normalizePath(item.path) !== currentPath) return false;
    if (item.hash) return item.hash === currentHash;
    return Boolean(hosts.length && hosts.includes(currentHost));
  };
  const resolveWeaponKeywordTooltip = useCallback(
    (keywordRaw: string) => {
      const keyword = String(keywordRaw ?? "").trim();
      if (!keyword) return "";
      const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();
      const exactByName = Object.entries(weaponKeywordTooltips).find(
        ([name]) => normalize(name) === normalize(keyword)
      );
      if (exactByName?.[1]) return exactByName[1];

      const escapeRegex = (value: string) => value.replace(/[.*+?^()|[\]\\]/g, "\\$&");
      const entries = Object.entries(weaponKeywordTooltips);
      for (const [template, description] of entries) {
        if (!template.includes("X")) continue;
        const pattern = new RegExp(`^${escapeRegex(template).replace(/X/g, "(.+?)")}$`, "i");
        const match = keyword.match(pattern);
        if (!match) continue;
        const replacementValue = match[1]?.trim();
        return replacementValue ? description.replace(/X/g, replacementValue) : description;
      }
      return keyword;
    },
    [weaponKeywordTooltips]
  );

  const renderAccountMenu = (builderControls = false) => {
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
  };
  const renderHeader = (title: string, subtitle?: string, builderControls = false) => (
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
              <button className="ghost" onClick={openRandomWizard}>
                Random
              </button>
              <button className="ghost" onClick={() => setImportDialogOpen(true)}>
                Import
              </button>
              <button className="ghost danger" onClick={() => void resetToLastSaved()}>
                Reset
              </button>
            </div>
          ) : null}
        </div>
        <div className="auth-chip">{renderAccountMenu(builderControls)}</div>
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
              onClick={() => {
                if (window.confirm("Replace the saved copy with your version? Changes saved elsewhere will be lost.")) {
                  void handleCloudSave({ force: true });
                }
              }}
            >
              Overwrite Remote
            </button>
          </div>
        </div>
      ) : null}
    </header>
  );

  const renderFooter = () => (
    <footer className="footer">
      <div className="footer-info">
        {rulesCacheNote ? <span className="muted">{rulesCacheNote}</span> : null}
        {rulesVersion || rulesFetchedAt ? (
          <span className="muted">
            {rulesVersion ? `Rules version: ${rulesVersion}` : "Rules version: unknown"}
            {rulesFetchedAt ? ` · Cached: ${new Date(rulesFetchedAt).toLocaleString()}` : ""}
          </span>
        ) : null}
      </div>
    </footer>
  );

  const filteredInventoryRows = useMemo(() => {
    const q = gearSearch.trim().toLowerCase();
    return (sheet.inventory ?? [])
      .map((gear, index) => ({ gear, index }))
      .filter(({ gear }) => {
        if (!q) return true;
        return `${gear.name ?? ""} ${gear.type}`.toLowerCase().includes(q);
      });
  }, [sheet.inventory, gearSearch]);

  const filteredWeaponRows = useMemo(() => {
    const q = weaponSearch.trim().toLowerCase();
    return (sheet.weapons ?? [])
      .map((weapon, index) => ({ weapon, index }))
      .filter(({ weapon }) => {
        if (!q) return true;
        const skill = skillLabelById[weapon.skillId ?? ""] ?? weapon.skillId ?? "";
        return `${weapon.name ?? ""} ${skill}`.toLowerCase().includes(q);
      });
  }, [sheet.weapons, weaponSearch, skillLabelById]);

  const filteredArmourRows = useMemo(() => {
    const q = armourSearch.trim().toLowerCase();
    return armourCollection
      .map((armor, index) => ({ armor, index, key: `${armor.id ?? "armour"}-${index}` }))
      .filter(({ armor }) => {
        if (!q) return true;
        return `${armor.name ?? ""}`.toLowerCase().includes(q);
      });
  }, [armourCollection, armourSearch]);

  /** One skill: name, focus/attribute hint, an info toggle (works on touch), pips and rank controls. */
  const renderSkillRow = (skill: SkillEntry, hint: string, maxRank: number) => {
    const tooltip = resolveSkillTooltip(skill);
    const infoOpen = openSkillInfoId === skill.id;
    const rank = displayedSkillRank(skill.id);
    return (
      <div className="skill-row" key={skill.id}>
        <div className="skill-meta">
          <strong>{skill.label}</strong>
          <span className="skill-hint">{hint}</span>
          <button
            className={`skill-info${infoOpen ? " active" : ""}`}
            title={tooltip || "No tooltip published for this skill yet."}
            aria-label={`About ${skill.label}`}
            aria-expanded={infoOpen}
            onClick={() => setOpenSkillInfoId(infoOpen ? null : skill.id)}
          >
            i
          </button>
        </div>
        <div className="skill-controls-wrap">
          {renderSkillPips(rank)}
          <div className="skill-rank-controls">
            <button className="ghost" aria-label={`Lower ${skill.label}`} onClick={() => nudgeSkillRank(skill.id, -1, maxRank)}>
              -
            </button>
            <input
              type="number"
              aria-label={`${skill.label} rank`}
              min={0}
              max={maxRank}
              value={rank}
              onChange={(e) => updateSkillRank(skill.id, (Number(e.target.value) || 0) - gameplaySkillDelta(skill.id), maxRank)}
            />
            <button className="ghost" aria-label={`Raise ${skill.label}`} onClick={() => nudgeSkillRank(skill.id, 1, maxRank)}>
              +
            </button>
          </div>
        </div>
        {infoOpen ? <p className="muted skill-info-text">{tooltip || "No tooltip published for this skill yet."}</p> : null}
      </div>
    );
  };

  const renderSkillPips = (rank: number) => {
    const max = MAX_RANK_INHERENT;
    const clamped = Math.max(0, Math.min(max, rank));
    return (
      <div className="skill-pips" aria-label={`Skill rank ${clamped} of ${max}`}>
        {Array.from({ length: max }).map((_, idx) => (
          <span key={idx} className={`skill-pip ${idx < clamped ? "filled" : ""}`} />
        ))}
      </div>
    );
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
  const renderUnsavedPrompt = () =>
    unsavedPromptOpen ? (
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

  const renderAuthDialog = () =>
    authDialogOpen ? (
        <Modal title="Log In / Sign Up" onClose={() => {
              setAuthDialogOpen(false);
              setAuthPostLoginAction("none");
            }}>
          {resetToken ? (
            <div className="stack">
              <p className="muted">Reset your password.</p>
              <input
                type="password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="New password"
              />
              <button className="primary" onClick={handlePasswordReset} disabled={authLoading}>
                Set New Password
              </button>
            </div>
          ) : (
            <div className="stack">
              <div className="inline">
                <button
                  className={authMode === "login" ? "primary" : "ghost"}
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError("");
                  }}
                >
                  Log in
                </button>
                <button
                  className={authMode === "signup" ? "primary" : "ghost"}
                  onClick={() => {
                    setAuthMode("signup");
                    setAuthError("");
                  }}
                >
                  Sign up
                </button>
              </div>
              <input
                type="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="Email"
                autoComplete="email"
              />
              <input
                type="password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void handleAuth();
                  }
                }}
                placeholder="Password"
                autoComplete={authMode === "login" ? "current-password" : "new-password"}
              />
              <button className="primary" onClick={handleAuth} disabled={authLoading}>
                {authMode === "login" ? "Log in" : "Create account"}
              </button>
              <button
                className="ghost"
                onClick={() =>
                  (window.location.href = `${apiBase}/auth/oauth/google?state=${encodeURIComponent(
                    window.location.origin
                  )}`)
                }
              >
                Continue with Google
              </button>
              <button
                className="ghost"
                onClick={() => {
                  setShowResetRequest(!showResetRequest);
                  setAuthError("");
                }}
              >
                {showResetRequest ? "Hide password reset" : "Forgot password?"}
              </button>
              <div className={showResetRequest ? "stack reset-block" : "hidden"}>
                <label>Password reset email</label>
                <div className="inline wrap">
                  <input
                    aria-label="Password reset email"
                    type="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                  />
                  <button className="ghost" onClick={handlePasswordRequest} disabled={authLoading}>
                    Send reset link
                  </button>
                </div>
              </div>
            </div>
          )}
          {authFeedback ? (
            <p className={authFeedback.tone === "success" ? "success" : "error"}>
              {authFeedback.text}
            </p>
          ) : null}
        </Modal>
    ) : null;

  return {
    page,
    platformClient,
    sheet,
    step,
    stepCardRef,
    nanomancyUnlocked,
    nanomancyNetDice,
    setNanomancyNetDice,
    nanomancyEffectsKnown,
    setNanomancyEffectsKnown,
    nanomancyExpanded,
    setNanomancyExpanded,
    nanomancyTargets,
    setNanomancyTargets,
    nanomancyAddOpen,
    setNanomancyAddOpen,
    nanomancyAddEffectId,
    setNanomancyAddEffectId,
    nanomancyUseEffectId,
    setNanomancyUseEffectId,
    nanomancyRollResult,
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
    setBackgroundPick,
    motivationPick,
    setMotivationPick,
    skillPointsAdjustAmount,
    setSkillPointsAdjustAmount,
    skillPointsModalOpen,
    setSkillPointsModalOpen,
    skillPointsAdjustError,
    setSkillPointsAdjustError,
    creditsAdjustAmount,
    setCreditsAdjustAmount,
    user,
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
    catalogPreview,
    setCatalogPreview,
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
    setSettingsLandingPage,
    settingsStatus,
    viewId,
    viewSheet,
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
    gearPickName,
    setGearPickName,
    gearSearch,
    setGearSearch,
    customGearType,
    setCustomGearType,
    weaponPickId,
    setWeaponPickId,
    weaponSearch,
    setWeaponSearch,
    armourPickId,
    setArmourPickId,
    armourSearch,
    setArmourSearch,
    draggingInventoryIndex,
    setDraggingInventoryIndex,
    draggingWeaponIndex,
    setDraggingWeaponIndex,
    inventoryDragOverIndex,
    setInventoryDragOverIndex,
    weaponDragOverIndex,
    setWeaponDragOverIndex,
    inventoryExpanded,
    setInventoryExpanded,
    weaponExpanded,
    setWeaponExpanded,
    armourExpanded,
    setArmourExpanded,
    skillValidation,
    diceBusy,
    weaponDragReorderAt,
    inventoryDragReorderAt,
    syncCharacterViewModeQuery,
    openPrintPreview,
    renderPrintPreviewModal,
    visibleSteps,
    currentStepIndex,
    renderSkillIcon,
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
    generateRandomCharacter,
    inventoryRowKey,
    weaponRowKey,
    updateInventoryItem,
    removeInventoryItem,
    adjustInventoryQuantity,
    reorder,
    reorderInventory,
    buildGearOptions,
    buildWeaponOptions,
    buildArmourOptions,
    selectedWeaponEntry,
    selectedArmourEntry,
    selectedGearEntry,
    openCatalogPreview,
    purchasePreview,
    addSelectedGear,
    addCustomGear,
    addSelectedWeapon,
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
    isInteractiveDragTarget,
    nudgeWeaponAmmo,
    isWeaponEquipped,
    toggleWeaponEquip,
    reloadWeaponAmmo,
    equipArmour,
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
    resolveNanomancyTarget,
    deriveNanomancyStats,
    resolveNanomancyUseSummary,
    knownNanomancyEffects,
    availableNanomancyEffects,
    getNanomancyConfig,
    patchNanomancyConfig,
    addKnownNanomancyEffect,
    removeKnownNanomancyEffect,
    rollNanomancyEffect,
    localSaveList,
    deleteLocalSave,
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
    resolveWeaponKeywordTooltip,
    renderHeader,
    renderFooter,
    filteredInventoryRows,
    filteredWeaponRows,
    filteredArmourRows,
    renderSkillRow,
    renderUnsavedPrompt,
    renderAuthDialog,
  };
}

export type BuilderApp = ReturnType<typeof useBuilderApp>;
