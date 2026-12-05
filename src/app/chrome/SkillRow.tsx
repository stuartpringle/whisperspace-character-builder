import { type SkillEntry } from "../../model/skills";
import { SkillPips } from "./SkillPips";
import type { BuilderApp } from "../useBuilderApp";

/** One skill: name, hint, info toggle (works on touch), pips and rank controls. */
export function SkillRow({ app, skill, hint, maxRank }: { app: BuilderApp; skill: SkillEntry; hint: string; maxRank: number }) {
  const {
    sheet,
    gameplaySkillDelta,
    setOpenSkillInfoId,
    updateSkillRank,
    displayedSkillRank,
    outOfSkillPoints,
    resolveSkillTooltip,
    openSkillInfoId,
    nudgeSkillRank,
  } = app;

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
          {<SkillPips app={app} rank={rank} />}
          <div className="skill-rank-controls">
            <button
              className="ghost"
              aria-label={`Lower ${skill.label}`}
              disabled={(sheet.skills?.[skill.id] ?? 0) <= 0}
              onClick={() => nudgeSkillRank(skill.id, -1, maxRank)}
            >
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
            <button
              className="ghost"
              aria-label={`Raise ${skill.label}`}
              disabled={outOfSkillPoints || (sheet.skills?.[skill.id] ?? 0) >= maxRank}
              title={outOfSkillPoints ? "No skill points left" : undefined}
              onClick={() => nudgeSkillRank(skill.id, 1, maxRank)}
            >
              +
            </button>
          </div>
        </div>
        {infoOpen ? <p className="muted skill-info-text">{tooltip || "No tooltip published for this skill yet."}</p> : null}
      </div>
    );
}
