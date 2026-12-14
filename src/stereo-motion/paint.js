import { clock, eye } from "./devices.js";
import { planet, pond, dictionary, crystal } from "./scenes.js";
import { coast, postcard, emerald } from "./vignettes.js";
import { dragon } from "./dragon.js";
import { trails } from "./trails.js";
import { wild } from "./wild.js";
import { curios } from "./curios.js";
import { relics } from "./relics.js";
import { spells } from "./spells.js";
import { parts } from "./parts.js";

export const scenes = {
  ...trails,
  ...wild,
  ...curios,
  ...relics,
  ...spells,
  "002": coast,
  "008": pond,
  "012": dictionary,
  "031": postcard,
  "036": clock,
  "051": dragon,
  "077": emerald,
  "080": crystal,
  "081": planet,
  1036: eye,
};

// Keep each animated plane inside the game's own transform, depth mask and
// drop shadow. The foil, frame, text and all reveal poses stay in the DOM.
export async function createPainter(root, id, signal) {
  const scene = scenes[id];
  const images = {};
  const planes = {};
  const decodes = [];
  for (const name of ["far", "mid", "near"]) {
    const wrapper = root.querySelector(".gip-plane-" + name);
    images[name] = wrapper.querySelector("img");
    planes[name] = wrapper.querySelector("canvas");
    decodes.push(images[name].decode());
  }
  for (const [key, svg] of Object.entries(parts[id] ?? {})) {
    const image = new Image();
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    images[key] = image;
    decodes.push(image.decode());
  }
  await Promise.all(decodes);
  if (signal.aborted) return;

  const width = Math.min(
    images.far.naturalWidth,
    768,
    Math.max(320, Math.round(root.clientWidth * Math.min(2, Math.max(1.5, devicePixelRatio)))),
  );
  const height = Math.round(width * 1.44);
  const contexts = {};
  for (const [name, canvas] of Object.entries(planes)) {
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: name !== "far" });
    if (!ctx) throw new Error("No 2D card canvas");
    ctx.setTransform(width / 250, 0, 0, height / 360, 0, 0);
    contexts[name] = ctx;
  }
  function plane(name, draw) {
    const ctx = contexts[name];
    if (name !== "far") ctx.clearRect(0, 0, 250, 360);
    ctx.save();
    draw(ctx);
    ctx.restore();
  }
  return (state) => scene(images, state, plane);
}
