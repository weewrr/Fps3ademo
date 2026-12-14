// Pure ray intersection and position-history sampling helpers.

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
  return {
    t,
    point: [
      origin[0] + dir[0] * t,
      origin[1] + dir[1] * t,
      origin[2] + dir[2] * t,
    ],
  };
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
          best = {
            t,
            point: [
              origin[0] + dir[0] * t,
              y,
              origin[2] + dir[2] * t,
            ],
          };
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
