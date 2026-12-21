import assert from "node:assert/strict";
import { test } from "node:test";
import { characterFromCsv, characterFromCsvRow, charactersToCsv, csvToCharacters } from "../src/storage/characterCsv.ts";
import { parseListCell, parseWoundsCell, type CsvCatalog } from "../src/storage/characterCsvGear.ts";
import type { GearData } from "../src/model/gearCatalog.ts";
import { createBlankCharacter, type CharacterSheet } from "../src/model/character.ts";

const gear = {
  items: { items: [{ name: "Medkit", uses: "3", bulk: 1, cost: 50 }, { name: "Rope", bulk: 1 }] },
  cyberware: { cyberware: [] },
  narcotics: { narcotics: [] },
  hacking: { rigs: [], software: [] },
  weapons: { weapons: [{ name: "Combat Knife", skillId: "melee_armed", useDC: 7, damage: 2, range: "Melee", keywords: [] }] },
  armour: { armor: [{ name: "Flak Jacket", protection: 1, durability: 4, keywords: [] }, { name: "Vest", protection: 1, durability: 2, keywords: [] }] },
} as unknown as GearData;
const catalog: CsvCatalog = { gear, feats: [{ category: "Combat", name: "Military Discipline", requirement: "", description: "Steady." }] };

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
  const merged = characterFromCsvRow(rook, parsed.rows[0], catalog).sheet;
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

test("gear and feats as names: what the character has stays as it is, the rest comes from the catalog", () => {
  const worn = { ...rook, weapons: [{ name: "Pistol", useDC: 7, damage: 2, ammo: 3 } as CharacterSheet["weapons"][number]] };
  const csv = charactersToCsv([worn], skills);
  assert.match(csv, /,Pistol,/);
  assert.match(csv, /Light 1, Moderate 0, Heavy 0/);
  const edited = csv.replace(",Pistol,", ",Pistol; Combat Knife; Laser Sword,").replace(',,,,"Light 1', ',Vest; Flak Jacket (worn),Medkit ×2; Rope; Gizmo,Military Discipline,"Light 1');
  const parsed = csvToCharacters(edited, skills, () => true, createBlankCharacter);
  assert.deepEqual(parsed.problems, []);
  const { sheet, leftOut } = characterFromCsvRow(worn, parsed.rows[0], catalog);
  assert.deepEqual(sheet.weapons.map((w) => w.name), ["Pistol", "Combat Knife"]);
  assert.equal(sheet.weapons[0].ammo, 3, "the character's own pistol keeps its ammo");
  assert.deepEqual(sheet.armours?.map((a) => a.name), ["Vest", "Flak Jacket"]);
  assert.equal(sheet.armours?.find((a) => a.id === sheet.equippedArmourId)?.name, "Flak Jacket");
  assert.deepEqual(sheet.inventory.map((i) => [i.name, i.quantity]), [["Medkit", 2], ["Rope", 1]]);
  assert.equal(sheet.feats[0].name, "Military Discipline");
  assert.deepEqual(leftOut, ["Laser Sword", "Gizmo"]);
});

test("list and wound cells read the ways people write them; older Data (JSON) files still import", () => {
  assert.deepEqual(parseListCell("Medkit x2; 3 × Rope\nVest (worn)"), [{ name: "Medkit", quantity: 2 }, { name: "Rope", quantity: 3 }, { name: "Vest", quantity: 1, worn: true }]);
  assert.deepEqual(parseWoundsCell("2 light, heavy 1"), { light: 2, moderate: 0, heavy: 1 });
  assert.deepEqual(parseWoundsCell("1/1/0"), { light: 1, moderate: 1, heavy: 0 });
  assert.equal(parseWoundsCell("ouch"), null);
  const old = 'Name,Data (JSON)\nRook,"{""weapons"":[{""name"":""Pistol""}],""wounds"":{""light"":2,""moderate"":0,""heavy"":0}}"\n';
  const parsed = csvToCharacters(old, skills, () => false, createBlankCharacter);
  const sheet = characterFromCsvRow(createBlankCharacter(), parsed.rows[0], catalog).sheet;
  assert.equal(sheet.weapons[0].name, "Pistol");
  assert.equal(sheet.wounds.light, 2);
});

test("a short name finds the one catalog entry with those words; ambiguous ones don't guess", async () => {
  const { findByName, catalogReading } = await import("../src/storage/characterCsvGear.ts");
  const list = [{ name: "Basic Medkit" }, { name: "Field Medkit Pro" }, { name: "Rope" }, { name: "Flak Jacket" }];
  assert.equal(findByName(list, "rope")?.name, "Rope");
  assert.equal(findByName(list, "Medkit"), undefined, "two medkits: no guess");
  assert.equal(findByName(list, "basic medkit")?.name, "Basic Medkit");
  assert.equal(findByName(list, "Flak")?.name, "Flak Jacket");
  assert.deepEqual(catalogReading({ gear: [{ name: "Medkit", quantity: 1 }], weapons: [{ name: "Knife", quantity: 1 }] }, catalog), { unknown: [], readAs: ["Knife → Combat Knife"] });
  assert.deepEqual(catalogReading({ weapons: [{ name: "Laser Sword", quantity: 1 }] }, catalog).unknown, ["Laser Sword"]);
});
