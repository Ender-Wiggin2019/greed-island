import { startFlow } from "../nen-flow/flow.js";

// Each strike is a separate packet of aura. A quick second press adds another
// trail without erasing the first. Sample geometry at contact and animate in
// musical time, so pausing also holds the energy where the player left it.
export function sendAura(trails, root, key, beat) {
  const path = startFlow(root, key, beat);
  if (!path) return trails;
  path.control.x += trails.length ? -24 : 12;
  return [...trails, path].slice(-3);
}
function point(path, t) {
  const u = 1 - t;
  const a = u * u,
    b = 2 * u * t,
    c = t * t;
  return [
    a * path.origin.x + b * path.control.x + c * path.goal.x,
    a * path.origin.y + b * path.control.y + c * path.goal.y,
  ];
}
function paint(path, age) {
  const { ctx, colour, light } = path;
  const progress = Math.min(1, age / 0.44);
  const head = 1 - (1 - progress) ** 1.65;
  const fade = Math.min(1, Math.max(0, (0.68 - age) / 0.25));
  ctx.lineCap = "round";
  // The brighter core tapers at its trailing end.
  for (let strand = 0; strand < 3; strand++) {
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const t = Math.max(0, head - (1 - i / 16) * 0.34 * fade);
      const [x, y] = point(path, t);
      const offset = strand === 1 ? Math.sin(t * Math.PI * 3) * 8 : 0;
      ctx.lineTo(x + offset, y);
    }
    ctx.globalAlpha = fade * [0.32, 0.83, 0.97][strand];
    ctx.strokeStyle = strand === 2 ? light : colour;
    ctx.lineWidth = [12, 3, 3][strand];
    ctx.stroke();
  }
  const [x, y] = point(path, head);
  const radius = age < 0.44 ? 7 : 7 + (age - 0.44) * 160;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3;
  ctx.globalAlpha = fade;
  ctx.stroke();
  if (age < 0.44) {
    ctx.fillStyle = light;
    ctx.fill();
  }
}
export function paintAura(trails, at) {
  if (!trails.length) return trails;
  const { ctx, width, height } = trails[0];
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  for (const path of trails) paint(path, Math.max(0, at - path.at));
  ctx.restore();
  return trails.filter((path) => at - path.at < 0.68);
}
