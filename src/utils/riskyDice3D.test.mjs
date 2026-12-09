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

test("chamfered render mesh: 20 faces + 30 edge strips + 12 corner caps, all wound outward", async () => {
  const { createBeveledDiceMesh, DICE_MATERIAL } = await import("./riskyDice3D.js");
  const mesh = createBeveledDiceMesh();
  assert.equal(mesh.vertexCount, 20 * 3 + 30 * 6 + 12 * 5 * 3);
  assert.ok(mesh.shrink > 0.8 && mesh.shrink < 1);

  const p = mesh.positions;
  for (let t = 0; t < mesh.vertexCount / 3; t++) {
    const v = (i) => [p[(t * 3 + i) * 3], p[(t * 3 + i) * 3 + 1], p[(t * 3 + i) * 3 + 2]];
    const [a, b, c] = [v(0), v(1), v(2)];
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const centroid = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    assert.ok(n[0] * centroid[0] + n[1] * centroid[1] + n[2] * centroid[2] > 0, `triangle ${t} must face outward`);
  }

  const mats = Array.from(mesh.materials);
  assert.equal(mats.filter((m) => m === DICE_MATERIAL.curse).length, 3);
  assert.equal(mats.filter((m) => m === DICE_MATERIAL.lucky).length, 19 * 3);
  assert.equal(mats.filter((m) => m === DICE_MATERIAL.metal).length, 30 * 6 + 12 * 15);
});

test("throw timeline scales with power and stretches the settle for a near-miss", async () => {
  const { planThrowTimeline } = await import("./riskyDice3D.js");
  const soft = planThrowTimeline({ power: 0 });
  const hard = planThrowTimeline({ power: 1 });
  assert.ok(hard.toss > soft.toss && hard.airMs > soft.airMs && hard.turns[0] > soft.turns[0]);
  assert.deepEqual(planThrowTimeline({ power: 7 }), hard);
  assert.deepEqual(planThrowTimeline({ power: -3 }), soft);
  const miss = planThrowTimeline({ power: 0.5, nearMiss: true });
  const plain = planThrowTimeline({ power: 0.5 });
  assert.ok(miss.settleMs > plain.settleMs * 2);
  assert.equal(miss.totalMs, miss.airMs + miss.settleMs);
});
