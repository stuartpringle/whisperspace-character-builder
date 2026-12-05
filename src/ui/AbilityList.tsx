import { useState, type ReactNode } from "react";

export type AbilityListItem = {
  id: string;
  name: string;
  /** One line of key stats (DC, range, cost) shown next to the name. */
  meta: string;
  /** The rules text, shown when the row is opened. */
  body: ReactNode;
};

/** Expandable list of abilities (nanomantic effects, empathic abilities) with their rules text. */
export function AbilityList({ items, onRemove, empty }: { items: AbilityListItem[]; onRemove?: (id: string) => void; empty: string }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (!items.length) return <p className="muted">{empty}</p>;
  return (
    <ul className="ability-list">
      {items.map((item) => {
        const expanded = !!open[item.id];
        return (
          <li key={item.id} className="reset-block">
            <div className="ability-list-head">
              <button
                className="ability-list-name"
                aria-expanded={expanded}
                onClick={() => setOpen((prev) => ({ ...prev, [item.id]: !expanded }))}
              >
                <strong>{item.name}</strong>
                <span className="muted">{item.meta}</span>
              </button>
              {onRemove ? (
                <button className="ghost danger" onClick={() => onRemove(item.id)} aria-label={`Remove ${item.name}`}>
                  Remove
                </button>
              ) : null}
            </div>
            {expanded ? <div className="ability-list-body">{item.body}</div> : null}
          </li>
        );
      })}
    </ul>
  );
}
