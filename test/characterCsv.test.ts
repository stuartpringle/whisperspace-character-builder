import assert from "node:assert/strict";
import { test } from "node:test";
import { characterFromCsv, charactersToCsv, csvToCharacters } from "../src/storage/characterCsv.ts";
import { createBlankCharacter, type CharacterSheet } from "../src/model/character.ts";

const skills = [{ id: "athletics", label: "Athletics" }, { id: "firearms", label: "Firearms" }];
const rook: CharacterSheet = {
  ...createBlankCharacter(),
  id: "c1", name: "Rook", motivation: "Revenge", attributes: { phys: 2, ref: 1, soc: 0, ment: -1 },
  skills: { athletics: 2, piloting: 1 }, learningFocus: "combat", skillPoints: 4, credits: 900, tags: ["crew"],
  weapons: [{ name: "Pistol", useDC: 7, damage: 2 } as CharacterSheet["weapons"][number]], wounds: { light: 1, moderate: 0, heavy: 0 },
  images: { portrait: "https://rules-api.whisperspace.com/character-api/npc-media/0123456789abcdef0123456789abcdef.webp" },
  notes: "Owes money.",
};

test("characters round-trip; yours keep their id, pictures stay", () => {
  const csv = charactersToCsv([rook], skills);
  assert.match(csv.split("\r\n")[0], /Athletics,Firearms,piloting/, "an unknown skill gets a column by its id");
  const parsed = csvToCharacters(csv, [...skills, { id: "piloting", label: "piloting" }], (id) => id === "c1", createBlankCharacter);
  assert.deepEqual(parsed.problems, []);
  assert.equal(parsed.rows[0].update, "c1");
  const merged = characterFromCsv(rook, parsed.rows[0].fields);
  for (const key of ["name", "motivation", "attributes", "skills", "learningFocus", "skillPoints", "credits", "tags", "weapons", "wounds", "notes", "images"] as const) {
    assert.deepEqual(merged[key], rook[key], key);
  }
});

test("a sparse spreadsheet makes new characters; bad cells are reported", () => {
  const parsed = csvToCharacters("Name,Phys,Athletics,Learning focus\nVex,1,3,education\n,0,,\nOdd,x,,\nPip,,,magic\n", skills, () => false, createBlankCharacter);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].update, null);
  const vex = characterFromCsv(createBlankCharacter(), parsed.rows[0].fields);
  assert.deepEqual([vex.name, vex.attributes.phys, vex.skills.athletics, vex.learningFocus], ["Vex", 1, 3, "education"]);
  assert.equal(parsed.problems.length, 3);
  assert.match(parsed.problems[0], /Row 3: No name/);
  assert.match(parsed.problems[1], /Row 4 \(Odd\): Phys "x"/);
  assert.match(parsed.problems[2], /Row 5 \(Pip\): Learning focus/);
});
