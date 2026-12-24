import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModuleDetails } from "@whisperspace/sdk/platform-client";
import { csvToModule, moduleToCsv } from "../src/modules/moduleCsv.ts";
import type { ContentsEntry } from "../src/bestiary/contentsCsv.ts";

const members: ContentsEntry[] = [{ type: "npc", id: "n1", name: "Dock Guard" }];
const known: ContentsEntry[] = [{ type: "official", id: "weapon:pistol", name: "Pistol", kind: "weapon" }];
const module: ModuleDetails = {
  synopsis: "A heist.",
  hooks: [{ id: "h1", text: "A job offer.", handoutId: "x" }],
  files: [{ id: "f1", kind: "map", name: "docks.webp", mime: "image/webp", bytes: 1, title: "Docks map" }],
  tools: [],
  sections: [
    { id: "s1", title: "The Docks", blocks: [{ id: "b1", type: "text", text: "Fog." }, { id: "c1", type: "clue", text: "A ledger.", to: "s2" }, { id: "m1", type: "member", member: { type: "npc", id: "n1" } }, { id: "fb", type: "file", fileId: "f1", display: "full" }] },
    { id: "s2", title: "The Vault", blocks: [], leads: [{ to: "s1", if: "they run" }] },
  ],
};

test("a module round-trips unchanged, ids and all", () => {
  const result = csvToModule(moduleToCsv(module, members), module, members, known);
  assert.deepEqual(result.problems, []);
  assert.equal(result.added, 0);
  assert.equal(result.rewritten, 2);
  assert.deepEqual(result.module.sections, module.sections);
  assert.deepEqual(result.module.hooks, module.hooks);
  assert.equal(result.module.synopsis, "A heist.");
});

test("new sections, entries found by name, leads by title, problems by row", () => {
  const csv = [
    "Section,Part,Text,Leads to",
    "The Docks,Notes,Fog everywhere.,",
    "The Docks,Clue,A ledger.,The Escape",
    "The Escape,Read aloud,Sirens.,",
    "The Escape,Rules,Pistol,",
    "The Escape,Lead,if caught,Nowhere",
    "The Escape,File,Missing map,",
    ",Hook,A new hook.,",
  ].join("\n");
  const result = csvToModule(csv, module, members, known);
  assert.equal(result.added, 1);
  assert.equal(result.rewritten, 1);
  const escape = result.module.sections[2];
  assert.equal(escape.title, "The Escape");
  assert.deepEqual(escape.blocks.map((b) => b.type), ["readAloud", "member"]);
  const docks = result.module.sections[0];
  assert.deepEqual(docks.blocks.map((b) => b.type), ["text", "clue"]);
  const clue = docks.blocks[1];
  assert.ok(clue.type === "clue" && clue.id === "c1" && clue.to === escape.id, "the clue keeps its id and points at the new section");
  assert.deepEqual(result.newMembers.map((m) => m.id), ["weapon:pistol"]);
  assert.deepEqual(result.module.hooks?.map((h) => h.text), ["A new hook."]);
  assert.deepEqual(result.module.tools, ["paths"]);
  assert.equal(result.problems.length, 2);
  assert.match(result.problems[0], /No file "Missing map"/);
  assert.match(result.problems[1], /no section called "Nowhere"/);
  assert.equal(result.module.sections[1].leads?.[0].to, "s1", "The Vault, not in the file, is left alone");
});

test("lore: round-trips; rows match by id or name, new ones are added, none are taken out", () => {
  const lore = [{ id: "l1", name: "Marn", text: "Owes Vex.", shown: false }, { id: "l2", name: "The Ring", text: "A station.", shown: true }, { id: "l3", name: "Vex", shown: false }];
  const withLore: ModuleDetails = { ...module, lore };
  const same = csvToModule(moduleToCsv(withLore, members), withLore, members, known);
  assert.deepEqual([same.module.lore, same.lore, same.problems], [lore, 0, []]);
  const csv = ["Section,Part,Name,Text,Id", ",Known lore,marn,Everyone knows him.,", ",Lore,The Old Ring,A wreck.,l2", ",Lore,Oda,The dockmaster.,", ",Lore,,No name.,", ",Lore,Oda,Again.,"].join("\n");
  const next = csvToModule(csv, withLore, members, known);
  assert.deepEqual(next.module.lore?.map((l) => [l.name, l.text, l.shown]), [["marn", "Everyone knows him.", true], ["The Old Ring", "A wreck.", false], ["Vex", undefined, false], ["Oda", "The dockmaster.", false]]);
  assert.deepEqual(next.module.lore?.slice(0, 3).map((l) => l.id), ["l1", "l2", "l3"]);
  assert.equal(next.lore, 3);
  assert.deepEqual(next.problems.length, 2);
  assert.equal(csvToModule("Section,Part,Text\n,Synopsis,Hi.", withLore, members, known).module.lore, lore, "a file without lore leaves it");
});
