import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseRulesTables } from "../src/model/rulesTables.ts";

test("reads backgrounds, motivations and feats from the rules", () => {
  const rules = JSON.parse(readFileSync(new URL("../../rules-api/public/rules-api/latest/rules.json", import.meta.url), "utf8"));
  const tables = parseRulesTables(rules);
  assert.ok(tables.backgrounds.length > 5);
  assert.ok(tables.motivations.length > 5);
  const nanomancy = tables.feats.find((f) => f.name === "Nanomancy");
  assert.deepEqual(nanomancy && { category: nanomancy.category, requirement: nanomancy.requirement }, { category: "Nanomancy", requirement: "MENT 2" });
  assert.ok(nanomancy!.description.length > 20);
  assert.equal(tables.feats.find((f) => f.name === "You’re Next")?.category, "Assassin");
  assert.ok(tables.feats.every((f) => f.name && f.category));
});
