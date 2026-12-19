import type { ModuleFlowchart } from "@whisperspace/sdk/platform-client";

const W = 150;
const H = 44;
const GAP_X = 46;
const GAP_Y = 18;

/** The module's sections as boxes in columns, arrows for leads (solid), clues (dashed) and running on (thin). */
export function Flowchart({ chart }: { chart: ModuleFlowchart }) {
  const x = (col: number) => col * (W + GAP_X);
  const y = (row: number) => row * (H + GAP_Y);
  const at = new Map(chart.nodes.map((n) => [n.id, n]));
  const width = chart.cols * (W + GAP_X) - GAP_X;
  const height = chart.rows * (H + GAP_Y) - GAP_Y;
  return (
    <svg className="print-flowchart" width={width + 8} height={height + 8} viewBox={`-4 -4 ${width + 8} ${height + 8}`} role="img" aria-label="How the sections link up">
      <defs>
        <marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="var(--ms-accent)" />
        </marker>
      </defs>
      {chart.edges.map((e) => {
        const a = at.get(e.from)!;
        const b = at.get(e.to)!;
        const forward = b.col > a.col;
        const x1 = forward ? x(a.col) + W : x(a.col) + W / 2;
        const y1 = forward ? y(a.row) + H / 2 : y(a.row) + (b.row > a.row ? H : 0);
        const x2 = forward ? x(b.col) : x(b.col) + W / 2;
        const y2 = forward ? y(b.row) + H / 2 : y(b.row) + (b.row > a.row ? 0 : H);
        const mid = (x1 + x2) / 2;
        const d = forward ? `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}` : `M${x1},${y1} C${x1 + 60},${y1} ${x2 + 60},${y2} ${x2},${y2}`;
        return (
          <g key={`${e.from}>${e.to}`}>
            <path d={d} fill="none" stroke="var(--ms-accent)" strokeWidth={e.kind === "next" ? 1 : 1.6} strokeDasharray={e.kind === "clue" ? "4 3" : undefined} markerEnd="url(#flow-arrow)" />
            {e.label ? <text className="print-flow-label" x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 3} textAnchor="middle">{e.label.length > 28 ? `${e.label.slice(0, 27)}…` : e.label}</text> : null}
          </g>
        );
      })}
      {chart.nodes.map((n) => (
        <g key={n.id} transform={`translate(${x(n.col)},${y(n.row)})`}>
          <rect width={W} height={H} rx={4} fill="#fff" stroke="var(--ms-accent)" strokeWidth={1.2} strokeDasharray={n.unreached ? "3 2" : undefined} />
          <foreignObject width={W} height={H}>
            <div className="print-flow-node">{n.title}</div>
          </foreignObject>
        </g>
      ))}
    </svg>
  );
}
