import test from "node:test";
import assert from "node:assert/strict";
import { createSoldierModel } from "../src/multiplayer/soldier-model.js";
import { Box3, Vector3 } from "../src/vendor/three-r180.js";

test("soldier model stays within silhouette and performance budget", () => {
  const accents = [0xd9822b, 0x4a90d9, 0x54a86b];
  for (let variant = 0; variant < 3; variant++) {
    const model = createSoldierModel({
      accentColor: accents[variant],
      variant: {
        visorDown: variant % 2 === 0,
        pack: variant,
        antennaSide: variant % 2 === 0 ? 1 : -1,
      },
    });
    model.root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(model.root);
    const height = box.max.y - box.min.y;
    assert.ok(height > 1.75 && height < 1.9, `height ${height}`);
    assert.ok(model.meshes.length <= 11, `meshes ${model.meshes.length}`);
    assert.ok(model.triangles <= 4000, `triangles ${model.triangles}`);
    assert.ok(
      model.parts.tagAnchor.position.y > 1.9,
      `tag anchor y ${model.parts.tagAnchor.position.y}`,
    );
    const muzzle = new Vector3();
    model.parts.muzzle.getWorldPosition(muzzle);
    assert.ok(muzzle.z < -0.3, `muzzle z ${muzzle.z}`);
    for (const mesh of model.meshes) {
      assert.ok(mesh.geometry.attributes.color, "vertex colors present");
    }
    model.dispose();
  }
});
