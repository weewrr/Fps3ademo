import test from "node:test";
import assert from "node:assert/strict";
import { createRoom } from "./room.js";
import { SPAWNS } from "../src/shared/spawns.js";

function roomAt(t) {
  let now = t;
  const room = createRoom({
    now: () => now,
    random: () => 0.5,
    spawns: SPAWNS,
  });
  return { room, setNow: (v) => (now = v) };
}

test("join enforces cap, host and unique names", () => {
  const { room } = roomAt(0);
  const first = room.join("same").player;
  const second = room.join("same").player;
  assert.equal(second.name, "same (2)");
  assert.equal(room.hostId, first.id);
  for (let i = 0; i < 6; i++) assert.ok(room.join("p" + i).player);
  assert.equal(room.join("overflow").error, "full");
});

test("start spawns everyone, live state and timer", () => {
  const { room } = roomAt(1000);
  const a = room.join("a").player;
  room.join("b");
  const out = room.start(a.id);
  assert.equal(out.messages.length, 2);
  assert.equal(room.state, "live");
  const snap = room.snapshot();
  assert.equal(snap.players.length, 2);
  assert.ok(snap.remaining > 590000);
  assert.ok(snap.players.every((p) => p.alive && p.hp === 100));
  assert.ok(snap.players.every((p) => p.protect === true));
});

test("damage, kill, score and respawn are server owned", () => {
  const { room, setNow } = roomAt(0);
  const a = room.join("a").player;
  const b = room.join("b").player;
  room.start(a.id);
  setNow(2500);
  const target = room.get(b.id);
  const bx = target.pos[0];
  const by = target.pos[1];
  const bz = target.pos[2];
  room.setState(a.id, {
    pos: [bx, by, bz + 5],
    yaw: 0,
    pitch: 0,
    flags: {},
  });
  const messages = [];
  for (let i = 0; i < 4; i++) {
    setNow(2500 + i * 100);
    const out = room.fire(a.id, {
      origin: [bx, by + 1.2, bz + 5],
      dir: [0, 0, -1],
      renderTime: 2500 + i * 100,
    });
    messages.push(...out.messages);
  }
  assert.ok(messages.some((m) => m.msg.type === "death"));
  const dead = room.snapshot().players.find((p) => p.id === b.id);
  assert.equal(dead.alive, false);
  assert.equal(room.get(a.id).score, 1);
  setNow(5900);
  room.tick();
  const back = room.snapshot().players.find((p) => p.id === b.id);
  assert.equal(back.alive, true);
  assert.equal(back.hp, 100);
});

test("walls uploaded by the host block bullets", () => {
  const { room, setNow } = roomAt(0);
  const a = room.join("a").player;
  const b = room.join("b").player;
  room.start(a.id);
  setNow(2500);
  const target = room.get(b.id);
  const bx = target.pos[0];
  const by = target.pos[1];
  const bz = target.pos[2];
  room.setState(a.id, {
    pos: [bx, by, bz + 5],
    yaw: 0,
    pitch: 0,
    flags: {},
  });
  assert.equal(
    room.setColliders(a.id, [[bx - 1, 0, bz + 0.4, bx + 1, 2, bz + 0.6]]),
    true,
  );
  const out = room.fire(a.id, {
    origin: [bx, by + 1.2, bz + 5],
    dir: [0, 0, -1],
    renderTime: 2500,
  });
  assert.ok(!out.messages.some((m) => m.msg.type === "damaged"));
  assert.equal(room.get(b.id).hp, 100);
});

test("non-host collider uploads are ignored", () => {
  const { room } = roomAt(0);
  const a = room.join("a").player;
  room.join("b");
  const b = room.players()[1];
  assert.equal(room.setColliders(b.id, []), false);
  assert.equal(room.setColliders(a.id, [[0, 0, 0, 1, 1, 1]]), true);
});

test("host migration and late join info", () => {
  const { room } = roomAt(0);
  const a = room.join("a").player;
  room.join("b");
  const out = room.leave(a.id);
  assert.equal(room.hostId, room.players()[0].id);
  assert.ok(out.messages.some((m) => m.msg.type === "hostChanged"));

  const { room: room2 } = roomAt(0);
  const host = room2.join("host").player;
  room2.start(host.id);
  const late = room2.join("late").player;
  assert.ok(late);
  const snap = room2.snapshot();
  assert.equal(snap.players.length, 2);
  const info = room2.join("third");
  assert.ok(info.player);
});

test("match ends on time and on score limit", () => {
  const { room, setNow } = roomAt(0);
  const a = room.join("a").player;
  room.start(a.id);
  setNow(600001);
  const out = room.tick();
  assert.ok(out.messages.some((m) => m.msg.type === "matchEnd"));
  assert.equal(room.state, "ended");

  const { room: room2 } = roomAt(0);
  const b = room2.join("b").player;
  room2.start(b.id);
  room2.get(b.id).score = 25;
  const out2 = room2.tick();
  const end = out2.messages.find((m) => m.msg.type === "matchEnd");
  assert.equal(end.msg.reason, "score");
});
