import assert from "node:assert/strict";
import { test } from "node:test";
import { csvToNpcs, npcFromCsv, npcsToCsv } from "../src/bestiary/npcCsv.ts";
import type { NpcRecordV1 } from "@whisperspace/sdk";

const guard: NpcRecordV1 = {
  id: "g1", version: 1, name: "Dock Guard", tier: 2, type: "human", faction: "Station Security",
  competencies: { ranged: 2, physical: 1 }, attacks: [{ source: "natural", name: "Fist", useDC: 8, damage: 1 }], armour: [], specials: [],
  tactics: { text: "Calls for backup." }, tags: ["guard", "station"], images: { portrait: "https://example.test/p.webp" },
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z",
};

test("NPCs round-trip; your own keep their id, others become new", () => {
  const csv = npcsToCsv([{ record: guard, owned: true }, { record: { ...guard, id: "x", name: "Official" }, owned: false }]);
  const parsed = csvToNpcs(csv, (id) => id === "g1");
  assert.deepEqual(parsed.problems, []);
  assert.equal(parsed.rows[0].update, "g1");
  assert.equal(parsed.rows[1].update, null);
  const merged = npcFromCsv(guard, parsed.rows[0].fields);
  assert.equal(merged.name, "Dock Guard");
  assert.deepEqual(merged.competencies, { ranged: 2, physical: 1 });
  assert.deepEqual(merged.attacks, guard.attacks);
  assert.deepEqual(merged.tactics, guard.tactics);
  assert.deepEqual(merged.tags, ["guard", "station"]);
  assert.deepEqual(merged.images, guard.images, "pictures stay");
  assert.equal(merged.createdAt, guard.createdAt);
});

test("bad rows are reported with their line", () => {
  const parsed = csvToNpcs("Name,Tier,Type,Light wounds\nA,9,human,\nB,1,dragon,\nC,1,Robot,2\nD,0,fauna,\n", () => false);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].fields.name, "D");
  assert.equal(parsed.problems.length, 3);
  assert.match(parsed.problems[0], /^Row 2 \(A\): Tier/);
});

test("the Made with AI column: blank, yes, or what AI was used for; left out, the NPC keeps its own", () => {
  const csv = npcsToCsv([{ record: { ...guard, aiUse: "some", aiNote: "the tactics" }, owned: true }]);
  const parsed = csvToNpcs(csv, () => true);
  assert.equal(npcFromCsv(guard, parsed.rows[0].fields).aiNote, "the tactics");
  const yes = csvToNpcs("Name,Made with AI\nA,yes\nB,\n", () => false);
  assert.equal(yes.rows[0].fields.aiUse, "some");
  assert.equal(npcFromCsv({ ...guard, aiUse: "some" }, yes.rows[1].fields).aiUse, undefined, "a blank cell says no");
  const without = csvToNpcs("Id,Name\ng1,Dock Guard\n", () => true);
  assert.equal(npcFromCsv({ ...guard, aiUse: "some" }, without.rows[0].fields).aiUse, "some");
});
