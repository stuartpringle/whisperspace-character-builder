/**
 * Word-wrap text into at most `maxLines` lines. `fits` says whether a line fits the width;
 * when text is left over, the last line is passed to `ellipsize` (which adds "…" and trims
 * it to fit). Shared by the PDF renderer (real font metrics) and the preview (estimates).
 */
export function wrapWords(
  text: string,
  maxLines: number,
  fits: (line: string) => boolean,
  ellipsize: (line: string) => string
): string[] {
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length || maxLines < 1) return [];
  const lines: string[] = [];
  let current = "";
  let index = 0;
  for (; index < words.length; index += 1) {
    const next = current ? `${current} ${words[index]}` : words[index];
    if (!current || fits(next)) {
      current = next;
      continue;
    }
    if (lines.length === maxLines - 1) break; // the last line is full: the rest doesn't fit
    lines.push(current);
    current = words[index];
  }
  lines.push(current);
  const overflow = index < words.length || !fits(current);
  if (overflow) lines[lines.length - 1] = ellipsize(lines[lines.length - 1]);
  return lines;
}
