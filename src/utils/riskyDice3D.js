/* Pure zero-dependency WebGL 3D engine for Hunter x Hunter No. 025 Risky Dice (リスキーダイス).
 * Faithfully recreates the canonical obsidian-black regular 20-sided icosahedron:
 *  - 19 matte-obsidian triangular faces engraved with ivory-white kanji 「大吉」
 *  - 1 ominous face engraved with blood-crimson kanji 「大凶」
 *  - Fine metallic silver-grey beveled triangular edges (computed per-fragment via barycentrics)
 *  - Real 3D perspective, overhead Dorias lantern lighting, moonlight rim, dynamic contact shadow
 *  - Multi-bounce gravity toss physics, near-miss edge-creep wobble, and interactive 3D drag-to-spin!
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
 * CANONICAL ENGRAVED KANJI FACE TEXTURES (matches references/cards/025.webp)
 * ============================================================================ */

function buildFaceCanvas(isCurse) {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  // 1. Matte obsidian-charcoal stone base
  const bg = ctx.createRadialGradient(size * 0.5, size * 0.52, 20, size * 0.5, size * 0.52, size * 0.6);
  if (isCurse) {
    bg.addColorStop(0, "#1c191d");
    bg.addColorStop(0.75, "#121116");
    bg.addColorStop(1, "#0b0a0e");
  } else {
    bg.addColorStop(0, "#24272f");
    bg.addColorStop(0.72, "#17191f");
    bg.addColorStop(1, "#0f1116");
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // 2. Subtle brushed dark-stone micro-grain
  ctx.save();
  for (let i = 0; i < 240; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 18 + Math.random() * 55;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(255,255,255,0.022)" : "rgba(0,0,0,0.065)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len * 0.85, y + len * 0.45);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Fine engraved inner triangular border accent
  const cx = size * 0.5;
  const cy = size * (1 - 0.42); // canvas Y is inverted vs WebGL UV!
  const r = size * 0.395;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx - r * Math.sin(Math.PI / 3), cy + r * 0.5);
  ctx.lineTo(cx + r * Math.sin(Math.PI / 3), cy + r * 0.5);
  ctx.closePath();
  ctx.strokeStyle = isCurse ? "rgba(218, 56, 44, 0.22)" : "rgba(182, 190, 204, 0.14)";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  // 4. Canonical vertical engraved Kanji: 「大吉」 (ivory) or 「大凶」 (blood crimson)
  const topChar = "大";
  const botChar = isCurse ? "凶" : "吉";
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '600 86px "Songti SC", "STSong", "Noto Serif CJK SC", "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif';

  const topY = cy - 52;
  const botY = cy + 44;

  // Deep chiseled shadow groove
  ctx.fillStyle = "rgba(0, 0, 0, 0.85)";
  ctx.fillText(topChar, cx + 2, topY + 3);
  ctx.fillText(botChar, cx + 2, botY + 3);

  if (isCurse) {
    // Subtle menacing crimson outer bloom + vivid blood-red engraving
    ctx.shadowColor = "rgba(255, 42, 28, 0.72)";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#e83828";
    ctx.fillText(topChar, cx, topY);
    ctx.fillText(botChar, cx, botY);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#ff6e58";
    ctx.lineWidth = 1.1;
    ctx.strokeText(topChar, cx, topY);
    ctx.strokeText(botChar, cx, botY);
  } else {
    // Clean hand-carved ivory-white enamel matching original 025 card
    ctx.shadowColor = "rgba(255, 250, 236, 0.22)";
    ctx.shadowBlur = 6;
    ctx.fillStyle = "#ede9de";
    ctx.fillText(topChar, cx, topY);
    ctx.fillText(botChar, cx, botY);
  }
  ctx.restore();

  return canvas;
}

function uploadTexture(gl, canvas) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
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
 * GLSL SHADERS (3D VELVET FELT TRAY + CONTACT SHADOW + OBSIDIAN ICOSAHEDRON)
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
uniform vec3 u_diePos;
uniform float u_inradius;
uniform float u_mood; // 0 neutral, +1 lucky gold, -1 curse crimson, +2 paladin emerald-gold
uniform float u_moodStrength;
uniform float u_charge;
uniform float u_time;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 xz = v_world.xz;
  float r = length(xz);
  float angle = atan(xz.y, xz.x);

  // Deep Masadora emerald-felt Dorias casino velvet table
  float grain = (hash(floor(xz * 95.0)) - 0.5) * 0.032;
  vec3 feltCenter = vec3(0.068, 0.172, 0.125);
  vec3 feltEdge   = vec3(0.020, 0.048, 0.035);
  vec3 col = mix(feltCenter, feltEdge, smoothstep(0.38, 3.7, r)) + grain;

  // Warm overhead Dorias lantern spotlight (tightens warmly while charging)
  float spotTight = 0.24 + u_charge * 0.16;
  float spot = exp(-r * r * spotTight);
  col += vec3(0.145, 0.112, 0.056) * spot * (1.0 + u_charge * 0.55);

  // Engraved golden Dorias compass circles + 8 cardinal brass ticks on the felt
  float ringRadius = 1.56 - u_charge * 0.10;
  float ring1 = abs(r - ringRadius);
  float ring2 = abs(r - (ringRadius + 0.07));
  float innerRing = abs(r - 1.02);
  float ringMask = smoothstep(0.018, 0.004, ring1) * (0.28 + u_charge * 0.34)
    + smoothstep(0.012, 0.003, ring2) * 0.16
    + smoothstep(0.010, 0.003, innerRing) * (0.10 + u_charge * 0.18);
  // 8-point cardinal diamond compass ticks
  float spoke = abs(sin(angle * 4.0));
  float tickBand = smoothstep(ringRadius - 0.05, ringRadius - 0.01, r)
    * (1.0 - smoothstep(ringRadius + 0.12, ringRadius + 0.16, r));
  float ticks = (1.0 - smoothstep(0.018, 0.048, spoke)) * tickBand * 0.24;
  col += vec3(0.88, 0.74, 0.44) * (ringMask + ticks);

  // Subtle Nen charge pulse converging inward when holding to throw
  if (u_charge > 0.01) {
    float ripple = 0.5 + 0.5 * sin(r * 9.0 + u_time * 8.5);
    float chargeGlow = exp(-r * r * 0.85) * u_charge;
    col += vec3(0.95, 0.78, 0.36) * chargeGlow * (0.22 + 0.14 * ripple);
  }

  // Dynamic Mood Aura radiating from beneath the settled die!
  float dDie = length(xz - u_diePos.xz);
  if (u_moodStrength > 0.01) {
    float wave = 0.5 + 0.5 * sin(dDie * 6.5 - u_time * 4.5);
    float aura = exp(-dDie * dDie * 0.75) * u_moodStrength;
    if (u_mood > 1.5) {
      // Paladin Shield purification emerald-gold ring
      float ring = exp(-pow(dDie - (0.85 + 0.2 * sin(u_time * 3.0)), 2.0) * 14.0);
      col += vec3(0.32, 0.92, 0.66) * (aura * 0.42 + ring * u_moodStrength * 0.55);
    } else if (u_mood > 0.5) {
      // Daikichi Golden Fortune Bloom
      col += vec3(0.95, 0.74, 0.24) * aura * (0.34 + 0.14 * wave);
    } else if (u_mood < -0.5) {
      // Daikyo Ominous Crimson Curse Pulse!
      col = mix(col, vec3(0.16, 0.02, 0.02), u_moodStrength * 0.58);
      col += vec3(0.92, 0.14, 0.10) * aura * (0.44 + 0.2 * wave);
    }
  }

  // Physically responsive soft drop shadow directly beneath the 3D icosahedron
  float heightAbove = max(0.0, u_diePos.y - u_inradius);
  vec2 shadowCenter = u_diePos.xz + vec2(0.08, 0.12) * (0.35 + heightAbove * 0.45);
  float sd = length((xz - shadowCenter) * vec2(1.0, 1.06));
  float shadowRadius = 0.88 + heightAbove * 0.42;
  float shadowOpacity = clamp(0.76 - heightAbove * 0.22, 0.18, 0.78);
  float shadow = (1.0 - smoothstep(shadowRadius * 0.35, shadowRadius * 1.25, sd)) * shadowOpacity;
  col *= (1.0 - shadow);

  // Soft outer vignette blending seamlessly into modal dark emerald backdrop
  float alpha = 1.0 - smoothstep(2.6, 4.4, r);
  gl_FragColor = vec4(col, alpha);
}
`;

const DICE_VERT = `
attribute vec3 a_pos;
attribute vec3 a_norm;
attribute vec2 a_uv;
attribute vec3 a_bary;
attribute float a_curse;

uniform mat4 u_model;
uniform mat4 u_viewProj;
uniform mat3 u_normalMat;

varying vec3 v_worldPos;
varying vec3 v_worldNorm;
varying vec2 v_uv;
varying vec3 v_bary;
varying float v_curse;

void main() {
  vec4 world = u_model * vec4(a_pos, 1.0);
  v_worldPos = world.xyz;
  v_worldNorm = normalize(u_normalMat * a_norm);
  v_uv = a_uv;
  v_bary = a_bary;
  v_curse = a_curse;
  gl_Position = u_viewProj * world;
}
`;

const DICE_FRAG = `
precision highp float;

varying vec3 v_worldPos;
varying vec3 v_worldNorm;
varying vec2 v_uv;
varying vec3 v_bary;
varying float v_curse;

uniform sampler2D u_luckyTex;
uniform sampler2D u_curseTex;
uniform vec3 u_eyePos;
uniform float u_mood; // 0 neutral, +1 lucky, -1 curse, +2 paladin
uniform float u_moodStrength;
uniform float u_time;

void main() {
  vec3 N = normalize(v_worldNorm);
  vec3 V = normalize(u_eyePos - v_worldPos);

  vec4 tex = v_curse > 0.5
    ? texture2D(u_curseTex, v_uv)
    : texture2D(u_luckyTex, v_uv);

  // Base dark obsidian surface color from engraved face texture
  vec3 baseCol = tex.rgb;

  // Crisp metallic beveled triangular edges (just like original 025 card!)
  float edge = min(v_bary.x, min(v_bary.y, v_bary.z));
  float bevelLine = 1.0 - smoothstep(0.012, 0.042, edge);
  float rimBright = 1.0 - smoothstep(0.004, 0.022, edge);

  // Lighting setup:
  // 1) Overhead warm Dorias casino lantern key light
  vec3 L1 = normalize(vec3(1.6, 5.5, 2.4) - v_worldPos);
  float diff1 = max(dot(N, L1), 0.0);
  vec3 H1 = normalize(L1 + V);
  float spec1 = pow(max(dot(N, H1), 0.0), 42.0);
  float sheen1 = pow(max(dot(N, H1), 0.0), 10.0);

  // 2) Cool moonlight blue-silver side fill (highlights dark facets cleanly!)
  vec3 L2 = normalize(vec3(-4.2, 2.6, 1.8));
  float diff2 = max(dot(N, L2), 0.0);
  vec3 H2 = normalize(L2 + V);
  float spec2 = pow(max(dot(N, H2), 0.0), 26.0);

  // 3) Subtle emerald felt bounce from below
  float bounce = max(dot(N, vec3(0.0, -1.0, 0.0)), 0.0);

  // Fresnel rim catch so obsidian silhouette pops dramatically against dark felt
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);

  // Keep Kanji crisp & readable even on moderately angled facets!
  float inkLum = max(baseCol.r, max(baseCol.g, baseCol.b));
  float isInk = smoothstep(0.28, 0.55, inkLum);

  vec3 keyLightCol = u_mood < -0.5
    ? mix(vec3(1.0, 0.94, 0.84), vec3(1.0, 0.34, 0.28), u_moodStrength * 0.72)
    : vec3(1.0, 0.95, 0.86);

  vec3 lit = baseCol * (0.44 + 0.78 * diff1 * keyLightCol + 0.34 * diff2 * vec3(0.76, 0.86, 1.0));
  lit += vec3(0.04, 0.11, 0.08) * bounce;
  lit += baseCol * isInk * 0.32; // Keep carved ivory/red enamel luminous

  // Satin obsidian specular + edge bevel metallic highlight
  lit += keyLightCol * (spec1 * 0.34 + sheen1 * 0.09) * (1.0 - isInk * 0.5);
  lit += vec3(0.68, 0.80, 0.96) * spec2 * 0.16;
  lit += vec3(0.55, 0.64, 0.78) * fresnel * 0.22;

  // Fine beveled silver-grey metallic ridges on all 30 icosahedron edges
  vec3 edgeCol = u_mood < -0.5
    ? mix(vec3(0.46, 0.50, 0.56), vec3(0.88, 0.24, 0.18), u_moodStrength * 0.65)
    : u_mood > 0.5
      ? mix(vec3(0.48, 0.52, 0.58), vec3(0.94, 0.78, 0.42), u_moodStrength * 0.55)
      : vec3(0.46, 0.50, 0.56);
  lit = mix(lit, edgeCol, bevelLine * 0.38);
  lit += edgeCol * rimBright * (0.28 + 0.35 * diff1);

  // Result reveal emissive enchantment!
  if (v_curse > 0.5) {
    float redMask = clamp((baseCol.r - baseCol.g) * 2.2, 0.0, 1.0);
    float pulse = 0.55 + 0.45 * sin(u_time * 5.2);
    float boost = u_mood < -0.5 ? (0.45 + 0.65 * u_moodStrength * pulse) : 0.18;
    lit += vec3(1.0, 0.16, 0.08) * redMask * boost;
  } else if (u_mood > 0.5 && u_moodStrength > 0.01) {
    float topMask = smoothstep(0.65, 0.98, N.y);
    float shimmer = 0.65 + 0.35 * sin(u_time * 4.0);
    lit += vec3(1.0, 0.84, 0.38) * isInk * topMask * u_moodStrength * 0.42 * shimmer;
  }

  gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
}
`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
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
 * LIVE INTERACTIVE 3D RISKY DICE SCENE CONTROLLER
 * ============================================================================ */

export function createRiskyDiceScene(canvas, { onBounce, onSettle, onRollComplete } = {}) {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;

  const geo = createIcosahedronData();
  const floorProg = link(gl, FLOOR_VERT, FLOOR_FRAG);
  const diceProg = link(gl, DICE_VERT, DICE_FRAG);
  if (!floorProg || !diceProg) return null;

  // Floor quad (y = 0)
  const floorVerts = new Float32Array([
    -5, 0, -5,  5, 0, -5,  -5, 0, 5,
    -5, 0, 5,   5, 0, -5,   5, 0, 5,
  ]);
  const floorBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, floorBuf);
  gl.bufferData(gl.ARRAY_BUFFER, floorVerts, gl.STATIC_DRAW);

  // Icosahedron VBOs
  const makeBuf = (data) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  };
  const posBuf = makeBuf(geo.positions);
  const normBuf = makeBuf(geo.normals);
  const uvBuf = makeBuf(geo.uvs);
  const baryBuf = makeBuf(geo.barys);
  const curseBuf = makeBuf(geo.curseFlags);

  // Engraved Kanji Textures
  const luckyTex = uploadTexture(gl, buildFaceCanvas(false));
  const curseTex = uploadTexture(gl, buildFaceCanvas(true));

  // Locations
  const fLoc = {
    pos: gl.getAttribLocation(floorProg, "a_pos"),
    viewProj: gl.getUniformLocation(floorProg, "u_viewProj"),
    diePos: gl.getUniformLocation(floorProg, "u_diePos"),
    inradius: gl.getUniformLocation(floorProg, "u_inradius"),
    mood: gl.getUniformLocation(floorProg, "u_mood"),
    moodStrength: gl.getUniformLocation(floorProg, "u_moodStrength"),
    charge: gl.getUniformLocation(floorProg, "u_charge"),
    time: gl.getUniformLocation(floorProg, "u_time"),
  };
  const dLoc = {
    pos: gl.getAttribLocation(diceProg, "a_pos"),
    norm: gl.getAttribLocation(diceProg, "a_norm"),
    uv: gl.getAttribLocation(diceProg, "a_uv"),
    bary: gl.getAttribLocation(diceProg, "a_bary"),
    curse: gl.getAttribLocation(diceProg, "a_curse"),
    model: gl.getUniformLocation(diceProg, "u_model"),
    viewProj: gl.getUniformLocation(diceProg, "u_viewProj"),
    normalMat: gl.getUniformLocation(diceProg, "u_normalMat"),
    luckyTex: gl.getUniformLocation(diceProg, "u_luckyTex"),
    curseTex: gl.getUniformLocation(diceProg, "u_curseTex"),
    eyePos: gl.getUniformLocation(diceProg, "u_eyePos"),
    mood: gl.getUniformLocation(diceProg, "u_mood"),
    moodStrength: gl.getUniformLocation(diceProg, "u_moodStrength"),
    time: gl.getUniformLocation(diceProg, "u_time"),
  };

  // Start showing an iconic angled view where BOTH white 大吉 and a hint of crimson 大凶 are visible!
  const initialQuat = quatNorm(
    quatMul(
      quatFromAxisAngle([0, 1, 0], 0.32),
      quatMul(quatFromAxisAngle([1, 0, 0], -0.44), geo.faces[0].targetQuat),
    ),
  );

  const state = {
    quat: initialQuat,
    pos: [0, geo.inradius + 0.16, 0],
    mode: "idle", // "idle" | "rolling" | "settled"
    mood: 0, // 0 neutral, +1 lucky, -1 curse, +2 paladin
    moodStrength: 0,
    targetMoodStrength: 0,
    charging: false,
    chargeLevel: 0,
    dragVelX: 0,
    dragVelY: 0,
    dragging: false,
    roll: null,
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

  /* Trigger a full physics throw landing cleanly on the canonical face! */
  function startRoll({ isLucky, shieldedByPaladin = false, payload = null } = {}) {
    // Pick face 0 (大凶) if unlucky; if lucky, 30% chance to pick a face ADJACENT to 大凶 for anime near-miss drama!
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

    // Add tiny organic yaw (±14°) so every landed throw looks genuinely hand-tossed
    const yawJitter = (Math.random() - 0.5) * 0.48;
    const targetQuat = quatNorm(
      quatMul(quatFromAxisAngle([0, 1, 0], yawJitter), geo.faces[targetFaceIdx].targetQuat),
    );

    // For near-miss or suspense settle, approach from a tilted ridge angle (tilting from 大凶 when near-miss!)
    let approachQuat;
    if (isNearMiss) {
      const curseYawed = quatNorm(quatMul(quatFromAxisAngle([0, 1, 0], yawJitter), geo.faces[0].targetQuat));
      approachQuat = quatSlerp(targetQuat, curseYawed, 0.58);
    } else {
      const tiltAxis = vNorm([Math.random() - 0.5, 0.15, Math.random() - 0.5]);
      approachQuat = quatNorm(quatMul(quatFromAxisAngle(tiltAxis, 0.56), targetQuat));
    }

    const startSide = Math.random() < 0.5 ? -1 : 1;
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
      duration: 1840,
      startPos: [startSide * 0.95, geo.inradius + 0.15, 1.35],
      landPos: [(Math.random() - 0.5) * 0.24, geo.inradius, (Math.random() - 0.5) * 0.16],
      startQuat: [...state.quat],
      spinAxis: vNorm([0.85 + Math.random() * 0.4, 0.45 + Math.random() * 0.4, (Math.random() - 0.5) * 0.9]),
      spinAxis2: vNorm([(Math.random() - 0.5) * 0.9, 0.9, 0.6]),
      approachQuat,
      targetQuat,
      isLucky,
      shieldedByPaladin,
      payload,
      firedB1: false,
      firedB2: false,
      firedB3: false,
      firedSettle: false,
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
  }

  function setCharging(flag) {
    state.charging = Boolean(flag);
  }

  function updatePhysics(now, dt) {
    const tSec = (now - state.startTime) / 1000;
    state.moodStrength += (state.targetMoodStrength - state.moodStrength) * Math.min(1, dt * 4.5);
    const targetCharge = state.charging && state.mode !== "rolling" ? 1 : 0;
    state.chargeLevel += (targetCharge - state.chargeLevel) * Math.min(1, dt * 7.5);

    if (state.mode === "rolling" && state.roll) {
      const r = state.roll;
      const elapsed = now - r.t0;
      const p = Math.min(1, elapsed / r.duration);

      // Horizontal trajectory: smooth deceleration skid onto center of casino tray
      const moveEase = 1 - Math.pow(1 - Math.min(1, p / 0.72), 2.35);
      const px = r.startPos[0] + (r.landPos[0] - r.startPos[0]) * moveEase;
      const pz = r.startPos[2] + (r.landPos[2] - r.startPos[2]) * moveEase;

      // Vertical multi-bounce parabola:
      // [0.00..0.24] Toss arc -> Bounce 1 at 0.24 (t=0.44s)
      // [0.24..0.46] Bounce 1 -> Bounce 2 at 0.46 (t=0.84s)
      // [0.46..0.61] Bounce 2 -> Bounce 3 at 0.61 (t=1.12s)
      // [0.61..0.70] Tiny hop -> Settle phase [0.70..1.00]
      let h = 0;
      if (p < 0.24) {
        const u = p / 0.24;
        // Launches cleanly upward and arcs down onto felt
        h = 2.15 * Math.sin(u * Math.PI * 0.88 + 0.12);
      } else if (p < 0.46) {
        if (!r.firedB1) {
          r.firedB1 = true;
          onBounce?.(1.0, Math.max(-0.6, Math.min(0.6, px * 0.5)));
        }
        const u = (p - 0.24) / 0.22;
        h = 1.08 * 4 * u * (1 - u);
      } else if (p < 0.61) {
        if (!r.firedB2) {
          r.firedB2 = true;
          onBounce?.(0.62, Math.max(-0.5, Math.min(0.5, px * 0.4)));
        }
        const u = (p - 0.46) / 0.15;
        h = 0.40 * 4 * u * (1 - u);
      } else if (p < 0.70) {
        if (!r.firedB3) {
          r.firedB3 = true;
          onBounce?.(0.32, 0);
        }
        const u = (p - 0.61) / 0.09;
        h = 0.11 * 4 * u * (1 - u);
      } else {
        h = 0;
      }

      state.pos = [px, geo.inradius + Math.max(0, h), pz];

      // Rotation physics: high-speed 3-axis tumble -> edge-creep -> spring settle!
      if (p < 0.68) {
        const spinP = p / 0.68;
        const angle1 = spinP * Math.PI * 6.8;
        const angle2 = spinP * Math.PI * 4.2;
        const qSpin = quatMul(
          quatFromAxisAngle(r.spinAxis, angle1),
          quatFromAxisAngle(r.spinAxis2, angle2),
        );
        const tumbled = quatNorm(quatMul(qSpin, r.startQuat));
        // Smoothly steer into the dramatic approach angle during bounces 2-3
        const blend = spinP > 0.55 ? Math.pow((spinP - 0.55) / 0.45, 1.6) : 0;
        state.quat = quatSlerp(tumbled, r.approachQuat, blend);
        r.midQuat = state.quat;
      } else {
        // [0.68..1.00]: Breathless ridge creep & damped rocking settle onto exact targetQuat!
        const u = (p - 0.68) / 0.32;
        if (u > 0.62 && !r.firedSettle) {
          r.firedSettle = true;
          onSettle?.(0);
        }
        // Damped spring curve: glides slowly over the edge, then snaps flat with micro-rock
        const ease = 1 - Math.pow(1 - u, 2.8);
        const rock = Math.exp(-5.4 * u) * Math.sin(u * Math.PI * 2.2) * 0.14;
        const tSlerp = Math.max(0, Math.min(1, ease - rock));
        state.quat = quatSlerp(r.midQuat || r.approachQuat, r.targetQuat, tSlerp);
      }

      if (p >= 1) {
        state.quat = r.targetQuat;
        state.pos = [r.landPos[0], geo.inradius, r.landPos[2]];
        state.mode = "settled";
        state.mood = r.isLucky ? 1 : r.shieldedByPaladin ? 2 : -1;
        state.targetMoodStrength = 1.0;
        const finishedPayload = r.payload;
        state.roll = null;
        onRollComplete?.(finishedPayload);
      }
      return tSec;
    }

    // Idle or Settled interaction: charge tremble OR inertia + gentle alive presence
    if (state.chargeLevel > 0.02) {
      const c = state.chargeLevel;
      const jitterX = Math.sin(tSec * 48.0) * 0.055 * c;
      const jitterZ = Math.cos(tSec * 53.0) * 0.045 * c;
      const liftY = geo.inradius + 0.18 + c * 0.32 + Math.sin(tSec * 24.0) * 0.025 * c;
      state.pos = [jitterX, liftY, jitterZ];
      const qChargeY = quatFromAxisAngle([0, 1, 0], dt * (1.8 + c * 5.2));
      const qChargeX = quatFromAxisAngle([1, 0, 0], Math.sin(tSec * 22.0) * dt * 1.4 * c);
      state.quat = quatNorm(quatMul(qChargeY, quatMul(qChargeX, state.quat)));
    } else if (!state.dragging) {
      if (Math.abs(state.dragVelX) > 0.0005 || Math.abs(state.dragVelY) > 0.0005) {
        const qY = quatFromAxisAngle([0, 1, 0], state.dragVelX);
        const qX = quatFromAxisAngle([1, 0, 0], state.dragVelY);
        state.quat = quatNorm(quatMul(qY, quatMul(qX, state.quat)));
        state.dragVelX *= 0.92;
        state.dragVelY *= 0.92;
      } else if (state.mode === "idle") {
        // Gentle mysterious slow rotation before first toss so player sees the 19 white 大吉 & 1 crimson 大凶!
        const slowY = quatFromAxisAngle([0, 1, 0], dt * 0.42);
        const slowX = quatFromAxisAngle([1, 0, 0], Math.sin(tSec * 0.7) * dt * 0.16);
        state.quat = quatNorm(quatMul(slowY, quatMul(slowX, state.quat)));
        state.pos = [0, geo.inradius + 0.16 + Math.sin(tSec * 1.9) * 0.06, 0];
      }
    }

    return tSec;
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
    // Overhead Dorias table camera (~70° pitch) with generous breathing margin inside the brass tray
    const zoom = state.mode === "settled" ? 1.06 : 1.1;
    const eyePos = [0, 5.25 * zoom, 1.85 * zoom];
    const lookTarget = [state.pos[0] * 0.22, 0.72, state.pos[2] * 0.22 + 0.04];
    const view = mat4LookAt(eyePos, lookTarget, [0, 1, 0]);
    const proj = mat4Perspective((35 * Math.PI) / 180, aspect, 0.1, 40);
    const viewProj = mat4Mul(proj, view);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    // 1. Draw Emerald Velvet Floor + Soft Contact Shadow (depth write off so die renders cleanly over it)
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(floorProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, floorBuf);
    gl.enableVertexAttribArray(fLoc.pos);
    gl.vertexAttribPointer(fLoc.pos, 3, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(fLoc.viewProj, false, viewProj);
    gl.uniform3f(fLoc.diePos, state.pos[0], state.pos[1], state.pos[2]);
    gl.uniform1f(fLoc.inradius, geo.inradius);
    gl.uniform1f(fLoc.mood, state.mood);
    gl.uniform1f(fLoc.moodStrength, state.moodStrength);
    gl.uniform1f(fLoc.charge, state.chargeLevel);
    gl.uniform1f(fLoc.time, tSec);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // 2. Draw 3D Obsidian 20-Sided Risky Dice
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(diceProg);

    const bindAttr = (buf, loc, size) => {
      if (loc < 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    bindAttr(posBuf, dLoc.pos, 3);
    bindAttr(normBuf, dLoc.norm, 3);
    bindAttr(uvBuf, dLoc.uv, 2);
    bindAttr(baryBuf, dLoc.bary, 3);
    bindAttr(curseBuf, dLoc.curse, 1);

    const model = mat4FromQuatTranslate(state.quat, state.pos[0], state.pos[1], state.pos[2], 1.0);
    const normMat = mat3FromQuat(state.quat);

    gl.uniformMatrix4fv(dLoc.model, false, model);
    gl.uniformMatrix4fv(dLoc.viewProj, false, viewProj);
    gl.uniformMatrix3fv(dLoc.normalMat, false, normMat);
    gl.uniform3f(dLoc.eyePos, eyePos[0], eyePos[1], eyePos[2]);
    gl.uniform1f(dLoc.mood, state.mood);
    gl.uniform1f(dLoc.moodStrength, state.moodStrength);
    gl.uniform1f(dLoc.time, tSec);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, luckyTex);
    gl.uniform1i(dLoc.luckyTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, curseTex);
    gl.uniform1i(dLoc.curseTex, 1);

    gl.drawArrays(gl.TRIANGLES, 0, geo.vertexCount);
    gl.disable(gl.CULL_FACE);
  }

  state.raf = requestAnimationFrame(render);

  return {
    startRoll,
    applyDragDelta,
    setDragging,
    setCharging,
    destroy() {
      state.destroyed = true;
      cancelAnimationFrame(state.raf);
      gl.deleteTexture(luckyTex);
      gl.deleteTexture(curseTex);
      gl.deleteBuffer(floorBuf);
      gl.deleteBuffer(posBuf);
      gl.deleteBuffer(normBuf);
      gl.deleteBuffer(uvBuf);
      gl.deleteBuffer(baryBuf);
      gl.deleteBuffer(curseBuf);
      gl.deleteProgram(floorProg);
      gl.deleteProgram(diceProg);
    },
  };
}
