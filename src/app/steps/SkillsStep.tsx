import { SkillIcon } from "../chrome/SkillIcon";
import { SkillRow } from "../chrome/SkillRow";
import type { AttributeKey } from "../../model/character";
import { MAX_RANK_INHERENT, MAX_RANK_OFF_FOCUS, MAX_RANK_ON_FOCUS, type LearningFocus, type SkillEntry } from "../../model/skills";
import { ATTRIBUTE_FULL_LABELS, ATTRIBUTE_GROUP_META, FOCUS_META } from "../../model/labels";
import type { BuilderApp } from "../useBuilderApp";
import { LoadError } from "../../ui/LoadError";

/** Skills: learning focus and skill ranks. */
export function SkillsStep({ app }: { app: BuilderApp }) {
  const {
    sheet,
    skillsData,
    skillsStatus,
    skillsError,
    skillSearch,
    setSkillSearch,
    derivedStats,
    derivedReady,
    setSkillPointsModalOpen,
    setSkillPointsAdjustError,
    skillGroupsCollapsed,
    skillValidation,
    inherentSkillGroups,
    updateSheet,
    learningFocus,
    toggleSkillGroup,
  } = app;
  return (
    <div className="stack">
      <h3>Attributes</h3>
      <div className="metric-cards">
        {Object.entries(ATTRIBUTE_FULL_LABELS).map(([key, label]) => (
          <div key={key} className="metric-card">
            <span className="metric-label">{label}</span>
            <strong className="metric-value">{sheet.attributes[key as AttributeKey]}</strong>
          </div>
        ))}
      </div>
      <div className="metric-cards">
        <div className="metric-card">
          <span className="metric-label">Cool Under Fire</span>
          <strong className="metric-value">{sheet.stress?.cuf ?? 0}</strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">Speed</span>
          <strong className="metric-value">{derivedReady ? derivedStats.speed : "…"}</strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">Carrying Capacity</span>
          <strong className="metric-value">{derivedReady ? derivedStats.capacity : "…"}</strong>
        </div>
      </div>
      <h3>Skills</h3>
      {skillsStatus === "loading" ? (
        <p className="muted">Loading skills from the Rules API…</p>
      ) : null}
      {skillsStatus === "error" ? <LoadError message={skillsError || "Couldn't load the skills."} onRetry={app.retryRulesData} /> : null}
      {skillsStatus === "ready" && skillsData ? (
        <>
          <div className="skill-points-panel">
            <h4>Skill Points</h4>
            <div className="skill-budget">
              <label>Budget</label>
              <div className="budget-line inline wrap">
                <span><strong>Remaining: {skillValidation?.remaining ?? "-"}</strong></span>
                <span>Total: {sheet.skillPoints ?? 0}</span>
                <span>Spent: {skillValidation?.spent ?? "-"}</span>
                <button
                  className="ghost"
                  onClick={() => {
                    setSkillPointsAdjustError("");
                    setSkillPointsModalOpen(true);
                  }}
                >
                  Add / Remove
                </button>
              </div>
              {skillValidation ? (
                skillValidation.valid ? (
                  <span className="muted">Within limits</span>
                ) : (
                  <span className="error">Invalid allocation</span>
                )
              ) : (
                <span className="muted">Checking...</span>
              )}
            </div>
          </div>
          <div className="grid two">
            <div>
              <label>Learning Focus</label>
              <select aria-label="Learning Focus"
                value={learningFocus}
                onChange={(e) =>
                  updateSheet({
                    ...sheet,
                    learningFocus: e.target.value as LearningFocus,
                  })
                }
              >
                <option value="combat">Combat</option>
                <option value="education">Education</option>
                <option value="vehicles">Vehicles</option>
              </select>
            </div>
            <div>
              <label>Search Skills</label>
              <input aria-label="Search Skills"
                value={skillSearch}
                onChange={(e) => setSkillSearch(e.target.value)}
                placeholder="Search by name"
              />
            </div>
          </div>

          {skillValidation?.errors?.length ? (
            <div className="validation">
              <p className="error">Skill errors:</p>
              <ul>
                {skillValidation.errors.map((err, idx) => (
                  <li key={`${err}-${idx}`}>{err}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {skillValidation?.warnings?.length ? (
            <div className="validation">
              <p className="muted">Skill warnings:</p>
              <ul>
                {skillValidation.warnings.map((warn, idx) => (
                  <li key={`${warn}-${idx}`}>{warn}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="skills-section">
            <h3>Inherent Skills</h3>
            {(Object.keys(inherentSkillGroups) as AttributeKey[]).map((attrKey) => {
              const groupKey = `inherent-${attrKey}`;
              const filtered = inherentSkillGroups[attrKey].filter((skill) => {
                const q = skillSearch.trim().toLowerCase();
                if (!q) return true;
                return skill.label.toLowerCase().includes(q);
              });
              if (!filtered.length) return null;
              return (
                <div key={groupKey} className="skills-subsection">
                  <button className="skill-group-header" onClick={() => toggleSkillGroup(groupKey)}>
                    <span className="skill-group-title">
                      <span className={`skill-icon skill-icon-${attrKey}`}>
                        {<SkillIcon group={attrKey} />}
                      </span>
                      {ATTRIBUTE_GROUP_META[attrKey].title}
                    </span>
                    <span className="muted">{skillGroupsCollapsed[groupKey] ? "▸" : "▾"}</span>
                  </button>
                  {skillGroupsCollapsed[groupKey] ? null : (
                    <div className="skills-table">
                      {filtered.map((skill) => <SkillRow key={skill.id} app={app} skill={skill} hint={ATTRIBUTE_GROUP_META[attrKey].short} maxRank={MAX_RANK_INHERENT} />)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="skills-section">
            <h3>Learning Focus Skills</h3>
            {(Object.entries(skillsData.learned) as Array<[LearningFocus, SkillEntry[]]>).map(
              ([focus, list]) => {
                const maxRank = focus === learningFocus ? MAX_RANK_ON_FOCUS : MAX_RANK_OFF_FOCUS;
                const groupKey = `focus-${focus}`;
                const filtered = list.filter((skill) => {
                  const q = skillSearch.trim().toLowerCase();
                  if (!q) return true;
                  return skill.label.toLowerCase().includes(q);
                });
                if (!filtered.length) return null;
                return (
                  <div key={focus} className="skills-subsection">
                    <button className="skill-group-header" onClick={() => toggleSkillGroup(groupKey)}>
                      <span className="skill-group-title">
                        <span className={`skill-icon skill-icon-${focus}`}>{<SkillIcon group={focus} />}</span>
                        {FOCUS_META[focus].title}
                        {focus === learningFocus ? " (Selected Focus)" : ""}
                      </span>
                      <span className="muted">{skillGroupsCollapsed[groupKey] ? "▸" : "▾"}</span>
                    </button>
                    {skillGroupsCollapsed[groupKey] ? null : (
                      <div className="skills-table">
                        {filtered.map((skill) => <SkillRow key={skill.id} app={app} skill={skill} hint={focus.charAt(0).toUpperCase() + focus.slice(1)} maxRank={maxRank} />)}
                      </div>
                    )}
                  </div>
                );
              }
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
