import assert from "node:assert/strict";
import { test } from "node:test";
import { activeArmour, armourList, withArmours } from "../src/model/armour.ts";

test("list fills missing ids and falls back to the legacy single armour", () => {
  assert.deepEqual(armourList({ armours: [{ name: "A" }, { id: "b", name: "B" }] }).map((a) => a.id), ["armour-0", "b"]);
  assert.deepEqual(armourList({ armour: { name: "Old" } }), [{ name: "Old", id: "equipped" }]);
  assert.deepEqual(armourList({}), []);
});

test("active armour: equipped id, else legacy armour, else first", () => {
  const armours = [{ id: "a", name: "A" }, { id: "b", name: "B" }];
  assert.equal(activeArmour({ armours, equippedArmourId: "b" })?.name, "B");
  assert.equal(activeArmour({ armours, equippedArmourId: "gone" })?.name, "A");
  assert.equal(activeArmour({ armours, armour: { id: "b", name: "B" } })?.name, "B");
  assert.equal(activeArmour({ armours: [] }), undefined);
});

test("withArmours keeps the equipped entry or equips the first", () => {
  const armours = [{ id: "a" }, { id: "b" }];
  assert.deepEqual(withArmours(armours, "b"), { armours, armour: { id: "b" }, equippedArmourId: "b" });
  assert.equal(withArmours(armours, "removed").equippedArmourId, "a");
  assert.deepEqual(withArmours([], "a"), { armours: [], armour: undefined, equippedArmourId: undefined });
});
