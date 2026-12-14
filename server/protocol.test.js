import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeName,
  isFiniteVec3,
  normalizeDir,
  clampToBounds,
} from "../src/shared/protocol.js";

test("sanitizeName trims, strips control/html and caps length", () => {
  assert.equal(sanitizeName("  <b>Ash</b>\u0000  "), "bAsh/b");
  assert.equal(sanitizeName(""), "Breacher");
  assert.equal(sanitizeName("   "), "Breacher");
  assert.equal(sanitizeName("x".repeat(40)).length, 16);
});

test("isFiniteVec3 rejects bad vectors", () => {
  assert.equal(isFiniteVec3([1, 2, 3]), true);
  assert.equal(isFiniteVec3([1, NaN, 3]), false);
  assert.equal(isFiniteVec3([1, 2]), false);
  assert.equal(isFiniteVec3("1,2,3"), false);
});

test("normalizeDir normalizes and rejects zero", () => {
  assert.deepEqual(normalizeDir([0, 0, 2]), [0, 0, 1]);
  assert.equal(normalizeDir([0, 0, 0]), null);
  assert.equal(normalizeDir([NaN, 0, 1]), null);
});

test("clampToBounds clamps all axes", () => {
  const bounds = { min: [-40, 0, -30], max: [40, 30, 30] };
  assert.deepEqual(clampToBounds([99, -1, -99], bounds), [40, 0, -30]);
});
