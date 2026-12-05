import { useDocumentTitle } from "../../ui/useDocumentTitle";
import { PrintPreviewModal } from "../chrome/PrintPreviewModal";
import { AppHeader } from "../chrome/AppHeader";
import { AppFooter } from "../chrome/AppFooter";
import { Modal } from "../../ui/Modal";
import type { AttributeKey } from "../../model/character";
import { downloadCharacter, exportCharacterPdf } from "../../storage/transfer";
import { deriveCharacterStats } from "../../platform/derive";
import { fieldLabel, hasNanomancyFeat, type NanomancyField } from "../../model/nanomancy";
import { ATTRIBUTE_FULL_LABELS } from "../../model/labels";
import { activeArmour, armourList } from "../../model/armour";
import type { BuilderApp } from "../useBuilderApp";

/** The public/owner view of one saved character (/character/:id). */
export function ViewPage({ app }: { app: BuilderApp }) {
  const {
    platformClient,
    skillsData,
    derivedStats,
    viewSheet,
    viewError,
    viewExportOpen,
    setViewExportOpen,
    openPrintPreview,
    skillLabelById,
    isWeaponEquipped,
  } = app;
  const viewName = viewSheet?.name || "Character View";
  useDocumentTitle(viewName);
  const viewFocus = viewSheet?.learningFocus
    ? `${viewSheet.learningFocus.charAt(0).toUpperCase()}${viewSheet.learningFocus.slice(1)}`
    : "Combat";
  const viewUpdated = viewSheet?.updatedAt ? new Date(viewSheet.updatedAt).toLocaleString() : "Unknown";
  const viewSubtitle = viewSheet
    ? `${viewFocus} Focus • Updated ${viewUpdated} • ${viewSheet.motivation || "Motivation missing"}`
    : undefined;
  const viewArmours = viewSheet ? armourList(viewSheet) : [];
  const viewEquippedArmour = viewSheet ? activeArmour(viewSheet) : undefined;
  const equippedProtection =
    (viewEquippedArmour?.durability?.current ?? 0) <= 0
      ? 0
      : Number(viewEquippedArmour?.protection ?? 0) || 0;

  return (
    <div className="app">
      {<AppHeader app={app} title={viewName} subtitle={viewSubtitle} />}
      {viewError ? <p className="error">{viewError}</p> : null}
      <section className="card cut-corner-padded">
        {viewSheet ? (
          <div className="stack review-layout">
            <div className="review-hero">
              <h2>{viewSheet.name || "Unnamed Character"}</h2>
              <p className="muted">{viewSheet.motivation || "Motivation missing"}</p>
              <div className="review-hero-meta">
                <span className="review-tag">
                  Focus: {(() => {
                    const focus = viewSheet.learningFocus ?? "combat";
                    return focus.charAt(0).toUpperCase() + focus.slice(1);
                  })()}
                </span>
                <span className="review-tag">
                  Updated: {viewSheet.updatedAt ? new Date(viewSheet.updatedAt).toLocaleString() : "Unknown"}
                </span>
              </div>
              <div className="row" style={{ gap: "0.75rem", marginTop: "0.75rem", flexWrap: "wrap" }}>
                <button className="ghost" onClick={() => setViewExportOpen(true)}>
                  Export Character
                </button>
              </div>
            </div>

            <div className="review-metrics">
              <div className="review-pill">
                <span>Credits</span>
                <strong>{viewSheet.credits ?? 0}</strong>
              </div>
              <div className="review-pill">
                <span>Cool Under Fire</span>
                <strong>{viewSheet.stress?.cuf ?? 0}</strong>
              </div>
              <div className="review-pill">
                <span>Stress</span>
                <strong>{viewSheet.stress?.current ?? 0}</strong>
              </div>
              <div className="review-pill">
                <span>Weapons</span>
                <strong>{(viewSheet.weapons ?? []).length}</strong>
              </div>
              <div className="review-pill">
                <span>Protection</span>
                <strong>{equippedProtection}</strong>
              </div>
              <div className="review-pill">
                <span>Items</span>
                <strong>{(viewSheet.inventory ?? []).length}</strong>
              </div>
            </div>

            <div className="review-grid">
              <section className="review-card">
                <h3>Attributes</h3>
                <ul className="review-list">
                  {Object.entries(viewSheet.attributes).map(([key, value]) => (
                    <li key={key}>
                      <span>{ATTRIBUTE_FULL_LABELS[key as AttributeKey]}</span>
                      <strong>{value}</strong>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="review-card">
                <h3>Skills</h3>
                <ul className="review-list">
                  {Object.keys(viewSheet.skills ?? {}).length ? (
                    Object.entries(viewSheet.skills ?? {})
                      .sort((a, b) => a[0].localeCompare(b[0]))
                      .map(([key, rank]) => (
                        <li key={key}>
                          <span>{skillLabelById[key] ?? key}</span>
                          <strong>{rank}</strong>
                        </li>
                      ))
                  ) : (
                    <li>
                      <span>None</span>
                    </li>
                  )}
                </ul>
              </section>

              <section className="review-card">
                <h3>Equipment</h3>
                <ul className="review-list">
                  {viewArmours.map((armor, idx) => (
                    <li key={`view-armour-${armor.id ?? idx}`}>
                      <span>{armor.name || "Armour"}</span>
                      <strong>{viewEquippedArmour?.id === armor.id ? "Protection (Equipped)" : "Protection"}</strong>
                    </li>
                  ))}
                  {(viewSheet.weapons ?? []).map((weapon, idx) => (
                    <li key={`view-weapon-eq-${weapon.id ?? idx}`}>
                      <span>{weapon.name || "Unnamed Weapon"}</span>
                      <strong>{isWeaponEquipped(weapon) ? "Weapon (Equipped)" : "Weapon"}</strong>
                    </li>
                  ))}
                  {(viewSheet.inventory ?? []).map((gear, idx) => (
                    <li key={gear.id ?? String(idx)}>
                      <span>{gear.name || "Unnamed Item"}</span>
                      <strong>{gear.type}</strong>
                    </li>
                  ))}
                  {viewArmours.length === 0 &&
                  (viewSheet.weapons ?? []).length === 0 &&
                  (viewSheet.inventory ?? []).length === 0 ? (
                    <li>
                      <span>None</span>
                    </li>
                  ) : null}
                </ul>
              </section>

              <section className="review-card">
                <h3>Health</h3>
                <ul className="review-list">
                  <li>
                    <span>Stress (Current)</span>
                    <strong>{viewSheet.stress?.current ?? 0}</strong>
                  </li>
                  <li>
                    <span>Wounds (Light)</span>
                    <strong>{viewSheet.wounds?.light ?? 0}</strong>
                  </li>
                  <li>
                    <span>Wounds (Moderate)</span>
                    <strong>{viewSheet.wounds?.moderate ?? 0}</strong>
                  </li>
                  <li>
                    <span>Wounds (Heavy)</span>
                    <strong>{viewSheet.wounds?.heavy ?? 0}</strong>
                  </li>
                </ul>
              </section>

              <section className="review-card">
                <h3>Nanomancy</h3>
                <ul className="review-list">
                  <li>
                    <span>Feat</span>
                    <strong>{hasNanomancyFeat(viewSheet) ? "Unlocked" : "Not learned"}</strong>
                  </li>
                  <li>
                    <span>Primary Field</span>
                    <strong>
                      {viewSheet.nanomancy?.primaryField
                        ? fieldLabel(viewSheet.nanomancy.primaryField as NanomancyField)
                        : "-"}
                    </strong>
                  </li>
                  <li>
                    <span>Preferred ND</span>
                    <strong>{viewSheet.nanomancy?.preferredND ?? "-"}</strong>
                  </li>
                  <li>
                    <span>Known Effects</span>
                    <strong>{(viewSheet.nanomancy?.knownEffects ?? []).length}</strong>
                  </li>
                </ul>
              </section>
            </div>

            {viewSheet.background ? (
              <section className="review-card">
                <h3>Background</h3>
                <p className="muted">{viewSheet.background}</p>
              </section>
            ) : null}

            {viewSheet.notes ? (
              <section className="review-card">
                <h3>Notes</h3>
                <p className="muted">{viewSheet.notes}</p>
              </section>
            ) : null}
          </div>
        ) : (
          <p className="muted">Loading character...</p>
        )}
      </section>
      {viewExportOpen && viewSheet ? (
        <Modal title="Export Character" onClose={() => setViewExportOpen(false)}>
          <div className="stack">
            <button
              className="ghost"
              onClick={() => {
                downloadCharacter(viewSheet);
                setViewExportOpen(false);
              }}
            >
              Export Whisperspace Character JSON
            </button>
            <button
              className="ghost"
              disabled={!skillsData}
              onClick={async () => {
                if (!skillsData) return;
                await openPrintPreview(viewSheet, derivedStats.speed);
                setViewExportOpen(false);
              }}
            >
              Preview Print PDF
            </button>
            <button
              className="ghost"
              disabled={!skillsData}
              onClick={async () => {
                if (!skillsData) return;
                let speed = 0;
                try {
                  const derived = await deriveCharacterStats(platformClient, viewSheet, skillsData, derivedStats);
                  speed = derived.speed;
                } catch {
                  speed = derivedStats.speed;
                }
                void exportCharacterPdf(viewSheet, skillsData, { speed });
                setViewExportOpen(false);
              }}
            >
              Export Print PDF
            </button>
          </div>
        </Modal>
      ) : null}
      {<PrintPreviewModal app={app} />}
      {<AppFooter app={app} />}
    </div>
  );
}
