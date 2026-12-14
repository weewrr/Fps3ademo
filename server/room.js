// Authoritative room and match state. Pure logic; no sockets or timers.
import * as P from "../src/shared/protocol.js";
import { rayCapsule, raySphere, rayAabb, sampleHistory } from "../src/shared/ray.js";
import { SPAWNS } from "../src/shared/spawns.js";
import { createDroneDirector } from "./drone.js";

const BOUNDS = { min: [-40, 0, -30], max: [40, 30, 30] };
const BODY_RADIUS = P.PLAYER_RADIUS + 0.05;
const MAX_SPEED = 14;

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function faceYaw(pos, target = [0, 0, -5]) {
  return Math.atan2(-(target[0] - pos[0]), -(target[2] - pos[2]));
}

function pointAt(origin, dir, t) {
  return [
    origin[0] + dir[0] * t,
    origin[1] + dir[1] * t,
    origin[2] + dir[2] * t,
  ];
}

function sanitizeFlags(flags) {
  return {
    crouch: !!(flags && flags.crouch),
    sprint: !!(flags && flags.sprint),
    ads: !!(flags && flags.ads),
  };
}

export function createRoom({
  now = () => Date.now(),
  random = Math.random,
  spawns = SPAWNS,
} = {}) {
  const players = new Map();
  const droneDirector = createDroneDirector({ random });
  let hostId = null;
  let state = "lobby";
  let match = null;
  let colliders = [];
  let nextId = 1;

  function uniqueName(base) {
    const taken = new Set([...players.values()].map((p) => p.name));
    if (!taken.has(base)) return base;
    for (let n = 2; ; n++) {
      const candidate = `${base.slice(0, 13)} (${n})`;
      if (!taken.has(candidate)) return candidate;
    }
  }

  function chooseSpawn(forPlayer, used = new Set()) {
    const others = [...players.values()].filter(
      (p) => p !== forPlayer && p.alive,
    );
    let best = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < spawns.length; i++) {
      if (used.has(i)) continue;
      let min = Infinity;
      for (const other of others) {
        min = Math.min(min, distance(spawns[i].pos, other.pos));
      }
      if (min === Infinity) min = 1000;
      if (min > bestScore) {
        bestScore = min;
        best = i;
      }
    }
    const spawn = spawns[best];
    return {
      index: best,
      pos: spawn.pos.slice(),
      yaw: faceYaw(spawn.pos),
    };
  }

  function resetPlayerForMatch(player, spawn, t) {
    player.pos = spawn.pos.slice();
    player.yaw = spawn.yaw;
    player.pitch = 0;
    player.flags = {};
    player.hp = 100;
    player.alive = true;
    player.protectUntil = t + P.PROTECT_MS;
    player.respawnAt = 0;
    player.history = [{ t, pos: player.pos.slice() }];
    player.lastFireAt = -Infinity;
    player.lastStateAt = t;
  }

  function wirePlayer(player, t) {
    return {
      id: player.id,
      name: player.name,
      pos: player.pos.map((v) => +v.toFixed(3)),
      yaw: +player.yaw.toFixed(4),
      pitch: +player.pitch.toFixed(4),
      hp: Math.max(0, Math.round(player.hp)),
      alive: player.alive,
      score: player.score,
      kills: player.kills,
      deaths: player.deaths,
      protect: player.protectUntil > t,
      flags: {
        crouch: !!player.flags.crouch,
        sprint: !!player.flags.sprint,
        ads: !!player.flags.ads,
      },
    };
  }

  function wirePlayers(t) {
    return [...players.values()].map((p) => wirePlayer(p, t));
  }

  function nearestWall(origin, dir, maxDist) {
    let nearest = null;
    for (const box of colliders) {
      const t = rayAabb(origin, dir, box.min, box.max);
      if (t !== null && t >= 0 && t <= maxDist && (nearest === null || t < nearest)) {
        nearest = t;
      }
    }
    return nearest;
  }

  function blocked(from, to) {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const dz = to[2] - from[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return false;
    const dir = [dx / len, dy / len, dz / len];
    const t = nearestWall(from, dir, len);
    return t !== null && t < len - 0.05;
  }

  function applyDamage(target, amount, attacker, part, point, t, fromPos) {
    const messages = [];
    if (!target.alive || target.protectUntil > t) {
      return { killed: false, messages };
    }
    target.hp = Math.max(0, target.hp - amount);
    messages.push({
      to: target.id,
      msg: {
        type: P.MSG.DAMAGED,
        amount,
        hp: target.hp,
        fromPos: fromPos || null,
      },
    });
    let killed = false;
    if (target.hp <= 0) {
      killed = true;
      target.alive = false;
      target.deaths++;
      target.respawnAt = t + P.RESPAWN_MS;
      target.history = [];
      if (attacker) {
        attacker.score++;
        attacker.kills++;
      }
      messages.push({
        to: "all",
        msg: {
          type: P.MSG.DEATH,
          victimId: target.id,
          killerId: attacker ? attacker.id : null,
          weapon: "rifle",
          respawnAt: target.respawnAt,
        },
      });
    }
    if (attacker) {
      messages.push({
        to: attacker.id,
        msg: {
          type: P.MSG.HIT,
          targetId: target.id,
          part,
          damage: amount,
          point,
          killed,
        },
      });
    }
    return { killed, messages };
  }

  function endMatch(t, reason) {
    state = "ended";
    droneDirector.reset(0);
    match = null;
    return {
      to: "all",
      msg: { type: P.MSG.MATCH_END, players: wirePlayers(t), reason },
    };
  }

  function join(name) {
    if (players.size >= P.MAX_PLAYERS) return { error: "full" };
    const t = now();
    const id = nextId++;
    const spawn = chooseSpawn(null);
    const player = {
      id,
      name: uniqueName(P.sanitizeName(name)),
      pos: spawn.pos.slice(),
      yaw: spawn.yaw,
      pitch: 0,
      flags: {},
      hp: 100,
      alive: true,
      score: 0,
      kills: 0,
      deaths: 0,
      protectUntil: 0,
      respawnAt: 0,
      history: [{ t, pos: spawn.pos.slice() }],
      lastFireAt: -Infinity,
      lastStateAt: t,
      joinedAt: t,
    };
    players.set(id, player);
    if (hostId === null) hostId = id;
    const result = { player };
    if (state === "live") {
      resetPlayerForMatch(player, spawn, t);
      result.matchInfo = {
        type: P.MSG.MATCH_INFO,
        endsAt: match.endsAt,
        scoreLimit: match.scoreLimit,
        spawn: { pos: player.pos.slice(), yaw: player.yaw },
        players: wirePlayers(t),
      };
    }
    return result;
  }

  function leave(id) {
    const player = players.get(id);
    if (!player) return { messages: [], empty: players.size === 0 };
    players.delete(id);
    const messages = [{ to: "all", msg: { type: P.MSG.LEFT, id } }];
    if (hostId === id) {
      hostId = players.keys().next().value ?? null;
      if (hostId !== null) {
        messages.push({
          to: "all",
          msg: { type: P.MSG.HOST_CHANGED, hostId },
        });
      }
    }
    if (players.size === 0) {
      state = "lobby";
      match = null;
      colliders = [];
      droneDirector.reset(0);
    }
    return { messages, empty: players.size === 0 };
  }

  function start(id) {
    if (id !== hostId) return { error: "host" };
    if (state !== "lobby" && state !== "ended") return { error: "state" };
    if (players.size === 0) return { error: "empty" };
    const t = now();
    match = {
      startedAt: t,
      endsAt: t + P.MATCH_MS,
      scoreLimit: P.SCORE_LIMIT,
    };
    state = "live";
    droneDirector.reset(t);
    const used = new Set();
    const ordered = [...players.values()];
    for (const player of ordered) {
      const spawn = chooseSpawn(player, used);
      used.add(spawn.index);
      resetPlayerForMatch(player, spawn, t);
      player.score = 0;
      player.kills = 0;
      player.deaths = 0;
    }
    const messages = ordered.map((player) => ({
      to: player.id,
      msg: {
        type: P.MSG.MATCH_START,
        t0: t,
        endsAt: match.endsAt,
        scoreLimit: match.scoreLimit,
        players: wirePlayers(t),
        spawn: { pos: player.pos.slice(), yaw: player.yaw },
      },
    }));
    return { messages };
  }

  function setState(id, msg) {
    const player = players.get(id);
    if (!player || state !== "live" || !player.alive) return null;
    if (
      !P.isFiniteVec3(msg.pos) ||
      !P.isFiniteNumber(msg.yaw) ||
      !P.isFiniteNumber(msg.pitch)
    ) {
      return null;
    }
    const t = now();
    let pos = P.clampToBounds(msg.pos, BOUNDS);
    const dt = Math.max(1, t - player.lastStateAt);
    const horizontal = Math.hypot(pos[0] - player.pos[0], pos[2] - player.pos[2]);
    const vertical = Math.abs(pos[1] - player.pos[1]);
    let corrected = false;
    if (horizontal > (MAX_SPEED * dt) / 1000 + 1.5 || vertical > 3) {
      pos = player.pos.slice();
      corrected = true;
    }
    player.pos = pos;
    player.yaw = msg.yaw;
    player.pitch = msg.pitch;
    player.flags = sanitizeFlags(msg.flags);
    player.lastStateAt = t;
    player.history.push({ t, pos: pos.slice() });
    while (player.history.length && player.history[0].t < t - 600) {
      player.history.shift();
    }
    return corrected ? { pos: pos.slice(), corrected: true } : null;
  }

  function setColliders(id, boxes) {
    if (id !== hostId) return false;
    if (!Array.isArray(boxes) || boxes.length > P.MAX_COLLIDERS) return false;
    const parsed = [];
    for (const box of boxes) {
      if (
        !Array.isArray(box) ||
        box.length !== 6 ||
        !box.every(P.isFiniteNumber)
      ) {
        return false;
      }
      const min = [
        Math.min(box[0], box[3]),
        Math.min(box[1], box[4]),
        Math.min(box[2], box[5]),
      ];
      const max = [
        Math.max(box[0], box[3]),
        Math.max(box[1], box[4]),
        Math.max(box[2], box[5]),
      ];
      parsed.push({ min, max });
    }
    colliders = parsed;
    return true;
  }

  function fire(id, msg) {
    const shooter = players.get(id);
    if (!shooter || state !== "live" || !shooter.alive) return { messages: [] };
    const t = now();
    if (t - shooter.lastFireAt < P.MIN_FIRE_MS) return { messages: [] };
    const dir = P.normalizeDir(msg.dir);
    if (!dir || !P.isFiniteVec3(msg.origin)) return { messages: [] };
    shooter.lastFireAt = t;
    const origin = msg.origin.slice();
    const renderTime = P.isFiniteNumber(msg.renderTime)
      ? Math.min(t, Math.max(t - 250, msg.renderTime))
      : t;

    const wallT = nearestWall(origin, dir, P.MAX_RANGE);
    let best = null;

    for (const other of players.values()) {
      if (other.id === id || !other.alive) continue;
      const base = sampleHistory(other.history, renderTime) || other.pos;
      const head = raySphere(
        origin,
        dir,
        [base[0], base[1] + P.HEAD_Y, base[2]],
        P.HEAD_RADIUS + 0.05,
      );
      const body = rayCapsule(
        origin,
        dir,
        base,
        P.PLAYER_HEIGHT,
        BODY_RADIUS,
      );
      let hit = null;
      let part = "body";
      if (head && (!body || head.t <= body.t)) {
        hit = head;
        part = "head";
      } else if (body) {
        hit = body;
      }
      if (hit && hit.t <= P.MAX_RANGE && (!best || hit.t < best.t)) {
        best = {
          type: "player",
          player: other,
          part,
          t: hit.t,
          point: hit.point,
        };
      }
    }

    for (const drone of droneDirector.states()) {
      const hit = raySphere(origin, dir, drone.pos, P.DRONE_RADIUS);
      if (hit && hit.t <= P.MAX_RANGE && (!best || hit.t < best.t)) {
        best = {
          type: "drone",
          droneId: drone.id,
          t: hit.t,
          point: hit.point,
          part: "drone",
        };
      }
    }

    if (wallT !== null && (!best || wallT < best.t)) best = null;

    const endPoint = best
      ? best.point
      : wallT !== null
        ? pointAt(origin, dir, wallT)
        : pointAt(origin, dir, P.MAX_RANGE);

    const messages = [];
    for (const other of players.values()) {
      if (other.id === id) continue;
      messages.push({
        to: other.id,
        msg: {
          type: P.MSG.SHOT,
          fromId: id,
          origin,
          dir,
          muzzle: origin,
          hitPoint: endPoint,
        },
      });
    }
    if (!best) return { messages };

    if (best.type === "player") {
      const amount =
        best.part === "head" ? P.HEAD_DAMAGE : P.BODY_DAMAGE;
      const result = applyDamage(
        best.player,
        amount,
        shooter,
        best.part,
        best.point,
        t,
        origin,
      );
      messages.push(...result.messages);
    } else {
      const destroyed = droneDirector.damage(best.droneId, P.BODY_DAMAGE);
      messages.push({
        to: id,
        msg: {
          type: P.MSG.HIT,
          targetId: best.droneId,
          part: "drone",
          damage: P.BODY_DAMAGE,
          point: best.point,
          killed: destroyed,
        },
      });
      if (destroyed) {
        messages.push({
          to: "all",
          msg: { type: P.MSG.DRONE_DEATH, id: best.droneId, byId: id },
        });
      }
    }
    return { messages };
  }

  function tick() {
    const t = now();
    const messages = [];
    if (state !== "live") return { messages };

    for (const player of players.values()) {
      if (!player.alive && player.respawnAt > 0 && t >= player.respawnAt) {
        const spawn = chooseSpawn(player);
        resetPlayerForMatch(player, spawn, t);
        messages.push({
          to: "all",
          msg: {
            type: P.MSG.RESPAWN,
            id: player.id,
            pos: player.pos.slice(),
            yaw: player.yaw,
            hp: 100,
            protectUntil: player.protectUntil,
          },
        });
      }
    }

    const topScore = [...players.values()].reduce(
      (top, p) => Math.max(top, p.score),
      0,
    );
    if (t >= match.endsAt || topScore >= match.scoreLimit) {
      const reason = t >= match.endsAt ? "time" : "score";
      messages.push(endMatch(t, reason));
      return { messages };
    }

    const aiPlayers = [...players.values()].map((p) => ({
      id: p.id,
      pos: p.pos,
      alive: p.alive,
      protectUntil: p.protectUntil,
      score: p.score,
    }));
    const dronesOut = droneDirector.update({
      now: t,
      matchStartedAt: match.startedAt,
      players: aiPlayers,
      colliders,
      blocked,
    });
    for (const spawn of dronesOut.spawns) {
      messages.push({
        to: "all",
        msg: { type: P.MSG.DRONE_SPAWN, ...spawn },
      });
    }
    for (const shot of dronesOut.shots) {
      messages.push({
        to: "all",
        msg: { type: P.MSG.DRONE_SHOT, ...shot },
      });
    }
    for (const hit of dronesOut.hits) {
      const target = players.get(hit.playerId);
      if (!target) continue;
      const result = applyDamage(
        target,
        hit.damage,
        null,
        "body",
        hit.point,
        t,
        null,
      );
      messages.push(...result.messages);
    }
    return { messages, drones: droneDirector.states() };
  }

  function snapshot() {
    const t = now();
    return {
      type: P.MSG.SNAPSHOT,
      t,
      remaining: match ? Math.max(0, match.endsAt - t) : 0,
      players: wirePlayers(t),
      drones: state === "live" ? droneDirector.states() : [],
    };
  }

  function lobby() {
    return {
      type: P.MSG.LOBBY,
      players: [...players.values()].map((p) => ({
        id: p.id,
        name: p.name,
      })),
      hostId,
    };
  }

  return {
    join,
    leave,
    start,
    setState,
    setColliders,
    fire,
    tick,
    snapshot,
    lobby,
    players: () => [...players.values()],
    get: (id) => players.get(id),
    get hostId() {
      return hostId;
    },
    get state() {
      return state;
    },
    get match() {
      return match;
    },
    get drones() {
      return droneDirector;
    },
  };
}
