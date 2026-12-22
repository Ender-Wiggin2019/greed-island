/* The game's own opening stage with one sample card. The three small cards of
 * the self-check are light; a single full-art or stereo card is what fills a
 * phone's GPU memory, so it has to be tried with the real component. */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import catalog from "../data/cards.json" with { type: "json" };
import "../src/i18n/init.js";
import Opening from "../src/components/Opening.jsx";
import { CardFrameProvider } from "../src/card-frame.jsx";
import { localizeCard } from "../src/card-language.js";
import { preloadOpeningAssets } from "../src/utils/opening-assets.js";
import { renderQuality, watchFrames } from "../src/utils/render-quality.js";
import { copyTextToClipboard } from "../src/utils/share-export.js";
import { environment, frameStats, qualityText } from "./diagnostics.js";
// After the components, as in src/main.jsx: several rules rely on this order.
import "../src/style.css";
import "../src/styles/island-identity.css";
import "../src/styles/shell.css";
import "../src/styles/dialogs.css";
import "../src/styles/v2-shared.css";

const names = { full_art: "全幅", stereo_art: "立体" };
const looks = ["画面完整", "有缺块", "整张发黑", "卡顿"];
const nothing = () => {};

function Result({ pack, before, frames }) {
  const [seen, setSeen] = useState([]);
  const [copied, setCopied] = useState("");
  const d = useMemo(environment, []);
  const text = [
    "贪婪之岛 · 单张" + names[pack] + "实开 " + __GI_APP_VERSION__,
    "目测　" + (seen.join("、") || "未勾选"),
    d.browser,
    d.width + "×" + d.height + " CSS px · DPR " + d.dpr + " · " + (d.cores || "未知") + " 核 · 内存 " + (d.memory ? d.memory + " GB" : "未知"),
    "开包前画质 " + qualityText(before),
    "开包后画质 " + qualityText(renderQuality.status()),
    frames && "整段 " + frames.samples + " 帧 · 最长 " + frames.max + " ms · ≥50 ms 共 " + frames.slow + " 次",
    d.fallbacks.length > 0 && "已改用后备样式　" + d.fallbacks.join("、"),
  ].filter(Boolean).join("\n");
  const copy = () => copyTextToClipboard(text).then(() => setCopied("已复制，请发给开发者。"), () => setCopied("复制失败，请直接截屏。"));
  return (
    <main style={{ width: "min(100%, 510px)", margin: "auto", padding: "24px 16px", display: "grid", gap: 14 }}>
      <h1 className="gi-title" style={{ fontSize: 26 }}>刚才的{names[pack]}卡显示完整吗？</h1>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {looks.map((item) => (
          <button key={item} className="gi-chip" aria-pressed={seen.includes(item)}
            onClick={() => setSeen((list) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]))}>{item}</button>
        ))}
      </div>
      <p className="gi-paper" style={{ padding: 14, margin: 0, fontSize: 13, lineHeight: 1.7, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{text}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button className="gi-btn" onClick={copy}>复制结果</button>
        <button className="gi-btn gi-btn--paper" onClick={() => location.reload()}>再开一次</button>
        <a className="gi-btn gi-btn--paper" href="./">返回自检</a>
      </div>
      <p role="status" style={{ margin: 0 }}>{copied}</p>
    </main>
  );
}

function Stage({ pack }) {
  const opening = useMemo(() => {
    const card = catalog.find((item) => item.id === "017");
    return { openingId: "debug-" + pack, pack: { id: pack, name: names[pack] },
      cards: [{ id: card.id, type: card.type, variant: "alt", isNew: false, ...(pack === "stereo_art" ? { stereo: true } : {}) }] };
  }, [pack]);
  const byId = useMemo(() => new Map(catalog.map((card) => [card.id, localizeCard(card, "zh")])), []);
  const [before] = useState(renderQuality.status);
  const [preload, setPreload] = useState({ status: "loading", loaded: 0, total: 1 });
  const [done, setDone] = useState(false);
  const [frames, setFrames] = useState(null);
  const stop = useRef(nothing);
  useEffect(() => {
    const load = new AbortController();
    preloadOpeningAssets(opening, { signal: load.signal }).then(
      () => setPreload({ status: "ready" }),
      (error) => { if (!load.signal.aborted) setPreload({ status: "error", error: String(error) }); },
    );
    // Only for the report. The stage itself judges its own frames.
    stop.current = watchFrames("self-check", undefined, { reportFrames: (gaps) => setFrames(frameStats(gaps)) });
    return () => load.abort();
  }, [opening]);
  if (done) return <Result pack={pack} before={before} frames={frames} />;
  const close = () => { stop.current(); setDone(true); };
  return <Opening opening={opening} byId={byId} preloadState={preload} storyProgress={[]} coins={0}
    packConfig={{ id: pack, name: names[pack] + "测试", cost: 0, cardsPerPack: 1 }}
    onTear={nothing} onInspect={nothing} onBuyAgain={() => location.reload()} onClose={close} />;
}

export function openStage(pack) {
  document.title = "单张" + names[pack] + "实开 · 贪婪之岛";
  createRoot(document.getElementById("debug-root")).render(<CardFrameProvider><Stage pack={pack} /></CardFrameProvider>);
}
