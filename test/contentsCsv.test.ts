import assert from "node:assert/strict";
import { test } from "node:test";
import { contentsToCsv, csvToContents, isContentsCsvHeader, type ContentsEntry } from "../src/bestiary/contentsCsv.ts";
import { parseCsv } from "../src/model/csv.ts";

const known: ContentsEntry[] = [
  { type: "official", id: "weapon:pistol", name: "Pistol", kind: "weapon" },
  { type: "official", id: "item:medkit", name: "Medkit", kind: "item" },
  { type: "official", id: "feat:tough", name: "Tough", kind: "feat" },
  { type: "homebrew", id: "hb1", name: "Tough", kind: "item" },
  { type: "npc", id: "n1", name: "Dock Guard", tier: 2 },
];

test("contents round-trip by id", () => {
  const csv = contentsToCsv(known);
  assert.ok(isContentsCsvHeader(parseCsv(csv)[0]));
  const parsed = csvToContents(csv, known);
  assert.deepEqual(parsed.problems, []);
  assert.deepEqual(parsed.found.map((f) => f.id), known.map((k) => k.id));
});

test("names are enough; Type and Kind settle a name used twice", () => {
  const parsed = csvToContents("Name,Type,Kind\npistol,,\nDock Guard,,\nTough,,\nTough,Rules,\nTough,,Item\nPistol,,\nNobody,,\n", known);
  assert.deepEqual(parsed.found.map((f) => `${f.type}:${f.id}`), ["official:weapon:pistol", "npc:n1", "official:feat:tough", "homebrew:hb1"]);
  assert.equal(parsed.problems.length, 2);
  assert.match(parsed.problems[0], /Row 4 \(Tough\): More than one/);
  assert.match(parsed.problems[1], /Row 8 \(Nobody\): Nothing called/);
});

test("ids: unknown rules keys refused; someone's NPC taken on trust with its Type", () => {
  const parsed = csvToContents("Type,Name,Id\nRules,Laser,weapon:laser\nNPC,Their guard,abc\n,Mystery,xyz\nHomebrew,,n1\n", known);
  assert.deepEqual(parsed.found.map((f) => f.id), ["abc"]);
  assert.match(parsed.problems.join("\n"), /isn't in the rules/);
  assert.match(parsed.problems.join("\n"), /put NPC or Homebrew under Type/);
  assert.match(parsed.problems.join("\n"), /is an NPC, not Homebrew/);
});
