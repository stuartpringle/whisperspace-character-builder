import { test } from "node:test";
import assert from "node:assert/strict";
import { createBlankCharacter, type CharacterSheet } from "../src/model/character";
import { sheetChanges, startFromDraft } from "../src/app/draftResume";

const base = (): CharacterSheet => ({ ...createBlankCharacter(), name: "Vex", skills: { athletics: 1 } });

test("the builder counts a character the way players think", () => {
  const saved = base();
  assert.equal(sheetChanges(saved, { ...saved, updatedAt: "later", attributes: { ...saved.attributes, phys: 9 } }), 0, "timestamps and derived values don't count");
  assert.equal(sheetChanges(saved, { ...saved, skills: { athletics: 2, stealth: 1, hacking: 1 } }), 3, "one per skill rank");
  assert.equal(sheetChanges(saved, { ...saved, skills: { athletics: 1, stealth: 0 } }), 0, "a rank of 0 is no rank");
  assert.equal(sheetChanges(saved, { ...saved, feats: [{ name: "A" }, { name: "B" }] }), 2, "one per feat");
  assert.equal(sheetChanges(saved, { ...saved, nanomancy: { ...saved.nanomancy, knownEffects: ["a", "b"] } }), 2, "one per effect known");
  assert.equal(sheetChanges(saved, { ...saved, name: "Vexa", notes: "n" }), 2);
});

test("a reload offers a draft's unsaved changes, and opens the saved copy meanwhile", () => {
  const saved = base();
  const draft = { ...saved, name: "Vexa", updatedAt: "2026-12-12T10:00:00Z" };
  const started = startFromDraft(draft, saved, createBlankCharacter);
  assert.equal(started.sheet, saved);
  assert.deepEqual(started.offer, { draft, changes: 1, at: draft.updatedAt });

  const same = startFromDraft({ ...saved, updatedAt: "x" }, saved, createBlankCharacter);
  assert.equal(same.offer, null, "nothing to offer when the draft matches");
  assert.equal(same.sheet.updatedAt, "x");

  const legacy = startFromDraft(draft, null, createBlankCharacter);
  assert.equal(legacy.offer, null, "a draft from before the saved copy was kept opens as it is");
  assert.equal(legacy.saved, draft);

  const other = startFromDraft(draft, { ...saved, id: "other" }, createBlankCharacter);
  assert.equal(other.offer, null);

  const none = startFromDraft(null, saved, createBlankCharacter);
  assert.equal(none.sheet, none.saved);
  assert.equal(none.offer, null);
});
