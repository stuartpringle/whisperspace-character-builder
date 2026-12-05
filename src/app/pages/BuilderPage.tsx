import { Modal } from "../../ui/Modal";
import { type LearningFocus } from "../../model/skills";
import { downloadCharacter, exportCharacterPdf } from "../../storage/transfer";
import type { BuilderApp } from "../useBuilderApp";
import { OriginStep } from "../steps/OriginStep";
import { ArchetypeStep } from "../steps/ArchetypeStep";
import { FeatsStep } from "../steps/FeatsStep";
import { NanomancyStep } from "../steps/NanomancyStep";
import { SkillsStep } from "../steps/SkillsStep";
import { EquipmentStep } from "../steps/EquipmentStep";
import { ReviewStep } from "../steps/ReviewStep";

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
    catalogPreview,
    setCatalogPreview,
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
    renderPrintPreviewModal,
    visibleSteps,
    currentStepIndex,
    goToStep,
    goNext,
    goPrev,
    adjustSkillPoints,
    adjustCredits,
    generateRandomCharacter,
    quickSave,
    openSaveOptions,
    executeSave,
    handleImportDrop,
    renderHeader,
    renderFooter,
    renderUnsavedPrompt,
    renderAuthDialog,
  } = app;
  return (
    <div className="app">
      {renderHeader("Character Builder", undefined, true)}

      <nav className="steps">
        {visibleSteps.map((s, index) => (
          <button
            key={s.id}
            className={`step ${s.id === step ? "active" : ""}`}
            aria-current={s.id === step ? "step" : undefined}
            onClick={() => goToStep(s.id)}
          >
            <span className="step-index">{index + 1}</span>
            <span className="step-label">{s.label}</span>
            <span className="step-hint">{s.hint}</span>
          </button>
        ))}
      </nav>

      <section
        className="card cut-corner-padded builder-step-card"
        ref={stepCardRef}
        tabIndex={-1}
        aria-label={`Step: ${visibleSteps[currentStepIndex]?.label ?? ""}`}
      >
        {step === "origin" && <OriginStep app={app} />}

        {step === "archetype" && <ArchetypeStep app={app} />}

        {step === "feats" && <FeatsStep app={app} />}

        {step === "nanomancy" && <NanomancyStep app={app} />}

        {step === "skills" && <SkillsStep app={app} />}

        {step === "equipment" && <EquipmentStep app={app} />}

        {step === "review" && <ReviewStep app={app} />}
        <div className="steps-nav in-card">
          <button className="ghost" onClick={goPrev} disabled={currentStepIndex === 0}>
            Previous
          </button>
          <button
            className="primary"
            onClick={() => {
              if (currentStepIndex === visibleSteps.length - 1) {
                void quickSave();
                return;
              }
              goNext();
            }}
          >
            {currentStepIndex === visibleSteps.length - 1 ? "Save" : "Next"}
          </button>
        </div>
      </section>


      {renderFooter()}

      {randomWizardOpen ? (
        <Modal title="Random Character Wizard" onClose={() => setRandomWizardOpen(false)}>
          <p className="muted">
            Generate a full draft character from skill budget + learning focus.
          </p>
          <div className="grid two">
            <div>
              <label>Skill Points To Spend</label>
              <input aria-label="Skill Points To Spend"
                type="number"
                min={0}
                value={randomWizardSkillPoints}
                onChange={(event) => setRandomWizardSkillPoints(Math.max(0, Math.trunc(Number(event.target.value) || 0)))}
              />
            </div>
            <div>
              <label>Learning Focus</label>
              <select aria-label="Learning Focus"
                value={randomWizardFocus}
                onChange={(event) => setRandomWizardFocus(event.target.value as LearningFocus)}
              >
                <option value="combat">Combat</option>
                <option value="education">Education</option>
                <option value="vehicles">Vehicles</option>
              </select>
            </div>
          </div>
          <p className="muted">
            Focused skills receive most of the points. Inherent skills are also weighted by focus
            (for example, combat favors PHYS/REF, education favors MENT).
          </p>
          {randomWizardError ? <p className="error">{randomWizardError}</p> : null}
          <div className="inline wrap">
            <button className="ghost" onClick={() => setRandomWizardOpen(false)}>
              Cancel
            </button>
            <button className="primary" onClick={generateRandomCharacter}>
              Generate Character
            </button>
          </div>
        </Modal>
      ) : null}

      {saveMenuOpen ? (
        <Modal title="Save Character" onClose={() => setSaveMenuOpen(false)}>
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
              Save
            </button>
            <button className="ghost" onClick={() => void openSaveOptions("local")}>
              Save (LocalStorage)
            </button>
            <button className="ghost" onClick={() => downloadCharacter(sheet)}>
              Export Whisperspace Character JSON
            </button>
            <button
              className="ghost"
              disabled={!skillsData}
              onClick={() => {
                if (!skillsData) return;
                void openPrintPreview(sheet, derivedStats.speed);
                setSaveMenuOpen(false);
              }}
            >
              Preview Print PDF
            </button>
            <button
              className="ghost"
              disabled={!skillsData}
              onClick={() => {
                if (!skillsData) return;
                void exportCharacterPdf(sheet, skillsData, { speed: derivedStats.speed });
              }}
            >
              Export Print PDF
            </button>
          </div>
        </Modal>
      ) : null}

      {renderPrintPreviewModal()}

      {renderAuthDialog()}

      {saveOptionsOpen ? (
        <Modal title={saveTarget === "cloud" ? "Save" : "Save (LocalStorage)"} onClose={() => setSaveOptionsOpen(false)}>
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

      {catalogPreview ? (
        <Modal title={catalogPreview.title} onClose={() => setCatalogPreview(null)} cardClassName="preview-modal-card">
          {(() => {
            const nameRow = catalogPreview.rows.find((row) => row.label === "Name");
            const detailRows = catalogPreview.rows.filter((row) => row.label !== "Name");
            return (
              <>
                {nameRow ? (
                  <div className="preview-row preview-name-row">
                    <span className="muted">{nameRow.label}</span>
                    <strong>{nameRow.value}</strong>
                  </div>
                ) : null}
                <div className="preview-grid two-col">
                  {detailRows.map((row) => (
                    <div key={row.label} className="preview-row">
                      <span className="muted">{row.label}</span>
                      <strong>{row.value}</strong>
                    </div>
                  ))}
                </div>
              </>
            );
          })()}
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


      {renderUnsavedPrompt()}
    </div>
  );
}
