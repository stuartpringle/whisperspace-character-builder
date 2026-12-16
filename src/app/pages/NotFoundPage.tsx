import { useDocumentTitle } from "../../ui/useDocumentTitle";
import { PageShell } from "../chrome/PageShell";
import { PageHeader } from "../../ui/PageHeader";
import { Section } from "../../ui/Section";
import type { BuilderApp } from "../useBuilderApp";

// Any address the builder has no page for (instead of quietly showing the builder there).

export function NotFoundPage({ app }: { app: BuilderApp }) {
  const { navigate } = app;
  useDocumentTitle("Page not found");
  const link = (href: string, label: string) => (
    <a href={href} onClick={(e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); navigate(href); } }}>{label}</a>
  );
  return (
    <PageShell app={app}>
      <PageHeader title="Page not found" />
      <Section title="There's nothing at this address">
        <p>
          The link may be mistyped or out of date. Try {link("/", "the character builder")} or {link("/characters", "My Characters")}.
        </p>
      </Section>
    </PageShell>
  );
}
