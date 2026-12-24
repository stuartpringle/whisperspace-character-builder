// The roll helper on a character's page: a Nanomancy or Empathy check, worked out and rolled. It's a dice tool:
// nothing on the character changes.
import { useId, useMemo, useState, type ReactNode } from "react";
import { inPtsdRange, nanomancyCostLabel, empathyCostLabel, rollCheckDice } from "@whisperspace/sdk";
import type { CharacterSheet } from "../model/character";
import { abilityChecksFor, describeCheck, penaltyFor, planCheck, type CheckMoment, type CheckResultText } from "../model/abilityChecks";
import { Section } from "../ui/Section";

const DICE = [[-2, "2 penalty dice"], [-1, "1 penalty die"], [0, "None"], [1, "1 bonus die"], [2, "2 bonus dice"]] as const;
const netLabel = (net: number) => { const n = Math.max(-2, Math.min(2, net)); return n === 0 ? "1d12" : `1d12 and ${Math.abs(n)} ${n > 0 ? "bonus" : "penalty"} ${Math.abs(n) === 1 ? "die" : "dice"}`; };

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}

function NumberField({ label, value, onChange, min = 0, max }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <Field label={label}>
      {(id) => <input id={id} type="number" value={value} min={min} max={max} onChange={(e) => onChange(Math.min(max ?? Infinity, Math.max(min, Math.trunc(Number(e.target.value) || 0))))} />}
    </Field>
  );
}

export function CheckRoller({ sheet }: { sheet: CharacterSheet }) {
  const checks = useMemo(() => abilityChecksFor(sheet), [sheet]);
  const [id, setId] = useState("");
  const check = checks.find((c) => c.id === id) ?? checks[0];
  const [at, setAt] = useState<CheckMoment>(() => ({ stress: sheet.stress?.current ?? 0, penalty: true, dice: 0, modifier: 0, actions: 1, nd: sheet.nanomancy?.preferredND ?? 2, fartherBands: 0, counterDc: 8, target: "unwilling", targetStress: 0, composure: 0 }));
  const [result, setResult] = useState<(CheckResultText & { dice: number[]; kept: number; dc: number; modifier: number }) | null>(null);
  if (!check) return null;
  const set = (change: Partial<CheckMoment>) => {
    setAt((prev) => ({ ...prev, ...change }));
    setResult(null);
  };
  const { actionMin, actionMax } = check.kind === "nanomancy" ? check.effect : check.ability;
  const now = { ...at, actions: Math.min(actionMax, Math.max(actionMin, at.actions)) };
  const plan = planCheck(sheet, check, now);
  const penalty = penaltyFor(sheet, at.stress);
  const roll = () => {
    const { dice, kept } = rollCheckDice(plan.netDice);
    setResult({ ...describeCheck(sheet, check, now, plan, kept), dice, kept, dc: plan.dc, modifier: plan.modifier });
  };
  const groups = [...new Set(checks.map((c) => c.group))];
  const usesTargetStress = check.kind === "empathy" && /target/i.test(check.ability.dc);
  return (
    <Section title="Roll a check" description="Nanomancy and Empathy, worked out for this character. Rolling here changes nothing on the sheet.">
      <div className="settings-fields">
        <Field label="Check">
          {(field) => (
            <select id={field} value={check.id} onChange={(e) => { setId(e.target.value); setResult(null); }}>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {checks.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </optgroup>
            ))}
          </select>
          )}
        </Field>
        <NumberField label="Your stress" value={at.stress} max={8} onChange={(stress) => set({ stress })} />
        {check.kind === "nanomancy" ? (
          <>
            <NumberField label="Nanite Density here" value={at.nd} max={4} onChange={(nd) => set({ nd })} />
            <NumberField label={`Range bands past ${check.effect.range}`} value={at.fartherBands} max={6} onChange={(fartherBands) => set({ fartherBands })} />
            {check.effect.dc === "counter" ? <NumberField label="The roll you're countering" value={at.counterDc} onChange={(counterDc) => set({ counterDc })} /> : null}
          </>
        ) : (
          <>
            <Field label="The target is">
              {(field) => (
                <select id={field} value={at.target} onChange={(e) => set({ target: e.target.value as CheckMoment["target"] })}>
                <option value="unwilling">Unwilling (raises the DC)</option>
                <option value="willing">Willing (+1 bonus die)</option>
                <option value="neither">Neither</option>
              </select>
              )}
            </Field>
            {at.target === "unwilling" ? <NumberField label="Their Composure rank" value={at.composure} max={12} onChange={(composure) => set({ composure })} /> : null}
            {usesTargetStress ? <NumberField label="Their stress" value={at.targetStress} max={8} onChange={(targetStress) => set({ targetStress })} /> : null}
          </>
        )}
        {actionMax > actionMin ? <NumberField label="Actions spent" value={now.actions} min={actionMin} max={actionMax} onChange={(actions) => set({ actions })} /> : null}
        <Field label="Other bonus or penalty dice">
          {(field) => (
            <select id={field} value={at.dice} onChange={(e) => set({ dice: Number(e.target.value) })}>
            {DICE.map(([n, label]) => <option key={n} value={n}>{label}</option>)}
          </select>
          )}
        </Field>
        <NumberField label="Other modifier" value={at.modifier} min={-20} max={20} onChange={(modifier) => set({ modifier })} />
      </div>
      {penalty ? (
        <label className="checkbox-row roll-penalty">
          <input type="checkbox" checked={at.penalty} onChange={(e) => set({ penalty: e.target.checked })} />
          <span>Stress Penalty {penalty} ({inPtsdRange(at.stress) ? "stress 6 or more: on every roll" : "on your first roll to use an action or reaction each round"})</span>
        </label>
      ) : null}
      <p className="muted">
        {netLabel(plan.netDice)} {plan.modifier < 0 ? "-" : "+"} {Math.abs(plan.modifier)} ({plan.parts.join(", ")}) against DC {plan.dc}
        {check.kind === "nanomancy" ? ` · ${nanomancyCostLabel(check.effect)}` : ` · ${empathyCostLabel(check.ability)}`}
        {inPtsdRange(at.stress) ? " · an extreme success needs 6 over the DC" : ""}
      </p>
      <button type="button" className="primary" onClick={roll}>🎲 Roll {check.name}</button>
      {result ? <CheckOutcomeView result={result} /> : null}
    </Section>
  );
}

function CheckOutcomeView({ result }: { result: CheckResultText & { dice: number[]; kept: number; dc: number; modifier: number } }) {
  return (
    <div className="roll-outcome" role="status">
      <p>
        <strong>{result.total} against DC {result.dc}: {result.label}</strong>{" "}
        <span className="muted">
          (rolled {result.dice.join(", ")}{result.dice.length > 1 ? `, counting ${result.kept}` : ""}, {result.modifier < 0 ? "-" : "+"}{Math.abs(result.modifier)})
        </span>
      </p>
      {result.notes.length ? <p>{result.notes.join(" ")}</p> : null}
      {result.good ? <p className="pre-wrap">{result.text}</p> : null}
    </div>
  );
}
