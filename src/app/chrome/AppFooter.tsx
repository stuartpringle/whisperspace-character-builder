import type { BuilderApp } from "../useBuilderApp";

/** Site footer with rules version and cache note. */
export function AppFooter({ app }: { app: BuilderApp }) {
  const {
    rulesVersion,
    rulesFetchedAt,
    rulesCacheNote,
  } = app;
  return (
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
}
