// Server-authoritative harassment drone. Pure logic with injectable randomness.
import {
  DRONE_HP,
  PLAYER_RADIUS,
  PLAYER_HEIGHT,
  HEAD_Y,
} from "../src/shared/protocol.js";
import { rayCapsule } from "../src/shared/ray.js";

export const DRONE_TUNING = {
  spawnDelayMs: 20000,
  minGapMs: 35000,
  maxGapMs: 70000,
  maxAlive: 1,
  maxAliveLate: 2,
  lateMs: 6 * 60 * 1000,
  lifetimeMs: 60000,
  telegraphMs: 700,
  burst: 3,
  burstGapMs: 120,
  cooldownMinMs: 2500,
  cooldownMaxMs: 4000,
  damage: 5,
  speed: 8,
  range: 18,
};

const DRONE_CLEARANCE = 0.9;
const DRONE_MIN_Y = 2;
const DRONE_MAX_Y = 24;
const WORLD_MIN_X = -39;
const WORLD_MAX_X = 39;
const WORLD_MIN_Z = -29;
const WORLD_MAX_Z = 29;

function resolveColliders(pos, colliders, radius) {
  if (!colliders || !colliders.length) return;
  for (let pass = 0; pass < 3; pass++) {
    let touched = false;
    for (const box of colliders) {
      if (!box || !box.min || !box.max) continue;
      const cx = Math.max(box.min[0], Math.min(box.max[0], pos[0]));
      const cy = Math.max(box.min[1], Math.min(box.max[1], pos[1]));
      const cz = Math.max(box.min[2], Math.min(box.max[2], pos[2]));
      const dx = pos[0] - cx;
      const dy = pos[1] - cy;
      const dz = pos[2] - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= radius * radius) continue;
      touched = true;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        const push = radius - d;
        pos[0] += (dx / d) * push;
        pos[1] += (dy / d) * push;
        pos[2] += (dz / d) * push;
      } else {
        const nx = pos[0] - box.min[0];
        const px = box.max[0] - pos[0];
        const ny = pos[1] - box.min[1];
        const py = box.max[1] - pos[1];
        const nz = pos[2] - box.min[2];
        const pz = box.max[2] - pos[2];
        const m = Math.min(nx, px, ny, py, nz, pz);
        if (m === ny) pos[1] = box.min[1] - radius;
        else if (m === py) pos[1] = box.max[1] + radius;
        else if (m === nx) pos[0] = box.min[0] - radius;
        else if (m === px) pos[0] = box.max[0] + radius;
        else if (m === nz) pos[2] = box.min[2] - radius;
        else pos[2] = box.max[2] + radius;
      }
    }
    if (!touched) break;
  }
}

function clampToWorld(pos) {
  pos[0] = Math.min(WORLD_MAX_X, Math.max(WORLD_MIN_X, pos[0]));
  pos[1] = Math.min(DRONE_MAX_Y, Math.max(DRONE_MIN_Y, pos[1]));
  pos[2] = Math.min(WORLD_MAX_Z, Math.max(WORLD_MIN_Z, pos[2]));
}

function moveDrone(pos, target, colliders) {
  const dx = target[0] - pos[0];
  const dy = target[1] - pos[1];
  const dz = target[2] - pos[2];
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-6) return;
  const steps = Math.max(1, Math.ceil(dist / 0.2));
  for (let s = 0; s < steps; s++) {
    pos[0] += dx / steps;
    pos[1] += dy / steps;
    pos[2] += dz / steps;
    resolveColliders(pos, colliders, DRONE_CLEARANCE);
    clampToWorld(pos);
  }
}

export function createDroneDirector({ random = Math.random } = {}) {
  let drones = [];
  let nextId = 1;
  let nextSpawnAt = 0;
  let startedAt = null;

  function reset(matchStartedAt) {
    drones = [];
    nextId = 1;
    startedAt = matchStartedAt;
    nextSpawnAt = matchStartedAt + DRONE_TUNING.spawnDelayMs;
  }

  function distance(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }

  function chooseTarget(players, now, fromPos = [0, 0, 0]) {
    const alive = players.filter(
      (p) => p.alive && (p.protectUntil || 0) <= now,
    );
    if (!alive.length) return null;
    let target = null;
    let best = Infinity;
    for (const p of alive) {
      const d = distance(p.pos, fromPos);
      if (d < best) {
        best = d;
        target = p;
      }
    }
    // 50% chance to harass the current leader instead.
    if (random() < 0.5) {
      const leader = [...alive].sort((a, b) => (b.score || 0) - (a.score || 0))[0];
      if (leader) target = leader;
    }
    return target;
  }

  function eyeOf(player) {
    return [player.pos[0], player.pos[1] + HEAD_Y - 0.35, player.pos[2]];
  }

  function update({ now, matchStartedAt, players = [], blocked = null, colliders = [] }) {
    if (startedAt !== matchStartedAt) reset(matchStartedAt);
    const spawns = [];
    const shots = [];
    const hits = [];
    const deaths = [];
    const late = now - matchStartedAt >= DRONE_TUNING.lateMs;
    const maxAlive = late ? DRONE_TUNING.maxAliveLate : DRONE_TUNING.maxAlive;

    if (drones.length < maxAlive && now >= nextSpawnAt) {
      const target = chooseTarget(players, now, [0, 0, 0]);
      const base = target ? target.pos : [0, 0, 0];
      const angle = random() * Math.PI * 2;
      const spawnPos = [
        base[0] + Math.cos(angle) * 11,
        base[1] + 6,
        base[2] + Math.sin(angle) * 11,
      ];
      resolveColliders(spawnPos, colliders, DRONE_CLEARANCE);
      clampToWorld(spawnPos);
      const drone = {
        id: nextId++,
        pos: spawnPos,
        yaw: 0,
        hp: DRONE_HP,
        mode: "telegraph",
        targetId: target ? target.id : null,
        modeAt: now + DRONE_TUNING.telegraphMs,
        burstLeft: DRONE_TUNING.burst,
        burstAt: 0,
        spawnedAt: now,
      };
      drones.push(drone);
      spawns.push({ id: drone.id, pos: drone.pos.slice() });
      nextSpawnAt = now + DRONE_TUNING.minGapMs + random() * (DRONE_TUNING.maxGapMs - DRONE_TUNING.minGapMs);
    }

    for (let i = drones.length - 1; i >= 0; i--) {
      const drone = drones[i];
      if (now - drone.spawnedAt >= DRONE_TUNING.lifetimeMs) {
        drones.splice(i, 1);
        continue;
      }
      const target = chooseTarget(players, now, drone.pos);
      drone.targetId = target ? target.id : null;
      if (!target) {
        drone.pos[1] += Math.sin(now / 900 + drone.id) * 0.01;
        continue;
      }
      const eye = eyeOf(target);

      // Orbit the target at a comfortable radius/altitude.
      const angle = now / 1500 + drone.id * 1.7;
      const desired = [
        target.pos[0] + Math.cos(angle) * 11,
        target.pos[1] + 6,
        target.pos[2] + Math.sin(angle) * 11,
      ];
      resolveColliders(desired, colliders, DRONE_CLEARANCE);
      clampToWorld(desired);
      const step = Math.min(1, (DRONE_TUNING.speed * 0.05) / Math.max(0.001, distance(drone.pos, desired)));
      const nextPos = [
        drone.pos[0] + (desired[0] - drone.pos[0]) * step,
        drone.pos[1] + (desired[1] - drone.pos[1]) * step,
        drone.pos[2] + (desired[2] - drone.pos[2]) * step,
      ];
      moveDrone(drone.pos, nextPos, colliders);
      const dx = eye[0] - drone.pos[0];
      const dz = eye[2] - drone.pos[2];
      drone.yaw = Math.atan2(-dx, -dz);

      if (drone.mode === "telegraph") {
        if (now >= drone.modeAt) {
          drone.mode = "fire";
          drone.burstLeft = DRONE_TUNING.burst;
          drone.burstAt = now;
        }
      } else if (drone.mode === "fire") {
        if (now >= drone.burstAt && drone.burstLeft > 0) {
          const spread = 0.02;
          const dir = [
            dx + (random() - 0.5) * spread,
            eye[1] - drone.pos[1] + (random() - 0.5) * spread,
            dz + (random() - 0.5) * spread,
          ];
          const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
          const n = [dir[0] / len, dir[1] / len, dir[2] / len];
          const walled = blocked && blocked(drone.pos, eye);
          const hit = rayCapsule(drone.pos, n, target.pos, PLAYER_HEIGHT, PLAYER_RADIUS);
          if (hit && !walled) {
            hits.push({ playerId: target.id, damage: DRONE_TUNING.damage, point: hit.point });
          }
          shots.push({ droneId: drone.id, origin: drone.pos.slice(), dir: n, telegraphMs: 0 });
          drone.burstLeft--;
          drone.burstAt = now + DRONE_TUNING.burstGapMs;
        }
        if (drone.burstLeft <= 0) {
          drone.mode = "cooldown";
          drone.modeAt = now + DRONE_TUNING.cooldownMinMs + random() * (DRONE_TUNING.cooldownMaxMs - DRONE_TUNING.cooldownMinMs);
        }
      } else if (drone.mode === "cooldown") {
        if (now >= drone.modeAt) {
          drone.mode = "telegraph";
          drone.modeAt = now + DRONE_TUNING.telegraphMs;
        }
      }
    }

    return { spawns, shots, hits, deaths, states: states() };
  }

  function damage(id, amount) {
    const index = drones.findIndex((d) => d.id === id);
    if (index < 0) return false;
    const drone = drones[index];
    drone.hp -= Math.max(0, amount);
    if (drone.hp <= 0) {
      drones.splice(index, 1);
      return true;
    }
    return false;
  }

  function states() {
    return drones.map((d) => ({
      id: d.id,
      pos: d.pos.map((v) => +v.toFixed(3)),
      yaw: +d.yaw.toFixed(3),
      hp: Math.max(0, Math.round(d.hp)),
      alive: true,
      mode: d.mode,
      targetId: d.targetId,
    }));
  }

  return { reset, update, damage, states, get drones() { return drones; } };
}
