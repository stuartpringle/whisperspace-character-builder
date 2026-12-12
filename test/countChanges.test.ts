import { test } from "node:test";
import assert from "node:assert/strict";
import { countChanges } from "../src/ui/countChanges";

test("one change per field", () => {
  assert.equal(countChanges({ name: "A", blurb: "x" }, { name: "A", blurb: "x" }), 0);
  assert.equal(countChanges({ name: "A", blurb: "x" }, { name: "B", blurb: "y" }), 2);
  assert.equal(countChanges({ name: "A", cover: "c" }, { name: "A" }), 1, "a field cleared");
});

test("rows with ids: added, removed, changed, and a reorder counts once", () => {
  const a = { id: "a", title: "Act 1" };
  const b = { id: "b", title: "Act 2" };
  assert.equal(countChanges({ sections: [a, b] }, { sections: [a, b] }), 0);
  assert.equal(countChanges({ sections: [a] }, { sections: [a, b] }), 1);
  assert.equal(countChanges({ sections: [a, b] }, { sections: [b] }), 1);
  assert.equal(countChanges({ sections: [a, b] }, { sections: [{ ...a, title: "Opening" }, b] }), 1);
  assert.equal(countChanges({ sections: [a, b] }, { sections: [b, a] }), 1);
  assert.equal(countChanges({ sections: [a, b] }, { sections: [{ ...b, notes: "n" }, { id: "c", title: "New" }] }), 3);
});

test("rows without ids are matched by place; a list of plain values is one field", () => {
  assert.equal(countChanges({ rows: [{ n: 1 }, { n: 2 }] }, { rows: [{ n: 1 }, { n: 3 }, { n: 4 }] }), 2);
  assert.equal(countChanges({ tags: ["x", "y"] }, { tags: ["x", "z", "w"] }), 1);
});
