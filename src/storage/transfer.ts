import type { CharacterSheet } from "../model/character";
import {
  characterJsonFile,
  downloadCharacterJson,
  isWhisperspaceMediaUrl,
  normalizeImportedCharacterRecord,
} from "@whisperspace/sdk";
import type { SkillsData } from "../export/pdf/render";

export function downloadCharacter(sheet: CharacterSheet) {
  downloadCharacterJson(sheet as any, sheet.name);
}

export async function exportCharacterPdf(
  sheet: CharacterSheet,
  skillsData: SkillsData,
  derivedStats: { speed: number }
) {
  const { downloadCharacterPdf } = await import("../export/pdf/render");
  await downloadCharacterPdf(sheet, skillsData, derivedStats);
}

export async function readCharacterFile(file: File): Promise<CharacterSheet> {
  const text = await file.text();
  return normalizeImportedCharacterRecord(JSON.parse(text)) as CharacterSheet;
}

/**
 * Every character saved to the account as one .zip of export files (each imports on its own,
 * like a single Export), e.g. before deleting the account, with their pictures beside them
 * ("rook-portrait.webp": the files' links go with the account). saved: how many are in it; failed:
 * how many couldn't be read (left out); missingPictures: pictures that couldn't be fetched.
 * Nothing is downloaded when there are none.
 */
export async function downloadAccountCharacters(): Promise<{ saved: number; failed: number; missingPictures: number }> {
  const [{ listCharacters, fetchCharacter }, { makeZip }, { downloadBlob }] = await Promise.all([
    import("../platform/characterApi"),
    import("../export/zip"),
    import("../model/csv"),
  ]);
  const summaries = await listCharacters();
  const encoder = new TextEncoder();
  const used = new Set<string>();
  const entries: Array<{ name: string; data: Uint8Array }> = [];
  let failed = 0;
  let missingPictures = 0;
  for (const summary of summaries) {
    let sheet: CharacterSheet;
    try {
      sheet = await fetchCharacter(summary.id);
    } catch {
      failed++;
      continue;
    }
    const file = characterJsonFile(sheet as any);
    let name = file.name;
    for (let n = 2; used.has(name); n++) name = file.name.replace(/\.json$/, `-${n}.json`);
    used.add(name);
    entries.push({ name, data: encoder.encode(file.text) });
    for (const kind of ["portrait", "token"] as const) {
      const url = sheet.images?.[kind];
      if (!isWhisperspaceMediaUrl(url)) continue;
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(String(response.status));
        entries.push({ name: name.replace(/\.json$/, `-${kind}.webp`), data: new Uint8Array(await response.arrayBuffer()) });
      } catch {
        missingPictures++;
      }
    }
  }
  if (entries.length) {
    downloadBlob(new Blob([makeZip(entries) as BlobPart], { type: "application/zip" }), `whisperspace-characters-${new Date().toISOString().slice(0, 10)}.zip`);
  }
  return { saved: entries.filter((e) => e.name.endsWith(".json")).length, failed, missingPictures };
}
