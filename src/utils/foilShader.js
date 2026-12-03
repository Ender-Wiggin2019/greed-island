/* Single-context shared WebGL GLSL holographic foil renderer (with Canvas 2D fallback).
 * Avoids stacking 5+ CSS mix-blend-mode/filter/backdrop-filter layers across dozens of DOM cards.
 * Only renders on the active hovered/showcased card (~0.15ms per frame on GPU).
 */

const TEX_W = 240;
const TEX_H = 345;

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;

uniform vec2 u_pointer;
uniform float u_intensity;
uniform float u_tier;   // 0 matte, 1 satin, 2 holo, 3 cosmos, 4 mythic, 5 gm
uniform float u_full;   // 0 normal, 1 full-art
uniform float u_time;

vec3 spectrum(float t) {
  // Smooth pokemon-cards-css inspired sunpillar cosine palette
  return 0.52 + 0.48 * cos(6.28318 * (t + vec3(0.00, 0.33, 0.67)));
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float starField(vec2 uv, float scale, vec2 shift, float time) {
  vec2 g = uv * scale + shift;
  vec2 id = floor(g);
  vec2 gv = fract(g) - 0.5;
  float n = hash21(id);
  if (n < 0.72) return 0.0;
  vec2 off = vec2(fract(n * 34.1) - 0.5, fract(n * 71.7) - 0.5) * 0.55;
  vec2 d = gv - off;
  float dist = length(d);
  float twinkle = 0.55 + 0.45 * sin(time * 2.8 + n * 42.0);
  float core = smoothstep(0.14, 0.01, dist);
  float crossStar = smoothstep(0.045, 0.0, abs(d.x)) * smoothstep(0.24, 0.0, abs(d.y))
                  + smoothstep(0.045, 0.0, abs(d.y)) * smoothstep(0.24, 0.0, abs(d.x));
  return (core + crossStar * 0.65) * twinkle;
}

void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec2 p = u_pointer;
  float dist = length((uv - p) * vec2(1.0, 1.35));
  float spot = exp(-dist * dist * 4.4);
  float active = clamp(u_intensity, 0.0, 1.0);

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  // 1. Physical lacquer specular beam
  float diag = uv.x * 0.72 + uv.y * 0.68 - (p.x * 0.72 + p.y * 0.68);
  float beam = exp(-diag * diag * 32.0);
  float subBeam = exp(-(diag - 0.24) * (diag - 0.24) * 58.0);

  if (u_tier < 0.5 && u_full < 0.5) {
    // Matte linen subtle warm glare only
    col = vec3(1.0, 0.96, 0.88);
    alpha = (spot * 0.16 + beam * 0.08) * active;
    gl_FragColor = vec4(col, alpha);
    return;
  }

  if (u_tier < 1.5 && u_full < 0.5) {
    // Brushed Satin Silver Foil
    float brush = 0.88 + 0.12 * sin((uv.x * 160.0 + uv.y * 28.0));
    col = vec3(0.84, 0.91, 0.98) * brush;
    alpha = (beam * 0.26 + subBeam * 0.12 + spot * 0.14) * (0.2 + active * 0.8);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.42));
    return;
  }

  // 2. Spectral Sunpillar holographic ribbon (Holo / Cosmos / Mythic / GM / Full-Art)
  float shift = (p.x - 0.5) * 1.45 + (p.y - 0.5) * 0.85;
  float phase = uv.x * 1.55 + uv.y * 0.95 - shift;
  vec3 prism = spectrum(phase);

  // Tune palette per rarity tier
  if (u_tier > 4.5) {
    // GM Obsidian cyan-violet prism
    prism = mix(prism, vec3(0.45, 0.88, 1.0), 0.45);
  } else if (u_tier > 3.5) {
    // SS Sovereign Gold Prism
    prism = mix(prism, vec3(1.0, 0.84, 0.42), 0.36);
  } else if (u_tier > 2.5) {
    // S Cosmos Gold-Jade
    prism = mix(prism, vec3(0.98, 0.82, 0.48), 0.28);
  }

  // Keep dark valleys between ribbons so bright artwork NEVER blows out!
  float ribbon = pow(max(0.0, 0.5 + 0.5 * sin(phase * 9.5)), 2.2);
  float holoMask = (0.35 * ribbon + 0.65 * beam) * (0.35 + 0.65 * spot);
  float holoStrength = u_full > 0.5 ? 0.34 : (u_tier > 3.5 ? 0.30 : (u_tier > 2.5 ? 0.26 : 0.22));
  col += prism * holoMask * 1.15;
  alpha += holoMask * holoStrength * (0.22 + active * 0.78);

  // 3. Procedural Etched Guilloche Micro-Ridges (Full-Art & SS Mythic)
  if (u_full > 0.5 || u_tier > 3.5) {
    float waveA = sin(uv.y * 92.0 + sin(uv.x * 26.0) * 2.2);
    float waveB = sin(uv.x * 78.0 - cos(uv.y * 22.0) * 1.8);
    float ridge = smoothstep(0.62, 0.98, 0.5 + 0.28 * waveA + 0.22 * waveB);
    float etchAmt = ridge * (0.25 + 0.75 * spot) * (u_full > 0.5 ? 0.24 : 0.16);
    col = mix(col, mix(vec3(1.0, 0.94, 0.78), prism, 0.55), etchAmt);
    alpha += etchAmt * (0.25 + active * 0.75);
  }

  // 4. Multi-Depth Cosmos Sparkle Glints (S, SS, GM, Full-Art)
  if (u_full > 0.5 || u_tier > 2.5) {
    float s1 = starField(uv, 8.5, (p - 0.5) * 0.9, u_time);
    float s2 = starField(uv, 13.5, -(p - 0.5) * 1.25, u_time * 1.2 + 3.0);
    float stars = clamp(s1 + s2 * 0.75, 0.0, 1.0);
    vec3 starCol = mix(vec3(1.0, 0.96, 0.82), prism, 0.35);
    col = mix(col, starCol, stars * 0.85);
    alpha += stars * (u_full > 0.5 ? 0.42 : 0.34) * (0.35 + active * 0.65);
  }

  // 5. Soft Specular Hotspot
  col += vec3(1.0, 0.97, 0.88) * spot * 0.16 * active;
  alpha += spot * 0.12 * active;

  // 6. Prismatic Rim Shimmer on Full-Art
  if (u_full > 0.5) {
    vec2 edge = min(uv, 1.0 - uv);
    float border = 1.0 - smoothstep(0.008, 0.022, min(edge.x, edge.y));
    vec3 rimCol = spectrum(uv.x * 0.85 + uv.y * 0.65 + (p.x - 0.5) * 1.2);
    col = mix(col, rimCol * 1.15, border * 0.9);
    alpha = max(alpha, border * (0.55 + active * 0.4));
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(alpha, 0.0, 0.68));
}
`;

const TIER_CODE = {
  matte: 0,
  satin: 1,
  holo: 2,
  cosmos: 3,
  mythic: 4,
  gm: 5,
};

let sharedEngine = null;
let engineInitAttempted = false;

function compileShader(gl, type, src) {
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

function getEngine() {
  if (engineInitAttempted) return sharedEngine;
  engineInitAttempted = true;
  if (typeof document === "undefined") return null;

  try {
    const canvas = document.createElement("canvas");
    canvas.width = TEX_W;
    canvas.height = TEX_H;
    const gl = canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    if (!gl) return null;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return null;

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const aPos = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    sharedEngine = {
      canvas,
      gl,
      program,
      uPointer: gl.getUniformLocation(program, "u_pointer"),
      uIntensity: gl.getUniformLocation(program, "u_intensity"),
      uTier: gl.getUniformLocation(program, "u_tier"),
      uFull: gl.getUniformLocation(program, "u_full"),
      uTime: gl.getUniformLocation(program, "u_time"),
    };
    return sharedEngine;
  } catch {
    return null;
  }
}

function drawFallback2D(ctx, w, h, { px, py, intensity, tierId, isFull }) {
  ctx.clearRect(0, 0, w, h);
  if (intensity <= 0.01 && !isFull) return;

  const gx = px * w;
  const gy = py * h;
  const grad = ctx.createLinearGradient(gx - w * 0.7, gy - h * 0.5, gx + w * 0.7, gy + h * 0.5);
  if (isFull || tierId === "mythic" || tierId === "cosmos") {
    grad.addColorStop(0, "rgba(255,214,102,0)");
    grad.addColorStop(0.28, `rgba(255,216,112,${0.26 * intensity})`);
    grad.addColorStop(0.48, `rgba(255,142,224,${0.24 * intensity})`);
    grad.addColorStop(0.68, `rgba(116,238,255,${0.24 * intensity})`);
    grad.addColorStop(1, "rgba(255,214,102,0)");
  } else {
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.5, `rgba(255,248,224,${0.22 * intensity})`);
    grad.addColorStop(1, "rgba(255,255,255,0)");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const spot = ctx.createRadialGradient(gx, gy, 0, gx, gy, w * 0.65);
  spot.addColorStop(0, `rgba(255,252,232,${0.24 * intensity})`);
  spot.addColorStop(1, "rgba(255,252,232,0)");
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, w, h);
}

export function renderCardFoilToCanvas(targetCanvas, {
  px = 0.5,
  py = 0.5,
  intensity = 0,
  tierId = "matte",
  isFull = false,
  time = 0,
}) {
  if (!targetCanvas) return;
  const ctx = targetCanvas.getContext("2d");
  if (!ctx) return;

  const w = targetCanvas.width;
  const h = targetCanvas.height;
  const engine = getEngine();

  if (!engine) {
    drawFallback2D(ctx, w, h, { px, py, intensity, tierId, isFull });
    return;
  }

  const { gl, program, canvas: glCanvas } = engine;
  gl.viewport(0, 0, TEX_W, TEX_H);
  gl.useProgram(program);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);

  gl.uniform2f(engine.uPointer, px, py);
  gl.uniform1f(engine.uIntensity, intensity);
  gl.uniform1f(engine.uTier, TIER_CODE[tierId] ?? 0);
  gl.uniform1f(engine.uFull, isFull ? 1.0 : 0.0);
  gl.uniform1f(engine.uTime, time);

  gl.drawArrays(gl.TRIANGLES, 0, 6);

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(glCanvas, 0, 0, w, h);
}

export function getFoilCanvasSize() {
  return { width: TEX_W, height: TEX_H };
}
