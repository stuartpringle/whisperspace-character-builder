import type { AttributeKey } from "../../model/character";
import { fieldLabel, type NanomancyField } from "../../model/nanomancy";
import { ATTRIBUTE_LABELS, ATTRIBUTE_FULL_LABELS } from "../../model/labels";
import type { BuilderApp } from "../useBuilderApp";

/** Review: summary of the character before saving. */
export function ReviewStep({ app }: { app: BuilderApp }) {
  const {
    sheet,
    nanomancyUnlocked,
    derivedStats,
    derivedReady,
    skillLabelById,
    updateSheet,
    learningFocusLabel,
    reviewSkillSpent,
    reviewSkillRemaining,
    reviewBackgroundTag,
    armourCollection,
    activeArmour,
    reviewLoadoutCount,
    gearTotals,
  } = app;
  return (
    <div className="stack review-layout">
      <div className="review-hero">
        <h2>{sheet.name || "Unnamed Character"}</h2>
        <p className="muted">{sheet.motivation || "Motivation missing"}</p>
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

      <div className="review-grid">
        <section className="review-card">
          <h3>Attributes</h3>
          <ul className="review-list">
            {Object.entries(ATTRIBUTE_LABELS).map(([key, short]) => (
              <li key={key}>
                <span>{ATTRIBUTE_FULL_LABELS[key as AttributeKey]}</span>
                <strong>{sheet.attributes[key as AttributeKey]}</strong>
              </li>
            ))}
          </ul>
        </section>

        <section className="review-card">
          <h3>Skills</h3>
          <ul className="review-list">
            {Object.keys(sheet.skills ?? {}).length ? (
              Object.entries(sheet.skills ?? {})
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
            {(sheet.weapons ?? []).map((weapon, idx) => (
              <li key={`weapon-${weapon.id ?? idx}`}>
                <span>{weapon.name || "Unnamed Weapon"}</span>
                <strong>Weapon</strong>
              </li>
            ))}
            {armourCollection.map((armor, idx) => (
              <li key={`armour-${armor.id ?? idx}`}>
                <span>{armor.name || "Armour"}</span>
                <strong>{activeArmour?.id === armor.id ? "Armour (Equipped)" : "Armour"}</strong>
              </li>
            ))}
            {(sheet.inventory ?? []).map((gear, idx) => (
              <li key={gear.id ?? String(idx)}>
                <span>{gear.name || "Unnamed Item"}</span>
                <strong>{gear.type}</strong>
              </li>
            ))}
            {(sheet.weapons ?? []).length === 0 && armourCollection.length === 0 && (sheet.inventory ?? []).length === 0 ? (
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
              <strong>{sheet.stress?.current ?? 0}</strong>
            </li>
            <li>
              <span>Wounds (Light)</span>
              <strong>{sheet.wounds?.light ?? 0}</strong>
            </li>
            <li>
              <span>Wounds (Moderate)</span>
              <strong>{sheet.wounds?.moderate ?? 0}</strong>
            </li>
            <li>
              <span>Wounds (Heavy)</span>
              <strong>{sheet.wounds?.heavy ?? 0}</strong>
            </li>
          </ul>
        </section>

        <section className="review-card">
          <h3>Nanomancy</h3>
          <ul className="review-list">
            <li>
              <span>Feat</span>
              <strong>{nanomancyUnlocked ? "Unlocked" : "Not learned"}</strong>
            </li>
            <li>
              <span>Primary Field</span>
              <strong>
                {sheet.nanomancy?.primaryField
                  ? fieldLabel(sheet.nanomancy.primaryField as NanomancyField)
                  : "-"}
              </strong>
            </li>
            <li>
              <span>Preferred ND</span>
              <strong>{sheet.nanomancy?.preferredND ?? "-"}</strong>
            </li>
            <li>
              <span>Known Effects</span>
              <strong>{(sheet.nanomancy?.knownEffects ?? []).length + (sheet.nanomancy?.customEffects ?? []).length}</strong>
            </li>
          </ul>
        </section>
      </div>

      <div className="review-card">
        <h3>Notes</h3>
        <textarea
          value={sheet.notes}
          onChange={(e) => updateSheet({ ...sheet, notes: e.target.value })}
        />
      </div>
    </div>
  );
}
