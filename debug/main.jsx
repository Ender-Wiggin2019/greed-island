import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import catalog from "../data/cards.json" with { type: "json" };
import "../src/styles/tokens.css";
import "../src/styles/cards.css";
import "../src/styles/opening.css";
import "../src/styles/render-quality.css";
import "../src/styles/legacy-browsers.css";
import CardFace, { CardBack } from "../src/components/CardFace.jsx";
import { PackArt } from "../src/components/Pack.jsx";
import { localizeCard } from "../src/card-language.js";
import { getRevealSpec } from "../src/utils/rarity.js";
import { renderQualityLabel } from "../src/utils/render-quality.js";
import { copyTextToClipboard } from "../src/utils/share-export.js";
import { findings, noIssue, qualityText, toggleObservation } from "./diagnostics.js";
import { createRun, runChecks } from "./run.js";
import "./page.css";

const version = __GI_APP_VERSION__;
const labels = { zh:"中文", ja:"日文", en:"英文", illustrated:"插画框", ui:"UI 框" };
const symptoms = [noIssue, "卡包闪烁", "卡牌闪烁", "缺图", "字偏大", "字偏小", "错位", "卡顿"];
const sample = ["022","037","1022"];
const yes = value => value ? "是" : "否";
function makeRun({ language, frame, round, previous }) {
  const cards = sample.map((id, i) => ({
    ...localizeCard(catalog.find(card => card.id === id), language),
    variant: i === 2 ? "alt" : "normal",
  }));
  return { ...createRun(cards, frame, language, round), previous };
}

function Cards({run, phase, guides, open}) {
  const settled = phase === "print";
  return (
    <div className={["dx-fan opening-overlay", run.previous && "dx-flat", run.lightDevice && "is-light-device", run.lightFan && "is-light-fan", run.flatFan && "is-flat-fan", guides && "with-guides"].filter(Boolean).join(" ")}>
      {run.opening.cards.map((card, i) => (
        <div className="dx-sample" key={card.id}>
          <div className="hs-flip-stage">
            <div className={"hs-flipper" + (settled ? " is-settled" : phase === "flip" ? " is-flipping flip-" + getRevealSpec(card, card.variant).kind : "")}
              style={{animationDelay: i * 220 + "ms"}}>
              <div className="hs-face hs-face-back" aria-hidden="true"><CardBack compact previewFrame={run.frame} /></div>
              <div className="hs-face hs-face-front">
                {phase !== "deal" && <CardFace card={card} variant={card.variant} compact openingArt={run.art}
                  previewFrame={run.frame} lite={run.lightFan} autoShimmer={false} tilt={settled && !run.lightFan} />}
              </div>
            </div>
          </div>
          {guides && settled && card.variant === "normal" && <i aria-hidden="true" className={"dx-guides " + run.frame} />}
          {settled && <button className="dx-zoom" aria-label={"放大 " + card.number + " " + card.name} onClick={() => open(card)} />}
        </div>
      ))}
    </div>
  );
}

function Graph({frames}) {
  if (!frames) return null;
  return (
    <svg className="dx-trace" viewBox="0 0 160 30" preserveAspectRatio="none" role="img" aria-label="翻牌帧间隔，红柱表示间隔达到 50 毫秒">
      {frames.bars.map((ms, i) => {
        const h = Math.max(2, Math.min(30, ms * 0.3));
        return <rect key={i} x={160 * i / frames.bars.length} width={160 / frames.bars.length - 1} height={h} y={30-h} rx=".8"
          fill={ms >= 50 ? "var(--coral-deep)" : "var(--sea-deep)"} />;
      })}
      <path d="M0 15H160" stroke="var(--ink-soft)" strokeDasharray="2 3" />
    </svg>
  );
}

function Metrics({run}) {
  const { probe, packs, prints, photos, frames, unreadyFrames, device } = run;
  const enlarged = probe.some(p => p.actual > p.css * 1.12);
  const packCount = packs.filter(p => p.width).length;
  const missingCss = Object.keys(device.features).filter(key => !device.features[key]);
  const delayed = frames && (frames.max >= 100 || frames.p95 >= 50);
  const fallback = packs.some(p => p.width && p.width < 640);
  const system = prints.filter(p => p.systemFont).length;
  return (
    <div className="gi-paper dx-metrics">
      <div className="dx-row dx-hardware">
        <b>设备环境</b>
        <span>{device.cores ? device.cores + " 核" : "核心未知"}</span>
        <span>{device.memory ? "约 " + device.memory + " GB" : "内存未知"}</span>
        <span className={run.gl ? "" : "warn"}>WebGL {run.gl ? "可用" : "不可用"}</span>
      </div>
      <div className="dx-row">
        <b>图片就绪</b>
        <div className="dx-pack-strip">{packs.map(p => p.url ? <img key={p.id} alt={p.id} src={p.url} /> : <i key={p.id}>×</i>)}</div>
        <strong className={packCount < 3 || run.missing || fallback ? "warn" : ""}>卡包 {packCount}/3　卡面 {3-run.missing}/3</strong>
      </div>
      <div className="dx-row">
        <b>字号实测</b>
        <div className="dx-probes">{probe.map(p => <span key={p.css} className={p.actual > p.css*1.12 ? "warn" : ""}>
          {p.css}→<strong>{p.actual ?? "?"}</strong></span>)}</div><small>px</small>
      </div>
      <div className="dx-row"><b>文字边界</b>
        <div className="dx-align">{prints.map(p => <span key={p.id} className={p.ok ? "" : "warn"}>{p.id} {p.ok ? "正常" : p.issues.includes("标题错位") ? "标题错位" : p.issues[0]}</span>)}</div>
      </div>
      <div className="dx-row"><b>翻牌帧间隔</b>{frames && <Graph frames={frames} />}
        <strong className={frames?.p95 >= 50 ? "warn" : ""}>{frames ? "P95 " + frames.p95 + " ms" : device.reduced ? "已减弱动态" : "无采样"}</strong>
      </div>
      <div className="dx-foot">
        <span>{photos.map(p=>p.width).join("/")} px</span><span>{run.preloadMs} ms 预载</span>
        {frames && <span className={frames.max >= 50 ? "warn" : ""}>最长 {frames.max} ms</span>}
      </div>
      {(run.backs < 3 || enlarged || delayed || !!unreadyFrames || run.failed.length > 0 || run.preloadTimeout || fallback || system > 0 || missingCss.length > 0) &&
        <div className="dx-explain">
          {enlarged && <p>小字被放大，留意浏览器最小字号设置。</p>}
          {run.backs < 3 && <p>翻牌前仅有 {run.backs}/3 张卡背就绪。</p>}
          {system > 0 && <p>{system} 张卡使用系统字体。</p>}
          {!!unreadyFrames && <p>有 {unreadyFrames} 帧图片未就绪。</p>}
          {(run.failed.length > 0 || run.preloadTimeout || fallback) && <p>{run.preloadTimeout ? "预载超时" : fallback ? "卡包使用备用图" : "部分预载失败"}，可展开报告查看。</p>}
          {delayed && <p>有 {frames.slow} 帧间隔达到 50 ms，图中标红。</p>}
          {missingCss.length > 0 && <p>未检测到{missingCss.join("、")}支持。</p>}
        </div>}
    </div>
  );
}

function reportText(run, seen) {
  const { device:d, frames:f } = run;
  const notes = findings(run);
  return [
    "贪婪之岛 · 卡牌显示自检 " + version + " / 第 " + run.round + " 次",
    run.previous && "上次常规　" + run.previous.summary,
    (run.previous ? "平面对照" : "常规翻牌") + "目测　" + (seen.join("、") || "未勾选"),
    "自动检查　" + (notes.join("、") || "未发现异常"),
    d.browser,
    d.width + "×" + d.height + " CSS px · DPR " + d.dpr + " · 视口缩放 " + d.zoom + "%",
    "逻辑核心 " + (d.cores || "未知") + " · 设备内存估计 " + (d.memory ? d.memory + " GB" : "未知"),
    "网络 " + (d.network || "未知") + " · 省流 " + yes(d.saveData) + " · Service Worker 接管 " + yes(d.sw),
    "减弱动态 " + yes(d.reduced),
    "画质 " + qualityText(run.quality),
    labels[run.language] + " · " + labels[run.frame] + " · 目标插画 " + (run.art === "thumb" ? "480" : "896") + " px",
    "字号估算 " + run.probe.map(p => p.css + "→" + (p.actual ?? "?")).join(" / ") + " px",
    run.gl !== undefined && "WebGL 可用 " + yes(run.gl) + " · Object.hasOwn 兼容处理 " + yes(document.documentElement.dataset.hasOwnFallback),
    "浏览器支持　" + Object.entries(d.features).map(([k,v])=> k + " " + yes(v)).join("，"),
    d.fallbacks.length > 0 && "已改用后备样式　" + d.fallbacks.join("、"),
    ...run.packs.map(p => "卡包 " + p.id + "　" + (p.width ? p.width + " px" : "未就绪") + " · " + p.ms + " ms"),
    run.preloadMs != null && ("预载 " + run.preloadMs + " ms · " + (run.preloadTimeout ? "超时" : run.failed.length ? "失败 " + run.failed.join("、") : "完成")),
    run.backs != null && "卡背就绪 " + run.backs + "/3",
    ...run.prints.map((p,i) => {
      const pic = run.photos[i];
      return p.id + "　宽 " + p.width + " · 标题 " + p.namePx + (p.bodyPx == null ? "" : " · 正文 " + p.bodyPx) +
        " px · " + (p.systemFont ? "系统字体" : "卡面字体栈") + " · " + (p.issues.join("、") || "边界正常") +
        " · 插画 " + (pic.width || "未就绪") + " · 卡框 " + (pic.border ? "正常" : "缺失");
    }),
    f && ("翻牌 " + f.samples + " 个间隔 · P95 " + f.p95 + " ms · 最长 " + f.max + " ms · ≥50 ms 共 " + f.slow + " 次 · 图片未就绪 " + run.unreadyFrames + " 帧"),
  ].filter(Boolean).join("\n");
}

function Feedback({run, restart, compact, setCompact}) {
  const [seen,setSeen] = useState([]);
  const [copy,setCopy] = useState("");
  const details = useRef(null);
  const field = useRef(null);
  const report = reportText(run, seen);
  const copyReport = async () => {
    try {
      await copyTextToClipboard(report);
      setCopy("报告已复制，请发给开发者。");
    } catch {
      details.current.open = true;
      field.current.focus();
      field.current.select();
      setCopy("请长按下方文字，手动复制。");
    }
  };
  const compare = () => restart({
    previous: {
      summary: (seen.join("、") || "未勾选") + (run.frames ? " · P95 " + run.frames.p95 + " ms" : "") +
        " · 卡面 " + (3-run.missing) + "/3",
    },
  });
  if (compact) return (
    <section className="dx-outcome">
      {run.previous && <p>常规　{run.previous.summary}</p>}
      <b>{run.previous ? "平面对照" : "玩家目测"}</b>　{seen.join("、") || "未勾选"}
      <button className="gi-btn gi-btn--sm gi-btn--ghost" onClick={()=>setCompact(false)}>请用手机截屏 · 点此退出</button>
    </section>
  );
  return (
    <>
      <section className="dx-seen">
        {run.previous && <p className="dx-previous">上次常规　{run.previous.summary}</p>}
        <h2>{run.previous ? "平面显示时看到了什么？" : "你看到了什么？"}<span>可多选</span></h2>
        <div>{symptoms.map(item => <button className="gi-chip" key={item} aria-pressed={seen.includes(item)}
          onClick={()=>{ setCopy(""); setSeen(toggleObservation(seen,item)); }}>{item}</button>)}</div>
      </section>
      <p className="dx-tip">选好后请截屏反馈，偶发闪烁也请勾选。</p>
      <div className="dx-actions">
        <button className="gi-btn gi-btn--paper" onClick={()=>restart({})}>{run.previous ? "常规复测" : "再测一次"}</button>
        <button className="gi-btn gi-btn--paper" onClick={copyReport}>复制报告</button>
        <button className="gi-btn" onClick={()=>{setCompact(true);window.scrollTo(0,0);}}>截图模式</button>
      </div>
      {copy && <p className="dx-tip" role="status">{copy}</p>}
      {!run.previous && run.complete && !run.device.reduced &&
        <button className="dx-compare" onClick={compare}>用同一组卡做平面对照</button>}
      <div className="dx-real">
        <p>三张小卡正常、游戏里仍缺画面时，请实际开一张大卡：</p>
        <a className="gi-btn gi-btn--paper" href="?open=full_art">开一张全幅</a>
        <a className="gi-btn gi-btn--paper" href="?open=stereo_art">开一张立体</a>
      </div>
      <details ref={details}>
        <summary>完整报告与指标说明</summary>
        <textarea aria-label="完整诊断报告" readOnly value={report} ref={field} rows={12} />
        <p>字号实测通过同一组字符的宽度来估算。箭头左侧是设定值，右侧是估算值。小字被放大时，卡面仍可能通过缩放保持对齐。</p>
        <p>设备内存是浏览器提供的近似值。WebGL 只检查能否创建绘图环境。两项都无法直接判断内存是否耗尽。</p>
        <p>帧间隔图每柱取一小段时间内的最大值。红色代表至少 50 毫秒，P95 表示 95% 的采样间隔不超过该值。图片就绪只说明浏览器已载入图片，无法排除屏幕合成时的闪烁。</p>
      </details>
      <details>
        <summary>换语言或卡框复测</summary>
        <div className="dx-options">{[["zh","ja","en"],["illustrated","ui"]].map((list,i)=>
          <div key={i}>{list.map(id => <button key={id} className="gi-chip" aria-pressed={id === (i ? run.frame : run.language)}
            onClick={()=> restart(i ? {frame:id} : {language:id})}>{labels[id]}</button>)}</div>)}</div>
      </details>
    </>
  );
}

function TestPage({settings, restart}) {
  const [run] = useState(() => makeRun(settings));
  const [stage, setStage] = useState({phase:"pack",pack:"relic",index:0});
  const [done, setDone] = useState(false);
  const [stale, setStale] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [guides, setGuides] = useState(false);
  const [compact, setCompact] = useState(false);
  const root = useRef(null);
  const d = run.device;
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    function interrupt(message) {
      if (!active || controller.signal.aborted) return;
      run.interrupted = message;
      controller.abort();
      setDone(true);
    }
    const hide = () => { if (document.hidden && !controller.signal.aborted && !run.complete) interrupt("检测时切到后台，请再测一次"); };
    const resize = () => {
      if (Math.abs(innerWidth - d.width) <= 4) return;
      if (run.complete) setStale(true);
      else interrupt("屏幕宽度已变化，请再测一次");
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("resize", resize);
    let started = false;
    const start = () => {
      if (started || document.hidden || controller.signal.aborted) return;
      started = true;
      document.removeEventListener("visibilitychange", start);
      runChecks(root.current, run, setStage, controller.signal).then(() => {
        if (!active || controller.signal.aborted) return;
        run.complete = true;
        setDone(true);
      }).catch(() => interrupt("检测未完成，请截屏并重试"));
    };
    const timer = setTimeout(start, 100);
    if (document.hidden) document.addEventListener("visibilitychange", start);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
      document.removeEventListener("visibilitychange", start);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("resize", resize);
    };
  }, [run,d]);
  const notes = done ? findings(run) : [];
  const healthy = done && !stale && !notes.length;
  const status = {
    pack:"正在切换卡包 " + ((stage.index ?? 0)+1) + "/3", preload:"正在载入插画和卡框",
    deal:"请留意卡背是否完整", flip:run.previous ? "仅淡入卡面，留意是否仍闪烁" : "请留意闪烁或缺图", print:"正在检查文字边界",
  }[stage.phase];
  const reportable = done && !run.interrupted;
  return (
    <main className={"dx-page" + (compact ? " dx-compact" : "")}>
      <header className="dx-top">
        <img alt="" src="/art/icons/compass.webp" />
        <h1 className="gi-title">卡牌显示自检</h1>
        <span className={healthy ? "pass" : done ? "review" : ""} role="status">{done ? (healthy ? "自动项正常" : "需留意") : "检测中"}</span>
      </header>
      <div className="dx-env">
        <strong>{d.browser}</strong>
        <div>{d.width} × {d.height} · DPR {d.dpr} · {run.previous ? "平面对照 · " : ""}画质 {renderQualityLabel(run.quality.level)} · {version}</div>
      </div>
      <section ref={root} className="dx-stage">
        {stage.pack ? <div className="counter-pack"><PackArt id={stage.pack} interactive={false} /></div>
         : <Cards run={run} phase={stage.phase} guides={guides} open={setZoom} />}
      </section>
      {!done ? <div className="dx-progress" role="status">
        <b>{status}</b><progress max={7} value={stage.pack ? (stage.index ?? 3)+1 : stage.phase === "deal" ? 5 : stage.phase === "flip" ? 6 : 7} />
        <p>请留在本页，约 5 秒后可截屏。</p>
      </div> : reportable ? <>
        <div className="dx-legend">
          <span>{labels[run.language]} · {labels[run.frame]} · 点卡可放大</span>
          <button aria-pressed={guides} onClick={()=>setGuides(!guides)}>{guides ? "隐藏参考线" : "显示参考线"}</button>
        </div>
        <Metrics run={run} />
        {compact && <p className="dx-ruler">{labels[run.language]} {labels[run.frame]} · 037 宽 {Math.round(run.prints[1].width)} · 标题 {run.prints[1].namePx} · 正文 {run.prints[1].bodyPx ?? "—"} px</p>}
      </> : <p className="dx-alert" role="alert">{run.interrupted}</p>}
      {stale && <p className="dx-alert" role="alert">屏幕宽度已变化，上方是之前的结果。请再测一次。</p>}
      {done && <Feedback run={run} restart={restart} compact={compact} setCompact={setCompact}/>}
      <footer>仅在本机检测，不上传报告，不改动存档。<a href="/">返回游戏</a></footer>
      {zoom && <div className="dx-modal" role="dialog" aria-label="放大卡牌" aria-modal="true" onClick={()=>setZoom(null)}
        onKeyDown={e=>{ if(e.key==="Escape") setZoom(null); }}>
        <div><CardFace card={zoom} variant={zoom.variant} previewFrame={run.frame} lite={run.lightDevice} autoShimmer={false} /></div>
        <button autoFocus className="gi-btn gi-btn--paper">关闭大图</button>
      </div>}
    </main>
  );
}

function App() {
  const [settings,setSettings] = useState({language:"zh", frame:"illustrated", round:1});
  const restart = changes => {
    window.scrollTo(0,0);
    setSettings(prev => ({...prev,previous:null,...changes,round:prev.round+1}));
  };
  return <TestPage settings={settings} key={settings.round} restart={restart} />;
}

document.title = "卡牌显示自检 · 贪婪之岛";
document.documentElement.lang = "zh-CN";
createRoot(document.getElementById("debug-root")).render(<App />);
