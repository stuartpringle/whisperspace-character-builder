// The "Made with AI" column of the NPC and homebrew CSVs: blank, "yes", or what AI was used for.
import { CONTENT_AI_NOTE_MAX } from "@whisperspace/sdk";

export const AI_COLUMN = "Made with AI";
const NO = new Set(["", "no", "n", "false", "0"]);
const YES = new Set(["yes", "y", "true", "1", "x", "✓"]);

export function aiCell(item: { aiUse?: string | null; aiNote?: string | null } | null | undefined): string {
  return item?.aiUse === "some" ? item.aiNote?.trim() || "yes" : "";
}

/** A cell's AI use: {} for none; with a note unless it just says yes. */
export function aiFromCell(raw: string): { aiUse?: "some"; aiNote?: string } {
  const text = raw.trim();
  if (NO.has(text.toLowerCase())) return {};
  return YES.has(text.toLowerCase()) ? { aiUse: "some" } : { aiUse: "some", aiNote: text.slice(0, CONTENT_AI_NOTE_MAX) };
}
