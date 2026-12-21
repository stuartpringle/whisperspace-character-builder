import { useRef, type ReactNode } from "react";

// Shared parts of the builder's CSV imports: the list of rows that were skipped or failed, and a
// hidden file input opened by a real button (so it's reachable from the keyboard).

/** Up to `max` problems as a list, then "…and N more."; nothing when there are none. */
export function CsvProblemList({ items, max = 8 }: { items: string[]; max?: number }) {
  if (!items.length) return null;
  return (
    <ul className="csv-problems">
      {items.slice(0, max).map((p, i) => <li key={`${i}:${p}`}>{p}</li>)}
      {items.length > max ? <li>…and {items.length - max} more.</li> : null}
    </ul>
  );
}

/** A CSV file picker: render `input` anywhere, call `open()` from a button or menu item. */
export function useCsvFile(onFile: (file: File) => void): { input: ReactNode; open: () => void } {
  const ref = useRef<HTMLInputElement | null>(null);
  const input = (
    <input
      ref={ref}
      type="file"
      accept=".csv,text/csv"
      hidden
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) onFile(file);
      }}
    />
  );
  return { input, open: () => ref.current?.click() };
}
