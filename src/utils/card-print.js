// Only the printed panels use this coordinate system. The art, foil, back and
// flip keep their actual sizes. Measurements therefore survive a 3D rotation.
export const PRINT_WIDTH = 640;
const UNIT = PRINT_WIDTH / 100;
const layouts = new Map();
const mounted = new Map();
const pending = new Set();
const fontChanges = new Set();
let observer;
let scheduled = false;

export function printSizes(card, full) {
  const length = Array.from(card.description || "").reduce(
    (n, char) => n + (char.codePointAt(0) > 255 ? 1 : 0.54), 0);
  const name = Math.min(5.5, Math.max(2.6,
    (card.language === "en" ? 103 : 74) / Math.max(1, card.name?.length || 0)));
  return {
    name: UNIT * (full ? Math.max(4.4, Math.min(7, name * 1.4)) : name),
    body: UNIT * Math.min(4.2, Math.max(2.8, Math.sqrt(0.2 / Math.max(1, length)) * 100)),
  };
}

function face(language) {
  return language === "en" ? '24px "GI Numeral"' : '24px "GI Display"';
}

export function warmCardType(cards) {
  if (!globalThis.document?.fonts?.load || !cards.length) return;
  const names = cards.map(card => card.name || "").join("");
  if (names) void document.fonts.load(face(cards[0].language), names).catch(() => {});
}

function updateScale(root, width) {
  if (!width || !mounted.has(root)) return;
  const data = mounted.get(root);
  if (Math.abs(data.width - width) < 0.01) return;
  data.width = width;
  root.style.setProperty("--print-scale", String(width / PRINT_WIDTH));
  if (!data.ready) schedule(root);
}

function resizeAll() {
  const sizes = [...mounted.keys()].map(root => [root, root.clientWidth]);
  for (const [root, width] of sizes) updateScale(root, width);
}

function schedule(root) {
  pending.add(root);
  if (scheduled) return;
  scheduled = true;
  // Batch sibling cards from a React commit before the browser paints.
  Promise.resolve().then(flushCardPrint);
}

// WebKit can report a loaded subset before it has invalidated fallback
// metrics. Switch the whole batch together on the next rendering frame.
function finishFontChange() {
  for (const root of fontChanges) {
    const data = mounted.get(root);
    if (!data) continue;
    data.useSystem = false;
    schedule(root);
  }
  fontChanges.clear();
}

export function observeCardPrint(root, card, full, compact, frame, freeze) {
  const sizes = printSizes(card, full);
  const key = JSON.stringify([frame, full, compact, card.language, card.name, card.number,
    card.rank, card.type, card.en, full ? "" : card.description]);
  const font = face(card.language);
  // WebKit may return true from check() while the font set is still loading.
  const useSystem = Boolean(document.fonts?.load && (document.fonts.status === "loading" ||
    !document.fonts.check?.(font, card.name || " ")));
  const data = { key, sizes, full, width: 0, ready: false, useSystem };
  mounted.set(root, data);
  if (useSystem && document.fonts?.load) {
    // A revealed card must not re-wrap mid-flip if a subset arrives late.
    document.fonts.load(font, card.name || " ").then(() => document.fonts.ready).then(() => {
      if (!freeze && mounted.get(root) === data) {
        if (!fontChanges.size) requestAnimationFrame(finishFontChange);
        fontChanges.add(root);
      }
    }).catch(() => {});
  }
  if (typeof ResizeObserver === "function") {
    observer ??= new ResizeObserver(entries => {
      for (const entry of entries) {
        const box = entry.contentBoxSize;
        updateScale(entry.target, (box?.[0] ?? box)?.inlineSize ?? entry.contentRect.width);
      }
    });
    observer.observe(root);
  } else if (mounted.size === 1) {
    window.addEventListener("resize", resizeAll);
    document.addEventListener("visibilitychange", resizeAll);
  }
  schedule(root);
  return () => {
    observer?.unobserve(root);
    pending.delete(root);
    fontChanges.delete(root);
    mounted.delete(root);
    if (!mounted.size && !observer) {
      window.removeEventListener("resize", resizeAll);
      document.removeEventListener("visibilitychange", resizeAll);
    }
  };
}

// Some mobile engines expose the inflated size, others expose only the
// authored value. Always check line boxes as well, without reading transforms.
export function correctPrintSize(target, actual) {
  return actual > target * 1.02 ? target * target / actual : target;
}

function apply(root, fit) {
  root.style.setProperty("--print-name", fit.name + "px");
  root.style.setProperty("--print-body", fit.body + "px");
  root.style.setProperty("--print-unit", fit.unit + "px");
  if (fit.lines) root.style.setProperty("--print-lines", String(fit.lines));
  else root.style.removeProperty("--print-lines");
  root.toggleAttribute("data-trim-body", Boolean(fit.lines));
  root.toggleAttribute("data-trim-name", Boolean(fit.trimName));
}

function measure({ name, body, full }) {
  const line = parseFloat(getComputedStyle(name).lineHeight);
  const maxHeight = full ? line * 2 : Math.min(line * 2, name.parentElement.clientHeight - 8);
  const nameOver = name.offsetHeight > maxHeight + 1 || name.scrollWidth > name.clientWidth + 1;
  const bodyOver = body && (body.scrollHeight > body.clientHeight + 1 || body.scrollWidth > body.clientWidth + 1);
  return { nameOver, bodyOver };
}

function fitPanels(panels) {
  // Read the whole batch before any writes. All widths share this layout.
  const changes = [];
  for (const panel of panels) {
    const { root, name, body, full, fit } = panel;
    const number = root.querySelector(full ? ".gi-full-num" : ".gi-c-num");
    const unit = correctPrintSize(UNIT, parseFloat(getComputedStyle(number).fontSize) / (full ? 4.8 : 5));
    const n = correctPrintSize(fit.name, parseFloat(getComputedStyle(name).fontSize));
    const d = body ? correctPrintSize(fit.body, parseFloat(getComputedStyle(body).fontSize)) : fit.body;
    if (unit !== UNIT || n !== fit.name || d !== fit.body) {
      Object.assign(fit, { unit, name: n, body: d });
      changes.push(panel);
    }
  }
  for (const { root, fit } of changes) apply(root, fit);
  let remaining = panels;
  for (let round = 0; remaining.length; round++) {
    const next = [];
    for (const panel of remaining) {
      const { nameOver, bodyOver } = measure(panel);
      if (!nameOver && !bodyOver) continue;
      const { fit, body } = panel;
      if (round === 4) {
        fit.trimName = nameOver;
        if (bodyOver) fit.lines = Math.max(1, Math.floor(body.clientHeight / parseFloat(getComputedStyle(body).lineHeight)));
      } else {
        if (nameOver) fit.name = Math.max(2.6 * fit.unit, fit.name * 0.95);
        if (bodyOver) fit.body = Math.max(2.8 * fit.unit, fit.body * 0.95);
      }
      next.push(panel);
    }
    for (const { root, fit } of next) apply(root, fit);
    if (round === 4) break;
    remaining = next;
  }
}

export function flushCardPrint() {
  scheduled = false;
  if (!pending.size) return;
  const group = [...pending].map(root => {
    const data = mounted.get(root);
    const width = root.clientWidth && (parseFloat(getComputedStyle(root).width) || root.clientWidth);
    const label = root.querySelector(data.full ? ".gi-full-num" : ".gi-c-num");
    const style = getComputedStyle(label);
    const adjustment = style.textSizeAdjust || style.webkitTextSizeAdjust || "";
    return { root, data, width, adjustment };
  });
  pending.clear();
  const panels = [];
  for (const { root, data, width, adjustment } of group) {
    if (!data || !width) continue;
    const { full, sizes, useSystem } = data;
    data.width = width;
    data.ready = true;
    root.style.setProperty("--print-scale", String(width / PRINT_WIDTH));
    root.toggleAttribute("data-print-system", useSystem);
    const key = data.key + Number(useSystem) + adjustment;
    const saved = layouts.get(key);
    const fit = saved ?? { ...sizes, unit: UNIT };
    apply(root, fit);
    if (!saved) panels.push({ root, full, fit, key,
      name: root.querySelector(full ? ".gi-full-name" : ".gi-name-lines"),
      body: full ? null : root.querySelector(".gi-effect-desc") });
  }
  fitPanels(panels);
  for (const { key, fit } of panels) {
    layouts.set(key, fit);
    if (layouts.size > 512) layouts.delete(layouts.keys().next().value);
  }
}
