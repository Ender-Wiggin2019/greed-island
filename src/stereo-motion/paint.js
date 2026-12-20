import { clock, eye } from "./devices.js";
import { planet, pond, dictionary, crystal } from "./scenes.js";
import { coast, postcard, emerald } from "./vignettes.js";
import { dragon } from "./dragon.js";
import { trails } from "./trails.js";
import { wild } from "./wild.js";
import { curios } from "./curios.js";
import { relics } from "./relics.js";
import { spells } from "./spells.js";
import { springsTools } from "./springs-tools.js";
import { gadgetsEggs } from "./gadgets-eggs.js";
import { companionsShops } from "./companions-shops.js";
import { elixirsGems } from "./elixirs-gems.js";
import { relicsGear } from "./relics-gear.js";
import { parts } from "./parts.js";
import { waitForImageElement } from "../utils/decode-image-element.js";

const DESIGNATED_SCENES = {
  ...springsTools,
  ...gadgetsEggs,
  ...companionsShops,
  ...elixirsGems,
  ...relicsGear,
};

// BEGIN_NANO_BANANA_SCENE_IDS
const ACTIVE_DESIGNATED_IDS = ["003", "004", "006", "010", "011", "013", "014", "018", "019", "020", "021", "022", "023", "024", "025", "026", "027", "028", "029", "030", "032", "034", "037", "038", "039", "040", "041", "042", "043", "044", "045", "046", "047", "048", "049", "050", "052", "053", "054", "055", "056", "057", "058", "059", "060", "061", "062", "063", "064", "066", "067", "068", "069", "070", "071", "072", "073", "074", "075", "076", "078", "079", "082", "084", "086", "088", "089", "090", "091", "093", "095", "096", "097"];
// END_NANO_BANANA_SCENE_IDS

export const scenes = {
  ...trails,
  ...wild,
  ...curios,
  ...relics,
  ...spells,
  ...Object.fromEntries(ACTIVE_DESIGNATED_IDS.map((id) => [id, DESIGNATED_SCENES[id]])),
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
    decodes.push(waitForImageElement(images[name], { signal }));
  }
  for (const [key, svg] of Object.entries(parts[id] ?? {})) {
    const image = new Image();
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    images[key] = image;
    decodes.push(waitForImageElement(image, { signal }));
  }
  await Promise.all(decodes);
  if (signal.aborted) return;

  const dpr = typeof devicePixelRatio === "number" ? devicePixelRatio : 1.5;
  const clientW = root.clientWidth || 320;
  const compactTile = clientW > 0 && clientW <= 290;
  const targetWidth = compactTile
    ? Math.min(images.far.naturalWidth, 448, Math.max(280, Math.round(clientW * Math.min(1.5, Math.max(1, dpr)))))
    : Math.min(images.far.naturalWidth, 768, Math.max(320, Math.round(clientW * Math.min(2, Math.max(1.5, dpr)))));
  const targetHeight = Math.round(targetWidth * 1.44);
  const contexts = {};
  let allocated = false;

  function allocate() {
    if (allocated) return;
    for (const [name, canvas] of Object.entries(planes)) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = contexts[name] || canvas.getContext("2d", { alpha: name !== "far" });
      if (!ctx) throw new Error("No 2D card canvas");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = compactTile ? "medium" : "high";
      ctx.setTransform(targetWidth / 250, 0, 0, targetHeight / 360, 0, 0);
      contexts[name] = ctx;
    }
    allocated = true;
  }

  function release() {
    if (!allocated) return;
    for (const canvas of Object.values(planes)) {
      canvas.width = canvas.height = 0;
    }
    allocated = false;
  }

  allocate();

  function plane(name, draw) {
    const ctx = contexts[name];
    if (name !== "far") ctx.clearRect(0, 0, 250, 360);
    ctx.save();
    draw(ctx);
    ctx.restore();
  }
  const painter = (state) => {
    allocate();
    scene(images, state, plane);
  };
  painter.release = release;
  return painter;
}
