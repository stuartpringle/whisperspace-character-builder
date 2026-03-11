import type { CharacterSheet } from "../model/character";
import {
  downloadCharacterJson,
  normalizeImportedCharacterRecord,
} from "@whisperspace/sdk";

export function downloadCharacter(sheet: CharacterSheet) {
  downloadCharacterJson(sheet as any, sheet.name);
}

export async function readCharacterFile(file: File): Promise<CharacterSheet> {
  const text = await file.text();
  return normalizeImportedCharacterRecord(JSON.parse(text)) as CharacterSheet;
}
