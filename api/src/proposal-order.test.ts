import assert from "node:assert/strict";
import test from "node:test";
import { clampPosition } from "./proposal-order.js";

test("a drop index stays inside the destination column", () => {
  assert.equal(clampPosition(0, 0), 0);
  assert.equal(clampPosition(0, 3), 0);
  assert.equal(clampPosition(2, 3), 2);
  assert.equal(clampPosition(9, 3), 3);
  assert.equal(clampPosition(-1, 3), null);
  assert.equal(clampPosition(1.5, 3), null);
});
