import { waitForImageElement } from "./decode-image-element";
import { flushCardPrint } from "./card-print";
import { canvasToPngResult } from "./share-export";

export async function renderOpeningSharePng(stage, fan) {
  const { snapdom } = await import("@zumer/snapdom");
  // The card face already pins its fallback during reveal. Bound the wait
  // for unrelated page fonts so an offline request cannot hold sharing open.
  if (document.fonts?.status === "loading") {
    let timer;
    try {
      await Promise.race([document.fonts.ready, new Promise(resolve => { timer = setTimeout(resolve, 1200); })]);
    } finally {
      clearTimeout(timer);
    }
  }
  // A failed front should be retried, never silently exported as a blank card.
  const images = fan.querySelectorAll(".gi-card-front img, .gip-card-front img");
  await Promise.all(Array.from(images, image => waitForImageElement(image, { timeoutMs: 4000 })));
  if (fan.querySelector(".art-unavailable")) throw new Error("Missing card art");
  flushCardPrint();
  await new Promise(resolve => requestAnimationFrame(resolve));

  const bounds = fan.getBoundingClientRect();
  const stageBounds = stage.getBoundingClientRect();
  const background = stage.querySelector(".opening-bg-swirl");
  const padding = Math.round(Math.min(fan.firstElementChild.clientWidth * 0.27, 76));
  const left = Math.max(stageBounds.left, bounds.left - padding);
  const right = Math.min(stageBounds.right, bounds.right + padding);
  const top = Math.max(stageBounds.top, bounds.top - padding);
  const bottom = Math.min(stageBounds.bottom, bounds.bottom + padding);
  const scrollBounds = fan.closest(".opening-center").getBoundingClientRect();
  const wholeFanVisible = bounds.top >= scrollBounds.top && bounds.bottom <= scrollBounds.bottom;

  const options = {
    backgroundColor: getComputedStyle(stage).backgroundColor,
    dpr: 1,
    // Freeze only the clone. The player's live tilt and print scales stay intact.
    plugins: [{
      name: "opening-front",
      afterClone({ clone }) {
        for (const face of clone.querySelectorAll("[data-opening-face]")) {
          face.style.setProperty("transform", "none", "important");
          face.style.setProperty("transition", "none", "important");
        }
      },
    }],
    scale: Math.max(2, Math.min(6, 1080 / bounds.width)),
  };
  // Capture the table behind the cards when the whole row is visible. On a short
  // viewport, capture the row itself so the scroll container cannot cut off a card.
  const canvas = wholeFanVisible
    ? await snapdom.toCanvas(stage, {
        ...options,
        clip: {
          x: left + window.scrollX,
          y: top + window.scrollY,
          width: right - left,
          height: bottom - top,
        },
        exclude: (element) => (
          element !== background && !fan.contains(element) && !element.contains(fan)
        ),
      })
    : await snapdom.toCanvas(fan, { ...options, outerShadows: "subtree" });

  return canvasToPngResult(canvas);
}
