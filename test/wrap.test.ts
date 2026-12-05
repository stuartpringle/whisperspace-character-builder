import assert from "node:assert/strict";
import { test } from "node:test";
import { wrapWords } from "../src/export/pdf/wrap.ts";

const fits = (max: number) => (line: string) => line.length <= max;
const ellipsize = (max: number) => (line: string) => {
  let out = line;
  while (out.length > 1 && `${out}…`.length > max) out = out.slice(0, -1).trimEnd();
  return `${out}…`;
};

test("fills every line before stopping", () => {
  assert.deepEqual(wrapWords("alpha beta gamma delta epsilon", 2, fits(16), ellipsize(16)), ["alpha beta gamma", "delta epsilon"]);
});

test("the last line gets an ellipsis when text is left over", () => {
  assert.deepEqual(wrapWords("alpha beta gamma delta epsilon zeta", 2, fits(16), ellipsize(16)), ["alpha beta gamma", "delta epsilon…"]);
});

test("one line: overflow is marked, not silently cut", () => {
  assert.deepEqual(wrapWords("alpha beta gamma", 1, fits(12), ellipsize(12)), ["alpha beta…"]);
});

test("short text is untouched", () => {
  assert.deepEqual(wrapWords("alpha", 3, fits(12), ellipsize(12)), ["alpha"]);
  assert.deepEqual(wrapWords("   ", 3, fits(12), ellipsize(12)), []);
});

test("a single over-long word is shortened", () => {
  assert.deepEqual(wrapWords("supercalifragilistic", 2, fits(8), ellipsize(8)), ["superca…"]);
});
