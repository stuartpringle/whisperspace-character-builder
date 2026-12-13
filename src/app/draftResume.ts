// Picking up a character's unsaved changes after a reload (like loreport's newsletter working copy):
// the builder keeps the open character as a draft as you edit, beside the copy it was last saved (or
// loaded) as. Coming back with a draft that differs, it opens the saved copy and asks whether to pick up
// where you left off; nothing is written over the draft until you answer.
import { countChanges } from "../ui/countChanges";
import type { CharacterSheet } from "../model/character";
import { sheetChangeFields } from "./constants";

export type ResumeOffer = { draft: CharacterSheet; changes: number; at: string };

export const sheetChanges = (saved: CharacterSheet, current: CharacterSheet) =>
  countChanges(sheetChangeFields(saved), sheetChangeFields(current));

/** What the builder opens with: the sheet, the copy it counts changes against, and any offer to pick up a draft. */
export function startFromDraft(
  draft: CharacterSheet | null,
  saved: CharacterSheet | null,
  blank: () => CharacterSheet
): { sheet: CharacterSheet; saved: CharacterSheet; offer: ResumeOffer | null } {
  if (!draft) {
    const sheet = blank();
    return { sheet, saved: sheet, offer: null };
  }
  // A draft from before the saved copy was kept (or of another character): open it as it is.
  if (!saved || saved.id !== draft.id) return { sheet: draft, saved: draft, offer: null };
  const changes = sheetChanges(saved, draft);
  if (changes === 0) return { sheet: draft, saved, offer: null };
  return { sheet: saved, saved, offer: { draft, changes, at: draft.updatedAt } };
}
