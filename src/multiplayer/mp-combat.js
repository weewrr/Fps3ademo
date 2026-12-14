// Keeps the single-player combat.playerShot contract while reporting to the server.
import { Vector3 } from "../vendor/three-r180.js";

export function createMpCombat(context) {
  const stats = { shots: 0, hits: 0, kills: 0 };

  return {
    stats,
    reset() {
      stats.shots = stats.hits = stats.kills = 0;
    },
    playerShot(origin, dir, { range = 300 } = {}) {
      stats.shots++;
      const mp = context.multiplayer;
      const originArray = [origin.x, origin.y, origin.z];
      const dirArray = [dir.x, dir.y, dir.z];
      const wall = context.physics.raycast(origin, dir, range);
      const wallDist = wall ? wall.dist : range;
      const remote = mp && mp.remote ? mp.remote.raycast(originArray, dirArray, wallDist) : null;
      const drone = mp && mp.drones ? mp.drones.raycast(originArray, dirArray, wallDist) : null;

      let target = null;
      if (remote && (!drone || remote.dist <= drone.dist)) target = remote;
      else if (drone) target = drone;

      if (mp && mp.sendFire) mp.sendFire(originArray, dirArray);

      if (target) {
        stats.hits++;
        return {
          point: new Vector3(target.point[0], target.point[1], target.point[2]),
          normal: dir.clone().negate(),
          dist: target.dist,
          surface: target.playerId != null ? "player" : "drone",
          enemy: null,
          part: target.part || "body",
          dir: dir.clone(),
          from: "player",
        };
      }

      if (wall) {
        const impact = {
          ...wall,
          enemy: null,
          dir: dir.clone(),
          from: "player",
        };
        context.events.emit("impact", impact);
        return impact;
      }
      return null;
    },
    enemyShot() {
      return false;
    },
    explode() {},
  };
}
