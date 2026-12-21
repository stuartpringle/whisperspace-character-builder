// CSV (RFC 4180) for the builder's exports and imports: comma-separated, cells with a comma, quote
// or line break in quotes ("" for a quote), CRLF between rows. Reading accepts LF or CRLF, a
// leading byte-order mark and a missing final line break, as spreadsheets write them. Exports
// start with a byte-order mark so Excel reads them as UTF-8.

const needsQuotes = /[",\r\n]|^\s|\s$/;

export function csvCell(value: string): string {
  return needsQuotes.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Rows of cells as CSV text (with a byte-order mark). */
export function toCsv(rows: string[][]): string {
  return "﻿" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** CSV text as rows of cells; blank lines are skipped. Throws on a quote left open. */
export function parseCsv(text: string): string[][] {
  const src = text.startsWith("﻿") ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let i = 0;
  const endRow = () => {
    row.push(cell);
    if (row.length > 1 || row[0] !== "") rows.push(row);
    row = [];
    cell = "";
  };
  while (i < src.length) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
      } else {
        cell += ch;
      }
      i += 1;
      continue;
    }
    if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      endRow();
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
    } else cell += ch;
    i += 1;
  }
  if (quoted) throw new Error("A quoted cell is never closed.");
  if (cell !== "" || row.length) endRow();
  return rows;
}

/** Offer text as a file download. */
export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8") {
  downloadBlob(new Blob([text], { type }), filename);
}

/** Offer a file download (a PDF, a CSV, …). */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "The Ceres Job!" → "the-ceres-job": a name as part of a file name. */
export const fileSlug = (name: string, fallback = "export") => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || fallback;

/** "Weapons" → "whisperspace-weapons-2026-12-18.csv". */
export function csvFilename(what: string): string {
  return `whisperspace-${fileSlug(what)}-${new Date().toISOString().slice(0, 10)}.csv`;
}
