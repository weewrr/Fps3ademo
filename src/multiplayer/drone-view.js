// Client rendering for server-authoritative harassment drones.
import {
  BufferGeometry,
  Float32BufferAttribute,
  Line,
  LineBasicMaterial,
  Vector3,
} from "../vendor/three-r180.js";
import { createDroneModel, pm } from "../enemies/models.js";
import { DRONE_RADIUS } from "../shared/protocol.js";
import { raySphere } from "../shared/ray.js";

const DRONE_CLEARANCE = 0.55;

function pushOutOfBoxes(pos, boxes, radius) {
  if (!boxes || !boxes.length) return;
  for (let pass = 0; pass < 2; pass++) {
    let touched = false;
    for (const box of boxes) {
      if (!box || box.bulletOnly || box.playerOnly) continue;
      const cx = Math.max(box.min.x, Math.min(box.max.x, pos.x));
      const cy = Math.max(box.min.y, Math.min(box.max.y, pos.y));
      const cz = Math.max(box.min.z, Math.min(box.max.z, pos.z));
      const dx = pos.x - cx;
      const dy = pos.y - cy;
      const dz = pos.z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= radius * radius) continue;
      touched = true;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        const push = radius - d;
        pos.x += (dx / d) * push;
        pos.y += (dy / d) * push;
        pos.z += (dz / d) * push;
      } else {
        const nx = pos.x - box.min.x;
        const px = box.max.x - pos.x;
        const ny = pos.y - box.min.y;
        const py = box.max.y - pos.y;
        const nz = pos.z - box.min.z;
        const pz = box.max.z - pos.z;
        const m = Math.min(nx, px, ny, py, nz, pz);
        if (m === ny) pos.y = box.min.y - radius;
        else if (m === py) pos.y = box.max.y + radius;
        else if (m === nx) pos.x = box.min.x - radius;
        else if (m === px) pos.x = box.max.x + radius;
        else if (m === nz) pos.z = box.min.z - radius;
        else pos.z = box.max.z + radius;
      }
    }
    if (!touched) break;
  }
}

function buildDrone(context) {
  const mats = {
    shell: context.mats.get("armor_white", {
      triplanar: true,
      vertexColors: true,
    }),
    metal: context.mats.get("gunmetal", {
      triplanar: true,
      vertexColors: true,
    }),
    glow: context.mats.emissive(0xffffff, 1),
  };
  return pm(createDroneModel(), mats, {
    radius: 1.5,
    center: [0, 0.6, 0],
  });
}

export function createDroneViews(context, { getPlayerPos } = {}) {
  const states = new Map();

  function ensure(id) {
    let state = states.get(id);
    if (state) return state;
    const rig = buildDrone(context);
    const group = rig.group;
    group.name = `drone-${id}`;
    context.scene.add(group);
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute(new Float32Array(6), 3),
    );
    const beam = new Line(
      geometry,
      new LineBasicMaterial({
        color: 0xff5a3c,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    beam.visible = false;
    context.scene.add(beam);
    state = {
      id,
      rig,
      group,
      beam,
      geometry,
      target: new Vector3(),
      renderPos: new Vector3(),
      rendered: false,
      mode: "approach",
      targetId: null,
      hp: 40,
      yaw: 0,
      time: 0,
    };
    states.set(id, state);
    return state;
  }

  function remove(id, explode) {
    const state = states.get(id);
    if (!state) return;
    if (explode) {
      const pos = state.renderPos.clone();
      if (context.fx && context.fx.explosion) context.fx.explosion(pos, 1.4);
      context.events.emit("explosion", { pos, size: 1.4 });
    }
    state.group.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
    });
    state.group.removeFromParent();
    state.beam.removeFromParent();
    state.geometry.dispose();
    state.beam.material.dispose();
    states.delete(id);
  }

  function apply(droneStates) {
    const seen = new Set();
    for (const drone of droneStates || []) {
      seen.add(drone.id);
      const state = ensure(drone.id);
      state.target.set(drone.pos[0], drone.pos[1], drone.pos[2]);
      state.mode = drone.mode;
      state.targetId = drone.targetId;
      state.hp = drone.hp;
      state.yaw = drone.yaw;
      if (!state.rendered) {
        state.renderPos.copy(state.target);
        state.rendered = true;
      }
    }
    for (const id of [...states.keys()]) {
      if (!seen.has(id)) remove(id, false);
    }
  }

  function update(dt) {
    const boxes = context.physics && context.physics.boxes;
    for (const state of states.values()) {
      state.time += dt;
      state.renderPos.lerp(state.target, Math.min(1, dt * 9));
      pushOutOfBoxes(state.renderPos, boxes, DRONE_CLEARANCE);
      const bob = Math.sin(state.time * 2.1 + state.id) * 0.08;
      state.group.position.set(
        state.renderPos.x,
        state.renderPos.y + bob,
        state.renderPos.z,
      );
      state.group.rotation.y = state.yaw;
      for (let i = 0; i < 4; i++) {
        const rotor = state.rig.bones[`rotor${i}`];
        if (rotor) rotor.rotation.y += dt * (34 + i * 3);
      }
      const targetPos =
        state.mode === "telegraph" && state.targetId != null && getPlayerPos
          ? getPlayerPos(state.targetId)
          : null;
      if (targetPos) {
        const array = state.geometry.attributes.position.array;
        array[0] = state.group.position.x;
        array[1] = state.group.position.y;
        array[2] = state.group.position.z;
        array[3] = targetPos[0];
        array[4] = targetPos[1] + 1.2;
        array[5] = targetPos[2];
        state.geometry.attributes.position.needsUpdate = true;
        state.beam.visible = true;
      } else {
        state.beam.visible = false;
      }
    }
  }

  function raycast(origin, dir, maxDist) {
    let best = null;
    for (const state of states.values()) {
      if (!state.rendered) continue;
      const hit = raySphere(
        origin,
        dir,
        [state.renderPos.x, state.renderPos.y, state.renderPos.z],
        DRONE_RADIUS,
      );
      if (hit && hit.t <= maxDist && (!best || hit.t < best.dist)) {
        best = { droneId: state.id, point: hit.point, dist: hit.t };
      }
    }
    return best;
  }

  function onSpawn() {
    // The next snapshot creates the visual.
  }

  function onShot(msg) {
    if (!msg || !Array.isArray(msg.origin) || !Array.isArray(msg.dir)) return;
    const from = new Vector3(...msg.origin);
    const to = from.clone().add(new Vector3(...msg.dir).multiplyScalar(50));
    if (context.fx && context.fx.tracer) context.fx.tracer(from, to);
    const cam = context.camera.position;
    context.events.emit("mp:drone_fire", {
      pos: from,
      gain: Math.max(0.08, Math.min(0.6, 1 - cam.distanceTo(from) / 55)),
    });
  }

  function onDeath(msg) {
    if (!msg) return;
    remove(msg.id, true);
  }

  function clear() {
    for (const id of [...states.keys()]) remove(id, false);
  }

  return {
    apply,
    update,
    raycast,
    onSpawn,
    onShot,
    onDeath,
    clear,
  };
}
