import { renderQualityLabel } from "../src/utils/render-quality.js";

// Only whitelist browser/version tokens. An embedded browser's complete UA
// can include unrelated identifiers and must not go into a shared report.
export function browserLabel(ua) {
  const app = /(?:HuaweiBrowser|HMSCoreBrowser|HONORBrowser|HeyTapBrowser|VivoBrowser|MiuiBrowser|SamsungBrowser|MicroMessenger|UCBrowser|Quark|MQQBrowser|EdgA?|CriOS|FxiOS|Firefox|OPR)\/[\d.]+/i.exec(ua)?.[0];
  const ark = /ArkWeb\/([\d.]+)/i.exec(ua)?.[1];
  const chrome = /Chrome\/(\d+)/i.exec(ua)?.[1];
  const safari = /Version\/([\d.]+).*Safari/i.exec(ua)?.[1];
  const webkit = /AppleWebKit\/([\d.]+)/i.exec(ua)?.[1];
  const os = /(Android|HarmonyOS|OpenHarmony|(?:CPU )?(?:iPhone )?OS|Windows NT|Mac OS X)[ /]([\d_.]+)/i.exec(ua);
  const brand = app?.replace(/HuaweiBrowser/i, "华为浏览器").replace(/MicroMessenger/i, "微信").replace("/", " ");
  const engine = ark ? "ArkWeb " + ark : chrome ? (brand ? "Chromium " : "Chrome ") + chrome : safari ? "Safari " + safari : !brand && webkit ? "WebKit " + webkit : "";
  const system = os && (os[1].replace(/^(?:CPU )?(?:iPhone )?OS$/i, "iOS") + " " + os[2].replace(/_/g, "."));
  return [brand, engine, system].filter(Boolean).join(" · ") || "浏览器版本未知";
}

export function environment() {
  const supports = (key, value) => !!window.CSS?.supports?.(key, value);
  const reduced = !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const features = {
    "3D 翻转": supports("transform-style", "preserve-3d"),
    "背面隐藏": supports("backface-visibility", "hidden") || supports("-webkit-backface-visibility", "hidden"),
    "图片遮罩": supports("mask-image", "none") || supports("-webkit-mask-image", "none"),
    "卡面比例": supports("aspect-ratio", "2 / 3"),
    "容器单位": supports("width", "1cqi"),
    "尺寸监听": typeof ResizeObserver === "function",
    "图片解码接口": typeof Image.prototype.decode === "function",
    "字体接口": !!document.fonts?.load,
  };
  // Missing ones have a fallback in the styles: worth knowing, not a fault.
  const fallbacks = [
    !supports("height", "1dvh") && "动态视口高度",
    !supports("color", "color-mix(in srgb, red, red)") && "颜色混合",
    !supports("color", "light-dark(red, red)") && "明暗双色",
  ].filter(Boolean);
  return {
    browser: browserLabel(navigator.userAgent),
    width: innerWidth, height: innerHeight, dpr: Math.round(devicePixelRatio * 100) / 100,
    zoom: Math.round((window.visualViewport?.scale || 1) * 100),
    cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory,
    network: navigator.connection?.effectiveType, saveData: !!navigator.connection?.saveData,
    sw: !!navigator.serviceWorker?.controller, reduced, features, fallbacks,
  };
}

/** One line for a renderQuality.status(). */
export function qualityText({ preference, level, device, lowered }) {
  const name = renderQualityLabel;
  if (preference !== "auto") return "手动 " + name(preference);
  return "自动 → " + name(level) + "（本机起始 " + name(device) + (lowered ? "，因" + (lowered.reason.endsWith("-lost") ? "绘图环境丢失" : "掉帧") +
    "降档" + (lowered.p95 ? "，P95 " + lowered.p95 + " ms" : "") : "") + "）";
}

// Compare the same glyph run with a large reference on the same device.
// This catches minimum font sizes even if computedStyle reports the CSS value.
export function fontProbe() {
  const sizes = [6, 10, 16, 32];
  const container = document.createElement("div");
  container.style.cssText = "position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;white-space:nowrap";
  for (const size of sizes) {
    const span = document.createElement("span");
    span.style.cssText = "display:inline-block;font:" + size + "px/1 monospace;letter-spacing:0";
    span.textContent = "00000000000000000000";
    container.appendChild(span);
  }
  document.body.appendChild(container);
  const widths = Array.from(container.children, s => s.getBoundingClientRect().width);
  container.remove();
  return sizes.slice(0, 3).map((css, index) => ({
    css, actual: widths[3] > 0 ? Math.round(320 * widths[index] / widths[3]) / 10 : null,
  }));
}

// Probe after sampling to avoid warming the GPU or affecting flip timing.
// No vendor, renderer, device identifier or pixel data is collected.
export function webGLAvailable() {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const gl = canvas.getContext("webgl", { antialias:false, depth:false });
    if (!gl) return false;
    const available = !gl.isContextLost();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return available;
  } catch {
    return false;
  }
}

export function frameStats(gaps) {
  if (!gaps.length) return null;
  const sorted = gaps.slice().sort((a, b) => a - b);
  const bars = Array.from({ length: Math.min(40, gaps.length) }, () => 0);
  gaps.forEach((gap, i) => {
    const index = Math.floor(i * bars.length / gaps.length);
    bars[index] = Math.max(bars[index], gap);
  });
  return {
    bars, samples: gaps.length,
    slow: gaps.filter(g => g >= 50).length,
    p95: Math.round(sorted[Math.ceil(sorted.length * 0.95) - 1]),
    max: Math.round(sorted[sorted.length - 1]),
  };
}

export function findings(result) {
  if (result.interrupted) return [result.interrupted];
  const notes = [];
  if (result.packs.some(p => !p.width)) notes.push("卡包未就绪");
  else if (result.packs.some(p => p.width < 640)) notes.push("卡包使用备用图");
  if (result.failed.length || result.missing || result.backs < 3) notes.push("图片加载异常");
  if (result.gl === false) notes.push("WebGL 不可用");
  if (result.device.features && Object.values(result.device.features).includes(false)) notes.push("部分浏览器能力缺失");
  if (result.preloadTimeout) notes.push("图片预载超时");
  if (result.prints.some(p => !p.ok)) notes.push("文字或卡框越界");
  if (result.probe.some(p => p.actual != null && p.actual > p.css * 1.12)) notes.push("小字可能被放大");
  if (result.frames?.p95 >= 50 || result.frames?.max >= 100) notes.push("翻牌有长帧");
  if (result.unreadyFrames) notes.push("翻牌中图片未就绪");
  if (!result.frames && !result.device.reduced) notes.push("未取得翻牌采样");
  return notes;
}

export const noIssue = "未见异常";
export function toggleObservation(previous, item) {
  if (previous.includes(item)) return previous.filter(x => x !== item);
  return item === noIssue ? [item] : [...previous.filter(x => x !== noIssue), item];
}
