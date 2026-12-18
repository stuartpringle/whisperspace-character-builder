import { useState } from "react";
import { rollRollTable, rollTableDie, rollTableRanges, type RollTable, type RollTableResult } from "@whisperspace/sdk";

/** A roll table as printed (die ranges or chances, then results), with a Roll button to try it. */
export function RollTableView({ table }: { table: RollTable }) {
  const [result, setResult] = useState<RollTableResult | null>(null);
  const ranges = rollTableRanges(table);
  const die = rollTableDie(table);
  return (
    <div className="roll-table-view">
      {table.description ? <p className="muted">{table.description}</p> : null}
      <table className="loot-rows-table roll-rows-table">
        <thead>
          <tr>
            <th>{die ? `d${die}` : "Chance"}</th>
            <th>Result</th>
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, i) => (
            <tr key={i} className={result?.index === i ? "rolled" : undefined}>
              <td className="muted roll-range">{ranges[i]}</td>
              <td>{row.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="inline wrap">
        <button type="button" className="ghost" disabled={!table.rows.length} onClick={() => setResult(rollRollTable(table))}>🎲 Roll</button>
        {result ? (
          <p className="roll-result" aria-live="polite">
            {result.face !== null ? <strong>{result.face}: </strong> : null}
            {result.row.text}
          </p>
        ) : null}
      </div>
    </div>
  );
}
