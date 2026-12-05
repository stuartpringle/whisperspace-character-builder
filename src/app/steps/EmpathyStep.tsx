import type { ReactNode } from "react";
import { EMPATHIC_ABILITIES, EMPATHY_CHECK, empathFeatName, empathPathLabel, empathyCostLabel } from "@whisperspace/sdk";
import { AbilityList } from "../../ui/AbilityList";
import type { BuilderApp } from "../useBuilderApp";

/** Rules text with "• " lines as a list. */
function AbilityText({ text }: { text: string }) {
  const lines = text.split("\n");
  const out: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length) out.push(<ul key={`l${out.length}`}>{bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>);
    bullets = [];
  };
  for (const line of lines) {
    if (line.startsWith("• ")) bullets.push(line.slice(2));
    else {
      flush();
      out.push(<p key={`p${out.length}`}>{line}</p>);
    }
  }
  flush();
  return <>{out}</>;
}

/** Empathy: the abilities each Empath feat grants (shown once an Empath feat is taken). */
export function EmpathyStep({ app }: { app: BuilderApp }) {
  const { empathPaths } = app;
  return (
    <div className="stack">
      <h3>Empathy</h3>
      <p className="muted">
        Empathy checks roll {EMPATHY_CHECK} against the ability&apos;s DC, and must target a living creature. Unwilling
        targets add their Composure rank to the DC; willing targets give +1 bonus die. Extreme success: the ability is
        Heightened. Extreme failure: +1 Stress.
      </p>
      {empathPaths.map((path) => (
        <section key={path} className="stack">
          <h4 style={{ margin: 0 }}>
            {empathPathLabel(path)} <span className="muted">({empathFeatName(path)})</span>
          </h4>
          <AbilityList
            items={EMPATHIC_ABILITIES.filter((a) => a.path === path).map((a) => ({
              id: a.id,
              name: a.name,
              meta: `DC ${a.dc} · Range ${a.range} · ${empathyCostLabel(a)}`,
              body: <AbilityText text={a.text} />,
            }))}
            empty="No abilities."
          />
        </section>
      ))}
    </div>
  );
}
