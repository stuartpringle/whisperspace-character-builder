// Counts a form's unsaved changes for the save bar (ui/SaveBar.tsx), the way loreport's TracksChanges
// does: one per field that differs, and for lists of rows one per row added, removed or changed (rows
// with an `id` are matched by it, plus one for a reorder; rows without, by place).

type Row = Record<string, unknown>;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const isRowList = (v: unknown): v is Row[] => Array.isArray(v) && v.every((r) => r && typeof r === "object" && !Array.isArray(r));

function rowChanges(before: unknown[], after: unknown[]): number {
  if (!isRowList(before) || !isRowList(after)) return same(before, after) ? 0 : 1;
  const withIds = [...before, ...after].every((r) => typeof r.id === "string" || typeof r.id === "number");
  if (!withIds) {
    let count = Math.abs(after.length - before.length);
    for (let i = 0; i < Math.min(after.length, before.length); i++) if (!same(after[i], before[i])) count++;
    return count;
  }
  const old = new Map(before.map((r) => [r.id, r]));
  let count = 0;
  for (const row of after) {
    const was = old.get(row.id);
    if (!was || !same(was, row)) count++;
    old.delete(row.id);
  }
  count += old.size;
  const order = (rows: Row[], keep: Set<unknown>) => rows.map((r) => r.id).filter((id) => keep.has(id));
  const both = new Set(after.map((r) => r.id).filter((id) => before.some((b) => b.id === id)));
  return count === 0 && !same(order(before, both), order(after, both)) ? 1 : count;
}

/** How many changes `current` has against `saved` (both: field → value, or → list of rows). */
export function countChanges(saved: Record<string, unknown>, current: Record<string, unknown>): number {
  let count = 0;
  for (const key of new Set([...Object.keys(saved), ...Object.keys(current)])) {
    const a = saved[key];
    const b = current[key];
    if (Array.isArray(a) || Array.isArray(b)) count += rowChanges(Array.isArray(a) ? a : [], Array.isArray(b) ? b : []);
    else if (!same(a, b)) count++;
  }
  return count;
}
