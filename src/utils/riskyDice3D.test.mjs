import test from "node:test";
import assert from "node:assert/strict";
import { createIcosahedronData, quatRotateVec } from "./riskyDice3D.js";

test("regular icosahedron has exactly 20 outward faces (1 大凶 + 19 大吉) and 3 curse-adjacent faces", () => {
  const geo = createIcosahedronData();
  assert.equal(geo.faces.length, 20);
  assert.equal(geo.vertexCount, 60);
  assert.equal(geo.faces.filter((f) => f.isCurse).length, 1);
  assert.equal(geo.faces[0].isCurse, true);
  assert.equal(geo.adjacentToCurse.length, 3);
  assert.ok(geo.inradius > 0.79 && geo.inradius < 0.80);

  for (const face of geo.faces) {
    const dot =
      face.normal[0] * face.centroid[0] +
      face.normal[1] * face.centroid[1] +
      face.normal[2] * face.centroid[2];
    assert.ok(dot > 0.75, `face ${face.index} normal should point strictly outward`);
  }
});

test("every face targetQuat rotates that face strictly upward (+Y) with upright kanji (-Z)", () => {
  const geo = createIcosahedronData();
  for (const face of geo.faces) {
    const nUp = quatRotateVec(face.targetQuat, face.normal);
    const vForward = quatRotateVec(face.targetQuat, face.vAxis);
    const uRight = quatRotateVec(face.targetQuat, face.uAxis);

    assert.ok(Math.abs(nUp[0]) < 1e-5 && Math.abs(nUp[1] - 1) < 1e-5 && Math.abs(nUp[2]) < 1e-5,
      `face ${face.index} normal should map to (0,1,0), got ${nUp}`);
    assert.ok(Math.abs(vForward[0]) < 1e-5 && Math.abs(vForward[1]) < 1e-5 && Math.abs(vForward[2] + 1) < 1e-5,
      `face ${face.index} vAxis should map to (0,0,-1), got ${vForward}`);
    assert.ok(Math.abs(uRight[0] - 1) < 1e-5 && Math.abs(uRight[1]) < 1e-5 && Math.abs(uRight[2]) < 1e-5,
      `face ${face.index} uAxis should map to (1,0,0), got ${uRight}`);
  }
});
