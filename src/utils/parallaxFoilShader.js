/* Dedicated WebGL GLSL Collector Shader for Greed Island Parallax Rarity Tiers
 *   tier 0 = legend-parallax    (S★   炽焰立体全幅: Molten Imperial Amber + Rose-Gold Prism)
 *   tier 1 = sovereign-parallax (SS★  神域立体全幅: Liquid Celestial Gold + Opal Diamond Caustics)
 *   tier 2 = epic-parallax      (A★   秘境立体全幅: Arcane Amethyst Violet + Starlight Cyan Prism)
 *   tier 3 = rare-parallax      (B★   冰魄立体全幅: Frost Sapphire Cerulean + Ice-Silver Prism)
 *   tier 4 = archive-parallax   (D★   圣银立体全幅: Holy Ivory Pearl + Jade-Silver Filigree)
 *   tier 5 = event-parallax     (限定★ 地图限定全幅: Aurora Cyan + Coral-Gold Prism)
 *
 * Calibrated specifically for multi-plane cel-shaded diorama artwork:
 * - High contrast dark valleys keep underlying z-far / z-mid / z-near vector art razor-sharp
 * - Crisp angular caustic interference + circular micro-guilloche relief + twin-depth star glints
 * - Anamorphic crystal glass specular sweep tied to real-time 3D card tilt
 */
import { reportContextLost } from "./render-quality.js";


const TEX_W = 224;
const TEX_H = 322;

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

uniform vec2 u_pointer;      // 0..1 normalized pointer / virtual light
uniform float u_intensity;   // 0..1 active intensity
uniform float u_tier;        // 0=S★, 1=SS★, 2=A★, 3=B★, 4=D★, 5=限定★
uniform float u_time;        // seconds
uniform vec3 u_accent;       // card theme accent RGB (0..1)

vec3 opalSpectrum(float t) {
  return 0.55 + 0.45 * cos(6.28318 * (t + vec3(0.00, 0.31, 0.64)));
}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 41.73);
  return fract(p.x * p.y);
}

float diamondStar(vec2 uv, float scale, vec2 shift, float time, float threshold) {
  vec2 g = uv * scale + shift;
  vec2 id = floor(g);
  vec2 gv = fract(g) - 0.5;
  float n = hash21(id);
  if (n < threshold) return 0.0;
  vec2 off = vec2(fract(n * 43.1) - 0.5, fract(n * 89.3) - 0.5) * 0.54;
  vec2 d = gv - off;
  float dist = length(d);
  float twinkle = 0.42 + 0.58 * sin(time * 3.1 + n * 54.0);
  float core = smoothstep(0.13, 0.008, dist);
  float rays = smoothstep(0.036, 0.0, abs(d.x)) * smoothstep(0.30, 0.0, abs(d.y))
             + smoothstep(0.036, 0.0, abs(d.y)) * smoothstep(0.30, 0.0, abs(d.x));
  return (core + rays * 0.92) * twinkle;
}

void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec2 p = u_pointer;
  float active = clamp(u_intensity, 0.0, 1.0);
  bool isSovereign = u_tier > 0.5 && u_tier < 1.5;
  bool isEpic = u_tier > 1.5 && u_tier < 2.5;
  bool isRare = u_tier > 2.5 && u_tier < 3.5;
  bool isArchive = u_tier > 3.5 && u_tier < 4.5;
  bool isEvent = u_tier > 4.5;

  // Distance to virtual light reflection point
  float dist = length((uv - p) * vec2(1.0, 1.38));
  float spot = exp(-dist * dist * 4.4);

  // Tilt-reactive anamorphic crystal glass diagonal sweep
  float tiltShift = (p.x - 0.5) * 1.45 + (p.y - 0.5) * 0.92;
  float diag = (uv.x * 0.74 + uv.y * 0.67) - (p.x * 0.74 + p.y * 0.67);
  float primaryBeam = exp(-diag * diag * 38.0);
  float ghostBeam = exp(-(diag - 0.19) * (diag - 0.19) * 72.0);
  float sharpRazor = exp(-(diag + 0.04) * (diag + 0.04) * 180.0);

  float flow = u_time * (isSovereign ? 0.24 : 0.19);
  float phase = uv.x * 1.45 + uv.y * 0.95 - tiltShift * 1.15 + flow;

  // 1. Prismatic caustic ribbon interference (leaves clean valleys so art stays vivid)
  vec3 prismA = opalSpectrum(phase);
  vec3 prismB = opalSpectrum(uv.x * 1.05 - uv.y * 1.28 + flow * 1.32 + tiltShift * 0.55);
  vec3 prism = mix(prismA, prismB, 0.45);

  vec3 sovereignGold = mix(vec3(1.0, 0.94, 0.56), vec3(1.0, 0.66, 0.24), 0.5 + 0.5 * sin(phase * 4.6));
  vec3 legendAmber = mix(vec3(1.0, 0.60, 0.16), vec3(1.0, 0.88, 0.44), 0.5 + 0.5 * cos(phase * 4.2));
  vec3 epicAmethyst = mix(vec3(0.79, 0.45, 1.0), vec3(0.49, 0.80, 1.0), 0.5 + 0.5 * sin(phase * 4.4));
  vec3 rareSapphire = mix(vec3(0.32, 0.76, 1.0), vec3(0.74, 0.94, 1.0), 0.5 + 0.5 * cos(phase * 4.0));
  vec3 archivePearl = mix(vec3(0.95, 0.92, 0.80), vec3(0.54, 0.98, 0.80), 0.5 + 0.5 * sin(phase * 3.8));
  vec3 eventAurora = mix(vec3(0.34, 0.88, 1.0), vec3(1.0, 0.44, 0.38), 0.5 + 0.5 * sin(phase * 4.5));

  vec3 foilColor;
  float tierIntensity = 1.08;
  float tierAlpha = 0.29;
  if (isSovereign) {
    // SS★: Opal-diamond rainbow infused with sovereign liquid gold & card theme hue
    float goldWave = pow(max(0.0, 0.5 + 0.5 * cos(phase * 5.2 - flow * 1.8)), 2.8);
    foilColor = mix(prism, sovereignGold * 1.18, 0.34 + goldWave * 0.30);
    foilColor = mix(foilColor, u_accent * 1.15, 0.16);
    tierIntensity = 1.18;
    tierAlpha = 0.34;
  } else if (isEpic) {
    // A★: Arcane amethyst holo + starlight cyan + card theme accent
    foilColor = mix(epicAmethyst * 1.12, prism, 0.34);
    foilColor = mix(foilColor, u_accent * 1.12, 0.22);
    tierIntensity = 1.06;
    tierAlpha = 0.28;
  } else if (isRare) {
    // B★: Frost sapphire satin prism + crystalline ice sheen
    foilColor = mix(rareSapphire * 1.08, prism, 0.26);
    foilColor = mix(foilColor, u_accent * 1.10, 0.22);
    tierIntensity = 1.02;
    tierAlpha = 0.25;
  } else if (isArchive) {
    // D★: Holy ivory pearl + pale jade silver filigree
    foilColor = mix(archivePearl * 1.08, prism, 0.20);
    foilColor = mix(foilColor, u_accent * 1.12, 0.22);
    tierIntensity = 1.02;
    tierAlpha = 0.24;
  } else if (isEvent) {
    // 限定★: Cyan-coral aurora prism
    foilColor = mix(eventAurora * 1.12, prism, 0.34);
    foilColor = mix(foilColor, u_accent * 1.14, 0.20);
    tierIntensity = 1.10;
    tierAlpha = 0.30;
  } else {
    // S★: Molten imperial orange-amber + rose-gold prism + card theme hue
    vec3 rosePrism = mix(prism, vec3(1.0, 0.46, 0.68), 0.28);
    foilColor = mix(legendAmber * 1.12, rosePrism, 0.38);
    foilColor = mix(foilColor, u_accent * 1.12, 0.18);
  }

  float wave1 = pow(max(0.0, 0.5 + 0.5 * sin(phase * 8.6)), 2.6);
  float wave2 = pow(max(0.0, 0.5 + 0.5 * sin((uv.x * 1.18 - uv.y * 1.38 + tiltShift * 0.78) * 7.4)), 2.8);
  float causticMask = (0.34 * wave1 + 0.20 * wave2 + 0.56 * primaryBeam + 0.22 * ghostBeam) * (0.34 + 0.66 * spot);

  vec3 col = foilColor * causticMask * tierIntensity;
  float alpha = causticMask * tierAlpha * (0.32 + active * 0.68);

  // 2. Fine circular / diamond micro-guilloche etching (strongest near specular highlight)
  vec2 centered = (uv - vec2(0.5, 0.46)) * vec2(1.0, 1.44);
  float radial = length(centered);
  float rings = sin(radial * 108.0 - tiltShift * 4.0);
  float lattice = sin((uv.x + uv.y) * 96.0) * sin((uv.x - uv.y) * 96.0);
  float etch = smoothstep(0.62, 0.98, 0.5 + 0.30 * rings + 0.24 * lattice);
  float etchAmt = etch * (0.20 + 0.80 * spot) * (isSovereign ? 0.26 : 0.20);
  col = mix(col, mix(vec3(1.0, 0.98, 0.90), foilColor, 0.58), etchAmt);
  alpha += etchAmt * (0.28 + active * 0.62);

  // 3. Twin-depth sparkling diamond starfield (parallax-coupled to pointer!)
  float sNear = diamondStar(uv, 7.6, (p - 0.5) * 1.15 + vec2(u_time * 0.025, 0.0), u_time, isSovereign ? 0.66 : 0.72);
  float sDeep = diamondStar(uv, 13.2, -(p - 0.5) * 1.50 - vec2(0.0, u_time * 0.02), u_time * 1.2 + 2.4, isSovereign ? 0.70 : 0.76);
  float stars = clamp(sNear + sDeep * 0.82, 0.0, 1.0);
  vec3 starCol = isSovereign
    ? mix(vec3(1.0, 0.99, 0.90), opalSpectrum(uv.x + uv.y + u_time * 0.36), 0.46)
    : isEpic
      ? mix(vec3(0.97, 0.92, 1.0), epicAmethyst, 0.45)
      : isRare
        ? mix(vec3(0.92, 0.98, 1.0), rareSapphire, 0.42)
        : isArchive
          ? mix(vec3(0.98, 0.97, 0.90), archivePearl, 0.44)
          : isEvent
            ? mix(vec3(0.94, 0.99, 1.0), eventAurora, 0.44)
            : mix(vec3(1.0, 0.96, 0.80), legendAmber, 0.42);
  col = mix(col, starCol * 1.15, stars * 0.92);
  alpha += stars * (isSovereign ? 0.52 : 0.42) * (0.45 + active * 0.55);

  // 4. Razor-sharp glass lacquer highlight streak
  float glassStreak = sharpRazor * (0.35 + 0.65 * spot) * active;
  col += vec3(1.0, 0.99, 0.94) * glassStreak * 0.46;
  alpha += glassStreak * 0.24;

  // 5. Flowing liquid-gold / prism rim bezel glow (tightly hugging outer card edge)
  vec2 edge = min(uv, 1.0 - uv);
  float minEdge = min(edge.x, edge.y);
  float outerRim = 1.0 - smoothstep(0.006, 0.024, minEdge);
  float innerHairline = (1.0 - smoothstep(0.0, 0.004, abs(minEdge - 0.026))) * 0.65;
  float rimWave = 0.5 + 0.5 * sin(uv.x * 5.5 + uv.y * 4.0 + u_time * 1.5 + (p.x - 0.5) * 3.0);
  vec3 rimCol = isSovereign
    ? mix(
        opalSpectrum(uv.x * 0.9 + uv.y * 0.7 + u_time * 0.34 + (p.x - 0.5) * 1.4),
        vec3(1.0, 0.93, 0.52),
        0.42 + 0.24 * sin(u_time * 2.2 + (uv.x + uv.y) * 5.0)
      )
    : isEpic
      ? mix(vec3(0.76, 0.42, 1.0), vec3(0.56, 0.86, 1.0), rimWave)
      : isRare
        ? mix(vec3(0.28, 0.74, 1.0), vec3(0.84, 0.96, 1.0), rimWave)
        : isArchive
          ? mix(vec3(0.92, 0.87, 0.72), vec3(0.52, 0.98, 0.78), rimWave)
          : isEvent
            ? mix(vec3(0.32, 0.88, 1.0), vec3(1.0, 0.84, 0.42), rimWave)
            : mix(vec3(1.0, 0.56, 0.14), vec3(1.0, 0.92, 0.56), rimWave);
  float rimMask = clamp(outerRim + innerHairline, 0.0, 1.0);
  col = mix(col, rimCol * 1.32, rimMask * 0.94);
  alpha = max(alpha, rimMask * (isSovereign ? 0.78 : 0.68) * (0.58 + active * 0.42));

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(alpha, 0.0, 0.72));
}
`;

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

function createEngine(canvas) {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: "low-power",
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
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.useProgram(program);
  gl.clearColor(0, 0, 0, 0);
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  return {
    canvas,
    gl,
    program,
    uPointer: gl.getUniformLocation(program, "u_pointer"),
    uIntensity: gl.getUniformLocation(program, "u_intensity"),
    uTier: gl.getUniformLocation(program, "u_tier"),
    uTime: gl.getUniformLocation(program, "u_time"),
    uAccent: gl.getUniformLocation(program, "u_accent"),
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
    sharedEngine = createEngine(canvas);
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      sharedEngine = null; // Continue painting the 2D foil while the GPU resets.
      reportContextLost("webgl");
    });
    canvas.addEventListener("webglcontextrestored", () => {
      try {
        sharedEngine = createEngine(canvas);
      } catch {
        sharedEngine = null;
      }
    });
    return sharedEngine;
  } catch {
    return null;
  }
}

const HEX_CACHE = new Map();
const CTX_CACHE = new WeakMap();

function parseHexToRgb01(hex) {
  const key = String(hex || "#ffd83d");
  const hit = HEX_CACHE.get(key);
  if (hit) return hit;
  const clean = key.replace("#", "");
  const rgb = clean.length !== 6
    ? [1, 0.85, 0.24]
    : [
        parseInt(clean.slice(0, 2), 16) / 255,
        parseInt(clean.slice(2, 4), 16) / 255,
        parseInt(clean.slice(4, 6), 16) / 255,
      ];
  HEX_CACHE.set(key, rgb);
  return rgb;
}

function drawFallback2D(ctx, w, h, { px, py, intensity, tierId }) {
  ctx.clearRect(0, 0, w, h);
  const gx = px * w;
  const gy = py * h;
  const grad = ctx.createLinearGradient(gx - w * 0.7, gy - h * 0.5, gx + w * 0.7, gy + h * 0.5);
  if (tierId === "sovereign-parallax") {
    grad.addColorStop(0, "rgba(255,216,61,0)");
    grad.addColorStop(0.24, `rgba(255,96,216,${0.26 * intensity})`);
    grad.addColorStop(0.48, `rgba(255,238,118,${0.34 * intensity})`);
    grad.addColorStop(0.72, `rgba(74,238,255,${0.28 * intensity})`);
    grad.addColorStop(1, "rgba(176,118,255,0)");
  } else if (tierId === "epic-parallax") {
    grad.addColorStop(0, "rgba(201,115,255,0)");
    grad.addColorStop(0.32, `rgba(201,115,255,${0.28 * intensity})`);
    grad.addColorStop(0.55, `rgba(243,212,255,${0.30 * intensity})`);
    grad.addColorStop(0.78, `rgba(126,200,255,${0.26 * intensity})`);
    grad.addColorStop(1, "rgba(126,200,255,0)");
  } else if (tierId === "rare-parallax") {
    grad.addColorStop(0, "rgba(88,194,255,0)");
    grad.addColorStop(0.34, `rgba(88,194,255,${0.26 * intensity})`);
    grad.addColorStop(0.56, `rgba(216,244,255,${0.30 * intensity})`);
    grad.addColorStop(0.8, `rgba(74,162,255,${0.24 * intensity})`);
    grad.addColorStop(1, "rgba(88,194,255,0)");
  } else if (tierId === "archive-parallax") {
    grad.addColorStop(0, "rgba(232,222,196,0)");
    grad.addColorStop(0.34, `rgba(246,239,224,${0.26 * intensity})`);
    grad.addColorStop(0.58, `rgba(126,255,196,${0.26 * intensity})`);
    grad.addColorStop(0.82, `rgba(226,215,188,${0.22 * intensity})`);
    grad.addColorStop(1, "rgba(232,222,196,0)");
  } else if (tierId === "event-parallax") {
    grad.addColorStop(0, "rgba(86,224,255,0)");
    grad.addColorStop(0.32, `rgba(86,224,255,${0.28 * intensity})`);
    grad.addColorStop(0.55, `rgba(255,245,184,${0.30 * intensity})`);
    grad.addColorStop(0.78, `rgba(255,99,89,${0.24 * intensity})`);
    grad.addColorStop(1, "rgba(125,245,196,0)");
  } else {
    grad.addColorStop(0, "rgba(255,140,36,0)");
    grad.addColorStop(0.35, `rgba(255,164,56,${0.30 * intensity})`);
    grad.addColorStop(0.55, `rgba(255,232,126,${0.32 * intensity})`);
    grad.addColorStop(0.78, `rgba(255,98,132,${0.24 * intensity})`);
    grad.addColorStop(1, "rgba(255,140,36,0)");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

const TIER_UNIFORM_MAP = {
  "legend-parallax": 0.0,
  "sovereign-parallax": 1.0,
  "epic-parallax": 2.0,
  "rare-parallax": 3.0,
  "archive-parallax": 4.0,
  "event-parallax": 5.0,
};

export function renderParallaxFoilToCanvas(
  targetCanvas,
  {
    px = 0.5,
    py = 0.5,
    intensity = 0.7,
    tierId = "sovereign-parallax",
    time = 0,
    accentHex = "#ffd83d",
  },
) {
  if (!targetCanvas) return;
  let ctx = CTX_CACHE.get(targetCanvas);
  if (!ctx) {
    ctx = targetCanvas.getContext("2d");
    if (!ctx) return;
    CTX_CACHE.set(targetCanvas, ctx);
  }

  const w = targetCanvas.width;
  const h = targetCanvas.height;
  const engine = getEngine();
  if (!engine) {
    drawFallback2D(ctx, w, h, { px, py, intensity, tierId });
    return;
  }

  const { gl, canvas: glCanvas } = engine;
  const [ar, ag, ab] = parseHexToRgb01(accentHex);

  gl.clear(gl.COLOR_BUFFER_BIT);

  gl.uniform2f(engine.uPointer, px, py);
  gl.uniform1f(engine.uIntensity, intensity);
  gl.uniform1f(engine.uTier, TIER_UNIFORM_MAP[tierId] ?? 0.0);
  gl.uniform1f(engine.uTime, time);
  gl.uniform3f(engine.uAccent, ar, ag, ab);

  gl.drawArrays(gl.TRIANGLES, 0, 6);

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(glCanvas, 0, 0, w, h);
}

export function getParallaxFoilCanvasSize() {
  return { width: TEX_W, height: TEX_H };
}
