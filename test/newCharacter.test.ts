import test from "node:test";
import assert from "node:assert/strict";
import { createNewCharacter, startingCreditsFor } from "../src/model/character";

test("a new character starts with rolled credits (1d12 × 50 + 800)", () => {
  assert.equal(createNewCharacter(() => 0).credits, 850);
  assert.equal(createNewCharacter(() => 0.9999).credits, 1400);
  for (let i = 0; i < 200; i++) {
    const credits = createNewCharacter().credits ?? 0;
    assert.ok(credits >= startingCreditsFor(1) && credits <= startingCreditsFor(12) && credits % 50 === 0, String(credits));
  }
});
