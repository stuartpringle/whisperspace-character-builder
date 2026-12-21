import type { BuilderApp } from "../useBuilderApp";
import { CharacterSummaryCards } from "../CharacterSummary";

/** Review: summary of the character before saving. */
export function ReviewStep({ app }: { app: BuilderApp }) {
  const {
    sheet,
    derivedStats,
    derivedReady,
    skillLabelById,
    updateSheet,
    learningFocusLabel,
    reviewSkillSpent,
    reviewSkillRemaining,
    reviewBackgroundTag,
    reviewLoadoutCount,
    gearTotals,
  } = app;
  return (
    <div className="stack review-layout">
      <div className="review-hero">
        <h2>{sheet.name || "Unnamed Character"}</h2>
        <p className="muted">{sheet.motivation || "No motivation yet (Origin step)"}</p>
        <div className="review-hero-meta">
          <span className="review-tag">Background: {reviewBackgroundTag}</span>
          <span className="review-tag">Focus: {learningFocusLabel}</span>
          <span className="review-tag">Loadout: {reviewLoadoutCount} entries</span>
        </div>
      </div>

      <div className="review-metrics">
        <div className="review-pill">
          <span>Credits</span>
          <strong>{sheet.credits ?? 0}</strong>
        </div>
        <div className="review-pill">
          <span>Total Bulk</span>
          <strong>{gearTotals.bulk}</strong>
        </div>
        <div className="review-pill">
          <span>CUF</span>
          <strong>{sheet.stress?.cuf ?? 0}</strong>
        </div>
        <div className="review-pill">
          <span>Speed</span>
          <strong>{derivedReady ? derivedStats.speed : "…"}</strong>
        </div>
        <div className="review-pill">
          <span>Capacity</span>
          <strong>{derivedReady ? derivedStats.capacity : "…"}</strong>
        </div>
        <div className="review-pill">
          <span>Skill Remaining</span>
          <strong>{reviewSkillRemaining}</strong>
        </div>
        <div className="review-pill">
          <span>Skill Spent</span>
          <strong>{reviewSkillSpent}</strong>
        </div>
      </div>

      <CharacterSummaryCards sheet={sheet} skillLabelById={skillLabelById} />

      <div className="review-card">
        <h3 id="review-notes">Notes</h3>
        <textarea
          aria-labelledby="review-notes"
          value={sheet.notes}
          onChange={(e) => updateSheet({ ...sheet, notes: e.target.value })}
        />
      </div>
    </div>
  );
}
