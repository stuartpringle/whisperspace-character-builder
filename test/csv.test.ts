import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCsv, toCsv } from "../src/model/csv.ts";
import { catalogToCsv, csvToHomebrew } from "../src/catalog/catalogCsv.ts";
import type { CatalogRow } from "../src/catalog/catalogTypes.ts";
import type { HomebrewItem } from "@whisperspace/sdk/platform-client";

test("CSV round-trips commas, quotes, line breaks and blanks", () => {
  const rows = [["a", "b, c", 'say "hi"'], ["line\nbreak", "", " padded "]];
  assert.deepEqual(parseCsv(toCsv(rows)), rows);
});

test("CSV reads LF files without a final line break and skips blank lines", () => {
  assert.deepEqual(parseCsv("x,y\n\n1,2"), [["x", "y"], ["1", "2"]]);
});

test("CSV refuses a quote left open", () => {
  assert.throws(() => parseCsv('a,"b\n'));
});

const row = (entry: Record<string, unknown> & { name: string }, homebrewId?: string): CatalogRow =>
  ({ id: entry.name, name: entry.name, values: {}, keywords: [], facts: [], searchText: "", homebrewKind: "weapon", entry, ...(homebrewId ? { homebrew: { id: homebrewId, visibility: "private", author: null, owned: true } } : {}) }) as CatalogRow;

const mine: HomebrewItem = { id: "abc", kind: "weapon", name: "Zapper", entry: { name: "Zapper" }, description: "Old notes", visibility: "private", author: null, owned: true, editable: true, sourceId: null } as HomebrewItem;

test("weapons export and import: own id updates, official rows become new private homebrew", () => {
  const csv = catalogToCsv(
    ["weapon"],
    [row({ name: "Zapper", damage: 3, keywords: ["Stun", "Shock"], gameplayEffects: ["+1 Ranged"] }, "abc"), row({ name: "Pistol", damage: 2 })],
    (r) => (r.homebrew?.id === "abc" ? mine : undefined)
  );
  const parsed = csvToHomebrew(csv, ["weapon"], (id) => (id === "abc" ? mine : undefined));
  assert.deepEqual(parsed.problems, []);
  assert.equal(parsed.rows.length, 2);
  const [zapper, pistol] = parsed.rows;
  assert.equal(zapper.id, "abc");
  assert.equal(zapper.input.entry.damage, 3);
  assert.deepEqual(zapper.input.entry.keywords, ["Stun", "Shock"]);
  assert.deepEqual(zapper.input.entry.gameplayEffects, ["+1 Ranged"]);
  assert.equal(zapper.input.description, "Old notes");
  assert.equal(zapper.input.visibility, undefined);
  assert.equal(pistol.id, null);
  assert.equal(pistol.input.visibility, "private");
});

test("import reports rows it can't use, by line", () => {
  const parsed = csvToHomebrew("Name,Damage\n,2\nGood,x\nFine,1\n", ["weapon"], () => undefined);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.problems.length, 2);
  assert.match(parsed.problems[0], /^Row 2:/);
  assert.match(parsed.problems[1], /^Row 3:/);
});

test("structured fields travel in Data (JSON)", () => {
  const loot = { name: "Crate", rows: [{ weight: 1, credits: 50 }], rolls: 2 };
  const csv = catalogToCsv(["loottable"], [{ ...row(loot), homebrewKind: "loottable" }], () => undefined);
  const parsed = csvToHomebrew(csv, ["loottable"], () => undefined);
  assert.deepEqual(parsed.problems, []);
  assert.deepEqual(parsed.rows[0].input.entry.rows, loot.rows);
  assert.equal(parsed.rows[0].input.entry.rolls, 2);
});
