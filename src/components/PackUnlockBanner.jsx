import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PackArt, packTitle } from "./Pack";
import { BrokenPadlockGlyph } from "./IslandGlyphs";
import { CoinText } from "./CoinText";
import { packArtId } from "../game-rules";
import { getPackImageUrl, preloadPackArt } from "../utils/opening-assets";
import {
  playClick,
  playExtractFanfare,
  playGainMaterialize,
  playGlassShatter,
  playLockedTap,
} from "../utils/sound";
import "../styles/pack-unlock.css";

/* ============================================================================
 * 破锁播报 · PackUnlockBanner (docs/gameplay-v4.md §3 / §9, guidelines §四)
 *
 * <PackUnlockBanner entry onOpenNow onLater />
 *   entry     — one session.adventure.packLadder item
 *               { id, name, cost, cardsPerPack, unlocked, gifted, conditions, best }
 *               (main.jsx passes the item for pendingUnlocks[0]; null renders nothing)
 *   onOpenNow — () => Promise   【立即免费拆开】(ack the unlock + open the gift pack)
 *   onLater   — () => Promise   【稍后再拆】 (ack only); also Esc / backdrop
 * Both buttons stay disabled while a callback is pending; a rejection re-enables
 * them with a one-line retry note. No extra props.
 *
 * Full-viewport ceremony: brass chains + padlock crack and fall → the new
 * wrapper rises with a 3D tilt → sticker「新卡包解锁 · 短名」+「立赠 1 包」.
 * Only transform / opacity animate; prefers-reduced-motion shows the end state.
 * ========================================================================== */

/* Timeline (ms) — mirrors the animation delays in pack-unlock.css. */
const T_STRAIN = 380;
const T_CRACK = 820;
const T_RISE = 960;
const T_GIFT = 1620;
const T_READY = 1780;

const CHAIN_LINKS = [0, 1, 2, 3, 4, 5, 6, 7];
const SHARDS = [0, 1, 2, 3, 4, 5, 6, 7];

function prefersReducedMotion() {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

function ChainHalf({ side }) {
  return (
    <svg className={`pub-chain-half is-${side}`} viewBox="0 0 196 40" aria-hidden="true" focusable="false">
      {CHAIN_LINKS.filter((i) => i % 2 === 1).map((i) => (
        <rect key={"e" + i} className="lk-edge" x={i * 24 + 3} y="16" width="30" height="8" rx="4" />
      ))}
      {CHAIN_LINKS.filter((i) => i % 2 === 0).map((i) => (
        <g key={"f" + i}>
          <rect className="lk-ink" x={i * 24 + 3} y="7" width="32" height="26" rx="13" />
          <rect className="lk-brass" x={i * 24 + 3} y="7" width="32" height="26" rx="13" />
          <path className="lk-hi" d={`M${i * 24 + 12} 10.4h14`} />
        </g>
      ))}
    </svg>
  );
}

function Chain({ tilt }) {
  return (
    <span className={`pub-chain is-${tilt}`}>
      <ChainHalf side="l" />
      <ChainHalf side="r" />
    </span>
  );
}

const SHACKLE = "M32 66V42l12-22h32l12 22v24";

function BrassPadlock() {
  return (
    <span className="pub-lock">
      <span className="pub-lock-body">
        <svg className="pub-lock-svg" viewBox="0 0 120 140" aria-hidden="true" focusable="false">
          <g className="pub-shackle">
            <path className="pl-ink" d={SHACKLE} />
            <path className="pl-brass" d={SHACKLE} />
            <path className="pl-hi" d="M38 58V44l8-15" />
          </g>
          <path className="pl-case" d="M20 62h80l10 10v50l-10 10H20l-10-10V72Z" />
          <path className="pl-band" d="M12 82h96M12 112h96" />
          <circle className="pl-rivet" cx="22" cy="73" r="3.2" />
          <circle className="pl-rivet" cx="98" cy="73" r="3.2" />
          <circle className="pl-rivet" cx="22" cy="121" r="3.2" />
          <circle className="pl-rivet" cx="98" cy="121" r="3.2" />
          <path className="pl-shine" d="M20 88v18" />
          <path className="pl-keyhole" d="M60 84l9 11-9 11-9-11Z" />
          <rect className="pl-keyhole" x="56.5" y="102" width="7" height="16" rx="2" />
          <path className="pl-crack" d="M66 62 58 80l10 12-11 16 6 24" />
        </svg>
      </span>
    </span>
  );
}

export default function PackUnlockBanner({ entry, onOpenNow, onLater }) {
  if (!entry || !entry.id) return null;
  // Keyed by pack so a queued second unlock replays the whole ceremony.
  return <UnlockStage key={entry.id} entry={entry} onOpenNow={onOpenNow} onLater={onLater} />;
}

function UnlockStage({ entry, onOpenNow, onLater }) {
  const [reduced] = useState(prefersReducedMotion);
  const [revealed, setRevealed] = useState(reduced);
  const [pending, setPending] = useState(null);
  const [settled, setSettled] = useState(false);
  const [failed, setFailed] = useState(false);
  const rootRef = useRef(null);
  const primaryRef = useRef(null);
  const pendingRef = useRef(null);
  const mountedRef = useRef(true);

  const title = packTitle(entry.id, entry.name);
  const artId = packArtId(entry.id);
  const gifted = entry.gifted !== false;
  const met = Array.isArray(entry.conditions) ? entry.conditions.find((c) => c && c.done) : null;
  const locked = Boolean(pending) || settled;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Sound cues + action reveal, on the same clock as the CSS timeline.
  useEffect(() => {
    void preloadPackArt(artId, "high");
    if (reduced) {
      if (gifted) playGainMaterialize();
      return undefined;
    }
    const cues = [
      [0, () => playLockedTap()],
      [T_STRAIN, () => playLockedTap()],
      [T_CRACK, () => playGlassShatter()],
      [T_RISE, () => playExtractFanfare(1)],
      [T_GIFT, () => { if (gifted) playGainMaterialize(); }],
      [T_READY, () => setRevealed(true)],
    ];
    const timers = cues.map(([ms, fn]) => window.setTimeout(fn, ms));
    return () => timers.forEach((id) => window.clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Own the viewport while mounted; give focus back afterwards.
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      if (previous && previous.isConnected) previous.focus?.({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (revealed) primaryRef.current?.focus({ preventScroll: true });
  }, [revealed]);

  const run = useCallback(
    async (kind) => {
      if (pendingRef.current || settled) return;
      const action = kind === "open" ? onOpenNow : onLater;
      if (typeof action !== "function") return;
      pendingRef.current = kind;
      setPending(kind);
      setFailed(false);
      playClick();
      try {
        await action();
        if (mountedRef.current) setSettled(true);
      } catch {
        if (mountedRef.current) setFailed(true);
      } finally {
        pendingRef.current = null;
        if (mountedRef.current) setPending(null);
      }
    },
    [onOpenNow, onLater, settled],
  );

  // Esc = 稍后再拆; Tab stays inside the ceremony.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        void run("later");
        return;
      }
      if (event.key !== "Tab" || !rootRef.current) return;
      const focusables = Array.from(rootRef.current.querySelectorAll("button:not([disabled])"))
        .filter((el) => !el.closest("[inert]"));
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && (document.activeElement === first || !rootRef.current.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !rootRef.current.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [run]);

  return createPortal(
    <div
      ref={rootRef}
      className={`pub-root pk-${entry.id}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pub-title"
      tabIndex={-1}
    >
      <div
        className="pub-backdrop"
        aria-hidden="true"
        onClick={() => {
          if (revealed) void run("later");
        }}
      >
        <i className="gi-sparkle pub-spark s1" />
        <i className="gi-sparkle pub-spark s2" />
        <i className="gi-sparkle pub-spark s3" />
        <i className="gi-sparkle pub-spark s4" />
        <i className="gi-sparkle pub-spark s5" />
      </div>

      <div className="pub-stage" aria-hidden="true">
        <span className="pub-burst">
          <span className="pub-burst-rays" />
        </span>
        <img className="pub-silhouette" src={getPackImageUrl(artId)} alt="" draggable="false" decoding="async" />
        <div className="pub-pack">
          <div className="pub-pack-float">
            <PackArt id={entry.id} large />
          </div>
        </div>
        <span className="pub-chains">
          <Chain tilt="a" />
          <Chain tilt="b" />
        </span>
        <BrassPadlock />
        <span className="pub-flash" />
        <span className="pub-shards">
          {SHARDS.map((i) => (
            <i key={i} style={{ "--a": `${i * 45 + 18}deg`, "--d": `${120 + (i % 3) * 34}px` }} />
          ))}
        </span>
      </div>

      <div className="pub-copy">
        <div className="pub-sticker">
          <span className="pub-kicker">
            <BrokenPadlockGlyph size={16} />
            NEW PACK
          </span>
          <h2 id="pub-title" className="pub-title">
            新卡包解锁<i aria-hidden="true">·</i>
            <b>{title}</b>
          </h2>
          {met && (
            <span className="pub-met">
              <CoinText text={String(met.label || "")} />
              <em>达成</em>
            </span>
          )}
          {gifted && (
            <span className="pub-gift">
              <img src={getPackImageUrl(artId, 128)} alt="" width="22" height="32" decoding="async" />
              <b>立赠 1 包</b>
            </span>
          )}
        </div>

        {failed && (
          <p className="pub-error" role="alert">
            没能完成，再试一次
          </p>
        )}

        <div className="pub-actions" inert={!revealed}>
          {gifted ? (
            <>
              <button
                ref={primaryRef}
                type="button"
                className="gi-btn gi-btn--lg pub-open"
                disabled={locked}
                onClick={() => void run("open")}
              >
                {pending === "open" ? "正在开封…" : "立即免费拆开"}
              </button>
              <button
                type="button"
                className="gi-btn gi-btn--ghost pub-later"
                disabled={locked}
                onClick={() => void run("later")}
              >
                {pending === "later" ? "收进柜台…" : "稍后再拆"}
              </button>
            </>
          ) : (
            <button
              ref={primaryRef}
              type="button"
              className="gi-btn gi-btn--lg pub-open"
              disabled={locked}
              onClick={() => void run("later")}
            >
              {pending ? "收进柜台…" : "收下"}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
