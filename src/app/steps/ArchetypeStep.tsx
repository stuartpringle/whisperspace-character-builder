import type { BuilderApp } from "../useBuilderApp";

/** Archetype: intro text only (archetypes are not finished in the rules). */
export function ArchetypeStep({ app }: { app: BuilderApp }) {
  const {
    archetypeIntro,
  } = app;
  return (
    <div className="stack">
      {archetypeIntro ? <p className="muted">{archetypeIntro}</p> : null}
    </div>
  );
}
