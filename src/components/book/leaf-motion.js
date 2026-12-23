/* The turn of one Book! leaf, as poses. A finger sets single poses; a turn that
 * runs by itself is the same poses handed to the browser as one animation.
 * t = 0 lies flat on the right, t = 1 is flipped over to the left. */

// cubic-bezier(1/3, 1, 2/3, 1) is exactly 1 - (1 - k)^3.
const EASE_OUT_CUBIC = "cubic-bezier(0.333333, 1, 0.666667, 1)";
const POSES = 14;

export const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** Style of every moving part. Opacity lives on the faces: on the leaf itself
 * it would flatten the 3D turn. */
export function leafPose(at) {
  const t = clamp01(at);
  // A touch of lift so the page bows towards the reader mid-turn.
  const lift = Math.sin(Math.PI * t);
  return {
    leaf: { transform: `rotateY(${(-180 * t).toFixed(2)}deg) translateZ(${(lift * 6).toFixed(2)}px)` },
    // The leaf dissolves as it lands on the far side (the battle page / off-screen).
    face: { opacity: clamp01(1 - (t - 0.62) / 0.38).toFixed(3) },
    curl: { opacity: ((t < 0.5 ? t : 1 - t) * 1.3).toFixed(3) },
    cast: { opacity: (lift * 0.85).toFixed(3) },
  };
}

/** [part, element] pairs; the leaf comes first. */
export function turningParts(leaf, cast) {
  if (!leaf) return [];
  const parts = [["leaf", leaf]];
  for (const face of leaf.children) {
    parts.push(["face", face]);
    if (face.lastElementChild) parts.push(["curl", face.lastElementChild]);
  }
  if (cast) parts.push(["cast", cast]);
  return parts;
}

export function flyLeaf(parts, from, to, duration) {
  const poses = Array.from({ length: POSES + 1 }, (_, i) => leafPose(from + ((to - from) * i) / POSES));
  return parts.map(([part, el]) =>
    el.animate(poses.map((pose) => pose[part]), { duration, easing: EASE_OUT_CUBIC, fill: "both" }));
}
