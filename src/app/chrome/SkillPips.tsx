import { MAX_RANK_INHERENT } from "../../model/skills";
import type { BuilderApp } from "../useBuilderApp";

/** Rank pips for a skill. */
export function SkillPips({ app, rank }: { app: BuilderApp; rank: number }) {

    const max = MAX_RANK_INHERENT;
    const clamped = Math.max(0, Math.min(max, rank));
    return (
      <div className="skill-pips" aria-label={`Skill rank ${clamped} of ${max}`}>
        {Array.from({ length: max }).map((_, idx) => (
          <span key={idx} className={`skill-pip ${idx < clamped ? "filled" : ""}`} />
        ))}
      </div>
    );
}
