import { useState } from "react";
import { ROLL_TABLE_DICE, ROLL_TABLE_MAX_ROWS, ROLL_TABLE_ROW_TEXT_MAX, rollRowsFromText, rollTableDie, rollTableRanges, rollTableTotal, type RollTableRow } from "@whisperspace/sdk";

/**
 * A roll table's results in the homebrew editor: each a weight (how many faces of the die, or how
 * likely against the others) and its text, with the range it reads as. "Paste a list" turns lines
 * (a printed table's "1–3. …") into rows.
 */
export function RollRowsField({ rows, onChange }: { rows: RollTableRow[]; onChange: (rows: RollTableRow[]) => void }) {
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const ranges = rollTableRanges({ rows });
  const die = rollTableDie({ rows });
  const total = rollTableTotal({ rows });
  const set = (i: number, row: RollTableRow) => onChange(rows.map((r, j) => (j === i ? row : r)));
  const weight = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? 1 : Math.min(1000, Math.max(1, Math.trunc(Number(v)))));
  const add = (more: RollTableRow[]) => onChange([...rows, ...more].slice(0, ROLL_TABLE_MAX_ROWS));

  return (
    <div className="loot-rows">
      {rows.length ? (
        <table className="loot-rows-table roll-rows-table">
          <thead>
            <tr>
              <th>{die ? `d${die}` : "Chance"}</th>
              <th>Weight</th>
              <th>Result</th>
              <th aria-label="Remove" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <td className="muted roll-range">{ranges[i]}</td>
                <td><input type="number" min={1} max={1000} aria-label={`Row ${i + 1} weight`} value={row.weight} onChange={(e) => set(i, { ...row, weight: weight(e.target.value) })} /></td>
                <td><input type="text" aria-label={`Row ${i + 1} result`} value={row.text} maxLength={ROLL_TABLE_ROW_TEXT_MAX} onChange={(e) => set(i, { ...row, text: e.target.value })} /></td>
                <td><button type="button" className="ghost danger" aria-label={`Remove row ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">No results yet: add rows, or paste a list.</p>
      )}
      {pasting ? (
        <div className="roll-paste">
          <textarea
            rows={6}
            value={pasted}
            placeholder={"One result per line. Ranges become weights:\n1–3. The harbourmaster takes bribes.\n4. A ship came in with no crew.\n5–6. The dockers are about to strike."}
            onChange={(e) => setPasted(e.target.value)}
          />
          <div className="inline wrap">
            <button type="button" disabled={!pasted.trim()} onClick={() => { add(rollRowsFromText(pasted)); setPasted(""); setPasting(false); }}>Add these rows</button>
            <button type="button" className="ghost" onClick={() => setPasting(false)}>Cancel</button>
          </div>
        </div>
      ) : null}
      <div className="inline wrap">
        <button type="button" className="ghost" disabled={rows.length >= ROLL_TABLE_MAX_ROWS} onClick={() => add([{ weight: 1, text: "" }])}>+ Row</button>
        {pasting ? null : <button type="button" className="ghost" disabled={rows.length >= ROLL_TABLE_MAX_ROWS} onClick={() => setPasting(true)}>Paste a list…</button>}
        <small className="muted">
          {!rows.length
            ? "Weight: how many faces of the die a result takes (or how likely it is against the others)."
            : die
              ? `Reads as a d${die}.`
              : `Weights add up to ${total}: make them ${ROLL_TABLE_DICE.filter((d) => d >= rows.length).slice(0, 4).join(", ")}… to read as a die; until then each shows its chance.`}
        </small>
      </div>
    </div>
  );
}
