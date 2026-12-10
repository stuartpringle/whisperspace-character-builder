import { useMemo } from "react";
import { lootTableChances, type LootTableRow } from "@whisperspace/sdk";
import { lootItemKey, type LootItemOption } from "./lootTableItems";

const percent = (p: number) => (p >= 0.1 ? `${Math.round(p * 100)}%` : `${(p * 100).toFixed(1)}%`);

/**
 * The loot table editor's rows: each is a piece of gear (official or homebrew) or credits, with a
 * weight (how likely, against the other rows) and a quantity range (credits: an amount range).
 */
export function LootRowsField({ rows, options, onChange }: { rows: LootTableRow[]; options: LootItemOption[]; onChange: (rows: LootTableRow[]) => void }) {
  const byKey = useMemo(() => new Map(options.map((o) => [o.key, o])), [options]);
  const groups = useMemo(() => [...new Set(options.map((o) => o.group))], [options]);
  const chances = lootTableChances({ rows });
  const set = (i: number, row: LootTableRow) => onChange(rows.map((r, j) => (j === i ? row : r)));
  const num = (v: string, fallback: number) => (v.trim() === "" || !Number.isFinite(Number(v)) ? fallback : Math.max(0, Math.trunc(Number(v))));
  const first = options[0];

  return (
    <div className="loot-rows">
      {rows.length ? (
        <table className="loot-rows-table">
          <thead>
            <tr>
              <th>What</th>
              <th>Weight</th>
              <th>Chance</th>
              <th>Min</th>
              <th>Max</th>
              <th aria-label="Remove" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const key = row.type === "credits" ? "credits" : lootItemKey(row.item);
              return (
                <tr key={i}>
                  <td>
                    <select
                      aria-label={`Row ${i + 1}`}
                      value={key}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === "credits") set(i, { type: "credits", weight: row.weight, min: 50, max: 200 });
                        else {
                          const o = byKey.get(v);
                          if (o) set(i, { type: "item", item: o.item, weight: row.weight, min: row.type === "item" ? row.min : 1, max: row.type === "item" ? row.max : 1 });
                        }
                      }}
                    >
                      <option value="credits">Credits</option>
                      {row.type === "item" && !byKey.has(key) ? <option value={key}>{row.item.name}</option> : null}
                      {groups.map((g) => (
                        <optgroup key={g} label={g}>
                          {options.filter((o) => o.group === g).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                        </optgroup>
                      ))}
                    </select>
                  </td>
                  <td><input type="number" min={0} aria-label="Weight" value={row.weight} onChange={(e) => set(i, { ...row, weight: num(e.target.value, 0) })} /></td>
                  <td className="muted">{percent(chances[i] ?? 0)}</td>
                  <td><input type="number" min={0} aria-label={row.type === "credits" ? "Fewest credits" : "Fewest"} value={row.min} onChange={(e) => set(i, { ...row, min: num(e.target.value, 0) })} /></td>
                  <td><input type="number" min={0} aria-label={row.type === "credits" ? "Most credits" : "Most"} value={row.max} onChange={(e) => set(i, { ...row, max: num(e.target.value, 0) })} /></td>
                  <td><button type="button" className="ghost danger" aria-label={`Remove row ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>✕</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="muted">No rows yet.</p>
      )}
      <div className="inline wrap">
        <button type="button" className="ghost" disabled={!first || rows.length >= 100} onClick={() => first && onChange([...rows, { type: "item", item: first.item, weight: 1, min: 1, max: 1 }])}>
          + Gear row
        </button>
        <button type="button" className="ghost" disabled={rows.length >= 100} onClick={() => onChange([...rows, { type: "credits", weight: 1, min: 50, max: 200 }])}>
          + Credits row
        </button>
        <small className="muted">Weight: how likely a row is against the others. Min–max: how many (credits: how much).</small>
      </div>
    </div>
  );
}
