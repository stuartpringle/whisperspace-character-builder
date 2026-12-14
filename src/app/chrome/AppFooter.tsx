import type { BuilderApp } from "../useBuilderApp";

/** The shared Whisperspace footer (shared-ui <ws-footer>), with the builder's rules version and
 *  cache note as its small print. */
export function AppFooter({ app }: { app: BuilderApp }) {
  const { rulesVersion, rulesFetchedAt, rulesCacheNote } = app;
  return (
    <ws-footer site="builder">
      <div slot="meta" className="footer-info">
        {rulesCacheNote ? <span>{rulesCacheNote}</span> : null}
        {rulesVersion || rulesFetchedAt ? (
          <span>
            {rulesVersion ? `Rules version: ${rulesVersion}` : "Rules version: unknown"}
            {rulesFetchedAt ? ` · Cached: ${new Date(rulesFetchedAt).toLocaleString()}` : ""}
          </span>
        ) : null}
      </div>
    </ws-footer>
  );
}
