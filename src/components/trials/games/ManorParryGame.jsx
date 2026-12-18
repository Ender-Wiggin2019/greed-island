import React, { useCallback, useEffect, useRef, useState } from "react";
import { Moon, Shield, Sunrise, Zap } from "lucide-react";
import { TrialPropGlyph } from "../../IslandGlyphs";
import { TrialSceneBackdrop, useTrialParallaxArt } from "../TrialSceneBackdrop";
import {
  playBubbleMistake,
  playDialClick,
  playGainMaterialize,
  playRadarAlert,
  playResonance,
  playSpellCast,
} from "../../../utils/sound";
import "../../../styles/trials-group-f.css";

/* ============================================================================
 * 092 影武者套票 · 三更暗夜守夜 (ManorParryGame)
 *
 * Explicit per-window state machine:
 *   null | "telegraph" (220ms curtain rustle) | "active" | "parried" | "breach"
 * Parallel per-window anti-mash stagger lockout:
 *   tapping an empty dark window triggers a 650ms 「挥空失衡」 lockout on that window
 *   (cannot erect 防壁 while staggered, leaving it open to incoming assassins!)
 *
 * 3-Stage Scaling & 3 Night Phases (子夜初袭 -> 丑时混战 -> 破晓总攻):
 *   - Stage 1: 10 parries, 3 shields, 1280ms window, escalating speed into Dawn
 *   - Stage 2: 14 parries, 3 shields, 960ms window, frequent dual-window decoys
 *   - Stage 3: 18 parries, 2 shields, 760ms window, intense dual-window ambushes
 *   - Perk (1006 防壁): +1 shield & +140ms longer parry window
 * ============================================================================ */

const MANOR_WINDOWS = [
  { idx: 0, label: "左廊高窗", key: "1", pan: -0.55 },
  { idx: 1, label: "中庭拱窗", key: "2", pan: 0 },
  { idx: 2, label: "右阁侧窗", key: "3", pan: 0.55 },
];

const NIGHT_PHASES = [
  { name: "子夜初袭", badge: "一更 · 子夜初袭", ttlMult: 1, spawnMult: 1, dualBonus: 0 },
  { name: "丑时混战", badge: "二更 · 丑时混战", ttlMult: 0.94, spawnMult: 0.87, dualBonus: 0.12 },
  { name: "破晓总攻", badge: "三更 · 破晓总攻", ttlMult: 0.89, spawnMult: 0.76, dualBonus: 0.22 },
];

const TELEGRAPH_MS = 220;
const FLASH_MS = 380;
const STAGGER_MS = 650;

const STAGE_CONFIG = {
  1: {
    target: 10,
    baseShields: 3,
    baseTtl: 1280,
    servantTtl: 1100,
    spawnMinMs: 760,
    spawnRangeMs: 340,
    dualChance: 0,
    doubleAssassinShare: 0,
    singleAssassinRate: 0.74,
  },
  2: {
    target: 14,
    baseShields: 3,
    baseTtl: 960,
    servantTtl: 920,
    spawnMinMs: 620,
    spawnRangeMs: 280,
    dualChance: 0.36,
    doubleAssassinShare: 0.14,
    singleAssassinRate: 0.68,
  },
  3: {
    target: 18,
    baseShields: 2,
    baseTtl: 760,
    servantTtl: 840,
    spawnMinMs: 490,
    spawnRangeMs: 240,
    dualChance: 0.46,
    doubleAssassinShare: 0.42,
    singleAssassinRate: 0.64,
  },
};

function getNightPhaseIndex(blocks, target) {
  const ratio = blocks / Math.max(1, target);
  if (ratio >= 0.7) return 2;
  if (ratio >= 0.35) return 1;
  return 0;
}

function HexBarrierSvg() {
  return (
    <svg
      className="dt-mn-hex-svg"
      viewBox="0 0 120 140"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <polygon
        className="dt-mn-hex-outer"
        points="60,8 108,35 108,105 60,132 12,105 12,35"
        strokeWidth="3.2"
      />
      <polygon
        className="dt-mn-hex-inner"
        points="60,26 92,44 92,96 60,114 28,96 28,44"
        strokeWidth="2.2"
      />
      <polygon
        className="dt-mn-hex-core"
        points="60,46 76,56 76,84 60,94 44,84 44,56"
        strokeWidth="1.8"
      />
      <line x1="60" y1="8" x2="60" y2="46" strokeWidth="1.4" opacity="0.7" />
      <line x1="60" y1="94" x2="60" y2="132" strokeWidth="1.4" opacity="0.7" />
      <line x1="12" y1="35" x2="44" y2="56" strokeWidth="1.4" opacity="0.7" />
      <line x1="108" y1="35" x2="76" y2="56" strokeWidth="1.4" opacity="0.7" />
      <line x1="12" y1="105" x2="44" y2="84" strokeWidth="1.4" opacity="0.7" />
      <line x1="108" y1="105" x2="76" y2="84" strokeWidth="1.4" opacity="0.7" />
    </svg>
  );
}

export default function ManorParryGame({
  difficulty = 1,
  perkActive = false,
  onWin,
  onFail,
}) {
  const level = difficulty >= 3 ? 3 : difficulty === 2 ? 2 : 1;
  const cfg = STAGE_CONFIG[level];
  const maxShields = cfg.baseShields + (perkActive ? 1 : 0);
  const assassinTtl = cfg.baseTtl + (perkActive ? 140 : 0);

  const art = useTrialParallaxArt("092");

  const [blocks, setBlocks] = useState(0);
  const [shields, setShields] = useState(maxShields);
  const [combo, setCombo] = useState(0);
  const [lanes, setLanes] = useState([null, null, null]);
  const [staggers, setStaggers] = useState([null, null, null]);
  const [shaking, setShaking] = useState(false);
  const [ambushBanner, setAmbushBanner] = useState("");
  const [feedback, setFeedback] = useState(
    "见暗红刺客点窗或按 1/2/3 竖「防壁」；勿拦提灯侍从，切勿盲按空窗致挥空失衡！",
  );

  const doneRef = useRef(false);
  const blocksRef = useRef(0);
  const shieldsRef = useRef(maxShields);
  const comboRef = useRef(0);
  const lanesRef = useRef([null, null, null]);
  const staggersRef = useRef([null, null, null]);
  const seqRef = useRef(1);
  const servantStreakRef = useRef(0);
  const nightPhaseRef = useRef(0);
  const timersRef = useRef(new Set());
  const shakeTimerRef = useRef(0);
  const bannerTimerRef = useRef(0);
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);

  onWinRef.current = onWin;
  onFailRef.current = onFail;

  const setLaneSlot = useCallback((laneIdx, value) => {
    const next = [...lanesRef.current];
    next[laneIdx] = value;
    lanesRef.current = next;
    setLanes(next);
  }, []);

  const setStaggerSlot = useCallback((laneIdx, value) => {
    const next = [...staggersRef.current];
    next[laneIdx] = value;
    staggersRef.current = next;
    setStaggers(next);
  }, []);

  const scheduleTimer = useCallback((fn, delay) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, delay);
    timersRef.current.add(id);
    return id;
  }, []);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current.clear();
    if (shakeTimerRef.current) {
      window.clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = 0;
    }
    if (bannerTimerRef.current) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = 0;
    }
  }, []);

  const triggerShake = useCallback(() => {
    setShaking(false);
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = window.setTimeout(() => {
      setShaking(true);
      shakeTimerRef.current = window.setTimeout(() => {
        setShaking(false);
        shakeTimerRef.current = 0;
      }, 280);
    }, 12);
  }, []);

  const flashBanner = useCallback((text) => {
    setAmbushBanner(text);
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => {
      setAmbushBanner("");
      bannerTimerRef.current = 0;
    }, 1050);
  }, []);

  const finishWin = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    clearAllTimers();
    setFeedback("三更已过，破晓晨光刺破夜幕，所有刺客尽数退散！");
    playGainMaterialize();
    playResonance(true);
    scheduleTimer(() => {
      onWinRef.current?.();
    }, 300);
  }, [clearAllTimers, scheduleTimer]);

  const applyDamage = useCallback(
    (laneIdx, reason, msg) => {
      if (doneRef.current) return;
      const pan = MANOR_WINDOWS[laneIdx]?.pan ?? 0;
      playBubbleMistake(pan);
      comboRef.current = 0;
      setCombo(0);
      shieldsRef.current = Math.max(0, shieldsRef.current - 1);
      setShields(shieldsRef.current);
      setFeedback(msg);
      triggerShake();

      const breachId = seqRef.current++;
      setLaneSlot(laneIdx, { id: breachId, phase: "breach", reason });
      if (shieldsRef.current <= 0) {
        doneRef.current = true;
        clearAllTimers();
        scheduleTimer(() => {
          onFailRef.current?.();
        }, 280);
        return;
      }

      scheduleTimer(() => {
        if (doneRef.current) return;
        if (lanesRef.current[laneIdx]?.id === breachId) {
          setLaneSlot(laneIdx, null);
        }
      }, FLASH_MS);
    },
    [clearAllTimers, scheduleTimer, setLaneSlot, triggerShake],
  );

  // Main nocturnal ambush wave scheduler (escalating across 3 Night Phases)
  useEffect(() => {
    let cancelled = false;

    const launchSlot = (laneIdx, kind, ttlMs) => {
      const evId = seqRef.current++;
      setLaneSlot(laneIdx, { id: evId, phase: "telegraph", kind, ttl: ttlMs });

      scheduleTimer(() => {
        if (cancelled || doneRef.current) return;
        if (lanesRef.current[laneIdx]?.id !== evId) return;

        setLaneSlot(laneIdx, { id: evId, phase: "active", kind, ttl: ttlMs });
        if (kind === "assassin") {
          playRadarAlert(level >= 3 ? 3 : 2);
        }

        scheduleTimer(() => {
          if (cancelled || doneRef.current) return;
          const cur = lanesRef.current[laneIdx];
          if (!cur || cur.id !== evId || cur.phase !== "active") return;
          if (kind === "assassin") {
            applyDamage(
              laneIdx,
              "missed",
              `${MANOR_WINDOWS[laneIdx].label}暗器破窗！盯紧下一道窗帘异动！`,
            );
          } else {
            setLaneSlot(laneIdx, null);
          }
        }, ttlMs);
      }, TELEGRAPH_MS);
    };

    const spawnWave = () => {
      if (cancelled || doneRef.current) return;
      const freeLanes = [0, 1, 2].filter((i) => lanesRef.current[i] === null);
      if (freeLanes.length === 0) {
        scheduleTimer(spawnWave, 240);
        return;
      }

      const nPhase = NIGHT_PHASES[getNightPhaseIndex(blocksRef.current, cfg.target)];
      const liveAssassinTtl = Math.max(660, Math.round(assassinTtl * nPhase.ttlMult));
      const effectiveDualChance = Math.min(0.74, cfg.dualChance + nPhase.dualBonus);
      const wantDual =
        effectiveDualChance > 0 && freeLanes.length >= 2 && Math.random() < effectiveDualChance;

      const shuffled = [...freeLanes].sort(() => Math.random() - 0.5);

      if (wantDual) {
        const laneA = shuffled[0];
        const laneB = shuffled[1];
        const doubleShare =
          cfg.doubleAssassinShare > 0
            ? cfg.doubleAssassinShare + (nPhase.name === "破晓总攻" ? 0.14 : 0)
            : 0;
        const isDoubleAssassin = doubleShare > 0 && Math.random() < doubleShare;

        playDialClick();
        servantStreakRef.current = 0;

        if (isDoubleAssassin) {
          const dualTtl = liveAssassinTtl + 170;
          launchSlot(laneA, "assassin", dualTtl);
          launchSlot(laneB, "assassin", dualTtl);
          flashBanner("双窗夹击 · 连竖防壁！");
        } else {
          launchSlot(laneA, "assassin", liveAssassinTtl + 70);
          launchSlot(laneB, "servant", cfg.servantTtl);
          flashBanner("双窗现影 · 辨明刺客与侍从！");
        }

        const nextDelay = Math.round(
          (cfg.spawnMinMs + 210 + Math.random() * cfg.spawnRangeMs) * nPhase.spawnMult,
        );
        scheduleTimer(spawnWave, nextDelay);
        return;
      }

      const lane = shuffled[0];
      const forceAssassin = servantStreakRef.current >= 2;
      const isAssassin = forceAssassin || Math.random() < cfg.singleAssassinRate;
      servantStreakRef.current = isAssassin ? 0 : servantStreakRef.current + 1;

      playDialClick();
      launchSlot(
        lane,
        isAssassin ? "assassin" : "servant",
        isAssassin ? liveAssassinTtl : cfg.servantTtl,
      );

      const nextDelay = Math.round(
        (cfg.spawnMinMs + Math.random() * cfg.spawnRangeMs) * nPhase.spawnMult,
      );
      scheduleTimer(spawnWave, nextDelay);
    };

    scheduleTimer(spawnWave, 500);

    return () => {
      cancelled = true;
      clearAllTimers();
    };
  }, [
    applyDamage,
    assassinTtl,
    cfg.doubleAssassinShare,
    cfg.dualChance,
    cfg.servantTtl,
    cfg.singleAssassinRate,
    cfg.spawnMinMs,
    cfg.spawnRangeMs,
    cfg.target,
    clearAllTimers,
    flashBanner,
    level,
    scheduleTimer,
    setLaneSlot,
  ]);

  const tapWindow = useCallback(
    (laneIdx) => {
      if (doneRef.current) return;
      const winMeta = MANOR_WINDOWS[laneIdx];
      const now = performance.now();
      const activeStagger = staggersRef.current[laneIdx];

      // Anti-mash stagger lockout: cannot erect 防壁 while this window is staggered
      if (activeStagger && now < activeStagger.until) {
        if (lanesRef.current[laneIdx]?.phase === "active") {
          setFeedback(`${winMeta.label}挥空失衡锁定中，暂时无法竖起防壁！`);
        }
        return;
      }

      const cur = lanesRef.current[laneIdx];

      // Tapping an empty dark window triggers 0.65s 「挥空失衡」 stagger lockout
      if (!cur) {
        playBubbleMistake(winMeta.pan);
        comboRef.current = 0;
        setCombo(0);
        const stagId = seqRef.current++;
        setStaggerSlot(laneIdx, { id: stagId, until: now + STAGGER_MS });
        setFeedback(`${winMeta.label}挥空失衡！0.65 秒内该窗防壁锁死，切勿盲按！`);
        scheduleTimer(() => {
          if (doneRef.current) return;
          if (staggersRef.current[laneIdx]?.id === stagId) {
            setStaggerSlot(laneIdx, null);
          }
        }, STAGGER_MS);
        return;
      }

      if (cur.phase !== "active") return;

      if (cur.kind === "assassin") {
        const nextBlocks = blocksRef.current + 1;
        const nextCombo = comboRef.current + 1;
        blocksRef.current = nextBlocks;
        comboRef.current = nextCombo;
        setBlocks(nextBlocks);
        setCombo(nextCombo);

        playSpellCast(nextCombo >= 3 ? "reflect" : "block", winMeta.pan);

        const parryId = seqRef.current++;
        setLaneSlot(laneIdx, {
          id: parryId,
          phase: "parried",
          kind: "assassin",
          combo: nextCombo,
        });

        // Announce Night Phase transitions (子夜初袭 -> 丑时混战 -> 破晓总攻)
        const nextNightPhase = getNightPhaseIndex(nextBlocks, cfg.target);
        if (nextBlocks < cfg.target && nextNightPhase > nightPhaseRef.current) {
          nightPhaseRef.current = nextNightPhase;
          playResonance(false);
          flashBanner(
            nextNightPhase === 2
              ? "三更 · 破晓总攻 — 守住最后一波！"
              : "二更 · 丑时混战 — 伏兵逼近！",
          );
        }

        setFeedback(
          nextCombo >= 2
            ? `「防壁」完美弹开！连挡 ×${nextCombo}（${nextBlocks}/${cfg.target}）`
            : `「防壁」挡下第 ${nextBlocks}/${cfg.target} 波刺杀！`,
        );

        if (nextBlocks >= cfg.target) {
          finishWin();
          return;
        }

        scheduleTimer(() => {
          if (doneRef.current) return;
          if (lanesRef.current[laneIdx]?.id === parryId) {
            setLaneSlot(laneIdx, null);
          }
        }, FLASH_MS);
      } else {
        applyDamage(
          laneIdx,
          "decoy",
          `那是端灯巡夜的贵族侍从！切莫在${winMeta.label}误竖防壁！`,
        );
      }
    },
    [applyDamage, cfg.target, finishWin, flashBanner, scheduleTimer, setLaneSlot, setStaggerSlot],
  );

  // Keyboard shortcuts 1 / 2 / 3
  useEffect(() => {
    const onKeyDown = (e) => {
      if (doneRef.current) return;
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const idx = ["1", "2", "3"].indexOf(e.key);
      if (idx >= 0) {
        e.preventDefault();
        tapWindow(idx);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tapWindow]);

  const dawnRatio = Math.min(1, blocks / cfg.target);
  const nightPhaseIdx = getNightPhaseIndex(blocks, cfg.target);
  const nightPhase = NIGHT_PHASES[nightPhaseIdx];

  return (
    <div
      className="dt-arena dt-arena--coral dt-mn-arena"
      style={{ "--mn-accent": art.accent }}
    >
      <div className="dt-hud">
        <span className={"dt-pill dt-mn-watch-pill " + (nightPhaseIdx === 2 ? "is-danger" : nightPhaseIdx === 1 ? "is-warn" : "is-ready")}>
          <Moon size={12} aria-hidden="true" />
          <span>{nightPhase.badge}</span>
        </span>
        <span className="dt-pill is-good">
          <Sunrise size={12} aria-hidden="true" />
          <span>守夜 {blocks} / {cfg.target}</span>
        </span>
        <span className={"dt-pill " + (shields <= 1 ? "is-danger" : "is-warn")}>
          <Shield size={12} aria-hidden="true" />
          <span>护盾 {shields} / {maxShields}</span>
        </span>
        {combo >= 2 && (
          <span className="dt-pill is-ready dt-mn-combo-pill">
            <Zap size={12} aria-hidden="true" />
            <span>连挡 ×{combo}</span>
          </span>
        )}
        {perkActive && (
          <span className="dt-pill is-calm">防壁增益 · 护盾+1 · 缓窗</span>
        )}
      </div>

      <div className={"dt-mn-stage" + (shaking ? " is-shaking" : "")}>
        <TrialSceneBackdrop
          cardId="092"
          showMid={true}
          midOpacity={0.44}
          showNear={true}
          nearOpacity={0.68}
          dim={0.34}
          farClassName="dt-mn-far-night"
          midClassName="dt-mn-mid-night"
        />

        {/* Nocturnal moonlight vignette & progressive dawn glow */}
        <div className="dt-mn-moon-veil" aria-hidden="true" />
        <div
          className="dt-mn-dawn-veil"
          aria-hidden="true"
          style={{ opacity: (dawnRatio * 0.65).toFixed(3) }}
        />

        {/* Dawn Progress Bar (with 35% & 70% Watch Milestones) + Shield Crest Pips */}
        <div className="dt-mn-top-bar">
          <div className="dt-mn-dawn-meter">
            <div className="dt-mn-dawn-labels">
              <span>{nightPhase.name}</span>
              <b>破晓进度 {Math.round(dawnRatio * 100)}%</b>
            </div>
            <div className="dt-mn-dawn-track" aria-hidden="true">
              <span
                className="dt-mn-dawn-fill"
                style={{ transform: `scaleX(${dawnRatio.toFixed(4)})` }}
              />
              <span className="dt-mn-dawn-mark" style={{ left: "35%" }} />
              <span className="dt-mn-dawn-mark" style={{ left: "70%" }} />
            </div>
          </div>

          <div className="dt-mn-shield-pips" aria-label={`剩余守夜护盾 ${shields} 层`}>
            {Array.from({ length: maxShields }, (_, i) => (
              <span
                key={i}
                className={"dt-mn-shield-pip" + (i < shields ? " is-intact" : " is-broken")}
              >
                <Shield size={13} aria-hidden="true" />
              </span>
            ))}
          </div>
        </div>

        {/* Dual-window ambush / Night Phase callout chip (reserved height to prevent layout jump) */}
        <div className="dt-mn-alert-slot" aria-live="polite">
          {ambushBanner && <span className="dt-mn-alert-chip">{ambushBanner}</span>}
        </div>

        {/* 3 Gothic Moonlit Manor Windows */}
        <div className="dt-mn-windows" role="group" aria-label="暗夜宅邸三扇高窗">
          {MANOR_WINDOWS.map((win) => {
            const ev = lanes[win.idx];
            const stagger = staggers[win.idx];
            const isStaggered = Boolean(stagger);
            const phase = ev?.phase || "idle";
            const kind = ev?.kind || "";
            const isAssassin = phase === "active" && kind === "assassin";
            const isServant = phase === "active" && kind === "servant";
            const isTelegraph = phase === "telegraph";
            const isParried = phase === "parried";
            const isBreach = phase === "breach";

            return (
              <button
                key={win.idx}
                type="button"
                className={[
                  "dt-mn-window",
                  isTelegraph ? "is-telegraph" : "",
                  isAssassin ? "is-assassin" : "",
                  isServant ? "is-servant" : "",
                  isParried ? "is-parried" : "",
                  isBreach ? "is-breach" : "",
                  isStaggered ? "is-staggered" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-label={`${win.label}（快捷键 ${win.key}）`}
                onPointerDown={(e) => {
                  if (e.pointerType === "mouse" && e.button !== 0) return;
                  e.preventDefault();
                  tapWindow(win.idx);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    tapWindow(win.idx);
                  }
                }}
              >
                {/* Gothic arched glass pane + moonlight sheen + iron mullions */}
                <span className="dt-mn-glass" aria-hidden="true" />
                <span className="dt-mn-mullions" aria-hidden="true" />

                {/* Drapery curtains that rustle on 0.22s telegraph */}
                <span className="dt-mn-curtain dt-mn-curtain-l" aria-hidden="true" />
                <span className="dt-mn-curtain dt-mn-curtain-r" aria-hidden="true" />

                {/* Anti-mash dim crimson stagger ripple */}
                {isStaggered && (
                  <span key={stagger.id} className="dt-mn-stagger-ripple" aria-hidden="true" />
                )}

                {/* Header inside arch */}
                <span className="dt-mn-win-head">
                  <span className="dt-mn-keycap">{win.key}</span>
                  <span className="dt-mn-win-label">{win.label}</span>
                </span>

                {/* Dynamic window interior */}
                <span className="dt-mn-actor-wrap">
                  {isTelegraph && (
                    <span className="dt-mn-telegraph-shadow" aria-hidden="true">
                      <span className="dt-mn-shadow-pulse" />
                      <small className="dt-mn-shadow-note">帘动…</small>
                    </span>
                  )}

                  {isAssassin && (
                    <span key={ev.id} className="dt-mn-actor is-assassin">
                      <span className="dt-mn-emblem is-assassin">
                        <TrialPropGlyph kind="assassin" size={32} />
                      </span>
                      <b className="dt-mn-call">
                        {isStaggered ? "失衡锁窗！" : "刺客 · 防壁！"}
                      </b>
                    </span>
                  )}

                  {isServant && (
                    <span key={ev.id} className="dt-mn-actor is-servant">
                      <span className="dt-mn-emblem is-servant">
                        <TrialPropGlyph kind="servant" size={32} />
                      </span>
                      <b className="dt-mn-call">提灯侍从 · 放行</b>
                    </span>
                  )}

                  {isParried && (
                    <span key={ev.id} className="dt-mn-nen-wall" aria-hidden="true">
                      <HexBarrierSvg />
                      <span className="dt-mn-hex-ring" />
                      <b className="dt-mn-wall-stamp">
                        {ev.combo >= 2 ? `防壁 ×${ev.combo}` : "防壁！"}
                      </b>
                    </span>
                  )}

                  {isBreach && (
                    <span key={ev.id} className="dt-mn-breach-fx" aria-hidden="true">
                      <b className="dt-mn-breach-stamp">
                        {ev.reason === "decoy" ? "误拦侍从" : "破窗遭袭"}
                      </b>
                    </span>
                  )}

                  {phase === "idle" && isStaggered && (
                    <span key={stagger.id} className="dt-mn-stagger-fx" aria-hidden="true">
                      <b className="dt-mn-stagger-stamp">挥空失衡</b>
                      <small className="dt-mn-stagger-sub">防壁锁死</small>
                    </span>
                  )}

                  {phase === "idle" && !isStaggered && <small className="dt-mn-idle">夜寂</small>}
                </span>

                {/* Reaction countdown bar for active assassin OR 0.65s stagger recovery bar */}
                <span className="dt-mn-ttl-slot" aria-hidden="true">
                  {isAssassin ? (
                    <span
                      key={ev.id}
                      className="dt-mn-ttl-bar"
                      style={{ animationDuration: `${ev.ttl}ms` }}
                    />
                  ) : isStaggered ? (
                    <span
                      key={`stag-${stagger.id}`}
                      className="dt-mn-ttl-bar is-stagger"
                      style={{ animationDuration: `${STAGGER_MS}ms` }}
                    />
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <p className="dt-feedback" aria-live="polite">
        {feedback}
      </p>
    </div>
  );
}
