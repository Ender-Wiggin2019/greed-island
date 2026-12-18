import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Search,
  Sparkles,
  Wind,
  Zap,
} from "lucide-react";
import { TrialArtSprite, TrialSceneBackdrop } from "../TrialSceneBackdrop";
import {
  playAngelBreath,
  playBubbleMistake,
  playBubblePop,
  playClick,
  playDialClick,
  playGainMaterialize,
  playRadarAlert,
  playResonance,
  playSpellCast,
  playStampThud,
} from "../../../utils/sound";
import "../../../styles/trials-group-c-genie.css";

const RUB_TRAVEL_PX = 28;
const RUB_REVERSAL_PX = 16;
const OVERHEAT_GRACE_MS = 110;
const OVERHEAT_ZAP_COOLDOWN_MS = 550;
const OVERHEAT_MOVE_THRESHOLD_PX = 36;
const CPS_WINDOW_MS = 1200;
const COMBO_DECAY_MS = 1350;
const FRENZY_WINDOW_MS = 5000;

/* Non-overlapping Wish-Spark orbit slots inside safe bounds (zero 360px clipping) */
const SPARK_SLOTS = [
  { xPct: 18, yPct: 36 },
  { xPct: 82, yPct: 38 },
  { xPct: 16, yPct: 58 },
  { xPct: 84, yPct: 58 },
  { xPct: 33, yPct: 28 },
  { xPct: 64, yPct: 34 },
  { xPct: 24, yPct: 70 },
  { xPct: 76, yPct: 70 },
];

const RUB_CALLOUTS_LOW = ["好痒！再快点！", "快擦！困着呢！", "再使劲点呀！"];
const RUB_CALLOUTS_MID = ["对对对就这力道！", "热起来啦！", "手速不错嘛！"];
const RUB_CALLOUTS_HIGH = ["哈哈要出来啦！", "冲呀就差一点！", "手速爆表啦！"];
const TAP_CALLOUTS = ["连点碎金火花！", "狂点别停手！", "就是这股劲！"];

function getStageConfig(difficulty) {
  if (difficulty >= 3) {
    return {
      stage: 3,
      timeLimitSec: 20,
      targetEnergy: 162,
      overheatCount: 3,
      overheatWarnMs: 850,
      overheatHoldMs: 1150,
      overheatBonusPct: 7,
      overheatPenaltyPct: 5,
      rubHeatPerStroke: 6.2,
      rubEnergyPerStroke: 0.84,
      rubClickHeat: 2.0,
      rubClickEnergy: 0.3,
      tapDurationMs: 4000,
      sparkCount: 3,
      sparkEnergy: 5.8,
      lampTapEnergy: 1.44,
      frenzyMult: 1.4,
    };
  }
  if (difficulty === 2) {
    return {
      stage: 2,
      timeLimitSec: 22,
      targetEnergy: 132,
      overheatCount: 2,
      overheatWarnMs: 850,
      overheatHoldMs: 1150,
      overheatBonusPct: 7,
      overheatPenaltyPct: 5,
      rubHeatPerStroke: 5.5,
      rubEnergyPerStroke: 0.88,
      rubClickHeat: 1.8,
      rubClickEnergy: 0.31,
      tapDurationMs: 4300,
      sparkCount: 3,
      sparkEnergy: 4.9,
      lampTapEnergy: 1.56,
      frenzyMult: 1.0,
    };
  }
  return {
    stage: 1,
    timeLimitSec: 24,
    targetEnergy: 100,
    overheatCount: 0,
    overheatWarnMs: 850,
    overheatHoldMs: 1150,
    overheatBonusPct: 7,
    overheatPenaltyPct: 5,
    rubHeatPerStroke: 5.8,
    rubEnergyPerStroke: 0.95,
    rubClickHeat: 1.9,
    rubClickEnergy: 0.34,
    tapDurationMs: 4700,
    sparkCount: 2,
    sparkEnergy: 4.0,
    lampTapEnergy: 1.48,
    frenzyMult: 1.0,
  };
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function pickSparkSlot(occupiedSlots, excludeSlot = -1) {
  const occupiedCoords = occupiedSlots.map((idx) => SPARK_SLOTS[idx]).filter(Boolean);
  const candidates = [];
  for (let i = 0; i < SPARK_SLOTS.length; i += 1) {
    if (i === excludeSlot || occupiedSlots.includes(i)) continue;
    const pt = SPARK_SLOTS[i];
    const farEnough = occupiedCoords.every((o) => Math.hypot(o.xPct - pt.xPct, o.yPct - pt.yPct) >= 20);
    if (farEnough) candidates.push(i);
  }
  if (candidates.length > 0) return pickRandom(candidates);
  const fallback = SPARK_SLOTS.map((_, idx) => idx).filter((i) => !occupiedSlots.includes(i));
  return fallback.length > 0 ? pickRandom(fallback) : Math.floor(Math.random() * SPARK_SLOTS.length);
}

/**
 * 015 任性魔神 · 云巅擦灯 · 极限手速唤魔神
 * Pure tactile speed game: Rub the Magic Lamp -> Erupt into Rapid-Click & Wish-Spark Burst
 * (+ Stage 2/3 Overheat stop-sign cool-downs & Stage 3 Final-5s ×1.4 Frenzy).
 */
export default function GenieAuditGame({ difficulty = 1, perkActive = false, onWin, onFail }) {
  const uid = useId().replace(/:/g, "");
  const config = useMemo(() => getStageConfig(difficulty), [difficulty]);
  const warnDurationMs = config.overheatWarnMs + (perkActive ? 300 : 0);
  const perkEnergyMult = perkActive ? 1.18 : 1.0;

  // Explicit state unions
  const [gameStatus, setGameStatus] = useState("playing"); // playing | victory | defeat
  const [actionPhase, setActionPhase] = useState("rub"); // rub | tap | warn | overheat
  const [progressPct, setProgressPct] = useState(0);
  const [rubHeatPct, setRubHeatPct] = useState(0);
  const [tenthsLeft, setTenthsLeft] = useState(config.timeLimitSec * 10);
  const [phaseTenths, setPhaseTenths] = useState(0);
  const [cpsDisplay, setCpsDisplay] = useState("0.0");
  const [speedTier, setSpeedTier] = useState("cool"); // cool | warm | blazing
  const [combo, setCombo] = useState(0);
  const [isFrenzy, setIsFrenzy] = useState(false);
  const [genieMood, setGenieMood] = useState("sleeping"); // sleeping | waking | hyped | warn | overheat | zapped | victory | defeat
  const [callout, setCallout] = useState("快擦！本魔神困着呢");
  const [progressBurst, setProgressBurst] = useState(null); // { token, text, kind }
  const [stageFlash, setStageFlash] = useState(null); // null | erupt | cool | zap
  const [sparks, setSparks] = useState([]); // [{ id, slotIdx, xPct, yPct, bobDelay }]
  const [fxParticles, setFxParticles] = useState([]); // friction sparks
  const [fxSmoke, setFxSmoke] = useState([]); // turquoise smoke puffs
  const [fxRings, setFxRings] = useState([]); // radial shockwave rings
  const [fxPopups, setFxPopups] = useState([]); // floating text popups

  // DOM refs for locked 60fps transforms without React churn
  const stageRef = useRef(null);
  const progressFillRef = useRef(null);
  const phaseBarFillRef = useRef(null);
  const heatRingRef = useRef(null);
  const lampBodyRef = useRef(null);
  const genieRiseRef = useRef(null);
  const smokePlumeRef = useRef(null);

  // Authoritative mutable refs mirrored for RAF & input handlers
  const doneRef = useRef(false);
  const actionPhaseRef = useRef("rub");
  const energyRef = useRef(0);
  const rubHeatRef = useRef(0);
  const deadlineRef = useRef(0);
  const phaseEndAtRef = useRef(0);
  const phaseDurationRef = useRef(0);
  const overheatStartedAtRef = useRef(0);
  const overheatCleanRef = useRef(true);
  const overheatMoveAccumRef = useRef(0);
  const lastZapAtRef = useRef(0);
  const overheatsTriggeredRef = useRef(0);
  const rubBurstsCompletedRef = useRef(0);
  const tapBurstsCompletedRef = useRef(0);
  const nextPhaseAfterOverheatRef = useRef("rub");
  const isFrenzyRef = useRef(false);
  const comboRef = useRef(0);
  const lastActionAtRef = useRef(0);
  const actionTimestampsRef = useRef([]);
  const smoothCpsRef = useRef(0);
  const lastKeyRef = useRef(null);
  const lastRubSfxAtRef = useRef(0);
  const lastRubHintAtRef = useRef(0);
  const lastCalloutAtRef = useRef(0);
  const sparksRef = useRef([]);
  const nextIdRef = useRef(1);
  const pointerRef = useRef({
    hasPos: false,
    x: 0,
    y: 0,
    lastDir: 0,
    dirTravel: 0,
    accumPx: 0,
    touchActive: false,
    touchDownMoved: false,
    touchDownPhase: "rub",
    touchDownPoint: { xPct: 50, yPct: 72 },
  });
  const lampPhysRef = useRef({
    tilt: 0,
    tiltVel: 0,
    squash: 0,
    squashVel: 0,
    glow: 0,
  });
  const timeoutsRef = useRef(new Set());
  const onWinRef = useRef(onWin);
  const onFailRef = useRef(onFail);
  onWinRef.current = onWin;
  onFailRef.current = onFail;

  const scheduleTimeout = useCallback((fn, ms) => {
    const id = window.setTimeout(() => {
      timeoutsRef.current.delete(id);
      fn();
    }, ms);
    timeoutsRef.current.add(id);
    return id;
  }, []);

  useEffect(() => {
    return () => {
      timeoutsRef.current.forEach((id) => window.clearTimeout(id));
      timeoutsRef.current.clear();
    };
  }, []);

  const flashStage = useCallback(
    (kind, durationMs = 360) => {
      setStageFlash(kind);
      scheduleTimeout(() => {
        setStageFlash((cur) => (cur === kind ? null : cur));
      }, durationMs);
    },
    [scheduleTimeout],
  );

  const pushProgressBurst = useCallback(
    (text, kind = "gain") => {
      const token = `pb-${nextIdRef.current++}`;
      setProgressBurst({ token, text, kind });
      scheduleTimeout(() => {
        setProgressBurst((cur) => (cur?.token === token ? null : cur));
      }, 620);
    },
    [scheduleTimeout],
  );

  const pushPopup = useCallback(
    (xPct, yPct, text, kind = "gold") => {
      const id = nextIdRef.current++;
      setFxPopups((prev) => [...prev.slice(-5), { id, xPct, yPct, text, kind }]);
      scheduleTimeout(() => {
        setFxPopups((prev) => prev.filter((item) => item.id !== id));
      }, 680);
    },
    [scheduleTimeout],
  );

  const pushRing = useCallback(
    (xPct, yPct, kind = "gold") => {
      const id = nextIdRef.current++;
      setFxRings((prev) => [...prev.slice(-3), { id, xPct, yPct, kind }]);
      scheduleTimeout(() => {
        setFxRings((prev) => prev.filter((item) => item.id !== id));
      }, 480);
    },
    [scheduleTimeout],
  );

  const pushParticles = useCallback(
    (xPct, yPct, count = 3, kind = "gold") => {
      const batch = [];
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.9;
        const dist = 24 + Math.random() * 34;
        batch.push({
          id: nextIdRef.current++,
          xPct,
          yPct,
          dx: Math.cos(angle) * dist,
          dy: Math.sin(angle) * dist - 14,
          kind,
        });
      }
      setFxParticles((prev) => [...prev.slice(-(14 - batch.length)), ...batch]);
      const ids = new Set(batch.map((b) => b.id));
      scheduleTimeout(() => {
        setFxParticles((prev) => prev.filter((item) => !ids.has(item.id)));
      }, 460);
    },
    [scheduleTimeout],
  );

  const pushSmokePuff = useCallback(
    (kind = "azure") => {
      const id = nextIdRef.current++;
      const dx = (Math.random() - 0.5) * 44;
      setFxSmoke((prev) => [...prev.slice(-5), { id, dx, kind }]);
      scheduleTimeout(() => {
        setFxSmoke((prev) => prev.filter((item) => item.id !== id));
      }, 720);
    },
    [scheduleTimeout],
  );

  const updateMoodFromProgress = useCallback((pct, overrideMood = null) => {
    if (overrideMood) {
      setGenieMood(overrideMood);
      return;
    }
    if (pct >= 62) setGenieMood("hyped");
    else if (pct >= 20) setGenieMood("waking");
    else setGenieMood("sleeping");
  }, []);

  const maybeUpdateCallout = useCallback((text, force = false) => {
    const now = performance.now();
    if (!force && now - lastCalloutAtRef.current < 1350) return;
    lastCalloutAtRef.current = now;
    setCallout(text);
  }, []);

  const spawnInitialSparks = useCallback(() => {
    const used = [];
    const list = [];
    for (let i = 0; i < config.sparkCount; i += 1) {
      const slotIdx = pickSparkSlot(used);
      used.push(slotIdx);
      const pt = SPARK_SLOTS[slotIdx];
      list.push({
        id: nextIdRef.current++,
        slotIdx,
        xPct: pt.xPct,
        yPct: pt.yPct,
        bobDelay: i * 0.28,
      });
    }
    sparksRef.current = list;
    setSparks(list);
  }, [config.sparkCount]);

  const clearSparks = useCallback(() => {
    sparksRef.current = [];
    setSparks([]);
  }, []);

  const enterRubPhase = useCallback(
    (now) => {
      actionPhaseRef.current = "rub";
      rubHeatRef.current = 0;
      phaseEndAtRef.current = 0;
      phaseDurationRef.current = 0;
      overheatMoveAccumRef.current = 0;
      clearSparks();
      setActionPhase("rub");
      setRubHeatPct(0);
      setPhaseTenths(0);
      const pct = Math.min(100, Math.round((energyRef.current / config.targetEnergy) * 100));
      updateMoodFromProgress(pct);
      maybeUpdateCallout(
        pct >= 62 ? pickRandom(RUB_CALLOUTS_HIGH) : pct >= 20 ? pickRandom(RUB_CALLOUTS_MID) : pickRandom(RUB_CALLOUTS_LOW),
        true,
      );
      if (phaseBarFillRef.current) {
        phaseBarFillRef.current.style.transform = "scaleX(0)";
      }
      lastActionAtRef.current = now;
    },
    [clearSparks, config.targetEnergy, maybeUpdateCallout, updateMoodFromProgress],
  );

  const enterTapPhase = useCallback(
    (now) => {
      actionPhaseRef.current = "tap";
      rubHeatRef.current = 100;
      phaseEndAtRef.current = now + config.tapDurationMs;
      phaseDurationRef.current = config.tapDurationMs;
      setActionPhase("tap");
      setRubHeatPct(100);
      setPhaseTenths(Math.ceil(config.tapDurationMs / 100));
      if (phaseBarFillRef.current) {
        phaseBarFillRef.current.style.transform = "scaleX(1)";
      }
      spawnInitialSparks();
      flashStage("erupt", 420);
      pushRing(50, 74, "erupt");
      pushParticles(50, 68, 7, "gold");
      pushSmokePuff("gold");
      pushPopup(50, 52, "嘭!! 狂点爆发!", "erupt");
      lampPhysRef.current.squash = -0.22;
      lampPhysRef.current.glow = 1;
      setGenieMood("hyped");
      maybeUpdateCallout(pickRandom(TAP_CALLOUTS), true);
      playResonance(true);
      playGainMaterialize();
      lastActionAtRef.current = now;
    },
    [
      config.tapDurationMs,
      flashStage,
      maybeUpdateCallout,
      pushParticles,
      pushPopup,
      pushRing,
      pushSmokePuff,
      spawnInitialSparks,
    ],
  );

  const enterWarnPhase = useCallback(
    (now, nextPhaseAfter) => {
      actionPhaseRef.current = "warn";
      nextPhaseAfterOverheatRef.current = nextPhaseAfter;
      overheatsTriggeredRef.current += 1;
      phaseEndAtRef.current = now + warnDurationMs;
      phaseDurationRef.current = warnDurationMs;
      clearSparks();
      setActionPhase("warn");
      setPhaseTenths(Math.ceil(warnDurationMs / 100));
      if (phaseBarFillRef.current) {
        phaseBarFillRef.current.style.transform = "scaleX(1)";
      }
      setGenieMood("warn");
      maybeUpdateCallout("灯烫！准备停手！", true);
      playRadarAlert(3);
    },
    [clearSparks, maybeUpdateCallout, warnDurationMs],
  );

  const enterOverheatPhase = useCallback(
    (now) => {
      actionPhaseRef.current = "overheat";
      overheatStartedAtRef.current = now;
      overheatCleanRef.current = true;
      overheatMoveAccumRef.current = 0;
      phaseEndAtRef.current = now + config.overheatHoldMs;
      phaseDurationRef.current = config.overheatHoldMs;
      setActionPhase("overheat");
      setPhaseTenths(Math.ceil(config.overheatHoldMs / 100));
      if (phaseBarFillRef.current) {
        phaseBarFillRef.current.style.transform = "scaleX(1)";
      }
      setGenieMood("overheat");
      maybeUpdateCallout("烫手！快松手！", true);
      playSpellCast("block");
    },
    [config.overheatHoldMs, maybeUpdateCallout],
  );

  const applyEnergyDelta = useCallback(
    (rawDelta, { burstLabel = null, burstKind = "gain" } = {}) => {
      if (doneRef.current) return false;
      const nextEnergy = clamp(energyRef.current + rawDelta, 0, config.targetEnergy);
      energyRef.current = nextEnergy;
      const frac = nextEnergy / config.targetEnergy;
      const pct = Math.min(100, Math.floor(frac * 100));

      if (progressFillRef.current) {
        progressFillRef.current.style.transform = `scaleX(${frac.toFixed(4)})`;
      }
      setProgressPct(pct);

      if (burstLabel) {
        pushProgressBurst(burstLabel, burstKind);
      }

      if (nextEnergy >= config.targetEnergy) {
        doneRef.current = true;
        clearSparks();
        setProgressPct(100);
        if (progressFillRef.current) {
          progressFillRef.current.style.transform = "scaleX(1)";
        }
        setGameStatus("victory");
        setGenieMood("victory");
        setCallout("哈哈本魔神登场！");
        flashStage("erupt", 620);
        pushRing(50, 58, "erupt");
        pushParticles(50, 46, 10, "gold");
        pushSmokePuff("gold");
        pushPopup(50, 36, "唤魔成功!! 100%", "erupt");
        playAngelBreath();
        playGainMaterialize();
        scheduleTimeout(() => onWinRef.current?.(), 520);
        return true;
      }
      return false;
    },
    [
      clearSparks,
      config.targetEnergy,
      flashStage,
      pushParticles,
      pushPopup,
      pushProgressBurst,
      pushRing,
      pushSmokePuff,
      scheduleTimeout,
    ],
  );

  const recordSpeedAction = useCallback((now) => {
    actionTimestampsRef.current.push(now);
    lastActionAtRef.current = now;
    comboRef.current += 1;
    setCombo(comboRef.current);
  }, []);

  const triggerOverheatZap = useCallback(
    (now, xPct = 50, yPct = 66) => {
      if (doneRef.current || actionPhaseRef.current !== "overheat") return;
      if (now - overheatStartedAtRef.current < OVERHEAT_GRACE_MS) return;
      if (now - lastZapAtRef.current < OVERHEAT_ZAP_COOLDOWN_MS) return;

      lastZapAtRef.current = now;
      overheatCleanRef.current = false;
      overheatMoveAccumRef.current = 0;
      comboRef.current = 0;
      setCombo(0);

      const penaltyEnergy = (config.overheatPenaltyPct / 100) * config.targetEnergy;
      applyEnergyDelta(-penaltyEnergy, {
        burstLabel: `-${config.overheatPenaltyPct}%`,
        burstKind: "loss",
      });
      lampPhysRef.current.tilt = (Math.random() < 0.5 ? -1 : 1) * 14;
      lampPhysRef.current.squash = -0.18;
      flashStage("zap", 550);
      setGenieMood("zapped");
      maybeUpdateCallout("哈哈烫到爪了吧！", true);
      pushRing(xPct, yPct, "zap");
      pushParticles(xPct, yPct, 6, "zap");
      pushPopup(xPct, Math.max(24, yPct - 12), `烫手! -${config.overheatPenaltyPct}%`, "zap");
      playBubbleMistake();
      playSpellCast("break");
    },
    [
      applyEnergyDelta,
      config.overheatPenaltyPct,
      config.targetEnergy,
      flashStage,
      maybeUpdateCallout,
      pushParticles,
      pushPopup,
      pushRing,
    ],
  );

  const currentMultiplier = useCallback(() => {
    const frenzy = isFrenzyRef.current ? config.frenzyMult : 1.0;
    return perkEnergyMult * frenzy;
  }, [config.frenzyMult, perkEnergyMult]);

  const completeRubBurst = useCallback(
    (now) => {
      rubBurstsCompletedRef.current += 1;
      const remMs = deadlineRef.current - now;
      const shouldMidOverheat =
        config.stage >= 3 &&
        rubBurstsCompletedRef.current === 2 &&
        overheatsTriggeredRef.current < config.overheatCount &&
        remMs >= 2600;
      if (shouldMidOverheat) {
        enterWarnPhase(now, "tap");
      } else {
        enterTapPhase(now);
      }
    },
    [config.overheatCount, config.stage, enterTapPhase, enterWarnPhase],
  );

  const executeRubStroke = useCallback(
    (dir, xPct = 50, yPct = 70) => {
      if (doneRef.current) return;
      const now = performance.now();
      const phase = actionPhaseRef.current;

      if (phase === "overheat") {
        triggerOverheatZap(now, xPct, yPct);
        return;
      }
      if (phase !== "rub") return;

      recordSpeedAction(now);
      const gain = config.rubEnergyPerStroke * currentMultiplier();
      const won = applyEnergyDelta(gain);
      if (won) return;

      // Physical lamp tilt + glow + friction sparks
      const phys = lampPhysRef.current;
      phys.tilt = clamp(phys.tilt + dir * 8.5, -13, 13);
      phys.squash = Math.min(0.08, phys.squash + 0.045);
      phys.glow = Math.min(1, phys.glow + 0.32);

      // Update friction heat
      const nextHeat = clamp(rubHeatRef.current + config.rubHeatPerStroke, 0, 100);
      rubHeatRef.current = nextHeat;
      setRubHeatPct(Math.round(nextHeat));
      if (phaseBarFillRef.current) {
        phaseBarFillRef.current.style.transform = `scaleX(${(nextHeat / 100).toFixed(4)})`;
      }

      // Crisp ascending audio (throttled cleanly at 55ms)
      if (now - lastRubSfxAtRef.current >= 55) {
        lastRubSfxAtRef.current = now;
        const pan = clamp((xPct - 50) / 50, -0.7, 0.7);
        if (comboRef.current % 3 === 0) {
          playBubblePop("red", comboRef.current % 10, pan);
        } else {
          playDialClick();
        }
      }

      pushParticles(xPct, yPct, 2, nextHeat >= 70 ? "gold" : "azure");
      if (comboRef.current % 4 === 0) {
        pushSmokePuff(nextHeat >= 75 ? "gold" : "azure");
      }

      const pct = Math.min(100, Math.round((energyRef.current / config.targetEnergy) * 100));
      updateMoodFromProgress(pct);
      if (comboRef.current % 9 === 0) {
        const pool = pct >= 62 ? RUB_CALLOUTS_HIGH : pct >= 20 ? RUB_CALLOUTS_MID : RUB_CALLOUTS_LOW;
        maybeUpdateCallout(pickRandom(pool));
      }

      // Friction Heat Full -> ERUPT into TAP Burst (or Stage 3 mid-overheat #2!)
      if (nextHeat >= 100) {
        completeRubBurst(now);
      }
    },
    [
      applyEnergyDelta,
      completeRubBurst,
      config.rubEnergyPerStroke,
      config.rubHeatPerStroke,
      config.targetEnergy,
      currentMultiplier,
      maybeUpdateCallout,
      pushParticles,
      pushSmokePuff,
      recordSpeedAction,
      triggerOverheatZap,
      updateMoodFromProgress,
    ],
  );

  const executeLampTap = useCallback(
    (xPct = 50, yPct = 74) => {
      if (doneRef.current) return;
      const now = performance.now();
      const phase = actionPhaseRef.current;

      if (phase === "overheat") {
        triggerOverheatZap(now, xPct, yPct);
        return;
      }

      if (phase === "warn") {
        // Safe during warning window — gentle click acknowledgement only
        playClick();
        return;
      }

      if (phase === "rub") {
        // Gentle mini-spark (0.35x power) + clear directional nudge so clicks never feel dead
        recordSpeedAction(now);
        const gain = config.rubClickEnergy * currentMultiplier();
        const won = applyEnergyDelta(gain);
        if (won) return;

        const nextHeat = clamp(rubHeatRef.current + config.rubClickHeat, 0, 100);
        rubHeatRef.current = nextHeat;
        setRubHeatPct(Math.round(nextHeat));
        if (phaseBarFillRef.current) {
          phaseBarFillRef.current.style.transform = `scaleX(${(nextHeat / 100).toFixed(4)})`;
        }

        lampPhysRef.current.squash = -0.09;
        lampPhysRef.current.glow = Math.min(1, lampPhysRef.current.glow + 0.16);
        pushParticles(xPct, yPct, 2, "azure");
        playClick();

        if (now - lastRubHintAtRef.current >= 950) {
          lastRubHintAtRef.current = now;
          pushPopup(50, 56, "左右滑动摩擦更快!", "hint");
        }
        if (nextHeat >= 100) {
          completeRubBurst(now);
        }
        return;
      }

      // PHASE B · TAP Burst rapid lamp click!
      recordSpeedAction(now);
      const gain = config.lampTapEnergy * currentMultiplier();
      const pctGain = Math.max(1, Math.round((gain / config.targetEnergy) * 1000) / 10);
      const won = applyEnergyDelta(gain, {
        burstLabel: `+${pctGain.toFixed(1)}%`,
        burstKind: "gain",
      });
      if (won) return;

      // Instant squash-and-stretch spring + shockwave ring + particles
      lampPhysRef.current.squash = -0.17;
      lampPhysRef.current.tilt = (Math.random() - 0.5) * 9;
      lampPhysRef.current.glow = 1;
      const pan = clamp((xPct - 50) / 50, -0.7, 0.7);
      if (comboRef.current % 2 === 0) {
        playBubblePop("red", comboRef.current % 10, pan);
      } else {
        playStampThud();
      }

      pushRing(xPct, yPct, "gold");
      pushParticles(xPct, yPct, 3, "gold");
      if (comboRef.current % 3 === 0) {
        pushSmokePuff("gold");
      }
      pushPopup(
        clamp(xPct + (Math.random() - 0.5) * 12, 16, 84),
        clamp(yPct - 12, 22, 68),
        `+${pctGain.toFixed(1)}%`,
        "gold",
      );
    },
    [
      applyEnergyDelta,
      completeRubBurst,
      config.lampTapEnergy,
      config.rubClickEnergy,
      config.rubClickHeat,
      config.targetEnergy,
      currentMultiplier,
      pushParticles,
      pushPopup,
      pushRing,
      pushSmokePuff,
      recordSpeedAction,
      triggerOverheatZap,
    ],
  );

  const handlePopSpark = useCallback(
    (sparkId) => {
      if (doneRef.current || actionPhaseRef.current !== "tap") return;
      const target = sparksRef.current.find((s) => s.id === sparkId);
      if (!target) return;

      const now = performance.now();
      recordSpeedAction(now);
      const gain = config.sparkEnergy * currentMultiplier();
      const pctGain = Math.max(1, Math.round((gain / config.targetEnergy) * 1000) / 10);
      const won = applyEnergyDelta(gain, {
        burstLabel: `+${pctGain.toFixed(1)}%`,
        burstKind: "spark",
      });

      const pan = clamp((target.xPct - 50) / 50, -0.7, 0.7);
      playBubblePop("white", comboRef.current % 10, pan);
      lampPhysRef.current.squash = -0.13;
      lampPhysRef.current.glow = 1;
      pushRing(target.xPct, target.yPct, "spark");
      pushParticles(target.xPct, target.yPct, 6, "gold");
      pushPopup(target.xPct, Math.max(18, target.yPct - 8), `✦ +${pctGain.toFixed(1)}%`, "spark");

      if (won) return;

      // Remove hit spark & immediately respawn a fresh one at a clean non-overlapping slot
      const remaining = sparksRef.current.filter((s) => s.id !== sparkId);
      sparksRef.current = remaining;
      setSparks(remaining);

      const freedSlot = target.slotIdx;
      scheduleTimeout(() => {
        if (doneRef.current || actionPhaseRef.current !== "tap") return;
        const cur = sparksRef.current;
        if (cur.length >= config.sparkCount) return;
        const occupied = cur.map((s) => s.slotIdx);
        const nextSlot = pickSparkSlot(occupied, freedSlot);
        const pt = SPARK_SLOTS[nextSlot];
        const fresh = {
          id: nextIdRef.current++,
          slotIdx: nextSlot,
          xPct: pt.xPct,
          yPct: pt.yPct,
          bobDelay: Math.random() * 0.6,
        };
        const nextList = [...cur, fresh];
        sparksRef.current = nextList;
        setSparks(nextList);
      }, 125);
    },
    [
      applyEnergyDelta,
      config.sparkCount,
      config.sparkEnergy,
      config.targetEnergy,
      currentMultiplier,
      pushParticles,
      pushPopup,
      pushRing,
      recordSpeedAction,
      scheduleTimeout,
    ],
  );

  // Unified 60fps RAF loop: countdown clock, phase transitions, speedometer CPS, spring physics
  useEffect(() => {
    const now0 = performance.now();
    deadlineRef.current = now0 + config.timeLimitSec * 1000;
    lastActionAtRef.current = now0;

    let raf = 0;
    let lastTs = now0;
    let lastTenths = config.timeLimitSec * 10;
    let lastPhaseTenths = 0;
    let lastCpsPaint = now0;

    const tick = (now) => {
      if (doneRef.current) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      // 1. Main Countdown Timer
      const remMs = Math.max(0, deadlineRef.current - now);
      const nextTenths = Math.ceil(remMs / 100);
      if (nextTenths !== lastTenths) {
        lastTenths = nextTenths;
        setTenthsLeft(nextTenths);
      }

      // Stage 3 Last-5s Frenzy trigger
      if (config.frenzyMult > 1 && remMs <= FRENZY_WINDOW_MS && remMs > 0 && !isFrenzyRef.current) {
        isFrenzyRef.current = true;
        setIsFrenzy(true);
        pushPopup(50, 34, `极限狂燃 ×${config.frenzyMult}!`, "erupt");
        playResonance(true);
      }

      if (remMs <= 0) {
        doneRef.current = true;
        clearSparks();
        setGameStatus("defeat");
        setGenieMood("defeat");
        setCallout("慢半拍，回灯睡咯！");
        playBubbleMistake();
        scheduleTimeout(() => onFailRef.current?.(), 360);
        return;
      }

      // 2. Timed Phase Transitions (TAP -> WARN/RUB, WARN -> OVERHEAT, OVERHEAT -> COOL BONUS + NEXT)
      const phase = actionPhaseRef.current;
      if (phase === "tap" || phase === "warn" || phase === "overheat") {
        const phaseRem = Math.max(0, phaseEndAtRef.current - now);
        const frac = phaseDurationRef.current > 0 ? phaseRem / phaseDurationRef.current : 0;
        if (phaseBarFillRef.current) {
          phaseBarFillRef.current.style.transform = `scaleX(${frac.toFixed(4)})`;
        }
        const pTenths = Math.ceil(phaseRem / 100);
        if (pTenths !== lastPhaseTenths) {
          lastPhaseTenths = pTenths;
          setPhaseTenths(pTenths);
        }

        if (phaseRem <= 0) {
          if (phase === "tap") {
            tapBurstsCompletedRef.current += 1;
            const shouldOverheat =
              overheatsTriggeredRef.current < config.overheatCount &&
              remMs >= 2500;
            if (shouldOverheat) {
              enterWarnPhase(now, "rub");
            } else {
              enterRubPhase(now);
            }
          } else if (phase === "warn") {
            enterOverheatPhase(now);
          } else if (phase === "overheat") {
            if (overheatCleanRef.current) {
              const bonusEnergy = (config.overheatBonusPct / 100) * config.targetEnergy;
              const won = applyEnergyDelta(bonusEnergy, {
                burstLabel: `+${config.overheatBonusPct}%`,
                burstKind: "cool",
              });
              flashStage("cool", 440);
              pushRing(50, 72, "cool");
              pushSmokePuff("cool");
              pushParticles(50, 62, 6, "azure");
              pushPopup(50, 44, `完美散热! +${config.overheatBonusPct}% 加速`, "cool");
              maybeUpdateCallout("爽！加速唤魔！", true);
              playGainMaterialize();
              if (won) return;
            }
            if (nextPhaseAfterOverheatRef.current === "tap") {
              enterTapPhase(now);
            } else {
              enterRubPhase(now);
            }
          }
        }
      }

      // 3. Rolling CPS Speedometer + Combo Decay (paused cleanly during warn/overheat!)
      const stamps = actionTimestampsRef.current;
      const cutoff = now - CPS_WINDOW_MS;
      while (stamps.length > 0 && stamps[0] < cutoff) {
        stamps.shift();
      }
      const rawCps = stamps.length / (CPS_WINDOW_MS / 1000);
      smoothCpsRef.current += (rawCps - smoothCpsRef.current) * Math.min(1, dt * 11);

      if (now - lastCpsPaint >= 80) {
        lastCpsPaint = now;
        const disp = smoothCpsRef.current < 0.05 ? 0 : smoothCpsRef.current;
        setCpsDisplay(disp.toFixed(1));
        setSpeedTier(disp >= 7.0 ? "blazing" : disp >= 4.0 ? "warm" : "cool");
      }

      if (
        comboRef.current > 0 &&
        phase !== "warn" &&
        phase !== "overheat" &&
        now - lastActionAtRef.current > COMBO_DECAY_MS
      ) {
        comboRef.current = 0;
        setCombo(0);
      }

      // 4. 60fps Physical Spring-Damper Lamp + Rising Genie + Heat Ring
      const phys = lampPhysRef.current;
      // Spring tilt toward 0
      const tiltAcc = -165 * phys.tilt - 17 * phys.tiltVel;
      phys.tiltVel += tiltAcc * dt;
      phys.tilt += phys.tiltVel * dt;
      // Spring squash toward 0
      const sqAcc = -240 * phys.squash - 18 * phys.squashVel;
      phys.squashVel += sqAcc * dt;
      phys.squash += phys.squashVel * dt;
      // Decay glow
      phys.glow = Math.max(0, phys.glow - dt * 1.9);

      if (lampBodyRef.current) {
        const sx = (1 - phys.squash).toFixed(4);
        const sy = (1 + phys.squash).toFixed(4);
        const rot = phys.tilt.toFixed(2);
        const lift = (phys.squash * 14).toFixed(2);
        lampBodyRef.current.style.transform = `translate3d(0, ${lift}px, 0) rotate(${rot}deg) scale(${sx}, ${sy})`;
      }

      if (heatRingRef.current) {
        const heatFrac = actionPhaseRef.current === "rub" ? rubHeatRef.current / 100 : 1;
        const ringScale = 0.72 + heatFrac * 0.36 + phys.glow * 0.08;
        const ringOp =
          actionPhaseRef.current === "rub"
            ? 0.24 + heatFrac * 0.68
            : actionPhaseRef.current === "overheat"
              ? 0.92
              : 0.76;
        heatRingRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${ringScale.toFixed(3)})`;
        heatRingRef.current.style.opacity = ringOp.toFixed(3);
      }

      if (genieRiseRef.current) {
        const pFrac = clamp(energyRef.current / config.targetEnergy, 0, 1);
        const riseY = 48 - pFrac * 54; // 48px tucked -> -6px towering!
        const riseScale = 0.72 + pFrac * 0.34;
        const riseOp = 0.72 + pFrac * 0.28;
        genieRiseRef.current.style.transform = `translate3d(-50%, ${riseY.toFixed(1)}px, 0) scale(${riseScale.toFixed(3)})`;
        genieRiseRef.current.style.opacity = riseOp.toFixed(3);
      }

      if (smokePlumeRef.current) {
        const pFrac = clamp(energyRef.current / config.targetEnergy, 0, 1);
        const speedBoost = clamp(smoothCpsRef.current / 9, 0, 1);
        const plumeScale = 0.88 + pFrac * 0.24 + speedBoost * 0.14;
        const plumeOp = 0.55 + pFrac * 0.35 + speedBoost * 0.1;
        smokePlumeRef.current.style.transform = `translate3d(-50%, 0, 0) scale(${plumeScale.toFixed(3)})`;
        smokePlumeRef.current.style.opacity = Math.min(1, plumeOp).toFixed(3);
      }

      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [
    applyEnergyDelta,
    clearSparks,
    config.frenzyMult,
    config.overheatBonusPct,
    config.overheatCount,
    config.targetEnergy,
    config.timeLimitSec,
    enterOverheatPhase,
    enterRubPhase,
    enterTapPhase,
    enterWarnPhase,
    flashStage,
    maybeUpdateCallout,
    pushParticles,
    pushPopup,
    pushRing,
    pushSmokePuff,
    scheduleTimeout,
  ]);

  // Keyboard Speedrunner Controls: A/D or ArrowLeft/ArrowRight to Rub, Space/Enter to Rapid-Tap
  useEffect(() => {
    const onKeyDown = (e) => {
      if (doneRef.current || e.repeat) return;
      const code = e.code;
      const key = e.key?.toLowerCase();

      const isLeft = code === "ArrowLeft" || key === "a";
      const isRight = code === "ArrowRight" || key === "d";
      const isTapKey = code === "Space" || code === "Enter";

      if (!isLeft && !isRight && !isTapKey) return;
      e.preventDefault();

      const now = performance.now();
      if (actionPhaseRef.current === "overheat") {
        triggerOverheatZap(now, 50, 68);
        return;
      }

      if (isLeft || isRight) {
        const dirKey = isLeft ? "left" : "right";
        const dir = isLeft ? -1 : 1;
        if (actionPhaseRef.current === "rub") {
          // Alternating left/right gives full rub stroke; same-side also nudges cleanly
          lastKeyRef.current = dirKey;
          executeRubStroke(dir, isLeft ? 40 : 60, 72);
        } else if (actionPhaseRef.current === "tap") {
          executeLampTap(isLeft ? 42 : 58, 72);
        }
        return;
      }

      if (isTapKey) {
        executeLampTap(50, 72);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [executeLampTap, executeRubStroke, triggerOverheatZap]);

  // Helper to convert pointer client coords to stage-relative px & percentage
  const getStagePoint = useCallback((e, fallbackRectEl = null) => {
    const stageEl = stageRef.current || fallbackRectEl;
    if (!stageEl) return { lx: 0, ly: 0, xPct: 50, yPct: 72 };
    const rect = stageEl.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    const xPct = clamp((lx / Math.max(1, rect.width)) * 100, 10, 90);
    const yPct = clamp((ly / Math.max(1, rect.height)) * 100, 14, 88);
    return { lx, ly, xPct, yPct };
  }, []);

  // Unified Rub Pointer Tracking (works on Stage AND bottom mobile Rub Strip!)
  const processRubMove = useCallback(
    (e, isBottomStrip = false) => {
      if (doneRef.current) return;
      const p = pointerRef.current;
      // Desktop mouse works on hover OR drag; touch/pen works while touching
      if (e.pointerType !== "mouse" && !p.touchActive && e.buttons === 0) return;

      const stagePoint = getStagePoint(e, e.currentTarget);
      const x = e.clientX;
      const y = e.clientY;

      if (!p.hasPos) {
        p.hasPos = true;
        p.x = x;
        p.y = y;
        p.lastDir = 0;
        p.dirTravel = 0;
        p.accumPx = 0;
        return;
      }

      const dx = x - p.x;
      const absDx = Math.abs(dx);
      p.x = x;
      p.y = y;

      // Ignore sub-2px sensor jitter or sudden cross-window jumps
      if (absDx < 2 || absDx > 180) return;

      if (p.touchActive && absDx >= 4) {
        p.touchDownMoved = true;
      }

      const fxX = isBottomStrip ? clamp(stagePoint.xPct, 20, 80) : stagePoint.xPct;
      const fxY = isBottomStrip ? 74 : stagePoint.yPct;

      // During OVERHEAT, ignore tiny accidental mouse tremors; only zap deliberate rubbing
      if (actionPhaseRef.current === "overheat") {
        const now = performance.now();
        if (now - overheatStartedAtRef.current >= OVERHEAT_GRACE_MS) {
          overheatMoveAccumRef.current += absDx;
          if (overheatMoveAccumRef.current >= OVERHEAT_MOVE_THRESHOLD_PX) {
            triggerOverheatZap(now, fxX, fxY);
          }
        }
        return;
      }

      if (actionPhaseRef.current !== "rub") return;

      const moveDir = dx > 0 ? 1 : -1;
      p.accumPx += absDx;

      // Anti-jitter reversal check (>= 16px travel before reversing)
      if (p.lastDir !== 0 && moveDir !== p.lastDir) {
        if (p.dirTravel >= RUB_REVERSAL_PX && absDx >= 3) {
          p.accumPx = 0;
          p.dirTravel = absDx;
          p.lastDir = moveDir;
          executeRubStroke(moveDir, fxX, fxY);
          return;
        }
        p.lastDir = moveDir;
        p.dirTravel = absDx;
      } else {
        p.lastDir = moveDir;
        p.dirTravel += absDx;
      }

      // Continuous horizontal sweep check (every 28px)
      if (p.accumPx >= RUB_TRAVEL_PX) {
        p.accumPx -= RUB_TRAVEL_PX;
        executeRubStroke(moveDir, fxX, fxY);
      }
    },
    [executeRubStroke, getStagePoint, triggerOverheatZap],
  );

  const handleSurfaceEnter = useCallback((e) => {
    const p = pointerRef.current;
    p.hasPos = true;
    p.x = e.clientX;
    p.y = e.clientY;
    p.lastDir = 0;
    p.dirTravel = 0;
    p.accumPx = 0;
  }, []);

  const handleSurfaceLeave = useCallback(() => {
    const p = pointerRef.current;
    p.hasPos = false;
    p.touchActive = false;
    p.accumPx = 0;
    p.dirTravel = 0;
  }, []);

  const handleStagePointerDown = useCallback(
    (e) => {
      if (doneRef.current) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;

      const pt = getStagePoint(e);
      const p = pointerRef.current;
      p.hasPos = true;
      p.touchActive = true;
      p.touchDownMoved = false;
      p.touchDownPhase = actionPhaseRef.current;
      p.touchDownPoint = { xPct: pt.xPct, yPct: pt.yPct };
      p.x = e.clientX;
      p.y = e.clientY;
      p.lastDir = 0;
      p.dirTravel = 0;
      p.accumPx = 0;

      // On touch during RUB mode, wait for pointerup if it's a pure tap so drags never nag!
      if (e.pointerType !== "mouse" && actionPhaseRef.current === "rub") {
        return;
      }
      executeLampTap(pt.xPct, pt.yPct);
    },
    [executeLampTap, getStagePoint],
  );

  const handleSurfacePointerUp = useCallback(
    (e) => {
      const p = pointerRef.current;
      const wasTouchRubTap =
        e &&
        e.pointerType !== "mouse" &&
        p.touchActive &&
        !p.touchDownMoved &&
        p.touchDownPhase === "rub" &&
        actionPhaseRef.current === "rub";
      p.touchActive = false;
      if (wasTouchRubTap) {
        executeLampTap(p.touchDownPoint.xPct, p.touchDownPoint.yPct);
      }
    },
    [executeLampTap],
  );

  const handleBottomPadPointerDown = useCallback(
    (e) => {
      if (doneRef.current) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();

      const p = pointerRef.current;
      p.hasPos = true;
      p.touchActive = true;
      p.touchDownMoved = false;
      p.touchDownPhase = actionPhaseRef.current;
      p.touchDownPoint = { xPct: 50, yPct: 74 };
      p.x = e.clientX;
      p.y = e.clientY;
      p.lastDir = 0;
      p.dirTravel = 0;
      p.accumPx = 0;

      if (e.pointerType !== "mouse" && actionPhaseRef.current === "rub") {
        return;
      }
      executeLampTap(50, 74);
    },
    [executeLampTap],
  );

  useEffect(() => {
    const clearTouch = () => {
      pointerRef.current.touchActive = false;
    };
    window.addEventListener("pointerup", clearTouch);
    window.addEventListener("pointercancel", clearTouch);
    return () => {
      window.removeEventListener("pointerup", clearTouch);
      window.removeEventListener("pointercancel", clearTouch);
    };
  }, []);

  const secsLeft = (tenthsLeft / 10).toFixed(1);
  const isTimeUrgent = tenthsLeft <= 50;
  const sparkPctHint = Math.max(1, Math.round(((config.sparkEnergy * perkEnergyMult) / config.targetEnergy) * 100));

  return (
    <div
      className={
        "tg-arena" +
        (isFrenzy ? " is-frenzy" : "") +
        (gameStatus !== "playing" ? " is-done" : "")
      }
    >
      {/* Top HUD: Timer + Speedometer + Combo + Perk + Glossy Awakening Progress Bar */}
      <div className="tg-hud-wrap">
        <div className="tg-hud-pills">
          <span
            className={
              "dt-pill tg-clock-pill" +
              (isTimeUrgent ? " is-danger tg-urgent-pulse" : "")
            }
          >
            <Clock size={12} aria-hidden="true" />
            <span className="tg-num">{secsLeft}s</span>
          </span>

          <span className={"dt-pill tg-speed-pill is-" + speedTier}>
            <Zap size={12} aria-hidden="true" />
            <span>手速</span>
            <strong className="tg-num">{cpsDisplay}/秒</strong>
          </span>

          <span className={"dt-pill tg-combo-pill" + (combo >= 8 ? " is-hot" : "")}>
            <Flame size={12} aria-hidden="true" />
            <span className="tg-num">连击 ×{combo}</span>
          </span>

          {isFrenzy && (
            <span className="dt-pill tg-frenzy-pill">
              <Sparkles size={12} aria-hidden="true" />
              极限狂燃 ×{config.frenzyMult}
            </span>
          )}

          {perkActive && (
            <span className="dt-pill tg-perk-pill">
              <Search size={11} aria-hidden="true" />
              解析 +18%
            </span>
          )}
        </div>

        {/* Chunky Glossy Awakening Progress Bar (0% -> 100%) */}
        <div className="tg-progress-card">
          <div className="tg-progress-head">
            <span className="tg-progress-label">唤魔进度</span>
            <span className="tg-progress-right">
              {progressBurst && (
                <span
                  key={progressBurst.token}
                  className={"tg-progress-burst is-" + progressBurst.kind}
                >
                  {progressBurst.text}
                </span>
              )}
              <strong className="tg-progress-num">{progressPct}%</strong>
            </span>
          </div>
          <div
            className="tg-progress-track"
            role="progressbar"
            aria-label="唤魔进度"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              ref={progressFillRef}
              className={"tg-progress-fill is-phase-" + actionPhase}
              style={{ transform: "scaleX(0)" }}
            />
            <div className="tg-progress-ticks" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* 296px Cloud-Peak Magic Lamp Altar Stage */}
      <div
        ref={stageRef}
        className={
          "tg-stage is-phase-" +
          actionPhase +
          (stageFlash ? " is-flash-" + stageFlash : "") +
          (isFrenzy ? " is-frenzy" : "")
        }
        onPointerEnter={handleSurfaceEnter}
        onPointerLeave={handleSurfaceLeave}
        onPointerDown={handleStagePointerDown}
        onPointerMove={(e) => processRubMove(e, false)}
        onPointerUp={handleSurfacePointerUp}
        onPointerCancel={handleSurfacePointerUp}
      >
        {/* Real 015 Parallax Dusk Palace Backdrop + Near Wish Slips */}
        <TrialSceneBackdrop
          cardId="015"
          showMid={false}
          showNear={true}
          nearOpacity={0.55}
          dim={0.26}
        />

        {/* Phase-Reactive Atmospheric Aura */}
        <div className={"tg-stage-aura is-" + actionPhase} aria-hidden="true" />

        {/* Swirling Azure-Gold Lamp Smoke Plume */}
        <div ref={smokePlumeRef} className={"tg-smoke-plume is-" + actionPhase} aria-hidden="true">
          <svg viewBox="0 0 180 220" className="tg-smoke-svg">
            <defs>
              <linearGradient id={`${uid}-smoke`} x1="50%" y1="100%" x2="50%" y2="0%">
                <stop offset="0%" stopColor="#24c8c0" stopOpacity="0.92" />
                <stop offset="48%" stopColor="#8ff5e8" stopOpacity="0.58" />
                <stop offset="100%" stopColor="#ffd23f" stopOpacity="0.06" />
              </linearGradient>
            </defs>
            <path
              d="M90 212 C74 188 122 162 96 132 C68 100 132 76 106 38 C96 22 86 12 90 4 C64 26 42 66 56 108 C68 142 52 178 90 212 Z"
              fill={`url(#${uid}-smoke)`}
            />
            <path
              d="M92 204 C118 176 74 148 110 116 C134 94 128 52 104 22 C116 56 96 84 78 112 C62 138 78 176 92 204 Z"
              fill="#b9e2ff"
              fillOpacity="0.34"
            />
          </svg>
        </div>

        {/* Rising Fickle Genie Real RGBA Sprite (015-mid.webp) */}
        <div
          ref={genieRiseRef}
          className="tg-genie-rise-wrap"
          style={{ transform: "translate3d(-50%, 48px, 0) scale(0.72)", opacity: 0.72 }}
          aria-hidden="true"
        >
          <div className={"tg-genie-mood is-mood-" + genieMood}>
            <TrialArtSprite
              cardId="015"
              layer="mid"
              alt="任性魔神"
              className="tg-genie-sprite"
            />
          </div>
        </div>

        {/* Short Punchy Genie Exclamation Sticker */}
        <div className={"tg-genie-callout is-mood-" + genieMood} aria-live="polite">
          <span>{callout}</span>
        </div>

        {/* Top Phase Banner — Instant 1-Second Readability */}
        <div className={"tg-phase-banner is-" + actionPhase} role="status" aria-live="polite">
          <div className="tg-phase-banner-row">
            {actionPhase === "rub" && (
              <>
                <span className="tg-banner-arrow" aria-hidden="true">←</span>
                <strong>左右狂擦神灯！</strong>
                <span className="tg-banner-arrow" aria-hidden="true">→</span>
                <span className="tg-banner-stat">蓄热 {rubHeatPct}%</span>
              </>
            )}
            {actionPhase === "tap" && (
              <>
                <Sparkles size={13} aria-hidden="true" />
                <strong>连点神灯 &amp; 击碎金火花！</strong>
                <span className="tg-banner-stat">{(phaseTenths / 10).toFixed(1)}s</span>
              </>
            )}
            {actionPhase === "warn" && (
              <>
                <AlertTriangle size={13} aria-hidden="true" />
                <strong>灯身发烫！准备停手！</strong>
                <span className="tg-banner-stat">{(phaseTenths / 10).toFixed(1)}s</span>
              </>
            )}
            {actionPhase === "overheat" && (
              <>
                <Wind size={13} aria-hidden="true" />
                <strong>神灯烫手！停手散热！</strong>
                <span className="tg-banner-stat">{(phaseTenths / 10).toFixed(1)}s</span>
              </>
            )}
          </div>
          <div className="tg-phase-subtrack" aria-hidden="true">
            <div ref={phaseBarFillRef} className={"tg-phase-subfill is-" + actionPhase} />
          </div>
        </div>

        {/* Oversized Floating Golden Wish-Sparks during TAP Burst */}
        {actionPhase === "tap" && sparks.length > 0 && (
          <div className="tg-sparks-layer">
            {sparks.map((sp) => (
              <button
                key={sp.id}
                type="button"
                className="tg-wish-spark"
                aria-label="击碎金火花"
                style={{
                  left: `${sp.xPct}%`,
                  top: `${sp.yPct}%`,
                  "--bob-delay": `${sp.bobDelay.toFixed(2)}s`,
                }}
                onPointerDown={(e) => {
                  if (e.pointerType === "mouse" && e.button !== 0) return;
                  e.stopPropagation();
                  e.preventDefault();
                  handlePopSpark(sp.id);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (e.detail === 0) handlePopSpark(sp.id);
                }}
              >
                <span className="tg-wish-spark-star" aria-hidden="true">✦</span>
                <span className="tg-wish-spark-val">+{sparkPctHint}%</span>
              </button>
            ))}
          </div>
        )}

        {/* Center Hero Tactile Bronze Magic Lamp on Cloud Pedestal */}
        <div className={"tg-lamp-zone is-" + actionPhase}>
          {/* Animated Friction Heat Ring behind Lamp */}
          <div ref={heatRingRef} className={"tg-heat-ring is-" + actionPhase} aria-hidden="true" />

          {/* Animated Left/Right Guide Chevrons during RUB Mode */}
          {actionPhase === "rub" && gameStatus === "playing" && (
            <>
              <span className="tg-rub-guide is-left" aria-hidden="true">
                <ChevronLeft size={22} strokeWidth={3} />
                <ChevronLeft size={18} strokeWidth={3} className="is-echo" />
              </span>
              <span className="tg-rub-guide is-right" aria-hidden="true">
                <ChevronRight size={18} strokeWidth={3} className="is-echo" />
                <ChevronRight size={22} strokeWidth={3} />
              </span>
            </>
          )}

          {/* Overheat Caution Stripes Halo */}
          {actionPhase === "overheat" && (
            <div className="tg-overheat-shield" aria-hidden="true">
              <span>停手散热</span>
            </div>
          )}

          {/* Cel-Shaded Island Pop Bronze Magic Lamp SVG (60fps Spring-Driven) */}
          <div ref={lampBodyRef} className="tg-lamp-actor">
            <svg
              viewBox="0 0 200 124"
              className="tg-lamp-svg"
              role="img"
              aria-label="云巅魔法神灯"
            >
              <defs>
                <linearGradient id={`${uid}-cloud`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#fffaf0" />
                  <stop offset="68%" stopColor="#f3e5c7" />
                  <stop offset="100%" stopColor="#d9c6ff" />
                </linearGradient>
                <linearGradient id={`${uid}-bronze`} x1="20%" y1="0%" x2="80%" y2="100%">
                  <stop offset="0%" stopColor="#ffe98a" />
                  <stop offset="35%" stopColor="#ffd23f" />
                  <stop offset="76%" stopColor="#f08c18" />
                  <stop offset="100%" stopColor="#b85314" />
                </linearGradient>
                <linearGradient id={`${uid}-hot`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ff8f8a" />
                  <stop offset="50%" stopColor="#ff5d5d" />
                  <stop offset="100%" stopColor="#a72646" />
                </linearGradient>
                <linearGradient id={`${uid}-spout`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ffe98a" />
                  <stop offset="55%" stopColor="#ffab1f" />
                  <stop offset="100%" stopColor="#c45c12" />
                </linearGradient>
              </defs>

              {/* Fluffy Cel-Shaded Cloud Pedestal */}
              <g>
                <path
                  d="M28 106 C20 106 16 97 23 91 C24 81 36 76 47 81 C56 71 74 70 84 78 C95 70 116 71 124 80 C137 74 152 80 155 91 C164 95 162 106 151 108 L34 108 Z"
                  fill={`url(#${uid}-cloud)`}
                  stroke="#16132e"
                  strokeWidth="4"
                  strokeLinejoin="round"
                />
                <ellipse cx="94" cy="96" rx="46" ry="7" fill="#16132e" fillOpacity="0.22" />
              </g>

              {/* Lamp Foot & Pedestal */}
              <path
                d="M72 95 L122 95 C120 88 112 85 106 83 L103 76 L91 76 L88 83 C82 85 74 88 72 95 Z"
                fill={actionPhase === "overheat" ? `url(#${uid}-hot)` : `url(#${uid}-bronze)`}
                stroke="#16132e"
                strokeWidth="4"
                strokeLinejoin="round"
              />

              {/* Ornate Arched Handle (Right) */}
              <path
                d="M134 52 C154 44 168 54 166 70 C164 82 150 86 138 78 C144 74 151 73 153 67 C155 60 148 56 138 61 Z"
                fill={actionPhase === "overheat" ? `url(#${uid}-hot)` : `url(#${uid}-spout)`}
                stroke="#16132e"
                strokeWidth="4"
                strokeLinejoin="round"
              />
              <circle cx="156" cy="48" r="5" fill="#ffd23f" stroke="#16132e" strokeWidth="3" />

              {/* Sweeping Curved Spout (Left, feeding the Genie's smoke!) */}
              <path
                d="M66 56 C48 54 34 42 22 28 C18 23 22 18 28 22 C41 31 54 38 74 42 L74 68 C58 68 48 64 42 58"
                fill={actionPhase === "overheat" ? `url(#${uid}-hot)` : `url(#${uid}-spout)`}
                stroke="#16132e"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Glowing Spout Tip */}
              <ellipse
                cx="25"
                cy="24"
                rx="7"
                ry="4"
                transform="rotate(-34 25 24)"
                fill={actionPhase === "overheat" ? "#ff8f8a" : "#8ff5e8"}
                stroke="#16132e"
                strokeWidth="2.5"
              />

              {/* Main Plump Magic Lamp Belly */}
              <path
                d="M62 56 C62 41 78 34 98 34 C121 34 140 43 140 58 C140 73 122 82 98 82 C75 82 62 72 62 56 Z"
                fill={actionPhase === "overheat" ? `url(#${uid}-hot)` : `url(#${uid}-bronze)`}
                stroke="#16132e"
                strokeWidth="4"
                strokeLinejoin="round"
              />

              {/* Cel-Shaded Lower Belly Shadow */}
              <path
                d="M69 65 C77 75 117 77 134 64 C131 75 116 80 98 80 C80 80 71 74 69 65 Z"
                fill="#16132e"
                fillOpacity="0.24"
              />

              {/* Decorative Turquoise-Gold Magic Band */}
              <path
                d="M66 58 Q98 66 136 58"
                fill="none"
                stroke={actionPhase === "overheat" ? "#ffe98a" : "#24c8c0"}
                strokeWidth="5"
                strokeLinecap="round"
              />
              <path
                d="M66 58 Q98 66 136 58"
                fill="none"
                stroke="#16132e"
                strokeWidth="2"
                strokeDasharray="6 6"
              />

              {/* Domed Hinged Lid & Coral-Red Jewel Finial */}
              <path
                d="M80 37 C83 24 113 24 116 37 Z"
                fill={actionPhase === "overheat" ? "#ff5d5d" : "#ffd23f"}
                stroke="#16132e"
                strokeWidth="3.5"
                strokeLinejoin="round"
              />
              <polygon
                points="98,12 106,22 98,30 90,22"
                fill={actionPhase === "overheat" ? "#ffe98a" : "#ff5d5d"}
                stroke="#16132e"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <circle cx="96" cy="19" r="2.2" fill="#fffaf0" />

              {/* Crisp Glossy Specular Highlight Crescent */}
              <path
                d="M78 46 C86 41 102 40 116 44"
                fill="none"
                stroke="#fffaf0"
                strokeWidth="4"
                strokeLinecap="round"
                strokeOpacity="0.88"
              />
              <circle cx="124" cy="48" r="2.8" fill="#fffaf0" fillOpacity="0.9" />
            </svg>
          </div>
        </div>

        {/* Transient GPU FX Layer (Smoke Puffs, Shockwave Rings, Friction Sparks, Popups) */}
        <div className="tg-fx-layer" aria-hidden="true">
          {fxSmoke.map((sm) => (
            <span
              key={sm.id}
              className={"tg-fx-smoke is-" + sm.kind}
              style={{ "--sm-dx": `${sm.dx.toFixed(1)}px` }}
            />
          ))}

          {fxRings.map((ring) => (
            <span
              key={ring.id}
              className={"tg-fx-ring is-" + ring.kind}
              style={{ left: `${ring.xPct}%`, top: `${ring.yPct}%` }}
            />
          ))}

          {fxParticles.map((pt) => (
            <span
              key={pt.id}
              className={"tg-fx-spark is-" + pt.kind}
              style={{
                left: `${pt.xPct}%`,
                top: `${pt.yPct}%`,
                "--sp-dx": `${pt.dx.toFixed(1)}px`,
                "--sp-dy": `${pt.dy.toFixed(1)}px`,
              }}
            />
          ))}

          {fxPopups.map((pop) => (
            <span
              key={pop.id}
              className={"tg-fx-popup is-" + pop.kind}
              style={{ left: `${pop.xPct}%`, top: `${pop.yPct}%` }}
            >
              {pop.text}
            </span>
          ))}
        </div>
      </div>

      {/* Bottom Compact Tactile Action Strip (Cue Strip + Thumb Mash / Rub Pad) */}
      <div className="tg-controls">
        <button
          type="button"
          disabled={gameStatus !== "playing"}
          className={"tg-thumb-pad is-" + actionPhase}
          onPointerEnter={handleSurfaceEnter}
          onPointerLeave={handleSurfaceLeave}
          onPointerDown={handleBottomPadPointerDown}
          onPointerMove={(e) => processRubMove(e, true)}
          onPointerUp={handleSurfacePointerUp}
          onPointerCancel={handleSurfacePointerUp}
          onClick={(e) => {
            if (e.detail === 0) executeLampTap(50, 74);
          }}
        >
          {actionPhase === "rub" && (
            <>
              <span className="tg-pad-arrow" aria-hidden="true">←</span>
              <span className="tg-pad-main">在神灯或此处左右狂擦蓄热</span>
              <span className="tg-pad-arrow" aria-hidden="true">→</span>
            </>
          )}
          {actionPhase === "tap" && (
            <>
              <Sparkles size={16} aria-hidden="true" />
              <span className="tg-pad-main">疯狂连点蓄力！</span>
              <span className="tg-pad-tag">连击 ×{combo}</span>
            </>
          )}
          {actionPhase === "warn" && (
            <>
              <AlertTriangle size={15} aria-hidden="true" />
              <span className="tg-pad-main">神灯发烫 · 准备停手！</span>
            </>
          )}
          {actionPhase === "overheat" && (
            <>
              <Wind size={15} aria-hidden="true" />
              <span className="tg-pad-main">烫手散热中 · 双手离开！</span>
            </>
          )}
        </button>

        <div className="tg-cue-strip" aria-hidden="true">
          <span className="tg-cue-chip">左滑右擦 · 狂点金泡</span>
          <span className="tg-cue-kbd">A/D 擦灯 · 空格连点</span>
        </div>
      </div>
    </div>
  );
}
