import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { parseRulesTables } from "../src/model/rulesTables.ts";

// The published rules from the rules-api checkout beside this repo: there in the workspace (so the
// deploy checks run this), not on CI, whose read token covers only sdk and core.
const RULES = new URL("../../rules-api/public/rules-api/latest/rules.json", import.meta.url);
const noRules = existsSync(RULES) ? false : "no rules-api checkout beside the builder (CI)";

test("reads backgrounds, motivations and feats from the rules", { skip: noRules }, () => {
  const rules = JSON.parse(readFileSync(RULES, "utf8"));
  const tables = parseRulesTables(rules);
  assert.ok(tables.backgrounds.length > 5);
  assert.ok(tables.motivations.length > 5);
  const nanomancy = tables.feats.find((f) => f.name === "Nanomancy");
  assert.deepEqual(nanomancy && { category: nanomancy.category, requirement: nanomancy.requirement }, { category: "Nanomancy", requirement: "MENT 2" });
  assert.ok(nanomancy!.description.length > 20);
  assert.equal(tables.feats.find((f) => f.name === "You’re Next")?.category, "Assassin");
  assert.ok(tables.feats.every((f) => f.name && f.category));
});
