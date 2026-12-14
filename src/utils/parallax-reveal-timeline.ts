/* ============================================================================
 * GREED ISLAND · 立体全幅 (STEREO FULL-ART) HIGH-IMPACT ASSEMBLY TIMELINE
 *
 * Pure deterministic choreographer mapping progress p in [0, 1] to:
 *   - High-drama 3D camera orbit, whip overshoot & full-arena impact screen shake
 *   - Cannonball per-plane 3D slam coordinates (tx, ty, tz, scale, opacity, blur, edgeGlow)
 *   - Blueprint coordinate cage, anamorphic horizontal lens flare, shockwaves & beat cues
 *
 * Two choreography modes:
 *   1. "materialize"  (逐层轰鸣具现):
 *      Empty 3D Nen cage -> z-far blasts from abyss -> depth-aura & watermark ignite ->
 *      z-mid hero cannonballs in from camera space (impact shake!) ->
 *      z-near foreground slams around hero (2nd impact shake!) ->
 *      chrome & GLSL glass descend -> eclipse tremor pullback (+24% stretch) ->
 *      railgun magnetic slam-lock with full-arena shake, anamorphic flare & triple shockwave!
 *   2. "cascade-lock" (破境逐层压合):
 *      Shatters straight out of Full-Art flash into wide 3D exploded plates ->
 *      each layer slams shut sequentially (far -> mid -> near -> chrome -> glass)
 *      with escalating micro-shakes culminating in a final seal supernova!
 * ============================================================================ */

export type ParallaxRevealMode = "materialize" | "cascade-lock";

export type RevealBeatId =
  | "cage"
  | "far"
  | "mid"
  | "near"
  | "hold"
  | "lock"
  | "settled";

export interface RevealPlanePose {
  tx: number;
  ty: number;
  tz: number;
  scale: number;
  opacity: number;
  blurPx: number;
  /** 0..1 highlight glow along the plane glass edge during entrance / lock */
  edgeGlow: number;
}

export interface RevealBeatInfo {
  id: RevealBeatId;
  labelZh: string;
  labelEn: string;
  index: number;
}

export interface ParallaxRevealFrame {
  progress: number;
  mode: ParallaxRevealMode;
  beat: RevealBeatInfo;
  /** Whether the viewport must stay preserve-3d / overflow:visible */
  isExplodedSpace: boolean;
  /** True right as the card finishes sealing and can hand off to interactive tilt */
  isComplete: boolean;
  camera: {
    rotateX: number;
    rotateY: number;
    scale: number;
    recoilX: number;
    recoilY: number;
    /** Whole-arena impact tremor (px) on heavy layer slams & final magnetic lock */
    arenaShakeX: number;
    arenaShakeY: number;
  };
  /** 0..1 visibility of the glowing 3D wireframe blueprint cage */
  cageOpacity: number;
  /** 0..1 radial shockwave expansion progress (0 = hidden, >0..1 = expanding) */
  shockwave: number;
  /** 0..1 secondary micro-pulse intensity on layer arrivals / cascade locks */
  layerPulse: number;
  /** 0..1 incandescent diagonal specular flash across the sealed card */
  impactFlash: number;
  /** 0..1 blinding horizontal anamorphic lens flare shooting across the stage */
  anamorphicFlare: number;
  /** Multiplier added on top of baseline GLSL foil intensity (0..1.4) */
  foilOverdrive: number;
  /** 0..1 stage spotlight dimming (peaks to near-eclipse during tension wind-up) */
  stageDim: number;
  /** Virtual light coordinates (0..1) sweeping dynamically during reveal */
  lightPx: number;
  lightPy: number;
  planes: {
    far: RevealPlanePose;
    aura: RevealPlanePose;
    watermark: RevealPlanePose;
    mid: RevealPlanePose;
    innerFrame: RevealPlanePose;
    near: RevealPlanePose;
    chrome: RevealPlanePose;
    foil: RevealPlanePose;
  };
}

export const REVEAL_BEATS: readonly RevealBeatInfo[] = Object.freeze([
  { id: "cage", labelZh: "维度定锚", labelEn: "RIFT", index: 0 },
  { id: "far", labelZh: "远景贯入", labelEn: "Z-FAR", index: 1 },
  { id: "mid", labelZh: "主体重击", labelEn: "Z-MID", index: 2 },
  { id: "near", labelZh: "前景合围", labelEn: "Z-NEAR", index: 3 },
  { id: "hold", labelZh: "念压拉弓", labelEn: "CHARGE", index: 4 },
  { id: "lock", labelZh: "磁吸轰合", labelEn: "SLAM", index: 5 },
  { id: "settled", labelZh: "立体全幅", labelEn: "LIVE 3D", index: 6 },
]);

export function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function rangeProgress(p: number, start: number, end: number): number {
  if (end <= start) return p >= end ? 1 : 0;
  return clamp01((p - start) / (end - start));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeOutExpo(t: number): number {
  const c = clamp01(t);
  return c >= 1 ? 1 : 1 - Math.pow(2, -10 * c);
}

function easeOutBack(t: number, overshoot = 1.35): number {
  const c = clamp01(t) - 1;
  return 1 + (overshoot + 1) * c * c * c + overshoot * c * c;
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeInQuint(t: number): number {
  const c = clamp01(t);
  return c * c * c * c * c;
}

function pulseBell(p: number, center: number, halfWidth: number): number {
  const d = Math.abs(p - center) / halfWidth;
  if (d >= 1) return 0;
  return Math.cos(d * Math.PI * 0.5) ** 2;
}

interface PlaneStation {
  tx: number;
  ty: number;
  tz: number;
  enterDx: number;
  enterDy: number;
  enterDz: number;
  enterScale: number;
  enterBlur: number;
  start: number;
  end: number;
  sealedScale: number;
}

function computeMaterializePlane(
  p: number,
  st: PlaneStation,
  pullback: number,
  tremor: number,
  snapT: number,
  sealed: boolean,
): RevealPlanePose {
  const arriveRaw = rangeProgress(p, st.start, st.end);
  const arrivePos = easeOutBack(arriveRaw, 1.05);
  const arriveAlpha = easeOutCubic(rangeProgress(p, st.start, st.start + (st.end - st.start) * 0.34));
  const arriveBlur = 1 - easeOutExpo(rangeProgress(p, st.start, st.start + (st.end - st.start) * 0.68));

  // Dramatic +24% stretch pullback + high-frequency charge vibration right before slam-lock!
  const stretch = 1 + pullback * 0.24;
  const hoverTx = st.tx * stretch + tremor * (st.tz >= 0 ? 1 : -1);
  const hoverTy = st.ty * stretch + tremor * 0.6;
  const hoverTz = st.tz * stretch;

  const curTx = lerp(st.tx + st.enterDx, hoverTx, arrivePos);
  const curTy = lerp(st.ty + st.enterDy, hoverTy, arrivePos);
  const curTz = lerp(st.tz + st.enterDz, hoverTz, arrivePos);
  const curScale = lerp(st.enterScale, 1, easeOutExpo(arriveRaw));

  // Railgun quintic magnetic slam inward to (0, 0, 0)
  const lockEase = easeInQuint(snapT);
  const tx = sealed ? 0 : lerp(curTx, 0, lockEase);
  const ty = sealed ? 0 : lerp(curTy, 0, lockEase);
  const tz = sealed ? 0 : lerp(curTz, 0, lockEase);
  const scale = sealed ? st.sealedScale : lerp(curScale, st.sealedScale, lockEase);

  const arrivalFlash = pulseBell(p, st.end - 0.015, 0.05);
  const lockFlash = pulseBell(p, 0.815, 0.055);
  const edgeGlow = Math.min(1, arrivalFlash * 0.95 + lockFlash + pullback * 0.65);

  return {
    tx,
    ty,
    tz,
    scale,
    opacity: arriveAlpha,
    blurPx: sealed ? 0 : st.enterBlur * arriveBlur,
    edgeGlow,
  };
}

function evaluateMaterialize(
  p: number,
  sealedScales: { far: number; mid: number; near: number },
): ParallaxRevealFrame {
  // Intense eclipse charge pullback (0.655 -> 0.745), then railgun slam-lock (0.745 -> 0.815)
  const pullRise = easeInOutCubic(rangeProgress(p, 0.655, 0.745));
  const pullDrop = 1 - easeInQuint(rangeProgress(p, 0.745, 0.785));
  const pullback = pullRise * pullDrop;
  const tremor = pullback * Math.sin(p * 340) * 2.6;

  const snapT = rangeProgress(p, 0.745, 0.815);
  const sealed = p >= 0.815;

  const stations: Record<keyof ParallaxRevealFrame["planes"], PlaneStation> = {
    far: {
      tx: -52,
      ty: 18,
      tz: -146,
      enterDx: -120,
      enterDy: 42,
      enterDz: -340,
      enterScale: 1.34,
      enterBlur: 7,
      start: 0.06,
      end: 0.23,
      sealedScale: sealedScales.far,
    },
    aura: {
      tx: -30,
      ty: 10,
      tz: -82,
      enterDx: -55,
      enterDy: 20,
      enterDz: -190,
      enterScale: 1.24,
      enterBlur: 8,
      start: 0.14,
      end: 0.29,
      sealedScale: 1.08,
    },
    watermark: {
      tx: -16,
      ty: 5,
      tz: -42,
      enterDx: -72,
      enterDy: 0,
      enterDz: -110,
      enterScale: 1.28,
      enterBlur: 4,
      start: 0.18,
      end: 0.33,
      sealedScale: 1.0,
    },
    mid: {
      tx: 0,
      ty: 0,
      tz: 6,
      enterDx: 64,
      enterDy: -44,
      enterDz: 410,
      enterScale: 1.62,
      enterBlur: 9,
      start: 0.24,
      end: 0.43,
      sealedScale: sealedScales.mid,
    },
    innerFrame: {
      tx: 18,
      ty: -6,
      tz: 72,
      enterDx: 52,
      enterDy: -18,
      enterDz: 280,
      enterScale: 1.34,
      enterBlur: 3,
      start: 0.39,
      end: 0.54,
      sealedScale: 1.0,
    },
    near: {
      tx: 34,
      ty: -12,
      tz: 132,
      enterDx: 112,
      enterDy: -48,
      enterDz: 460,
      enterScale: 1.68,
      enterBlur: 8,
      start: 0.42,
      end: 0.60,
      sealedScale: sealedScales.near,
    },
    chrome: {
      tx: 50,
      ty: -17,
      tz: 186,
      enterDx: 82,
      enterDy: -34,
      enterDz: 340,
      enterScale: 1.36,
      enterBlur: 3,
      start: 0.50,
      end: 0.64,
      sealedScale: 1.0,
    },
    foil: {
      tx: 66,
      ty: -23,
      tz: 238,
      enterDx: 100,
      enterDy: -38,
      enterDz: 360,
      enterScale: 1.32,
      enterBlur: 3,
      start: 0.54,
      end: 0.67,
      sealedScale: 1.0,
    },
  };

  const planes = {
    far: computeMaterializePlane(p, stations.far, pullback, tremor, snapT, sealed),
    aura: computeMaterializePlane(p, stations.aura, pullback, tremor, snapT, sealed),
    watermark: computeMaterializePlane(p, stations.watermark, pullback, tremor, snapT, sealed),
    mid: computeMaterializePlane(p, stations.mid, pullback, tremor, snapT, sealed),
    innerFrame: computeMaterializePlane(p, stations.innerFrame, pullback, tremor, snapT, sealed),
    near: computeMaterializePlane(p, stations.near, pullback, tremor, snapT, sealed),
    chrome: computeMaterializePlane(p, stations.chrome, pullback, tremor, snapT, sealed),
    foil: computeMaterializePlane(p, stations.foil, pullback, tremor, snapT, sealed),
  };

  // Sweeping high-drama camera orbit -> anticipation pullback -> railgun whip + heavy overshoot!
  let rotateY = -56;
  let rotateX = 22;
  let scale = 0.74;
  let recoilX = 0;
  let recoilY = 0;
  let arenaShakeX = 0;
  let arenaShakeY = 0;

  if (p < 0.655) {
    const t = easeInOutCubic(rangeProgress(p, 0, 0.655));
    rotateY = lerp(-56, -34, t);
    rotateX = lerp(22, 13, t);
    scale = lerp(0.74, 0.85, t);
  } else if (p < 0.745) {
    // Wind-up bowstring tension pull!
    const t = easeInOutCubic(rangeProgress(p, 0.655, 0.745));
    rotateY = lerp(-34, -44, t);
    rotateX = lerp(13, 18.5, t);
    scale = lerp(0.85, 0.79, t);
  } else if (p < 0.822) {
    // Railgun whip straight to +10deg overshoot and 1.11 punch scale!
    const t = easeInQuint(rangeProgress(p, 0.745, 0.822));
    rotateY = lerp(-44, 10.5, t);
    rotateX = lerp(18.5, -5.5, t);
    scale = lerp(0.79, 1.11, t);
  } else {
    // Elastic settle back to hero 0deg, 1.0
    const t = easeOutBack(rangeProgress(p, 0.822, 0.98), 0.85);
    rotateY = lerp(10.5, 0, t);
    rotateX = lerp(-5.5, 0, t);
    scale = lerp(1.11, 1.0, easeOutCubic(rangeProgress(p, 0.822, 0.96)));
  }

  // Heavy per-layer landing kicks (z-mid slams at 0.42, z-near slams at 0.59)
  const midHit = pulseBell(p, 0.425, 0.036);
  const nearHit = pulseBell(p, 0.595, 0.038);
  if (midHit > 0.01) {
    arenaShakeX += Math.sin(p * 290) * 4.2 * midHit;
    arenaShakeY += Math.cos(p * 240) * 3.6 * midHit;
    recoilY += 5.5 * midHit;
  }
  if (nearHit > 0.01) {
    arenaShakeX += Math.sin(p * 310) * 5.2 * nearHit;
    arenaShakeY += Math.cos(p * 260) * 4.4 * nearHit;
    recoilY += 6.5 * nearHit;
  }

  // Cataclysmic magnetic lock-in screen shake & card punch recoil (p = 0.812..0.925)
  if (p >= 0.812 && p <= 0.93) {
    const it = rangeProgress(p, 0.812, 0.93);
    const decay = (1 - it) * (1 - it);
    recoilX += Math.sin(it * Math.PI * 7.5) * 6.5 * decay;
    recoilY += Math.cos(it * Math.PI * 6.5) * 5.5 * decay;
    arenaShakeX += Math.sin(it * Math.PI * 9.0) * 10.5 * decay;
    arenaShakeY += Math.cos(it * Math.PI * 8.0) * 8.5 * decay;
  }

  const cageIn = easeOutCubic(rangeProgress(p, 0.0, 0.07));
  const cageOut = 1 - easeInQuint(rangeProgress(p, 0.67, 0.80));
  const cageOpacity = clamp01(cageIn * cageOut);

  const shockwave = p >= 0.812 ? easeOutCubic(rangeProgress(p, 0.812, 0.99)) : 0;
  const impactFlash = Math.min(1, pulseBell(p, 0.822, 0.072) * 1.15 + midHit * 0.25 + nearHit * 0.32);
  const anamorphicFlare = Math.min(
    1,
    pulseBell(p, 0.822, 0.085) * 1.2 + nearHit * 0.48 + midHit * 0.36,
  );

  const layerPulse = Math.max(
    pulseBell(p, 0.225, 0.04) * 0.65,
    midHit * 0.92,
    nearHit * 0.98,
  );

  const foilOverdrive = clamp01(
    impactFlash * 1.35 + pulseBell(p, 0.67, 0.08) * 0.55 + pullback * 0.55,
  );

  // Near-eclipse stage darkening during tension wind-up so the lock flash BLINDS cleanly!
  const stageDim =
    p < 0.655
      ? lerp(0.92, 0.8, rangeProgress(p, 0.0, 0.655))
      : p < 0.815
        ? lerp(0.8, 0.97, rangeProgress(p, 0.655, 0.76))
        : lerp(0.94, 0.14, easeOutCubic(rangeProgress(p, 0.815, 0.99)));

  const lightSweep = easeOutCubic(rangeProgress(p, 0.76, 0.96));
  const lightPx = p < 0.76 ? 0.2 + p * 0.48 : lerp(0.1, 0.9, lightSweep);
  const lightPy = p < 0.76 ? 0.28 + Math.sin(p * 6.8) * 0.16 : lerp(0.18, 0.78, lightSweep);

  let beat = REVEAL_BEATS[6];
  if (p < 0.08) beat = REVEAL_BEATS[0];
  else if (p < 0.24) beat = REVEAL_BEATS[1];
  else if (p < 0.43) beat = REVEAL_BEATS[2];
  else if (p < 0.655) beat = REVEAL_BEATS[3];
  else if (p < 0.745) beat = REVEAL_BEATS[4];
  else if (p < 0.94) beat = REVEAL_BEATS[5];

  return {
    progress: p,
    mode: "materialize",
    beat,
    isExplodedSpace: !sealed,
    isComplete: p >= 0.998,
    camera: { rotateX, rotateY, scale, recoilX, recoilY, arenaShakeX, arenaShakeY },
    cageOpacity,
    shockwave,
    layerPulse,
    impactFlash,
    anamorphicFlare,
    foilOverdrive,
    stageDim,
    lightPx,
    lightPy,
    planes,
  };
}

/**
 * Mode 2: "cascade-lock" (破境逐层压合)
 * Shatters outward directly from the Full-Art flash into wide 3D suspended plates,
 * then slams each layer down in escalating rhythmic succession!
 */
function evaluateCascadeLock(
  p: number,
  sealedScales: { far: number; mid: number; near: number },
): ParallaxRevealFrame {
  const explodeOut = easeOutBack(rangeProgress(p, 0.03, 0.22), 1.25);
  const sealed = p >= 0.84;

  function cascadePlane(
    txMax: number,
    tyMax: number,
    tzMax: number,
    lockStart: number,
    lockEnd: number,
    sealedScale: number,
  ): RevealPlanePose {
    const lockT = easeInQuint(rangeProgress(p, lockStart, lockEnd));
    const spread = explodeOut * (1 - lockT);
    const alpha = easeOutCubic(rangeProgress(p, 0.01, 0.11));
    const locked = p >= lockEnd;
    return {
      tx: locked ? 0 : txMax * spread,
      ty: locked ? 0 : tyMax * spread,
      tz: sealed || locked ? 0 : tzMax * spread,
      scale: locked ? sealedScale : lerp(1, sealedScale, lockT),
      opacity: alpha,
      blurPx: 0,
      edgeGlow: Math.min(1, pulseBell(p, lockEnd, 0.055) + pulseBell(p, 0.84, 0.055) * 0.9),
    };
  }

  const planes = {
    far: cascadePlane(-56, 18, -154, 0.26, 0.40, sealedScales.far),
    aura: cascadePlane(-32, 10, -86, 0.32, 0.46, 1.08),
    watermark: cascadePlane(-16, 5, -42, 0.36, 0.48, 1.0),
    mid: cascadePlane(0, 0, 12, 0.44, 0.57, sealedScales.mid),
    innerFrame: cascadePlane(20, -7, 76, 0.55, 0.67, 1.0),
    near: cascadePlane(38, -13, 140, 0.58, 0.70, sealedScales.near),
    chrome: cascadePlane(54, -19, 198, 0.68, 0.79, 1.0),
    foil: cascadePlane(70, -24, 250, 0.74, 0.84, 1.0),
  };

  let rotateY = 0;
  let rotateX = 0;
  let scale = 1;
  if (p < 0.22) {
    const t = easeOutExpo(rangeProgress(p, 0.0, 0.22));
    rotateY = lerp(-165, -48, t);
    rotateX = lerp(6, 20, t);
    scale = lerp(0.72, 0.84, t);
  } else if (p < 0.84) {
    const t = easeInOutCubic(rangeProgress(p, 0.22, 0.84));
    rotateY = lerp(-48, 8.5, t);
    rotateX = lerp(20, -4.5, t);
    scale = lerp(0.84, 1.09, t);
  } else {
    const t = easeOutBack(rangeProgress(p, 0.84, 0.98), 0.8);
    rotateY = lerp(8.5, 0, t);
    rotateX = lerp(-4.5, 0, t);
    scale = lerp(1.09, 1.0, easeOutCubic(rangeProgress(p, 0.84, 0.96)));
  }

  const hit1 = pulseBell(p, 0.40, 0.032);
  const hit2 = pulseBell(p, 0.57, 0.036);
  const hit3 = pulseBell(p, 0.70, 0.038);
  const hit4 = pulseBell(p, 0.84, 0.052);
  const recoilX = (hit1 * 2.2 - hit2 * 3.4 + hit3 * 4.4 - hit4 * 6.8) * Math.sin(p * 140);
  const recoilY = hit1 * 2.6 + hit2 * 3.8 + hit3 * 4.8 + hit4 * 6.5;
  const arenaShakeX = (hit1 * 3.2 + hit2 * 4.6 + hit3 * 6.0 + hit4 * 10.5) * Math.sin(p * 260);
  const arenaShakeY = (hit1 * 2.6 + hit2 * 3.8 + hit3 * 4.8 + hit4 * 8.5) * Math.cos(p * 220);

  const shockwave = p >= 0.835 ? easeOutCubic(rangeProgress(p, 0.835, 0.99)) : 0;
  const impactFlash = Math.min(1, hit4 * 1.15 + hit3 * 0.42 + hit2 * 0.34);
  const anamorphicFlare = Math.min(1, hit4 * 1.2 + hit3 * 0.55 + hit2 * 0.4);
  const layerPulse = Math.max(hit1 * 0.72, hit2 * 0.86, hit3 * 0.95);
  const foilOverdrive = clamp01(hit4 * 1.3 + hit3 * 0.55 + hit2 * 0.38);
  const stageDim = p < 0.84 ? 0.84 : lerp(0.92, 0.14, easeOutCubic(rangeProgress(p, 0.84, 0.99)));

  const lightSweep = easeOutCubic(rangeProgress(p, 0.68, 0.96));
  const lightPx = p < 0.68 ? 0.2 + p * 0.5 : lerp(0.12, 0.88, lightSweep);
  const lightPy = p < 0.68 ? 0.35 : lerp(0.2, 0.76, lightSweep);

  let beat = REVEAL_BEATS[6];
  if (p < 0.22) beat = REVEAL_BEATS[0];
  else if (p < 0.42) beat = REVEAL_BEATS[1];
  else if (p < 0.59) beat = REVEAL_BEATS[2];
  else if (p < 0.72) beat = REVEAL_BEATS[3];
  else if (p < 0.82) beat = REVEAL_BEATS[4];
  else if (p < 0.95) beat = REVEAL_BEATS[5];

  return {
    progress: p,
    mode: "cascade-lock",
    beat,
    isExplodedSpace: !sealed,
    isComplete: p >= 0.998,
    camera: { rotateX, rotateY, scale, recoilX, recoilY, arenaShakeX, arenaShakeY },
    cageOpacity: clamp01(pulseBell(p, 0.14, 0.12) * 0.85),
    shockwave,
    layerPulse,
    impactFlash,
    anamorphicFlare,
    foilOverdrive,
    stageDim,
    lightPx,
    lightPy,
    planes,
  };
}

export function evaluateParallaxReveal(
  rawProgress: number,
  mode: ParallaxRevealMode = "materialize",
  sealedScales: { far: number; mid: number; near: number } = { far: 1.18, mid: 1.07, near: 1.13 },
): ParallaxRevealFrame {
  const p = clamp01(rawProgress);
  if (mode === "cascade-lock") {
    return evaluateCascadeLock(p, sealedScales);
  }
  return evaluateMaterialize(p, sealedScales);
}
