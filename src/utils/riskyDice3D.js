/* Zero-dependency WebGL scene for Hunter x Hunter No. 025 Risky Dice (リスキーダイス).
 * The canonical obsidian-black regular icosahedron (references/cards/025.webp):
 *  - 19 polished obsidian faces inlaid with ivory 「大吉」, 1 face with crimson 「大凶」
 *  - Real chamfered silver edges and corner caps (a separate render mesh)
 *  - Mirror-like obsidian reflecting a procedural casino (lantern, neon panels, felt)
 *  - Chiselled kanji: the normal bends along the glyph edge so carvings catch light
 *  - Printed crimson Dorias felt, soft cast shadow, Nen (練) aura while charging
 *  - Power/direction-aware toss, three bounces, near-miss teeter on the 大凶 ridge
 */

/* ============================================================================
 * VECTOR, MATRIX & QUATERNION MATH
 * ============================================================================ */

function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function vScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vCross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function vLen(a) { return Math.hypot(a[0], a[1], a[2]); }
function vNorm(a) {
  const l = vLen(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

export function quatNorm(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

export function quatMul(a, b) {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function quatFromAxisAngle(axis, angle) {
  const [x, y, z] = vNorm(axis);
  const half = angle * 0.5;
  const s = Math.sin(half);
  return [x * s, y * s, z * s, Math.cos(half)];
}

export function quatSlerp(a, b, t) {
  let [ax, ay, az, aw] = a;
  let [bx, by, bz, bw] = b;
  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx; by = -by; bz = -bz; bw = -bw;
  }
  if (dot > 0.9995) {
    return quatNorm([
      ax + (bx - ax) * t,
      ay + (by - ay) * t,
      az + (bz - az) * t,
      aw + (bw - aw) * t,
    ]);
  }
  const theta0 = Math.acos(Math.min(1, Math.max(-1, dot)));
  const theta = theta0 * t;
  const sinT = Math.sin(theta);
  const sin0 = Math.sin(theta0);
  const s0 = Math.cos(theta) - (dot * sinT) / sin0;
  const s1 = sinT / sin0;
  return quatNorm([
    s0 * ax + s1 * bx,
    s0 * ay + s1 * by,
    s0 * az + s1 * bz,
    s0 * aw + s1 * bw,
  ]);
}

/* Convert a 3x3 proper rotation matrix (row-major 9 floats) to a unit quaternion */
export function quatFromMat3(m) {
  const m00 = m[0], m01 = m[1], m02 = m[2];
  const m10 = m[3], m11 = m[4], m12 = m[5];
  const m20 = m[6], m21 = m[7], m22 = m[8];
  const trace = m00 + m11 + m22;
  let x, y, z, w;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1.0) * 2;
    w = 0.25 * s;
    x = (m21 - m12) / s;
    y = (m02 - m20) / s;
    z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }
  return quatNorm([x, y, z, w]);
}

export function quatRotateVec(q, v) {
  const [qx, qy, qz, qw] = q;
  const [vx, vy, vz] = v;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

/* Column-major 4x4 matrix helpers for WebGL */
export function mat4FromQuatTranslate(q, tx = 0, ty = 0, tz = 0, scale = 1) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return new Float32Array([
    (1 - (yy + zz)) * scale, (xy + wz) * scale, (xz - wy) * scale, 0,
    (xy - wz) * scale, (1 - (xx + zz)) * scale, (yz + wx) * scale, 0,
    (xz + wy) * scale, (yz - wx) * scale, (1 - (xx + yy)) * scale, 0,
    tx, ty, tz, 1,
  ]);
}

function mat3FromQuat(q) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return new Float32Array([
    1 - (yy + zz), xy + wz, xz - wy,
    xy - wz, 1 - (xx + zz), yz + wx,
    xz + wy, yz - wx, 1 - (xx + yy),
  ]);
}

function mat4Perspective(fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function mat4LookAt(eye, target, up) {
  const z = vNorm(vSub(eye, target));
  const x = vNorm(vCross(up, z));
  const y = vCross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -vDot(x, eye), -vDot(y, eye), -vDot(z, eye), 1,
  ]);
}

function mat4Mul(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4 + 0];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    out[col * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

/* ============================================================================
 * EXACT REGULAR ICOSAHEDRON GEOMETRY (20 FACES: #0 = 大凶, #1..19 = 大吉)
 * ============================================================================ */

const PHI = (1 + Math.sqrt(5)) / 2;
const RAW_VERTS = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
].map((v) => vNorm(v));

const RAW_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

let cachedGeo = null;

export function createIcosahedronData() {
  if (cachedGeo) return cachedGeo;

  const positions = [];
  const normals = [];
  const uvs = [];
  const barys = [];
  const curseFlags = [];
  const faces = [];

  for (let i = 0; i < RAW_FACES.length; i++) {
    let [ia, ib, ic] = RAW_FACES[i];
    let va = RAW_VERTS[ia];
    let vb = RAW_VERTS[ib];
    let vc = RAW_VERTS[ic];
    const centroid = vScale(vAdd(vAdd(va, vb), vc), 1 / 3);
    let n = vNorm(vCross(vSub(vb, va), vSub(vc, va)));
    if (vDot(n, centroid) < 0) {
      [ib, ic] = [ic, ib];
      [vb, vc] = [vc, vb];
      n = vNorm(vCross(vSub(vb, va), vSub(vc, va)));
    }

    // Orthonormal face basis (u, v, n) with +v pointing straight toward apex va
    const vAxis = vNorm(vSub(va, centroid));
    const uAxis = vNorm(vCross(vAxis, n));
    const triRadius = vLen(vSub(va, centroid));

    // Exact rotation placing face i flat on top (normal -> +Y, upright vAxis -> -Z, uAxis -> +X)
    // R_target = R_world * R_local^T where R_world columns are [+X, -Z, +Y]
    const rotMat3 = [
      uAxis[0], uAxis[1], uAxis[2],         // row 0 -> world X = u
      n[0], n[1], n[2],                     // row 1 -> world Y = n
      -vAxis[0], -vAxis[1], -vAxis[2],      // row 2 -> world Z = -v
    ];
    const targetQuat = quatFromMat3(rotMat3);

    const isCurse = i === 0;
    const verts = [va, vb, vc];
    const barySet = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

    for (let k = 0; k < 3; k++) {
      const p = verts[k];
      const rel = vSub(p, centroid);
      const lx = vDot(rel, uAxis) / triRadius;
      const ly = vDot(rel, vAxis) / triRadius;
      // Map equilateral triangle neatly into 512x512 face texture with apex at top
      const u = 0.5 + lx * 0.45;
      const v = 0.42 + ly * 0.45;
      positions.push(p[0], p[1], p[2]);
      normals.push(n[0], n[1], n[2]);
      uvs.push(u, v);
      barys.push(barySet[k][0], barySet[k][1], barySet[k][2]);
      curseFlags.push(isCurse ? 1.0 : 0.0);
    }

    faces.push({
      index: i,
      indices: [ia, ib, ic],
      isCurse,
      centroid,
      normal: n,
      uAxis,
      vAxis,
      targetQuat,
    });
  }

  // Find the 3 Daikichi faces directly sharing an edge with Face 0 (Daikyo) for heart-stopping near-misses!
  const curseVerts = new Set(faces[0].indices);
  const adjacentToCurse = faces
    .filter((f) => !f.isCurse && f.indices.filter((idx) => curseVerts.has(idx)).length === 2)
    .map((f) => f.index);

  const inradius = vLen(faces[0].centroid);

  cachedGeo = {
    vertexCount: 60,
    inradius,
    faces,
    adjacentToCurse,
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    barys: new Float32Array(barys),
    curseFlags: new Float32Array(curseFlags),
  };
  return cachedGeo;
}

/* ============================================================================
 * CHAMFERED RENDER MESH
 * The logical icosahedron above drives physics, targets and tests. What we
 * draw is the same solid with every edge chamfered: each face is inset, the 30
 * edges become thin metal strips and the 12 corners pentagonal caps. Strip and
 * cap normals interpolate between the neighbouring face normals, so the edges
 * shade like rounded, polished metal instead of a painted line.
 * ============================================================================ */

export const DICE_BEVEL = 0.036; // in-plane chamfer width (circumradius = 1)

/* Seconds of holding to gather a full-power throw (the UI meter uses the same) */
export const CHARGE_FULL_SECONDS = 1.1;

export const DICE_MATERIAL = Object.freeze({ lucky: 0, curse: 1, metal: 2 });

let cachedMesh = null;

export function createBeveledDiceMesh() {
  if (cachedMesh) return cachedMesh;
  const geo = createIcosahedronData();

  const f0 = geo.faces[0];
  const [a0, b0] = f0.indices.map((i) => RAW_VERTS[i]);
  const triInradius = vLen(vSub(vScale(vAdd(a0, b0), 0.5), f0.centroid));
  const triRadius = vLen(vSub(a0, f0.centroid));
  const shrink = 1 - DICE_BEVEL / triInradius;

  const pos = [];
  const nrm = [];
  const uv = [];
  const tan = [];
  const mat = [];

  const pushVert = (p, n, t, m, u = 0, v = 0) => {
    pos.push(p[0], p[1], p[2]);
    nrm.push(n[0], n[1], n[2]);
    tan.push(t[0], t[1], t[2]);
    uv.push(u, v);
    mat.push(m);
  };

  // Emit a triangle with outward (CCW from outside) winding.
  const pushTri = (verts, outward) => {
    const [A, B, C] = verts;
    const n = vCross(vSub(B.p, A.p), vSub(C.p, A.p));
    const ordered = vDot(n, outward) >= 0 ? [A, B, C] : [A, C, B];
    for (const vert of ordered) pushVert(vert.p, vert.n, vert.t, vert.m, vert.u, vert.v);
  };

  const faceUv = (face, p) => {
    const rel = vSub(p, face.centroid);
    return [0.5 + (vDot(rel, face.uAxis) / triRadius) * 0.45, 0.42 + (vDot(rel, face.vAxis) / triRadius) * 0.45];
  };

  // insetCorner[faceIndex][vertexIndex] -> inset position
  const insetCorner = geo.faces.map((face) => {
    const map = new Map();
    for (const vi of face.indices) {
      map.set(vi, vAdd(face.centroid, vScale(vSub(RAW_VERTS[vi], face.centroid), shrink)));
    }
    return map;
  });

  // 1. Inset faces (carry the engraved kanji texture)
  for (const face of geo.faces) {
    const m = face.isCurse ? DICE_MATERIAL.curse : DICE_MATERIAL.lucky;
    const verts = face.indices.map((vi) => {
      const p = insetCorner[face.index].get(vi);
      const [u, v] = faceUv(face, p);
      return { p, n: face.normal, t: face.uAxis, m, u, v };
    });
    pushTri(verts, face.normal);
  }

  // 2. Edge strips (30)
  const edgeFaces = new Map();
  for (const face of geo.faces) {
    const [i, j, k] = face.indices;
    for (const [a, b] of [[i, j], [j, k], [k, i]]) {
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!edgeFaces.has(key)) edgeFaces.set(key, []);
      edgeFaces.get(key).push(face);
    }
  }
  for (const [key, pair] of edgeFaces) {
    const [vi, vj] = key.split("-").map(Number);
    const [fa, fb] = pair;
    const dir = vNorm(vSub(RAW_VERTS[vj], RAW_VERTS[vi]));
    const outward = vNorm(vAdd(RAW_VERTS[vi], RAW_VERTS[vj]));
    const metal = DICE_MATERIAL.metal;
    const Ai = { p: insetCorner[fa.index].get(vi), n: fa.normal, t: dir, m: metal };
    const Aj = { p: insetCorner[fa.index].get(vj), n: fa.normal, t: dir, m: metal };
    const Bi = { p: insetCorner[fb.index].get(vi), n: fb.normal, t: dir, m: metal };
    const Bj = { p: insetCorner[fb.index].get(vj), n: fb.normal, t: dir, m: metal };
    pushTri([Ai, Aj, Bj], outward);
    pushTri([Ai, Bj, Bi], outward);
  }

  // 3. Corner caps (12 pentagons)
  for (let vi = 0; vi < RAW_VERTS.length; vi++) {
    const V = RAW_VERTS[vi];
    const around = geo.faces.filter((f) => f.indices.includes(vi));
    const corners = around.map((f) => ({ p: insetCorner[f.index].get(vi), n: f.normal }));
    const center = vScale(corners.reduce((acc, c) => vAdd(acc, c.p), [0, 0, 0]), 1 / corners.length);
    // Sort corners by angle around V
    const ref = vNorm(vSub(corners[0].p, center));
    const side = vCross(V, ref);
    corners.sort((c1, c2) => {
      const d1 = vSub(c1.p, center);
      const d2 = vSub(c2.p, center);
      return Math.atan2(vDot(d1, side), vDot(d1, ref)) - Math.atan2(vDot(d2, side), vDot(d2, ref));
    });
    const metal = DICE_MATERIAL.metal;
    const C = { p: center, n: V, t: ref, m: metal };
    for (let k = 0; k < corners.length; k++) {
      const c1 = corners[k];
      const c2 = corners[(k + 1) % corners.length];
      pushTri([C, { p: c1.p, n: c1.n, t: ref, m: metal }, { p: c2.p, n: c2.n, t: ref, m: metal }], V);
    }
  }

  cachedMesh = {
    vertexCount: pos.length / 3,
    shrink,
    positions: new Float32Array(pos),
    normals: new Float32Array(nrm),
    uvs: new Float32Array(uv),
    tangents: new Float32Array(tan),
    materials: new Float32Array(mat),
  };
  return cachedMesh;
}

/* ============================================================================
 * FACE TEXTURES — inlaid enamel kanji (matches references/cards/025.webp)
 * Channels: R = enamel glyph mask, G = engraved border line, B = stone grain.
 * The shader derives the chiselled groove from the R gradient, so the kanji
 * catch the light as the die turns.
 * ============================================================================ */

const FACE_FONT = '"GI Display", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const SHOUT_FONT = '"GI Shout", "GI Numeral", system-ui, sans-serif';
const NUM_FONT = '"GI Numeral", "GI Display", system-ui, sans-serif';

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildFaceCanvas(isCurse) {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rand = seededRandom(isCurse ? 4049 : 2025);

  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, size, size);

  // B: polished stone grain — soft mottling + a few fine veins
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 90; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 20 + rand() * 70;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(0,0,${Math.round(18 + rand() * 26)},1)`);
    g.addColorStop(1, "rgba(0,0,0,1)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(0,0,90,1)";
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 7; i++) {
    let x = rand() * size;
    let y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += (rand() - 0.3) * 60;
      y += (rand() - 0.5) * 50;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Triangle frame (canvas Y is inverted vs WebGL UV)
  const cx = size * 0.5;
  const cy = size * (1 - 0.42);
  const shrink = createBeveledDiceMesh().shrink;
  const r = size * 0.45 * shrink - 20;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx - r * Math.sin(Math.PI / 3), cy + r * 0.5);
  ctx.lineTo(cx + r * Math.sin(Math.PI / 3), cy + r * 0.5);
  ctx.closePath();
  ctx.strokeStyle = "rgb(0,255,0)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // R: vertical kanji 「大吉」/「大凶」. Smiley Sans is oblique; un-skew it so
  // the carving stands upright like the card lettering.
  const botChar = isCurse ? "凶" : "吉";
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = "rgb(255,0,0)";
  ctx.strokeStyle = "rgb(255,0,0)";
  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `400 92px ${FACE_FONT}`;
  const drawGlyph = (ch, x, y) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.transform(1, 0, 0.17, 1, 0, 0);
    ctx.fillText(ch, 0, 0);
    ctx.strokeText(ch, 0, 0);
    ctx.restore();
  };
  drawGlyph("大", cx, cy - 46);
  drawGlyph(botChar, cx, cy + 46);
  if (isCurse) {
    // The canonical 大凶 face boxes its second glyph (see 025 card art)
    ctx.lineWidth = 6;
    ctx.strokeRect(cx - 50, cy + 46 - 50, 100, 100);
  }
  ctx.restore();

  return canvas;
}

/* ============================================================================
 * DORIAS FELT — a printed casino layout on crimson felt (Island Pop flat ink)
 * Covers world x/z in [-FELT_SPAN/2, FELT_SPAN/2]; canvas top = far side.
 * ============================================================================ */

const FELT_SPAN = 9;

function sparklePath(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.lineTo(x + s * 0.26, y - s * 0.26);
  ctx.lineTo(x + s, y);
  ctx.lineTo(x + s * 0.26, y + s * 0.26);
  ctx.lineTo(x, y + s);
  ctx.lineTo(x - s * 0.26, y + s * 0.26);
  ctx.lineTo(x - s, y);
  ctx.lineTo(x - s * 0.26, y - s * 0.26);
  ctx.closePath();
}

function buildFeltCanvas(size) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const k = size / FELT_SPAN; // px per world unit
  const c = size / 2;
  const rand = seededRandom(77);

  const GOLD = "#ffd23f"; // --sun
  const INK = "#16132e"; // --ink-900
  const CREAM = "#fff6e0"; // --cream

  // Flat crimson felt (Dorias pack red)
  ctx.fillStyle = "#9c1b3b";
  ctx.fillRect(0, 0, size, size);

  // Sunburst rays from the centre (flat colour wedges, Island Pop motif)
  ctx.save();
  ctx.translate(c, c);
  ctx.fillStyle = "rgba(255, 93, 93, 0.16)";
  const rays = 28;
  for (let i = 0; i < rays; i++) {
    const a0 = (i / rays) * Math.PI * 2;
    const a1 = a0 + (Math.PI * 2) / rays / 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, size, a0, a1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Diamond lattice stitched into the felt
  ctx.save();
  ctx.strokeStyle = "rgba(22, 19, 46, 0.2)";
  ctx.lineWidth = Math.max(1, k * 0.012);
  const step = k * 0.42;
  for (let d = -size; d < size * 2; d += step) {
    ctx.beginPath();
    ctx.moveTo(d, 0);
    ctx.lineTo(d + size, size);
    ctx.moveTo(d, 0);
    ctx.lineTo(d - size, size);
    ctx.stroke();
  }
  ctx.restore();

  // Felt fibre noise
  ctx.save();
  for (let i = 0; i < size * 6; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() < 0.5 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.06)";
    ctx.fillRect(x, y, 1.5, 1.5);
  }
  ctx.restore();

  // Scattered four-point sparkles
  ctx.save();
  for (let i = 0; i < 26; i++) {
    const ang = rand() * Math.PI * 2;
    const rr = (2.15 + rand() * 1.9) * k;
    const s = (0.05 + rand() * 0.07) * k;
    sparklePath(ctx, c + Math.cos(ang) * rr, c + Math.sin(ang) * rr, s);
    ctx.fillStyle = "rgba(255, 246, 224, 0.28)";
    ctx.fill();
  }
  ctx.restore();

  // Printed gold ring with ink hard-shadow (sticker keyline)
  const ring = (radius, width, color, shadow = true) => {
    if (shadow) {
      ctx.beginPath();
      ctx.arc(c, c + width * 0.9, radius, 0, Math.PI * 2);
      ctx.strokeStyle = INK;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(c, c, radius, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };

  const rIn = 1.34 * k;
  const rOut = 1.68 * k;
  // Darker band for the lettering
  ctx.beginPath();
  ctx.arc(c, c, rOut, 0, Math.PI * 2);
  ctx.arc(c, c, rIn, 0, Math.PI * 2, true);
  ctx.fillStyle = "rgba(22, 19, 46, 0.36)";
  ctx.fill();
  ring(rIn, k * 0.04, GOLD);
  ring(rOut, k * 0.028, GOLD);
  ring(1.0 * k, k * 0.014, "rgba(255, 210, 63, 0.4)", false);
  ring(2.3 * k, k * 0.02, "rgba(255, 210, 63, 0.35)", false);

  // Lettering around the band
  const text = "GREED ISLAND * DORIAS CASINO * RISKY DICE * 19 DAIKICHI * 1 DAIKYO * ";
  const glyphs = Array.from(text);
  const rText = (rIn + rOut) / 2;
  ctx.save();
  ctx.translate(c, c);
  ctx.font = `400 ${Math.round(k * 0.155)}px ${SHOUT_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const per = (Math.PI * 2) / glyphs.length;
  glyphs.forEach((ch, i) => {
    const a = -Math.PI / 2 + i * per;
    ctx.save();
    ctx.rotate(a);
    ctx.translate(rText, 0);
    ctx.rotate(Math.PI / 2);
    if (ch === "*") {
      sparklePath(ctx, 0, 0, k * 0.07);
      ctx.fillStyle = CREAM;
      ctx.fill();
    } else {
      ctx.fillStyle = INK;
      ctx.fillText(ch, 0, k * 0.018);
      ctx.fillStyle = GOLD;
      ctx.fillText(ch, 0, 0);
    }
    ctx.restore();
  });
  ctx.restore();

  // Diamond studs on the inner ring (8 cardinal points)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = c + Math.cos(a) * rIn;
    const y = c + Math.sin(a) * rIn;
    const s = k * (i % 2 === 0 ? 0.1 : 0.065);
    ctx.save();
    ctx.translate(x, y + k * 0.02);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.7, 0);
    ctx.lineTo(0, s);
    ctx.lineTo(-s * 0.7, 0);
    ctx.closePath();
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.translate(0, -k * 0.02);
    ctx.fillStyle = i % 2 === 0 ? GOLD : CREAM;
    ctx.fill();
    ctx.restore();
  }

  // Faint G.I. ring emblem under the die
  ctx.save();
  ctx.translate(c, c);
  ctx.strokeStyle = "rgba(255, 210, 63, 0.22)";
  ctx.fillStyle = "rgba(255, 210, 63, 0.22)";
  ctx.lineWidth = k * 0.03;
  ctx.beginPath();
  ctx.arc(0, 0, 0.66 * k, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = k * 0.018;
  ctx.beginPath();
  ctx.arc(0, 0, 0.42 * k, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    ctx.beginPath();
    ctx.moveTo(0, -0.92 * k);
    ctx.lineTo(0.09 * k, -0.7 * k);
    ctx.lineTo(0, -0.62 * k);
    ctx.lineTo(-0.09 * k, -0.7 * k);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Betting boxes: 大吉 ×19 (left) and 大凶 ×1 (right)
  const box = (x, label, odds, fill, ink) => {
    const w = 1.05 * k;
    const h = 1.32 * k;
    const bx = c + x * k - w / 2;
    const by = c - h / 2 + 0.1 * k;
    const rr = 0.14 * k;
    const rounded = (ox, oy) => {
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(bx + ox, by + oy, w, h, rr) : ctx.rect(bx + ox, by + oy, w, h);
    };
    rounded(0, k * 0.05);
    ctx.fillStyle = INK;
    ctx.fill();
    rounded(0, 0);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = k * 0.028;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = ink;
    ctx.font = `400 ${Math.round(k * 0.34)}px ${FACE_FONT}`;
    ctx.fillText(label[0], bx + w / 2, by + h * 0.27);
    ctx.fillText(label[1], bx + w / 2, by + h * 0.55);
    ctx.font = `400 ${Math.round(k * 0.2)}px ${NUM_FONT}`;
    ctx.fillText(odds, bx + w / 2, by + h * 0.83);
  };
  box(-2.75, "大吉", "× 19", GOLD, INK);
  box(2.75, "大凶", "× 1", INK, "#ff5d5d");

  return canvas;
}

function uploadTexture(gl, canvas, { flipY = true, existing = null } = {}) {
  const tex = existing || gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic")
    || gl.getExtension("WEBKIT_EXT_TEXTURE_FILTER_ANISOTROPIC");
  if (aniso) {
    const maxA = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
    gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxA));
  }
  return tex;
}

/* ============================================================================
 * GLSL
 * ============================================================================ */

const FLOOR_VERT = `
attribute vec3 a_pos;
uniform mat4 u_viewProj;
varying vec3 v_world;
void main() {
  v_world = a_pos;
  gl_Position = u_viewProj * vec4(a_pos, 1.0);
}
`;

const FLOOR_FRAG = `
precision highp float;
varying vec3 v_world;
uniform sampler2D u_felt;
uniform vec3 u_diePos;
uniform float u_inradius;
uniform float u_mood; // 0 neutral, +1 lucky, -1 curse, +2 paladin
uniform float u_moodStrength;
uniform float u_charge;
uniform float u_time;

void main() {
  vec2 xz = v_world.xz;
  float r = length(xz);
  vec3 felt = texture2D(u_felt, xz / ${FELT_SPAN.toFixed(1)} + 0.5).rgb;

  // Overhead Dorias lantern pool: warm centre, falling off into the room
  float spot = exp(-r * r * (0.15 + u_charge * 0.08));
  vec3 col = felt * (0.30 + 0.86 * spot) + vec3(0.10, 0.06, 0.02) * spot;

  // 練 — aura ripples converge on the die while the throw is charged
  if (u_charge > 0.01) {
    float ripple = smoothstep(0.75, 1.0, sin(r * 7.0 + u_time * 9.0));
    float band = exp(-r * r * 0.32) * u_charge;
    col += vec3(1.0, 0.82, 0.25) * band * (0.08 + 0.22 * ripple);
  }

  // Result aura radiating from beneath the settled die
  float dDie = length(xz - u_diePos.xz);
  if (u_moodStrength > 0.01) {
    float wave = smoothstep(0.6, 1.0, sin(dDie * 6.0 - u_time * 4.0));
    float aura = exp(-dDie * dDie * 0.7) * u_moodStrength;
    if (u_mood > 1.5) {
      float ring = exp(-pow(dDie - (0.95 + 0.18 * sin(u_time * 3.0)), 2.0) * 16.0);
      col += vec3(0.42, 0.83, 0.35) * (aura * 0.35 + ring * u_moodStrength * 0.5);
    } else if (u_mood > 0.5) {
      col += vec3(1.0, 0.80, 0.25) * aura * (0.28 + 0.2 * wave);
    } else if (u_mood < -0.5) {
      col = mix(col, vec3(0.10, 0.02, 0.05), u_moodStrength * 0.55);
      col += vec3(1.0, 0.2, 0.18) * aura * (0.32 + 0.25 * wave);
    }
  }

  // Soft cast shadow (offset away from the lantern) + tight contact occlusion
  float lift = max(0.0, u_diePos.y - u_inradius);
  vec2 sc = u_diePos.xz + vec2(-0.10, 0.16) * (0.4 + lift * 0.5);
  float sd = length((xz - sc) * vec2(1.0, 1.08));
  float sr = 0.92 + lift * 0.45;
  float shadow = (1.0 - smoothstep(sr * 0.3, sr * 1.3, sd)) * clamp(0.72 - lift * 0.2, 0.16, 0.72);
  float contact = (1.0 - smoothstep(0.2, 0.86, dDie)) * clamp(1.0 - lift * 2.5, 0.0, 1.0) * 0.55;
  col *= (1.0 - shadow) * (1.0 - contact);

  float alpha = 1.0 - smoothstep(2.9, 4.5, r);
  gl_FragColor = vec4(col, alpha);
}
`;

const DICE_VERT = `
attribute vec3 a_pos;
attribute vec3 a_norm;
attribute vec2 a_uv;
attribute vec3 a_tan;
attribute float a_mat;

uniform mat4 u_model;
uniform mat4 u_viewProj;
uniform mat3 u_normalMat;

varying vec3 v_worldPos;
varying vec3 v_worldNorm;
varying vec3 v_worldTan;
varying vec2 v_uv;
varying float v_mat;

void main() {
  vec4 world = u_model * vec4(a_pos, 1.0);
  v_worldPos = world.xyz;
  v_worldNorm = normalize(u_normalMat * a_norm);
  v_worldTan = normalize(u_normalMat * a_tan);
  v_uv = a_uv;
  v_mat = a_mat;
  gl_Position = u_viewProj * world;
}
`;

const DICE_FRAG = `
precision highp float;

varying vec3 v_worldPos;
varying vec3 v_worldNorm;
varying vec3 v_worldTan;
varying vec2 v_uv;
varying float v_mat;

uniform sampler2D u_luckyTex;
uniform sampler2D u_curseTex;
uniform vec3 u_eyePos;
uniform float u_mood; // 0 neutral, +1 lucky, -1 curse, +2 paladin
uniform float u_moodStrength;
uniform float u_charge;
uniform float u_time;

const float TEXEL = 1.6 / 512.0;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

// A rectangular studio light seen in direction R (centre c, axes a/b, half sizes w/h)
float softbox(vec3 R, vec3 c, vec3 a, vec3 b, float w, float h) {
  float facing = dot(R, c);
  if (facing <= 0.0) return 0.0;
  vec2 q = vec2(dot(R, a), dot(R, b)) / facing;
  return (1.0 - smoothstep(w * 0.7, w, abs(q.x))) * (1.0 - smoothstep(h * 0.7, h, abs(q.y)));
}

// The casino the obsidian reflects: violet ceiling, warm lantern, pink & sun
// neon panels, crimson felt below.
vec3 casinoEnv(vec3 R, float blur) {
  float y = R.y;
  vec3 ceiling = mix(vec3(0.05, 0.035, 0.12), vec3(0.16, 0.11, 0.32), smoothstep(0.0, 1.0, y));
  vec3 felt = vec3(0.085, 0.010, 0.026);
  vec3 col = mix(felt, ceiling, smoothstep(-0.1, 0.1, y));
  col += vec3(0.22, 0.10, 0.24) * exp(-abs(y) * 8.0) * 0.35;

  vec3 Ld = normalize(vec3(0.22, 1.0, 0.3));
  float lan = max(dot(R, Ld), 0.0);
  col += vec3(1.0, 0.86, 0.62) * (pow(lan, mix(600.0, 60.0, blur)) * mix(22.0, 3.0, blur) + pow(lan, 18.0) * 0.4);

  vec3 cL = normalize(vec3(-1.0, 0.55, 0.35));
  vec3 aL = normalize(cross(cL, vec3(0.0, 1.0, 0.0)));
  vec3 bL = normalize(cross(aL, cL));
  col += vec3(1.0, 0.48, 0.78) * softbox(R, cL, aL, bL, 0.22 + blur * 0.3, 0.75) * mix(2.6, 0.8, blur);

  vec3 cR = normalize(vec3(1.0, 0.42, -0.25));
  vec3 aR = normalize(cross(cR, vec3(0.0, 1.0, 0.0)));
  vec3 bR = normalize(cross(aR, cR));
  col += vec3(1.0, 0.85, 0.35) * softbox(R, cR, aR, bR, 0.16 + blur * 0.3, 0.6) * mix(2.2, 0.7, blur);

  // Wide cool fill from behind the camera so facing facets never go dead
  vec3 cF = normalize(vec3(0.0, 0.5, 1.0));
  vec3 aF = vec3(1.0, 0.0, 0.0);
  vec3 bF = normalize(cross(aF, cF));
  col += vec3(0.55, 0.62, 0.95) * softbox(R, cF, aF, bF, 0.9, 0.18 + blur * 0.2) * mix(0.55, 0.25, blur);
  return col;
}

void main() {
  vec3 N = normalize(v_worldNorm);
  vec3 V = normalize(u_eyePos - v_worldPos);

  vec3 moodTint = u_mood > 1.5 ? vec3(0.42, 0.83, 0.35)
    : u_mood > 0.5 ? vec3(1.0, 0.80, 0.3)
    : u_mood < -0.5 ? vec3(1.0, 0.2, 0.15)
    : vec3(1.0);
  float moodK = u_moodStrength;

  vec3 L = normalize(vec3(1.0, 5.8, 1.6) - v_worldPos);
  vec3 keyCol = mix(vec3(1.0, 0.92, 0.78), moodTint, moodK * 0.45) * 2.3;
  vec3 color;

  if (v_mat > 1.5) {
    // Polished silver chamfer
    vec3 R = reflect(-V, N);
    float ndv = max(dot(N, V), 0.0);
    vec3 metal = mix(vec3(0.72, 0.74, 0.80), moodTint * vec3(0.95, 0.85, 0.7), moodK * 0.6 * step(0.5, abs(u_mood)));
    vec3 F = metal + (1.0 - metal) * pow(1.0 - ndv, 5.0);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 90.0) * 3.0;
    color = F * (casinoEnv(R, 0.25) * 0.85 + keyCol * spec) + metal * (0.07 + 0.12 * max(dot(N, L), 0.0));
  } else {
    bool curse = v_mat > 0.5;
    vec4 t = curse ? texture2D(u_curseTex, v_uv) : texture2D(u_luckyTex, v_uv);
    float glyph = t.r;
    float line = t.g;
    float grain = t.b;

    // Chiselled groove: bend the normal along the glyph gradient
    float gx = (curse ? texture2D(u_curseTex, v_uv + vec2(TEXEL, 0.0)).r : texture2D(u_luckyTex, v_uv + vec2(TEXEL, 0.0)).r)
             - (curse ? texture2D(u_curseTex, v_uv - vec2(TEXEL, 0.0)).r : texture2D(u_luckyTex, v_uv - vec2(TEXEL, 0.0)).r);
    float gy = (curse ? texture2D(u_curseTex, v_uv + vec2(0.0, TEXEL)).r : texture2D(u_luckyTex, v_uv + vec2(0.0, TEXEL)).r)
             - (curse ? texture2D(u_curseTex, v_uv - vec2(0.0, TEXEL)).r : texture2D(u_luckyTex, v_uv - vec2(0.0, TEXEL)).r);
    vec3 T = normalize(v_worldTan - N * dot(v_worldTan, N));
    vec3 B = cross(N, T);
    vec3 Np = normalize(N + (T * gx + B * gy) * 0.9);

    vec3 stone = vec3(0.020, 0.020, 0.028) * (0.8 + grain * 1.6);
    vec3 enamel = curse ? vec3(0.80, 0.05, 0.035) : vec3(0.86, 0.82, 0.70);
    vec3 albedo = mix(stone, enamel, glyph);

    float ndl = max(dot(Np, L), 0.0);
    float ndv = max(dot(Np, V), 0.0);
    vec3 H = normalize(L + V);

    // Diffuse: key + soft ambient from the room
    vec3 ambient = vec3(0.16, 0.13, 0.24) + vec3(0.10, 0.02, 0.03) * max(-Np.y, 0.0);
    color = albedo * (keyCol * ndl * 0.55 + ambient);

    // Obsidian is a mirror; enamel is satin
    float gloss = mix(1.0, 0.0, glyph);
    float F0 = mix(0.05, 0.03, glyph);
    float F = F0 + (1.0 - F0) * pow(1.0 - ndv, 5.0) * 0.55;
    vec3 R = reflect(-V, Np);
    color += casinoEnv(R, mix(0.05, 0.8, glyph)) * F * mix(1.0, 0.35, glyph);
    color += keyCol * pow(max(dot(Np, H), 0.0), mix(40.0, 700.0, gloss)) * mix(0.12, 2.4, gloss) * F * 4.0;

    // Thin engraved border inlay
    color += vec3(0.32, 0.33, 0.38) * line * (0.12 + ndl * 0.25);

    // Enamel stays legible on steep facets
    color += enamel * glyph * 0.10;

    if (curse) {
      float pulse = 0.55 + 0.45 * sin(u_time * 5.2);
      float boost = u_mood < -0.5 ? (0.5 + 0.9 * moodK * pulse) : 0.12;
      color += vec3(1.0, 0.12, 0.06) * glyph * boost;
    } else if (u_mood > 0.5 && u_mood < 1.5 && moodK > 0.01) {
      float topMask = smoothstep(0.8, 0.98, N.y);
      float shimmer = 0.7 + 0.3 * sin(u_time * 4.0);
      color += vec3(1.0, 0.78, 0.3) * glyph * topMask * moodK * 0.55 * shimmer;
    }
  }

  // 練 — the die itself glows at the rim while aura gathers
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  color += vec3(1.0, 0.85, 0.4) * rim * u_charge * 0.6;

  color = aces(color * 1.05);
  gl_FragColor = vec4(pow(color, vec3(1.0 / 2.2)), 1.0);
}
`;

/* Ink keyline: back faces of a slightly inflated hull (Island Pop outline on the hero object) */
const OUTLINE_VERT = `
attribute vec3 a_pos;
uniform mat4 u_model;
uniform mat4 u_viewProj;
uniform float u_width;
void main() {
  vec3 p = a_pos + normalize(a_pos) * u_width;
  gl_Position = u_viewProj * (u_model * vec4(p, 1.0));
}
`;

const OUTLINE_FRAG = `
precision mediump float;
void main() {
  gl_FragColor = vec4(0.086, 0.075, 0.180, 1.0);
}
`;

/* Nen aura shell: a flickering, flame-edged halo drawn additively around the die */
const AURA_VERT = `
attribute vec3 a_pos;
uniform mat4 u_model;
uniform mat4 u_viewProj;
uniform mat3 u_normalMat;
uniform float u_inflate;
uniform float u_time;
varying vec3 v_n;
varying vec3 v_wp;
varying float v_wave;
void main() {
  vec3 dir = normalize(a_pos);
  vec3 up = u_normalMat * dir;
  float wave = sin(dir.x * 7.0 + dir.z * 5.0 + u_time * 6.5) * 0.5
             + sin(dir.y * 9.0 - u_time * 8.0) * 0.5;
  float lift = max(0.0, (u_normalMat * dir).y);
  vec3 p = dir * (1.0 + u_inflate * (1.0 + 0.4 * wave + 0.7 * lift * lift));
  vec4 w = u_model * vec4(p, 1.0);
  v_wp = w.xyz;
  v_n = normalize(up);
  v_wave = wave;
  gl_Position = u_viewProj * w;
}
`;

const AURA_FRAG = `
precision highp float;
varying vec3 v_n;
varying vec3 v_wp;
varying float v_wave;
uniform vec3 u_eyePos;
uniform vec3 u_auraCol;
uniform float u_strength;
uniform float u_time;
void main() {
  vec3 N = normalize(v_n);
  vec3 V = normalize(u_eyePos - v_wp);
  float rim = pow(1.0 - abs(dot(N, V)), 1.25);
  float flick = 0.7 + 0.3 * sin(v_wp.y * 16.0 - u_time * 11.0 + v_wave * 2.5);
  float a = rim * flick * u_strength;
  gl_FragColor = vec4(u_auraCol * a * 1.35, a * 0.9);
}
`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    if (typeof console !== "undefined") console.warn("[riskyDice3D] shader:", gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function link(gl, vsSrc, fsSrc) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  return prog;
}

/* ============================================================================
 * THROW CHOREOGRAPHY (pure — exported for tests)
 * power 0..1 scales toss height, spin and airtime; a near-miss adds a long
 * teeter on the ridge next to 大凶 before the die tips over to 大吉.
 * ============================================================================ */

export function planThrowTimeline({ power = 0.5, nearMiss = false } = {}) {
  const p = Math.max(0, Math.min(1, Number(power) || 0));
  const airMs = 1180 + p * 360;
  const settleMs = nearMiss ? 1500 : 620;
  return {
    power: p,
    airMs,
    settleMs,
    totalMs: airMs + settleMs,
    toss: 1.55 + p * 1.15,
    bounces: [0.82 + p * 0.4, 0.3 + p * 0.14, 0.09],
    turns: [5.0 + p * 3.6, 3.0 + p * 2.2],
  };
}

/* ============================================================================
 * LIVE SCENE
 * ============================================================================ */

export function createRiskyDiceScene(canvas, { onBounce, onSettle, onSuspense, onRollComplete } = {}) {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;

  const geo = createIcosahedronData();
  const mesh = createBeveledDiceMesh();
  const floorProg = link(gl, FLOOR_VERT, FLOOR_FRAG);
  const diceProg = link(gl, DICE_VERT, DICE_FRAG);
  const auraProg = link(gl, AURA_VERT, AURA_FRAG);
  const outlineProg = link(gl, OUTLINE_VERT, OUTLINE_FRAG);
  if (!floorProg || !diceProg || !auraProg || !outlineProg) return null;

  const makeBuf = (data) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  };
  const floorBuf = makeBuf(new Float32Array([
    -5, 0, -5, 5, 0, -5, -5, 0, 5,
    -5, 0, 5, 5, 0, -5, 5, 0, 5,
  ]));
  const posBuf = makeBuf(mesh.positions);
  const normBuf = makeBuf(mesh.normals);
  const uvBuf = makeBuf(mesh.uvs);
  const tanBuf = makeBuf(mesh.tangents);
  const matBuf = makeBuf(mesh.materials);

  const rect0 = canvas.getBoundingClientRect();
  const feltSize = Math.max(rect0.width, rect0.height) > 520 ? 2048 : 1024;
  const luckyTex = uploadTexture(gl, buildFaceCanvas(false));
  const curseTex = uploadTexture(gl, buildFaceCanvas(true));
  const feltTex = uploadTexture(gl, buildFeltCanvas(feltSize), { flipY: false });

  // Redraw the printed type once the UI fonts are ready (first paint uses fallbacks)
  let fontsAlive = true;
  if (typeof document !== "undefined" && document.fonts?.load) {
    Promise.all([
      document.fonts.load(`400 92px ${FACE_FONT}`, "大吉凶"),
      document.fonts.load(`400 40px ${SHOUT_FONT}`, "GREED"),
      document.fonts.load(`400 40px ${NUM_FONT}`, "19"),
    ]).then(() => {
      if (!fontsAlive) return;
      uploadTexture(gl, buildFaceCanvas(false), { existing: luckyTex });
      uploadTexture(gl, buildFaceCanvas(true), { existing: curseTex });
      uploadTexture(gl, buildFeltCanvas(feltSize), { flipY: false, existing: feltTex });
    }).catch(() => {});
  }

  const loc = (prog, names) => Object.fromEntries(names.map((n) => [
    n,
    n.startsWith("a_") ? gl.getAttribLocation(prog, n) : gl.getUniformLocation(prog, n),
  ]));
  const fLoc = loc(floorProg, ["a_pos", "u_viewProj", "u_felt", "u_diePos", "u_inradius", "u_mood", "u_moodStrength", "u_charge", "u_time"]);
  const dLoc = loc(diceProg, ["a_pos", "a_norm", "a_uv", "a_tan", "a_mat", "u_model", "u_viewProj", "u_normalMat", "u_luckyTex", "u_curseTex", "u_eyePos", "u_mood", "u_moodStrength", "u_charge", "u_time"]);
  const oLoc = loc(outlineProg, ["a_pos", "u_model", "u_viewProj", "u_width"]);
  const aLoc = loc(auraProg, ["a_pos", "u_model", "u_viewProj", "u_normalMat", "u_inflate", "u_time", "u_eyePos", "u_auraCol", "u_strength"]);

  // Opening pose: 大吉 facing the player with the crimson 大凶 peeking over the top
  const initialQuat = quatNorm(
    quatMul(
      quatFromAxisAngle([0, 1, 0], 0.32),
      quatMul(quatFromAxisAngle([1, 0, 0], -0.44), geo.faces[0].targetQuat),
    ),
  );
  const hoverY = geo.inradius + 0.22;

  const state = {
    quat: initialQuat,
    pos: [0, hoverY, 0],
    mode: "idle", // "idle" | "rolling" | "settled"
    mood: 0,
    moodStrength: 0,
    targetMoodStrength: 0,
    charging: false,
    chargeLevel: 0,
    chargePower: 0,
    dragVelX: 0,
    dragVelY: 0,
    dragging: false,
    roll: null,
    cam: { zoom: 1.08, lookX: 0, lookZ: 0, lookY: 0.72, back: 1.85 },
    shake: 0,
    viewProj: null,
    destroyed: false,
    raf: 0,
    startTime: performance.now(),
    lastTime: performance.now(),
  };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.floor(rect.width * dpr));
    const h = Math.max(2, Math.floor(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function startRoll({ isLucky, shieldedByPaladin = false, payload = null, power = 0.5, direction = null } = {}) {
    // 大凶 lands face 0; 大吉 lands any other face — a third of the time on one
    // bordering 大凶, teetering on the shared ridge first.
    let targetFaceIdx = 0;
    let isNearMiss = false;
    if (isLucky) {
      if (Math.random() < 0.34 && geo.adjacentToCurse.length > 0) {
        targetFaceIdx = geo.adjacentToCurse[Math.floor(Math.random() * geo.adjacentToCurse.length)];
        isNearMiss = true;
      } else {
        targetFaceIdx = 1 + Math.floor(Math.random() * 19);
      }
    }

    const yawJitter = (Math.random() - 0.5) * 0.48;
    const targetQuat = quatNorm(
      quatMul(quatFromAxisAngle([0, 1, 0], yawJitter), geo.faces[targetFaceIdx].targetQuat),
    );

    let approachQuat;
    if (isNearMiss) {
      const curseYawed = quatNorm(quatMul(quatFromAxisAngle([0, 1, 0], yawJitter), geo.faces[0].targetQuat));
      approachQuat = quatSlerp(targetQuat, curseYawed, 0.5);
    } else {
      const tiltAxis = vNorm([Math.random() - 0.5, 0.15, Math.random() - 0.5]);
      approachQuat = quatNorm(quatMul(quatFromAxisAngle(tiltAxis, 0.56), targetQuat));
    }

    const plan = planThrowTimeline({ power, nearMiss: isNearMiss });
    const landPos = [(Math.random() - 0.5) * 0.3, geo.inradius, (Math.random() - 0.5) * 0.2];
    // Throw from the player's side, or along the flick direction (screen x → world x, screen y → world z)
    let from;
    const dirLen = direction ? Math.hypot(direction[0], direction[1]) : 0;
    if (dirLen > 0.001) {
      const dx = direction[0] / dirLen;
      const dz = direction[1] / dirLen;
      from = [landPos[0] - dx * 1.5, landPos[2] - dz * 1.5];
    } else {
      from = [(Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.4), 1.4];
    }
    from[0] = Math.max(-1.8, Math.min(1.8, from[0]));
    from[1] = Math.max(-1.3, Math.min(1.5, from[1]));

    // Spin axis follows the direction of travel so the die visibly rolls forward
    const travel = vNorm([landPos[0] - from[0], 0, landPos[2] - from[1]]);
    const rollAxis = vNorm(vAdd(vCross([0, 1, 0], travel), [(Math.random() - 0.5) * 0.5, 0.25, (Math.random() - 0.5) * 0.5]));

    state.mode = "rolling";
    state.charging = false;
    state.chargeLevel = 0;
    state.mood = 0;
    state.targetMoodStrength = 0;
    state.moodStrength = 0;
    state.dragVelX = 0;
    state.dragVelY = 0;
    state.roll = {
      t0: performance.now(),
      plan,
      startPos: [from[0], state.pos[1], from[1]],
      landPos,
      startQuat: [...state.quat],
      spinAxis: rollAxis,
      spinAxis2: vNorm([(Math.random() - 0.5) * 0.9, 0.9, 0.6]),
      approachQuat,
      targetQuat,
      isLucky,
      isNearMiss,
      shieldedByPaladin,
      payload,
      fired: new Set(),
      midQuat: null,
    };
  }

  function applyDragDelta(dx, dy) {
    if (state.mode === "rolling") return;
    const qY = quatFromAxisAngle([0, 1, 0], dx * 0.011);
    const qX = quatFromAxisAngle([1, 0, 0], dy * 0.011);
    state.quat = quatNorm(quatMul(qY, quatMul(qX, state.quat)));
    state.dragVelX = dx * 0.008;
    state.dragVelY = dy * 0.008;
  }

  function setDragging(flag) {
    state.dragging = Boolean(flag);
    // Picking the die back up after a result lifts it off the felt
    if (state.dragging && state.mode === "settled") {
      state.mode = "idle";
      state.targetMoodStrength = 0;
    }
  }

  function setCharging(flag) {
    state.charging = Boolean(flag);
    if (state.charging) {
      state.chargePower = 0;
      if (state.mode === "settled") {
        state.mode = "idle";
        state.targetMoodStrength = 0;
      }
    }
  }

  const fireOnce = (r, key, fn) => {
    if (r.fired.has(key)) return;
    r.fired.add(key);
    fn();
  };

  function updatePhysics(now, dt) {
    const tSec = (now - state.startTime) / 1000;
    state.moodStrength += (state.targetMoodStrength - state.moodStrength) * Math.min(1, dt * 4.5);
    const charging = state.charging && state.mode !== "rolling";
    if (charging) state.chargePower = Math.min(1, state.chargePower + dt / CHARGE_FULL_SECONDS);
    const targetCharge = charging ? 0.35 + 0.65 * state.chargePower : 0;
    state.chargeLevel += (targetCharge - state.chargeLevel) * Math.min(1, dt * 8);
    state.shake *= Math.exp(-dt * 10);

    if (state.mode === "rolling" && state.roll) {
      const r = state.roll;
      const { plan } = r;
      const elapsed = now - r.t0;
      const air = Math.min(1, elapsed / plan.airMs);

      const moveEase = 1 - Math.pow(1 - Math.min(1, elapsed / (plan.airMs * 1.02)), 2.35);
      const px = r.startPos[0] + (r.landPos[0] - r.startPos[0]) * moveEase;
      const pz = r.startPos[2] + (r.landPos[2] - r.startPos[2]) * moveEase;
      const pan = Math.max(-0.6, Math.min(0.6, px * 0.5));

      // Airborne: toss arc, then three decaying bounces
      let h = 0;
      const [b1, b2, b3] = plan.bounces;
      if (air < 0.343) {
        const u = air / 0.343;
        const startLift = Math.max(0, r.startPos[1] - geo.inradius);
        h = startLift * (1 - u) + plan.toss * Math.sin(u * Math.PI * 0.9 + 0.1) * (u < 0.1 ? u / 0.1 : 1);
      } else if (air < 0.657) {
        fireOnce(r, "b1", () => { state.shake = 0.9 * (0.6 + plan.power * 0.6); onBounce?.(1.0, pan); });
        const u = (air - 0.343) / 0.314;
        h = b1 * 4 * u * (1 - u);
      } else if (air < 0.871) {
        fireOnce(r, "b2", () => { state.shake = 0.45; onBounce?.(0.62, pan); });
        const u = (air - 0.657) / 0.214;
        h = b2 * 4 * u * (1 - u);
      } else if (air < 1) {
        fireOnce(r, "b3", () => { state.shake = 0.18; onBounce?.(0.32, pan); });
        const u = (air - 0.871) / 0.129;
        h = b3 * 4 * u * (1 - u);
      }
      state.pos = [px, geo.inradius + Math.max(0, h), pz];

      const tumbleEnd = plan.airMs * 0.97;
      if (elapsed < tumbleEnd) {
        const spinP = elapsed / tumbleEnd;
        const spinEase = 1 - Math.pow(1 - spinP, 1.6); // fast out of the hand, slowing on the felt
        const qSpin = quatMul(
          quatFromAxisAngle(r.spinAxis, spinEase * Math.PI * plan.turns[0]),
          quatFromAxisAngle(r.spinAxis2, spinEase * Math.PI * plan.turns[1]),
        );
        const tumbled = quatNorm(quatMul(qSpin, r.startQuat));
        const blend = spinP > 0.55 ? Math.pow((spinP - 0.55) / 0.45, 1.6) : 0;
        state.quat = quatSlerp(tumbled, r.approachQuat, blend);
        r.midQuat = state.quat;
      } else {
        const u = Math.min(1, (elapsed - tumbleEnd) / (plan.totalMs - tumbleEnd));
        let tSlerp;
        if (r.isNearMiss) {
          // Balanced on the 大凶 ridge: lean back toward 大凶, hesitate, then tip over
          fireOnce(r, "suspense", () => onSuspense?.());
          const hold = 0.58;
          if (u < hold) {
            const w = u / hold;
            tSlerp = -0.16 * Math.sin(w * Math.PI) * (1 - w * 0.4) + 0.05 * Math.sin(w * Math.PI * 5) * (1 - w);
          } else {
            const w = (u - hold) / (1 - hold);
            if (w > 0.4) fireOnce(r, "settle", () => { state.shake = 0.25; onSettle?.(pan); });
            const ease = 1 - Math.pow(1 - w, 3.2);
            tSlerp = ease - Math.exp(-6 * w) * Math.sin(w * Math.PI * 2.4) * 0.12;
          }
        } else {
          if (u > 0.62) fireOnce(r, "settle", () => onSettle?.(pan));
          const ease = 1 - Math.pow(1 - u, 2.8);
          tSlerp = ease - Math.exp(-5.4 * u) * Math.sin(u * Math.PI * 2.2) * 0.14;
        }
        state.quat = quatSlerp(r.midQuat || r.approachQuat, r.targetQuat, Math.min(1, tSlerp));
      }

      if (elapsed >= plan.totalMs) {
        state.quat = r.targetQuat;
        state.pos = [r.landPos[0], geo.inradius, r.landPos[2]];
        state.mode = "settled";
        state.mood = r.isLucky ? 1 : r.shieldedByPaladin ? 2 : -1;
        state.targetMoodStrength = 1.0;
        if (!r.isLucky && !r.shieldedByPaladin) state.shake = 1.1;
        const finishedPayload = r.payload;
        state.roll = null;
        onRollComplete?.(finishedPayload);
      }
      return tSec;
    }

    if (state.chargeLevel > 0.02) {
      // Gathering 練: the die rises, trembles and spins faster with power
      const c = state.chargeLevel;
      const jitter = 0.02 + 0.05 * state.chargePower;
      const lift = hoverY + 0.1 + c * 0.4 + Math.sin(tSec * 24.0) * 0.02 * c;
      state.pos = [
        state.pos[0] * 0.85 + Math.sin(tSec * 48.0) * jitter * c,
        state.pos[1] + (lift - state.pos[1]) * Math.min(1, dt * 10),
        state.pos[2] * 0.85 + Math.cos(tSec * 53.0) * jitter * 0.8 * c,
      ];
      const qChargeY = quatFromAxisAngle([0, 1, 0], dt * (1.6 + c * 7.5));
      const qChargeX = quatFromAxisAngle([1, 0, 0], Math.sin(tSec * 22.0) * dt * 1.4 * c);
      state.quat = quatNorm(quatMul(qChargeY, quatMul(qChargeX, state.quat)));
    } else if (state.mode === "idle") {
      // Hover: glide back to the centre and drift
      const targetY = hoverY + Math.sin(tSec * 1.9) * 0.06;
      const k = Math.min(1, dt * 4);
      state.pos = [
        state.pos[0] + (0 - state.pos[0]) * k,
        state.pos[1] + (targetY - state.pos[1]) * k,
        state.pos[2] + (0 - state.pos[2]) * k,
      ];
      if (!state.dragging) {
        if (Math.abs(state.dragVelX) > 0.0005 || Math.abs(state.dragVelY) > 0.0005) {
          const qY = quatFromAxisAngle([0, 1, 0], state.dragVelX);
          const qX = quatFromAxisAngle([1, 0, 0], state.dragVelY);
          state.quat = quatNorm(quatMul(qY, quatMul(qX, state.quat)));
          state.dragVelX *= 0.93;
          state.dragVelY *= 0.93;
        } else {
          const slowY = quatFromAxisAngle([0, 1, 0], dt * 0.42);
          const slowX = quatFromAxisAngle([1, 0, 0], Math.sin(tSec * 0.7) * dt * 0.16);
          state.quat = quatNorm(quatMul(slowY, quatMul(slowX, state.quat)));
        }
      }
    }
    return tSec;
  }

  function cameraFor(aspect, tSec, dt) {
    const settled = state.mode === "settled";
    // Narrow (portrait) trays need to step back to keep the die and its bounces in frame
    const fit = aspect < 1.25 ? Math.pow(1.25 / Math.max(0.5, aspect), 0.75) : 1;
    const targetZoom = (settled ? 0.9 : state.chargeLevel > 0.05 ? 1.02 : 1.1) * fit;
    const follow = settled ? 0.85 : 0.22;
    const k = Math.min(1, dt * (settled ? 2.2 : 3.2));
    const cam = state.cam;
    cam.zoom += (targetZoom - cam.zoom) * k;
    cam.lookX += (state.pos[0] * follow - cam.lookX) * k;
    // Settled: aim a little in front of the die so it sits above the verdict stamp
    cam.lookZ += (state.pos[2] * follow + (settled ? 0.5 : 0.04) - cam.lookZ) * k;
    cam.lookY += ((settled ? 0.55 : 0.72) - cam.lookY) * k;
    // Settled: tilt toward top-down so the verdict face reads square-on
    cam.back += ((settled ? 1.2 : 1.85) - cam.back) * k;
    const s = state.shake;
    const shakeX = s > 0.01 ? Math.sin(tSec * 91) * 0.05 * s : 0;
    const shakeY = s > 0.01 ? Math.cos(tSec * 77) * 0.04 * s : 0;
    const eye = [cam.lookX * 0.4 + shakeX, 5.25 * cam.zoom + shakeY, cam.back * cam.zoom + cam.lookZ * 0.4];
    const look = [cam.lookX, cam.lookY, cam.lookZ];
    return { eye, look };
  }

  function render(now) {
    if (state.destroyed) return;
    state.raf = requestAnimationFrame(render);
    if (typeof document !== "undefined" && document.hidden) {
      state.lastTime = now;
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, (now - state.lastTime) / 1000));
    state.lastTime = now;
    const tSec = updatePhysics(now, dt);

    resize();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const aspect = canvas.width / Math.max(1, canvas.height);
    const { eye, look } = cameraFor(aspect, tSec, dt);
    const view = mat4LookAt(eye, look, [0, 1, 0]);
    const proj = mat4Perspective((35 * Math.PI) / 180, aspect, 0.1, 40);
    const viewProj = mat4Mul(proj, view);
    state.viewProj = viewProj;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    // 1. Felt
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(floorProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, floorBuf);
    gl.enableVertexAttribArray(fLoc.a_pos);
    gl.vertexAttribPointer(fLoc.a_pos, 3, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(fLoc.u_viewProj, false, viewProj);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, feltTex);
    gl.uniform1i(fLoc.u_felt, 2);
    gl.uniform3f(fLoc.u_diePos, state.pos[0], state.pos[1], state.pos[2]);
    gl.uniform1f(fLoc.u_inradius, geo.inradius);
    gl.uniform1f(fLoc.u_mood, state.mood);
    gl.uniform1f(fLoc.u_moodStrength, state.moodStrength);
    gl.uniform1f(fLoc.u_charge, state.chargeLevel);
    gl.uniform1f(fLoc.u_time, tSec);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    const bindAttr = (buf, l, size) => {
      if (l < 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0);
    };
    const model = mat4FromQuatTranslate(state.quat, state.pos[0], state.pos[1], state.pos[2], 1.0);
    const normMat = mat3FromQuat(state.quat);

    // 2. Ink keyline (inverted hull)
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);
    gl.useProgram(outlineProg);
    bindAttr(posBuf, oLoc.a_pos, 3);
    gl.uniformMatrix4fv(oLoc.u_model, false, model);
    gl.uniformMatrix4fv(oLoc.u_viewProj, false, viewProj);
    gl.uniform1f(oLoc.u_width, 0.035);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);

    // 3. Die
    gl.cullFace(gl.BACK);
    gl.useProgram(diceProg);
    bindAttr(posBuf, dLoc.a_pos, 3);
    bindAttr(normBuf, dLoc.a_norm, 3);
    bindAttr(uvBuf, dLoc.a_uv, 2);
    bindAttr(tanBuf, dLoc.a_tan, 3);
    bindAttr(matBuf, dLoc.a_mat, 1);

    gl.uniformMatrix4fv(dLoc.u_model, false, model);
    gl.uniformMatrix4fv(dLoc.u_viewProj, false, viewProj);
    gl.uniformMatrix3fv(dLoc.u_normalMat, false, normMat);
    gl.uniform3f(dLoc.u_eyePos, eye[0], eye[1], eye[2]);
    gl.uniform1f(dLoc.u_mood, state.mood);
    gl.uniform1f(dLoc.u_moodStrength, state.moodStrength);
    gl.uniform1f(dLoc.u_charge, state.chargeLevel);
    gl.uniform1f(dLoc.u_time, tSec);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, luckyTex);
    gl.uniform1i(dLoc.u_luckyTex, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, curseTex);
    gl.uniform1i(dLoc.u_curseTex, 1);

    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
    [dLoc.a_norm, dLoc.a_uv, dLoc.a_tan, dLoc.a_mat].forEach((l) => { if (l >= 0) gl.disableVertexAttribArray(l); });

    // 4. Nen aura (charging = gathering gold; results = golden / crimson / leaf glow)
    const resultAura = state.mode === "settled" ? state.moodStrength : 0;
    const auraStrength = Math.max(state.chargeLevel * 0.95, resultAura * 0.55);
    if (auraStrength > 0.02) {
      let auraCol = [1.0, 0.86, 0.42];
      if (state.chargeLevel < resultAura * 0.55) {
        auraCol = state.mood > 1.5 ? [0.55, 1.0, 0.5] : state.mood > 0.5 ? [1.0, 0.82, 0.3] : [1.0, 0.18, 0.2];
      }
      gl.useProgram(auraProg);
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      bindAttr(posBuf, aLoc.a_pos, 3);
      gl.uniformMatrix4fv(aLoc.u_model, false, model);
      gl.uniformMatrix4fv(aLoc.u_viewProj, false, viewProj);
      gl.uniformMatrix3fv(aLoc.u_normalMat, false, normMat);
      gl.uniform1f(aLoc.u_inflate, 0.1 + auraStrength * 0.26);
      gl.uniform1f(aLoc.u_time, tSec);
      gl.uniform3f(aLoc.u_eyePos, eye[0], eye[1], eye[2]);
      gl.uniform3f(aLoc.u_auraCol, auraCol[0], auraCol[1], auraCol[2]);
      gl.uniform1f(aLoc.u_strength, auraStrength);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
      gl.depthMask(true);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.disable(gl.CULL_FACE);
  }

  /* Where the die sits on screen, in CSS px relative to the canvas */
  function getDieScreenPoint() {
    const rect = canvas.getBoundingClientRect();
    const m = state.viewProj;
    if (!m) return { x: rect.width / 2, y: rect.height / 2 };
    const [x, y, z] = state.pos;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (!cw) return { x: rect.width / 2, y: rect.height / 2 };
    return { x: (cx / cw * 0.5 + 0.5) * rect.width, y: (1 - (cy / cw * 0.5 + 0.5)) * rect.height };
  }

  state.raf = requestAnimationFrame(render);

  return {
    startRoll,
    applyDragDelta,
    setDragging,
    setCharging,
    getDieScreenPoint,
    getChargePower: () => state.chargePower,
    destroy() {
      state.destroyed = true;
      fontsAlive = false;
      cancelAnimationFrame(state.raf);
      [luckyTex, curseTex, feltTex].forEach((t) => gl.deleteTexture(t));
      [floorBuf, posBuf, normBuf, uvBuf, tanBuf, matBuf].forEach((b) => gl.deleteBuffer(b));
      [floorProg, diceProg, auraProg, outlineProg].forEach((p) => gl.deleteProgram(p));
    },
  };
}
