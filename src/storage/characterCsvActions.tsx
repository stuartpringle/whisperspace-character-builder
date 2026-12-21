// My Characters' CSV export and import (characterCsv.ts), with their dialogs.
import { createBlankCharacter, type CharacterSheet } from "../model/character";
import { csvFilename, downloadText } from "../model/csv";
import { fetchCharacter, saveCharacter } from "../platform/characterApi";
import { describeCharacterSaveError } from "../app/constants";
import { rememberCloudRevision } from "./local";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { CsvProblemList } from "../ui/csvImport";
import { characterFromCsv, charactersToCsv, csvToCharacters, type SkillColumn } from "./characterCsv";

const plural = (n: number) => `${n} character${n === 1 ? "" : "s"}`;

/** Downloads these characters (loading the ones not loaded yet) as one CSV. */
export async function exportCharactersCsv(ids: string[], loaded: Record<string, CharacterSheet | undefined>, skills: SkillColumn[], what: string): Promise<void> {
  const sheets: CharacterSheet[] = [];
  let missing = 0;
  for (const id of ids) {
    const sheet = loaded[id] ?? (await fetchCharacter(id).catch(() => null));
    if (sheet) sheets.push(sheet);
    else missing += 1;
  }
  if (sheets.length) downloadText(csvFilename(what), charactersToCsv(sheets, skills));
  if (missing) await alertDialog({ title: sheets.length ? "Exported most of them" : "Couldn't export them", message: `${plural(missing)} couldn't be loaded${sheets.length ? " and were left out" : ""}.` });
}

/**
 * Reads a CSV into your characters: rows with one of your ids update it (pictures kept), others
 * are new private characters while slots last. `progress` reports as it goes; returns when done.
 */
export async function importCharactersCsv(file: File, opts: { skills: SkillColumn[]; mine: Set<string>; slotsFree: number; progress: (text: string) => void }): Promise<boolean> {
  const parsed = csvToCharacters(await file.text(), opts.skills, (id) => opts.mine.has(id), createBlankCharacter);
  if (!parsed.rows.length) {
    await alertDialog({ title: "Nothing to import", message: parsed.problems.length ? <CsvProblemList items={parsed.problems} /> : "The file has no rows." });
    return false;
  }
  const updates = parsed.rows.filter((r) => r.update).length;
  const adds = parsed.rows.length - updates;
  const overLimit = Math.max(0, adds - opts.slotsFree);
  const ok = await confirmDialog({
    title: `Import ${file.name}?`,
    message: (
      <>
        <p>
          {[adds ? `${adds} new character${adds === 1 ? "" : "s"} (private)` : "", updates ? `${updates} of yours updated (pictures kept)` : ""].filter(Boolean).join(", ")}.
          {overLimit ? ` You have room for ${opts.slotsFree} more, so the last ${overLimit} new one${overLimit === 1 ? "" : "s"} won't be made.` : ""}
          {parsed.problems.length ? " These rows are skipped:" : ""}
        </p>
        <CsvProblemList items={parsed.problems} />
      </>
    ),
    confirmLabel: "Import",
  });
  if (!ok) return false;
  const failed: string[] = [];
  let done = 0;
  let slots = opts.slotsFree;
  for (const [i, row] of parsed.rows.entries()) {
    opts.progress(`Importing ${i + 1} of ${parsed.rows.length}…`);
    const name = row.fields.name ?? "";
    if (row.update) {
      const current = await fetchCharacter(row.update).catch(() => null);
      if (!current) {
        failed.push(`Row ${row.line} (${name}): couldn't load it to update.`);
        continue;
      }
      rememberCloudRevision(current.id, current.updatedAt);
      const result = await saveCharacter({ ...characterFromCsv(current, row.fields), updatedAt: new Date().toISOString() });
      if (result.ok) {
        rememberCloudRevision(result.sheet.id, result.sheet.updatedAt);
        done += 1;
      } else failed.push(`Row ${row.line} (${name}): ${describeCharacterSaveError(result)}`);
      continue;
    }
    if (slots <= 0) {
      failed.push(`Row ${row.line} (${name}): no character slots left.`);
      continue;
    }
    const result = await saveCharacter(characterFromCsv(createBlankCharacter(), row.fields), { create: true, visibility: "private", useOptimisticLock: false });
    if (result.ok) {
      rememberCloudRevision(result.sheet.id, result.sheet.updatedAt);
      done += 1;
      slots -= 1;
    } else failed.push(`Row ${row.line} (${name}): ${describeCharacterSaveError(result)}`);
  }
  opts.progress("");
  await alertDialog({
    title: failed.length ? "Imported some of it" : "Imported",
    message: (
      <>
        <p>{plural(done)} saved.{failed.length ? " These weren't:" : ""}</p>
        <CsvProblemList items={failed} />
      </>
    ),
  });
  return true;
}
