import { canvasToPngResult } from "./share-export";

export async function renderOpeningSharePng(stage, fan) {
  const { snapdom } = await import("@zumer/snapdom");
  await document.fonts.ready;
  await Promise.allSettled(
    Array.from(fan.querySelectorAll(".gi-card-front img"), (image) => image.decode()),
  );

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
