/* Single-context shared WebGL GLSL holographic foil renderer (with Canvas 2D fallback).
 * Every rarity has baseline tactile specular polish, escalating dramatically:
 *  0 matte  (D-H): Warm ivory pearl sheen & subtle lacquer sweep
 *  1 satin  (B/C): Frost sapphire blue brushed metallic foil + icy edge glint
 *  2 holo   (A):   Arcane amethyst + starlight cyan cross-ribbon holo + micro-etch + sparkles
 *  3 cosmos (S):   Blazing legendary orange-gold flame ribbons + etched ridges + dense embers
 *  4 mythic (SS):  Solar sovereign liquid gold + crimson-amber guilloche + double-depth diamond stars
 *  5 gm     (GM):  Obsidian electric cyan-violet master prism + quantum micro-etch + crystals
 *  full=1   (ALT): 3-wave hyper-prismatic rainbow aurora + cross-ribbons + etched ridges + dense stars
 *                  + flowing rainbow rim (with sovereign liquid-gold harmonics on S/SS/GM Full-Art!)
 */
import { reportContextLost } from "./render-quality.js";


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

float starField(vec2 uv, float scale, vec2 shift, float time, float threshold) {
  vec2 g = uv * scale + shift;
  vec2 id = floor(g);
  vec2 gv = fract(g) - 0.5;
  float n = hash21(id);
  if (n < threshold) return 0.0;
  vec2 off = vec2(fract(n * 34.1) - 0.5, fract(n * 71.7) - 0.5) * 0.56;
  vec2 d = gv - off;
  float dist = length(d);
  float twinkle = 0.48 + 0.52 * sin(time * 3.4 + n * 48.0);
  float core = smoothstep(0.16, 0.01, dist);
  float crossStar = smoothstep(0.046, 0.0, abs(d.x)) * smoothstep(0.28, 0.0, abs(d.y))
                  + smoothstep(0.046, 0.0, abs(d.y)) * smoothstep(0.28, 0.0, abs(d.x));
  return (core + crossStar * 0.78) * twinkle;
}

void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec2 p = u_pointer;
  float dist = length((uv - p) * vec2(1.0, 1.35));
  float spot = exp(-dist * dist * 4.0);
  float active = clamp(u_intensity, 0.0, 1.0);

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  // 1. Physical lacquer diagonal specular beam (baseline polish for ALL cards)
  float diag = uv.x * 0.72 + uv.y * 0.68 - (p.x * 0.72 + p.y * 0.68);
  float beam = exp(-diag * diag * 30.0);
  float subBeam = exp(-(diag - 0.22) * (diag - 0.22) * 56.0);

  if (u_tier < 0.5 && u_full < 0.5) {
    // D-H Matte Ivory Pearl: refined pearl-lacquer sheen + soft corner specular
    float grain = 0.94 + 0.06 * sin(uv.x * 110.0) * cos(uv.y * 110.0);
    col = vec3(1.0, 0.96, 0.87) * grain;
    alpha = (beam * 0.16 + subBeam * 0.06 + spot * 0.15) * (0.26 + active * 0.74);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.32));
    return;
  }

  if (u_tier < 1.5 && u_full < 0.5) {
    // B/C Frost Sapphire Satin: crisp icy blue brushed metallic glint + thin sapphire rim
    float brush = 0.86 + 0.14 * sin(uv.x * 168.0 + uv.y * 28.0);
    vec3 iceBlue = mix(vec3(0.42, 0.80, 1.0), vec3(0.92, 0.98, 1.0), beam);
    col = iceBlue * brush;
    alpha = (beam * 0.32 + subBeam * 0.18 + spot * 0.18) * (0.32 + active * 0.68);
    vec2 edge = min(uv, 1.0 - uv);
    float border = 1.0 - smoothstep(0.004, 0.015, min(edge.x, edge.y));
    col = mix(col, vec3(0.62, 0.90, 1.0), border * 0.65);
    alpha = max(alpha, border * (0.28 + active * 0.34));
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.50));
    return;
  }

  // 2. Spectral Sunpillar / Multi-Wave Holographic Ribbons (A, S, SS, GM, Full-Art)
  bool isFull = u_full > 0.5;
  bool isSupremeAlt = isFull && u_tier > 2.5;
  float flow = u_time * (isFull ? 0.28 : (u_tier > 3.5 ? 0.22 : 0.16));
  float shift = (p.x - 0.5) * 1.52 + (p.y - 0.5) * 0.90;
  float phase = uv.x * 1.55 + uv.y * 0.95 - shift + flow;
  vec3 prism = spectrum(phase);

  if (isFull) {
    // Full-Art: SETI-inspired 3-wave Hyper-Prismatic Rainbow Aurora!
    vec3 prism2 = spectrum(uv.x * 1.15 - uv.y * 1.25 + flow * 1.38);
    vec3 prism3 = spectrum(uv.x * 0.65 + uv.y * 1.65 - flow * 0.88 + shift * 0.62);
    prism = mix(mix(prism, prism2, 0.44), prism3, 0.24);
    prism = pow(clamp(prism, 0.0, 1.0), vec3(0.80));
    if (isSupremeAlt) {
      // S / SS / GM Full-Art: weave incandescent sovereign gold-diamond shimmer into the aurora!
      vec3 crownGold = mix(vec3(1.0, 0.92, 0.46), vec3(1.0, 0.72, 0.22), 0.5 + 0.5 * sin(phase * 5.2));
      float goldBand = pow(max(0.0, 0.5 + 0.5 * cos(phase * 6.0 - flow * 2.2)), 3.0);
      prism = mix(prism, crownGold * 1.15, goldBand * (u_tier > 3.5 ? 0.44 : 0.28));
    }
  } else if (u_tier > 4.5) {
    // GM Obsidian Electric Cyan-Violet Master Prism
    vec3 obsidian = mix(vec3(0.32, 0.92, 1.0), vec3(0.72, 0.44, 1.0), 0.4 + 0.4 * sin(phase * 4.0));
    prism = mix(prism, obsidian, 0.54);
  } else if (u_tier > 3.5) {
    // SS Solar Sovereign Liquid Gold + Incandescent Crimson-Amber
    vec3 solar = mix(vec3(1.0, 0.92, 0.36), vec3(1.0, 0.44, 0.14), 0.48 + 0.48 * sin(phase * 4.8));
    vec3 whiteGold = vec3(1.0, 0.98, 0.82);
    solar = mix(solar, whiteGold, pow(max(0.0, beam), 2.0) * 0.45);
    prism = mix(prism, solar, 0.56);
  } else if (u_tier > 2.5) {
    // S Blazing Legendary Molten Orange + Solar Gold
    vec3 blaze = mix(vec3(1.0, 0.52, 0.08), vec3(1.0, 0.86, 0.34), 0.5 + 0.5 * cos(phase * 4.4));
    vec3 ember = vec3(1.0, 0.34, 0.14);
    blaze = mix(blaze, ember, 0.18 + 0.18 * sin(phase * 6.2 - flow * 2.4));
    prism = mix(prism, blaze, 0.62);
  } else {
    // A Epic: Rich Arcane Amethyst Purple + Starlight Cyan + Rose-Violet Holo
    vec3 amethyst = mix(vec3(0.84, 0.36, 1.0), vec3(0.40, 0.86, 1.0), 0.42 + 0.42 * sin(phase * 4.2));
    vec3 rose = vec3(1.0, 0.52, 0.94);
    amethyst = mix(amethyst, rose, 0.18 + 0.18 * cos(phase * 5.0 - flow * 2.8));
    prism = mix(prism, amethyst, 0.58);
  }

  // Dual intersecting holo ribbons keep dark valleys clear so artwork stays vivid
  float ribbon = pow(max(0.0, 0.5 + 0.5 * sin(phase * 9.2)), 2.0);
  float crossRibbon = pow(max(0.0, 0.5 + 0.5 * sin((uv.x * 1.12 - uv.y * 1.35 + shift * 0.72) * 7.6)), 2.3);
  float holoMask = (0.38 * ribbon + 0.18 * crossRibbon + 0.54 * beam) * (0.44 + 0.56 * spot);
  float holoStrength = isSupremeAlt
    ? 0.48
    : (isFull ? 0.44 : (u_tier > 3.5 ? 0.40 : (u_tier > 2.5 ? 0.36 : 0.33)));
  col += prism * holoMask * (isFull ? 1.30 : (u_tier > 3.5 ? 1.26 : 1.22));
  alpha += holoMask * holoStrength * (0.34 + active * 0.66);

  // 3. Procedural Etched Guilloche Micro-Ridges (A Epic, S Legendary, SS Mythic, GM, Full-Art)
  if (isFull || u_tier > 1.5) {
    float waveA = sin(uv.y * 92.0 + sin(uv.x * 26.0) * 2.2);
    float waveB = sin(uv.x * 78.0 - cos(uv.y * 22.0) * 1.8);
    float ridge = smoothstep(0.56, 0.98, 0.5 + 0.28 * waveA + 0.22 * waveB);
    float etchScale = isSupremeAlt
      ? 0.30
      : (isFull ? 0.27 : (u_tier > 3.5 ? 0.25 : (u_tier > 2.5 ? 0.20 : 0.17)));
    float etchAmt = ridge * (0.34 + 0.66 * spot) * etchScale;
    col = mix(col, mix(vec3(1.0, 0.96, 0.86), prism, 0.62), etchAmt);
    alpha += etchAmt * (0.30 + active * 0.70);
  }

  // 4. Multi-Depth Twinkling Starfield Glints (A Epic, S Legendary, SS Mythic, GM, Full-Art!)
  if (isFull || u_tier > 1.5) {
    float thresh1 = isSupremeAlt ? 0.62 : (isFull || u_tier > 3.5 ? 0.66 : (u_tier > 2.5 ? 0.70 : 0.75));
    float thresh2 = isSupremeAlt ? 0.66 : (isFull || u_tier > 3.5 ? 0.70 : 0.74);
    float s1 = starField(uv, 8.2, (p - 0.5) * 0.92 + vec2(u_time * 0.04, 0.0), u_time, thresh1);
    float s2 = starField(uv, 13.6, -(p - 0.5) * 1.30 - vec2(0.0, u_time * 0.03), u_time * 1.25 + 3.0, thresh2);
    float s2Weight = isFull || u_tier > 2.5 ? 0.88 : 0.56;
    float stars = clamp(s1 + s2 * s2Weight, 0.0, 1.0);
    vec3 starCol = isSupremeAlt
      ? mix(vec3(1.0, 0.98, 0.84), spectrum(uv.x + uv.y + u_time * 0.42), 0.52)
      : (isFull
          ? mix(vec3(1.0), spectrum(uv.x + uv.y + u_time * 0.35), 0.58)
          : (u_tier > 3.5
              ? mix(vec3(1.0, 0.98, 0.86), vec3(1.0, 0.84, 0.32), 0.44)
              : (u_tier > 2.5
                  ? mix(vec3(1.0, 0.96, 0.82), prism, 0.44)
                  : mix(vec3(1.0, 0.92, 1.0), prism, 0.52))));
    float starGain = isSupremeAlt ? 0.56 : (isFull ? 0.50 : (u_tier > 3.5 ? 0.48 : (u_tier > 2.5 ? 0.42 : 0.34)));
    col = mix(col, starCol, stars * 0.92);
    alpha += stars * starGain * (0.46 + active * 0.54);
  }

  // 5. Soft Specular Hotspot
  col += vec3(1.0, 0.97, 0.92) * spot * (isFull ? 0.22 : 0.17) * active;
  alpha += spot * 0.14 * active;

  // 6. Flowing Animated Luminous Rim on A / S / SS / GM / Full-Art
  vec2 edge = min(uv, 1.0 - uv);
  if (isFull) {
    float border = 1.0 - smoothstep(0.008, 0.030, min(edge.x, edge.y));
    vec3 rimCol = spectrum(uv.x * 0.92 + uv.y * 0.72 + u_time * 0.42 + (p.x - 0.5) * 1.2);
    if (isSupremeAlt) {
      rimCol = mix(rimCol, vec3(1.0, 0.92, 0.48), 0.30 + 0.20 * sin(u_time * 2.4 + uv.y * 6.0));
    }
    col = mix(col, rimCol * 1.35, border * 0.95);
    alpha = max(alpha, border * (0.72 + active * 0.28));
  } else if (u_tier > 4.5) {
    float border = 1.0 - smoothstep(0.007, 0.022, min(edge.x, edge.y));
    vec3 rimCol = mix(vec3(0.42, 0.94, 1.0), vec3(0.74, 0.46, 1.0), 0.5 + 0.5 * sin(uv.x * 4.5 + u_time * 0.9));
    col = mix(col, rimCol * 1.22, border * 0.88);
    alpha = max(alpha, border * (0.52 + active * 0.42));
  } else if (u_tier > 3.5) {
    // SS Sovereign Gold flowing diamond rim
    float border = 1.0 - smoothstep(0.008, 0.026, min(edge.x, edge.y));
    vec3 rimCol = mix(vec3(1.0, 0.92, 0.42), vec3(1.0, 0.56, 0.16), 0.4 + 0.4 * sin(uv.x * 5.0 + uv.y * 4.0 + u_time * 1.2));
    col = mix(col, rimCol * 1.32, border * 0.92);
    alpha = max(alpha, border * (0.62 + active * 0.34));
  } else if (u_tier > 2.5) {
    // S Blazing Orange-Gold rim
    float border = 1.0 - smoothstep(0.007, 0.023, min(edge.x, edge.y));
    vec3 rimCol = mix(vec3(1.0, 0.62, 0.16), vec3(1.0, 0.90, 0.44), 0.5 + 0.5 * sin(uv.x * 4.5 + uv.y * 3.5 + u_time * 1.0));
    col = mix(col, rimCol * 1.24, border * 0.86);
    alpha = max(alpha, border * (0.52 + active * 0.38));
  } else {
    // A Epic: Flowing Amethyst + Starlight Cyan Rim
    float border = 1.0 - smoothstep(0.007, 0.022, min(edge.x, edge.y));
    vec3 rimCol = mix(vec3(0.84, 0.44, 1.0), vec3(0.46, 0.88, 1.0), 0.5 + 0.5 * sin(uv.x * 4.5 + uv.y * 3.0 + u_time * 0.9));
    col = mix(col, rimCol * 1.18, border * 0.82);
    alpha = max(alpha, border * (0.46 + active * 0.40));
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(alpha, 0.0, 0.80));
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
let contextLossCount = 0;
const MAX_CONTEXT_RESTORES = 1;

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

function createEngine(canvas) {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buf = gl.createBuffer();
  if (!buf) {
    gl.deleteProgram(program);
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const aPos = gl.getAttribLocation(program, "a_pos");
  gl.useProgram(program);
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  return {
    canvas,
    gl,
    program,
    uPointer: gl.getUniformLocation(program, "u_pointer"),
    uIntensity: gl.getUniformLocation(program, "u_intensity"),
    uTier: gl.getUniformLocation(program, "u_tier"),
    uFull: gl.getUniformLocation(program, "u_full"),
    uTime: gl.getUniformLocation(program, "u_time"),
  };
}

function getEngine() {
  if (engineInitAttempted) return sharedEngine;
  engineInitAttempted = true;
  if (typeof document === "undefined") return null;

  try {
    const canvas = document.createElement("canvas");
    canvas.width = TEX_W;
    canvas.height = TEX_H;
    canvas.addEventListener("webglcontextlost", (event) => {
      contextLossCount += 1;
      sharedEngine = null;
      if (contextLossCount <= MAX_CONTEXT_RESTORES) event.preventDefault();
      reportContextLost("webgl");
    });
    canvas.addEventListener("webglcontextrestored", () => {
      if (contextLossCount > MAX_CONTEXT_RESTORES) return;
      sharedEngine = createEngine(canvas);
    });
    sharedEngine = createEngine(canvas);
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
    grad.addColorStop(0.22, `rgba(255,82,217,${0.30 * intensity})`);
    grad.addColorStop(0.42, `rgba(255,232,74,${0.32 * intensity})`);
    grad.addColorStop(0.62, `rgba(59,232,255,${0.30 * intensity})`);
    grad.addColorStop(0.82, `rgba(168,110,255,${0.28 * intensity})`);
    grad.addColorStop(1, "rgba(255,79,216,0)");
  } else if (tierId === "mythic") {
    grad.addColorStop(0, "rgba(255,216,61,0)");
    grad.addColorStop(0.38, `rgba(255,228,84,${0.36 * intensity})`);
    grad.addColorStop(0.62, `rgba(255,112,38,${0.30 * intensity})`);
    grad.addColorStop(1, "rgba(255,216,61,0)");
  } else if (tierId === "cosmos") {
    grad.addColorStop(0, "rgba(255,145,36,0)");
    grad.addColorStop(0.45, `rgba(255,152,36,${0.34 * intensity})`);
    grad.addColorStop(0.68, `rgba(255,218,98,${0.28 * intensity})`);
    grad.addColorStop(1, "rgba(255,145,36,0)");
  } else if (tierId === "holo") {
    grad.addColorStop(0, "rgba(196,108,255,0)");
    grad.addColorStop(0.45, `rgba(208,124,255,${0.32 * intensity})`);
    grad.addColorStop(0.72, `rgba(116,214,255,${0.26 * intensity})`);
    grad.addColorStop(1, "rgba(126,200,255,0)");
  } else if (tierId === "satin") {
    grad.addColorStop(0, "rgba(88,194,255,0)");
    grad.addColorStop(0.5, `rgba(116,212,255,${0.26 * intensity})`);
    grad.addColorStop(1, "rgba(88,194,255,0)");
  } else {
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.5, `rgba(255,248,224,${0.18 * intensity})`);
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

/** Create the shared context and compile the shader before a card needs them. */
export function warmCardFoil() {
  getEngine();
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
