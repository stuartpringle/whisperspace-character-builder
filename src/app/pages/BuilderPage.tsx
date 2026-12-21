import { useDocumentTitle } from "../../ui/useDocumentTitle";
import { PageShell } from "../chrome/PageShell";
import { BuilderStatus } from "../chrome/BuilderStatus";
import { Stepper } from "../../ui/Stepper";
import { PageHeader } from "../../ui/PageHeader";
import { Menu } from "../../ui/Menu";
import { Modal } from "../../ui/Modal";
import { type LearningFocus } from "../../model/skills";
import { EMPATH_CHANCE, NANOMANCER_CHANCE, SKILL_STYLES, spentOn, type EmpathChoice, type NanomancerChoice, type SkillStyle } from "../../model/randomCharacter";
import { findNanomancyEffect, nanomancyFieldLabel } from "@whisperspace/sdk";
import { hasNanomancyFeat } from "../../model/nanomancy";
import { downloadCharacter } from "../../storage/transfer";
import type { BuilderApp } from "../useBuilderApp";
import { OriginStep } from "../steps/OriginStep";
import { ArchetypeStep } from "../steps/ArchetypeStep";
import { FeatsStep } from "../steps/FeatsStep";
import { NanomancyStep } from "../steps/NanomancyStep";
import { EmpathyStep } from "../steps/EmpathyStep";
import { SkillsStep } from "../steps/SkillsStep";
import { EquipmentStep } from "../steps/EquipmentStep";
import { ReviewStep } from "../steps/ReviewStep";
import { SaveBar } from "../../ui/SaveBar";
import { cloudRevision } from "../../storage/local";

/** The character builder: header, step tabs and the current step. */
export function BuilderPage({ app }: { app: BuilderApp }) {
  const {
    sheet,
    step,
    stepCardRef,
    skillsData,
    derivedStats,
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
    saveVisibility,
    setSaveVisibility,
    saveNew,
    setSaveNew,
    saveNewAvailable,
    saveError,
    importDialogOpen,
    setImportDialogOpen,
    importDragActive,
    setImportDragActive,
    skillValidation,
    openPrintPreview,
    visibleSteps,
    currentStepIndex,
    goToStep,
    goNext,
    goPrev,
    adjustSkillPoints,
    adjustCredits,
    rollRandomPreview,
    skillLabelById,
    acceptRandomPreview,
    randomPreview,
    setRandomPreview,
    randomWizardStyle,
    setRandomWizardStyle,
    randomWizardNanomancer,
    setRandomWizardNanomancer,
    randomWizardEmpath,
    setRandomWizardEmpath,
    exportMenuOpen,
    setExportMenuOpen,
    quickSave,
    openSaveOptions,
    executeSave,
    handleImportDrop,
    stepIssues,
    openRandomWizard,
    downloadCharacterPdf,
    openSaveMenu,
    beginEditorAction,
    isDirty,
    changeCount,
    discardChanges,
    resumeOffer,
    resumeDraft,
    saveStatus,
    navigate,
  } = app;
  // Unsaved changes are always counted now (a reload offers to pick them up), so a clean character is saved.
  const newCharacter = () => beginEditorAction({ type: "add" });
  const savedToAccount = Boolean(user && cloudRevision(sheet.id));
  useDocumentTitle(sheet.name?.trim() || "New character");
  return (
    <PageShell app={app}>
      <PageHeader
        hero={step === "origin"}
        title={step === "origin" ? "Character Builder" : sheet.name?.trim() || "New character"}
        subtitle={
          step === "origin"
            ? sheet.name?.trim()
              ? `Editing ${sheet.name.trim()}`
              : "Make a Whisperspace character, one step at a time."
            : `Step ${currentStepIndex + 1} of ${visibleSteps.length}: ${visibleSteps[currentStepIndex]?.label ?? ""}`
        }
        actions={
          <>
            <Menu
              label="More ▾"
              align="end"
              items={[
                { label: "New character", hint: user && app.characterSummaries.length >= app.characterLimit ? `Your account's ${app.characterLimit} slots are full: a new one can be saved on this device` : "Start a blank one (asks first if this one has unsaved changes)", onSelect: () => void newCharacter() },
                { label: "Save options…", hint: "Your account or this device; visibility", onSelect: () => void openSaveMenu() },
                { label: "Export…", hint: "JSON file or print PDF", onSelect: () => setExportMenuOpen(true) },
                { label: "Import…", hint: "Open a character file", onSelect: () => setImportDialogOpen(true) },
                { label: "Random character…", hint: "Roll a whole character", onSelect: openRandomWizard },
              ]}
            />
          </>
        }
      />
      <BuilderStatus app={app} />

      <Stepper
        ariaLabel="Builder steps"
        steps={visibleSteps.map((s) => ({ id: s.id, label: s.label, hint: s.hint, issue: stepIssues[s.id] || undefined }))}
        current={step}
        onSelect={(id) => goToStep(id)}
      />

      <section
        data-aos="fade-up"
        className="card cut-corner-padded builder-step-card"
        ref={stepCardRef}
        tabIndex={-1}
        aria-label={`Step: ${visibleSteps[currentStepIndex]?.label ?? ""}`}
      >
        {step === "origin" && <OriginStep app={app} />}

        {step === "archetype" && <ArchetypeStep app={app} />}

        {step === "feats" && <FeatsStep app={app} />}

        {step === "nanomancy" && <NanomancyStep app={app} />}

        {step === "empathy" && <EmpathyStep app={app} />}

        {step === "skills" && <SkillsStep app={app} />}

        {step === "equipment" && <EquipmentStep app={app} />}

        {step === "review" && <ReviewStep app={app} />}
        <div className="steps-nav in-card">
          <button className="ghost" onClick={goPrev} disabled={currentStepIndex === 0}>
            Back
          </button>
          {currentStepIndex < visibleSteps.length - 1 ? (
            <button className="primary" onClick={goNext}>
              Next: {visibleSteps[currentStepIndex + 1]?.label}
            </button>
          ) : savedToAccount && !isDirty ? (
            <button className="primary" onClick={() => void navigate(`/character/${sheet.id}`)}>
              View character sheet
            </button>
          ) : changeCount === 0 ? (
            // Nothing unsaved, so no save bar, but not in the account either (logged out, or a
            // character from this device): Save still has to be reachable at the end.
            <button className="primary" onClick={() => void quickSave()}>
              {user ? "Save to my account" : "Save…"}
            </button>
          ) : null}
        </div>
      </section>

      {/* Saving: the save bar. Logged in, Save changes saves to your account; logged out it offers the choice
          (this device, or log in). No leave guard: the draft keeps the changes, and a reload offers them back. */}
      <SaveBar
        count={changeCount}
        saving={saveStatus === "saving..."}
        onSave={() => void quickSave()}
        onDiscard={discardChanges}
        guardLeave={false}
      />

      {resumeOffer ? (
        <Modal title="Pick up where you left off?" onClose={() => undefined} closeDisabled>
          <p>
            You have {resumeOffer.changes} unsaved change{resumeOffer.changes === 1 ? "" : "s"} to{" "}
            {resumeOffer.draft.name?.trim() || "your new character"} from{" "}
            {new Date(resumeOffer.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}.
          </p>
          <div className="inline wrap dialog-actions">
            <button className="ghost" onClick={() => resumeDraft(false)}>
              {sheet.name?.trim() ? "No, start from the saved one" : "No, start over"}
            </button>
            <button className="primary" onClick={() => resumeDraft(true)}>
              Yes, pick up where I left off
            </button>
          </div>
        </Modal>
      ) : null}


      {randomWizardOpen ? (
        <Modal title="Random Character" onClose={() => setRandomWizardOpen(false)}>
          <div className="grid two">
            <div>
              <label htmlFor="random-points">Skill points</label>
              <input id="random-points"
                type="number"
                min={0}
                value={randomWizardSkillPoints}
                onChange={(event) => setRandomWizardSkillPoints(Math.max(0, Math.trunc(Number(event.target.value) || 0)))}
              />
            </div>
            <div>
              <label htmlFor="random-focus">Learning focus</label>
              <select id="random-focus"
                value={randomWizardFocus}
                onChange={(event) => setRandomWizardFocus(event.target.value as LearningFocus)}
              >
                <option value="combat">Combat</option>
                <option value="education">Education</option>
                <option value="vehicles">Vehicles</option>
              </select>
            </div>
            <div>
              <label htmlFor="random-style">Skill style</label>
              <select id="random-style"
                value={randomWizardStyle}
                onChange={(event) => setRandomWizardStyle(event.target.value as SkillStyle)}
              >
                {SKILL_STYLES.map((style) => (
                  <option key={style.id} value={style.id}>{style.label}</option>
                ))}
              </select>
              <p className="muted">{SKILL_STYLES.find((style) => style.id === randomWizardStyle)?.hint}</p>
            </div>
            <div>
              <label htmlFor="random-nanomancer">Nanomancer</label>
              <select id="random-nanomancer"
                value={randomWizardNanomancer}
                onChange={(event) => setRandomWizardNanomancer(event.target.value as NanomancerChoice)}
              >
                <option value="no">No nanomancer</option>
                <option value="random">Random ({Math.round(NANOMANCER_CHANCE * 100)}% chance)</option>
                <option value="yes">Yes, nanomancer</option>
              </select>
              <p className="muted">Nanomancers take the Nanomancy feat (MENT 2), a field and two effects.</p>
            </div>
            <div>
              <label htmlFor="random-empath">Empath</label>
              <select id="random-empath"
                value={randomWizardEmpath}
                onChange={(event) => setRandomWizardEmpath(event.target.value as EmpathChoice)}
              >
                <option value="no">No empath</option>
                <option value="random">Random ({Math.round(EMPATH_CHANCE * 100)}% chance)</option>
                <option value="yes">Yes, empath</option>
              </select>
              <p className="muted">Empaths take an Empath feat (Reader, Pusher or Vessel). The starting feat can&apos;t be both.</p>
            </div>
          </div>
          <p className="muted">
            Gear is bought with the rolled starting credits: a weapon and armour for everyone
            (combat characters aim for better kit), plus a useful item if credits remain.
          </p>
          {randomWizardError ? <p className="error">{randomWizardError}</p> : null}
          {randomPreview ? (
            <section className="random-preview" aria-label="Preview">
              <div className="random-preview-row">
                <div>
                  <strong>{randomPreview.name}</strong>
                  <div className="muted">{randomPreview.background}</div>
                  <div className="muted">Motivation: {randomPreview.motivation}</div>
                </div>
                <div className="inline wrap">
                  <button className="ghost" onClick={() => rollRandomPreview("name")}>Reroll name</button>
                  <button className="ghost" onClick={() => rollRandomPreview("story")}>Reroll story</button>
                </div>
              </div>
              <div className="random-preview-row">
                <div>
                  <strong>Skills</strong>{" "}
                  <span className="muted">
                    ({spentOn(randomPreview.skills)} of {randomPreview.skillPoints} points
                    {" · "}PHYS {randomPreview.attributes.phys} REF {randomPreview.attributes.ref}
                    {" "}SOC {randomPreview.attributes.soc} MENT {randomPreview.attributes.ment})
                  </span>
                  <div>
                    {Object.entries(randomPreview.skills)
                      .sort((x, y) => y[1] - x[1])
                      .map(([id, rank]) => `${skillLabelById[id] ?? id} ${rank}`)
                      .join(", ") || "None"}
                  </div>
                </div>
                <button className="ghost" onClick={() => rollRandomPreview("skills")}>Reroll skills</button>
              </div>
              <div className="random-preview-row">
                <div>
                  <strong>Feat</strong>
                  <div>{randomPreview.feats?.[0]?.name ?? "None"}</div>
                  {randomPreview.feats?.[0]?.description ? <div className="muted">{randomPreview.feats[0].description}</div> : null}
                </div>
                {hasNanomancyFeat(randomPreview) ? null : (
                  <button className="ghost" onClick={() => rollRandomPreview("feat")}>Reroll feat</button>
                )}
              </div>
              {hasNanomancyFeat(randomPreview) && randomPreview.nanomancy?.primaryField ? (
                <div className="random-preview-row">
                  <div>
                    <strong>Nanomancy</strong>{" "}
                    <span className="muted">({nanomancyFieldLabel(randomPreview.nanomancy.primaryField)} field)</span>
                    <div>
                      {(randomPreview.nanomancy.knownEffects ?? [])
                        .map((id) => findNanomancyEffect(id))
                        .map((effect) => (effect ? `${effect.name} (${nanomancyFieldLabel(effect.field)})` : ""))
                        .filter(Boolean)
                        .join(", ")}
                    </div>
                  </div>
                  <button className="ghost" onClick={() => rollRandomPreview("nanomancy")}>Reroll nanomancy</button>
                </div>
              ) : null}
              <div className="random-preview-row">
                <div>
                  <strong>Gear</strong>{" "}
                  <span className="muted">({randomPreview.credits} cr left)</span>
                  <div>
                    {[
                      ...randomPreview.weapons.map((w) => `${w.name} (${w.cost ?? 0} cr)`),
                      ...(randomPreview.armours ?? []).map((a) => `${a.name} (${a.cost ?? 0} cr)`),
                      ...randomPreview.inventory.map((i) => `${i.name} (${i.cost ?? 0} cr)`),
                    ].join(", ") || "None"}
                  </div>
                </div>
                <button className="ghost" onClick={() => rollRandomPreview("gear")}>Reroll gear</button>
              </div>
            </section>
          ) : null}
          <div className="inline wrap">
            <button className="ghost" onClick={() => setRandomWizardOpen(false)}>
              Cancel
            </button>
            <button className={randomPreview ? "ghost" : "primary"} onClick={() => rollRandomPreview("all")}>
              {randomPreview ? "Reroll everything" : "Roll character"}
            </button>
            {randomPreview ? (
              <button className="primary" onClick={acceptRandomPreview}>
                Use this character
              </button>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {saveMenuOpen ? (
        <Modal title="Save Options" onClose={() => setSaveMenuOpen(false)}>
          <div className="stack">
            <button
              className="primary"
              onClick={() => {
                if (!user) {
                  setSaveMenuOpen(false);
                  setAuthPostLoginAction("save");
                  setAuthDialogOpen(true);
                  return;
                }
                void openSaveOptions("cloud");
              }}
            >
              {user ? "Save to your account" : "Log in to save to your account"}
            </button>
            <p className="muted">Your account keeps characters across devices and lets you share them.</p>
            <button className="ghost" onClick={() => void openSaveOptions("local")}>
              Save on this device
            </button>
            <p className="muted">Stored in this browser only; clearing site data removes it.</p>
          </div>
        </Modal>
      ) : null}

      {exportMenuOpen ? (
        <Modal title="Export Character" onClose={() => setExportMenuOpen(false)}>
          <div className="stack">
            <button className="ghost" onClick={() => downloadCharacter(sheet)}>
              Download character file (JSON)
            </button>
            <p className="muted">The file can be imported here again, or into the Owlbear Rodeo sheet.</p>
            <button
              className="ghost"
              disabled={!skillsData}
              onClick={() => {
                if (!skillsData) return;
                void openPrintPreview(sheet, derivedStats.speed);
                setExportMenuOpen(false);
              }}
            >
              Preview printable PDF
            </button>
            <button
              className="ghost"
              disabled={!skillsData}
              onClick={() => {
                if (!skillsData) return;
                void downloadCharacterPdf(sheet);
              }}
            >
              Download printable PDF
            </button>
          </div>
        </Modal>
      ) : null}


      {saveOptionsOpen ? (
        <Modal title={saveTarget === "cloud" ? "Save to your account" : "Save on this device"} onClose={() => setSaveOptionsOpen(false)}>
          <div className="stack">
            {saveTarget === "cloud" ? (
              <div>
                <label>Visibility</label>
                <select aria-label="Visibility"
                  value={saveVisibility}
                  onChange={(e) => setSaveVisibility(e.target.value as "private" | "public")}
                >
                  <option value="private">Private (just you)</option>
                  <option value="public">Public</option>
                </select>
                <p className="muted">
                  {saveVisibility === "private"
                    ? "Private characters can be viewed only by you."
                    : "Public characters can be viewed by anyone."}
                </p>
              </div>
            ) : null}
            {saveNewAvailable ? (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={saveNew}
                  onChange={(e) => setSaveNew(e.target.checked)}
                />
                <span>Save as new character</span>
              </label>
            ) : null}
            <button className="primary" onClick={() => void executeSave()}>
              Save
            </button>
          </div>
          {saveError ? <p className="error">{saveError}</p> : null}
        </Modal>
      ) : null}

      {importDialogOpen ? (
        <Modal title="Import Character" onClose={() => setImportDialogOpen(false)}>
          <div
            className={`dropzone ${importDragActive ? "active" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              setImportDragActive(true);
            }}
            onDragLeave={(event) => {
              event.preventDefault();
              setImportDragActive(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setImportDragActive(false);
              const file = event.dataTransfer.files?.[0] ?? null;
              void handleImportDrop(file);
            }}
          >
            <p>Drag and drop a character JSON file here</p>
            <label className="ghost">
              Choose File
              <input
                type="file"
                accept="application/json"
                onChange={(event) => void handleImportDrop(event.target.files?.[0] ?? null)}
              />
            </label>
          </div>
        </Modal>
      ) : null}

      {creditsModalOpen ? (
        <Modal title="Adjust Credits" onClose={() => setCreditsModalOpen(false)} cardClassName="credits-modal-card">
          <div className="credits-modal-grid">
            <p><strong>Credits:</strong> {sheet.credits ?? 0}</p>
            <input
              type="number"
              min={0}
              value={creditsAdjustAmount}
              onChange={(e) => setCreditsAdjustAmount(Math.max(0, Number(e.target.value) || 0))}
              placeholder="Amount"
            />
            <button className="ghost" onClick={() => adjustCredits("add")}>
              Add
            </button>
            <button className="ghost" onClick={() => adjustCredits("remove")}>
              Remove
            </button>
          </div>
        </Modal>
      ) : null}

      {skillPointsModalOpen ? (
        <Modal title="Adjust Skill Points" onClose={() => {
              setSkillPointsModalOpen(false);
              setSkillPointsAdjustError("");
            }} cardClassName="credits-modal-card">
          <div className="credits-modal-grid">
            <p><strong>Total:</strong> {sheet.skillPoints ?? 0}</p>
            <p><strong>Spent:</strong> {skillValidation?.spent ?? 0}</p>
            <p><strong>Remaining:</strong> {skillValidation?.remaining ?? 0}</p>
            <input
              type="number"
              min={0}
              value={skillPointsAdjustAmount}
              onChange={(e) => {
                setSkillPointsAdjustAmount(Math.max(0, Number(e.target.value) || 0));
                setSkillPointsAdjustError("");
              }}
              placeholder="Amount"
            />
            <button className="ghost" onClick={() => adjustSkillPoints("add")}>
              Add
            </button>
            <button className="ghost" onClick={() => adjustSkillPoints("remove")}>
              Remove
            </button>
            {skillPointsAdjustError ? <span className="error">{skillPointsAdjustError}</span> : null}
          </div>
        </Modal>
      ) : null}

    </PageShell>
  );
}
