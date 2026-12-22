import { flushSync } from "react-dom";
import { getOpeningArtSize, prefersLightRendering } from "../src/utils/opening-render.js";
import { preloadOpeningAssets, releaseOpeningAssetRefs } from "../src/utils/opening-assets.js";
import { renderQuality } from "../src/utils/render-quality.js";
import { flushCardPrint, warmCardType } from "../src/utils/card-print.js";
import { inspectCardPrint } from "../src/utils/mobile-render-check.js";
import { environment, fontProbe, frameStats, webGLAvailable } from "./diagnostics.js";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const ready = img => img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0;
const now = () => performance.now();
const packs = ["relic", "spell", "rare"];
const imageName = url => url.split("/").pop().split("?")[0];
const faceSelector = ".hs-face-front img";
const photoSelector = "img.gi-normal-art, img.gi-full-art";

export function createRun(cards, frame, language, round) {
  const device = environment();
  // The same tier, and the same three switches, as src/components/Opening.jsx.
  const quality = renderQuality.status();
  const flatFan = quality.level === "low";
  const opening = { openingId: "debug-" + round, pack: {id: "rare"}, cards };
  return {
    opening, frame, language, round, device, art: getOpeningArtSize(opening),
    quality, flatFan, lightFan: quality.level !== "high", lightDevice: prefersLightRendering() || flatFan,
    packs: [], prints: [], failed: [], photos: [], probe: fontProbe(),
  };
}

function check(signal) {
  if (signal.aborted) throw new Error("Stopped");
}

async function waitUntil(test, ms, signal) {
  const start = now();
  do {
    check(signal);
    if (test()) return true;
    await delay(50);
  } while (now() - start < ms);
  check(signal);
  return false;
}

function sampleFlip(root, signal, frame) {
  const expected = frame === "illustrated" ? 6 : 3;
  const frames = [];
  let unready = 0;
  return new Promise(resolve => {
    let id, last, first;
    const finish = () => {
      clearTimeout(timer);
      cancelAnimationFrame(id);
      signal.removeEventListener("abort", finish);
      resolve({ frames: frameStats(frames), unreadyFrames: unready });
    };
    // Also finish on browsers which throttle rAF in power-saving mode.
    const timer = setTimeout(finish, 3200);
    signal.addEventListener("abort", finish, {once:true});
    const next = t => {
      if (last !== undefined) frames.push(t - last);
      if (first === undefined) first = t;
      last = t;
      const images = root.querySelectorAll(faceSelector);
      if (images.length < expected || !Array.from(images).every(ready)) unready++;
      if (t - first < 1850) id = requestAnimationFrame(next);
      else finish();
    };
    id = requestAnimationFrame(next);
  });
}

// Only transient sample cards are used. No purchase, game API, storage or
// telemetry initialization is involved in the diagnostic flow.
export async function runChecks(root, run, setStage, signal) {
  const show = stage => {
    check(signal);
    flushSync(() => setStage(stage));
  };
  try {
    warmCardType(run.opening.cards);
    for (const [index, pack] of packs.entries()) {
      const start = now();
      show({phase:"pack", pack, index});
      const current = () => root.querySelector('.packet-body-layer img[data-pack-art-id="' + pack + '"]');
      const loaded = await waitUntil(() => ready(current()) &&
        root.querySelector('.pack-stage[data-printed="true"]'), 3600, signal);
      const img = current();
      const ms = Math.round(now() - start);
      run.packs.push({id:pack, ms, width:loaded ? img.naturalWidth : 0,
        url:loaded ? img.currentSrc || img.src : ""});
      await delay(Math.max(150, 650 - ms));
    }
    show({phase:"preload", pack:"rare"});
    const preload = new AbortController();
    const stop = () => preload.abort();
    signal.addEventListener("abort", stop, {once:true});
    const start = now();
    const timer = setTimeout(() => { run.preloadTimeout = true; stop(); }, 7000);
    try {
      await preloadOpeningAssets(run.opening, {
        frame:run.frame, signal:preload.signal,
        onProgress({url, status}) {
          if (status === "error" && !preload.signal.aborted) run.failed.push(imageName(url));
        },
      });
    } catch (error) {
      if (!run.failed.length && !preload.signal.aborted) throw error;
      // Let the mounted elements attempt their regular fallback sizes.
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }
    run.preloadMs = Math.round(now() - start);
    show({phase:"deal"});
    await delay(320);
    run.backs = Array.from(root.querySelectorAll(".hs-face-back img")).filter(ready).length;
    if (!run.device.reduced) {
      show({phase:"flip"});
      Object.assign(run, await sampleFlip(root, signal, run.frame));
    }
    show({phase:"print"});
    await waitUntil(() => root.querySelectorAll(photoSelector).length === 3 &&
      Array.from(root.querySelectorAll(faceSelector)).every(ready), 2300, signal);
    await delay(180);
    check(signal);
    flushCardPrint();
    const roots = Array.from(root.querySelectorAll(".gi-card-root"));
    for (const [i, card] of run.opening.cards.entries()) {
      const face = roots[i];
      const print = inspectCardPrint(face);
      run.prints.push({...print, id:card.id});
      const img = face?.querySelector(photoSelector);
      const border = face?.querySelector("img.gi-normal-print, img.gi-full-border");
      run.photos.push({id:card.id, width:ready(img) ? img.naturalWidth : 0,
        border:run.frame === "ui" || !!ready(border)});
    }
    run.missing = run.photos.filter(p => !p.width || !p.border).length;
    run.gl = webGLAvailable();
  } finally {
    releaseOpeningAssetRefs(run.opening);
  }
}
