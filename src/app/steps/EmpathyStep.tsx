import { useMemo, useState, type ReactNode } from "react";
import { EMPATHIC_ABILITIES, EMPATHY_CHECK, empathPathKeyLabel, empathyCostLabel, type CustomEmpathicAbility } from "@whisperspace/sdk";
import { homebrewLabel, mergeHomebrewEmpathy, withoutMark } from "../../model/homebrew";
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

/** "DC 10 · Range Near · 1 action": an ability's key stats. */
const abilityMeta = (a: CustomEmpathicAbility) => `DC ${a.dc} · Range ${a.range} · ${empathyCostLabel(a)}`;

/**
 * Empathy: the abilities each Empath feat grants (official paths: all of the path's abilities),
 * plus homebrew abilities the character adds, per path (opt-in). A homebrew feat named
 * "Empath: <Path>" is a homebrew path; its abilities are all homebrew.
 */
export function EmpathyStep({ app }: { app: BuilderApp }) {
  const { empathPaths, sheet, updateSheet, homebrew } = app;
  const added = sheet.empathy?.abilities ?? [];
  const [adding, setAdding] = useState<Record<string, string>>({});
  // Homebrew abilities the user can use (own, lists), not yet on the character.
  const offered = useMemo(() => {
    const have = new Set(added.map((a) => a.id));
    return mergeHomebrewEmpathy(homebrew.items).filter((a) => a.homebrew && !have.has(a.id));
  }, [homebrew.items, added]);
  const setAbilities = (abilities: CustomEmpathicAbility[]) =>
    updateSheet((prev) => ({ ...prev, empathy: abilities.length ? { ...prev.empathy, abilities } : undefined }));
  const add = (path: string) => {
    const pick = offered.find((a) => a.id === (adding[path] || offered.find((o) => o.path === path)?.id));
    if (!pick) return;
    setAbilities([...added, withoutMark(pick)]);
    setAdding((prev) => ({ ...prev, [path]: "" }));
  };
  const remove = (id: string) => setAbilities(added.filter((a) => a.id !== id));
  // Abilities whose path the character no longer has (its feat was removed).
  const orphans = added.filter((a) => !empathPaths.includes(a.path));

  return (
    <div className="stack">
      <h3>Empathy</h3>
      <p className="muted">
        Empathy checks roll {EMPATHY_CHECK} against the ability&apos;s DC, and must target a living creature. Unwilling
        targets add their Composure rank to the DC; willing targets give +1 bonus die. Extreme success: the ability is
        Heightened. Extreme failure: +1 Stress.
      </p>
      {empathPaths.map((path) => {
        const official = EMPATHIC_ABILITIES.filter((a) => a.path === path);
        const own = added.filter((a) => a.path === path);
        const choices = offered.filter((a) => a.path === path);
        return (
          <section key={path} className="stack">
            <h4 style={{ margin: 0 }}>
              {empathPathKeyLabel(path)} <span className="muted">(Empath: {empathPathKeyLabel(path)}{official.length ? "" : ", homebrew path"})</span>
            </h4>
            {official.length ? (
              <AbilityList
                items={official.map((a) => ({ id: a.id, name: a.name, meta: abilityMeta(a), body: <AbilityText text={a.text} /> }))}
                empty="No abilities."
              />
            ) : null}
            {own.length ? (
              <AbilityList
                items={own.map((a) => ({ id: a.id, name: a.name, meta: `${abilityMeta(a)} · Homebrew`, body: <AbilityText text={a.text} /> }))}
                onRemove={remove}
                empty=""
              />
            ) : !official.length ? (
              <p className="muted">No abilities yet: add homebrew abilities for this path below, or make one on the Feats &amp; abilities page.</p>
            ) : null}
            {choices.length ? (
              <div className="inline wrap" style={{ alignItems: "center" }}>
                <select
                  aria-label={`Homebrew ${empathPathKeyLabel(path)} ability`}
                  value={adding[path] || choices[0].id}
                  onChange={(e) => setAdding((prev) => ({ ...prev, [path]: e.target.value }))}
                >
                  {choices.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({homebrewLabel(a.homebrew) ?? "Homebrew"})
                    </option>
                  ))}
                </select>
                <button type="button" className="ghost" onClick={() => add(path)}>
                  Add homebrew ability
                </button>
              </div>
            ) : null}
          </section>
        );
      })}
      {orphans.length ? (
        <section className="stack">
          <h4 style={{ margin: 0 }}>Without their path</h4>
          <p className="muted">These need their path&apos;s Empath feat, which this character doesn&apos;t have.</p>
          <AbilityList
            items={orphans.map((a) => ({ id: a.id, name: a.name, meta: `${empathPathKeyLabel(a.path)} · ${abilityMeta(a)}`, body: <AbilityText text={a.text} /> }))}
            onRemove={remove}
            empty=""
          />
        </section>
      ) : null}
    </div>
  );
}
