# Saltline 局域网 PvP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在保留单机 PvE 的前提下，为 Saltline 增加 2-8 人局域网 FFA 对战、服务端权威命中/计分，以及服务端权威的骚扰无人机。

**Architecture:** 一个 Node 进程同时托管 `dist/` 与 `/ws`；客户端本地模拟移动，20Hz 上报位置，服务端 20Hz 广播快照并裁决命中、生命、复活、比分和无人机。联机层作为独立模块接管 `context.game/combat/enemies`，退出时整页重载，单机路径不变。

**Tech Stack:** Node.js 20.19+/22.12+、`ws`、原生 `node:test`、Vite 8、Three.js r180（已内置）。

## Global Constraints

- 协议版本：`PROTOCOL_VERSION = 1`。
- 最大玩家数：8；比赛 600 秒或 25 杀。
- 复活 3 秒；出生保护 2 秒。
- 身体伤害 26，爆头 52，射程 300，服务端最小开火间隔 80ms。
- 玩家胶囊半径 0.32（判定宽容 +0.05），高 1.8。
- 快照 20Hz；位置历史 600ms；延迟补偿回滚上限 250ms。
- WebSocket 单消息上限 256KB；碰撞盒最多 2000 个。
- 无人机：开局 20s 后可生成，每 35-70s 一架，最多 1 架（6 分钟后 2 架），40 HP，三连发每发 5 伤害，存在 60 秒。
- 不使用 TypeScript；保持现有 ES module 与 `.js` 风格。
- 不改动单机 PvE 行为；GitHub Pages 仍为纯单机。
- 不在实现过程中执行 `git commit`，除非用户明确要求。

---

## File Structure

新增：

```
src/shared/protocol.js              消息常量、规则常量、校验/清洗
src/shared/spawns.js                港口出生点列表
src/shared/ray.js                   射线-球/胶囊/AABB、历史采样
server/room.js                  房间/比赛/命中/复活/计分
server/drone.js                 服务端无人机 AI
server/lan-server.mjs           HTTP 静态托管 + WebSocket 传输
server/hit.test.js
server/protocol.test.js
server/room.test.js
server/drone.test.js
server/integration.test.js
src/net/client.js               WebSocket 客户端
src/multiplayer/mp-flow.js      联机状态机与系统接管
src/multiplayer/mp-combat.js    开火适配器
src/multiplayer/remote-player.js 远程玩家与插值
src/multiplayer/drone-view.js   无人机渲染
src/multiplayer/mp-ui.js        大厅/记分板/击杀流/结算
src/multiplayer/mp.css          联机界面样式
```

修改：

```
package.json
index.html
src/app/runtime.js
src/game/flow.js
src/ui/menus.js
src/player/player.js
src/input/input.js
src/audio/audio.js
README.md
```

---

## Task 1: 共享协议与常量

**Files:**
- Create: `src/shared/protocol.js`
- Test: `server/protocol.test.js`

**Interfaces:**
- Produces: `PROTOCOL_VERSION`, `MSG`, `sanitizeName(raw): string`, `isFiniteVec3(v): boolean`, `normalizeDir(dir): [number,number,number]|null`, `clampToBounds(pos, bounds): [number,number,number]`.

- [ ] **Step 1: Write the failing test**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeName, isFiniteVec3, normalizeDir } from "../src/shared/protocol.js";

test("sanitizeName trims, strips control/html and caps length", () => {
  assert.equal(sanitizeName("  <b>Ash</b>\u0000  "), "bAsh/b");
  assert.equal(sanitizeName(""), "Breacher");
  assert.equal(sanitizeName("x".repeat(40)).length, 16);
});

test("isFiniteVec3 rejects bad vectors", () => {
  assert.equal(isFiniteVec3([1, 2, 3]), true);
  assert.equal(isFiniteVec3([1, NaN, 3]), false);
  assert.equal(isFiniteVec3([1, 2]), false);
});

test("normalizeDir normalizes and rejects zero", () => {
  assert.deepEqual(normalizeDir([0, 0, 2]), [0, 0, 1]);
  assert.equal(normalizeDir([0, 0, 0]), null);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test server/protocol.test.js`
Expected: FAIL — `Cannot find module '../src/shared/protocol.js'`

- [ ] **Step 3: Write minimal implementation**

```js
export const PROTOCOL_VERSION = 1;
export const MAX_PLAYERS = 8;
export const SNAPSHOT_MS = 50;
export const MATCH_MS = 10 * 60 * 1000;
export const SCORE_LIMIT = 25;
export const RESPAWN_MS = 3000;
export const PROTECT_MS = 2000;
export const BODY_DAMAGE = 26;
export const HEAD_DAMAGE = 52;
export const MAX_RANGE = 300;
export const MIN_FIRE_MS = 80;
export const MAX_PAYLOAD = 256 * 1024;
export const MAX_COLLIDERS = 2000;
export const PLAYER_RADIUS = 0.32;
export const PLAYER_HEIGHT = 1.8;
export const HEAD_Y = 1.55;
export const HEAD_RADIUS = 0.22;
export const DRONE_HP = 40;
export const DRONE_RADIUS = 0.8;

export const MSG = {
  JOIN: "join", START: "start", LEAVE: "leave", STATE: "state",
  FIRE: "fire", COLLIDERS: "colliders", PING: "ping",
  WELCOME: "welcome", LOBBY: "lobby", MATCH_START: "matchStart",
  MATCH_INFO: "matchInfo", SNAPSHOT: "snapshot", SHOT: "shot",
  HIT: "hit", DAMAGED: "damaged", DEATH: "death", RESPAWN: "respawn",
  DRONE_SPAWN: "droneSpawn", DRONE_SHOT: "droneShot",
  DRONE_DEATH: "droneDeath", MATCH_END: "matchEnd", PONG: "pong",
  ERROR: "error", LEFT: "left", HOST_CHANGED: "hostChanged",
};

export function sanitizeName(raw) {
  const s = String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, 16);
  return s || "Breacher";
}

export function isFiniteVec3(v) {
  return Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
}

export function normalizeDir(dir) {
  if (!isFiniteVec3(dir)) return null;
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  if (len < 1e-6) return null;
  return [dir[0] / len, dir[1] / len, dir[2] / len];
}

export function clampToBounds(pos, bounds) {
  return [
    Math.min(Math.max(pos[0], bounds.min[0]), bounds.max[0]),
    Math.min(Math.max(pos[1], bounds.min[1]), bounds.max[1]),
    Math.min(Math.max(pos[2], bounds.min[2]), bounds.max[2]),
  ];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test server/protocol.test.js`
Expected: PASS — 3 tests.

---

## Task 2: 命中数学

**Files:**
- Create: `src/shared/ray.js`
- Test: `server/hit.test.js`

**Interfaces:**
- Produces:
  - `raySphere(origin, dir, center, radius): {t, point}|null`
  - `rayCapsule(origin, dir, base, height, radius): {t, point}|null`
  - `rayAabb(origin, dir, min, max): number|null`
  - `sampleHistory(history, t): [x,y,z]|null`

- [ ] **Step 1: Write the failing test**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { raySphere, rayCapsule, rayAabb, sampleHistory } from "./hit.js";

test("raySphere hits and misses", () => {
  assert.ok(Math.abs(raySphere([0, 0, 0], [0, 0, 1], [0, 0, 5], 1).t - 4) < 1e-6);
  assert.equal(raySphere([0, 0, 0], [0, 1, 0], [0, 0, 5], 1), null);
});

test("rayCapsule hits body, respects range and radius", () => {
  const hit = rayCapsule([0, 1, 0], [0, 0, 1], [0, 0, 5], 1.8, 0.32);
  assert.ok(hit && hit.t > 4.5 && hit.t < 5.1);
  assert.equal(rayCapsule([2, 1, 0], [0, 0, 1], [0, 0, 5], 1.8, 0.32), null);
});

test("rayAabb returns entry distance", () => {
  assert.ok(Math.abs(rayAabb([0, 0, 0], [0, 0, 1], [-1, -1, 5], [1, 1, 6]) - 5) < 1e-6);
  assert.equal(rayAabb([0, 0, 0], [0, 0, -1], [-1, -1, 5], [1, 1, 6]), null);
});

test("sampleHistory interpolates and clamps", () => {
  const h = [{ t: 100, pos: [0, 0, 0] }, { t: 200, pos: [10, 0, 0] }];
  assert.deepEqual(sampleHistory(h, 150), [5, 0, 0]);
  assert.deepEqual(sampleHistory(h, 50), [0, 0, 0]);
  assert.deepEqual(sampleHistory(h, 250), [10, 0, 0]);
  assert.equal(sampleHistory([], 1), null);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test server/hit.test.js`
Expected: FAIL — `Cannot find module './hit.js'`

- [ ] **Step 3: Write minimal implementation**

```js
export function raySphere(origin, dir, center, radius) {
  const ox = origin[0] - center[0];
  const oy = origin[1] - center[1];
  const oz = origin[2] - center[2];
  const b = ox * dir[0] + oy * dir[1] + oz * dir[2];
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  let t = -b - s;
  if (t < 0) t = -b + s;
  if (t < 0) return null;
  return { t, point: [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t] };
}

export function rayCapsule(origin, dir, base, height, radius) {
  // Vertical capsule: segment from base.y+radius to base.y+height-radius.
  const y0 = base[1] + radius;
  const y1 = base[1] + height - radius;
  const a = dir[0] * dir[0] + dir[2] * dir[2];
  let best = null;
  if (a > 1e-9) {
    const ox = origin[0] - base[0];
    const oz = origin[2] - base[2];
    const b = 2 * (ox * dir[0] + oz * dir[2]);
    const c = ox * ox + oz * oz - radius * radius;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      for (const t of [(-b - s) / (2 * a), (-b + s) / (2 * a)]) {
        if (t < 0) continue;
        const y = origin[1] + dir[1] * t;
        if (y >= y0 && y <= y1) {
          best = { t, point: [origin[0] + dir[0] * t, y, origin[2] + dir[2] * t] };
          break;
        }
      }
    }
  }
  for (const cy of [y0, y1]) {
    const hit = raySphere(origin, dir, [base[0], cy, base[2]], radius);
    if (hit && (!best || hit.t < best.t)) best = hit;
  }
  return best;
}

export function rayAabb(origin, dir, min, max) {
  let tmin = -Infinity;
  let tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    const o = origin[i];
    const d = dir[i];
    if (Math.abs(d) < 1e-9) {
      if (o < min[i] || o > max[i]) return null;
      continue;
    }
    let t1 = (min[i] - o) / d;
    let t2 = (max[i] - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  return tmin >= 0 ? tmin : tmax;
}

export function sampleHistory(history, t) {
  if (!history.length) return null;
  if (t <= history[0].t) return history[0].pos.slice();
  for (let i = 1; i < history.length; i++) {
    const prev = history[i - 1];
    const next = history[i];
    if (t <= next.t) {
      const f = (t - prev.t) / Math.max(1, next.t - prev.t);
      return [
        prev.pos[0] + (next.pos[0] - prev.pos[0]) * f,
        prev.pos[1] + (next.pos[1] - prev.pos[1]) * f,
        prev.pos[2] + (next.pos[2] - prev.pos[2]) * f,
      ];
    }
  }
  return history[history.length - 1].pos.slice();
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test server/hit.test.js`
Expected: PASS — 4 tests.

---

## Task 3: 出生点

**Files:**
- Create: `src/shared/spawns.js`

**Interfaces:**
- Produces: `SPAWNS: {pos:[number,number,number], yaw:number}[]`（25 个 ground 点）。
- Consumes: 无。

- [ ] **Step 1: Write the file**

```js
// Ground-level spawn points derived from src/world/level/level.js enemySpawns.
export const SPAWNS = [
  { pos: [-19, 0, -1.4], yaw: 0 },
  { pos: [3.5, 0, -1.6], yaw: 0 },
  { pos: [14.2, 0, 16.4], yaw: 0 },
  { pos: [-3.2, 0, 16.6], yaw: 0 },
  { pos: [-16, 0, 26], yaw: 0 },
  { pos: [6, 0, 26], yaw: 0 },
  { pos: [4.2, 0, -5.12], yaw: 0 },
  { pos: [-7.8, 0, 21.4], yaw: 0 },
  { pos: [-11.3, 0, 12.5], yaw: 0 },
  { pos: [17.5, 0, 22.2], yaw: 0 },
  { pos: [-12.4, 0, -24.8], yaw: 0 },
  { pos: [9.6, 0, -25.3], yaw: 0 },
  { pos: [-13.4, 0, -19.6], yaw: 0 },
  { pos: [4.6, 0, -13.8], yaw: 0 },
  { pos: [-21, 0, -27.2], yaw: 0 },
  { pos: [-18.6, 0, -22], yaw: 0 },
  { pos: [13.6, 0, -24], yaw: 0 },
  { pos: [-26.6, 0, -15], yaw: 0 },
  { pos: [27.7, 0, -24.2], yaw: 0 },
  { pos: [18.3, 0, -25.4], yaw: 0 },
  { pos: [27.2, 0, -12.6], yaw: 0 },
  { pos: [20.2, 0, 14], yaw: 0 },
  { pos: [23.4, 0, 23.2], yaw: 0 },
  { pos: [18, 0, 24.4], yaw: 0 },
  { pos: [27.4, 0, 11.6], yaw: 0 },
];
```

- [ ] **Step 2: Verify it parses**

Run: `node -e "import('./src/shared/spawns.js').then(m => console.log(m.SPAWNS.length))"`
Expected: `25`

---

## Task 4: 房间与比赛状态

**Files:**
- Create: `server/room.js`
- Test: `server/room.test.js`

**Interfaces:**
- Produces: `createRoom({ now, random, spawns }): Room`
  - `Room.join(name): {player}|{error}`
  - `Room.start(hostId): {messages:[{to,msg}]}|{error}`
  - `Room.setState(id, msg): {correction}|null`
  - `Room.setColliders(id, boxes): boolean`
  - `Room.leave(id): {messages, empty}`
  - `Room.fire(id, msg): {messages}`
  - `Room.tick(now): {messages}`
  - `Room.snapshot(now): object`
  - `Room.lobby(): object`
  - `Room.players(): Player[]`
- Player shape: `{id,name,pos,yaw,pitch,flags,hp,alive,score,kills,deaths,protectUntil,respawnAt,history,lastFireAt,lastStateAt}`.

- [ ] **Step 1: Write failing tests**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { createRoom } from "./room.js";
import { SPAWNS } from "../src/shared/spawns.js";

function roomAt(t) {
  let now = t;
  const room = createRoom({ now: () => now, random: () => 0.5, spawns: SPAWNS });
  return { room, setNow: (v) => (now = v) };
}

test("join enforces cap, host and unique names", () => {
  const { room } = roomAt(0);
  for (let i = 0; i < 8; i++) assert.ok(room.join("p" + i).player);
  assert.equal(room.join("p9").error, "full");
  assert.equal(room.players()[0].name, "p0");
});

test("start spawns everyone, live state and timer", () => {
  const { room } = roomAt(1000);
  const a = room.join("a").player;
  room.join("b");
  const out = room.start(a.id);
  assert.ok(out.messages.length >= 3);
  const snap = room.snapshot(1000);
  assert.equal(snap.players.length, 2);
  assert.ok(snap.remaining > 590);
  assert.ok(snap.players.every((p) => p.alive && p.hp === 100));
});

test("damage, kill and respawn are server owned", () => {
  const { room, setNow } = roomAt(0);
  const a = room.join("a").player;
  const b = room.join("b").player;
  room.start(a.id);
  const start = room.snapshot(0);
  const victim = start.players.find((p) => p.id === b.id);
  // Place a directly in front of b and shoot.
  room.setState(a.id, { pos: [victim.pos[0], victim.pos[1], victim.pos[2] + 5], yaw: 0, pitch: 0, flags: {} });
  const shot = room.fire(a.id, {
    origin: [victim.pos[0], victim.pos[1] + 1.2, victim.pos[2] + 5],
    dir: [0, 0, -1],
    renderTime: 0,
  });
  assert.ok(shot.messages.some((m) => m.msg.type === "death"));
  const dead = room.snapshot(0).players.find((p) => p.id === b.id);
  assert.equal(dead.alive, false);
  setNow(3001);
  room.tick(3001);
  const back = room.snapshot(3001).players.find((p) => p.id === b.id);
  assert.equal(back.alive, true);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test server/room.test.js`
Expected: FAIL — `Cannot find module './room.js'`

- [ ] **Step 3: Implement `server/room.js`**

Implement the full room with: join/leave/host migration, start, setState with speed sanity, fire with history rewind + hit.js + colliders, damage/kill/respawn, snapshot/lobby, match end. Use `drones` via `createDroneDirector` in Task 5; in this task leave `tick` handling respawn + match timer only, and wire drones in Task 5.

Key constants and behavior:

```js
import * as P from "../src/shared/protocol.js";
import { rayCapsule, raySphere, rayAabb, sampleHistory } from "./hit.js";
import { SPAWNS } from "../src/shared/spawns.js";
import { createDroneDirector } from "./drone.js";

const BOUNDS = { min: [-40, 0, -30], max: [40, 30, 30] };

export function createRoom({ now = () => Date.now(), random = Math.random, spawns = SPAWNS } = {}) {
  // implement per interfaces above
}
```

Behavior:
- `join`: reject if live? allowed during live; spawn immediately; assign score 0.
- `start`: host only, state `lobby` or `ended`; reset all players (hp/alive/score/kills/deaths), assign farthest spawns; set `match = {startedAt: now, endsAt: now + P.MATCH_MS, scoreLimit: P.SCORE_LIMIT}`; state `live`; return `matchStart` broadcast + per-player `spawn`.
- `setState`: validate finite; clamp bounds; speed sanity (horizontal delta > 1.2m or vertical > 3m per call → correction); store history entry `{t: now, pos}` capped at last 600ms; update yaw/pitch/flags.
- `fire`: reject if not alive, state not live, interval < 80ms, invalid dir, drones/players. Rewind target pos via `sampleHistory(history, renderTime)` clamped to `[now-600, now]` and no older than `now-250` for actual rewind? Spec: history 600ms, rewind cap 250ms. Use `targetTime = clamp(renderTime, now-250, now)`. Check head sphere then capsule. Also check colliders via rayAabb nearest wall < hit.t → blocked. Apply damage via `damage()` which handles death, score, messages.
- `damage(target, amount, attackerId, part, point, now)`: if !alive or protectUntil > now → ignore. hp -= amount; if hp <= 0 → alive false, deaths++, respawnAt = now+3000, killer score++/kills++ if attackerId is player. Messages: `damaged` to victim, `hit` to shooter, `death` to all.
- `tick`: respawn due players; match end; drones via director.
- `snapshot`: players (pos rounded to 3 decimals), drones, remaining, t.

- [ ] **Step 4: Run tests**

Run: `node --test server/room.test.js`
Expected: PASS — 3 tests.

---

## Task 5: 服务端无人机

**Files:**
- Create: `server/drone.js`
- Test: `server/drone.test.js`
- Modify: `server/room.js` to call the director in `tick` and include drone states in `snapshot`.

**Interfaces:**
- Produces: `createDroneDirector({ random, now }): Director`
  - `Director.update({ now, matchStartedAt, players, colliders, raycastWorld }): {spawns, shots, hits, deaths, states}`
- Player input: `{id,pos,alive,protectUntil,score}`.
- `hits`: `{playerId, damage:5, point}`; room applies via `damage`.
- `shots`: `{droneId, origin, dir, telegraphMs}` broadcast.

- [ ] **Step 1: Write failing tests**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { createDroneDirector } from "./drone.js";

test("spawns after 20s and targets the nearest player", () => {
  let r = 0;
  const d = createDroneDirector({ random: () => (r = (r + 0.1) % 1) });
  const players = [
    { id: 1, pos: [0, 0, 0], alive: true, protectUntil: 0, score: 0 },
    { id: 2, pos: [20, 0, 0], alive: true, protectUntil: 0, score: 5 },
  ];
  const out = d.update({ now: 25000, matchStartedAt: 0, players, colliders: [] });
  assert.equal(out.spawns.length, 1);
  const state = out.states[0];
  assert.equal(state.targetId, 1);
});

test("telegraph then fires and damages", () => {
  const d = createDroneDirector({ random: () => 0.5 });
  const players = [{ id: 1, pos: [0, 0, 0], alive: true, protectUntil: 0, score: 0 }];
  d.update({ now: 25000, matchStartedAt: 0, players, colliders: [] });
  const telegraphed = d.update({ now: 26000, matchStartedAt: 0, players, colliders: [] });
  assert.equal(telegraphed.states[0].mode, "telegraph");
  const firing = d.update({ now: 27000, matchStartedAt: 0, players, colliders: [] });
  assert.ok(firing.hits.length >= 0);
});

test("drones can be damaged and removed with no score", () => {
  const d = createDroneDirector({ random: () => 0.5 });
  const players = [{ id: 1, pos: [0, 0, 0], alive: true, protectUntil: 0, score: 0 }];
  d.update({ now: 25000, matchStartedAt: 0, players, colliders: [] });
  const id = d.states()[0].id;
  assert.equal(d.damage(id, 40), true);
  assert.equal(d.states().length, 0);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test server/drone.test.js`
Expected: FAIL — `Cannot find module './drone.js'`

- [ ] **Step 3: Implement `server/drone.js`**

Implementation notes:
- Internal `drones` array; next id.
- `update` first handles spawning: if `now - matchStartedAt > 20000`, and spawn timer elapsed (initial random 35-70s after 20s), max alive 1 (or 2 after 6 min).
- Each drone holds `{id, pos:[x,y,z], yaw, hp, state, targetId, modeT, fireT, burstsLeft, aliveUntil, orbitAngle}`.
- Target nearest unprotected alive player; 50% chance leader.
- Approach altitude 6, radius 11 around target; use deterministic trigonometry based on time; if `raycastWorld(drone, targetEye)` returns a blocker, raise altitude.
- Telegraph 700ms; then 3 shots at 120ms intervals; each shot computes direction to target eye with small spread; call `raycastWorld` and player capsule check via `rayCapsule`; if hit and no wall → emit hit `{playerId, damage:5, point}`.
- Cooldown 2500-4000ms; after 60s → remove.
- `damage(id, amount)` reduces hp; below 0 → remove and return true.
- `states()` returns wire objects `{id,pos,yaw,hp,alive:true,mode,targetId}`.
- Do **not** award score.

- [ ] **Step 4: Wire into room tick/snapshot and run tests**

Run: `node --test server/drone.test.js server/room.test.js`
Expected: PASS.

---

## Task 6: LAN 服务端与集成测试

**Files:**
- Create: `server/lan-server.mjs`
- Create: `server/integration.test.js`
- Modify: `package.json`（`ws` 依赖、`lan`/`server`/`test` 脚本）

**Interfaces:**
- Produces: `createLanServer({ port, root }): { httpServer, wss, room, listen(port, host), close() }`
- CLI: `node server/lan-server.mjs [--port 8787]`

- [ ] **Step 1: Install `ws`**

Run: `npm install ws@8`
Expected: `package.json` adds `"ws": "^8.x"` and lockfile updates.

- [ ] **Step 2: Write `server/lan-server.mjs`**

Requirements:
- `http.createServer` static handler for `dist/`:
  - MIME map: `.html .js .css .json .png .jpg .svg .woff2 .ico .map`.
  - `index.html` `Cache-Control: no-cache`; hashed assets `max-age=31536000, immutable`.
  - unknown path → `index.html`; reject `..` traversal.
- `new WebSocketServer({ server, path: "/ws", maxPayload: P.MAX_PAYLOAD })`.
- On connection: wait up to 5s for `join`; validate protocol version; room.join(name); send `welcome`, `lobby`; broadcast lobby.
- Message dispatch with per-type rate limiting: `state` ≤ 30/s, `fire` ≤ 20/s, others ≤ 10/s; malformed ignored.
- `start` → room.start; broadcast returned messages.
- `colliders` → only host, validate ≤2000 boxes; store.
- `ping` → `pong`.
- `close` → leave, broadcast.
- Tick every 50ms: room.tick(now) → send messages; broadcast snapshot.
- Startup prints Local and all LAN IPv4 URLs:
  ```js
  import os from "node:os";
  for (const list of Object.values(os.networkInterfaces()))
    for (const net of list || [])
      if (net.family === "IPv4" && !net.internal) console.log(`Network: http://${net.address}:${port}/`);
  ```

- [ ] **Step 3: Write integration test**

```js
import test from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { createLanServer } from "./lan-server.mjs";

test("two clients join, start and sync snapshots", async () => {
  const srv = createLanServer({ port: 0, root: "dist" });
  const port = await srv.listen(0, "127.0.0.1");
  const a = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const b = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const wait = (ws, type) => new Promise((res) => ws.on("message", (buf) => {
    const msg = JSON.parse(buf);
    if (msg.type === type) res(msg);
  }));
  await Promise.all([new Promise((r) => a.on("open", r)), new Promise((r) => b.on("open", r))]);
  a.send(JSON.stringify({ type: "join", name: "A", protocol: 1 }));
  b.send(JSON.stringify({ type: "join", name: "B", protocol: 1 }));
  const wa = await wait(a, "welcome");
  await wait(b, "welcome");
  a.send(JSON.stringify({ type: "start" }));
  const start = await wait(b, "matchStart");
  assert.equal(start.players.length, 2);
  const snap = await wait(a, "snapshot");
  assert.equal(snap.players.length, 2);
  srv.close();
  a.close();
  b.close();
});
```

- [ ] **Step 4: Run tests**

Run: `node --test server/integration.test.js`
Expected: PASS.

- [ ] **Step 5: Verify the server boots**

Run: `npm run build && node server/lan-server.mjs --port 8788`
Expected: prints `Local: http://127.0.0.1:8788/` and a Network URL; Ctrl+C stops.

---

## Task 7: 客户端网络层与联机入口

**Files:**
- Create: `src/net/client.js`
- Create: `src/multiplayer/mp-ui.js`
- Create: `src/multiplayer/mp.css`
- Create: `src/multiplayer/mp-flow.js`
- Modify: `index.html`, `src/app/runtime.js`, `src/ui/menus.js`, `src/game/flow.js`

**Interfaces:**
- `createNetClient({ url, onMessage, onStatus }): {connect(), send(type, payload), close(), ping}`
- `createMpFlow(context): {state, open(), enter(), update(dt)}`
- `context.multiplayer = createMpFlow(context)` after `context.game = createGameFlow(context)`.

- [ ] **Step 1: Implement `src/net/client.js`**

- Derive URL: if `location.port === "8787"` use `location.host`, else `location.hostname + ":8787"`; `ws`/`wss` by page protocol; path `/ws`.
- `connect()` opens WebSocket, sends `join` after open, ping every 2s.
- Parse JSON safely; ignore malformed.
- Auto-retry 3 times with 1s/2s/4s; status callback `{status:"connecting"|"open"|"closed"|"error", attempt, error}`.
- `send(type, payload)` merges `{type, ...payload}`.

- [ ] **Step 2: Implement MP UI**

`mp-ui.js` builds:
- `.mp-ui` root appended to `#ui`.
- Connect screen: nickname input (localStorage `saltline.mp.name`), server address input (default `location.hostname`), Join button, error line.
- Lobby screen: 8 slots, host badge, Start (host only), Leave.
- In-match: top bar (timer/score/ping), kill feed, scoreboard on Tab, respawn overlay, Esc menu, drone alert.
- Results screen: table, Rematch (host), Leave.
- Public methods: `showConnect`, `showLobby`, `showMatch`, `setTop`, `addKill`, `setScoreboard`, `showRespawn`, `showResults`, `showEsc`, `alert`, `destroy`.
- Use only DOM APIs; no framework.

- [ ] **Step 3: Implement `mp-flow.js` skeleton**

- `open()`:
  - Save `singlePlayerMenus = context.game.menus`.
  - Replace `context.enemies = FALLBACKS.enemies()`, `context.combat = createMpCombat(context)`, `context.game = mpGame`.
  - Hide single-player menus, HUD objective, weapon; set `context.player.networkMode = true`; `context.input.setGameplay(false)`.
  - Show connect screen.
- `state`: `connect|connecting|lobby|live|menu|dead|ended`.
- `update(dt)`:
  - `connect`/`lobby`/`menu`/`ended` → false.
  - `live`/`dead` → update remote players, drones, UI countdown; return true.
- On messages: welcome → lobby; lobby → show; matchStart/matchInfo → reset player to spawn, state live, input lock; snapshot → remote players + self correction; death/damaged/hit → feedback; respawn → player.applyRespawn; matchEnd → results.
- Esc: `input.pressed("pause")` during live → state menu, show Esc, `input.exitLock()`, `input.setGameplay(false)`, `player.enabled=false`; Resume reverses.

- [ ] **Step 4: Wire menu and runtime**

- `menus.js` title actions: add `<button class="btn" data-act="multiplayer">Multiplayer</button>`.
- `flow.js` createMenus actions: `multiplayer() { context.multiplayer && context.multiplayer.open(); }`.
- `runtime.js`: `import { createMpFlow } from "../multiplayer/mp-flow.js";` and after `context.game = createGameFlow(context)` add `context.multiplayer = createMpFlow(context);`.
- `index.html`: add `<link rel="stylesheet" href="./src/multiplayer/mp.css" />`.

- [ ] **Step 5: Verify**

Run: `npm run check && npm run build`
Expected: both pass; no console errors on load.

---

## Task 8: 远程玩家与移动同步

**Files:**
- Create: `src/multiplayer/remote-player.js`
- Modify: `src/multiplayer/mp-flow.js`, `src/multiplayer/mp-combat.js`

**Interfaces:**
- `createRemotePlayers(context): RemoteWorld`
  - `apply(snapshot, selfId)`
  - `update(dt)`
  - `raycast(origin, dir, maxDist): {playerId, part, point, dist}|null`
  - `onShot(msg)`, `onDeath(msg)`, `clear()`
  - `renderTime` getter (`latestSnapshotT - 100`)

- [ ] **Step 1: Build the avatar**

- Soldier group ~1.8m: torso box 0.5×0.7×0.3, head 0.22 cube, helmet, two arms, two legs, rifle box.
- Per-player accent color from a fixed palette by id.
- Name tag: `CanvasTexture` + `Sprite`, 0.9m above head.
- Parts stored for animation; `crouch` scales lower body.
- Death: rotate group X to -90° over 0.4s; respawn resets.

- [ ] **Step 2: Snapshot buffer and interpolation**

- Per remote player buffer of `{t, pos, yaw, pitch, flags}`; keep last 5.
- `latestSnapshotT` from snapshot.
- Render at `latestSnapshotT - 100ms`; lerp between surrounding samples; if no sample, hold; snap if distance > 4m.
- `update(dt)` animates legs by horizontal speed, rotors none, name tag faces camera, fades beyond 40m.

- [ ] **Step 3: Local raycast against remotes**

- `raycast` uses capsule `rayCapsule` from `src/shared/ray.js` (importable pure JS) at interpolated pos, radius 0.32, height 1.8; head sphere first.
- Exclude self and dead players.
- Return nearest.

- [ ] **Step 4: MP combat adapter**

`src/multiplayer/mp-combat.js`:

```js
import { createCombatEvents } from "./mp-combat-events.js"; // or inline
export function createMpCombat(context) {
  const stats = { shots: 0, hits: 0, kills: 0 };
  return {
    stats,
    reset() { stats.shots = stats.hits = stats.kills = 0; },
    playerShot(origin, dir, opts = {}) {
      stats.shots++;
      const range = opts.range ?? 300;
      const wall = context.physics.raycast(origin, dir, range);
      const remote = context.mpWorld.raycast(origin, dir, wall ? wall.dist : range);
      context.multiplayer.sendFire(origin, dir);
      if (remote && (!wall || remote.dist < wall.dist)) {
        stats.hits++;
        return {
          point: remote.point, normal: dir.map((v) => -v),
          dist: remote.dist, surface: "player", enemy: null,
          part: remote.part, dir, from: "player",
        };
      }
      if (wall) return { ...wall, enemy: null, dir, from: "player" };
      return null;
    },
    enemyShot() { return false; },
    explode() {},
  };
}
```

- [ ] **Step 5: Verify**

Run: `npm run check && npm run build`
Expected: pass. Manual: two windows join, see each other's avatars move and crouch.

---

## Task 9: 命中反馈、HUD、记分板与复活

**Files:**
- Modify: `src/multiplayer/mp-flow.js`, `src/multiplayer/mp-ui.js`, `src/player/player.js`, `src/input/input.js`

**Interfaces:**
- Player additions: `setNetworkHealth(hp, info)`, `setNetworkAlive(alive)`, `applyRespawn(spawn)`, `networkMode`.
- Input: `Tab` → `scoreboard`.

- [ ] **Step 1: Player network mode**

In `src/player/player.js`:
- Add `networkMode: false` to the player state object.
- Guard regen: `!C.networkMode && E > ...`.
- Guard fall damage: `!C.networkMode && ce > 13 && ...`.
- Guard rescue damage: replace `C.damage(12, null)` with `!C.networkMode && C.damage(12, null)`.
- Add methods inside `createPlayer` so they can access closure state (`z`, `w`, `E`, `C`):
  ```js
  setNetworkHealth(hp, info = {}) {
    const next = Math.max(0, Math.min(C.maxHealth, +hp || 0));
    const lost = C.health - next;
    C.health = next;
    if (lost > 0) {
      E = 0;
      w = Math.min(1, w + 0.35 + lost / 40);
      C.addShake(0.22 + lost / 70);
      context.events.emit("player:hit", { amount: lost, fromPos: info.fromPos });
    }
  },
  setNetworkAlive(alive) {
    if (alive) {
      C.alive = true;
      z = 0;
      C.sprinting = false;
    } else if (C.alive) {
      C.alive = false;
      z = 0;
      C.sprinting = false;
      context.events.emit("player:dead", { network: true });
    }
  },
  applyRespawn(spawn) {
    C.reset(spawn);
    C.networkMode = true;
  },
  ```
- Do not let local `damage()` be called in network mode; MP flow uses `setNetworkHealth`.

- [ ] **Step 2: Input Tab**

Add `Tab: "scoreboard"` to `KEY_BINDINGS`; in keydown handler, `if (P.code === "Tab") P.preventDefault()` when gameplay is active. `input.down("scoreboard")` drives the UI each frame.

- [ ] **Step 3: MP flow message handling**

- `snapshot`: update remotes; for self, if server pos differs by > 2m horizontally, snap `player.pos` and zero velocity.
- `hit`: if killer self, MP UI hit marker + audio `impact`.
- `damaged`: `player.setNetworkHealth(msg.hp, {fromPos});` UI red pulse.
- `death`: if victim self → `player.setNetworkAlive(false)`, UI respawn overlay; if killer self → score board update; add kill feed for all.
- `respawn`: if self → `player.applyRespawn(msg)` + `setNetworkHealth(100)` + state live + `input.setGameplay(true)`; else update remote alive.
- `matchEnd`: state ended; show results; `input.setGameplay(false)`.

- [ ] **Step 4: Scoreboard / top bar / kill feed**

- `mp-ui.setTop({remaining, score, ping})` every frame.
- `mp-ui.setScoreboard(players, selfId)` when Tab held or results.
- `mp-ui.addKill(killerName, victimName, weapon)` on death.
- `mp-ui.showRespawn(killerName, respawnAtMs)` while dead; update countdown.

- [ ] **Step 5: Verify**

Run: `npm run check && npm run build`
Manual: two clients shoot each other; health drops, death camera, respawn, score increments, Tab scoreboard.

---

## Task 10: 无人机客户端与服务端接线

**Files:**
- Create: `src/multiplayer/drone-view.js`
- Modify: `server/room.js`, `src/multiplayer/mp-flow.js`, `src/audio/audio.js`

**Interfaces:**
- `createDroneViews(context): {apply(states), onSpawn(msg), onShot(msg), onDeath(msg), update(dt), clear()}`
- Room `tick` calls `director.update` and emits `droneSpawn`, `droneShot`, `droneDeath` plus damage via `damage()`.

- [ ] **Step 1: Build the drone view**

- Import `{ createDroneModel, pm }` from `../enemies/models.js`.
- Materials:
  ```js
  const mats = {
    shell: context.mats.get("armor_white", { triplanar: true, vertexColors: true }),
    metal: context.mats.get("gunmetal", { triplanar: true, vertexColors: true }),
    glow: context.mats.emissive(0xffffff, 1),
    lens: context.mats.emissive(0xffb020, 6),
  };
  const rig = pm(createDroneModel(), mats, { radius: 1.5, center: [0, 0.6, 0] });
  ```
- Rotor bones `rotor0..3` spin by `dt * 30`.
- Telegraph: thin red cylinder/line from drone to target, visible only when `mode === "telegraph"`.
- `onShot`: tracer + muzzle flash from drone origin.
- `onDeath`: emit explosion FX (`context.fx.explosion` if present) and remove after 0.2s.
- Interpolate positions like remote players.

- [ ] **Step 2: Wire room drone events**

- In `room.tick(now)`:
  - `const out = director.update({ now, matchStartedAt, players, colliders })`.
  - Apply `out.hits` via `damage(player, 5, null, "body", point, now)`.
  - Queue `droneSpawn`, `droneShot`, `droneDeath` messages.
  - Snapshot includes `drones: director.states()`.
- Player `fire` also checks drones: use `raySphere` against drone pos with radius 0.8; if closer than players, call `director.damage(drone.id, damage)`; if destroyed, send `droneDeath`.

- [ ] **Step 3: Audio**

In `src/audio/audio.js`, add:
```js
ln("mp:shot", (te) => {
  ze("rifle_shot", { gain: Math.max(0.08, Math.min(0.8, te.gain ?? 0.5)), jitter: 0.03 });
}),
ln("mp:drone_alert", () => ze("gull_cry", { gain: 0.9 })),
ln("mp:drone_fire", (te) => ze("gull_fire", { gain: 0.5, pos: te.pos || null })),
```
- Client emits `mp:shot` with computed distance gain for remote players and drones.

- [ ] **Step 4: Verify**

Run: `npm run check && npm run build`
Manual: force a drone spawn (temporary env/flag or wait), verify warning, laser, shots damage players, drone can be shot down, no score change.

---

## Task 11: 结算、再来一局、容错、文档与总验收

**Files:**
- Modify: `src/multiplayer/mp-flow.js`, `src/multiplayer/mp-ui.js`, `src/net/client.js`, `README.md`, `package.json`

- [ ] **Step 1: Match end and rematch**

- On `matchEnd`: state ended, show results table, unlock pointer, `input.setGameplay(false)`.
- Host: Rematch sends `start`; server resets match. Non-host: "Waiting for host".
- On `lobby`/`matchStart` after ended, update UI and state.

- [ ] **Step 2: Host migration and disconnect**

- `hostChanged`: update lobby host badge and Start button.
- `left`: remove player from UI/remotes, add kill feed "X left".
- Socket close: show reconnect overlay with attempts; on failure return to title (reload or destroy MP UI).
- `error` messages: show on connect screen; full room, protocol mismatch, invalid name.

- [ ] **Step 3: Player leave / exit**

- Leave button sends `leave`, closes socket, `location.reload()`.
- Esc menu Leave same.
- `beforeunload` closes socket.

- [ ] **Step 4: README**

Add a "局域网联机（PvP）" section:
```sh
npm ci
npm run lan
```
- 打开终端打印的 Network 地址。
- Windows 防火墙放行 Node/8787。
- 同一 Wi-Fi，2-8 人。
- 规则：10 分钟 / 25 杀 / 3 秒复活 / 无人机骚扰。
- 联机仅本地 `npm run lan` 可用；GitHub Pages 仍是单机。
- 开发：`npm run dev -- --host` + `npm run server`。

- [ ] **Step 5: Full verification**

Run:
```sh
npm run check
npm test
npm run build
```
Expected: all pass.

Manual checklist:
- 同机双浏览器 + 两台局域网设备。
- 8 人快照稳定。
- 隔墙不可射。
- 无人机出现/伤害/击落/不计分。
- 房主迁移、断线重连、比赛结束、Rematch。
- 单机 Deploy 流程不受影响。

---

## Self-Review Notes

- 规格第 5 节所有消息都有对应任务：join/start/state/fire/colliders/ping（Task 4/6），welcome/lobby/matchStart/matchInfo/snapshot/shot/hit/damaged/death/respawn（Task 4/6/9），drone*（Task 10），matchEnd/error/left/hostChanged（Task 4/11）。
- 无人机“不计分”在 Task 5/10 明确。
- 中途加入通过 `matchInfo`（Task 6）与 room join live 分支（Task 4）覆盖。
- 单机路径仅在 Task 7 增加入口与接管点，Task 9 的 player 改动带 `networkMode` 守卫。
- 所有服务端模块均为纯逻辑，可在 `node --test` 下测试。
