import test from "node:test";
import assert from "node:assert/strict";
import { raySphere, rayCapsule, rayAabb, sampleHistory } from "../src/shared/ray.js";

test("raySphere hits and misses", () => {
  const hit = raySphere([0, 0, 0], [0, 0, 1], [0, 0, 5], 1);
  assert.ok(hit && Math.abs(hit.t - 4) < 1e-6);
  assert.equal(raySphere([0, 0, 0], [0, 1, 0], [0, 0, 5], 1), null);
  assert.equal(raySphere([0, 0, 0], [0, 0, -1], [0, 0, 5], 1), null);
});

test("rayCapsule hits body, respects radius", () => {
  const hit = rayCapsule([0, 1, 0], [0, 0, 1], [0, 0, 5], 1.8, 0.32);
  assert.ok(hit && hit.t > 4.5 && hit.t < 5.1);
  assert.equal(rayCapsule([2, 1, 0], [0, 0, 1], [0, 0, 5], 1.8, 0.32), null);
});

test("rayCapsule hits the top cap", () => {
  const hit = rayCapsule([0, 5, 0], [0, -1, 0], [0, 0, 0], 1.8, 0.32);
  assert.ok(hit && hit.t > 3 && hit.t < 4);
});

test("rayAabb returns entry distance", () => {
  assert.ok(
    Math.abs(rayAabb([0, 0, 0], [0, 0, 1], [-1, -1, 5], [1, 1, 6]) - 5) < 1e-6,
  );
  assert.equal(
    rayAabb([0, 0, 0], [0, 0, -1], [-1, -1, 5], [1, 1, 6]),
    null,
  );
  assert.equal(
    rayAabb([0, 0, 0], [1, 0, 0], [-1, -1, 5], [1, 1, 6]),
    null,
  );
});

test("sampleHistory interpolates and clamps", () => {
  const h = [
    { t: 100, pos: [0, 0, 0] },
    { t: 200, pos: [10, 0, 0] },
  ];
  assert.deepEqual(sampleHistory(h, 150), [5, 0, 0]);
  assert.deepEqual(sampleHistory(h, 50), [0, 0, 0]);
  assert.deepEqual(sampleHistory(h, 250), [10, 0, 0]);
  assert.equal(sampleHistory([], 1), null);
});
