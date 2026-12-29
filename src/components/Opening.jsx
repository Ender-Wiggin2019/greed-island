import { CardKeywords } from "./CardKeywords";
/* ============================================================================
 * OPENING STAGE (Book! edition · v4)
 *
 * Props
 *   opening          A sealed preview until onTear, then a confirmed receipt.
 *                    The receipt carries these fields:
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
 *   stereoArtRemaining,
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
 *   heavenEquipped   true while S01 天堂制造 is equipped; exposes the upper
 *                    right one-tap fast-forward shortcut.
 *
 * Coins: main.jsx holds `instantCoins` (+ a positive `relicCoins`) under
 * "instant:" + openingId; the growth strip bursts them from its coin chip
 * (celebrateCoins requireHold). Styles: opening.css, opening-cast.css (via
 * style.css, after opening.css) + opening-book.css.
 * ========================================================================== */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronsRight,
  FastForward,
  RotateCcw,
  Scissors,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import { CardBack } from "./CardFace";
import OpeningCardFace from "./OpeningCardFace";
import { useI18n } from "../i18n/react.jsx";
import { stereoAction, stereoBadge } from "../utils/stereo-motion.js";
import { createStereoProgress } from "./OpeningStereoFace";
import StereoThumbnail from "./StereoThumbnail";
import { celebrateCoins } from "../utils/coin-fx";
import ImageShareModal from "./ImageShareModal";
import SeriesCompletionRewardStage from "./SeriesCompletionRewardStage";
import Dialog from "./Dialog";
import { useOpeningExit } from "../../shared/ui/OpeningExit.jsx";
import { Coin, PackArt, effectiveRateForPack } from "./Pack";
import { CoinText } from "./CoinText";
import { SubAffixChip } from "./SubAffixUI.tsx";
import { effectivePackCost } from "../book-engine";
import { acquireScrollLock } from "../utils/scroll-lock";
import StoryIcon from "./StoryIcon";
import { GuideHint, guideClass } from "./GuideSpotlight";
import {
  HeavenRushGlyph,
  AffixGlyphV4,
  AffixPrismGlyph,
  BookDeckGlyph,
  GreedRingGlyph,
  GrowthSproutGlyph,
  RaritySealSvg,
  RainbowPrismGlyph,
  RelicGlyph,
  TrophyCupGlyph,
  VaultGlyph,
} from "./IslandGlyphs";
import { BurstCanvas } from "./AmbientField";
import { cardArtURL, series, thumbURL } from "../game";
import { warmCardPreview } from "../utils/card-previews";
import { getSpecialCardEffect, packArtId, TEN_DRAW_PACK } from "../game-rules";
import { isGameDeckCard, VAULT_DEFS } from "../book-engine";
import { describeSubAffix } from "../domain/sub-affixes.ts";
import { getPrimaryAffixView } from "../domain/widgets-engine.ts";
import { RELICS } from "../spell-engine";
import { getPackImageUrl } from "../utils/opening-assets";
import { getOpeningArtSize, prefersLightRendering } from "../utils/opening-render";
import { warmCardType } from "../utils/card-print";
import { renderOpeningSharePng } from "../utils/opening-export";
import { getRarityTier, getRevealSpec } from "../utils/rarity";
import { formatOpeningShareText } from "../utils/share-export";
import { getStoryTheme } from "../utils/story-themes";
import { openingRateOf, useOpeningSpeed } from "../utils/opening-speed";
import { useRenderQuality, watchFrames } from "../utils/render-quality";
import { getParallaxCardAsset, getParallaxRaritySpec } from "../utils/parallax-cards.ts";
import { evaluateParallaxReveal } from "../utils/parallax-reveal-timeline.ts";
import { playParallaxRevealCue } from "../utils/parallaxRevealSfx.js";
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
import "../styles/opening-stereo.css";
import "../styles/opening-heaven.css";

const PACK_PALETTE = {
  starter: ["#ffe694", "#8ff5c6", "#f4b942", "#ffffff"],
  "milestone-passbook": ["#ffe89c", "#d896ff", "#8ff5c6", "#ffffff"],
  "milestone-dice": ["#ffe490", "#68c8ff", "#f4b942", "#ffffff"],
  spell: ["#9df8cb", "#ffe494", "#55cf9e", "#ffffff"],
  trade_ten: ["#48e1dc", "#ffe596", "#ff7b74", "#ffffff"],
  relic: ["#f2a8ff", "#ffe596", "#c678ff", "#ffffff"],
  adventure: ["#ffd982", "#ff9e5e", "#fff4c7", "#8be8ff"],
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

function revealForEntry(card, entry, stereoAsset, lang, t, tx) {
  const base = getRevealSpec(card, entry.variant);
  if (!stereoAsset) {
    const splash = base.splash
      ? { ...base.splash, code: tx(base.splash.code), title: tx(base.splash.title) }
      : null;
    const steps = base.steps?.map((step) => ({
      ...step,
      ...(step.splash ? { splash } : null),
      ...(step.banner ? { banner: { ...step.banner, label: tx(step.banner.label) } } : null),
    }));
    const callout = base.callout
      ? { ...base.callout, title: tx(base.callout.title), sub: tx(base.callout.sub) }
      : null;
    return { ...base, splash, steps, callout };
  }
  const rarity = getParallaxRaritySpec(stereoAsset.rarity);
  const badge = tx(stereoBadge(stereoAsset.cardId, rarity));
  const splash = {
    ...base.splash, code: rarity.code, title: stereoAction(stereoAsset.cardId) ? t("立体动画全幅") : t("立 体 全 幅"), sub: rarity.titleEn,
  };
  return {
    ...base, splash, label: badge, accent: rarity.accent, secondary: rarity.secondary,
    steps: base.steps?.map((step) => ({
      ...step,
      ...(step.splash ? { splash } : null),
      ...(step.banner ? { banner: { ...step.banner, label: tx(step.banner.label) } } : null),
    })),
    callout: { ...base.callout, title: `${badge} · ${card.name}`, sub: lang === "en" ? rarity.titleEn : tx(rarity.titleZh) },
  };
}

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
// Chip timeline (ms after the chip mounts) — mirrored in opening-book.css:
// lands ~460, bar grows 280→1040, level-up burst + badge at 980.
const LEVEL_UP_AT_MS = 980;
const GOLD_DUST_MAX = RELICS.gold_dust_bag?.max || 100;

/* ---------- Broadcast (播报) after the cards ----------
 * cards   each flip is followed by that card's affix lines (slot reels)
 * links   Book! reactions / instant rewards, one chip at a time
 * collect series progress, pack unlocks, luck — one row at a time
 * final   the action dock (再来一包) comes back
 * Every duration below is divided by the opening speed setting. */
const AFFIX_FX = {
  D: { order: 0, kind: "matte" },
  B: { order: 1, kind: "satin" },
  A: { order: 2, kind: "holo" },
  S: { order: 3, kind: "cosmos" },
  SS: { order: 4, kind: "mythic" },
};

// Heaven Made is a one-tap result shortcut. Keep a little breathing room so
// the stage still crosses its existing phases before the result sheet lands.
const HEAVEN_FAST_RATE = 24;

function linkBeatMs(chip) {
  if (chip?.trigger?.leveledUp) return 1750;
  if (chip?.trigger?.progress || chip?.progress) return 1300;
  if (chip?.rewards?.some((r) => r.type === "coins")) return 1200;
  return 950;
}

function collectBeatMs(item) {
  if (item?.type === "series") return item.complete ? 1900 : 1250;
  if (item?.type === "unlock") return 1500;
  return 1300;
}

/** Series (收藏系列) that this pack advanced or rewarded, plus newly unlocked packs. */
function buildCollectItems({ storyProgress, newIds, unlockedPacks, seriesRewards }) {
  const items = [];
  const rewardedIds = new Set(
    (Array.isArray(seriesRewards) ? seriesRewards : [])
      .map((r) => String(r?.seriesId || ""))
      .filter(Boolean),
  );
  const seenSeries = new Set();
  if ((newIds.size > 0 || rewardedIds.size > 0) && Array.isArray(storyProgress)) {
    for (const group of storyProgress) {
      const members = Object.keys(group?.members || {});
      const gained = members.filter((id) => newIds.has(id)).length;
      const rewarded = rewardedIds.has(group.id);
      if (gained <= 0 && !rewarded) continue;
      seenSeries.add(group.id);
      const total = Number(group.total) || members.length;
      const after = rewarded ? total : Math.min(total, Number(group.owned) || 0);
      const before = Math.max(0, after - gained);
      items.push({
        type: "series",
        key: "s-" + group.id,
        id: group.id,
        name: group.name,
        before,
        after,
        total,
        complete: rewarded || (total > 0 && after >= total),
        rewarded,
      });
    }
  }
  for (const reward of Array.isArray(seriesRewards) ? seriesRewards : []) {
    if (!reward?.seriesId || seenSeries.has(reward.seriesId)) continue;
    const total = Number(reward.total) || (Array.isArray(reward.memberIds) ? reward.memberIds.length : 1);
    items.push({
      type: "series",
      key: "s-" + reward.seriesId,
      id: reward.seriesId,
      name: reward.seriesName || reward.seriesId,
      before: total,
      after: total,
      total,
      complete: true,
      rewarded: true,
    });
  }
  // Rewarded sets lead, then other completed sets, then closest to completion.
  items.sort(
    (a, b) =>
      Number(Boolean(b.rewarded)) - Number(Boolean(a.rewarded)) ||
      Number(Boolean(b.complete)) - Number(Boolean(a.complete)) ||
      b.after / b.total - a.after / a.total,
  );
  for (const packId of Array.isArray(unlockedPacks) ? unlockedPacks : []) {
    items.push({ type: "unlock", key: "u-" + packId, packId: String(packId) });
  }
  return items;
}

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

/** Human-readable effect name that granted an extra or bonus card. */
function extraSourceFor(entry, byId, t, tx) {
  if (typeof entry?.extraSource === "string" && entry.extraSource.trim()) {
    return tx(entry.extraSource.trim());
  }
  if (entry?.bonusFrom) {
    const srcId = String(entry.bonusFrom);
    const card = byId?.get(srcId);
    if (card?.name) return card.name;
    if (srcId === "007") return t("怀孕之石");
    if (srcId === "060") return t("速递");
    return t("Book! 联动");
  }
  return t("叠张");
}

function formatEffectSource(source, lang, t) {
  const text = String(source || t("叠张")).trim();
  if (!text) return lang === "en" ? `"${t("叠张")}"` : `「${t("叠张")}」`;
  if (lang === "en") {
    if (text.startsWith('"') && text.endsWith('"')) return text;
    return `"${text}"`;
  }
  if (text.includes("「") && text.includes("」")) return text;
  return `「${text}」`;
}

/** Group consecutive extra/bonus cards sharing the same effect into reveal waves. */
function buildExtraWaves(resolvedCards, spillIndices, byId, t, tx) {
  const waves = [];
  for (const idx of spillIndices) {
    const item = resolvedCards[idx];
    const tag = item?.spillTag || { label: "叠张", tone: "extra" };
    const source = extraSourceFor(item?.entry, byId, t, tx);
    const verb = tag.tone === "born" ? "诞生" : "获得";
    const prev = waves[waves.length - 1];
    if (prev && prev.tone === tag.tone && prev.source === source) {
      prev.indices.push(idx);
    } else {
      waves.push({
        key: `w-${idx}-${tag.tone}-${source}`,
        indices: [idx],
        tone: tag.tone,
        tagLabel: tag.label,
        source,
        verb,
      });
    }
  }
  return waves;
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
function relicChips(opening, t, tx) {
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
      name: tx(def.name),
      deltaText: "",
      progress: null,
      from: 0,
      danger: false,
      rewards: [],
    };
    if (e.kind === "complete") {
      chip.deltaText = e.id === "sealed_wine" ? t("开封！") : t("兑现！");
      if (e.id === "sealed_wine" && gained > 0) chip.rewards.push({ type: "coins", amount: gained, label: "" });
    } else if (e.kind === "exploded") {
      chip.danger = true;
      chip.deltaText = t("引爆！");
      const loss = Math.max(0, Math.floor(Number(e.coins) || 0));
      if (loss > 0) chip.rewards.push({ type: "coins", amount: -loss, label: "" });
    } else if (e.kind === "defused") {
      chip.deltaText = t("已拆除");
    } else if (e.id === "countdown") {
      chip.danger = true;
      chip.deltaText = t("剩 {value} 包", { value });
      chip.progress = { value, max: def.max, text: `${value}/${def.max}` };
      chip.from = clamp01((value + 1) / def.max);
    } else {
      chip.deltaText = e.id === "sealed_wine" ? t("发酵 +1") : t("进度 +1");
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
function buildBookChips(opening, byId, t, tx) {
  const triggers = Array.isArray(opening?.bookTriggers) ? opening.bookTriggers.filter((tr) => tr && tr.cardId != null) : [];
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
  triggers.forEach((tr, i) => {
    const cardId = String(tr.cardId);
    const chip = {
      key: `t-${cardId}-${i}`,
      type: "trigger",
      cardId,
      name: nameOf(cardId) || tx(tr.cardName),
      trigger: tr,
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
      name: nameOf(cardId) || tx(head),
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
      rewards: [{ type: "coins", amount: instantCoins, label: t("即时金币") }],
    });
  }
  chips.push(...relicChips(opening, t, tx));
  return [...chips.filter(hasCoins), ...chips.filter((c) => !hasCoins(c))];
}

export default function Opening({
  opening,
  packConfig,
  fullArtRemaining = null,
  stereoArtRemaining = null,
  coins = 0,
  busy = false,
  byId,
  storyProgress,
  inspecting = false,
  preloadState = null,
  openingAssets = null,
  onRetryPreload = null,
  onRetryOpeningAssets = null,
  onTear,
  onBuyAgain,
  onInspect,
  onClose,
  tutorialStep = null,
  tutorialStage = "done",
  onPlaceInBook = null,
  bookDeck = [],
  goldDustRelic = false,
  onSalvage = null,
  owned = null,
  luckVisible,
  freePacks = null,
  discountRate = 0,
  streakDiscount = null,
  activeTempBuffs = null,
  onSeriesRewardAcknowledged = null,
  heavenEquipped = false,
}) {
  const { lang, t, tx } = useI18n();
  const locale = lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
  const fmtNum = (n) => Number(n || 0).toLocaleString(locale);
  const id = opening.pack.id;
  const stageKey = opening.stageKey ?? opening.openingId;
  const isTenDraw = id === TEN_DRAW_PACK.id || id === "rare_ten" || id === "full_art_ten" || id === "stereo_ten";
  const artSize = getOpeningArtSize(opening);
  const [lightDevice] = useState(() => prefersLightRendering());
  const isStarter = id === "starter";
  const isMilestonePassbook = id === "milestone-passbook";
  const isMilestoneDice = id === "milestone-dice";
  const isMilestone = isMilestonePassbook || isMilestoneDice;
  const welcomeReward = isStarter ? Number(opening.welcomeReward) || 0 : 0;
  const meta = series[id] || { title: opening.pack.name, en: "BOOSTER PACK" };
  const metaTitle = tx(meta.title);

  // Stage phases: "sealed" -> "charging" (continuous shake until assets ready!) -> "burst" -> "cards"
  const [step, setStep] = useState("sealed");
  const [tearing, setTearing] = useState(false);
  const [tearDir, setTearDir] = useState(1);
  // Per-card Hearthstone phases: "sealed" | "charging" | "flipping" | "revealed"
  const [cardPhases, setCardPhases] = useState({});
  // 画质 may step down between two cards, never in the middle of a flip.
  const animatingCard = Object.values(cardPhases).some((p) => p === "charging" || p === "flipping");
  const liveQuality = useRenderQuality();
  const qualityRef = useRef(liveQuality);
  if (!animatingCard) qualityRef.current = liveQuality;
  const quality = qualityRef.current;
  const lightFan = quality !== "high";
  const flatFan = quality === "low";
  // Per-card live rarity stage ("satin" -> "holo" -> "cosmos" -> "mythic" -> "alt") & implosion hold state
  const [slotDisplayKinds, setSlotDisplayKinds] = useState({});
  const [slotImploding, setSlotImploding] = useState({});
  const [stageEclipse, setStageEclipse] = useState(false);
  const [breakthroughBanner, setBreakthroughBanner] = useState(null);
  const [raritySplash, setRaritySplash] = useState(null);
  const [packCompressing, setPackCompressing] = useState(false);
  const [shakeLevel, setShakeLevel] = useState(0); // 0 | 1 | 2 | 3 | 4
  const [flashMode, setFlashMode] = useState("");
  const [flashAt, setFlashAt] = useState(null); // {x, y} for affix flashes
  const [spotlightIdx, setSpotlightIdx] = useState(-1);
  const [callout, setCallout] = useState(null);
  const [chargeReady, setChargeReady] = useState(false);
  const [coinPopSeq, setCoinPopSeq] = useState(0);
  const [coinCollecting, setCoinCollecting] = useState(false);
  const [sharingImage, setSharingImage] = useState(false);
  const [shareImageError, setShareImageError] = useState(false);
  const [shareImageModal, setShareImageModal] = useState(null);
  const [seriesRewardDismissed, setSeriesRewardDismissed] = useState(false);
  const [seriesRewardReplay, setSeriesRewardReplay] = useState(false);
  const [floorAnimPct, setFloorAnimPct] = useState(null);
  const [bouncingRelicId, setBouncingRelicId] = useState(null);
  const [bouncedRelicMap, setBouncedRelicMap] = useState({});
  const [salvageStates, setSalvageStates] = useState({}); // index -> "pending" | "done" | "error"
  // 立体全幅 uses the existing layer-assembly engine only for draw entries
  // explicitly marked `stereo`; normal and standard alt cards never enter
  // this map or pay the per-frame reveal cost.
  const [stereoProgress] = useState(createStereoProgress);
  const [stereoHighlight, setStereoHighlight] = useState(null);
  // Broadcast: whose affixes are on air, which beat, how far each beat got.
  const [castIdx, setCastIdx] = useState(null);
  const [castKey, setCastKey] = useState(0);
  const [castBusy, setCastBusy] = useState(false);
  const [castSkip, setCastSkip] = useState(false);
  const [queued, setQueued] = useState([]);
  const [beat, setBeat] = useState("cards"); // "cards" | "links" | "collect" | "final"
  const [linkShown, setLinkShown] = useState(0);
  const [collectShown, setCollectShown] = useState(0);
  const [beatSkipped, setBeatSkipped] = useState(false);
  const [heavenFastForward, setHeavenFastForward] = useState(false);
  // Staged extra-card entrance: base card backs deal first, then each extra wave
  // broadcasts what effect triggered and slides its card back(s) in side-by-side.
  const [revealedExtraCount, setRevealedExtraCount] = useState(0);
  const [extraNotice, setExtraNotice] = useState(null);
  const revealedExtraCountRef = useRef(0);
  revealedExtraCountRef.current = revealedExtraCount;
  const extraTimersRef = useRef([]);
  const extraSparkTimersRef = useRef([]);
  const flipSnapshotRef = useRef(null);
  const extraSeqStartedRef = useRef(false);
  const castBusyRef = useRef(false);
  const castLiveRef = useRef(false); // a card's lines are actually on air (not just queued to start)
  const castTokenRef = useRef(0); // stale end-of-beat timers check this
  const pendingRevealRef = useRef(null); // queued card picked, flip starts in a moment
  const floorAnimPlayedRef = useRef(null);
  const coinsChipRef = useRef(null);
  const stereoRafRef = useRef(new Map());
  const stereoCueBeatRef = useRef(new Map());
  const castPanelRef = useRef(null);
  const instantFiredRef = useRef(null);
  const speedId = useOpeningSpeed();
  const rate = heavenFastForward ? HEAVEN_FAST_RATE : openingRateOf(speedId);
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const salvageRef = useRef({});
  const mountedRef = useRef(true);

  const stageRef = useRef(null);
  const packStageRef = useRef(null);
  const tearMeterFillRef = useRef(null);
  const tearingRef = useRef(false);
  const tearDirRef = useRef(1);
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
  const heavenFastForwardRef = useRef(false);
  const heavenFastForwardSettledRef = useRef(false);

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

  const clearExtraTimers = useCallback(() => {
    extraTimersRef.current.forEach(clearTimeout);
    extraTimersRef.current = [];
    extraSparkTimersRef.current.forEach(cancelAnimationFrame);
    extraSparkTimersRef.current = [];
  }, []);

  const clearStereoAnimations = useCallback(() => {
    stereoRafRef.current.forEach((raf) => cancelAnimationFrame(raf));
    stereoRafRef.current.clear();
    stereoCueBeatRef.current.clear();
  }, []);

  const writeTearProgress = useCallback((value, { active = true } = {}) => {
    const v = Math.max(0, Math.min(1, Number(value) || 0));
    const packEl = packStageRef.current;
    if (packEl) {
      packEl.style.setProperty("--tear-progress", v.toFixed(4));
      packEl.style.setProperty("--tear-pct", `${(v * 100).toFixed(1)}%`);
    }
    if (tearMeterFillRef.current) {
      tearMeterFillRef.current.style.transform = `scaleX(${v.toFixed(4)})`;
    }
    const nextTearing = active && v > 0.02;
    if (nextTearing !== tearingRef.current) {
      tearingRef.current = nextTearing;
      setTearing(nextTearing);
    }
  }, []);

  // The sealed preview and its receipt share a stage key. Receiving the
  // paid result must not reset the tear or remount the animation.
  useEffect(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    clearExtraTimers();
    clearStereoAnimations();
    clearAllSlotTimers();
    cascadeQueueRef.current = [];
    cancelAnimationFrame(autoRipRaf.current);
    burstRef.current?.clear();
    rippingRef.current = false;
    burstStartedRef.current = false;
    heavenFastForwardRef.current = false;
    heavenFastForwardSettledRef.current = false;
    extraSeqStartedRef.current = false;
    flipSnapshotRef.current = null;
    revealedExtraCountRef.current = 0;
    phasesRef.current = {};
    slotRefs.current = [];
    welcomeFiredRef.current = false;
    setStep("sealed");
    writeTearProgress(0, { active: false });
    tearDirRef.current = 1;
    setTearDir(1);
    setCardPhases({});
    setSlotDisplayKinds({});
    setSlotImploding({});
    setStageEclipse(false);
    setBreakthroughBanner(null);
    setRaritySplash(null);
    setPackCompressing(false);
    setShakeLevel(0);
    setFlashMode("");
    setFlashAt(null);
    setSpotlightIdx(-1);
    setCallout(null);
    setChargeReady(false);
    setCoinPopSeq(0);
    setCoinCollecting(false);
    setSharingImage(false);
    setShareImageModal(null);
    setSeriesRewardDismissed(false);
    setSeriesRewardReplay(false);
    setSalvageStates({});
    stereoProgress.reset();
    setStereoHighlight(null);
    salvageRef.current = {};
    castBusyRef.current = false;
    castLiveRef.current = false;
    pendingRevealRef.current = null;
    setCastIdx(null);
    setCastBusy(false);
    setCastSkip(false);
    setQueued([]);
    setBeat("cards");
    setLinkShown(0);
    setCollectShown(0);
    setBeatSkipped(false);
    setHeavenFastForward(false);
    setRevealedExtraCount(0);
    setExtraNotice(null);
  }, [clearAllSlotTimers, clearExtraTimers, clearStereoAnimations, stageKey, stereoProgress, writeTearProgress]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // The burst and every flip are measured: in 自动, a device that cannot keep
  // up draws the next card one tier lighter.
  const measuring = step === "burst" || animatingCard;
  useEffect(() => (measuring ? watchFrames("opening", quality) : undefined), [measuring, quality]);

  useEffect(() => {
    const prevFocus = document.activeElement;
    const release = acquireScrollLock();

    const focusFrame = requestAnimationFrame(() => {
      closeButtonRef.current?.focus({ preventScroll: true });
    });

    return () => {
      cancelAnimationFrame(focusFrame);
      release();
      if (
        prevFocus instanceof HTMLElement &&
        prevFocus !== document.body &&
        prevFocus.isConnected
      ) {
        prevFocus.focus({ preventScroll: true });
      }
      timersRef.current.forEach(clearTimeout);
      clearExtraTimers();
      clearStereoAnimations();
      clearAllSlotTimers();
      cascadeQueueRef.current = [];
      cancelAnimationFrame(autoRipRaf.current);
      burstRef.current?.clear();
    };
  }, [clearAllSlotTimers, clearExtraTimers, clearStereoAnimations]);

  // Every choreography timer runs at the chosen 开包播报 speed.
  const queueTimer = useCallback((fn, ms) => {
    const t = setTimeout(fn, ms / rateRef.current);
    timersRef.current.push(t);
    return t;
  }, []);

  // ...and so do the stage's CSS animations (same playbackRate, so the JS
  // beats and the keyframes stay in step). Re-applied as nodes/classes change.
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof el.getAnimations !== "function") return undefined;
    let raf = 0;
    const sweep = () => {
      raf = 0;
      for (const anim of el.getAnimations({ subtree: true })) {
        if ("transitionProperty" in anim) continue;
        if (anim.playbackRate !== rate) anim.playbackRate = rate;
      }
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(sweep);
    };
    sweep();
    if (rate === 1) return () => cancelAnimationFrame(raf);
    const observer = new MutationObserver(schedule);
    observer.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    el.addEventListener("animationstart", schedule, true);
    return () => {
      observer.disconnect();
      el.removeEventListener("animationstart", schedule, true);
      cancelAnimationFrame(raf);
    };
  }, [rate]);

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
        name: t("未收录卡牌"),
        number: entry.id,
        rank: "—",
        type: "item",
      };
      const tier = getRarityTier(card);
      const stereoAsset = opening.pack?.id === "stereo_art" && entry?.stereo === true
        ? getParallaxCardAsset(String(entry.id)) : null;
      const isStereo = Boolean(stereoAsset);
      const reveal = revealForEntry(card, entry, stereoAsset, lang, t, tx);
      const spill = flagged ? Boolean(entry.extra || entry.bonusFrom) : index >= fallbackBase;
      return {
        entry,
        card,
        tier,
        reveal,
        isAlt: entry.variant === "alt",
        isStereo,
        stereoAsset,
        spill,
        spillTag: spill ? spillTagFor(entry) : null,
      };
    });
  }, [opening.cards, opening.pack?.id, opening.extraDraws, byId, packConfig?.cardsPerPack, lang, t, tx]);

  useEffect(() => {
    warmCardType(resolvedCards.map(item => item.card));
  }, [resolvedCards]);

  const stopStereoAnimation = useCallback((index) => {
    const raf = stereoRafRef.current.get(index);
    if (raf != null) cancelAnimationFrame(raf);
    stereoRafRef.current.delete(index);
  }, []);

  /**
   * Run the existing ParallaxCardFace layer choreography inside the real
   * opening card slot. This is deliberately keyed by entry.stereo and never
   * called for ordinary pulls, including standard alt cards of the same IDs.
   */
  const startStereoAssembly = useCallback((index) => {
    const item = resolvedCards[index];
    if (!item?.isStereo || !item.stereoAsset) return;

    stopStereoAnimation(index);
    stereoCueBeatRef.current.set(index, null);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const isSovereign = item.stereoAsset.rarity === "sovereign-parallax";

    if (reduced) {
      stereoProgress.set(index, 1);
      stereoCueBeatRef.current.set(index, "settled");
      return;
    }

    stereoProgress.set(index, 0);
    playParallaxRevealCue("dimension-rift", isSovereign);

    const scales = {
      far: item.stereoAsset.tuning.far.scale,
      mid: item.stereoAsset.tuning.mid.scale,
      near: item.stereoAsset.tuning.near.scale,
    };
    // Keep the existing card flip and the three-layer assembly in one beat;
    // rateRef mirrors the opening's CSS/JS choreography speed.
    const duration = Math.max(1200, (Number(item.reveal?.flipMs) || 1760) + 240) / Math.max(0.1, rateRef.current);
    const startedAt = performance.now();
    const tick = (now) => {
      if (!mountedRef.current) return;
      const progress = Math.min(1, Math.max(0, (now - startedAt) / duration));
      stereoProgress.set(index, progress);

      const frame = evaluateParallaxReveal(progress, "materialize", scales);
      const lastCue = stereoCueBeatRef.current.get(index);
      if (frame.beat.id !== "settled" && frame.beat.id !== lastCue) {
        stereoCueBeatRef.current.set(index, frame.beat.id);
        playParallaxRevealCue(frame.beat.id, isSovereign);
      }

      if (progress >= 1) {
        stereoRafRef.current.delete(index);
        stereoCueBeatRef.current.set(index, "settled");
        return;
      }
      const raf = requestAnimationFrame(tick);
      stereoRafRef.current.set(index, raf);
    };
    const raf = requestAnimationFrame(tick);
    stereoRafRef.current.set(index, raf);
  }, [resolvedCards, stereoProgress, stopStereoAnimation]);

  const settleStereoAssembly = useCallback((index) => {
    const item = resolvedCards[index];
    if (!item?.isStereo || !item.stereoAsset) return;
    stopStereoAnimation(index);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!reduced && stereoCueBeatRef.current.get(index) !== "settled") {
      playParallaxRevealCue("lock", item.stereoAsset.rarity === "sovereign-parallax");
    }
    stereoCueBeatRef.current.set(index, "settled");
    stereoProgress.set(index, 1);
  }, [resolvedCards, stereoProgress, stopStereoAnimation]);

  // Base cards (pack's nominal cards) deal first; extra/bonus cards (叠张 / 诞生 / 附赠)
  // announce their triggering effect and slide in side-by-side at full size.
  const { baseIndices, spillIndices, extraWaves } = useMemo(() => {
    const allSpill = resolvedCards.length > 0 && resolvedCards.every((x) => x.spill);
    const base = resolvedCards.map((_, i) => i).filter((i) => allSpill || !resolvedCards[i].spill);
    const spill = allSpill ? [] : resolvedCards.map((_, i) => i).filter((i) => resolvedCards[i].spill);
    return {
      baseIndices: base,
      spillIndices: spill,
      extraWaves: buildExtraWaves(resolvedCards, spill, byId, t, tx),
    };
  }, [byId, resolvedCards, t, tx]);

  const visibleIndices = useMemo(
    () => (spillIndices.length > 0 ? [...baseIndices, ...spillIndices.slice(0, revealedExtraCount)] : baseIndices),
    [baseIndices, revealedExtraCount, spillIndices],
  );
  const visibleIndicesRef = useRef(visibleIndices);
  visibleIndicesRef.current = visibleIndices;

  const snapshotSlotRects = useCallback(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      flipSnapshotRef.current = null;
      return;
    }
    const snap = new Map();
    for (const idx of visibleIndicesRef.current) {
      const el = slotRefs.current[idx];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        snap.set(idx, { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width });
      }
    }
    flipSnapshotRef.current = snap.size > 0 ? snap : null;
  }, []);

  // Smooth FLIP glide for already-dealt cards whenever extra card(s) join the row.
  useLayoutEffect(() => {
    const snap = flipSnapshotRef.current;
    flipSnapshotRef.current = null;
    if (!snap || step !== "cards") return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    const duration = Math.max(120, Math.round(420 / rateRef.current));
    snap.forEach((prev, idx) => {
      const el = slotRefs.current[idx];
      if (!el || typeof el.animate !== "function") return;
      const next = el.getBoundingClientRect();
      if (!next.width || !next.height) return;
      const dx = prev.cx - (next.left + next.width / 2);
      const dy = prev.cy - (next.top + next.height / 2);
      const scale = prev.w / next.width;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(scale - 1) < 0.01) return;
      const computed = window.getComputedStyle(el).transform;
      const end = computed && computed !== "none" ? computed : "none";
      const delta = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(4)})`;
      const start = end === "none" ? delta : `${delta} ${end}`;
      el.animate([{ transform: start }, { transform: end }], {
        duration,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      });
    });
  }, [revealedExtraCount, step]);

  // Fast-forward any remaining extra-card entrance waves (when player taps early or clicks flip-all).
  const flushExtraCards = useCallback(() => {
    if (spillIndices.length === 0 || revealedExtraCountRef.current >= spillIndices.length) return;
    clearExtraTimers();
    snapshotSlotRects();
    revealedExtraCountRef.current = spillIndices.length;
    setRevealedExtraCount(spillIndices.length);
    const lastWave = extraWaves[extraWaves.length - 1];
    if (lastWave) {
      setExtraNotice((cur) => cur || {
        key: lastWave.key,
        tone: lastWave.tone,
        tagLabel: lastWave.tagLabel,
        source: lastWave.source,
        count: lastWave.indices.length,
        verb: lastWave.verb,
      });
    }
  }, [clearExtraTimers, extraWaves, snapshotSlotRects, spillIndices.length]);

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

  // First copy ever of a card (the "新" sticker and the series beat). `owned`
  // already counts this pack, so a card is new when every copy came from it.
  const newFlags = useMemo(() => {
    if (!owned || typeof owned.get !== "function") return resolvedCards.map(() => false);
    const copies = (id) => (Number(owned.get(`${id}-normal`)) || 0) + (Number(owned.get(`${id}-alt`)) || 0);
    const inPack = new Map();
    resolvedCards.forEach(({ entry }) => inPack.set(String(entry.id), (inPack.get(String(entry.id)) || 0) + 1));
    const seen = new Set();
    return resolvedCards.map(({ entry }) => {
      const id = String(entry.id);
      if (seen.has(id)) return false;
      seen.add(id);
      if (duplicateFlag(entry) === true) return false;
      const after = copies(id);
      return after > 0 && after - inPack.get(id) <= 0;
    });
  }, [owned, resolvedCards]);

  const assets = normalizeAssetReadiness(preloadState || openingAssets) || {
    status: "loading",
    loaded: 0,
    total: 0,
    error: "",
  };
  const assetsReady = !opening.preview && assets.status === "ready";
  const showToyConfirmation = opening.preview && typeof __GI_TOY_BUILD__ !== "undefined" && __GI_TOY_BUILD__;
  const [slowArt, setSlowArt] = useState(false);
  useEffect(() => {
    if (step !== "charging" || assets.status !== "loading") {
      setSlowArt(false);
      return;
    }
    const timer = setTimeout(() => setSlowArt(true), 1200);
    return () => clearTimeout(timer);
  }, [step, assets.status]);
  const assetProgress = assets.total > 0
    ? Math.max(0, Math.min(1, assets.loaded / assets.total))
    : assetsReady ? 1 : 0;

  // A preview can receive its confirmed receipt while the card art is still
  // decoding. Heaven Made keeps the shortcut armed and releases the existing
  // burst transition as soon as those assets are genuinely ready.
  useEffect(() => {
    if (!heavenFastForwardRef.current || step !== "charging" || !assetsReady) return;
    setPackCompressing(false);
    setChargeReady(true);
  }, [assetsReady, step]);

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
    cancelAnimationFrame(autoRipRaf.current);
    autoRipRaf.current = 0;
    dragRef.current.active = false;
    if (opening.preview) void onTear();
    burstStartedRef.current = false;
    writeTearProgress(1, { active: false });
    setStep("charging");
    setChargeReady(false);
    setPackCompressing(false);
    playTearCrackle(1);
    playPackChargeSwell();

    const fast = heavenFastForwardRef.current;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!reduced && !fast) {
      // Brief Clash Royale inhale / squash compression right before explosion!
      queueTimer(() => setPackCompressing(true), 640);
    }
    queueTimer(() => {
      setChargeReady(true);
    }, fast || reduced ? 0 : 780);
  }, [queueTimer, opening.preview, onTear, writeTearProgress]);

  // A recovered purchase was already torn and charged. Resume at the
  // charge animation without another gesture or another purchase call.
  useEffect(() => {
    if (!opening.preview && !isStarter && !isMilestone && !rippingRef.current) completeRip();
  }, [opening.preview, isStarter, isMilestone, completeRip]);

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
        // Soft tactile velvety deal sounds matching the base cards' staggered entrance;
        // extra/bonus cards play their own entrance chime & deal sound as they slide in.
        baseIndices.forEach((_, pos) => {
          queueTimer(() => playCardDeal(pos), 90 + pos * 165);
        });
      }
    }, reduced ? 30 : 680);
  }, [assetsReady, baseIndices, chargeReady, emitCenter, id, queueTimer, step]);

  const extraPlanRef = useRef({ baseIndices, spillIndices, extraWaves, getSlotCenter });
  extraPlanRef.current = { baseIndices, spillIndices, extraWaves, getSlotCenter };

  // Staged extra-card entrance: once base card backs land on the table, announce each
  // triggering effect ("触发了xxx效果，获得额外1张卡牌") and slide the extra card back(s) in side-by-side.
  useEffect(() => {
    const {
      baseIndices: baseList,
      spillIndices: spillList,
      extraWaves: waves,
    } = extraPlanRef.current;
    if (step !== "cards" || spillList.length === 0 || extraSeqStartedRef.current) return undefined;
    extraSeqStartedRef.current = true;

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      revealedExtraCountRef.current = spillList.length;
      setRevealedExtraCount(spillList.length);
      const last = waves[waves.length - 1];
      if (last) {
        setExtraNotice({
          key: last.key,
          tone: last.tone,
          tagLabel: last.tagLabel,
          source: last.source,
          count: last.indices.length,
          verb: last.verb,
        });
      }
      return undefined;
    }

    const scheduleExtra = (fn, ms) => {
      const t = setTimeout(fn, ms / rateRef.current);
      extraTimersRef.current.push(t);
      return t;
    };

    const emitExtraBurst = (slotIndex) => {
      const raf = requestAnimationFrame(() => {
        if (!mountedRef.current || !burstRef.current) return;
        const c = extraPlanRef.current.getSlotCenter(slotIndex);
        burstRef.current.emit(c.x, c.y, {
          count: 28,
          colors: ["#ffe694", "#ffd23f", "#ffffff", "#8ff5c6"],
          speed: 260,
          spread: Math.PI * 2,
          size: 3.6,
          gravity: 120,
          life: 0.9,
          glow: true,
          shapes: ["star", "spark", "foil"],
        });
        burstRef.current.emitRing(c.x, c.y, {
          startRadius: 16,
          endRadius: 148,
          life: 0.55,
          lineWidth: 2.6,
          alpha: 0.82,
          color: "#ffd23f",
        });
      });
      extraSparkTimersRef.current.push(raf);
    };

    let cursor = 540 + Math.max(0, baseList.length - 1) * 165;
    let shown = 0;
    for (const wave of waves) {
      const announceAt = cursor;
      scheduleExtra(() => {
        if (!mountedRef.current) return;
        setExtraNotice({
          key: wave.key,
          tone: wave.tone,
          tagLabel: wave.tagLabel,
          source: wave.source,
          count: wave.indices.length,
          verb: wave.verb,
        });
        playGainMaterialize();
      }, announceAt);

      wave.indices.forEach((slotIndex, k) => {
        const nextCount = shown + k + 1;
        const dealAt = announceAt + 280 + k * 170;
        scheduleExtra(() => {
          if (!mountedRef.current) return;
          if (revealedExtraCountRef.current >= nextCount) return;
          snapshotSlotRects();
          revealedExtraCountRef.current = nextCount;
          setRevealedExtraCount(nextCount);
          playCardDeal(baseList.length + nextCount - 1);
          emitExtraBurst(slotIndex);
        }, dealAt);
      });

      shown += wave.indices.length;
      cursor = announceAt + 280 + wave.indices.length * 170 + 760;
    }

    return () => {
      extraSeqStartedRef.current = false;
      clearExtraTimers();
    };
  }, [clearExtraTimers, opening.openingId, snapshotSlotRects, step]);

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
    if (step !== "sealed" || rippingRef.current || autoRipRaf.current) return;
    playClick();
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      completeRip();
      return;
    }
    tearDirRef.current = 1;
    setTearDir(1);
    const startTime = performance.now();
    const duration = 680;
    const stage = stageRef.current;
    const rect = stage?.getBoundingClientRect();

    const animate = (now) => {
      const p = Math.min(1, (now - startTime) / duration);
      // Physical tactile foil resistance: slightly firmer start, smooth snap through the cut!
      const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      writeTearProgress(eased);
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
  }, [completeRip, id, step, writeTearProgress]);

  function onTearPointerDown(e) {
    if (step !== "sealed" || rippingRef.current || autoRipRaf.current || !e.isPrimary || e.button !== 0 || e.target.closest("button")) return;
    const box = e.currentTarget.getBoundingClientRect();
    const sr = stageRef.current?.getBoundingClientRect();
    dragRef.current = {
      active: true,
      tapEligible: !opening.preview && Boolean(e.target.closest(".tear-pack-wrap")),
      startX: e.clientX,
      startY: e.clientY,
      stageLeft: sr?.left || 0,
      stageTop: sr?.top || 0,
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
    if (Math.abs(dx) > 4) {
      const nextDir = dx >= 0 ? 1 : -1;
      if (nextDir !== tearDirRef.current) {
        tearDirRef.current = nextDir;
        setTearDir(nextDir);
      }
    }
    writeTearProgress(progress);

    if (progress > 0.06) {
      playTearCrackle(progress);
      if (burstRef.current) {
        burstRef.current.emit(e.clientX - dragRef.current.stageLeft, e.clientY - dragRef.current.stageTop, {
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
      writeTearProgress(0, { active: false });
    }
  }

  function onTearPointerCancel() {
    dragRef.current.active = false;
    dragRef.current.tapEligible = false;
    if (step === "sealed" && !rippingRef.current && !autoRipRaf.current) {
      dragRef.current.progress = 0;
      writeTearProgress(0, { active: false });
    }
  }

  const triggerRevealRef = useRef(null);

  /* ---------- Affix broadcast, one card at a time ---------- */
  // Flips and affix reels never overlap: a card tapped meanwhile waits in
  // the queue and flips once the current card's lines are down.
  const stageBusy = useCallback(
    () =>
      castBusyRef.current ||
      pendingRevealRef.current != null ||
      Object.values(phasesRef.current).some((p) => p === "charging" || p === "flipping"),
    [],
  );

  // The picked card keeps its queued glow (and the stage stays busy) until it flips.
  const syncQueued = useCallback(() => {
    const pending = pendingRevealRef.current;
    setQueued(pending == null ? cascadeQueueRef.current.slice() : [pending, ...cascadeQueueRef.current]);
  }, []);

  const advanceQueue = useCallback(() => {
    const next = cascadeQueueRef.current.find((i) => (phasesRef.current[i] || "sealed") === "sealed");
    cascadeQueueRef.current = cascadeQueueRef.current.filter((i) => i !== next && (phasesRef.current[i] || "sealed") === "sealed");
    pendingRevealRef.current = next ?? null;
    syncQueued();
    if (next == null) return;
    queueTimer(() => {
      pendingRevealRef.current = null;
      triggerRevealRef.current?.(next);
    }, 240);
  }, [queueTimer, syncQueued]);

  const endCast = useCallback(() => {
    if (!castBusyRef.current) return;
    castBusyRef.current = false;
    castLiveRef.current = false;
    setCastBusy(false);
    advanceQueue();
  }, [advanceQueue]);

  const startCast = useCallback((index) => {
    const item = resolvedCards[index];
    castBusyRef.current = true;
    castLiveRef.current = true;
    setCastBusy(true);
    setCastSkip(false);
    setCastIdx(index);
    setCastKey((k) => k + 1);
    // V5 clean reveal: no noisy slot-reel spam; celebrate scarce A/S/SS sub-affix or level-up briefly, keep 72% blank draws crisp.
    const token = ++castTokenRef.current;
    const hasSubAffix = Boolean(item?.entry?.v5SubAffix);
    const hasUpgrade = Boolean(item?.entry?.leveledUp);
    const holdMs = hasSubAffix || hasUpgrade ? 1250 : getSpecialCardEffect(item?.card?.id) ? 1050 : 580;
    // queueTimer already divides by rateRef.current — pass raw holdMs directly (avoid double division!).
    queueTimer(() => {
      if (castTokenRef.current === token) endCast();
    }, holdMs);
  }, [endCast, queueTimer, resolvedCards]);

  // Idempotently settle a flipping card into "revealed" on the exact animationEnd frame!
  const finishFlip = useCallback((index) => {
    if (phasesRef.current[index] !== "flipping") return;
    const item = resolvedCards[index];
    const spec = item?.reveal;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    settleStereoAssembly(index);
    setSlotPhase(index, "revealed");
    setSpotlightIdx((cur) => (cur === index ? -1 : cur));
    setRaritySplash((cur) => (cur?.index === index ? null : cur));
    setBreakthroughBanner((cur) => (cur?.index === index ? null : cur));
    setStageEclipse(false);

    // A short breath to admire the art, then this card's affixes go on air.
    castBusyRef.current = true;
    setCastBusy(true);
    queueTimer(() => startCast(index), reduced ? 0 : spec?.spotlight ? 420 : 200);

    // Starter pack: launch A-22 Toraemon's coin scatter -> magnet fly into top HUD counter!
    if (isStarter && welcomeReward > 0) {
      queueTimer(() => triggerWelcomeCoinShower(index), 140);
    }
  }, [isStarter, queueTimer, resolvedCards, settleStereoAssembly, setSlotPhase, startCast, triggerWelcomeCoinShower, welcomeReward]);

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

    if (item.isStereo && item.stereoAsset) {
      const stereoSpec = getParallaxRaritySpec(item.stereoAsset.rarity);
      setStereoHighlight({
        index,
        code: stereoSpec.code,
        title: lang === "en" ? stereoSpec.titleEn : tx(stereoSpec.titleZh),
        sub: tx(stereoSpec.tierLine),
        accent: stereoSpec.accent,
        secondary: stereoSpec.secondary,
      });
      startStereoAssembly(index);
      queueTimer(() => {
        setStereoHighlight((current) => (current?.index === index ? null : current));
      }, Math.max(Number(spec.flipMs) || 0, 1800) + 1400);
    }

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
  }, [clearSlotTimers, finishFlip, getSlotCenter, queueTimer, resolvedCards, setSlotPhase, startStereoAssembly]);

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
        settleStereoAssembly(index);
        startCast(index);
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
        const t = setTimeout(fn, ms / rateRef.current);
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
    [clearSlotTimers, executeFlip, getSlotCenter, queueTimer, resolvedCards, setSlotPhase, settleStereoAssembly, startCast],
  );

  triggerRevealRef.current = triggerReveal;

  // Tap on a card back: flip now, or wait in line behind the card on air.
  const requestReveal = useCallback((index) => {
    if ((phasesRef.current[index] || "sealed") !== "sealed" || pendingRevealRef.current === index) return;
    flushExtraCards();
    if (stageBusy()) {
      if (!cascadeQueueRef.current.includes(index)) {
        cascadeQueueRef.current = [...cascadeQueueRef.current, index];
        syncQueued();
      }
      return;
    }
    triggerReveal(index);
  }, [flushExtraCards, stageBusy, syncQueued, triggerReveal]);

  // 依次全部翻开: every sealed card joins the line, left to right.
  const revealAllCascade = useCallback(() => {
    flushExtraCards();
    const remaining = resolvedCards
      .map((_, i) => i)
      .filter((i) =>
        (phasesRef.current[i] || "sealed") === "sealed" &&
        !cascadeQueueRef.current.includes(i) &&
        pendingRevealRef.current !== i,
      );
    if (remaining.length === 0) return;
    cascadeQueueRef.current = [...cascadeQueueRef.current, ...remaining];
    syncQueued();
    if (!stageBusy()) advanceQueue();
  }, [advanceQueue, flushExtraCards, resolvedCards, stageBusy, syncQueued]);

  const revealedCount = resolvedCards.filter((_, i) => cardPhases[i] === "revealed").length;
  const single = resolvedCards.length === 1;
  const sealedCount = resolvedCards.filter((_, i) => (cardPhases[i] || "sealed") === "sealed").length;
  const waitingCount = queued.filter((i) => (cardPhases[i] || "sealed") === "sealed").length;
  const done = resolvedCards.length > 0 && revealedCount === resolvedCards.length;
  const castItem = castIdx != null && cardPhases[castIdx] === "revealed" ? resolvedCards[castIdx] : null;
  const castPrimary = useMemo(
    () => (castItem && isGameDeckCard(castItem.card) ? getPrimaryAffixView(castItem.card, { hasAltArt: castItem.isAlt }) : null),
    [castItem],
  );
  const castSubAffix = useMemo(
    () => (castItem?.entry?.v5SubAffix ? describeSubAffix(castItem.entry.v5SubAffix, castItem.card.id) : null),
    [castItem],
  );
  const castEffect = castItem && !castPrimary ? getSpecialCardEffect(castItem.card.id) : null;

  /* ---------- Book! links (v4 growth chips) ---------- */
  const bookChips = useMemo(() => buildBookChips(opening, byId, t, tx), [opening, byId, t, tx]);
  const hasBookTrigger = bookChips.some((c) => c.type === "trigger");
  const instantCoins = Math.max(0, Math.floor(Number(opening.instantCoins) || 0));
  // main.jsx holds the instant coins (and a positive relic payout, when it
  // folds that in) under one key; the coin chip releases whatever is held.
  const burstCoins = instantCoins + Math.max(0, Math.floor(Number(opening.relicCoins) || 0));
  const coinAnchorIndex = useMemo(
    () => bookChips.findIndex((c) => c.rewards.some((r) => r.type === "coins" && r.amount > 0)),
    [bookChips],
  );
  const coinAnchorKey = coinAnchorIndex >= 0 ? bookChips[coinAnchorIndex].key : null;
  const coinChipVisible = beat !== "cards" && coinAnchorIndex >= 0 && linkShown > coinAnchorIndex;

  const seriesRewards = useMemo(
    () =>
      Array.isArray(opening?.seriesCompletionRewards)
        ? opening.seriesCompletionRewards.filter((r) => r && r.seriesId && r.cardId)
        : [],
    [opening?.seriesCompletionRewards],
  );
  useEffect(() => {
    for (const reward of seriesRewards) {
      void warmCardPreview(cardArtURL(String(reward.cardId), "alt", "display")).catch(() => {});
    }
  }, [seriesRewards]);

  /* ---------- Collection beat ---------- */
  const newIds = useMemo(() => {
    const ids = new Set();
    resolvedCards.forEach((x, i) => {
      if (newFlags[i]) ids.add(String(x.card.id ?? x.entry.id));
    });
    return ids;
  }, [newFlags, resolvedCards]);
  const collectItems = useMemo(
    () => buildCollectItems({ storyProgress, newIds, unlockedPacks: opening.newlyUnlockedPacks, seriesRewards }),
    [newIds, opening.newlyUnlockedPacks, seriesRewards, storyProgress],
  );

  /* ---------- Luck (奇运积蓄): numbers stay hidden until 013 is in Book! ---------- */
  const luckKnown = typeof luckVisible === "boolean";
  const luckShown = luckKnown ? luckVisible : true;
  const luckPct = (n) => (luckShown ? `${Number(n) || 0}%` : "？？");
  const luckSurfaced = !isStarter && (
    Boolean(opening.luckUnlocked) ||
    (luckKnown && (Boolean(opening.luckReset) || Boolean(opening.consumedMaxLuck) || Boolean(opening.hitJackpot) || Number(opening.luckDelta) > 0))
  );
  const hasFloorBounce = Boolean(opening.luckReset) && Array.isArray(opening.floorContributors) && opening.floorContributors.length > 0;
  // No luck row at all while 013 isn't in Book!: a veiled「？？」row only adds noise.
  const hasLuckRow = luckSurfaced && luckShown && (
    hasFloorBounce ||
    Boolean(opening.consumedMaxLuck) ||
    (!opening.luckReset && Number(opening.luckDelta) > 0) ||
    Boolean(opening.hitJackpot)
  );
  const collectRows = collectItems.length + (hasLuckRow ? 1 : 0);

  // Every card and its lines are down: hand over to the next beat.
  const nextBeatAfter = useCallback((current) => {
    const order = ["cards", "links", "collect", "final"];
    for (let k = order.indexOf(current) + 1; k < order.length; k += 1) {
      const name = order[k];
      if (name === "links" && bookChips.length === 0) continue;
      if (name === "collect" && collectRows === 0) continue;
      return name;
    }
    return "final";
  }, [bookChips.length, collectRows]);

  useEffect(() => {
    if (beat !== "cards" || !done || castBusy) return undefined;
    const t = setTimeout(() => {
      setBeatSkipped(false);
      setBeat(nextBeatAfter("cards"));
    }, 480 / rate);
    return () => clearTimeout(t);
  }, [beat, castBusy, done, nextBeatAfter, rate]);

  // Links: one chip per beat; the coin chip bursts its coins as it lands.
  useEffect(() => {
    if (beat !== "links") return undefined;
    if (linkShown >= bookChips.length) {
      const t = setTimeout(() => {
        setBeatSkipped(false);
        setBeat(nextBeatAfter("links"));
      }, (beatSkipped ? 500 : 1100) / rate);
      return () => clearTimeout(t);
    }
    const wait = linkShown === 0 ? 160 : linkBeatMs(bookChips[linkShown - 1]);
    const t = setTimeout(() => setLinkShown((n) => n + 1), wait / rate);
    return () => clearTimeout(t);
  }, [beat, beatSkipped, bookChips, linkShown, nextBeatAfter, rate]);

  // One bounce chime per chip as it lands, a fanfare for a level-up.
  useEffect(() => {
    if (beat !== "links" || linkShown <= 0 || beatSkipped) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return undefined;
    const i = linkShown - 1;
    const chip = bookChips[i];
    const timers = [setTimeout(() => playRelicBounce(i), 260 / rate)];
    if (chip?.trigger?.leveledUp) timers.push(setTimeout(() => playGainMaterialize(), LEVEL_UP_AT_MS / rate));
    return () => timers.forEach(clearTimeout);
  }, [beat, beatSkipped, bookChips, linkShown, rate]);

  // Collect: one row per beat, then the action dock.
  useEffect(() => {
    if (beat !== "collect") return undefined;
    if (collectShown >= collectRows) {
      const t = setTimeout(() => {
        setBeatSkipped(false);
        setBeat("final");
      }, (beatSkipped ? 500 : 1000) / rate);
      return () => clearTimeout(t);
    }
    const prev = collectShown === 0 ? null : collectItems[collectShown - 1];
    const wait = collectShown === 0 ? 160 : prev ? collectBeatMs(prev) : 1300;
    const t = setTimeout(() => {
      setCollectShown((n) => n + 1);
      const row = collectItems[collectShown];
      if (row?.type === "series") playAffixSelect(row.complete);
      else if (row?.type === "unlock") playGainMaterialize();
      else playRelicBounce(collectShown);
    }, wait / rate);
    return () => clearTimeout(t);
  }, [beat, beatSkipped, collectItems, collectRows, collectShown, rate]);

  // Tap-to-skip: finish whatever is on air right now.
  const skipBeat = useCallback(() => {
    if (beat === "cards") {
      if (!castLiveRef.current) return;
      setCastSkip(true);
      endCast();
      return;
    }
    setBeatSkipped(true);
    if (beat === "links") setLinkShown(bookChips.length);
    if (beat === "collect") setCollectShown(collectRows);
  }, [beat, bookChips.length, collectRows, endCast]);

  // Heaven Made settles the complete receipt in one guarded path. It marks
  // every card revealed, exposes every Book!/collection row, and leaves the
  // existing final haul and coin effects to render normally. No purchase or
  // server action is performed here, so the shortcut cannot buy twice.
  const settleHeavenResult = useCallback(() => {
    if (heavenFastForwardSettledRef.current || step !== "cards") return;
    heavenFastForwardSettledRef.current = true;

    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    clearAllSlotTimers();
    clearExtraTimers();
    clearStereoAnimations();
    cancelAnimationFrame(autoRipRaf.current);
    autoRipRaf.current = 0;
    burstRef.current?.clear();

    castTokenRef.current += 1;
    castBusyRef.current = false;
    castLiveRef.current = false;
    pendingRevealRef.current = null;
    cascadeQueueRef.current = [];
    phasesRef.current = Object.fromEntries(resolvedCards.map((item, index) => [index, "revealed"]));

    const displayKinds = Object.fromEntries(resolvedCards.map((item, index) => [index, item.reveal.kind]));
    const stereoDone = Object.fromEntries(
      resolvedCards.flatMap((item, index) => (item.isStereo ? [[index, 1]] : [])),
    );
    setStep("cards");
    setCardPhases(phasesRef.current);
    setSlotDisplayKinds(displayKinds);
    setSlotImploding({});
    setStageEclipse(false);
    setBreakthroughBanner(null);
    setRaritySplash(null);
    setPackCompressing(false);
    setShakeLevel(0);
    setFlashMode("");
    setFlashAt(null);
    setSpotlightIdx(-1);
    setCallout(null);
    setChargeReady(false);
    stereoProgress.reset(stereoDone);
    setStereoHighlight(null);
    setCastIdx(null);
    setCastBusy(false);
    setCastSkip(false);
    setQueued([]);
    setRevealedExtraCount(spillIndices.length);
    revealedExtraCountRef.current = spillIndices.length;
    setExtraNotice(null);
    setLinkShown(bookChips.length);
    setCollectShown(collectRows);
    setBeatSkipped(true);
    setBeat("final");

    if (isStarter && welcomeReward > 0) {
      const firstIndex = resolvedCards.length > 0 ? 0 : null;
      if (firstIndex != null) triggerWelcomeCoinShower(firstIndex);
    }
  }, [
    clearAllSlotTimers,
    clearExtraTimers,
    clearStereoAnimations,
    collectRows,
    isStarter,
    bookChips.length,
    resolvedCards,
    spillIndices.length,
    step,
    stereoProgress,
    triggerWelcomeCoinShower,
    welcomeReward,
  ]);

  const beginHeavenFastForward = useCallback(() => {
    if (!heavenEquipped || heavenFastForwardRef.current || (step === "cards" && done && beat === "final")) return;
    playClick();
    heavenFastForwardRef.current = true;
    heavenFastForwardSettledRef.current = false;
    // queueTimer can run in the same event before React commits the new rate.
    rateRef.current = HEAVEN_FAST_RATE;
    setHeavenFastForward(true);

    if (step === "sealed") {
      completeRip();
    } else if (step === "charging") {
      if (assetsReady) setChargeReady(true);
    } else if (step === "burst") {
      setStep("cards");
    } else if (step === "cards") {
      settleHeavenResult();
    }
  }, [assetsReady, beat, completeRip, done, heavenEquipped, settleHeavenResult, step]);

  useEffect(() => {
    if (!heavenFastForward || step !== "cards") return;
    settleHeavenResult();
  }, [heavenFastForward, settleHeavenResult, step]);

  // Instant coins (held in main.jsx under "instant:" + openingId) burst out of
  // the coin chip exactly once, right after that chip lands.
  useEffect(() => {
    if (!coinChipVisible || burstCoins <= 0) return undefined;
    if (instantFiredRef.current === opening.openingId) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => {
      if (instantFiredRef.current === opening.openingId) return;
      instantFiredRef.current = opening.openingId;
      setCoinCollecting(true);
      celebrateCoins({
        key: "instant:" + opening.openingId,
        requireHold: true,
        from: coinsChipRef.current || castPanelRef.current,
        onArrive: () => mountedRef.current && setCoinPopSeq((n) => n + 1),
      }).then(() => mountedRef.current && setCoinCollecting(false));
    }, reduced ? 0 : 520 / rate);
    return () => clearTimeout(timer);
  }, [burstCoins, coinChipVisible, opening.openingId, rate]);

  // Affix landing: stage-wide effects scale with the line's rank.
  const onAffixLand = useCallback((_, line, rowEl) => {
    const fx = AFFIX_FX[line?.rank] || AFFIX_FX.D;
    if (fx.order === 0 || !burstRef.current || !stageRef.current) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    const sr = stageRef.current.getBoundingClientRect();
    const rr = rowEl?.getBoundingClientRect();
    const x = rr ? rr.left - sr.left + Math.min(rr.width * 0.18, 70) : sr.width / 2;
    const y = rr ? rr.top - sr.top + rr.height / 2 : sr.height * 0.66;
    const colors = STAGE_COLORS[fx.kind];
    burstRef.current.emit(x, y, {
      count: [0, 12, 28, 56, 96][fx.order],
      colors,
      speed: [0, 200, 280, 380, 470][fx.order],
      spread: Math.PI * 2,
      size: [0, 2.6, 3.2, 4.2, 5][fx.order],
      gravity: 150,
      life: [0, 0.7, 0.9, 1.2, 1.5][fx.order],
      glow: fx.order >= 2,
      shapes: ["star", "spark", "foil"],
    });
    if (fx.order >= 2) {
      burstRef.current.emitRing(x, y, {
        startRadius: 10,
        endRadius: [0, 0, 120, 240, 380][fx.order],
        life: 0.6,
        lineWidth: fx.order >= 3 ? 3.6 : 2.4,
        alpha: 0.85,
        color: colors[1] || colors[0],
      });
    }
    if (fx.order >= 3) {
      setFlashAt({ x, y });
      setFlashMode(fx.order === 4 ? "affix-ss" : "affix-s");
      queueTimer(() => setFlashMode(""), fx.order === 4 ? 900 : 620);
      setShakeLevel(fx.order === 4 ? 2 : 1);
      queueTimer(() => setShakeLevel(0), fx.order === 4 ? 520 : 300);
    }
    if (fx.order === 4) {
      burstRef.current.emitRain({ count: 52, colors, size: 4, life: 1.7, glow: true });
    }
  }, [queueTimer]);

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
            {fmtNum(Math.abs(reward.amount))}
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
          <span>{tail ? tx(tail) : t("{pack}券", { pack: tx(packTitle(reward.packId)) })} +1</span>
        </span>
      );
    }
    const text = reward.type === "spell"
      ? (tail ? t("咒语「{name}」", { name: tx(tail) }) : t("咒语 +1"))
      : (tail ? tx(tail) : t("诞生新卡"));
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
  const renderChip = (chip, i, recap = false) => {
    const trig = chip.type === "trigger" ? chip.trigger : null;
    const progress = trig ? trig.progress : chip.progress;
    const rawDelta = trig ? trig.deltaText : chip.deltaText;
    const deltaText = trig ? tx(rawDelta) : rawDelta;
    const to = progress ? progressFraction(progress) : 0;
    const from = progress ? (trig ? progressStart(progress, rawDelta) : clamp01(chip.from)) : 0;
    const leveledUp = Boolean(trig?.leveledUp);
    const newLevel = trig?.newLevel != null ? trig.newLevel : null;
    const badge = trig ? (trig.badge ? tx(trig.badge) : leveledUp && newLevel != null ? t("升至 Lv.{level}", { level: newLevel }) : "") : "";
    const kind = trig ? trig.kind : chip.type;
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
          "--chip-delay": "0ms",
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
          {trig && (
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
            <b className="ob-chip-name">{chip.name || (chip.cardId ? `№ ${chip.cardId}` : t("即时金币"))}</b>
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
                aria-valuetext={progress.text ? tx(progress.text) : undefined}
                aria-label={t("{name} 进度", { name: chip.name || t("进度") })}
              >
                <i className="ob-chip-fill" />
                <i className="ob-chip-base" />
              </span>
              {progress.text && <span className="ob-chip-progress">{tx(progress.text)}</span>}
            </span>
          )}
          {chip.rewards.length > 0 && (
            <span className="ob-chip-rewards">
              {chip.rewards.map((r, k) =>
                renderReward(r, k, !recap && chip.key === coinAnchorKey && r.type === "coins" && r.amount > 0),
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
    if (!canSalvage || !item || !(item.card?.type === "slot" || item.card?.type === "item")) return null;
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
          <b className="ob-dust-gain">{t("+{grams} 克", { grams: record.grams })}</b>
          {record.burst ? (
            <span className="ob-dust-total">{t("满袋兑现！")}</span>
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
        aria-label={t("把这张重复的 {name} 分解成金粉", { name: item.card.name })}
        onClick={(e) => handleSalvage(index, e.currentTarget)}
      >
        <DustGlyph size={13} />
        <span>
          {state === "pending"
            ? t("分解中…")
            : state === "error"
              ? t("分解失败 · 重试")
              : t("分解成金粉")}
        </span>
      </button>
    );
  };

  /* ---------- Onboarding guide CTAs (place 022 / 585 / 051 / 673 into Book!) ---------- */
  const finalDock = step === "cards" && done && beat === "final";
  const hasCardId = (cid) => resolvedCards.some((x) => String(x.card.id ?? x.entry.id) === cid);
  const guidedOpeningSpec = !finalDock
    ? null
    : hasCardId(TORAEMON_CARD_ID) && (tutorialStage === "open_starter" || tutorialStage === "place_022" || tutorialStep === "open" || tutorialStep === "place")
      ? { cardId: TORAEMON_CARD_ID, hint: t("把它放进 Book!，定时为你攒金币"), cta: t("放入 Book!") }
      : hasCardId("585") && tutorialStage === "place_bubble" && !bookDeck.includes("585")
        ? { cardId: "585", hint: t("放进第 2 格，随时吹红白气球撒金币"), cta: t("放入 Book!") }
        : hasCardId("051") && tutorialStage === "place_dragon" && !bookDeck.includes("051")
          ? { cardId: "051", hint: t("S 级秘宝！放进第 3 格龙息刷新冷却"), cta: t("放入第 3 格") }
          : hasCardId("673") && (tutorialStage === "pack3_marimo" || tutorialStage === "place_marimo") && !bookDeck.includes("673")
            ? { cardId: "673", hint: t("0 页不占槽！免费放进第 4 格"), cta: t("0 页放入 Book!") }
            : null;
  const tutorialActive = Boolean(guidedOpeningSpec);
  const guidedBuyAgain = finalDock && !tutorialActive && (tutorialStage === "pack2_dragon" || tutorialStage === "pack3_marimo");
  const milestoneHint = isMilestonePassbook
    ? t("放进 Book!，在工作台随时翻看奇运积蓄与底运")
    : isMilestoneDice
      ? t("放进 Book!，就能在工作台投掷 3D 风险骰子")
      : "";
  const placeInBook = (cardId = null) => {
    // Settle the opening (clears its recovery record, credits held coins),
    // then let main.jsx open Book! focused on the new card when supplied.
    if (!onPlaceInBook) {
      playClick();
      onClose?.();
      return;
    }
    onClose?.();
    onPlaceInBook(cardId ? String(cardId) : null);
  };
  const placeBlock = guidedOpeningSpec ? (
    <div className="ob-place">
      <GuideHint text={guidedOpeningSpec.hint} arrow="down" className="ob-place-hint" />
      <button
        type="button"
        className={guideClass(true, "gi-btn gi-btn--lg ob-place-cta")}
        onClick={() => placeInBook(guidedOpeningSpec.cardId)}
      >
        <BookDeckGlyph size={20} />
        <span>{guidedOpeningSpec.cta}</span>
      </button>
    </div>
  ) : null;

  // Emotional card-bounce animation when a jackpot empties the Luck Passbook and
  // owned Lucky Relics bounce it back up — plays as its collect row lands.
  const luckRowShown = beat !== "cards" && hasLuckRow && collectShown > collectItems.length;
  useEffect(() => {
    if (!luckRowShown || isStarter) return undefined;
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
      const at = (360 + idx * 420) / rateRef.current;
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
        }, at + 350 / rateRef.current),
      );
    });

    return () => {
      timers.forEach(clearTimeout);
    };
  }, [isStarter, luckRowShown, opening.floorContributors, opening.floorTotal, opening.luck, opening.luckReset, opening.openingId]);
  const buyAgainFreeCount = packConfig && !isTenDraw && packConfig.id !== "stereo_art" ? Math.max(0, Number(freePacks?.[packConfig.id] || 0)) : 0;
  const buyAgainRate = packConfig
    ? effectiveRateForPack(packConfig.id, discountRate, streakDiscount, activeTempBuffs)
    : 0;
  const buyAgainCost = packConfig
    ? buyAgainFreeCount > 0
      ? 0
      : effectivePackCost(packConfig.cost, buyAgainRate)
    : Infinity;
  const fullArtComplete = packConfig?.id === "full_art" && fullArtRemaining === 0;
  const stereoArtComplete = packConfig?.id === "stereo_art" && stereoArtRemaining === 0;
  const canBuyAgain =
    Boolean(onBuyAgain && packConfig) && !fullArtComplete && !stereoArtComplete && (buyAgainFreeCount > 0 || coins >= buyAgainCost) && !busy;

  // Every visible card (base + arrived 叠张 / 诞生 / 附赠) sits full-size side-by-side in one fan.
  const fanCountClass = visibleIndices.length <= 5 ? `fan-count-${visibleIndices.length}` : "fan-count-many";
  const renderSlot = (i, layout) => {
    const item = resolvedCards[i];
    const phase = cardPhases[i] || "sealed";
    const isRevealed = phase === "revealed";
    const isAnimating = phase === "charging" || phase === "flipping";
    const isSealed = phase === "sealed";
    const spec = item.reveal;
    const isStereo = item.isStereo && item.stereoAsset;
    const centerOffset = layout.pos - (layout.count - 1) / 2;
    const fanRot = layout.count <= 4 ? centerOffset * 2.0 : centerOffset * 1.1;
    const fanY = layout.count <= 4 ? Math.abs(centerOffset) * 3.5 : Math.abs(centerOffset) * 2;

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
      layout.spill ? "is-extra-card" : "",
      isSealed && queued.includes(i) ? "is-queued" : "",
      isRevealed && beat === "cards" && castIdx === i ? "is-on-air" : "",
      isStereo ? "is-stereo-card" : "",
    ]
      .filter(Boolean)
      .join(" ");

    // Sealed: flip (or queue). Revealed: the card itself opens the close-up.
    const handleCardActivate = () => {
      if (isSealed) {
        requestReveal(i);
      } else if (isRevealed) {
        playClick();
        onInspect?.(item.card, item.isStereo ? "stereo" : item.entry.variant);
      }
    };
    const v5Sub = isRevealed && item.entry?.v5SubAffix ? describeSubAffix(item.entry.v5SubAffix, item.card.id) : null;
    const dupGain = isRevealed ? Number(item.entry?.dupExpGain) || 0 : 0;
    const leveledUp = isRevealed && Boolean(item.entry?.leveledUp);
    const newLevel = Number(item.entry?.newLevel) || 1;

    return (
      <div
        key={i}
        ref={(el) => {
          slotRefs.current[i] = el;
        }}
        className={slotClasses}
        style={{
          "--slot-index": layout.pos,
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
        {!isSealed && !(lightFan && isRevealed) && (
          <div
            className={
              "hs-fx-backdrop reveal-" +
              displayKind +
              (isSupremeAlt && displayKind === "alt" ? " is-supreme-alt" : "")
            }
            aria-hidden="true"
          >
            <div className="hs-backglow" />
            {/* Flat two-tone sunburst + four-point twinkles (card-art style), once the face shows */}
            {(phase === "flipping" || isRevealed) && (
              <>
                <div className="hs-burst" />
                <div className="hs-twinkles">
                  <i className="tw tw-1" />
                  <i className="tw tw-2" />
                  <i className="tw tw-3" />
                  <i className="tw tw-4" />
                </div>
              </>
            )}
            {!lightFan && (isAnimating || spec.postRevealRays) && <div className="hs-godrays" />}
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
              ? t("放大查看 {name}", { name: item.card.name })
              : layout.spill
                ? t("翻开{tag}卡牌", { tag: t(item.spillTag?.label || "叠张") })
                : t("翻开第 {n} 张卡", { n: i + 1 })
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
                  hint={isSealed ? t("点击翻开") : ""}
                  compact
                />
                {phase === "charging" && (
                  <div className={"hs-rim-crack reveal-" + displayKind} aria-hidden="true" />
                )}
              </div>

              {/* Persistent Front Face (mounts on click, NEVER unmounts after reveal!) */}
              <div className="hs-face hs-face-front" aria-hidden={isSealed}>
                {!isSealed && (
                  <OpeningCardFace
                    item={item}
                    index={i}
                    progress={stereoProgress}
                    quality={quality}
                    motionEnabled={!lightFan && isRevealed && (!isStereo || (!inspecting && beat === "cards"))}
                    showcase={Boolean(isStereo && !lightFan && !inspecting && isRevealed && beat === "cards" && castIdx === i)}
                    openingArt={artSize}
                    lite={lightFan}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
        {layout.spill && item.spillTag && (
          <span className={`ob-spill-tag is-${item.spillTag.tone}`} aria-hidden="true">
            {item.spillTag.tone === "extra" ? <SpillGlyph size={12} /> : <i className="gi-sparkle" />}
            {t(item.spillTag.label)}
          </span>
        )}
        {isRevealed && newFlags[i] && (
          <span className="ob-new-tag" aria-label={t("首次收录")}>{t("新")}</span>
        )}
        {isRevealed && (dupGain > 0 || Number(item.entry?.overflowRefundCoins ?? item.entry?.overflowRefund) > 0 || v5Sub || renderSalvage(i)) && (
          <div className="fan-under">
            {dupGain > 0 && (
              <span className="gi-buff-chip is-leaf" style={{ minHeight: 24, fontSize: 11 }}>
                {leveledUp
                  ? t("Lv.{level} 升阶!", { level: newLevel })
                  : item.isStereo
                    ? t("立体全幅 · EXP +{exp}", { exp: dupGain })
                  : item.isAlt && dupGain >= 6
                    ? t("全幅异画 · EXP +{exp}", { exp: dupGain })
                    : t("重复卡 · EXP +{exp}", { exp: dupGain })}
              </span>
            )}
            {Number(item.entry?.overflowRefundCoins ?? item.entry?.overflowRefund) > 0 && (
              <span className="gi-buff-chip is-sun" style={{ minHeight: 24, fontSize: 11 }}>
                <Coin size="xs" /> {t("满级返还 +{coins}", { coins: Number(item.entry?.overflowRefundCoins ?? item.entry?.overflowRefund) })}
              </span>
            )}
            {v5Sub && <SubAffixChip affix={v5Sub} size="sm" showText />}
            {renderSalvage(i)}
          </div>
        )}
      </div>
    );
  };

  /* ---------- Broadcast panel: affixes → Book! links → collection ---------- */
  const renderLuckRow = () => {
    if (hasFloorBounce) {
      return (
        <div className={"cast-row is-luck is-floor" + (luckShown ? "" : " is-veiled")}>
          <span className="cast-row-icon"><GreedRingGlyph size={20} /></span>
          <span className="cast-row-main">
            <b>{opening.consumedMaxLuck ? t("大吉兑现") : t("奇运回涌")}</b>
            <span className="ofb-relics">
              {opening.floorContributors.map((relic) => {
                const poppedBonus = bouncedRelicMap[relic.id];
                const relicName = byId?.get(String(relic.id))?.name || tx(relic.name);
                return (
                  <span
                    key={relic.id}
                    className={
                      "ofb-relic-chip" +
                      (bouncingRelicId === relic.id ? " is-bouncing" : "") +
                      (poppedBonus ? " has-bounced" : "")
                    }
                    title={t("{name}：清空后奇运回涌 +{pct}", { name: relicName, pct: luckPct(relic.bonus) })}
                  >
                    <img src={thumbURL(relic.id, "normal")} alt={relicName} width="20" height="28" />
                    <em>+{luckPct(relic.bonus)}</em>
                  </span>
                );
              })}
            </span>
          </span>
          <strong className="cast-row-num">
            {luckPct(floorAnimPct !== null ? floorAnimPct : (opening.floorTotal ?? opening.luck ?? 0))}
          </strong>
        </div>
      );
    }
    const jackpot = Boolean(opening.consumedMaxLuck || opening.hitJackpot);
    return (
      <div className={"cast-row is-luck" + (jackpot ? " is-jackpot" : "") + (luckShown ? "" : " is-veiled")}>
        <span className="cast-row-icon"><GreedRingGlyph size={20} /></span>
        <span className="cast-row-main">
          <b>{opening.consumedMaxLuck ? t("大吉降临") : opening.hitJackpot ? t("鸿运已至") : t("奇运积蓄")}</b>
          {jackpot ? (
            <small>{opening.consumedMaxLuck ? t("奇运积蓄已兑现归零") : t("奇运积蓄重归起点")}</small>
          ) : !luckShown ? (
            <small>{t("把 013 幸运存折放进 Book! 才能看清")}</small>
          ) : (
            <span className="cast-meter" style={{ "--from": clamp01(((Number(opening.luck) || 0) - (Number(opening.luckDelta) || 0)) / 100), "--to": clamp01((Number(opening.luck) || 0) / 100) }}>
              <i />
            </span>
          )}
        </span>
        {!jackpot && <strong className="cast-row-num">+{luckPct(opening.luckDelta)}</strong>}
      </div>
    );
  };

  const renderCollectRow = (row) => {
    if (row.type === "series") {
      const theme = getStoryTheme(row.id);
      return (
        <div
          key={row.key}
          className={"cast-row is-series" + (row.complete ? " is-complete" : "")}
          style={{
            "--tag-accent": theme.accent,
            "--tag-accent-2": theme.accent2,
            "--from": (row.before / row.total).toFixed(3),
            "--to": (row.after / row.total).toFixed(3),
          }}
        >
          <span className="cast-row-icon">
            {row.complete ? <Check size={18} strokeWidth={3} /> : <StoryIcon name={theme.icon} size={18} />}
          </span>
          <span className="cast-row-main">
            <b>{tx(row.name)}</b>
            <span className="cast-meter"><i /></span>
          </span>
          <strong className="cast-row-num">
            {row.after}<small>/{row.total}</small>
          </strong>
          {row.rewarded ? (
            <span className="cast-stamp is-sun">{t("获赠全幅")}</span>
          ) : row.complete ? (
            <span className="cast-stamp">{t("集齐")}</span>
          ) : null}
        </div>
      );
    }
    if (row.type === "unlock") {
      return (
        <div key={row.key} className="cast-row is-unlock">
          <span className="cast-row-pack">
            <img src={getPackImageUrl(packArtId(row.packId), 128)} alt="" width="34" height="48" decoding="async" />
          </span>
          <span className="cast-row-main">
            <b>{tx(packTitle(row.packId))}</b>
            <small>{t("新卡包已上架")}</small>
          </span>
          <span className="cast-stamp is-sun">{t("解锁")}</span>
        </div>
      );
    }
    return null;
  };

  const onAir = step === "cards" && beat !== "final";
  const castBody = !onAir
    ? null
    : beat === "cards"
      ? castItem && (
          <div className="cast-page is-affix" key={"c" + castKey}>
            <header className="cast-head">
              <span className={`cast-rank reveal-${castItem.tier.id}${castItem.isAlt ? " is-alt" : ""}`}>
                {castItem.card.rank && castItem.card.rank !== "—" ? castItem.card.rank : "?"}
              </span>
              <h3>{castItem.card.name}</h3>
              {newFlags[castIdx] && <span className="cast-new">{t("新")}</span>}
              {castItem.isStereo ? (
                <span className="cast-stereo"><RainbowPrismGlyph size={11} />{t("立体全幅")}</span>
              ) : castItem.isAlt && (
                <span className="cast-alt"><Sparkles size={11} aria-hidden="true" />{t("全幅异画")}</span>
              )}
            </header>
            {castPrimary ? (
              <div style={{ display: "grid", gap: 6 }}>
                <p className="cast-quiet" style={{ margin: 0 }}>
                  <b>{tx(castPrimary.name)}</b>{lang === "en" ? ": " : "："}<CoinText keywords text={castPrimary.effectLine} />
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  {Number(castItem.entry?.dupExpGain) > 0 && (
                    <span className="gi-buff-chip is-leaf">
                      {castItem.entry?.leveledUp
                        ? t("Lv.{level} 升阶达成!", { level: castItem.entry?.newLevel || 2 })
                        : castItem.isStereo
                          ? t("立体全幅 · EXP +{exp}", { exp: castItem.entry.dupExpGain })
                          : castItem.isAlt
                          ? t("全幅异画 · EXP +{exp}", { exp: castItem.entry.dupExpGain })
                          : t("重复卡 · EXP +{exp}", { exp: castItem.entry.dupExpGain })}
                    </span>
                  )}
                  {Number(castItem.entry?.overflowRefundCoins ?? castItem.entry?.overflowRefund) > 0 && (
                    <span className="gi-buff-chip is-sun">
                      <Coin size="xs" /> {t("满级返还 +{coins}", { coins: Number(castItem.entry?.overflowRefundCoins ?? castItem.entry?.overflowRefund) })}
                    </span>
                  )}
                  {castSubAffix && <SubAffixChip affix={castSubAffix} size="md" showText />}
                </div>
              </div>
            ) : castEffect ? (
              <div className={`reveal-ability-banner is-${castEffect.kind} tone-${castEffect.tone}`}>
                <div className="rab-head">
                  <span className="rab-kind">
                    <Sparkles size={11} aria-hidden="true" />
                    {tx(castEffect.kindLabel)}
                  </span>
                  <strong>{tx(castEffect.title)}</strong>
                </div>
                <p><CoinText keywords text={castEffect.unlockNotice || castEffect.summary} /></p>
              </div>
            ) : (
              <p className="cast-quiet"><CardKeywords text={castItem.card.description} flavorCardId={castItem.card.id} /></p>
            )}
          </div>
        )
      : beat === "links"
        ? (
            <div className="cast-page is-links" key="links">
              <header className="cast-head is-section">
                {hasBookTrigger ? <BookDeckGlyph size={18} /> : <i className="gi-sparkle" aria-hidden="true" />}
                <h3>{hasBookTrigger ? t("Book! 联动") : t("即时收获")}</h3>
              </header>
              <ol className="cast-chips">{bookChips.slice(0, linkShown).map(renderChip)}</ol>
            </div>
          )
        : (
            <div className="cast-page is-collect" key="collect">
              <header className="cast-head is-section">
                <i className="gi-sparkle" aria-hidden="true" />
                <h3>{t("收藏进度")}</h3>
              </header>
              <div className="cast-rows">
                {collectItems.slice(0, collectShown).map(renderCollectRow)}
                {luckRowShown && renderLuckRow()}
              </div>
            </div>
          );

  /* ---------- Final haul sheet (本包收获): everything the broadcast showed,
     kept on screen once it ends — each card's affixes, Book! links and the
     collection / luck rows. Tapping a card row opens its close-up. ---------- */
  const bookDeckSet = useMemo(() => new Set((Array.isArray(bookDeck) ? bookDeck : []).map(String)), [bookDeck]);
  const haulCards = finalDock
    ? resolvedCards.map((item, i) => {
        const primary = isGameDeckCard(item.card)
          ? getPrimaryAffixView(item.card, { hasAltArt: item.isAlt })
          : null;
        const effect = primary ? null : getSpecialCardEffect(item.card.id);
        const isNew = Boolean(newFlags[i]);
        const canDragIntoBook = Boolean(primary && !bookDeckSet.has(String(item.card.id)) && (isNew || isMilestone));
        return {
          i,
          item,
          isStereo: item.isStereo,
          primary,
          effect,
          sub: item.entry?.v5SubAffix ? describeSubAffix(item.entry.v5SubAffix, item.card.id) : null,
          dupGain: Number(item.entry?.dupExpGain) || 0,
          leveledUp: Boolean(item.entry?.leveledUp),
          newLevel: Number(item.entry?.newLevel) || 1,
          refund: Number(item.entry?.overflowRefundCoins ?? item.entry?.overflowRefund) || 0,
          isNew,
          canDragIntoBook,
        };
      })
    : [];
  const newBookHaulCards = haulCards.filter((h) => h.canDragIntoBook);
  const leadNewBookCard = newBookHaulCards[0]?.item?.card || null;
  const haulNewCount = haulCards.filter((h) => h.isNew).length;
  const haulStereoCount = haulCards.filter((h) => h.isStereo).length;
  const haulAltCount = haulCards.filter((h) => h.item.isAlt && !h.isStereo).length;
  const haulPanel = finalDock && haulCards.length > 0 ? (
    <section className="ob-haul" aria-label={t("本包收获")}>
      <header className="ob-haul-head">
        <h3>{t("本包收获")}</h3>
        <span className="ob-haul-tally">
          <b>{haulCards.length}</b> {t("张")}
          {haulNewCount > 0 && <em className="is-new">{t("新 {count}", { count: haulNewCount })}</em>}
          {haulAltCount > 0 && <em className="is-alt">{t("异画 {count}", { count: haulAltCount })}</em>}
          {haulStereoCount > 0 && <em className="is-stereo">{t("立体全幅 {count}", { count: haulStereoCount })}</em>}
        </span>
      </header>
      <ol className="ob-haul-cards">
        {haulCards.map((h, k) => {
          const { item } = h;
          const rank = item.card.rank && item.card.rank !== "—" ? item.card.rank : "?";
          return (
            <li key={h.i} style={{ "--haul-i": k }}>
              <button
                type="button"
                className={`ob-haul-card reveal-${item.tier.id}` + (item.isAlt ? " is-alt" : "") + (h.isStereo ? " is-stereo" : "")}
                onClick={() => {
                  playClick();
                  onInspect?.(item.card, item.isStereo ? "stereo" : item.entry.variant);
                }}
                aria-label={t("查看 {name}", { name: item.card.name })}
              >
                <span className={"ob-haul-thumb" + (h.isStereo ? " is-stereo" : "")} aria-hidden="true">
                  {h.isStereo ? (
                    <StereoThumbnail cardId={item.card.id} />
                  ) : (
                    <img src={thumbURL(item.card.id, item.entry.variant)} alt="" width="44" height="62" loading="lazy" decoding="async" />
                  )}
                  <span className={`cast-rank reveal-${item.tier.id}${item.isAlt ? " is-alt" : ""}`}>{rank}</span>
                </span>
                <span className="ob-haul-body">
                  <span className="ob-haul-name">
                    <b>{item.card.name}</b>
                    {h.isNew && <span className="cast-new" aria-label={t("首次收录")}>{t("新")}</span>}
                    {h.isStereo ? <span className="cast-stereo">{t("立体全幅")}</span> : item.isAlt && <span className="cast-alt">{t("全幅异画")}</span>}
                    {h.canDragIntoBook && (
                      <span className="ob-haul-book-pill">
                        <BookDeckGlyph size={11} />
                        {t("新秘宝")}
                      </span>
                    )}
                    {item.spillTag && <span className={`ob-haul-spill is-${item.spillTag.tone}`}>{t(item.spillTag.label)}</span>}
                  </span>
                  {h.primary ? (
                    <span className="ob-haul-affix">
                      <i>{h.primary.name && h.primary.name !== item.card.name ? tx(h.primary.name) : t("效果")}</i>
                      <span><CoinText keywords text={h.primary.effectLine} /></span>
                    </span>
                  ) : h.effect ? (
                    <span className="ob-haul-affix is-effect">
                      <i>{tx(h.effect.kindLabel)}</i>
                      <span>{tx(h.effect.title)}</span>
                    </span>
                  ) : (
                    <span className="ob-haul-affix is-quiet">
                      <span>{t("收入图鉴 · 推进系列收藏")}</span>
                    </span>
                  )}
                  {(h.sub || h.dupGain > 0 || h.refund > 0) && (
                    <span className="ob-haul-tags">
                      {h.sub && <SubAffixChip affix={h.sub} size="sm" showText />}
                      {h.dupGain > 0 && (
                        <span className={"ob-haul-tag is-grow" + (h.leveledUp ? " is-level" : "")}>
                          {h.leveledUp ? t("升到 Lv.{level}", { level: h.newLevel }) : `EXP +${h.dupGain}`}
                        </span>
                      )}
                      {h.refund > 0 && (
                        <span className="ob-haul-tag is-coins">
                          <Coin size="xs" />+{fmtNum(h.refund)}
                        </span>
                      )}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {seriesRewards.length > 0 && (
        <div className="ob-haul-section ob-haul-series-rewards">
          <div className="ob-haul-sr-head">
            <h4>
              <TrophyCupGlyph size={15} />
              {t("系列集齐奖励 · 获赠全幅异画")}
            </h4>
            <button
              type="button"
              className="gi-btn gi-btn--sm gi-btn--paper"
              onClick={() => {
                playClick();
                setSeriesRewardReplay(true);
              }}
            >
              {t("查看奖励页")}
            </button>
          </div>
          <ul className="ob-haul-sr-list">
            {seriesRewards.map((reward) => {
              const rCard = reward.card || byId?.get(String(reward.cardId)) || { id: String(reward.cardId), name: String(reward.cardId), rank: "A" };
              const rTier = getRarityTier(rCard);
              return (
                <li key={`${reward.seriesId}:${reward.cardId}`}>
                  <button
                    type="button"
                    className={`ob-haul-card is-alt is-series-bonus reveal-${rTier.id}`}
                    onClick={() => {
                      playClick();
                      onInspect?.(rCard, "alt");
                    }}
                    aria-label={t("查看系列集齐奖励 {name} 全幅异画", { name: rCard.name })}
                  >
                    <span className="ob-haul-thumb" aria-hidden="true">
                      <img src={thumbURL(rCard.id, "alt")} alt="" width="44" height="62" loading="lazy" decoding="async" />
                      {rCard.rank && rCard.rank !== "—" && (
                        <span className={`cast-rank reveal-${rTier.id} is-alt`}>{rCard.rank}</span>
                      )}
                    </span>
                    <span className="ob-haul-body">
                      <span className="ob-haul-name">
                        <b>{rCard.name}</b>
                        <span className="cast-alt"><AffixPrismGlyph size={11} />{t("全幅异画")}</span>
                        <span className="ob-haul-sr-badge">{tx(reward.seriesName)}</span>
                      </span>
                      <span className="ob-haul-affix is-effect">
                        <i>{t("系列集齐")}</i>
                        <span>{reward.isNewAlt ? t("首次集齐获赠 · 解锁本系列全幅异画") : t("首次集齐获赠 · 本系列全幅异画 +1")}</span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {bookChips.length > 0 && (
        <div className="ob-haul-section">
          <h4>{hasBookTrigger ? t("Book! 联动") : t("即时收获")}</h4>
          <ol className="cast-chips ob-haul-chips">{bookChips.map((chip, k) => renderChip(chip, k, true))}</ol>
        </div>
      )}
      {(collectItems.length > 0 || hasLuckRow) && (
        <div className="ob-haul-section">
          <h4>{t("收藏进度")}</h4>
          <div className="cast-rows">
            {collectItems.map(renderCollectRow)}
            {hasLuckRow && renderLuckRow()}
          </div>
        </div>
      )}
    </section>
  ) : null;

  const castPanel = castBody ? (
    <section
      ref={castPanelRef}
      className={"ob-cast beat-" + beat}
      aria-live="polite"
      onClick={skipBeat}
    >
      {castBody}
      <button
        type="button"
        className="ob-cast-skip"
        aria-label={t("跳过本段播报")}
        title={t("跳过")}
        onClick={(e) => {
          e.stopPropagation();
          playClick();
          skipBeat();
        }}
      >
        <FastForward size={16} />
      </button>
    </section>
  ) : null;

  const settling = (step === "charging" && (opening.preview || (!slowArt && assets.status !== "error"))) ||
    step === "burst";
  const { requestClose, exitDialog } = useOpeningExit({
    preview: opening.preview, done: finalDock, settling, onClose, Dialog, lang,
  });

  return (
    <div
      ref={stageRef}
      hidden={inspecting}
      className={[
        "opening-overlay",
        lightFan ? "is-light-fan" : "",
        lightDevice || flatFan ? "is-light-device" : "",
        flatFan ? "is-flat-fan" : "",
        "theme-" + id,
        "phase-" + step,
        shakeLevel > 0 ? `stage-shake shake-${shakeLevel}` : "",
        flashMode ? "flash-" + flashMode : "",
        spotlightIdx >= 0 ? "has-spotlight" : "",
        stageEclipse ? "is-eclipse" : "",
        step === "cards" ? "beat-" + beat : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={flashAt ? { "--flash-x": `${flashAt.x}px`, "--flash-y": `${flashAt.y}px` } : undefined}
      role="dialog"
      aria-modal="true"
      aria-label={t("{title} · 拆包舞台", { title: metaTitle })}
    >
      {/* Island Pop stage ground: violet night, spotlight disc, sparkles, flat sunburst */}
      <div className="opening-bg-swirl" aria-hidden="true" />
      <div className="opening-spotlight-scrim" aria-hidden="true" />
      <div className="opening-eclipse-scrim" aria-hidden="true" />
      <div className="opening-flash-layer" aria-hidden="true" />
      <BurstCanvas ref={burstRef} className="opening-particles" lightweight={lightFan} off={flatFan} />

      {/* Minimal Game-Client Top HUD (with live Coin Counter pill for coin flight target!) */}
      <header className="opening-hud">
        <div className="opening-brand">
          <span className="opening-series">{meta.en}</span>
          <h2>{metaTitle}</h2>
        </div>

        <div className="opening-hud-right">
          <div
            ref={coinPillRef}
            data-coin-target=""
            className={
              "opening-coin-pill" +
              (coinPopSeq > 0 ? (coinPopSeq % 2 === 1 ? " is-pop-a" : " is-pop-b") : "") +
              (coinCollecting ? " is-collecting" : "")
            }
            aria-label={t("当前金币 {coins}", { coins })}
          >
            <Coin size="sm" />
            <strong>{fmtNum(coins)}</strong>
          </div>

          {heavenEquipped && !finalDock && (
            <button
              type="button"
              className={"opening-heaven-btn" + (heavenFastForward ? " is-active" : "")}
              disabled={heavenFastForward}
              aria-pressed={heavenFastForward}
              aria-label={heavenFastForward ? t("天堂制造正在揭晓") : t("天堂制造 · 立即揭晓")}
              title={heavenFastForward ? t("揭晓中") : t("天堂制造 · 立即揭晓")}
              onClick={beginHeavenFastForward}
            >
              <HeavenRushGlyph size={19} />
              <span>{heavenFastForward ? t("揭晓中") : t("快进")}</span>
            </button>
          )}

          <button
            type="button"
            className="opening-close-btn"
            ref={closeButtonRef}
            disabled={settling}
            onClick={() => {
              playClick();
              requestClose();
            }}
            aria-label={t("关闭开包舞台")}
          >
            <X size={20} />
          </button>
        </div>
      </header>
      {exitDialog}

      {/* Rarity Celebration Callout Toast */}
      {callout && (
        <div className={"opening-callout kind-" + callout.kind} role="status">
          <strong>{callout.title}</strong>
          <span>{callout.sub}</span>
        </div>
      )}

      {stereoHighlight && (
        <div
          className="opening-stereo-highlight"
          role="status"
          aria-live="polite"
          style={{ "--stereo-accent": stereoHighlight.accent, "--stereo-secondary": stereoHighlight.secondary }}
        >
          <span className="opening-stereo-highlight-code">{stereoHighlight.code}</span>
          <strong>{stereoHighlight.title}</strong>
          <small>{stereoHighlight.sub}</small>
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
          aria-label={t("{code} {title}，轻点直接翻面", { code: raritySplash.code, title: raritySplash.title })}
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
          <span className="gi-splash-skip">{t("轻点屏幕立即揭晓")}</span>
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
                stageRef={packStageRef}
                charging={step === "charging"}
                compressing={packCompressing}
                torn={step === "burst"}
                tearing={tearing}
                tearDir={tearDir}
                interactive={step === "sealed" && !tearing}
              />
            </div>

            {/* Interactive Swipe Guide (disappears seamlessly once charging/burst starts!) */}
            <div
              className={"tear-guide" + (step !== "sealed" ? " is-hidden" : "")}
            >
              <div className="tear-guide-track">
                <Scissors size={14} className="tear-scissor-icon" />
                <span>{!opening.preview ? t("轻点或横向撕开")
                  : opening.expectedCost === 0 ? (heavenEquipped ? t("撕开或快进将使用赠包") : t("横向撕开才使用赠包"))
                  : heavenEquipped ? t("撕开或快进将扣费，关闭可取消") : t("横向撕开才扣费，关闭可取消")}</span>
                <ChevronsRight size={15} className="tear-chevron-anim" />
              </div>
              <div className="tear-meter" aria-hidden="true">
                <i ref={tearMeterFillRef} style={{ transform: "scaleX(0)" }} />
              </div>
            </div>

            {step === "charging" && (showToyConfirmation || slowArt) && assets.status === "loading" && (
              <div className="opening-asset-readiness" role="status">
                <strong>{opening.preview ? t("正在确认开包…") : t("已保存开包结果，正在载入卡面")}</strong>
                {!opening.preview && <span>{assets.loaded} / {assets.total}</span>}
                {!showToyConfirmation && <div className="readiness-progress"><i style={{ transform: `scaleX(${assetProgress})` }} /></div>}
              </div>
            )}
            {step === "charging" && assets.status === "error" && (
              <div className="opening-asset-readiness state-error" role="alert" aria-live="polite">
                <strong>{t("卡面加载中断")}</strong>
                <span>{tx(assets.error) || t("请检查网络后重试")}</span>
                <button type="button" className="gi-btn gi-btn--sm gi-btn--paper readiness-retry" onClick={retryOpeningAssets}>
                  <RotateCcw size={14} /> {t("重新载入卡面")}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className={"reveal-arena" + (single ? " is-single" : "") + (spillIndices.length > 0 ? " has-spill" : "")}>
            <div ref={fanRef} className={`balatro-fan ${fanCountClass}${isTenDraw ? " is-ten-draw" : ""}`}>
              {visibleIndices.map((i, k) =>
                renderSlot(i, { spill: resolvedCards[i].spill && spillIndices.length > 0, pos: k, count: visibleIndices.length }),
              )}
            </div>
            {extraNotice && !castPanel && !haulPanel && (
              <div
                key={extraNotice.key}
                className={`ob-extra-banner is-${extraNotice.tone}`}
                role="status"
                aria-live="polite"
                onClick={flushExtraCards}
              >
                <span className="ob-extra-icon" aria-hidden="true">
                  {extraNotice.tone === "extra" ? <SpillGlyph size={17} /> : <i className="gi-sparkle" />}
                </span>
                <span className="ob-extra-copy">
                  <span className="ob-extra-tag">{t("{tag}触发", { tag: t(extraNotice.tagLabel) })}</span>
                  <strong className="ob-extra-text">
                    {extraNotice.tone === "born"
                      ? t("触发了{source}效果，诞生额外 {count} 张卡牌！", {
                          source: formatEffectSource(extraNotice.source, lang, t),
                          count: extraNotice.count,
                        })
                      : t("触发了{source}效果，获得额外 {count} 张卡牌！", {
                          source: formatEffectSource(extraNotice.source, lang, t),
                          count: extraNotice.count,
                        })}
                  </strong>
                </span>
              </div>
            )}
            {castPanel}
            {haulPanel}
          </div>
        )}
      </div>

      {/* BOTTOM DOCK: flip-all while cards are face down, the actions once the broadcast is over */}
      <footer className={"opening-dock" + (tutorialActive ? " is-guided" : "") + (finalDock ? " is-final" : "")}>
        {step !== "cards" ? (
          step === "sealed" && opening.preview ? (
            <button type="button" className="gi-btn gi-btn--lg dock-cta" onClick={triggerAutoRip}>
              {opening.expectedCost === 0 ? t("免费撕开") : <>{t("撕开并支付")} <Coin size="sm" /> {opening.expectedCost}</>}
            </button>
          ) : step === "charging" && assets.status === "error" ? (
            <div className="opening-dock-status" role="status" aria-live="polite">
              <button type="button" className="gi-btn gi-btn--sm gi-btn--paper readiness-retry" onClick={retryOpeningAssets}>
                <RotateCcw size={14} /> {t("重新载入卡面")}
              </button>
            </div>
          ) : null
        ) : !finalDock ? (
          !single && sealedCount > 0 && waitingCount < sealedCount ? (
            <button
              type="button"
              className="gi-btn gi-btn--lg dock-cta dock-flip-all"
              onClick={() => {
                playClick();
                revealAllCascade();
              }}
            >
              <Sparkles size={16} />
              <span>{t("依次全部翻开")}</span>
            </button>
          ) : null
        ) : tutorialActive ? (
          <div className="dock-final is-guided">
            <button
              type="button"
              className="gi-btn gi-btn--ghost dock-later"
              onClick={() => {
                playClick();
                onClose?.();
              }}
            >
              <span>{t("稍后再放")}</span>
            </button>
            {placeBlock}
          </div>
        ) : (
          <div className="dock-final">
            {(milestoneHint || shareImageError) && (
              <p className="dock-hint" role={shareImageError ? "alert" : undefined}>
                {shareImageError ? t("图片生成失败，请重试") : milestoneHint}
              </p>
            )}
            <div className="dock-actions">
              <button
                type="button"
                className="gi-icon-btn dock-share"
                aria-label={t("分享开包图片")}
                title={t("分享")}
                disabled={sharingImage}
                onClick={handleShareImage}
              >
                <Share2 size={18} />
              </button>
              {leadNewBookCard && onPlaceInBook && (
                <button
                  type="button"
                  className="gi-btn gi-btn--sea gi-btn--lg dock-book"
                  onClick={() => placeInBook(leadNewBookCard.id)}
                >
                  <BookDeckGlyph size={17} />
                  <span>{t("查看 Book!")}</span>
                </button>
              )}
              {isStarter || isMilestone || !packConfig || !onBuyAgain ? (
                <button
                  type="button"
                  className="gi-btn gi-btn--lg dock-cta"
                  onClick={() => {
                    playClick();
                    onClose?.();
                  }}
                >
                  <Check size={17} />
                  <span>{t("收下")}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="gi-btn gi-btn--paper gi-btn--lg dock-done"
                    onClick={() => {
                      playClick();
                      onClose?.();
                    }}
                  >
                    <span>{t("收下")}</span>
                  </button>
                  <button
                    type="button"
                    className={guideClass(
                      Boolean(guidedBuyAgain && canBuyAgain),
                      "gi-btn gi-btn--lg dock-cta dock-again" + (buyAgainFreeCount > 0 ? " gi-btn--leaf" : ""),
                    )}
                    disabled={!canBuyAgain}
                    onClick={() => {
                      playClick();
                      onBuyAgain(packConfig, buyAgainCost);
                    }}
                  >
                    <RotateCcw size={16} />
                    <span>{fullArtComplete || stereoArtComplete ? t("本卡池已收齐") : busy ? t("取包中…") : buyAgainFreeCount > 0 ? t("免费再开 ×{count}", { count: buyAgainFreeCount }) : t("再来一包")}</span>
                    {!fullArtComplete && !stereoArtComplete && buyAgainFreeCount <= 0 && (
                      <span className="dock-cost">
                        <Coin size="sm" />
                        {buyAgainCost < packConfig.cost && <s className="pack-cost-strike">{packConfig.cost}</s>}
                        {buyAgainCost}
                      </span>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </footer>

      {shareImageModal && (
        <ImageShareModal
          title={t("{title} · 开卡图片", { title: metaTitle })}
          fileName={shareImageModal.fileName}
          shareTitle={t("贪婪之岛 · {title} 开卡图片", { title: metaTitle })}
          shareText={formatOpeningShareText({ opening, resolvedCards })}
          blob={shareImageModal.blob}
          dataUrl={shareImageModal.dataUrl}
          onClose={() => setShareImageModal(null)}
        />
      )}

      {((finalDock && seriesRewards.length > 0 && !seriesRewardDismissed) || seriesRewardReplay) && (
        <SeriesCompletionRewardStage
          rewards={seriesRewards}
          byId={byId}
          inspecting={inspecting}
          onInspect={onInspect}
          onClose={() => {
            setSeriesRewardDismissed(true);
            setSeriesRewardReplay(false);
            if (opening?.openingId) onSeriesRewardAcknowledged?.(opening.openingId);
          }}
        />
      )}
    </div>
  );
}
