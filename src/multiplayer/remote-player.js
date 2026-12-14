// Remote player avatars, snapshot interpolation and local visual hit rays.
import {
  CanvasTexture,
  Group,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "../vendor/three-r180.js";
import {
  HEAD_RADIUS,
  HEAD_Y,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
} from "../shared/protocol.js";
import { rayCapsule, raySphere } from "../shared/ray.js";
import { createSoldierModel } from "./soldier-model.js";

const INTERP_MS = 100;
const SNAP_DISTANCE = 4;
const PALETTE = [
  0xd9822b, 0x4a90d9, 0x8e6bc9, 0x54a86b,
  0xd9c14a, 0xb85353, 0x4fb3b3, 0xc47ab8,
];

function nameTag(name, color) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgba(4, 7, 9, 0.62)";
  ctx.fillRect(0, 8, 256, 48);
  ctx.strokeStyle = `#${color.toString(16).padStart(6, "0")}`;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 9, 254, 46);
  ctx.font = "bold 26px Consolas, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f2e7d4";
  ctx.fillText(String(name).slice(0, 16), 128, 34);
  const texture = new CanvasTexture(canvas);
  const sprite = new Sprite(
    new SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    }),
  );
  sprite.scale.set(1.7, 0.43, 1);
  sprite.position.y = 0;
  return sprite;
}

function disposeTag(tag) {
  if (!tag) return;
  if (tag.material.map) tag.material.map.dispose();
  tag.material.dispose();
  tag.removeFromParent();
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function angleLerp(a, b, t) {
  let delta = (b - a) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return a + delta * t;
}

export function createRemotePlayers(context) {
  const root = new Group();
  root.name = "remote-players";
  context.scene.add(root);
  const states = new Map();
  let latestT = 0;

  function ensure(player) {
    let state = states.get(player.id);
    if (state) {
      if (state.name !== player.name) {
        disposeTag(state.tag);
        state.tag = nameTag(player.name, state.color);
        state.parts.tagAnchor.add(state.tag);
        state.name = player.name;
      }
      return state;
    }
    const color = PALETTE[(player.id - 1 + PALETTE.length) % PALETTE.length];
    const model = createSoldierModel({
      accentColor: color,
      variant: {
        visorDown: player.id % 2 === 0,
        pack: ((player.id - 1) % 3 + 3) % 3,
        antennaSide: player.id % 2 === 0 ? 1 : -1,
      },
    });
    model.root.rotation.order = "YXZ";
    const tag = nameTag(player.name, color);
    model.parts.tagAnchor.add(tag);
    root.add(model.root);
    state = {
      id: player.id,
      name: player.name,
      color,
      model,
      parts: model.parts,
      group: model.root,
      tag,
      samples: [],
      renderPos: new Vector3(),
      rendered: false,
      alive: true,
      deathMix: 0,
      crouchMix: 0,
      aimMix: 0,
      walk: 0,
      speed: 0,
      idle: (player.id * 0.73) % 10,
      latestT: 0,
    };
    states.set(player.id, state);
    return state;
  }

  function remove(id) {
    const state = states.get(id);
    if (!state) return;
    disposeTag(state.tag);
    state.model.dispose();
    state.group.removeFromParent();
    states.delete(id);
  }

  function apply(snapshot, selfId) {
    latestT = snapshot.t;
    const seen = new Set();
    for (const player of snapshot.players) {
      if (player.id === selfId) continue;
      seen.add(player.id);
      const state = ensure(player);
      state.latestT = snapshot.t;
      state.alive = player.alive;
      state.samples.push({
        t: snapshot.t,
        pos: player.pos,
        yaw: player.yaw,
        pitch: player.pitch,
        flags: player.flags,
        alive: player.alive,
      });
      if (state.samples.length > 8) state.samples.shift();
    }
    for (const id of [...states.keys()]) {
      if (!seen.has(id)) remove(id);
    }
  }

  function sampleAt(state, t) {
    const samples = state.samples;
    if (!samples.length) return null;
    if (t <= samples[0].t) return samples[0];
    for (let i = 1; i < samples.length; i++) {
      const next = samples[i];
      const prev = samples[i - 1];
      if (t <= next.t) {
        const f = (t - prev.t) / Math.max(1, next.t - prev.t);
        return {
          pos: [
            prev.pos[0] + (next.pos[0] - prev.pos[0]) * f,
            prev.pos[1] + (next.pos[1] - prev.pos[1]) * f,
            prev.pos[2] + (next.pos[2] - prev.pos[2]) * f,
          ],
          yaw: angleLerp(prev.yaw, next.yaw, f),
          pitch: prev.pitch + (next.pitch - prev.pitch) * f,
          flags: next.flags,
          t,
        };
      }
    }
    const last = samples[samples.length - 1];
    const prev = samples[samples.length - 2];
    if (prev && t - last.t <= 150) {
      const dt = (t - last.t) / Math.max(1, last.t - prev.t);
      return {
        pos: [
          last.pos[0] + (last.pos[0] - prev.pos[0]) * dt,
          last.pos[1] + (last.pos[1] - prev.pos[1]) * dt,
          last.pos[2] + (last.pos[2] - prev.pos[2]) * dt,
        ],
        yaw: last.yaw,
        pitch: last.pitch,
        flags: last.flags,
        t,
      };
    }
    return last;
  }

  const _target = new Vector3();

  function update(dt) {
    const renderT = latestT - INTERP_MS;
    for (const state of states.values()) {
      const sample = sampleAt(state, renderT);
      if (!sample) continue;
      _target.set(sample.pos[0], sample.pos[1], sample.pos[2]);
      if (
        !state.rendered ||
        state.renderPos.distanceToSquared(_target) > SNAP_DISTANCE * SNAP_DISTANCE
      ) {
        state.renderPos.copy(_target);
        state.rendered = true;
      } else {
        state.renderPos.lerp(_target, Math.min(1, dt * 14));
      }

      const last = state.samples[state.samples.length - 1];
      const prev = state.samples[state.samples.length - 2];
      if (last && prev) {
        const seconds = Math.max(0.001, (last.t - prev.t) / 1000);
        state.speed =
          Math.hypot(last.pos[0] - prev.pos[0], last.pos[2] - prev.pos[2]) /
          seconds;
      } else {
        state.speed = 0;
      }

      const crouch = !!(sample.flags && sample.flags.crouch);
      const ads = !!(sample.flags && sample.flags.ads);
      state.crouchMix +=
        ((crouch ? 1 : 0) - state.crouchMix) * Math.min(1, dt * 10);
      state.aimMix += ((ads ? 1 : 0) - state.aimMix) * Math.min(1, dt * 12);
      state.deathMix +=
        ((state.alive ? 0 : 1) - state.deathMix) * Math.min(1, dt * 5);
      state.walk += state.speed * dt * 2.2;
      state.idle += dt;

      const amount = Math.min(1, state.speed / 6);
      const death = state.deathMix;
      const aim = state.aimMix * (1 - death);
      const crouchMix = state.crouchMix;
      const parts = state.parts;

      state.group.position.set(
        state.renderPos.x,
        state.renderPos.y - 0.08 * death,
        state.renderPos.z,
      );
      state.group.rotation.y = sample.yaw;
      state.group.rotation.x = 1.45 * death;

      const breathe = Math.sin(state.idle * 1.7) * 0.005 * (1 - amount);
      const bob = Math.sin(state.walk * 2) * 0.012 * amount * (1 - crouchMix);
      parts.torso.position.y = 0.9 - crouchMix * 0.26 + bob + breathe;
      parts.torso.rotation.x = -crouchMix * 0.12 - aim * 0.02;
      parts.torso.rotation.z = Math.sin(state.idle * 0.9) * 0.006 * (1 - amount);

      parts.head.rotation.x =
        clamp(sample.pitch * 0.22, -0.32, 0.32) + crouchMix * 0.06;

      const phase = Math.sin(state.walk);
      const swing = amount * (1 - crouchMix * 0.55);
      parts.legLeft.rotation.x = phase * 0.55 * swing + crouchMix * 0.48;
      parts.legRight.rotation.x = -phase * 0.55 * swing + crouchMix * 0.48;
      parts.kneeLeft.rotation.x =
        -Math.max(0, -phase) * 0.7 * swing - crouchMix * 0.9;
      parts.kneeRight.rotation.x =
        -Math.max(0, phase) * 0.7 * swing - crouchMix * 0.9;

      const armSwing = phase * 0.35 * swing;
      parts.armLeft.rotation.x = lerp(0.42 - armSwing, 1.18, aim);
      parts.armRight.rotation.x = lerp(0.42 + armSwing, 1.02, aim);
      parts.armLeft.rotation.z = lerp(0.08, 0.34, aim);
      parts.armRight.rotation.z = lerp(-0.08, -0.18, aim);

      parts.weapon.rotation.x = lerp(0.3, -0.02, aim);
      parts.weapon.position.set(
        lerp(0.12, 0.03, aim),
        lerp(0.3, 0.33, aim) - crouchMix * 0.02,
        lerp(-0.28, -0.37, aim),
      );

      const camera = context.camera.position;
      const distance = state.renderPos.distanceTo(camera);
      state.tag.visible = distance < 45 && death < 0.6;
      state.tag.material.opacity = Math.max(0, Math.min(1, (45 - distance) / 12));
    }
  }

  function raycast(origin, dir, maxDist) {
    let best = null;
    for (const state of states.values()) {
      if (!state.alive || !state.rendered) continue;
      const pos = [state.renderPos.x, state.renderPos.y, state.renderPos.z];
      const head = raySphere(
        origin,
        dir,
        [pos[0], pos[1] + HEAD_Y, pos[2]],
        HEAD_RADIUS + 0.05,
      );
      const body = rayCapsule(
        origin,
        dir,
        pos,
        PLAYER_HEIGHT,
        PLAYER_RADIUS + 0.05,
      );
      let hit = null;
      let part = "body";
      if (head && (!body || head.t <= body.t)) {
        hit = head;
        part = "head";
      } else if (body) {
        hit = body;
      }
      if (hit && hit.t <= maxDist && (!best || hit.t < best.dist)) {
        best = { playerId: state.id, part, point: hit.point, dist: hit.t };
      }
    }
    return best;
  }

  function onShot(msg) {
    if (!msg || !Array.isArray(msg.origin) || !Array.isArray(msg.dir)) return;
    const from = new Vector3(...msg.origin);
    const state = states.get(msg.fromId);
    if (state && state.rendered) {
      state.parts.muzzle.getWorldPosition(from);
    }
    const to = Array.isArray(msg.hitPoint)
      ? new Vector3(...msg.hitPoint)
      : from.clone().add(new Vector3(...msg.dir).multiplyScalar(60));
    if (context.fx && context.fx.tracer) context.fx.tracer(from, to);
    if (context.render && context.render.lightPool) {
      context.render.lightPool.flash(from, 0xffd0a0, 20, 6, 0.05);
    }
    const cam = context.camera.position;
    const distance = cam.distanceTo(from);
    context.events.emit("mp:shot", {
      gain: Math.max(0.07, Math.min(0.8, 1 - distance / 48)),
    });
  }

  function onDeath(msg) {
    if (!msg) return;
    const state = states.get(msg.victimId);
    if (state) state.alive = false;
  }

  function setAlive(id, alive) {
    const state = states.get(id);
    if (state) {
      state.alive = alive;
      if (alive) state.deathMix = 0;
    }
  }

  function clear() {
    for (const id of [...states.keys()]) remove(id);
    latestT = 0;
  }

  return {
    apply,
    update,
    raycast,
    onShot,
    onDeath,
    setAlive,
    remove,
    clear,
    get renderTime() {
      return latestT - INTERP_MS;
    },
    playerPos(id) {
      const state = states.get(id);
      return state && state.rendered
        ? [state.renderPos.x, state.renderPos.y, state.renderPos.z]
        : null;
    },
  };
}
