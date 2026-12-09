// A multi-step form's steps: one row of numbered steps (earlier ones shaded as done), and a
// "Step" dropdown in its place on phones. Used by the character builder and the NPC editor.

export type StepperStep<Id extends string | number> = {
  id: Id;
  label: string;
  /** Tooltip, e.g. what the step covers. */
  hint?: string;
  /** Shown as a "!" badge, and "(needs attention)" in the dropdown. */
  issue?: string;
};

type Props<Id extends string | number> = {
  steps: Array<StepperStep<Id>>;
  current: Id;
  onSelect: (id: Id) => void;
  ariaLabel: string;
  className?: string;
};

export function Stepper<Id extends string | number>({ steps, current, onSelect, ariaLabel, className }: Props<Id>) {
  const currentIndex = steps.findIndex((s) => s.id === current);
  const extra = className ? ` ${className}` : "";
  return (
    <>
      <nav className={`stepper${extra}`} aria-label={ariaLabel}>
        <ol>
          {steps.map((s, index) => (
            <li key={String(s.id)}>
              <button
                type="button"
                className={`stepper-step${s.id === current ? " active" : ""}${index < currentIndex ? " done" : ""}`}
                aria-current={s.id === current ? "step" : undefined}
                title={s.hint}
                onClick={() => onSelect(s.id)}
              >
                <span className="stepper-num">{index + 1}</span>
                <span className="stepper-label">{s.label}</span>
                {s.issue ? (
                  <span className="step-issue" title={s.issue} aria-label={`Needs attention: ${s.issue}`}>
                    !
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <label className={`stepper-select${extra}`}>
        <span>Step</span>
        <select
          value={currentIndex}
          onChange={(e) => {
            const picked = steps[Number(e.target.value)];
            if (picked) onSelect(picked.id);
          }}
        >
          {steps.map((s, index) => (
            <option key={String(s.id)} value={index}>
              {index + 1}. {s.label}
              {s.issue ? " (needs attention)" : ""}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
