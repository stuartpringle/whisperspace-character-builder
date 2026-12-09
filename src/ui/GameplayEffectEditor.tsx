import { useState } from "react";

// Gameplay-effect tags on gear and feats, like "athletics+1" or "phys-1": shown as chips,
// with an inline editor to add one. Used by weapons, armour and inventory rows.

export type GameplayCategory = "attribute" | "inherent_skill" | "learning_focus_skill" | "other";
export type GameplayTarget = { key: string; label: string };
export type GameplayTargets = Record<GameplayCategory, GameplayTarget[]>;

const CATEGORY_LABELS: Record<GameplayCategory, string> = {
  attribute: "Attribute",
  inherent_skill: "Inherent Skill",
  learning_focus_skill: "Learning Focus Skill",
  other: "Other",
};
const MAX_AMOUNT = 5;

export const toGameplayEffect = (target: string, amount: number) => `${target}${amount >= 0 ? "+" : ""}${amount}`;

export function parseGameplayEffect(effect: string): { target: string; amount: number } {
  const match = effect.trim().match(/^([a-z0-9_]+)\s*([+-]\d+)$/i);
  if (!match) return { target: effect, amount: 0 };
  return { target: match[1], amount: Number(match[2]) || 0 };
}

type Props = {
  effects: string[] | undefined;
  onChange: (next: string[]) => void;
  targets: GameplayTargets;
  labelFor: (target: string) => string;
};

export function GameplayEffectEditor({ effects, onChange, targets, labelFor }: Props) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<GameplayCategory>("attribute");
  const [target, setTarget] = useState("");
  const [amount, setAmount] = useState(0);
  const list = effects ?? [];
  const options = targets[category];
  const selectedTarget = options.some((o) => o.key === target) ? target : options[0]?.key ?? "";

  const close = () => {
    setOpen(false);
    setAmount(0);
  };

  return (
    <div className="gameplay-block">
      {list.length > 0 ? (
        <div className="gameplay-tags">
          {list.map((effect, index) => {
            const parsed = parseGameplayEffect(effect);
            const tone = parsed.amount < 0 ? "penalty" : parsed.amount > 0 ? "bonus" : "neutral";
            const text = `${labelFor(parsed.target)} ${parsed.amount >= 0 ? `+${parsed.amount}` : parsed.amount}`;
            return (
              <span key={`${effect}-${index}`} className={`gameplay-tag ${tone}`}>
                {text}
                <button type="button"
                  data-no-expand="true"
                  className="gameplay-tag-remove"
                  onClick={() => onChange(list.filter((_, i) => i !== index))}
                  aria-label={`Remove ${text}`}
                >
                  x
                </button>
              </span>
            );
          })}
        </div>
      ) : null}
      {open ? (
        <div className="gameplay-editor">
          <select
            aria-label="Effect type"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as GameplayCategory);
              setTarget("");
            }}
          >
            {(Object.keys(CATEGORY_LABELS) as GameplayCategory[]).map((key) => (
              <option key={key} value={key}>
                {CATEGORY_LABELS[key]}
              </option>
            ))}
          </select>
          <select aria-label="Affects" value={selectedTarget} onChange={(e) => setTarget(e.target.value)}>
            {options.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
          <div className="skill-rank-controls">
            <button type="button" className="ghost" aria-label="Decrease amount" onClick={() => setAmount((a) => Math.max(-MAX_AMOUNT, a - 1))}>
              -
            </button>
            <input type="number" aria-label="Amount" min={-MAX_AMOUNT} max={MAX_AMOUNT} value={amount} readOnly />
            <button type="button" className="ghost" aria-label="Increase amount" onClick={() => setAmount((a) => Math.min(MAX_AMOUNT, a + 1))}>
              +
            </button>
          </div>
          <button type="button"
            className="ghost"
            disabled={!selectedTarget}
            onClick={() => {
              onChange([...list, toGameplayEffect(selectedTarget, amount)]);
              close();
            }}
          >
            Add
          </button>
          <button type="button" className="ghost" onClick={close}>
            Cancel
          </button>
        </div>
      ) : null}
      <button type="button" className="ghost" onClick={() => setOpen(true)}>
        Add Gameplay Effect
      </button>
    </div>
  );
}
