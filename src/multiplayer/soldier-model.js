// Procedural heavy-breacher model for remote players.
// Pure geometry/materials: no DOM, no WebGL, safe to build under Node tests.
import {
  Box3,
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from "../vendor/three-r180.js";
import { colorGeometry, mergeGeometries } from "../core/geometry.js";

const COLORS = {
  fabric: 0x434a3f,
  fabricDark: 0x3a4038,
  fabricLight: 0x4c5347,
  armor: 0x32383b,
  armorLight: 0x3c4245,
  webbing: 0x4d4d42,
  webbingDark: 0x434339,
  rubber: 0x1d1f20,
  glass: 0x162426,
  metal: 0x17191a,
  metalLight: 0x333839,
  skin: 0x7d6350,
};

const BODY_MATERIAL = new MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.85,
  metalness: 0.08,
});
const METAL_MATERIAL = new MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.42,
  metalness: 0.55,
});
const GLASS_MATERIAL = new MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.18,
  metalness: 0.4,
});

const _color = new Color();

function linear(hex) {
  _color.setHex(hex);
  return [_color.r, _color.g, _color.b];
}

function box(width, height, depth) {
  return new BoxGeometry(width, height, depth);
}

function cylinder(radiusTop, radiusBottom, height, segments = 6) {
  return new CylinderGeometry(radiusTop, radiusBottom, height, segments);
}

function sphere(radius, widthSegments = 8, heightSegments = 6) {
  return new SphereGeometry(radius, widthSegments, heightSegments);
}

function add(parts, material, geometry, hex, position = [0, 0, 0], rotation = [0, 0, 0], scale = null) {
  let result = geometry.index ? geometry.toNonIndexed() : geometry;
  if (result !== geometry) geometry.dispose();
  if (scale) result.scale(scale[0], scale[1], scale[2]);
  if (rotation[0]) result.rotateX(rotation[0]);
  if (rotation[1]) result.rotateY(rotation[1]);
  if (rotation[2]) result.rotateZ(rotation[2]);
  result.translate(position[0], position[1], position[2]);
  colorGeometry(result, linear(hex));
  parts.push({ material, geometry: result });
}

export function createSoldierModel({ accentColor = 0xd9822b, variant = {} } = {}) {
  const visorDown = !!variant.visorDown;
  const pack = ((variant.pack | 0) % 3 + 3) % 3;
  const antennaSide = variant.antennaSide < 0 ? -1 : 1;
  const meshes = [];
  let triangles = 0;

  function buildGroup(name, parts) {
    const group = new Group();
    group.name = name;
    const buckets = new Map();
    for (const part of parts) {
      if (!buckets.has(part.material)) buckets.set(part.material, []);
      buckets.get(part.material).push(part.geometry);
    }
    for (const [kind, geometries] of buckets) {
      const merged =
        geometries.length === 1
          ? geometries[0]
          : mergeGeometries(geometries, false);
      if (!merged) {
        for (const geometry of geometries) geometry.dispose();
        continue;
      }
      const material =
        kind === "metal"
          ? METAL_MATERIAL
          : kind === "glass"
            ? GLASS_MATERIAL
            : BODY_MATERIAL;
      const mesh = new Mesh(merged, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      meshes.push(mesh);
      triangles +=
        (merged.index ? merged.index.count : merged.attributes.position.count) /
        3;
      if (merged !== geometries[0]) {
        for (const geometry of geometries) geometry.dispose();
      }
    }
    return group;
  }

  // ---- torso -------------------------------------------------------------
  const torsoParts = [];
  add(torsoParts, "body", box(0.42, 0.24, 0.26), COLORS.fabricDark, [0, -0.06, 0]);
  add(torsoParts, "body", box(0.46, 0.4, 0.28), COLORS.fabric, [0, 0.24, 0]);
  add(torsoParts, "body", box(0.38, 0.1, 0.24), COLORS.fabricLight, [0, 0.46, 0]);
  add(torsoParts, "body", box(0.38, 0.36, 0.07), COLORS.armor, [0, 0.28, -0.16]);
  add(torsoParts, "body", box(0.4, 0.38, 0.07), COLORS.armorLight, [0, 0.3, 0.16]);
  add(torsoParts, "body", box(0.48, 0.15, 0.32), COLORS.webbing, [0, 0.06, 0]);

  for (const x of [-0.15, 0.15]) {
    add(torsoParts, "body", box(0.08, 0.36, 0.06), COLORS.webbingDark, [x, 0.38, -0.1]);
    add(torsoParts, "body", box(0.08, 0.36, 0.06), COLORS.webbingDark, [x, 0.38, 0.1]);
  }
  for (const x of [-0.13, 0, 0.13]) {
    add(torsoParts, "body", box(0.1, 0.14, 0.08), COLORS.webbing, [x, 0.18, -0.2]);
    add(torsoParts, "body", box(0.1, 0.04, 0.02), COLORS.webbingDark, [x, 0.24, -0.245]);
  }
  add(torsoParts, "body", box(0.17, 0.1, 0.07), COLORS.webbingDark, [0.1, 0.36, -0.21]);
  add(torsoParts, "body", box(0.09, 0.14, 0.06), COLORS.armor, [-0.17, 0.37, -0.18]);
  add(
    torsoParts,
    "body",
    cylinder(0.007, 0.007, 0.3, 4),
    COLORS.metal,
    [-0.17 + antennaSide * 0.025, 0.56, -0.18],
  );
  add(torsoParts, "body", box(0.46, 0.08, 0.32), COLORS.webbingDark, [0, -0.13, 0]);
  add(torsoParts, "body", box(0.08, 0.05, 0.03), COLORS.armor, [0, -0.13, -0.17]);
  for (const x of [-0.25, 0.25]) {
    add(torsoParts, "body", box(0.08, 0.13, 0.08), COLORS.webbing, [x, -0.08, 0.02]);
  }
  add(torsoParts, "body", box(0.03, 0.18, 0.05), COLORS.rubber, [0.25, -0.02, 0.1]);
  add(torsoParts, "body", box(0.06, 0.03, 0.02), accentColor, [0.13, 0.44, -0.17]);

  if (pack === 0) {
    add(torsoParts, "body", box(0.28, 0.32, 0.14), COLORS.webbing, [0, 0.28, 0.25]);
    add(torsoParts, "body", box(0.28, 0.06, 0.15), COLORS.armorLight, [0, 0.46, 0.25]);
    for (const x of [-0.17, 0.17]) {
      add(torsoParts, "body", box(0.06, 0.16, 0.06), COLORS.webbingDark, [x, 0.25, 0.25]);
    }
  } else if (pack === 1) {
    add(torsoParts, "body", box(0.24, 0.4, 0.12), COLORS.webbingDark, [0, 0.26, 0.24]);
    add(
      torsoParts,
      "body",
      cylinder(0.012, 0.012, 0.32, 4),
      COLORS.rubber,
      [0.1, 0.36, 0.2],
      [0, 0, 0.4],
    );
    add(torsoParts, "body", box(0.06, 0.05, 0.04), COLORS.rubber, [0.13, 0.52, 0.18]);
  } else {
    add(torsoParts, "body", box(0.34, 0.28, 0.18), COLORS.webbing, [0, 0.3, 0.27]);
    add(torsoParts, "body", box(0.34, 0.05, 0.19), COLORS.webbingDark, [0, 0.45, 0.27]);
    for (const x of [-0.21, 0.21]) {
      add(torsoParts, "body", box(0.07, 0.16, 0.1), COLORS.webbingDark, [x, 0.3, 0.27]);
    }
  }
  add(torsoParts, "body", box(0.12, 0.03, 0.04), COLORS.webbingDark, [0, 0.55, 0.16]);

  // ---- head --------------------------------------------------------------
  const headParts = [];
  add(headParts, "body", cylinder(0.055, 0.065, 0.1, 6), COLORS.skin, [0, -0.03, 0]);
  add(headParts, "body", box(0.19, 0.21, 0.19), COLORS.skin, [0, 0.1, 0]);
  add(
    headParts,
    "body",
    sphere(0.145, 8, 6),
    COLORS.armor,
    [0, 0.19, 0],
    [0, 0, 0],
    [1.05, 0.78, 1.12],
  );
  add(headParts, "body", box(0.24, 0.05, 0.24), COLORS.armor, [0, 0.155, 0]);
  add(headParts, "body", box(0.24, 0.035, 0.07), COLORS.armor, [0, 0.15, -0.13]);
  for (const x of [-0.12, 0.12]) {
    add(headParts, "body", box(0.03, 0.04, 0.16), COLORS.metalLight, [x, 0.19, -0.02]);
  }
  add(headParts, "body", box(0.06, 0.07, 0.05), COLORS.metal, [0, 0.26, -0.14]);
  add(headParts, "body", box(0.04, 0.02, 0.16), accentColor, [0, 0.245, 0.01]);
  for (const x of [-0.115, 0.115]) {
    add(
      headParts,
      "body",
      cylinder(0.03, 0.03, 0.045, 6),
      COLORS.rubber,
      [x, 0.07, 0],
      [0, 0, Math.PI / 2],
    );
  }
  add(headParts, "body", box(0.015, 0.015, 0.12), COLORS.metal, [0.1, 0.03, -0.08]);

  if (visorDown) {
    add(headParts, "glass", box(0.18, 0.09, 0.03), COLORS.glass, [0, 0.105, -0.115]);
    add(headParts, "body", box(0.15, 0.08, 0.06), COLORS.rubber, [0, 0.04, -0.1]);
    add(
      headParts,
      "body",
      cylinder(0.03, 0.035, 0.06, 6),
      COLORS.rubber,
      [0.085, 0.02, -0.14],
      [Math.PI / 2, 0, 0],
    );
  } else {
    add(headParts, "glass", box(0.19, 0.055, 0.05), COLORS.glass, [0, 0.25, -0.11]);
    add(headParts, "body", box(0.2, 0.02, 0.02), COLORS.rubber, [0, 0.22, -0.13]);
  }
  for (const x of [-0.1, 0.1]) {
    add(
      headParts,
      "body",
      box(0.015, 0.11, 0.015),
      COLORS.webbingDark,
      [x, 0.02, -0.06],
      [0, 0, x * 0.8],
    );
  }

  // ---- arms --------------------------------------------------------------
  function buildArm(side) {
    const parts = [];
    add(parts, "body", box(0.16, 0.13, 0.2), COLORS.armor, [0, 0.02, 0]);
    add(parts, "body", box(0.12, 0.22, 0.14), COLORS.fabric, [0, -0.12, 0]);
    add(parts, "body", box(0.11, 0.08, 0.13), COLORS.armorLight, [0, -0.25, -0.02]);
    add(parts, "body", box(0.1, 0.2, 0.12), COLORS.fabricDark, [0, -0.37, 0]);
    add(parts, "body", box(0.09, 0.1, 0.12), COLORS.rubber, [0, -0.49, 0]);
    add(parts, "body", box(0.02, 0.08, 0.08), accentColor, [side * 0.065, -0.12, 0]);
    add(parts, "body", box(0.08, 0.06, 0.05), COLORS.armorLight, [0, -0.16, -0.09]);
    return buildGroup(side < 0 ? "soldier-arm-left" : "soldier-arm-right", parts);
  }

  // ---- legs --------------------------------------------------------------
  function buildLeg(side) {
    const thighParts = [];
    add(thighParts, "body", box(0.16, 0.34, 0.18), COLORS.fabric, [0, -0.17, 0]);
    add(
      thighParts,
      "body",
      box(0.11, 0.13, 0.06),
      COLORS.webbing,
      [side * 0.04, -0.18, -0.1],
    );
    if (side > 0) {
      add(thighParts, "body", box(0.08, 0.17, 0.07), COLORS.rubber, [0.1, -0.2, -0.03]);
      add(thighParts, "body", box(0.035, 0.09, 0.05), COLORS.rubber, [0.1, -0.09, -0.07]);
    }
    const thigh = buildGroup(
      side < 0 ? "soldier-thigh-left" : "soldier-thigh-right",
      thighParts,
    );

    const kneeParts = [];
    add(kneeParts, "body", box(0.15, 0.1, 0.13), COLORS.armor, [0, -0.01, -0.08]);
    add(kneeParts, "body", box(0.14, 0.3, 0.16), COLORS.fabricDark, [0, -0.18, 0]);
    add(kneeParts, "body", box(0.17, 0.04, 0.17), COLORS.webbingDark, [0, -0.3, 0]);
    add(kneeParts, "body", box(0.16, 0.13, 0.2), COLORS.rubber, [0, -0.37, -0.03]);
    add(kneeParts, "body", box(0.16, 0.09, 0.12), COLORS.rubber, [0, -0.42, -0.14]);
    add(kneeParts, "body", box(0.17, 0.04, 0.28), COLORS.rubber, [0, -0.47, -0.06]);
    const knee = buildGroup(
      side < 0 ? "soldier-knee-left" : "soldier-knee-right",
      kneeParts,
    );
    knee.position.set(0, -0.38, 0);
    thigh.add(knee);
    return { thigh, knee };
  }

  // ---- weapon ------------------------------------------------------------
  const weaponParts = [];
  add(weaponParts, "metal", box(0.055, 0.09, 0.38), COLORS.metal, [0, 0, 0]);
  add(weaponParts, "metal", box(0.045, 0.08, 0.2), COLORS.metal, [0, -0.005, 0.26]);
  add(weaponParts, "metal", box(0.05, 0.1, 0.03), COLORS.rubber, [0, -0.01, 0.37]);
  add(
    weaponParts,
    "metal",
    cylinder(0.016, 0.016, 0.32, 6),
    COLORS.metal,
    [0, 0.01, -0.38],
    [Math.PI / 2, 0, 0],
  );
  add(weaponParts, "metal", box(0.05, 0.055, 0.24), COLORS.metalLight, [0, 0.01, -0.24]);
  add(
    weaponParts,
    "metal",
    cylinder(0.024, 0.02, 0.06, 6),
    COLORS.metal,
    [0, 0.01, -0.55],
    [Math.PI / 2, 0, 0],
  );
  add(weaponParts, "metal", box(0.05, 0.055, 0.09), COLORS.armor, [0, 0.085, -0.03]);
  add(weaponParts, "glass", box(0.035, 0.035, 0.01), COLORS.glass, [0, 0.09, -0.075]);
  add(weaponParts, "metal", box(0.04, 0.02, 0.2), COLORS.metalLight, [0, 0.055, -0.2]);
  add(weaponParts, "metal", box(0.04, 0.15, 0.07), accentColor, [0, -0.1, 0.03]);
  add(
    weaponParts,
    "metal",
    box(0.035, 0.1, 0.05),
    COLORS.rubber,
    [0, -0.08, 0.12],
    [-0.2, 0, 0],
  );

  // ---- assembly ----------------------------------------------------------
  const root = new Group();
  root.name = "soldier";
  const torso = buildGroup("soldier-torso", torsoParts);
  torso.position.set(0, 0.9, 0);
  root.add(torso);

  const head = buildGroup("soldier-head", headParts);
  head.position.set(0, 0.62, 0);
  torso.add(head);

  const armLeft = buildArm(-1);
  armLeft.position.set(-0.34, 0.5, 0);
  armLeft.rotation.z = 0.08;
  torso.add(armLeft);
  const armRight = buildArm(1);
  armRight.position.set(0.34, 0.5, 0);
  armRight.rotation.z = -0.08;
  torso.add(armRight);

  const legLeft = buildLeg(-1);
  legLeft.thigh.position.set(-0.15, 0.88, 0);
  root.add(legLeft.thigh);
  const legRight = buildLeg(1);
  legRight.thigh.position.set(0.15, 0.88, 0);
  root.add(legRight.thigh);

  const weapon = buildGroup("soldier-weapon", weaponParts);
  weapon.position.set(0.12, 0.28, -0.24);
  torso.add(weapon);

  const muzzle = new Group();
  muzzle.name = "soldier-muzzle";
  muzzle.position.set(0, 0.01, -0.58);
  weapon.add(muzzle);

  const tagAnchor = new Group();
  tagAnchor.name = "soldier-tag-anchor";
  tagAnchor.position.set(0, 2.12, 0);
  root.add(tagAnchor);

  root.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(root);
  const height = bounds.max.y - bounds.min.y;

  return {
    root,
    parts: {
      torso,
      head,
      armLeft,
      armRight,
      legLeft: legLeft.thigh,
      legRight: legRight.thigh,
      kneeLeft: legLeft.knee,
      kneeRight: legRight.knee,
      weapon,
      muzzle,
      tagAnchor,
    },
    meshes,
    triangles: Math.round(triangles),
    height,
    dispose() {
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        mesh.removeFromParent();
      }
      meshes.length = 0;
    },
  };
}
