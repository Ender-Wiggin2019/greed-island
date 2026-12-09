/* ============================================================================
 * OPENING STAGE (Book! edition · v4)
 *
 * Props
 *   opening          pack-open API response (+ client fields). Read here:
 *                      openingId, pack {id, name}, cards[] ({ id, variant,
 *                      rolledAffixes?, extra?: true, bonusFrom?: "007"|cardId,
 *                      duplicate?|isDuplicate?|isNew? }), welcomeReward (starter),
 *                      bookTriggers[] ({ cardId, cardName, kind: "exp"|"vault"|
 *                      "instant", deltaText, progress: {value,max,text}|null,
 *                      leveledUp, newLevel, badge }), instantEvents[] ({ type:
 *                      "coins"|"free_pack"|"spell"|"card", cardId, amount?,
 *                      packId?, label }), instantCoins, extraDraws?,
 *                      relicEvents[] ({ id, kind: "progress"|"complete"|
 *                      "exploded"|"defused", value?, coins? }), relicCoins?,
 *                      newlyUnlockedPacks?, luck fields (luckUnlocked, luckDelta,
 *                      luck, luckReset, floorContributors, floorTotal,
 *                      consumedMaxLuck, hitJackpot).
 *   packConfig, coins, busy, byId, storyProgress, inspecting, preloadState,
 *   openingAssets, onRetryPreload, onRetryOpeningAssets, onBuyAgain, onInspect,
 *   onClose            unchanged.
 *   tutorialStep     session.adventure.tutorial.step. "open" / "place" + an
 *                      opened 022 replaces the result dock with one line and
 *                      the primary「放入 Book!」CTA (guide glow + hint).
 *   onPlaceInBook()  CTA handler (main.jsx navigates to #book). The stage
 *                      calls onClose() first so the opening is settled.
 *   goldDustRelic    true while the 金粉袋子 relic is held: duplicate deck
 *                      cards get a「分解成金粉」button.
 *   onSalvage({cardId, variant, count}, fromEl) -> Promise<{ salvage:
 *                      { grams, goldDust, burst? } }> (relics/salvage).
 *   owned            optional Map "cardId-variant" -> copies (collection incl.
 *                      this pack). Marks cards owned before the pack as
 *                      duplicates; without it only in-pack repeats count.
 *   luckVisible      false hides every luck number behind「？？」(013 not in
 *                      Book!). Omitted: luck banners follow opening.luckUnlocked.
 *
 * Coins: main.jsx holds `instantCoins` (+ a positive `relicCoins`) under
 * "instant:" + openingId; the growth strip bursts them from its coin chip
 * (celebrateCoins requireHold). Styles: opening.css + opening-book.css.
 * ========================================================================== */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronsRight,
  Crown,
  Eye,
  FileText,
  ImageDown,
  Layers,
  RotateCcw,
  Scissors,
  Sparkles,
  X,
} from "lucide-react";
import CardFace, { CardBack } from "./CardFace";
import CardStoryNotes from "./CardStoryNotes";
import { celebrateCoins } from "../utils/coin-fx";
import ImageShareModal from "./ImageShareModal";
import { Coin, PackArt } from "./Pack";
import { AffixGems, AffixReveal } from "./AffixLine";
import { GuideHint, guideClass } from "./GuideSpotlight";
import {
  AffixGlyphV4,
  BookDeckGlyph,
  GreedRingGlyph,
  GrowthSproutGlyph,
  RaritySealSvg,
  RelicGlyph,
  VaultGlyph,
} from "./IslandGlyphs";
import { BurstCanvas } from "./AmbientField";
import { series, thumbURL } from "../game";
import { getSpecialCardEffect, packArtId, summarizePackOdds } from "../game-rules";
import { getPullAffixLines, isGameDeckCard, VAULT_DEFS } from "../book-engine";
import { RELICS } from "../spell-engine";
import { getPackImageUrl } from "../utils/opening-assets";
import { renderOpeningSharePng } from "../utils/opening-export";
import { getRarityTier, getRevealSpec } from "../utils/rarity";
import {
  copyTextToClipboard,
  formatOpeningShareText,
} from "../utils/share-export";
import {
  playAffixSelect,
  playCardCharge,
  playCardDeal,
  playCardFlip,
  playClick,
  playGainMaterialize,
  playHoverTick,
  playImplosionHold,
  playPackChargeSwell,
  playPackRipOpen,
  playRarityBreakthrough,
  playRelicBounce,
  playTearCrackle,
} from "../utils/sound";
import "../styles/opening-book.css";

const PACK_PALETTE = {
  starter: ["#ffe694", "#8ff5c6", "#f4b942", "#ffffff"],
  "milestone-passbook": ["#ffe89c", "#d896ff", "#8ff5c6", "#ffffff"],
  "milestone-dice": ["#ffe490", "#68c8ff", "#f4b942", "#ffffff"],
  spell: ["#9df8cb", "#ffe494", "#55cf9e", "#ffffff"],
  relic: ["#f2a8ff", "#ffe596", "#c678ff", "#ffffff"],
  adventure: ["#ffd982", "#ff9e5e", "#fff4c7", "#8be8ff"],
  wilds: ["#8ff5c6", "#ffe494", "#58c2ff", "#ffffff"],
  dorias: ["#ffd83d", "#c973ff", "#ff9124", "#ffffff"],
  rare: ["#fff4b0", "#d8ad55", "#8cf0ce", "#ffffff"],
};

const STAGE_COLORS = {
  matte: ["#fff8e6", "#e4d8bc", "#ffffff"],
  satin: ["#e3f8ff", "#7ad0ff", "#3ca4ff", "#ffffff"],
  holo: ["#f8e2ff", "#d47eff", "#9e5eff", "#6ed8ff", "#ffffff"],
  cosmos: ["#fff5cf", "#ffc444", "#ff841a", "#ff4a1c", "#ffffff"],
  mythic: ["#fffdf0", "#ffe454", "#ffaa24", "#ff5e2b", "#ffffff"],
  gm: ["#d4fbff", "#6aeaff", "#b67eff", "#ffe28a", "#ffffff"],
  alt: ["#ff52d9", "#ff9f2e", "#fff04d", "#47ff9c", "#3be8ff", "#a86eff", "#ffffff"],
};

const fmt = (n) => Number(n || 0).toLocaleString("zh-CN");

function normalizeAssetReadiness(value) {
  if (!value) return null;
  const status = value.status || value.state || (
    value.ready ? "ready" : value.error ? "error" : "loading"
  );
  const total = Number(value.total ?? value.count ?? 0);
  const loaded = Number(value.loaded ?? value.completed ?? value.done ?? 0);
  return {
    status: status === "ready" || status === "error" ? status : "loading",
    loaded: Number.isFinite(loaded) ? loaded : 0,
    total: Number.isFinite(total) ? total : 0,
    error: value.error?.message || value.message || String(value.error || ""),
  };
}

/* ---------- v4 Book! helpers ---------- */

const TORAEMON_CARD_ID = "022";
const STRIP_STAGGER_MS = 120;
const CHIP_ANIM_CAP = 8; // chips past this index pop in together (they start off-screen)
// Chip timeline (ms after the chip's own delay) — mirrored in opening-book.css:
// lands ~460, bar grows 280→1040, level-up burst + badge at 980.
const LEVEL_UP_AT_MS = 980;
const GOLD_DUST_MAX = RELICS.gold_dust_bag?.max || 100;

/** Explicit duplicate marker from the API (true/false), or null when unknown. */
function duplicateFlag(entry) {
  if (!entry) return null;
  if (entry.duplicate === true || entry.isDuplicate === true || entry.dup === true) return true;
  if (entry.isNew === false || entry.wasNew === false) return true;
  if (Number(entry.ownedBefore) > 0 || Number(entry.copiesBefore) > 0) return true;
  if (entry.duplicate === false || entry.isDuplicate === false || entry.isNew === true) return false;
  return null;
}

/** 叠张 mark (the extra_draw affix glyph) and the 金粉袋子 pouch. */
function SpillGlyph({ size = 12 }) {
  return <AffixGlyphV4 id="extra_draw" size={size} />;
}
function DustGlyph({ size = 13 }) {
  return <RelicGlyph id="gold_dust_bag" size={size} />;
}

/** Sticker for a card beyond the pack size: 叠张 extra, 007 → 诞生, other gifts → 附赠. */
function spillTagFor(entry) {
  if (entry?.bonusFrom) {
    return String(entry.bonusFrom) === "007"
      ? { label: "诞生", tone: "born" }
      : { label: "附赠", tone: "gift" };
  }
  return { label: "叠张", tone: "extra" };
}

const clamp01 = (n) => Math.max(0, Math.min(1, Number(n) || 0));

function progressFraction(progress) {
  if (!progress) return 0;
  const value = Number(progress.value) || 0;
  const max = Number(progress.max) || 0;
  if (max <= 0) return value > 0 ? 1 : 0;
  return clamp01(value / max);
}

/** Where the bar starts: value minus the "+N" in deltaText, else empty. */
function progressStart(progress, deltaText) {
  const max = Number(progress?.max) || 0;
  const match = /\+\s*(\d+)/.exec(String(deltaText || ""));
  if (!progress || max <= 0 || !match) return 0;
  return clamp01(((Number(progress.value) || 0) - Number(match[1])) / max);
}

/** Pack-open ticks of the travel relics (封坛生酒 / 生命之音 …) as strip chips. */
function relicChips(opening) {
  const events = Array.isArray(opening?.relicEvents)
    ? opening.relicEvents.filter((e) => e && RELICS[e.id])
    : [];
  if (events.length === 0) return [];
  const lost = events
    .filter((e) => e.kind === "exploded")
    .reduce((sum, e) => sum + Math.max(0, Math.floor(Number(e.coins) || 0)), 0);
  const gained = Math.max(0, Math.floor(Number(opening?.relicCoins) || 0) + lost);
  return events.map((e, i) => {
    const def = RELICS[e.id];
    const value = Math.max(0, Math.floor(Number(e.value) || 0));
    const chip = {
      key: `r-${e.id}-${i}`,
      type: "relic",
      relicId: e.id,
      cardId: "",
      name: def.name,
      deltaText: "",
      progress: null,
      from: 0,
      danger: false,
      rewards: [],
    };
    if (e.kind === "complete") {
      chip.deltaText = e.id === "sealed_wine" ? "开封！" : "兑现！";
      if (e.id === "sealed_wine" && gained > 0) chip.rewards.push({ type: "coins", amount: gained, label: "" });
    } else if (e.kind === "exploded") {
      chip.danger = true;
      chip.deltaText = "引爆！";
      const loss = Math.max(0, Math.floor(Number(e.coins) || 0));
      if (loss > 0) chip.rewards.push({ type: "coins", amount: -loss, label: "" });
    } else if (e.kind === "defused") {
      chip.deltaText = "已拆除";
    } else if (e.id === "countdown") {
      chip.danger = true;
      chip.deltaText = `剩 ${value} 包`;
      chip.progress = { value, max: def.max, text: `${value}/${def.max}` };
      chip.from = clamp01((value + 1) / def.max);
    } else {
      chip.deltaText = e.id === "sealed_wine" ? "发酵 +1" : "进度 +1";
      chip.progress = { value, max: def.max, text: `${value}/${def.max}` };
      chip.from = clamp01((value - 1) / def.max);
    }
    return chip;
  });
}

function packTitle(packId) {
  return series[packId]?.title || "卡包";
}

/** Split "珍珠蝗虫 · 立得金币" into a head (source) and a tail (what happened). */
function splitLabel(label) {
  const text = String(label || "");
  const at = text.indexOf(" · ");
  return at > 0 ? { head: text.slice(0, at), tail: text.slice(at + 3) } : { head: "", tail: text };
}

/**
 * Book! trigger strip model. Book! triggers keep their order; an instant event
 * whose source card already has a trigger rides on that chip as a reward
 * pill, the rest become their own chips. Chips carrying coins lead the strip
 * so the coin burst always starts from a visible chip.
 */
function buildBookChips(opening, byId) {
  const triggers = Array.isArray(opening?.bookTriggers) ? opening.bookTriggers.filter((t) => t && t.cardId != null) : [];
  const events = Array.isArray(opening?.instantEvents) ? opening.instantEvents.filter(Boolean) : [];
  const instantCoins = Math.max(0, Math.floor(Number(opening?.instantCoins) || 0));
  const nameOf = (id) => byId?.get(String(id))?.name || "";

  // Cards born from a source (007 births, 060 spells…) in draw order.
  const bornBySource = new Map();
  for (const card of Array.isArray(opening?.cards) ? opening.cards : []) {
    if (!card?.bonusFrom) continue;
    const src = String(card.bonusFrom);
    if (!bornBySource.has(src)) bornBySource.set(src, []);
    bornBySource.get(src).push(card);
  }

  const chips = [];
  const hostByCard = new Map();
  triggers.forEach((t, i) => {
    const cardId = String(t.cardId);
    const chip = {
      key: `t-${cardId}-${i}`,
      type: "trigger",
      cardId,
      name: t.cardName || nameOf(cardId),
      trigger: t,
      rewards: [],
    };
    chips.push(chip);
    if (!hostByCard.has(cardId)) hostByCard.set(cardId, chip);
  });

  const addReward = (list, reward) => {
    if (reward.type === "coins") {
      const prev = list.find((r) => r.type === "coins");
      if (prev) {
        prev.amount += reward.amount;
        return;
      }
    }
    list.push(reward);
  };

  events.forEach((e, i) => {
    const cardId = e.cardId != null ? String(e.cardId) : "";
    const type = ["coins", "free_pack", "spell", "card"].includes(e.type) ? e.type : "card";
    const reward = { type, label: String(e.label || "") };
    if (type === "coins") reward.amount = Math.max(0, Math.floor(Number(e.amount) || 0));
    if (type === "free_pack") reward.packId = String(e.packId || "relic");
    if (type === "spell" || type === "card") {
      const born = bornBySource.get(cardId)?.shift();
      if (born) {
        reward.bornId = String(born.id);
        reward.bornVariant = born.variant === "alt" ? "alt" : "normal";
      }
    }
    if (type === "coins" && reward.amount <= 0) return;

    const host = hostByCard.get(cardId);
    if (host) {
      addReward(host.rewards, reward);
      return;
    }
    if (type === "coins") {
      const merged = chips.find((c) => c.type === "instant" && c.cardId === cardId && c.rewards[0]?.type === "coins");
      if (merged) {
        merged.rewards[0].amount += reward.amount;
        return;
      }
    }
    const { head } = splitLabel(reward.label);
    chips.push({
      key: `e-${type}-${cardId}-${i}`,
      type: "instant",
      cardId,
      name: head || nameOf(cardId),
      rewards: [reward],
    });
  });

  const hasCoins = (c) => c.rewards.some((r) => r.type === "coins" && r.amount > 0);
  if (instantCoins > 0 && !chips.some(hasCoins)) {
    chips.unshift({
      key: "e-coins",
      type: "instant",
      cardId: "",
      name: "",
      rewards: [{ type: "coins", amount: instantCoins, label: "即时金币" }],
    });
  }
  chips.push(...relicChips(opening));
  return [...chips.filter(hasCoins), ...chips.filter((c) => !hasCoins(c))];
}

export default function Opening({
  opening,
  packConfig,
  coins = 0,
  busy = false,
  byId,
  storyProgress,
  inspecting = false,
  preloadState = null,
  openingAssets = null,
  onRetryPreload = null,
  onRetryOpeningAssets = null,
  onBuyAgain,
  onInspect,
  onClose,
  tutorialStep = null,
  onPlaceInBook = null,
  goldDustRelic = false,
  onSalvage = null,
  owned = null,
  luckVisible,
}) {
  const id = opening.pack.id;
  const isStarter = id === "starter";
  const isMilestonePassbook = id === "milestone-passbook";
  const isMilestoneDice = id === "milestone-dice";
  const isMilestone = isMilestonePassbook || isMilestoneDice;
  const welcomeReward = isStarter ? Number(opening.welcomeReward) || 0 : 0;
  const meta = series[id] || { title: opening.pack.name, en: "BOOSTER PACK" };

  // Stage phases: "sealed" -> "charging" (continuous shake until assets ready!) -> "burst" -> "cards"
  const [step, setStep] = useState("sealed");
  const [tearProgress, setTearProgress] = useState(0);
  const [tearDir, setTearDir] = useState(1);
  // Per-card Hearthstone phases: "sealed" | "charging" | "flipping" | "revealed"
  const [cardPhases, setCardPhases] = useState({});
  // Per-card live rarity stage ("satin" -> "holo" -> "cosmos" -> "mythic" -> "alt") & implosion hold state
  const [slotDisplayKinds, setSlotDisplayKinds] = useState({});
  const [slotImploding, setSlotImploding] = useState({});
  const [stageEclipse, setStageEclipse] = useState(false);
  const [breakthroughBanner, setBreakthroughBanner] = useState(null);
  const [raritySplash, setRaritySplash] = useState(null);
  const [packCompressing, setPackCompressing] = useState(false);
  const [noteIndex, setNoteIndex] = useState(null);
  const [shakeLevel, setShakeLevel] = useState(0); // 0 | 1 | 2 | 3 | 4
  const [flashMode, setFlashMode] = useState("");
  const [spotlightIdx, setSpotlightIdx] = useState(-1);
  const [callout, setCallout] = useState(null);
  const [chargeReady, setChargeReady] = useState(false);
  const [coinPopSeq, setCoinPopSeq] = useState(0);
  const [coinCollecting, setCoinCollecting] = useState(false);
  const [textCopied, setTextCopied] = useState(false);
  const [sharingImage, setSharingImage] = useState(false);
  const [shareImageError, setShareImageError] = useState(false);
  const [shareImageModal, setShareImageModal] = useState(null);
  const [floorAnimPct, setFloorAnimPct] = useState(null);
  const [bouncingRelicId, setBouncingRelicId] = useState(null);
  const [bouncedRelicMap, setBouncedRelicMap] = useState({});
  const [stripShown, setStripShown] = useState(false);
  const [stripMore, setStripMore] = useState(false); // chips hidden past the right edge
  const [salvageStates, setSalvageStates] = useState({}); // index -> "pending" | "done" | "error"
  const floorAnimPlayedRef = useRef(null);
  const affixSeenRef = useRef(new Set());
  const coinsChipRef = useRef(null);
  const stripTrackRef = useRef(null);
  const instantFiredRef = useRef(null);
  const salvageRef = useRef({});
  const mountedRef = useRef(true);

  const stageRef = useRef(null);
  const fanRef = useRef(null);
  const slotRefs = useRef([]);
  const coinPillRef = useRef(null);
  const closeButtonRef = useRef(null);
  const burstRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, width: 220 });
  const timersRef = useRef([]);
  const slotStepTimersRef = useRef(new Map());
  const cascadeQueueRef = useRef([]);
  const phasesRef = useRef({});
  const welcomeFiredRef = useRef(false);
  const autoRipRaf = useRef(0);
  const rippingRef = useRef(false);
  const burstStartedRef = useRef(false);

  const clearSlotTimers = useCallback((index) => {
    const list = slotStepTimersRef.current.get(index);
    if (Array.isArray(list)) {
      list.forEach(clearTimeout);
    }
    slotStepTimersRef.current.delete(index);
  }, []);

  const clearAllSlotTimers = useCallback(() => {
    slotStepTimersRef.current.forEach((list) => {
      if (Array.isArray(list)) list.forEach(clearTimeout);
    });
    slotStepTimersRef.current.clear();
  }, []);

  // Reset cleanly if user hits "Buy Again" and openingId changes
  useEffect(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    clearAllSlotTimers();
    cascadeQueueRef.current = [];
    cancelAnimationFrame(autoRipRaf.current);
    burstRef.current?.clear();
    rippingRef.current = false;
    burstStartedRef.current = false;
    phasesRef.current = {};
    slotRefs.current = [];
    welcomeFiredRef.current = false;
    setStep("sealed");
    setTearProgress(0);
    setTearDir(1);
    setCardPhases({});
    setSlotDisplayKinds({});
    setSlotImploding({});
    setStageEclipse(false);
    setBreakthroughBanner(null);
    setRaritySplash(null);
    setPackCompressing(false);
    setNoteIndex(null);
    setShakeLevel(0);
    setFlashMode("");
    setSpotlightIdx(-1);
    setCallout(null);
    setChargeReady(false);
    setCoinPopSeq(0);
    setCoinCollecting(false);
    setTextCopied(false);
    setSharingImage(false);
    setShareImageModal(null);
    setStripShown(false);
    setSalvageStates({});
    salvageRef.current = {};
  }, [clearAllSlotTimers, opening.openingId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const prev = document.body.style.overflow;
    const prevFocus = document.activeElement;
    document.body.style.overflow = "hidden";

    const focusFrame = requestAnimationFrame(() => {
      closeButtonRef.current?.focus({ preventScroll: true });
    });

    return () => {
      cancelAnimationFrame(focusFrame);
      document.body.style.overflow = prev;
      if (
        prevFocus instanceof HTMLElement &&
        prevFocus !== document.body &&
        prevFocus.isConnected
      ) {
        prevFocus.focus({ preventScroll: true });
      }
      timersRef.current.forEach(clearTimeout);
      clearAllSlotTimers();
      cascadeQueueRef.current = [];
      cancelAnimationFrame(autoRipRaf.current);
      burstRef.current?.clear();
    };
  }, [clearAllSlotTimers]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const queueTimer = useCallback((fn, ms) => {
    const t = setTimeout(fn, ms);
    timersRef.current.push(t);
    return t;
  }, []);

  const setSlotPhase = useCallback((idx, nextPhase) => {
    phasesRef.current = { ...phasesRef.current, [idx]: nextPhase };
    setCardPhases((prev) => ({ ...prev, [idx]: nextPhase }));
  }, []);

  const resolvedCards = useMemo(() => {
    const cards = Array.isArray(opening.cards) ? opening.cards : [];
    // Cards past the pack size (叠张 `extra`, 007 / on-pull `bonusFrom`) go to
    // the spill pile. Older responses without flags fall back to the nominal
    // pack size or the `extraDraws` count.
    const flagged = cards.some((e) => e?.extra || e?.bonusFrom);
    const nominal = Number(packConfig?.cardsPerPack) || 0;
    const extraCount = Array.isArray(opening.extraDraws)
      ? opening.extraDraws.length
      : Math.max(0, Math.floor(Number(opening.extraDraws) || 0));
    const fallbackBase = !flagged
      ? nominal > 0 && cards.length > nominal
        ? nominal
        : extraCount > 0 && cards.length > extraCount
          ? cards.length - extraCount
          : cards.length
      : cards.length;
    return cards.map((entry, index) => {
      const card = byId.get(entry.id) || {
        ...entry,
        name: "未收录卡牌",
        number: entry.id,
        rank: "—",
        type: "item",
      };
      const tier = getRarityTier(card);
      const reveal = getRevealSpec(card, entry.variant);
      const spill = flagged ? Boolean(entry.extra || entry.bonusFrom) : index >= fallbackBase;
      return {
        entry,
        card,
        tier,
        reveal,
        isAlt: entry.variant === "alt",
        spill,
        spillTag: spill ? spillTagFor(entry) : null,
      };
    });
  }, [opening.cards, opening.extraDraws, byId, packConfig?.cardsPerPack]);

  // Duplicates (金粉袋子 salvage targets). Kept out of `resolvedCards` so a
  // collection refresh never rebuilds the reveal model mid-animation.
  // `owned` already includes this pack: 2+ copies means the card was owned
  // before or came out twice — exactly what relics/salvage accepts (keep 1).
  const dupFlags = useMemo(() => {
    const copiesAfter = owned && typeof owned.get === "function"
      ? (cardId) => (Number(owned.get(`${cardId}-normal`)) || 0) + (Number(owned.get(`${cardId}-alt`)) || 0)
      : null;
    const seen = new Set();
    return resolvedCards.map(({ entry }) => {
      const cardKey = String(entry.id);
      const flag = duplicateFlag(entry) ?? (copiesAfter ? copiesAfter(cardKey) >= 2 : seen.has(cardKey));
      seen.add(cardKey);
      return flag;
    });
  }, [owned, resolvedCards]);

  const assets = normalizeAssetReadiness(preloadState || openingAssets) || {
    status: "loading",
    loaded: 0,
    total: 0,
    error: "",
  };
  const assetsReady = assets.status === "ready";
  const assetProgress = assets.total > 0
    ? Math.max(0, Math.min(1, assets.loaded / assets.total))
    : assetsReady ? 1 : 0;

  const retryOpeningAssets = useCallback(() => {
    (onRetryPreload || onRetryOpeningAssets)?.();
  }, [onRetryOpeningAssets, onRetryPreload]);

  const emitCenter = useCallback((opts) => {
    const stage = stageRef.current;
    const burst = burstRef.current;
    if (!stage || !burst) return;
    const r = stage.getBoundingClientRect();
    burst.emit(r.width * 0.5, r.height * 0.44, opts);
  }, []);

  const getSlotCenter = useCallback((index) => {
    const stage = stageRef.current;
    const slotEl = slotRefs.current[index];
    if (stage && slotEl) {
      const sr = stage.getBoundingClientRect();
      const cr = slotEl.getBoundingClientRect();
      return {
        x: cr.left - sr.left + cr.width / 2,
        y: cr.top - sr.top + cr.height / 2,
      };
    }
    const count = Math.max(1, resolvedCards.length);
    const frac = count === 1 ? 0.5 : 0.24 + (index / (count - 1)) * 0.52;
    return {
      x: (stage?.clientWidth || 800) * frac,
      y: (stage?.clientHeight || 600) * 0.48,
    };
  }, [resolvedCards.length]);

  // A-22 Toraemon's welcome burst: coins spring out of the flipped card and
  // curve into the stage coin pill through the shared coin-fx layer (the
  // purse balance was held in main.jsx under the "welcome" key).
  const triggerWelcomeCoinShower = useCallback((slotIdx) => {
    if (!isStarter || welcomeReward <= 0 || welcomeFiredRef.current) return;
    welcomeFiredRef.current = true;
    const slotEl = slotRefs.current[slotIdx];
    let from = slotEl;
    if (!slotEl) {
      const sr = stageRef.current?.getBoundingClientRect();
      const c = getSlotCenter(slotIdx);
      from = { x: (sr?.left || 0) + c.x, y: (sr?.top || 0) + c.y };
    }
    setCoinCollecting(true);
    celebrateCoins({
      key: "welcome",
      requireHold: true,
      from,
      onArrive: () => setCoinPopSeq((n) => n + 1),
    }).then(() => queueTimer(() => setCoinCollecting(false), 450));
  }, [getSlotCenter, isStarter, queueTimer, welcomeReward]);

  // Step 1 of pack opening: Clash Royale chest-tension shaking & rising Nen swell until BOTH min buildup & assets are ready!
  const completeRip = useCallback(() => {
    if (rippingRef.current) return;
    rippingRef.current = true;
    burstStartedRef.current = false;
    setTearProgress(1);
    setStep("charging");
    setChargeReady(false);
    setPackCompressing(false);
    playTearCrackle(1);
    playPackChargeSwell();

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!reduced) {
      // Brief Clash Royale inhale / squash compression right before explosion!
      queueTimer(() => setPackCompressing(true), 640);
    }
    queueTimer(() => {
      setChargeReady(true);
    }, reduced ? 20 : 780);
  }, [queueTimer]);

  // Continuous live energy sparks leaking from the shaking pack seam while charging!
  useEffect(() => {
    if (step !== "charging" || assets.status === "error") return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return undefined;

    const emitSeamSparks = () => {
      const stage = stageRef.current;
      const burst = burstRef.current;
      if (!stage || !burst) return;
      const r = stage.getBoundingClientRect();
      const spreadX = (Math.random() - 0.5) * Math.min(200, r.width * 0.26);
      burst.emit(r.width * 0.5 + spreadX, r.height * 0.33, {
        count: 6,
        colors: PACK_PALETTE[id] || PACK_PALETTE.spell,
        speed: 250,
        spread: 1.8,
        angle: -Math.PI / 2,
        size: 3.3,
        gravity: 85,
        life: 0.68,
      });
    };

    emitSeamSparks();
    const interval = setInterval(emitSeamSparks, 125);
    return () => clearInterval(interval);
  }, [assets.status, id, step]);

  // Step 2 of pack opening: the exact instant assets finish decoding (and min charge ran), EXPLODE open into cards!
  useEffect(() => {
    if (step !== "charging" || !chargeReady || !assetsReady || burstStartedRef.current) return;
    burstStartedRef.current = true;
    setPackCompressing(false);
    setStep("burst");
    setShakeLevel(2);
    setFlashMode("pack");
    playPackRipOpen();

    emitCenter({
      count: 96,
      colors: PACK_PALETTE[id] || PACK_PALETTE.spell,
      speed: 550,
      spread: Math.PI * 2,
      size: 4.8,
      gravity: 225,
      life: 1.24,
      glow: true,
    });
    if (stageRef.current && burstRef.current) {
      const r = stageRef.current.getBoundingClientRect();
      const cx = r.width * 0.5;
      const cy = r.height * 0.44;
      const palette = PACK_PALETTE[id] || PACK_PALETTE.spell;
      burstRef.current.emitRing(cx, cy, {
        startRadius: 22,
        endRadius: Math.min(r.width, r.height) * 0.46,
        life: 0.64,
        lineWidth: 3.4,
        alpha: 0.78,
        color: palette[0],
      });
      burstRef.current.emitRing(cx, cy, {
        startRadius: 10,
        endRadius: Math.min(r.width, r.height) * 0.3,
        life: 0.46,
        lineWidth: 2,
        alpha: 0.6,
        color: "#ffffff",
      });
    }

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    queueTimer(() => setShakeLevel(0), 420);
    queueTimer(() => setFlashMode(""), 640);
    queueTimer(() => {
      setStep("cards");
      if (!reduced) {
        // Soft tactile velvety deal sounds matching the staggered card entrance!
        opening.cards.forEach((_, idx) => {
          queueTimer(() => playCardDeal(idx), 90 + idx * 165);
        });
      }
    }, reduced ? 30 : 680);
  }, [assetsReady, chargeReady, emitCenter, id, opening.cards, queueTimer, step]);

  const handleShareText = useCallback(async () => {
    playClick();
    const text = formatOpeningShareText({ opening, resolvedCards });
    try {
      await copyTextToClipboard(text);
      setTextCopied(true);
      queueTimer(() => setTextCopied(false), 2200);
    } catch {
      /* fallback silent */
    }
  }, [opening, queueTimer, resolvedCards]);

  const handleShareImage = useCallback(async () => {
    if (sharingImage || !stageRef.current || !fanRef.current) return;
    playClick();
    setSharingImage(true);
    setShareImageError(false);
    try {
      const { blob, dataUrl } = await renderOpeningSharePng(stageRef.current, fanRef.current);
      setShareImageModal({
        blob,
        dataUrl,
        fileName: `greed-island-${id}-${Date.now().toString(36)}.png`,
      });
    } catch {
      setShareImageError(true);
    } finally {
      setSharingImage(false);
    }
  }, [id, sharingImage]);

  const triggerAutoRip = useCallback(() => {
    if (step !== "sealed" || rippingRef.current) return;
    playClick();
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      completeRip();
      return;
    }
    setTearDir(1);
    const startTime = performance.now();
    const duration = 680;
    const stage = stageRef.current;
    const rect = stage?.getBoundingClientRect();

    const animate = (now) => {
      const p = Math.min(1, (now - startTime) / duration);
      // Physical tactile foil resistance: slightly firmer start, smooth snap through the cut!
      const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      setTearProgress(eased);
      if (Math.random() < 0.55) playTearCrackle(eased);

      if (rect && burstRef.current && Math.random() < 0.65) {
        const sx = rect.width * (0.4 + eased * 0.2);
        const sy = rect.height * 0.31;
        burstRef.current.emit(sx, sy, {
          count: 4,
          colors: PACK_PALETTE[id] || PACK_PALETTE.spell,
          speed: 190,
          spread: 1.4,
          angle: -Math.PI / 2,
          size: 2.8,
          life: 0.45,
        });
      }

      if (p < 1) {
        autoRipRaf.current = requestAnimationFrame(animate);
      } else {
        completeRip();
      }
    };
    autoRipRaf.current = requestAnimationFrame(animate);
  }, [completeRip, id, step]);

  function onTearPointerDown(e) {
    if (step !== "sealed" || rippingRef.current || !e.isPrimary || e.button !== 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      active: true,
      tapEligible: Boolean(e.target.closest(".tear-pack-wrap")),
      startX: e.clientX,
      startY: e.clientY,
      width: Math.max(120, Math.min(240, box.width * 0.42)),
      progress: 0,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onTearPointerMove(e) {
    if (!dragRef.current.active || step !== "sealed" || rippingRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const progress = Math.min(1, Math.abs(dx) / dragRef.current.width);
    dragRef.current.progress = progress;
    if (Math.hypot(dx, e.clientY - dragRef.current.startY) > 8) dragRef.current.tapEligible = false;
    if (Math.abs(dx) > 4) setTearDir(dx >= 0 ? 1 : -1);
    setTearProgress(progress);

    if (progress > 0.06) {
      playTearCrackle(progress);
      if (burstRef.current && stageRef.current) {
        const sr = stageRef.current.getBoundingClientRect();
        burstRef.current.emit(e.clientX - sr.left, e.clientY - sr.top, {
          count: progress > 0.6 ? 5 : 2,
          colors: PACK_PALETTE[id] || PACK_PALETTE.spell,
          speed: 140 + progress * 180,
          spread: 1.9,
          angle: -Math.PI / 2,
          size: 2.6 + progress * 1.4,
          life: 0.48,
        });
      }
    }

    if (progress >= 0.94) {
      dragRef.current.active = false;
      completeRip();
    }
  }

  function onTearPointerEnd() {
    if (!dragRef.current.active) return;
    const finalProgress = dragRef.current.progress;
    dragRef.current.active = false;
    if (finalProgress >= 0.5) {
      completeRip();
    } else if (dragRef.current.tapEligible) {
      triggerAutoRip();
    } else {
      dragRef.current.progress = 0;
      setTearProgress(0);
    }
  }

  function onTearPointerCancel() {
    dragRef.current.active = false;
    dragRef.current.tapEligible = false;
    if (step === "sealed" && !rippingRef.current) {
      dragRef.current.progress = 0;
      setTearProgress(0);
    }
  }

  const triggerRevealRef = useRef(null);

  // Idempotently settle a flipping card into "revealed" on the exact animationEnd frame!
  const finishFlip = useCallback((index) => {
    if (phasesRef.current[index] !== "flipping") return;
    const item = resolvedCards[index];
    const spec = item?.reveal;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    setSlotPhase(index, "revealed");
    setSpotlightIdx((cur) => (cur === index ? -1 : cur));
    setRaritySplash((cur) => (cur?.index === index ? null : cur));
    setBreakthroughBanner((cur) => (cur?.index === index ? null : cur));
    setStageEclipse(false);

    // Give a brief reverent pause to admire the artwork & foil before sliding in the Lore Plaque!
    const noteDelay = reduced ? 0 : spec?.spotlight ? 340 : 150;
    queueTimer(() => {
      if (phasesRef.current[index] === "revealed") {
        setNoteIndex(index);
      }
    }, noteDelay);

    // Starter pack: launch A-22 Toraemon's coin scatter -> magnet fly into top HUD counter!
    if (isStarter && welcomeReward > 0) {
      queueTimer(() => triggerWelcomeCoinShower(index), 140);
    }

    // Sequential cascade ("依次全部翻开"): advance cleanly to the next sealed card after a dramatic breather!
    if (cascadeQueueRef.current.length > 0) {
      const nextQueue = cascadeQueueRef.current.filter((i) => (phasesRef.current[i] || "sealed") === "sealed");
      cascadeQueueRef.current = nextQueue;
      if (nextQueue.length > 0) {
        const nextIdx = nextQueue.shift();
        const pauseMs = reduced ? 20 : spec?.spotlight ? 640 : 280;
        queueTimer(() => {
          triggerRevealRef.current?.(nextIdx);
        }, pauseMs);
      }
    }
  }, [isStarter, queueTimer, resolvedCards, setSlotPhase, triggerWelcomeCoinShower, welcomeReward]);

  // Execute Beat 2 (the 3D spin-flip climax), callable on timer OR immediately if user taps the rarity splash!
  const executeFlip = useCallback((index) => {
    const item = resolvedCards[index];
    if (!item || phasesRef.current[index] !== "charging") return;

    clearSlotTimers(index);

    const spec = item.reveal;
    const isSupreme = spec.altPrestige === "supreme" || spec.altPrestige === "legendary";
    setRaritySplash((cur) => (cur?.index === index ? null : cur));
    setBreakthroughBanner((cur) => (cur?.index === index ? null : cur));
    setStageEclipse(false);
    setSlotImploding((prev) => (prev[index] ? { ...prev, [index]: 0 } : prev));
    setSlotDisplayKinds((prev) => ({ ...prev, [index]: spec.kind }));
    setSlotPhase(index, "flipping");
    playCardFlip(spec.soundTier, spec.isAlt, spec.altPrestige);

    const flipOrigin = getSlotCenter(index);

    if (spec.flashMode) {
      setFlashMode(spec.flashMode);
      const flashDur = isSupreme ? 1050 : spec.kind === "alt" ? 900 : spec.spotlight ? 740 : 440;
      queueTimer(() => setFlashMode(""), flashDur);
    }

    if (spec.shakeLevel > 0) {
      setShakeLevel(spec.shakeLevel);
      const shakeDur = spec.shakeLevel >= 4 ? 760 : spec.shakeLevel === 3 ? 620 : spec.shakeLevel === 2 ? 440 : 260;
      queueTimer(() => setShakeLevel(0), shakeDur);
    }

    if (spec.callout) {
      setCallout(spec.callout);
      queueTimer(() => setCallout(null), isSupreme ? 4000 : spec.kind === "alt" ? 3600 : spec.spotlight ? 3000 : 2100);
    }

    const burstCounts = {
      alt: isSupreme ? 185 : 148,
      mythic: 142,
      cosmos: 108,
      gm: 120,
      holo: 72,
      satin: 32,
      matte: 14,
    };
    const burstSpeeds = {
      alt: isSupreme ? 620 : 570,
      mythic: 540,
      cosmos: 480,
      gm: 500,
      holo: 380,
      satin: 260,
      matte: 180,
    };
    const isHighGlow = spec.isAlt || spec.kind === "mythic" || spec.kind === "cosmos" || spec.kind === "holo" || spec.kind === "gm";

    burstRef.current?.emit(flipOrigin.x, flipOrigin.y, {
      count: burstCounts[spec.kind] || 14,
      colors: spec.burstColors,
      speed: burstSpeeds[spec.kind] || 190,
      spread: Math.PI * 2,
      size: isSupreme ? 5.6 : spec.kind === "alt" ? 5.2 : spec.spotlight ? 4.6 : 3.1,
      gravity: spec.spotlight ? 175 : 140,
      life: isSupreme ? 1.75 : spec.kind === "alt" ? 1.6 : spec.spotlight ? 1.38 : 0.84,
      glow: isHighGlow,
      shapes: spec.kind === "cosmos"
        ? ["star", "streak", "ember", "foil"]
        : ["star", "streak", "foil", "spark"],
    });

    // Expanding canvas shockwave rings synced to flip impact!
    if (isHighGlow || spec.kind === "satin") {
      burstRef.current?.emitRing(flipOrigin.x, flipOrigin.y, {
        startRadius: 24,
        endRadius: isSupreme || spec.kind === "mythic" || spec.kind === "alt" ? 420 : spec.kind === "cosmos" ? 340 : 240,
        life: 0.72,
        lineWidth: spec.shakeLevel >= 3 ? 4.5 : 3,
        alpha: 0.9,
        color: spec.accent,
      });
    }
    if (spec.spotlight) {
      queueTimer(() => {
        const ringCenter = getSlotCenter(index);
        burstRef.current?.emitRing(ringCenter.x, ringCenter.y, {
          startRadius: 18,
          endRadius: isSupreme ? 500 : 380,
          life: 0.85,
          lineWidth: 2.8,
          alpha: 0.75,
          color: spec.secondary || "#ffffff",
        });
      }, 130);
    }

    // Multi-wave celebratory twin-fountain fireworks (A / S / SS / GM / Full-Art!)
    if (isHighGlow) {
      queueTimer(() => {
        const c = getSlotCenter(index);
        const offset = Math.min(130, (stageRef.current?.clientWidth || 720) * 0.16);
        const sideCount = isSupreme ? 46 : spec.kind === "alt" || spec.kind === "mythic" ? 38 : spec.kind === "cosmos" ? 28 : 18;
        const sideSpeed = spec.kind === "holo" ? 270 : 380;
        burstRef.current?.emit(c.x - offset, c.y - 36, {
          count: sideCount,
          colors: spec.burstColors,
          speed: sideSpeed,
          spread: Math.PI * 1.4,
          angle: -Math.PI * 0.65,
          size: 4.2,
          gravity: 165,
          life: 1.25,
          glow: true,
          shapes: ["star", "streak", "foil"],
        });
        burstRef.current?.emit(c.x + offset, c.y - 36, {
          count: sideCount,
          colors: spec.burstColors,
          speed: sideSpeed,
          spread: Math.PI * 1.4,
          angle: -Math.PI * 0.35,
          size: 4.2,
          gravity: 165,
          life: 1.25,
          glow: true,
          shapes: ["star", "streak", "foil"],
        });
      }, 260);
    }

    // Wave 3 & 4: Rising embers for S, golden meteor shower for SS/GM, rainbow-gold snowfall for Full-Art!
    if (spec.kind === "cosmos" || spec.kind === "mythic" || spec.kind === "gm" || spec.kind === "alt") {
      queueTimer(() => {
        burstRef.current?.emitRain({
          count: isSupreme ? 68 : spec.kind === "alt" || spec.kind === "mythic" ? 54 : 36,
          colors: spec.burstColors,
          size: isSupreme ? 4.4 : 3.8,
          life: 1.75,
          rising: spec.kind === "cosmos",
          glow: true,
        });
      }, 520);
    }

    if (isSupreme || spec.kind === "mythic" || spec.kind === "alt") {
      queueTimer(() => {
        const crown = getSlotCenter(index);
        burstRef.current?.emit(crown.x, crown.y - 72, {
          count: isSupreme ? 64 : 44,
          colors: spec.burstColors,
          speed: 340,
          spread: Math.PI * 2,
          size: 4.4,
          gravity: 130,
          life: 1.45,
          glow: true,
          shapes: ["star", "foil"],
        });
      }, 780);
    }

    // Safety fallback in case CSS animationend doesn't fire (e.g. background tab)
    queueTimer(() => finishFlip(index), spec.flipMs + 180);
  }, [clearSlotTimers, finishFlip, getSlotCenter, queueTimer, resolvedCards, setSlotPhase]);

  /* ==========================================================================
   * CEREMONIAL MULTI-STAGE REVEAL CHOREOGRAPHY (GREED ISLAND 100x)
   *  - D–H (matte): snappy clean flip
   *  - B/C (satin): crisp frost-sapphire pulse
   *  - A (holo): sapphire -> SHATTER into Arcane Amethyst Crest Splash + 540° spin
   *  - S (cosmos): purple -> HEARTBEAT IMPLOSION HOLD -> Blazing Solar Pillar + flare + 720° slam
   *  - SS (mythic) / GM: purple -> S Orange False-Out -> ECLIPSE FREEZE IMPLOSION
   *                      -> Cathedral Sovereign Gold Seal Detonation + 900° earthquake slam
   *  - Full-Art (alt / S·SS supreme): multi-breakthrough -> Prismatic Supernova + SETI-grade
   *                      layered aurora slab + persistent decelerating god-rays!
   * ========================================================================== */
  const triggerReveal = useCallback(
    (index) => {
      const item = resolvedCards[index];
      if (!item) return;
      const current = phasesRef.current[index] || "sealed";
      if (current !== "sealed") return;

      const spec = item.reveal;
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

      if (reduced) {
        setSlotDisplayKinds((prev) => ({ ...prev, [index]: spec.kind }));
        setSlotPhase(index, "revealed");
        setNoteIndex(index);
        playCardFlip(spec.soundTier, spec.isAlt, spec.altPrestige);
        if (spec.callout) {
          setCallout(spec.callout);
          queueTimer(() => setCallout(null), 2200);
        }
        if (isStarter && welcomeReward > 0) {
          triggerWelcomeCoinShower(index);
        }
        return;
      }

      clearSlotTimers(index);
      const slotTimers = [];
      const scheduleSlot = (fn, ms) => {
        const t = setTimeout(fn, ms);
        slotTimers.push(t);
        timersRef.current.push(t);
        return t;
      };
      slotStepTimersRef.current.set(index, slotTimers);

      // ---- BEAT 1A: INITIAL CHARGE & FALSE-COLOR TELEGRAPH ----
      const initialKind = spec.initialKind || spec.kind;
      setSlotDisplayKinds((prev) => ({ ...prev, [index]: initialKind }));
      setSlotImploding((prev) => (prev[index] ? { ...prev, [index]: 0 } : prev));
      setSlotPhase(index, "charging");
      playCardCharge(spec.soundTier, spec.isAlt);
      if (spec.spotlight) {
        setSpotlightIdx(index);
      }

      const origin = getSlotCenter(index);
      const initialColors = STAGE_COLORS[initialKind] || spec.burstColors;

      burstRef.current?.emit(origin.x, origin.y, {
        count: spec.spotlight ? 22 : spec.kind === "satin" ? 12 : 8,
        colors: initialColors,
        speed: spec.spotlight ? 200 : 140,
        spread: Math.PI * 2,
        size: spec.spotlight ? 3.2 : 2.5,
        gravity: -45,
        life: 0.72,
        glow: spec.spotlight,
        shapes: ["star", "spark", "streak"],
      });

      // ---- BEAT 1B..1D: DATA-DRIVEN MULTI-STAGE SUSPENSE & BREAKTHROUGHS! ----
      const steps = Array.isArray(spec.steps) ? spec.steps : [];
      for (const st of steps) {
        scheduleSlot(() => {
          if (phasesRef.current[index] !== "charging") return;
          const center = getSlotCenter(index);

          if (st.type === "implode") {
            setSlotImploding((prev) => ({ ...prev, [index]: st.holdLevel || 1 }));
            if (st.eclipse) setStageEclipse(true);
            setBreakthroughBanner(null);
            playImplosionHold(st.holdLevel || 1);

            const impColors = STAGE_COLORS[st.kind] || spec.burstColors;
            // Collapsing energy ring + inward-sucked vortex sparks!
            burstRef.current?.emitRing(center.x, center.y, {
              startRadius: 240 + (st.holdLevel || 1) * 45,
              endRadius: 12,
              life: 0.36,
              lineWidth: 2.5 + (st.holdLevel || 1) * 0.7,
              alpha: 0.85,
              color: impColors[0] || "#ffffff",
            });
            burstRef.current?.emitImplosion(center.x, center.y, {
              count: 28 + (st.holdLevel || 1) * 14,
              radius: 200 + (st.holdLevel || 1) * 45,
              colors: impColors,
              size: 3.0 + (st.holdLevel || 1) * 0.5,
              life: 0.4,
              pull: 1950 + (st.holdLevel || 1) * 350,
            });
            return;
          }

          if (st.type === "breakthrough") {
            const stageKind = st.kind || spec.kind;
            const stageColors = stageKind === spec.kind ? spec.burstColors : (STAGE_COLORS[stageKind] || spec.burstColors);
            setSlotImploding((prev) => ({ ...prev, [index]: 0 }));
            setStageEclipse(false);
            setSlotDisplayKinds((prev) => ({ ...prev, [index]: stageKind }));
            playRarityBreakthrough(stageKind, st.soundStage || "");

            if (st.shake) {
              setShakeLevel(st.shake);
              queueTimer(() => setShakeLevel(0), st.shake >= 4 ? 580 : st.shake === 3 ? 460 : 320);
            }

            // Explosive shatter burst + shockwave ring!
            burstRef.current?.emit(center.x, center.y, {
              count: st.burstCount || 46,
              colors: stageColors,
              speed: 340 + (st.shake || 1) * 65,
              spread: Math.PI * 2,
              size: 3.8 + (st.shake || 1) * 0.4,
              gravity: st.splash ? -50 : 60,
              life: 1.15,
              glow: true,
              shapes: ["star", "streak", "foil"],
            });
            burstRef.current?.emitRing(center.x, center.y, {
              startRadius: 16,
              endRadius: 240 + (st.shake || 1) * 70,
              life: 0.65,
              lineWidth: 2.6 + (st.shake || 1) * 0.8,
              alpha: 0.9,
              color: stageColors[1] || stageColors[0] || "#ffffff",
            });

            if (st.banner) {
              setBreakthroughBanner({
                index,
                kind: stageKind,
                code: st.banner.code,
                label: st.banner.label,
              });
            }

            if (st.splash) {
              setBreakthroughBanner(null);
              const remainingMs = Math.max(760, spec.chargeMs - st.atMs);
              setRaritySplash({
                index,
                kind: stageKind,
                style: st.splash.style || "pillar",
                code: st.splash.code,
                title: st.splash.title,
                sub: st.splash.sub,
                seal: st.splash.seal || "sunburst",
                flare: st.splash.flare || "single",
                altPrestige: spec.altPrestige || null,
                accent: spec.accent,
                accent2: spec.secondary || item.tier.secondary || spec.accent,
                durationMs: remainingMs,
              });

              // Launch ambient rising embers / golden meteors / rainbow rain DURING the splash!
              if (st.splash.style !== "crest") {
                burstRef.current?.emitRain({
                  count: st.splash.style === "supreme" ? 60 : st.splash.style === "sovereign" || st.splash.style === "prismatic" ? 46 : 30,
                  colors: spec.burstColors,
                  size: st.splash.style === "supreme" ? 4.2 : 3.5,
                  life: 1.75,
                  rising: st.splash.style === "pillar",
                  glow: true,
                });

                // Sustained mid-splash shimmer wave so long S/SS/Full-Art splashes stay alive & sparkling!
                if (remainingMs >= 1800) {
                  scheduleSlot(() => {
                    if (phasesRef.current[index] !== "charging") return;
                    const midCenter = getSlotCenter(index);
                    burstRef.current?.emitRain({
                      count: st.splash.style === "supreme" ? 50 : st.splash.style === "sovereign" || st.splash.style === "prismatic" ? 38 : 24,
                      colors: spec.burstColors,
                      size: st.splash.style === "supreme" ? 4.0 : 3.4,
                      life: 1.6,
                      rising: st.splash.style === "pillar",
                      glow: true,
                    });
                    burstRef.current?.emitRing(midCenter.x, midCenter.y, {
                      startRadius: 30,
                      endRadius: st.splash.style === "supreme" ? 460 : 340,
                      life: 0.9,
                      lineWidth: 2.5,
                      alpha: 0.72,
                      color: spec.secondary || spec.accent,
                    });
                  }, Math.round(remainingMs * 0.44));
                }
              }
            }
          }
        }, st.atMs);
      }

      // ---- BEAT 2: SCHEDULE 3D SPIN-FLIP CLIMAX ----
      scheduleSlot(() => {
        executeFlip(index);
      }, spec.chargeMs);
    },
    [clearSlotTimers, executeFlip, getSlotCenter, isStarter, queueTimer, resolvedCards, setSlotPhase, triggerWelcomeCoinShower, welcomeReward],
  );

  triggerRevealRef.current = triggerReveal;

  // Respectful sequential reveal-all cascade (1 -> 2 -> 3, pausing for S/SS/Alt ceremonies!)
  const revealAllCascade = useCallback(() => {
    const remaining = resolvedCards
      .map((_, i) => i)
      .filter((i) => (phasesRef.current[i] || "sealed") === "sealed");
    if (remaining.length === 0) return;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      remaining.forEach((i) => setSlotPhase(i, "revealed"));
      setNoteIndex(remaining[remaining.length - 1]);
      playCardFlip(2, false);
      if (isStarter && welcomeReward > 0) triggerWelcomeCoinShower(0);
      return;
    }

    const [first, ...rest] = remaining;
    cascadeQueueRef.current = rest;
    triggerReveal(first);
  }, [isStarter, resolvedCards, setSlotPhase, triggerReveal, triggerWelcomeCoinShower, welcomeReward]);

  const revealedCount = resolvedCards.filter((_, i) => cardPhases[i] === "revealed").length;
  const noted = cardPhases[noteIndex] === "revealed" ? resolvedCards[noteIndex] : null;
  const notedEffect = noted ? getSpecialCardEffect(noted.card.id) : null;
  const packOdds = useMemo(
    () => packConfig ? summarizePackOdds(Array.from(byId.values()), packConfig) : [],
    [byId, packConfig],
  );
  const tierOdds = noted && packOdds.find((tier) => tier.id === noted.tier.id);
  const single = resolvedCards.length === 1;
  const sealedCount = resolvedCards.filter((_, i) => (cardPhases[i] || "sealed") === "sealed").length;
  const done = resolvedCards.length > 0 && revealedCount === resolvedCards.length;

  /* ---------- Book! growth strip (v4) ---------- */
  const bookChips = useMemo(() => buildBookChips(opening, byId), [opening, byId]);
  const hasStrip = bookChips.length > 0;
  const hasBookTrigger = bookChips.some((c) => c.type === "trigger");
  const instantCoins = Math.max(0, Math.floor(Number(opening.instantCoins) || 0));
  // main.jsx holds the instant coins (and a positive relic payout, when it
  // folds that in) under one key; the strip releases whatever is held.
  const burstCoins = instantCoins + Math.max(0, Math.floor(Number(opening.relicCoins) || 0));
  const chipDelay = (i) => Math.min(i, CHIP_ANIM_CAP) * STRIP_STAGGER_MS;
  const coinAnchorKey = useMemo(
    () => bookChips.find((c) => c.rewards.some((r) => r.type === "coins" && r.amount > 0))?.key ?? null,
    [bookChips],
  );

  // Slide the strip in once the last card has settled.
  useEffect(() => {
    if (!done || !hasStrip) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setStripShown(true), reduced ? 0 : 460);
    return () => clearTimeout(timer);
  }, [done, hasStrip]);

  // One bounce chime per chip as it lands, a fanfare for each level-up.
  useEffect(() => {
    if (!stripShown) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return undefined;
    const timers = [];
    bookChips.slice(0, CHIP_ANIM_CAP).forEach((chip, i) => {
      timers.push(setTimeout(() => playRelicBounce(i), chipDelay(i) + 260));
      if (chip.trigger?.leveledUp) {
        timers.push(setTimeout(() => playGainMaterialize(), chipDelay(i) + LEVEL_UP_AT_MS));
      }
    });
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stripShown]);

  // Fade the trailing edge only while chips are still hidden off to the right.
  const measureStrip = useCallback(() => {
    const el = stripTrackRef.current;
    if (!el) return;
    setStripMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
  }, []);
  useEffect(() => {
    if (!stripShown) return undefined;
    measureStrip();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measureStrip) : null;
    if (ro && stripTrackRef.current) ro.observe(stripTrackRef.current);
    window.addEventListener("resize", measureStrip);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measureStrip);
    };
  }, [measureStrip, stripShown]);

  // Instant coins (held in main.jsx under "instant:" + openingId) burst out of
  // the strip's coin chip exactly once, right after that chip lands.
  useEffect(() => {
    if (!stripShown || burstCoins <= 0) return undefined;
    if (instantFiredRef.current === opening.openingId) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => {
      if (instantFiredRef.current === opening.openingId) return;
      instantFiredRef.current = opening.openingId;
      setCoinCollecting(true);
      celebrateCoins({
        key: "instant:" + opening.openingId,
        requireHold: true,
        from: coinsChipRef.current || stripTrackRef.current,
        onArrive: () => mountedRef.current && setCoinPopSeq((n) => n + 1),
      }).then(() => mountedRef.current && setCoinCollecting(false));
    }, reduced ? 0 : 520);
    return () => clearTimeout(timer);
  }, [burstCoins, opening.openingId, stripShown]);

  const renderReward = (reward, k, anchor) => {
    if (reward.type === "coins") {
      const loss = reward.amount < 0;
      return (
        <span
          key={k}
          ref={anchor ? coinsChipRef : undefined}
          className={"ob-reward is-coins" + (loss ? " is-loss" : "")}
        >
          <Coin size="xs" />
          <b>
            {loss ? "−" : "+"}
            {fmt(Math.abs(reward.amount))}
          </b>
        </span>
      );
    }
    const { tail } = splitLabel(reward.label);
    if (reward.type === "free_pack") {
      return (
        <span key={k} className="ob-reward is-pack">
          <img
            src={getPackImageUrl(packArtId(reward.packId), 128)}
            alt=""
            width="16"
            height="22"
            loading="lazy"
            decoding="async"
          />
          <span>{tail || `${packTitle(reward.packId)}券`} +1</span>
        </span>
      );
    }
    const text = reward.type === "spell"
      ? (tail ? `咒语「${tail}」` : "咒语 +1")
      : (tail || "诞生新卡");
    return (
      <span key={k} className={"ob-reward is-" + reward.type}>
        {reward.bornId ? (
          <img
            src={thumbURL(reward.bornId, reward.bornVariant)}
            alt=""
            width="16"
            height="22"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <i className="gi-sparkle" aria-hidden="true" />
        )}
        <span>{text}</span>
      </span>
    );
  };

  // One sticker per Book! card that reacted (thumbnail bounce, bar growth,
  // gold burst + badge on level-up), or a compact chip for an instant event.
  const renderChip = (chip, i) => {
    const t = chip.type === "trigger" ? chip.trigger : null;
    const progress = t ? t.progress : chip.progress;
    const deltaText = t ? t.deltaText : chip.deltaText;
    const to = progress ? progressFraction(progress) : 0;
    const from = progress ? (t ? progressStart(progress, deltaText) : clamp01(chip.from)) : 0;
    const leveledUp = Boolean(t?.leveledUp);
    const newLevel = t?.newLevel != null ? t.newLevel : null;
    const badge = t ? (t.badge || (leveledUp && newLevel != null ? `升至 Lv.${newLevel}` : "")) : "";
    const kind = t ? t.kind : chip.type;
    const vaultKind = VAULT_DEFS[chip.cardId]?.kind;
    const className = [
      "ob-chip",
      `is-${chip.type}`,
      `kind-${kind}`,
      leveledUp ? "is-levelup" : "",
      chip.danger ? "is-danger" : "",
      progress ? "has-meter" : "",
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <li
        key={chip.key}
        className={className}
        style={{
          "--chip-delay": `${chipDelay(i)}ms`,
          "--from": from.toFixed(3),
          "--to": to.toFixed(3),
          "--base": Math.min(from, to).toFixed(3),
        }}
      >
        <span className="ob-chip-thumb" aria-hidden="true">
          {leveledUp && <span className="ob-chip-burst" />}
          {chip.type === "relic" ? (
            <span className="ob-chip-disc">
              <RelicGlyph id={chip.relicId} size={22} />
            </span>
          ) : chip.cardId ? (
            <img
              src={thumbURL(chip.cardId, "normal")}
              alt=""
              width="40"
              height="56"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <span className="ob-chip-disc">
              <Coin size="md" />
            </span>
          )}
          {t && (
            <span className={"ob-chip-kind is-" + kind}>
              {kind === "vault" ? (
                <VaultGlyph kind={vaultKind} size={11} />
              ) : kind === "exp" ? (
                <GrowthSproutGlyph size={11} />
              ) : (
                <i className="gi-sparkle" />
              )}
            </span>
          )}
        </span>
        <span className="ob-chip-body">
          <span className="ob-chip-head">
            <b className="ob-chip-name">{chip.name || (chip.cardId ? `№ ${chip.cardId}` : "即时金币")}</b>
            {leveledUp && newLevel != null && <span className="ob-chip-lv">Lv.{newLevel}</span>}
          </span>
          {deltaText && <em className="ob-chip-delta">{deltaText}</em>}
          {progress && (
            <span className="ob-chip-meter">
              <span
                className="ob-chip-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={Number(progress.max) || 0}
                aria-valuenow={Number(progress.value) || 0}
                aria-valuetext={progress.text || undefined}
                aria-label={`${chip.name || "进度"} 进度`}
              >
                <i className="ob-chip-fill" />
                <i className="ob-chip-base" />
              </span>
              {progress.text && <span className="ob-chip-progress">{progress.text}</span>}
            </span>
          )}
          {chip.rewards.length > 0 && (
            <span className="ob-chip-rewards">
              {chip.rewards.map((r, k) =>
                renderReward(r, k, chip.key === coinAnchorKey && r.type === "coins" && r.amount > 0),
              )}
            </span>
          )}
        </span>
        {badge && (
          <span className={"ob-chip-badge" + (leveledUp ? " is-level" : "")} title={badge}>
            {leveledUp && <i className="gi-sparkle" aria-hidden="true" />}
            <span>{badge}</span>
          </span>
        )}
      </li>
    );
  };

  /* ---------- Gold dust salvage (金粉袋子) ---------- */
  const canSalvage = Boolean(goldDustRelic && onSalvage);
  const handleSalvage = useCallback(async (index, fromEl) => {
    if (!onSalvage) return;
    const item = resolvedCards[index];
    const current = salvageRef.current[index]?.state;
    if (!item || current === "pending" || current === "done") return;
    const setState = (value) => {
      salvageRef.current = { ...salvageRef.current, [index]: value };
      if (mountedRef.current) setSalvageStates(salvageRef.current);
    };
    playClick();
    setState({ state: "pending" });
    try {
      const res = await onSalvage(
        {
          cardId: String(item.card.id ?? item.entry.id),
          variant: item.entry.variant === "alt" ? "alt" : "normal",
          count: 1,
        },
        fromEl || null,
      );
      const salvage = res?.salvage || {};
      const grams = Math.max(0, Math.floor(Number(salvage.grams) || 0));
      const total = Number.isFinite(Number(salvage.goldDust)) ? Math.max(0, Math.floor(Number(salvage.goldDust))) : null;
      setState({ state: "done", grams, total, burst: Boolean(salvage.burst) });
      playAffixSelect(true);
    } catch {
      setState({ state: "error" });
    }
  }, [onSalvage, resolvedCards]);

  const renderSalvage = (index, className = "") => {
    const item = resolvedCards[index];
    if (!canSalvage || !item || !isGameDeckCard(item.card)) return null;
    const record = salvageStates[index] || null;
    const extra = className ? " " + className : "";
    if (record?.state === "done") {
      // Gram counter: what this copy gave, and how full the pouch is now.
      const total = record.total;
      const fill = total == null ? 0 : clamp01(total / GOLD_DUST_MAX);
      return (
        <span
          className={"ob-dust-chip" + (record.burst ? " is-burst" : "") + extra}
          role="status"
          style={{ "--dust": fill.toFixed(3) }}
        >
          <DustGlyph size={13} />
          <b className="ob-dust-gain">+{record.grams} 克</b>
          {record.burst ? (
            <span className="ob-dust-total">满袋兑现！</span>
          ) : total != null ? (
            <span className="ob-dust-total">
              <span className="ob-dust-meter" aria-hidden="true">
                <i />
              </span>
              {total}/{GOLD_DUST_MAX}
            </span>
          ) : null}
        </span>
      );
    }
    if (!dupFlags[index]) return null;
    // One copy per card from the stage: the pack's other copy stays put.
    const cardKey = String(item.entry.id);
    const sibling = resolvedCards.some((x, j) =>
      j !== index && String(x.entry.id) === cardKey && ["pending", "done"].includes(salvageStates[j]?.state),
    );
    if (sibling) return null;
    const state = record?.state || "idle";
    return (
      <button
        type="button"
        className={`ob-salvage-btn is-${state}${extra}`}
        disabled={state === "pending"}
        aria-busy={state === "pending" || undefined}
        aria-label={`把这张重复的 ${item.card.name} 分解成金粉`}
        onClick={(e) => handleSalvage(index, e.currentTarget)}
      >
        <DustGlyph size={13} />
        <span>
          {state === "pending"
            ? "分解中…"
            : state === "error"
              ? "分解失败 · 重试"
              : "分解成金粉"}
        </span>
      </button>
    );
  };

  /* ---------- First-run guide, step 1 (place 022 into Book!) ---------- */
  // Step "open" flips to "place" server-side as soon as the starter opens, so
  // either step + a revealed 022 shows the one-line hint and the CTA.
  const hasToraemon = resolvedCards.some((x) => String(x.card.id ?? x.entry.id) === TORAEMON_CARD_ID);
  const tutorialActive = done && hasToraemon && (tutorialStep === "open" || tutorialStep === "place");
  const placeInBook = () => {
    // Settle the opening (clears its recovery record, credits held coins),
    // then let main.jsx open Book!.
    if (!onPlaceInBook) {
      playClick();
      onClose?.();
      return;
    }
    onClose?.();
    onPlaceInBook();
  };
  const placeBlock = tutorialActive ? (
    <div className="ob-place">
      <GuideHint text="把它放进 Book!，它会为你攒金币" arrow="down" className="ob-place-hint" />
      <button
        type="button"
        className={guideClass(true, "gi-btn gi-btn--lg ob-place-cta")}
        onClick={placeInBook}
      >
        <BookDeckGlyph size={20} />
        <span>放入 Book!</span>
      </button>
    </div>
  ) : null;

  /* ---------- Luck (奇运积蓄): numbers stay hidden until 013 is in Book! ---------- */
  const luckKnown = typeof luckVisible === "boolean";
  const luckShown = luckKnown ? luckVisible : true;
  const luckPct = (n) => (luckShown ? `${Number(n) || 0}%` : "？？");
  const luckSurfaced = !isStarter && (
    Boolean(opening.luckUnlocked) ||
    (luckKnown && (Boolean(opening.luckReset) || Boolean(opening.consumedMaxLuck) || Boolean(opening.hitJackpot) || Number(opening.luckDelta) > 0))
  );

  // Emotional card-bounce animation when a jackpot empties the Luck Passbook and owned Lucky Relics bounce it back up!
  useEffect(() => {
    if (!done || isStarter) return undefined;
    const contributors = Array.isArray(opening.floorContributors) ? opening.floorContributors : [];
    if (!opening.luckReset || contributors.length === 0) return undefined;
    if (floorAnimPlayedRef.current === opening.openingId) return undefined;

    floorAnimPlayedRef.current = opening.openingId;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setFloorAnimPct(opening.floorTotal ?? opening.luck ?? 0);
      return undefined;
    }

    const timers = [];
    setFloorAnimPct(0);
    setBouncingRelicId(null);
    setBouncedRelicMap({});

    let running = 0;
    contributors.forEach((relic, idx) => {
      const at = 360 + idx * 420;
      timers.push(
        setTimeout(() => {
          running = Math.min(100, running + Number(relic.bonus || 0));
          setBouncingRelicId(relic.id);
          setBouncedRelicMap((prev) => ({ ...prev, [relic.id]: relic.bonus }));
          setFloorAnimPct(running);
          playRelicBounce(idx);
        }, at),
      );
      timers.push(
        setTimeout(() => {
          setBouncingRelicId((cur) => (cur === relic.id ? null : cur));
        }, at + 350),
      );
    });

    return () => {
      timers.forEach(clearTimeout);
    };
  }, [done, isStarter, opening.floorContributors, opening.floorTotal, opening.luck, opening.luckReset, opening.openingId]);
  const altHits = resolvedCards.filter((x) => x.isAlt).length;
  const mythicHits = resolvedCards.filter((x) => !x.isAlt && x.tier.id === "mythic").length;
  const legendHits = resolvedCards.filter((x) => !x.isAlt && x.tier.id === "cosmos").length;
  const epicHits = resolvedCards.filter((x) => !x.isAlt && x.tier.id === "holo").length;
  const canBuyAgain =
    Boolean(onBuyAgain && packConfig) && coins >= (packConfig?.cost ?? Infinity) && !busy;

  // Base row = the pack's own cards; the spill pile = 叠张 / 诞生 / 附赠.
  const allSpill = resolvedCards.length > 0 && resolvedCards.every((x) => x.spill);
  const baseIndices = resolvedCards.map((_, i) => i).filter((i) => allSpill || !resolvedCards[i].spill);
  const spillIndices = allSpill ? [] : resolvedCards.map((_, i) => i).filter((i) => resolvedCards[i].spill);

  // One card slot of the reveal table. `layout`: { spill, pos, count } — the
  // base row fans like before; cards past the pack size overlap in the pile.
  const renderSlot = (i, layout) => {
    const item = resolvedCards[i];
    const phase = cardPhases[i] || "sealed";
    const isRevealed = phase === "revealed";
    const isAnimating = phase === "charging" || phase === "flipping";
    const isSealed = phase === "sealed";
    const spec = item.reveal;
    const centerOffset = layout.spill ? 0 : layout.pos - (layout.count - 1) / 2;
    const fanRot = layout.spill ? (layout.pos % 2 ? 1 : -1) * (3 + (layout.pos % 3)) : centerOffset * 2.2;
    const fanY = layout.spill ? 0 : Math.abs(centerOffset) * 4;

    // Live multi-stage rarity color progression (zero spoilers while sealed!)
    const displayKind = isSealed
      ? ""
      : phase === "charging"
        ? (slotDisplayKinds[i] || spec.initialKind || spec.kind)
        : spec.kind;
    const implodeLevel = phase === "charging" ? (slotImploding[i] || 0) : 0;
    const isSupremeAlt = spec.altPrestige === "supreme" || spec.altPrestige === "legendary";

    // ZERO SPOILERS: Never attach rarity classes while sealed!
    const slotClasses = [
      "fan-slot",
      `phase-${phase}`,
      displayKind ? `reveal-${displayKind}` : "",
      !isSealed && isSupremeAlt && displayKind === "alt" ? "is-supreme-alt" : "",
      implodeLevel > 0 ? `is-imploding implode-${implodeLevel}` : "",
      isRevealed ? "is-revealed" : "",
      isSealed ? "is-sealed" : "",
      spotlightIdx === i ? "is-spotlighted" : "",
      layout.spill ? "is-spill" : "",
      layout.spill && isRevealed && noteIndex === i ? "is-noted" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const handleCardActivate = () => {
      if (isSealed) {
        triggerReveal(i);
      } else if (isRevealed && layout.spill && noteIndex !== i) {
        playAffixSelect(spec.isAlt || spec.tier.order >= 5);
        setNoteIndex(i);
      } else if (isRevealed) {
        playClick();
        onInspect?.(item.card, item.entry.variant);
      }
    };

    return (
      <div
        key={i}
        ref={(el) => {
          slotRefs.current[i] = el;
        }}
        className={slotClasses}
        style={{
          "--slot-index": i,
          "--fan-rot": `${fanRot.toFixed(1)}deg`,
          "--fan-y": `${fanY.toFixed(1)}px`,
          "--charge-ms": `${spec.chargeMs}ms`,
          "--flip-ms": `${spec.flipMs}ms`,
        }}
        onMouseEnter={() => {
          if (isSealed) playHoverTick();
        }}
      >
        {/* Backlit Rarity God-Rays, Soft Halo, Implosion Vortex & Shockwaves (ONLY mounted once clicked!) */}
        {!isSealed && (
          <div
            className={
              "hs-fx-backdrop reveal-" +
              displayKind +
              (isSupremeAlt && displayKind === "alt" ? " is-supreme-alt" : "")
            }
            aria-hidden="true"
          >
            <div className="hs-backglow" />
            {/* Flat starburst halo in the card-art style; only once the face is shown */}
            {(phase === "flipping" || isRevealed) && <div className="hs-burst" />}
            {(isAnimating || spec.postRevealRays) && <div className="hs-godrays" />}
            {implodeLevel > 0 && <div className="hs-implosion-ring" />}
            {phase === "flipping" && (
              <>
                <div className="hs-shockwave" />
                {(spec.spotlight || spec.kind === "holo") && (
                  <div className="hs-shockwave hs-shockwave-2" />
                )}
                {(spec.kind === "cosmos" || spec.kind === "mythic" || spec.kind === "gm" || spec.kind === "alt") && (
                  <div className="hs-shockwave hs-shockwave-3" />
                )}
              </>
            )}
          </div>
        )}

        {/* SINGLE PERSISTENT CARD SHELL: CardFace never unmounts when flipping -> revealed! */}
        <div
          className={"hs-card-frame phase-" + phase}
          role="button"
          tabIndex={isAnimating ? -1 : 0}
          aria-disabled={isAnimating}
          aria-label={
            isRevealed
              ? layout.spill && noteIndex !== i
                ? `选中 ${item.card.name}`
                : `查看 ${item.card.name} 详情`
              : layout.spill
                ? `翻开${item.spillTag?.label || "叠张"}的第 ${layout.pos + 1} 张卡`
                : `翻开第 ${i + 1} 张卡`
          }
          onClick={handleCardActivate}
          onPointerDown={(e) => !isAnimating && e.currentTarget.classList.add("is-pressed")}
          onPointerUp={(e) => e.currentTarget.classList.remove("is-pressed")}
          onPointerLeave={(e) => e.currentTarget.classList.remove("is-pressed")}
          onPointerCancel={(e) => e.currentTarget.classList.remove("is-pressed")}
          onKeyDown={(e) => {
            if (isAnimating) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              handleCardActivate();
            }
          }}
        >
          <div className="hs-flip-stage">
            <div
              className={
                "hs-flipper" +
                (phase === "charging" ? " is-charging" : "") +
                (phase === "flipping" ? ` is-flipping flip-${spec.kind}` : "") +
                (isRevealed ? " is-settled" : "")
              }
              onAnimationEnd={(e) => {
                if (
                  e.target === e.currentTarget &&
                  phase === "flipping" &&
                  String(e.animationName || "").startsWith("giFlip")
                ) {
                  finishFlip(i);
                }
              }}
            >
              {/* Neutral Spoiler-Free Card Back (0deg; hidden once revealed) */}
              <div className="hs-face hs-face-back" aria-hidden={isRevealed}>
                <CardBack
                  hint={isSealed ? "点击翻开" : ""}
                  compact
                />
                {phase === "charging" && (
                  <div className={"hs-rim-crack reveal-" + displayKind} aria-hidden="true" />
                )}
              </div>

              {/* Persistent Front Face (mounts on click, NEVER unmounts after reveal!) */}
              <div className="hs-face hs-face-front" aria-hidden={isSealed}>
                {!isSealed && (
                  <CardFace
                    card={item.card}
                    variant={item.entry.variant}
                    tilt={isRevealed}
                    autoShimmer={false}
                    idleWobble={false}
                    compact
                    phase={i * 1.15}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
        {layout.spill && item.spillTag && (
          <span className={`ob-spill-tag is-${item.spillTag.tone}`} aria-hidden="true">
            {item.spillTag.tone === "extra" ? <SpillGlyph size={12} /> : <i className="gi-sparkle" />}
            {item.spillTag.label}
          </span>
        )}
        {isRevealed && !layout.spill && (single ? (
          <span className={`fan-card-note reveal-${spec.kind}`}>
            <i className="fan-note-dot" aria-hidden="true" />
            <span>{item.card.name}</span>
          </span>
        ) : (
          <button
            type="button"
            className={`fan-card-note reveal-${spec.kind}`}
            aria-pressed={noteIndex === i}
            aria-controls="revealed-card-note"
            onClick={() => {
              if (noteIndex !== i) {
                playAffixSelect(spec.isAlt || spec.tier.order >= 5);
                setNoteIndex(i);
              }
            }}
          >
            <i className="fan-note-dot" aria-hidden="true" />
            <span>{item.card.name}</span>
            <AffixGems affixes={getPullAffixLines(item.card, item.entry)} max={3} />
          </button>
        ))}
        {isRevealed && !layout.spill && renderSalvage(i)}
      </div>
    );
  };

  return (
    <div
      ref={stageRef}
      hidden={inspecting}
      className={[
        "opening-overlay",
        "theme-" + id,
        "phase-" + step,
        shakeLevel > 0 ? `stage-shake shake-${shakeLevel}` : "",
        flashMode ? "flash-" + flashMode : "",
        spotlightIdx >= 0 ? "has-spotlight" : "",
        stageEclipse ? "is-eclipse" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      role="dialog"
      aria-modal="true"
      aria-label={meta.title + " · 拆包舞台"}
    >
      {/* Island Pop stage ground: violet night, spotlight disc, sparkles, flat sunburst */}
      <div className="opening-bg-swirl" aria-hidden="true" />
      <div className="opening-spotlight-scrim" aria-hidden="true" />
      <div className="opening-eclipse-scrim" aria-hidden="true" />
      <div className="opening-flash-layer" aria-hidden="true" />
      <BurstCanvas ref={burstRef} className="opening-particles" />

      {/* Minimal Game-Client Top HUD (with live Coin Counter pill for coin flight target!) */}
      <header className="opening-hud">
        <div className="opening-brand">
          <span className="opening-series">{meta.en}</span>
          <h2>{meta.title}</h2>
        </div>

        <div className="opening-hud-right">
          {step === "cards" && !single && (
            <div className="opening-progress-pill">
              已揭示 <b>{revealedCount}</b> / {resolvedCards.length}
            </div>
          )}

          <div
            ref={coinPillRef}
            data-coin-target=""
            className={
              "opening-coin-pill" +
              (coinPopSeq > 0 ? (coinPopSeq % 2 === 1 ? " is-pop-a" : " is-pop-b") : "") +
              (coinCollecting ? " is-collecting" : "")
            }
            aria-label={`当前金币 ${coins}`}
          >
            <Coin size="sm" />
            <strong>{fmt(coins)}</strong>
          </div>

          <button
            type="button"
            className="opening-close-btn"
            ref={closeButtonRef}
            onClick={() => {
              playClick();
              onClose?.();
            }}
            aria-label="关闭开包舞台"
          >
            <X size={20} />
          </button>
        </div>
      </header>

      {/* Rarity Celebration Callout Toast */}
      {callout && (!single || !noted) && (
        <div className={"opening-callout kind-" + callout.kind} role="status">
          <strong>{callout.title}</strong>
          <span>{callout.sub}</span>
        </div>
      )}

      {/* Intermediate False-Out Breakthrough Pulse Banner (e.g. Purple -> S Orange before SS Eclipse!) */}
      {breakthroughBanner && !raritySplash && (
        <div
          key={`${breakthroughBanner.index}-${breakthroughBanner.kind}-${breakthroughBanner.code}`}
          className={"gi-breakthrough-banner kind-" + breakthroughBanner.kind}
          role="status"
          aria-live="polite"
        >
          <span className="gi-bt-code">{breakthroughBanner.code}</span>
          <strong>{breakthroughBanner.label}</strong>
        </div>
      )}

      {/* Full-Screen Cinematic Breakthrough Splash for A / S / SS / GM / Full-Art (tap anywhere to flip!) */}
      {raritySplash && (
        <button
          type="button"
          className={[
            "gi-rarity-splash",
            "kind-" + raritySplash.kind,
            "style-" + (raritySplash.style || "pillar"),
            raritySplash.altPrestige ? "prestige-" + raritySplash.altPrestige : "",
          ]
            .filter(Boolean)
            .join(" ")}
          style={{
            "--splash-accent": raritySplash.accent,
            "--splash-accent-2": raritySplash.accent2,
            "--splash-ms": `${raritySplash.durationMs}ms`,
          }}
          aria-label={`${raritySplash.code} ${raritySplash.title}，轻点直接翻面`}
          onClick={() => executeFlip(raritySplash.index)}
        >
          <span className="gi-splash-pillar" aria-hidden="true" />
          {(raritySplash.style === "sovereign" || raritySplash.style === "supreme" || raritySplash.style === "prismatic") && (
            <span className="gi-splash-pillar gi-splash-pillar-core" aria-hidden="true" />
          )}
          <span className="gi-splash-rays" aria-hidden="true" />
          {raritySplash.flare && (
            <span className={"gi-splash-flare flare-" + raritySplash.flare} aria-hidden="true" />
          )}
          {(raritySplash.flare === "dual" || raritySplash.flare === "supreme") && (
            <span className={"gi-splash-flare gi-splash-flare-cross flare-" + raritySplash.flare} aria-hidden="true" />
          )}
          <span className="gi-splash-seal" aria-hidden="true">
            <RaritySealSvg variant={raritySplash.seal || "sunburst"} />
          </span>
          <span className="gi-splash-ring" aria-hidden="true" />
          <span className="gi-splash-ring gi-splash-ring-2" aria-hidden="true" />
          {(raritySplash.style === "sovereign" || raritySplash.style === "supreme" || raritySplash.style === "prismatic") && (
            <span className="gi-splash-ring gi-splash-ring-3" aria-hidden="true" />
          )}
          <span className="gi-splash-emblem">
            <em className="gi-splash-sub">{raritySplash.sub}</em>
            <strong className="gi-splash-code">{raritySplash.code}</strong>
            <span className="gi-splash-title">{raritySplash.title}</span>
          </span>
          <span className="gi-splash-skip">轻点屏幕立即揭晓</span>
        </button>
      )}

      {/* MAIN STAGE CENTER */}
      <div className="opening-center">
        {step !== "cards" ? (
          <div
            className="tear-arena"
            onPointerDown={onTearPointerDown}
            onPointerMove={onTearPointerMove}
            onPointerUp={onTearPointerEnd}
            onPointerCancel={onTearPointerCancel}
          >
            <div className="tear-pack-wrap">
              <PackArt
                id={id}
                large
                charging={step === "charging"}
                compressing={packCompressing}
                torn={step === "burst"}
                tearProgress={tearProgress}
                tearDir={tearDir}
              />
            </div>

            {/* Interactive Swipe Guide (disappears seamlessly once charging/burst starts!) */}
            <div
              className={"tear-guide" + (step !== "sealed" ? " is-hidden" : "")}
            >
              <div className="tear-guide-track">
                <Scissors size={14} className="tear-scissor-icon" />
                <span>
                  {isStarter
                    ? "轻点卡包或横向滑动，免费撕开你的第一包卡牌"
                    : isMilestonePassbook
                      ? "累计拆包满 10 包达成！轻点或滑动撕开十包里程碑礼"
                      : isMilestoneDice
                        ? "累计拆包满 20 包达成！轻点或滑动撕开二十包里程碑礼"
                        : "轻点卡包，或沿封口横向撕开"}
                </span>
                <ChevronsRight size={15} className="tear-chevron-anim" />
              </div>
              <div className="tear-meter" aria-hidden="true">
                <i style={{ transform: `scaleX(${tearProgress})` }} />
              </div>
            </div>

            {/* Only surface a retry button if an actual network error happened — otherwise the shaking pack animation is the seamless loader! */}
            {step === "charging" && assets.status === "error" && (
              <div className="opening-asset-readiness state-error" role="alert" aria-live="polite">
                <strong>卡面加载中断</strong>
                <span>{assets.error || "请检查网络后重试"}</span>
                <button type="button" className="gi-btn gi-btn--sm gi-btn--paper readiness-retry" onClick={retryOpeningAssets}>
                  <RotateCcw size={14} /> 重新载入卡面
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className={"reveal-arena" + (single ? " is-single" : "") + (spillIndices.length > 0 ? " has-spill" : "")}>
            {spillIndices.length > 0 ? (
              <div ref={fanRef} className="ob-fan-wrap">
                <div className={`balatro-fan fan-count-${baseIndices.length}`}>
                  {baseIndices.map((i, k) => renderSlot(i, { spill: false, pos: k, count: baseIndices.length }))}
                </div>
                <div
                  className={`ob-spill spill-count-${spillIndices.length}`}
                  role="group"
                  aria-label={`叠张与诞生 ${spillIndices.length} 张`}
                >
                  {spillIndices.map((i, k) => renderSlot(i, { spill: true, pos: k, count: spillIndices.length }))}
                </div>
              </div>
            ) : (
              <div ref={fanRef} className={`balatro-fan fan-count-${baseIndices.length}`}>
                {baseIndices.map((i, k) => renderSlot(i, { spill: false, pos: k, count: baseIndices.length }))}
              </div>
            )}
            {noted && (
              <article
                key={`${noted.card.id}-${noteIndex}`}
                id="revealed-card-note"
                className={`revealed-card-note reveal-${noted.reveal.kind}${noted.isAlt ? " is-alt" : ""}`}
                aria-labelledby="revealed-card-name"
                style={{
                  "--note-accent": noted.reveal.accent,
                  "--note-accent-2": noted.tier.secondary || noted.reveal.accent,
                  "--note-glow": noted.reveal.glow,
                }}
              >
                <header className="reveal-note-heading">
                  <div className="reveal-note-title-wrap">
                    <span className="reveal-note-num">№ {noted.card.number}</span>
                    <h3 id="revealed-card-name">{noted.card.name}</h3>
                  </div>
                  <div className="reveal-note-badges">
                    <span className={`reveal-note-rank reveal-${noted.tier.id}`}>
                      {(noted.tier.id === "mythic" || noted.tier.id === "cosmos") && (
                        <Crown size={11} aria-hidden="true" />
                      )}
                      {noted.card.rank && noted.card.rank !== "—"
                        ? `${noted.card.rank} 级 · ${noted.tier.grade}`
                        : "等级未公开"}
                    </span>
                    {noted.isAlt && (
                      <span className="reveal-note-alt-pill">
                        <Sparkles size={10} aria-hidden="true" />
                        全幅异画
                      </span>
                    )}
                    {noted.spill && noted.spillTag && !allSpill && (
                      <span className={`reveal-note-spill is-${noted.spillTag.tone}`}>
                        {noted.spillTag.tone === "extra" ? <SpillGlyph size={11} /> : <i className="gi-sparkle" aria-hidden="true" />}
                        {noted.spillTag.label}
                      </span>
                    )}
                  </div>
                </header>
                <div className="reveal-note-facts">
                  <span className="reveal-fact-chip">
                    <Layers size={11} aria-hidden="true" />
                    {noted.card.limit != null
                      ? `原作上限 ${noted.card.limit} 张`
                      : noted.card.limitText === "∞" ? "原作卡化不限" : "卡化上限未公开"}
                  </span>
                  {tierOdds && (
                    <span className="reveal-fact-chip is-odds">
                      <Sparkles size={11} aria-hidden="true" />
                      {noted.tier.grade}卡概率 {tierOdds.prob.toLocaleString("zh-CN", { style: "percent", maximumFractionDigits: 2 })}
                    </span>
                  )}
                  {noted.spill && !allSpill && renderSalvage(noteIndex, "is-inline")}
                  {onInspect && (
                    <button
                      type="button"
                      className="reveal-inspect-chip"
                      onClick={() => {
                        playClick();
                        onInspect(noted.card, noted.entry.variant);
                      }}
                    >
                      <Eye size={11} aria-hidden="true" />
                      <span>高清鉴赏</span>
                    </button>
                  )}
                </div>
                {isGameDeckCard(noted.card) ? (
                  <section className="reveal-affixes" aria-label="词条">
                    <AffixReveal
                      lines={getPullAffixLines(noted.card, noted.entry)}
                      playKey={`${noted.card.id}-${noteIndex}`}
                      instant={affixSeenRef.current.has(noteIndex)}
                      startDelay={noted.reveal?.spotlight ? 260 : 140}
                      onDone={() => affixSeenRef.current.add(noteIndex)}
                    />
                  </section>
                ) : notedEffect ? (
                  <div className={`reveal-ability-banner is-${notedEffect.kind} tone-${notedEffect.tone}`}>
                    <div className="rab-head">
                      <span className="rab-kind">
                        <Sparkles size={11} aria-hidden="true" />
                        {notedEffect.kindLabel}
                      </span>
                      <strong>{notedEffect.title}</strong>
                    </div>
                    <p>{notedEffect.unlockNotice || notedEffect.summary}</p>
                  </div>
                ) : null}
                <CardStoryNotes
                  key={noted.card.id}
                  cardId={noted.card.id}
                  progress={storyProgress}
                  fallback={noted.card.description}
                  onVisitSeries={done ? onClose : undefined}
                  context="opening"
                />
              </article>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM TACTILE ACTION DOCK */}
      <footer className={"opening-dock" + (stripShown && hasStrip ? " has-book-strip" : "") + (tutorialActive ? " is-guided" : "")}>
        {/* Book! 成长触发带: slides up once every card is revealed. */}
        {step === "cards" && done && hasStrip && stripShown && (
          <section className="ob-strip" aria-label={hasBookTrigger ? "Book! 成长触发" : "开包即时收获"}>
            <span className="ob-strip-tab" aria-hidden="true">
              {hasBookTrigger ? <BookDeckGlyph size={13} /> : <i className="gi-sparkle" />}
              {hasBookTrigger ? "Book! 成长" : "即时收获"}
            </span>
            <ol
              className={"ob-strip-track" + (stripMore ? " has-more" : "")}
              ref={stripTrackRef}
              onScroll={measureStrip}
            >
              {bookChips.map(renderChip)}
            </ol>
          </section>
        )}

        {step !== "cards" ? (
          step === "sealed" ? (
            <button
              type="button"
              className="gi-btn gi-btn--lg dock-cta"
              onClick={triggerAutoRip}
            >
              <Scissors size={16} />
              <span>
                {isStarter
                  ? "一键撕开命运首包"
                  : isMilestonePassbook
                    ? "一键撕开十包里程碑礼"
                    : isMilestoneDice
                      ? "一键撕开二十包里程碑礼"
                      : "一键撕开封口"}
              </span>
              <ChevronsRight size={16} />
            </button>
          ) : (
            <div className="opening-dock-status" role="status" aria-live="polite">
              {assets.status === "error" ? (
                <button type="button" className="gi-btn gi-btn--sm gi-btn--paper readiness-retry" onClick={retryOpeningAssets}>
                  <RotateCcw size={14} /> 重新载入卡面
                </button>
              ) : (
                <span>{step === "burst" ? "封口破开！" : "念气涌动，正在破封…"}</span>
              )}
            </div>
          )
        ) : isStarter && done && tutorialActive ? (
          // Guide step 1: one line + one button, nothing else competes.
          <div className="starter-wealth-card is-guided">{placeBlock}</div>
        ) : isStarter && done ? (
          <div className="starter-wealth-card" role="status">
            <div className="swc-copy">
              <span className={"swc-eyebrow" + (resolvedCards[0]?.isAlt ? " is-alt" : "")}>
                <Sparkles size={13} />
                {resolvedCards[0]?.isAlt ? "登岛初遇 · 全幅异画「脱拉A梦」" : "登岛初遇 · 「脱拉A梦」"}
              </span>
              <h3>
                {welcomeReward > 0 ? (
                  <>
                    脱拉A梦送来了{" "}
                    <span className="gi-coins swc-coins">
                      <Coin size="sm" />
                      {fmt(welcomeReward)}
                    </span>
                  </>
                ) : (
                  "脱拉A梦成了你的第一位伙伴"
                )}
              </h3>
              <p>
                它的四次元腹袋每 <b>5 分钟</b>攒{" "}
                <span className="gi-coins">
                  <Coin size="xs" />
                  10
                </span>
                ，放进 Book! 才会开始积蓄。
              </p>
              {shareImageError && <p role="alert">图片生成失败，请重试。</p>}
            </div>
            <div className="swc-actions">
              <div className="dock-share-group">
                <button
                  type="button"
                  className="gi-btn gi-btn--night dock-share-btn"
                  disabled={sharingImage}
                  onClick={handleShareImage}
                >
                  <ImageDown size={14} />
                  <span>{sharingImage ? "生成中…" : "分享图片"}</span>
                </button>
                <button
                  type="button"
                  className={"gi-btn gi-btn--night dock-share-btn" + (textCopied ? " is-copied" : "")}
                  onClick={handleShareText}
                >
                  {textCopied ? <Check size={14} /> : <FileText size={14} />}
                  <span>{textCopied ? "已复制文字" : "分享文字"}</span>
                </button>
              </div>
              <button
                type="button"
                className="gi-btn gi-btn--lg swc-cta"
                onClick={() => {
                  playClick();
                  onClose?.();
                }}
              >
                <span>收下脱拉A梦 · 开始开包</span>
              </button>
            </div>
          </div>
        ) : isMilestone && done ? (
          <div className="starter-wealth-card" role="status">
            <div className="swc-copy">
              <span className={"swc-eyebrow" + (resolvedCards[0]?.isAlt ? " is-alt" : "")}>
                <Sparkles size={13} />
                {isMilestonePassbook
                  ? resolvedCards[0]?.isAlt
                    ? "十包里程碑礼 · 全幅异画「幸运存折」"
                    : "十包里程碑礼 · 「幸运存折」"
                  : resolvedCards[0]?.isAlt
                    ? "二十包里程碑礼 · 全幅异画「风险骰子」"
                    : "二十包里程碑礼 · 「风险骰子」"}
              </span>
              <h3>
                {isMilestonePassbook
                  ? "№ 013 幸运存折到手了"
                  : "多利亚斯「风险骰子」赌台已开放"}
              </h3>
              <p>
                {isMilestonePassbook
                  ? "放进 Book!，奇运积蓄的刻度就会显形。"
                  : "放进 Book!，每次收菜都会自动掷一次二十面骰。"}
              </p>
              {shareImageError && <p role="alert">图片生成失败，请重试。</p>}
            </div>
            <div className="swc-actions">
              <div className="dock-share-group">
                <button
                  type="button"
                  className="gi-btn gi-btn--night dock-share-btn"
                  disabled={sharingImage}
                  onClick={handleShareImage}
                >
                  <ImageDown size={14} />
                  <span>{sharingImage ? "生成中…" : "分享图片"}</span>
                </button>
                <button
                  type="button"
                  className={"gi-btn gi-btn--night dock-share-btn" + (textCopied ? " is-copied" : "")}
                  onClick={handleShareText}
                >
                  {textCopied ? <Check size={14} /> : <FileText size={14} />}
                  <span>{textCopied ? "已复制文字" : "分享文字"}</span>
                </button>
              </div>
              <button
                type="button"
                className="gi-btn gi-btn--lg swc-cta"
                onClick={() => {
                  playClick();
                  onClose?.();
                }}
              >
                <span>
                  {isMilestonePassbook
                    ? "收下幸运存折 · 继续冒险"
                    : "收下风险骰子 · 继续冒险"}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="dock-cards-bar">
            <div className="dock-summary">
              {done ? (
                <>
                  <span>本包已全部收进 Book!</span>
                  {shareImageError && <span role="alert">图片生成失败，请重试。</span>}
                  {altHits > 0 && (
                    <b className="sum-alt">
                      <Sparkles size={13} /> {altHits} 张彩虹全幅
                    </b>
                  )}
                  {mythicHits > 0 && (
                    <b className="sum-mythic">
                      <Crown size={13} /> {mythicHits} 张 SS 神话
                    </b>
                  )}
                  {legendHits > 0 && (
                    <b className="sum-gold">
                      <Crown size={13} /> {legendHits} 张 S 传说
                    </b>
                  )}
                  {epicHits > 0 && (
                    <b className="sum-epic">
                      <Sparkles size={13} /> {epicHits} 张 A 史诗
                    </b>
                  )}
                  {spillIndices.length > 0 && (
                    <b className="sum-spill">
                      <SpillGlyph size={13} /> 多开 {spillIndices.length} 张
                    </b>
                  )}
                  {Array.isArray(opening.newlyUnlockedPacks) && opening.newlyUnlockedPacks.length > 0 && (
                    <span className="opening-unlock-banner" role="status">
                      <Sparkles size={13} />
                      <span>
                        新卡包解锁：{opening.newlyUnlockedPacks.map((pid) => series[pid]?.title || pid).join("、")}！
                      </span>
                    </span>
                  )}
                  {luckSurfaced && opening.luckReset && Array.isArray(opening.floorContributors) && opening.floorContributors.length > 0 ? (
                    <span className={"opening-floor-bounce" + (luckShown ? "" : " is-veiled")} role="status">
                      <span className="ofb-label">
                        <GreedRingGlyph size={13} />
                        <span>
                          {opening.consumedMaxLuck ? "大吉兑现 · " : "奇运回涌 · "}
                          <b>{luckPct(floorAnimPct !== null ? floorAnimPct : (opening.floorTotal ?? opening.luck ?? 0))}</b>
                        </span>
                      </span>
                      <span className="ofb-relics">
                        {opening.floorContributors.map((relic) => {
                          const isBouncing = bouncingRelicId === relic.id;
                          const poppedBonus = bouncedRelicMap[relic.id];
                          return (
                            <span
                              key={relic.id}
                              className={
                                "ofb-relic-chip" +
                                (isBouncing ? " is-bouncing" : "") +
                                (poppedBonus ? " has-bounced" : "")
                              }
                              title={`${relic.name}：清空后奇运回涌 +${luckPct(relic.bonus)}`}
                            >
                              <img
                                src={thumbURL(relic.id, "normal")}
                                alt={relic.name}
                                width="20"
                                height="28"
                              />
                              <em>+{luckPct(relic.bonus)}</em>
                              {poppedBonus && (
                                <i className="ofb-relic-pop" aria-hidden="true">
                                  +{luckPct(poppedBonus)}
                                </i>
                              )}
                            </span>
                          );
                        })}
                      </span>
                    </span>
                  ) : luckSurfaced && opening.consumedMaxLuck ? (
                    <span className="opening-luck-banner is-jackpot">
                      <GreedRingGlyph size={14} /> 大吉降临 · 奇运积蓄已兑现归零
                    </span>
                  ) : luckSurfaced && !opening.luckReset && Number(opening.luckDelta) > 0 ? (
                    <span className={"opening-luck-banner" + (luckShown ? "" : " is-veiled")}>
                      <GreedRingGlyph size={14} /> 奇运积蓄 +{luckPct(opening.luckDelta)}
                      {luckShown && `（当前 ${opening.luck ?? 0}%）`}
                    </span>
                  ) : luckSurfaced && opening.hitJackpot ? (
                    <span className="opening-luck-banner is-jackpot">
                      <GreedRingGlyph size={14} /> 鸿运已至 · 奇运积蓄重归起点
                    </span>
                  ) : null}
                </>
              ) : (
                <span>
                  {isStarter
                    ? "点击卡片唤醒稀有念光，揭晓你的第一张卡牌"
                    : single ? "点击卡背，揭晓这张卡。" : "点击想翻开的卡背。"}
                </span>
              )}
            </div>

            <div className="dock-actions">
              {!done ? (
                <button
                  type="button"
                  className="gi-btn gi-btn--lg dock-cta"
                  disabled={sealedCount === 0}
                  onClick={() => {
                    playClick();
                    revealAllCascade();
                  }}
                >
                  <Sparkles size={16} />
                  <span>
                    {sealedCount === 0
                      ? "正在绽放…"
                      : isStarter
                        ? "翻开命运首卡"
                        : single ? "翻开这张卡" : "依次全部翻开"}
                  </span>
                </button>
              ) : tutorialActive ? (
                <>
                  <button
                    type="button"
                    className="gi-btn gi-btn--ghost dock-later"
                    onClick={() => {
                      playClick();
                      onClose?.();
                    }}
                  >
                    <span>稍后再放</span>
                  </button>
                  {placeBlock}
                </>
              ) : (
                <>
                  <div className="dock-share-group">
                    <button
                      type="button"
                      className="gi-btn gi-btn--night dock-share-btn"
                      disabled={sharingImage}
                      onClick={handleShareImage}
                    >
                      <ImageDown size={15} />
                      <span>{sharingImage ? "生成中…" : "分享图片"}</span>
                    </button>
                    <button
                      type="button"
                      className={"gi-btn gi-btn--night dock-share-btn" + (textCopied ? " is-copied" : "")}
                      onClick={handleShareText}
                    >
                      {textCopied ? <Check size={15} /> : <FileText size={15} />}
                      <span>{textCopied ? "已复制" : "分享文字"}</span>
                    </button>
                  </div>
                  {packConfig && onBuyAgain && (
                    <button
                      type="button"
                      className="gi-btn gi-btn--paper gi-btn--lg dock-again"
                      disabled={!canBuyAgain}
                      onClick={() => {
                        playClick();
                        onBuyAgain(packConfig);
                      }}
                    >
                      <RotateCcw size={15} />
                      <span>{busy ? "取包中…" : "再来一包"}</span>
                      <span className="dock-cost">
                        <Coin size="sm" />
                        {packConfig.cost}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="gi-btn gi-btn--lg dock-cta"
                    onClick={() => {
                      playClick();
                      onClose?.();
                    }}
                  >
                    <span>收进 Book!</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </footer>

      {shareImageModal && (
        <ImageShareModal
          title={`${meta.title} · 开卡图片`}
          fileName={shareImageModal.fileName}
          shareTitle={`贪婪之岛 · ${meta.title} 开卡图片`}
          shareText={formatOpeningShareText({ opening, resolvedCards })}
          blob={shareImageModal.blob}
          dataUrl={shareImageModal.dataUrl}
          onClose={() => setShareImageModal(null)}
        />
      )}
    </div>
  );
}
