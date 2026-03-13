import type { CharacterSheet } from "../model/character";
import {
  downloadCharacterJson,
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
