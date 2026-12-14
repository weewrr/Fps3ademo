// Shared multiplayer protocol constants and validation. Used by browser and Node.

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
  JOIN: "join",
  START: "start",
  LEAVE: "leave",
  STATE: "state",
  FIRE: "fire",
  COLLIDERS: "colliders",
  PING: "ping",
  WELCOME: "welcome",
  LOBBY: "lobby",
  MATCH_START: "matchStart",
  MATCH_INFO: "matchInfo",
  SNAPSHOT: "snapshot",
  SHOT: "shot",
  HIT: "hit",
  DAMAGED: "damaged",
  DEATH: "death",
  RESPAWN: "respawn",
  DRONE_SPAWN: "droneSpawn",
  DRONE_SHOT: "droneShot",
  DRONE_DEATH: "droneDeath",
  MATCH_END: "matchEnd",
  PONG: "pong",
  ERROR: "error",
  LEFT: "left",
  HOST_CHANGED: "hostChanged",
};

export function sanitizeName(raw) {
  const s = String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, 16);
  return s || "Breacher";
}

export function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function isFiniteVec3(value) {
  return Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber);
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
