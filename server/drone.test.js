import test from "node:test";
import assert from "node:assert/strict";
import { createDroneDirector } from "./drone.js";

const players = [
  { id: 1, pos: [0, 0, 0], alive: true, protectUntil: 0, score: 0 },
  { id: 2, pos: [20, 0, 0], alive: true, protectUntil: 0, score: 5 },
];

test("spawns after 20s and targets the nearest player", () => {
  const d = createDroneDirector({ random: () => 0.5 });
  const out = d.update({ now: 25000, matchStartedAt: 0, players, colliders: [] });
  assert.equal(out.spawns.length, 1);
  assert.equal(out.states.length, 1);
  assert.equal(out.states[0].targetId, 1);
  assert.equal(out.states[0].mode, "telegraph");
});

test("does not spawn before 20s and ignores protected players", () => {
  const d = createDroneDirector({ random: () => 0.5 });
  assert.equal(
    d.update({ now: 19000, matchStartedAt: 0, players, colliders: [] }).spawns
      .length,
    0,
  );
  const protectedPlayers = players.map((p) => ({ ...p, protectUntil: 999999 }));
  assert.equal(
    d.update({ now: 25000, matchStartedAt: 0, players: protectedPlayers, colliders: [] })
      .spawns.length,
    1,
  );
  assert.equal(d.states()[0].targetId, null);
});

test("telegraph then fires and can damage a player", () => {
  const d = createDroneDirector({ random: () => 0.5 });
  d.update({ now: 25000, matchStartedAt: 0, players, colliders: [] });
  const telegraph = d.update({ now: 25500, matchStartedAt: 0, players, colliders: [] });
  assert.equal(telegraph.states[0].mode, "telegraph");
  d.update({ now: 26000, matchStartedAt: 0, players, colliders: [] });
  const firing = d.update({ now: 27000, matchStartedAt: 0, players, colliders: [] });
  assert.ok(firing.shots.length >= 1);
  assert.ok(firing.hits.length >= 1);
  assert.equal(firing.hits[0].playerId, 1);
  assert.equal(firing.hits[0].damage, 5);
});

test("drones can be damaged and removed with no score", () => {
  const d = createDroneDirector({ random: () => 0.5 });
  d.update({ now: 25000, matchStartedAt: 0, players, colliders: [] });
  const id = d.states()[0].id;
  assert.equal(d.damage(id, 10), false);
  assert.equal(d.states()[0].hp, 30);
  assert.equal(d.damage(id, 30), true);
  assert.equal(d.states().length, 0);
});

test("drones retreat after their lifetime", () => {
  const d = createDroneDirector({ random: () => 0.9 });
  d.update({ now: 25000, matchStartedAt: 0, players, colliders: [] });
  d.update({ now: 86000, matchStartedAt: 0, players, colliders: [] });
  assert.equal(d.states().length, 0);
});
