/* Single-context shared WebGL GLSL holographic foil renderer (with Canvas 2D fallback).
 * Every rarity has baseline tactile specular polish, escalating dramatically:
 *  0 matte  (E-H): Warm ivory pearl sheen & lacquer sweep
 *  1 satin  (C/D): Frost sapphire blue brushed metallic foil
 *  2 holo   (A/B): Arcane amethyst purple holographic ribbons
 *  3 cosmos (S):   Blazing legendary orange-gold flame ribbons + twinkling embers
 *  4 mythic (SS):  Solar sovereign gold + crimson-amber etched guilloche + dense starfield
 *  5 gm     (GM):  Obsidian electric cyan-violet master prism
 *  full=1   (ALT): Hyper-prismatic flowing rainbow aurora + etched ridges + dense stars + rainbow rim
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
uniform float u_full;   // 0 normal, 1 full-art (hyper-prismatic rainbow)
uniform float u_time;

vec3 spectrum(float t) {
  return 0.54 + 0.46 * cos(6.28318 * (t + vec3(0.00, 0.33, 0.67)));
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
  if (n < 0.70) return 0.0;
  vec2 off = vec2(fract(n * 34.1) - 0.5, fract(n * 71.7) - 0.5) * 0.55;
  vec2 d = gv - off;
  float dist = length(d);
  float twinkle = 0.5 + 0.5 * sin(time * 3.1 + n * 42.0);
  float core = smoothstep(0.15, 0.01, dist);
  float crossStar = smoothstep(0.045, 0.0, abs(d.x)) * smoothstep(0.25, 0.0, abs(d.y))
                  + smoothstep(0.045, 0.0, abs(d.y)) * smoothstep(0.25, 0.0, abs(d.x));
  return (core + crossStar * 0.72) * twinkle;
}

void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec2 p = u_pointer;
  float dist = length((uv - p) * vec2(1.0, 1.35));
  float spot = exp(-dist * dist * 4.2);
  float active = clamp(u_intensity, 0.0, 1.0);

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  // 1. Physical lacquer diagonal specular beam (baseline polish for ALL cards)
  float diag = uv.x * 0.72 + uv.y * 0.68 - (p.x * 0.72 + p.y * 0.68);
  float beam = exp(-diag * diag * 30.0);
  float subBeam = exp(-(diag - 0.22) * (diag - 0.22) * 56.0);

  if (u_tier < 0.5 && u_full < 0.5) {
    // E-H Matte Ivory Pearl: refined pearl-lacquer sheen + soft corner specular
    float grain = 0.94 + 0.06 * sin(uv.x * 110.0) * cos(uv.y * 110.0);
    col = vec3(1.0, 0.96, 0.87) * grain;
    alpha = (beam * 0.16 + subBeam * 0.06 + spot * 0.16) * (0.28 + active * 0.72);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.34));
    return;
  }

  if (u_tier < 1.5 && u_full < 0.5) {
    // C/D Frost Sapphire Satin: crisp icy blue brushed metallic glint
    float brush = 0.86 + 0.14 * sin(uv.x * 168.0 + uv.y * 28.0);
    vec3 iceBlue = mix(vec3(0.46, 0.82, 1.0), vec3(0.90, 0.97, 1.0), beam);
    col = iceBlue * brush;
    alpha = (beam * 0.30 + subBeam * 0.16 + spot * 0.16) * (0.30 + active * 0.70);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.46));
    return;
  }

  // 2. Spectral Sunpillar / Rarity-Tuned Holographic Ribbon (A/B, S, SS, GM, Full-Art)
  float flow = u_time * (u_full > 0.5 ? 0.24 : 0.14);
  float shift = (p.x - 0.5) * 1.45 + (p.y - 0.5) * 0.85;
  float phase = uv.x * 1.55 + uv.y * 0.95 - shift + flow;
  vec3 prism = spectrum(phase);

  if (u_full > 0.5) {
    // Full-Art: Vivid Hyper-Prismatic Rainbow Aurora!
    vec3 prism2 = spectrum(uv.x * 1.15 - uv.y * 1.25 + flow * 1.35);
    prism = mix(prism, prism2, 0.42);
    prism = pow(clamp(prism, 0.0, 1.0), vec3(0.86));
  } else if (u_tier > 4.5) {
    // GM Obsidian Electric Cyan-Violet
    prism = mix(prism, vec3(0.38, 0.90, 1.0), 0.50);
  } else if (u_tier > 3.5) {
    // SS Solar Sovereign Gold + Fiery Amber
    vec3 solar = mix(vec3(1.0, 0.86, 0.28), vec3(1.0, 0.48, 0.16), 0.5 + 0.5 * sin(phase * 4.5));
    prism = mix(prism, solar, 0.56);
  } else if (u_tier > 2.5) {
    // S Blazing Legendary Orange-Gold
    vec3 blaze = mix(vec3(1.0, 0.56, 0.12), vec3(1.0, 0.84, 0.36), 0.5 + 0.5 * cos(phase * 4.0));
    prism = mix(prism, blaze, 0.64);
  } else {
    // A/B Arcane Amethyst Purple + Starlight Cyan
    vec3 amethyst = mix(vec3(0.78, 0.40, 1.0), vec3(0.52, 0.82, 1.0), 0.35 + 0.35 * sin(phase * 3.8));
    prism = mix(prism, amethyst, 0.62);
  }

  // Keep dark valleys between ribbons so crisp artwork never washes out
  float ribbon = pow(max(0.0, 0.5 + 0.5 * sin(phase * 9.2)), 2.0);
  float holoMask = (0.40 * ribbon + 0.60 * beam) * (0.42 + 0.58 * spot);
  float holoStrength = u_full > 0.5
    ? 0.40
    : (u_tier > 3.5 ? 0.34 : (u_tier > 2.5 ? 0.30 : 0.25));
  col += prism * holoMask * 1.22;
  alpha += holoMask * holoStrength * (0.28 + active * 0.72);

  // 3. Procedural Etched Guilloche Micro-Ridges (Full-Art & SS Mythic & S Cosmos subtle)
  if (u_full > 0.5 || u_tier > 3.5) {
    float waveA = sin(uv.y * 92.0 + sin(uv.x * 26.0) * 2.2);
    float waveB = sin(uv.x * 78.0 - cos(uv.y * 22.0) * 1.8);
    float ridge = smoothstep(0.60, 0.98, 0.5 + 0.28 * waveA + 0.22 * waveB);
    float etchAmt = ridge * (0.30 + 0.70 * spot) * (u_full > 0.5 ? 0.26 : 0.20);
    col = mix(col, mix(vec3(1.0, 0.95, 0.82), prism, 0.60), etchAmt);
    alpha += etchAmt * (0.28 + active * 0.72);
  }

  // 4. Multi-Depth Sparkle Glints (S Orange, SS Gold, GM, Full-Art Rainbow)
  if (u_full > 0.5 || u_tier > 2.5) {
    float s1 = starField(uv, 8.2, (p - 0.5) * 0.9 + vec2(u_time * 0.04, 0.0), u_time);
    float s2 = starField(uv, 13.0, -(p - 0.5) * 1.25 - vec2(0.0, u_time * 0.03), u_time * 1.25 + 3.0);
    float stars = clamp(s1 + s2 * 0.80, 0.0, 1.0);
    vec3 starCol = u_full > 0.5
      ? mix(vec3(1.0), spectrum(uv.x + uv.y + u_time * 0.35), 0.55)
      : mix(vec3(1.0, 0.96, 0.82), prism, 0.42);
    col = mix(col, starCol, stars * 0.88);
    alpha += stars * (u_full > 0.5 ? 0.46 : 0.38) * (0.42 + active * 0.58);
  }

  // 5. Soft Specular Hotspot
  col += vec3(1.0, 0.97, 0.90) * spot * 0.16 * active;
  alpha += spot * 0.12 * active;

  // 6. Flowing Animated Prismatic Rim on Full-Art / High Tiers
  if (u_full > 0.5) {
    vec2 edge = min(uv, 1.0 - uv);
    float border = 1.0 - smoothstep(0.008, 0.026, min(edge.x, edge.y));
    vec3 rimCol = spectrum(uv.x * 0.9 + uv.y * 0.7 + u_time * 0.35 + (p.x - 0.5) * 1.1);
    col = mix(col, rimCol * 1.25, border * 0.92);
    alpha = max(alpha, border * (0.64 + active * 0.34));
  } else if (u_tier > 2.5) {
    vec2 edge = min(uv, 1.0 - uv);
    float border = 1.0 - smoothstep(0.006, 0.018, min(edge.x, edge.y));
    vec3 rimCol = u_tier > 3.5 ? vec3(1.0, 0.88, 0.36) : vec3(1.0, 0.62, 0.18);
    col = mix(col, rimCol, border * 0.72);
    alpha = max(alpha, border * (0.34 + active * 0.40));
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(alpha, 0.0, 0.74));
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
  if (isFull) {
    grad.addColorStop(0, "rgba(255,79,216,0)");
    grad.addColorStop(0.22, `rgba(255,82,217,${0.28 * intensity})`);
    grad.addColorStop(0.42, `rgba(255,232,74,${0.28 * intensity})`);
    grad.addColorStop(0.62, `rgba(59,232,255,${0.28 * intensity})`);
    grad.addColorStop(0.82, `rgba(168,110,255,${0.26 * intensity})`);
    grad.addColorStop(1, "rgba(255,79,216,0)");
  } else if (tierId === "mythic") {
    grad.addColorStop(0, "rgba(255,216,61,0)");
    grad.addColorStop(0.4, `rgba(255,222,74,${0.32 * intensity})`);
    grad.addColorStop(0.62, `rgba(255,112,38,${0.26 * intensity})`);
    grad.addColorStop(1, "rgba(255,216,61,0)");
  } else if (tierId === "cosmos") {
    grad.addColorStop(0, "rgba(255,145,36,0)");
    grad.addColorStop(0.45, `rgba(255,152,36,${0.30 * intensity})`);
    grad.addColorStop(0.68, `rgba(255,214,94,${0.24 * intensity})`);
    grad.addColorStop(1, "rgba(255,145,36,0)");
  } else if (tierId === "holo") {
    grad.addColorStop(0, "rgba(196,108,255,0)");
    grad.addColorStop(0.5, `rgba(204,122,255,${0.28 * intensity})`);
    grad.addColorStop(1, "rgba(126,200,255,0)");
  } else if (tierId === "satin") {
    grad.addColorStop(0, "rgba(88,194,255,0)");
    grad.addColorStop(0.5, `rgba(116,212,255,${0.25 * intensity})`);
    grad.addColorStop(1, "rgba(88,194,255,0)");
  } else {
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.5, `rgba(255,248,224,${0.18 * intensity})`);
    grad.addColorStop(1, "rgba(255,255,255,0)");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const spot = ctx.createRadialGradient(gx, gy, 0, gx, gy, w * 0.65);
  spot.addColorStop(0, `rgba(255,252,232,${0.22 * intensity})`);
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
