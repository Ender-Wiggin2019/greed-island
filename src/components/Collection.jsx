import { EGG_HATCH_EXP } from "../cards/core/growth-curves.ts";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CardSearchField from "./CardSearchField";
import {
  BookOpen,
  Crown,
  Layers,
  Lock,
  RotateCcw,
  RotateCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import CardFace, { UnknownCardSlot } from "./CardFace";
import { stereoAction, stereoBadge } from "../utils/stereo-motion.js";
import StereoDetailFace, { StereoComparison } from "./StereoDetailFace";
import CardStoryNotes from "./CardStoryNotes";
import CardEasterEgg from "./CardEasterEgg";
import Dialog from "./Dialog";
import {
  AffixPrismGlyph,
  AngelWingGlyph,
  BluePlanetGlyph,
  BrassPadlockGlyph,
  BookDeckGlyph,
  GreedRingGlyph,
  IcosahedronGlyph,
  PaladinCrestGlyph,
  PassbookGlyph,
  PocketWatchGlyph,
  RainbowPrismGlyph,
  SilverHoundGlyph,
} from "./IslandGlyphs";
import { CoinText } from "./CoinText";
import { SPELLS } from "../spell-engine";
import { SubAffixRow } from "./SubAffixUI.tsx";
import CardGrowthLadder from "./CardGrowthLadder.tsx";
import { isGameDeckCard } from "../book-engine";
import { resolveCardDisplayDescription } from "../domain/cards-catalog.ts";
import {
  describeSubAffix,
  maxSubAffixSlots,
  normalizeCardAffixStateV5,
  toggleEquippedSubAffixV5,
} from "../domain/sub-affixes.ts";
import { getPrimaryAffixView, resolveCardLevelDisplay } from "../domain/widgets-engine.ts";
import { cardAttributes } from "../domain/card-attributes.ts";
import { CardAttribute, CardKeywords } from "./CardKeywords";
import { isConsumableCard } from "../domain/consumables.ts";
import {
  ANGEL_BREATH_CARD_ID,
  BLUE_PLANET_CARD_ID,
  LUCK_PASSBOOK_CARD_ID,
  MOOD_CLOCK_CARD_ID,
  PALADIN_CARD_ID,
  RAINBOW_DIAMOND_CARD_ID,
  RISK_DICE_CARD_ID,
  SILVER_HOUND_CARD_ID,
  STARTER_CARD_ID,
  getSpecialCardEffect,
} from "../game-rules";
import { displayURL, thumbURL, typeName } from "../game";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder";
import { warmCardPreview } from "../utils/card-previews";
import { formatRankLimit, getFinishLabel, getRarityTier } from "../utils/rarity";
import { getParallaxCardAsset, getParallaxRaritySpec } from "../utils/parallax-cards.ts";
import { artSource } from "../utils/art-sources.js";
import { isRegisteredStereoCard, normalizeStereoUnlocked } from "../utils/stereo-collection.js";
import { evaluateBookPipeline } from "../domain/book-pipeline.ts";
import { basePagesFor } from "../book-engine";
import { playClick } from "../utils/sound";
import { useCapabilities } from "@gi/runtime-contract/react";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import "../styles/greed-book.css"; // .gb-event-chip
import StereoThumbnail from "./StereoThumbnail";
import "../styles/stereo-collection.css";

/* ==========================================================================
   3D COLLECTOR CARD INSPECTOR (CardDetail)
   - Enforces discovery fog-of-war: unowned Full-Art or Normal cannot be spoiled!
   - Spell cards are one-shot: a 剩余 ×N badge (optional `spells` prop =
     session.adventure.spells, [{ id, count }], castable spells only).
   - Unowned event-reserved cards say 「事件限定」 instead of a pack hint.
   ========================================================================== */

function warmDetail(card, variant) {
  if (variant === "stereo") return;
  void warmCardPreview(displayURL(card.id, variant)).catch(() => {});
}

const isEventOnly = (card) => RESERVED_EVENT_CARD_IDS.has(String(card?.id));

/**
 * Castable copies left of a spell card, or null when unknown.
 * `spells` (adventure view) only lists spells with count > 0, so a missing id
 * means 0. Falls back to book.spellsUsed when a raw book state is passed.
 */
function spellsLeftOf(cardId, spells, totalCopies, book) {
  const id = String(cardId);
  if (Array.isArray(spells)) {
    const hit = spells.find((s) => String(s?.id) === id);
    return Math.max(0, Math.floor(Number(hit?.count) || 0));
  }
  const used = book?.spellsUsed;
  if (used && typeof used === "object") {
    return Math.max(0, totalCopies - Math.max(0, Math.floor(Number(used[id]) || 0)));
  }
  return null;
}

function SpecialAbilityIcon({ cardId, size = 16 }) {
  const id = String(cardId || "");
  if (id === LUCK_PASSBOOK_CARD_ID) return <PassbookGlyph size={size} />;
  if (id === PALADIN_CARD_ID) return <PaladinCrestGlyph size={size} />;
  if (id === ANGEL_BREATH_CARD_ID) return <AngelWingGlyph size={size} />;
  if (id === SILVER_HOUND_CARD_ID) return <SilverHoundGlyph size={size} />;
  if (id === MOOD_CLOCK_CARD_ID) return <PocketWatchGlyph size={size} />;
  if (id === RAINBOW_DIAMOND_CARD_ID) return <RainbowPrismGlyph size={size} />;
  if (id === BLUE_PLANET_CARD_ID) return <BluePlanetGlyph size={size} />;
  if (id === RISK_DICE_CARD_ID) return <IcosahedronGlyph size={size} />;
  return <GreedRingGlyph size={size} />;
}

export function CardDetail({
  card,
  initialVariant = "normal",
  storyProgress,
  owned,
  ownedCardIds = null,
  book = null,
  onUpdateCardAffix = null,
  onToggleBookDeck = null,
  editingDraft = false,
  luck = 0,
  dice = null,
  onLuckUpdated = null,
  onOpenDice = null,
  pocket = null,
  claimingPocket = false,
  onClaimPocket = null,
  onVisitSeries = null,
  spells = null,
  onTriggerEasterEgg = null,
  stereoUnlocked = null,
  altCardIds = null,
}) {
  const { t, tx } = useI18n();
  const capabilities = useCapabilities();
  const normalCopies = owned.get(card.id + "-normal") || 0;
  const altCopies = owned.get(card.id + "-alt") || 0;
  const totalCopies = normalCopies + altCopies;
  const isGM = card.type === "gm";
  const catalogUnlocked = ownedCardIds?.has(String(card.id)) || (Array.isArray(book?.catalogUnlocked) && book.catalogUnlocked.includes(String(card.id)));
  const catalogAltUnlocked = Array.isArray(book?.catalogAltUnlocked) && book.catalogAltUnlocked.includes(String(card.id));
  const consumableStock = isConsumableCard(String(card.id)) ? book?.consumables?.[card.id] || null : null;
  const cardTags = cardAttributes(String(card.id));
  const stereoIds = useMemo(() => normalizeStereoUnlocked(stereoUnlocked), [stereoUnlocked]);
  const stereoAsset = getParallaxCardAsset(String(card.id));
  const stereoSpec = stereoAsset ? getParallaxRaritySpec(stereoAsset.rarity) : null;

  const canViewStereo = Boolean(stereoAsset && stereoIds.has(String(card.id)));
  const canViewAlt = canViewStereo || altCopies > 0 || catalogAltUnlocked || Boolean(altCardIds?.has(String(card.id)));
  const canViewNormal = isGM || normalCopies > 0 || catalogUnlocked;
  const altHint = !isGM && !canViewAlt ? tx(artSource(card.id, "alt").hint) : null;
  const stereoHint = stereoAsset && !canViewStereo ? tx(artSource(card.id, "stereo").hint) : null;
  const hasAltAppearance = canViewAlt;

  // Ensure initial variant is strictly an unlocked variant
  const safeInitial =
    initialVariant === "stereo" && canViewStereo
      ? "stereo"
      : initialVariant === "alt" && canViewAlt
      ? "alt"
      : canViewNormal
        ? "normal"
        : canViewAlt
          ? "alt"
          : canViewStereo ? "stereo" : "normal";

  const [variant, setVariant] = useState(safeInitial);
  const [flipped, setFlipped] = useState(false);
  const [comparing, setComparing] = useState(false);
  const compareButton = useRef(null);
  const canCompare = variant === "stereo" && canViewStereo && Boolean(stereoAction(card.id));
  function toggleComparison() {
    playClick();
    setComparing(!comparing);
    requestAnimationFrame(() => compareButton.current?.focus({ preventScroll: true }));
  }
  const [affixBusy, setAffixBusy] = useState(false);
  const [affixError, setAffixError] = useState("");

  const tier = getRarityTier(card);
  const finishLabel = tx(
    variant === "stereo"
      ? (stereoSpec ? stereoBadge(card.id, stereoSpec) : t("立体全幅"))
      : getFinishLabel(card, variant),
  );
  const specialEffect = getSpecialCardEffect(card.id);
  const ownsCard = totalCopies > 0;
  const inBook = Array.isArray(book?.deck) && book.deck.includes(String(card.id));
  const isDeckEligible = isGameDeckCard(card);
  const maxAffixSlots = maxSubAffixSlots(hasAltAppearance);
  const v5AffixState = normalizeCardAffixStateV5(book?.v5Affixes?.[card.id], hasAltAppearance);
  const v5SubAffixes = v5AffixState.unlocked
    .map((a) => describeSubAffix(a))
    .filter(Boolean);
  const livePipeline = useMemo(() => {
    const deck = Array.isArray(book?.deck) ? book.deck.map(String) : [];
    if (deck.length === 0) return null;
    const ownedCount = ownedCardIds instanceof Set
      ? ownedCardIds.size
      : Array.isArray(ownedCardIds)
        ? ownedCardIds.length
        : 0;
    return evaluateBookPipeline({
      deck,
      basePages: book?.baseSlots ?? basePagesFor(ownedCount),
      cardExp: book?.cardExp || {},
      v5Affixes: book?.v5Affixes || {},
      widgets: book?.widgets || {},
      activeOverlays: book?.activeOverlays || [],
      altCardIds,
      cushionTargetId: book?.cushionTargetId || null,
    });
  }, [altCardIds, book, ownedCardIds]);
  const levelInfo = resolveCardLevelDisplay(card.id, book, livePipeline);
  const rawBookExp = Math.max(0, Math.floor(Number(book?.cardExp?.[card.id]) || 0));
  const primarySummary = getPrimaryAffixView(card, {
    exp: levelInfo.isMasterEgg ? (levelInfo.hatched ? Math.max(EGG_HATCH_EXP, rawBookExp) : levelInfo.eggProgress) : rawBookExp,
    hasAltArt: hasAltAppearance,
    hatched: levelInfo.hatched,
    altBoost: book?.altPrimaryBoost,
  });
  const displayDesc = resolveCardDisplayDescription(card);
  const isSpell = card.type === "spell";
  const spellLeft = isSpell && ownsCard ? spellsLeftOf(card.id, spells, totalCopies, book) : null;
  const eventOnly = !ownsCard && isEventOnly(card);

  async function handleToggleAffix(affixId) {
    if (!onUpdateCardAffix || affixBusy || !ownsCard) return;
    setAffixError("");
    const next = toggleEquippedSubAffixV5(v5AffixState, affixId, hasAltAppearance);
    if (!next) return;
    setAffixBusy(true);
    try {
      playClick();
      await onUpdateCardAffix(card.id, next);
    } catch (e) {
      setAffixError(e?.message ? tx(e.message) : t("切换副词条失败，请检查 Book! 容量上限。"));
    } finally {
      setAffixBusy(false);
    }
  }

  async function handleToggleDeck() {
    if (!onToggleBookDeck || affixBusy || !ownsCard || !isDeckEligible) return;
    setAffixError("");
    setAffixBusy(true);
    try {
      playClick();
      await onToggleBookDeck(card.id, !inBook);
    } catch (e) {
      setAffixError(e?.message ? tx(e.message) : t("无法调整 Book! 出战状态。"));
    } finally {
      setAffixBusy(false);
    }
  }

  const affixStatus = inBook
    ? t(editingDraft ? "当前编辑的卡组" : "Book! 中 · 生效")
    : ownsCard
      ? t("未放入 Book!")
      : catalogUnlocked
        ? t("已用完 · 图鉴保留")
        : t("未收藏");
  let growthLine = "";
  if (ownsCard && primarySummary) {
    if (levelInfo.isMasterEgg && !levelInfo.hatched) {
      growthLine = t("孵化进度 {cur}/{need}（破壳后可继续升级至 Lv.{max}）", {
        need: EGG_HATCH_EXP,
        cur: levelInfo.eggProgress,
        max: primarySummary.maxLevel,
      });
    } else if (primarySummary.maxed) {
      growthLine = t("已满级 Lv.{level}/{max} · 重复卡自动折算金币", {
        level: primarySummary.level,
        max: primarySummary.maxLevel,
      });
    } else if (primarySummary.stepNeed != null) {
      const left = Math.max(1, primarySummary.stepNeed - primarySummary.stepCopies);
      growthLine = t("再得 {left} 经验 → Lv.{next}/{max}", {
        left,
        next: primarySummary.level + 1,
        max: primarySummary.maxLevel,
      });
    } else if (primarySummary.nextExp != null) {
      growthLine = t("成长 {exp}/{next}", { exp: primarySummary.exp, next: primarySummary.nextExp });
    }
  }

  // A stale history marker or a direct deep link must never turn a locked
  // stereo request into a normal-card spoiler.  Keep the number-only pocket
  // until one of the durable normal, alt, or stereo unlocks is present.
  if (!canViewNormal && !canViewAlt && !canViewStereo) {
    return (
      <div className={"card-detail detail-" + tier.id + " detail-locked"}>
        <div className="detail-stage">
          <div className="detail-spotlight" aria-hidden="true" />
          <div className="large-card">
            <UnknownCardSlot number={card.number} label={eventOnly ? t("事件限定") : t("尚未解锁")} />
          </div>
        </div>
        <div className="card-notes">
          <div className="series-label"><i /> № {card.number}</div>
          <h3>{t("尚未收录")}</h3>
          <p className="detail-desc">{t("获得对应版本后，就能在这里查看卡面。")}</p>
        </div>
      </div>
    );
  }

  if (comparing && canCompare && !flipped) {
    return (
      <div className="stereo-comparison">
        <StereoComparison card={card} asset={stereoAsset} />
        <button type="button" ref={compareButton} className="gi-btn gi-btn--sea gi-btn--sm" onClick={toggleComparison}>
          {t("返回卡牌详情")}
        </button>
      </div>
    );
  }

  const variantButton = (which) => {
    const isAlt = which === "alt";
    const isStereo = which === "stereo";
    const canView = isStereo ? canViewStereo : isAlt ? canViewAlt : canViewNormal;
    const count = isAlt ? altCopies : normalCopies;
    const label = isStereo
      ? (canViewStereo && stereoAction(card.id) ? t("可动全幅") : t("立体全幅"))
      : isAlt
        ? t("全幅异画")
        : t("通常版");
    return (
      <button
        type="button"
        aria-pressed={variant === which}
        onFocus={() => !isStereo && warmDetail(card, which)}
        onPointerEnter={() => canView && !isStereo && warmDetail(card, which)}
        onPointerDown={() => canView && !isStereo && warmDetail(card, which)}
        disabled={!canView}
        title={canView
          ? t("查看{label}", { label })
          : isStereo ? stereoHint : isAlt ? altHint : t("尚未获得通常版")}
        onClick={() => {
          if (!canView) return;
          playClick();
          setFlipped(false);
          setVariant(which);
        }}
      >
        {!canView ? <BrassPadlockGlyph size={12} /> : isStereo ? <AffixPrismGlyph size={13} /> : isAlt ? <Sparkles size={13} /> : null}
        <span>{label}</span>
        {!isGM && !isStereo && (
          <em className={"sw-count" + (canView ? " has" : "")}>{count > 0 ? `×${count}` : canView ? t("已收录") : t("未获得")}</em>
        )}
        {isStereo && <em className={"sw-count stereo-state" + (canView ? " has" : "")}>{canView ? t("已解锁") : t("未解锁")}</em>}
      </button>
    );
  };

  return (
    <div className={"card-detail detail-" + tier.id + (variant === "stereo" ? " detail-stereo" : variant === "alt" ? " detail-alt" : "")}>
      <div className="detail-stage">
        <div className="detail-spotlight" aria-hidden="true" />
        <div className={"large-card" + (variant === "stereo" ? " is-stereo-card" : "")}>
          {variant === "stereo" && canViewStereo ? (
            <StereoDetailFace key={card.id} card={card} asset={stereoAsset} flipped={flipped} />
          ) : (
            <CardFace
              card={card}
              variant={variant === "stereo" ? "alt" : variant}
              tilt={!flipped}
              flipped={flipped}
              showBuffDetails
              pipeline={livePipeline}
            />
          )}
        </div>

        {/* Version switcher (owned copies live here) + flip */}
        <div className="detail-controls">
          <div className={"switcher detail-switcher" + (stereoAsset ? " has-stereo" : "")} aria-label={t("卡图版本")}>
            {variantButton("normal")}
            {variantButton("alt")}
            {stereoAsset && variantButton("stereo")}
          </div>
          <button
            type="button"
            className={"detail-ctrl-btn" + (flipped ? " active" : "")}
            aria-pressed={flipped}
            onClick={() => {
              playClick();
              setFlipped((f) => !f);
            }}
          >
            <RotateCw size={14} />
            <span>{flipped ? t("正面") : t("卡背")}</span>
          </button>
          {canCompare && (
            <button
              type="button"
              ref={compareButton}
              className="gi-btn gi-btn--sea gi-btn--sm stereo-compare-button"
              disabled={flipped}
              onClick={toggleComparison}
            >
              <AffixPrismGlyph size={15} />{t("同屏对比")}
            </button>
          )}
        </div>
      </div>

      <div className="card-notes">
        <div className="series-label">
          <i /> № {card.number}
          {card.en && card.name !== card.en && <span className="foreign-name">{card.en}</span>}
        </div>
        <h3>{card.name}</h3>

        <div className="pills">
          <span className={"pill-rank " + tier.key}>
            {tier.id === "mythic" && <Crown size={12} />}
            {tx(formatRankLimit(card))}
          </span>
          <span className={"pill-finish " + tier.key + (variant === "alt" ? " is-alt" : variant === "stereo" ? " is-stereo" : "")}>
            <i className="finish-swatch" aria-hidden="true" />
            {finishLabel}
          </span>
          {isSpell ? <CardAttribute tag={{ id: "spell" }} label={tx(typeName[card.type])} /> : <span>{tx(typeName[card.type])}</span>}
          {cardTags.map((tag) => (
            <CardAttribute key={tag.id} tag={tag} label={tx(tag.label)} />
          ))}
          {consumableStock && (
            <span>
              {t("余 {rem}/{max} 次", { rem: consumableStock.remaining, max: consumableStock.max })}
            </span>
          )}
          {eventOnly && <em className="gb-event-chip">{t("事件限定")}</em>}
        </div>

        {(altHint || stereoHint) && (
          <p className="art-source-note">
            {altHint && <span>{t("全幅异画")} · {altHint}</span>}
            {stereoHint && <span>{t("立体全幅")} · {stereoHint}</span>}
          </p>
        )}

        {variant === "stereo" && !flipped && stereoAction(card.id) && (
          <p className="stereo-action-hint">{t("轻点卡面{action}，拖动查看景深。", { action: tx(stereoAction(card.id)) })}</p>
        )}
        <p className="detail-desc">
          <CardKeywords text={displayDesc} flavorCardId={card.id} pipeline={livePipeline} />
        </p>

        {/* What this card does in Book!: primary affix, growth, sub-affixes, deck toggle */}
        {isDeckEligible && primarySummary && (
          <section className={"detail-affix-panel" + (inBook ? " is-in-book" : "")} aria-label={t("Book! 词条")}>
            <div className="dap-head">
              <span className="dap-kicker">
                <BookDeckGlyph size={14} />
                {t("Book! 词条")}
              </span>
              <span className={"dap-status" + (inBook ? " is-in-book" : "")}>{affixStatus}</span>
            </div>

            <div className="dap-primary">
              <div className="dap-title">
                <strong>{tx(primarySummary.name)}</strong>
                {ownsCard && (
                  <b className="dap-level">
                    {levelInfo.isMasterEgg && !levelInfo.hatched
                      ? t("孵化 {cur}/{need}", { cur: levelInfo.eggProgress, need: EGG_HATCH_EXP })
                      : levelInfo.isMasterEgg
                        ? t("觉醒 Lv.{lv}/{max}", { lv: primarySummary.level, max: primarySummary.maxLevel })
                        : `Lv.${primarySummary.level}/${primarySummary.maxLevel}`}
                    {(!levelInfo.isMasterEgg || levelInfo.hatched) && levelInfo.levelBonus > 0 && (
                      <em className="dap-lv-boost" title={t("受出战效果临时提升 +{n} 级", { n: levelInfo.levelBonus })}>
                        +{levelInfo.levelBonus}
                      </em>
                    )}
                  </b>
                )}
              </div>
              <p className="dap-effect">
                <CoinText keywords text={tx(primarySummary.effectLine)} flavorCardId={card.id} pipeline={livePipeline} showBuffDetails={false} />
              </p>
              {ownsCard && (
                <div className="dap-growth">
                  <div className="dap-track" aria-hidden="true">
                    <i style={{ width: `${primarySummary.maxed ? 100 : Math.round(primarySummary.progress * 100)}%` }} />
                  </div>
                  <small>{growthLine}</small>
                </div>
              )}
              <CardGrowthLadder
                cardId={card.id}
                currentLevel={primarySummary.level}
                unhatchedEgg={levelInfo.isMasterEgg && !levelInfo.hatched}
                theme="light"
              />
              {primarySummary.altBoostLabel && <small className="dap-alt-boost"><Sparkles size={12} /> {tx(primarySummary.altBoostLabel)}</small>}
            </div>

            <div className="dap-subs">
              <div className="dap-subs-head">
                <span>{t("副词条")}</span>
                {v5SubAffixes.length > 0 && (
                  <small>
                    {t("已装 {n}/{max}", { n: v5AffixState.equipped.length, max: maxAffixSlots })}
                    {!canViewAlt ? t(" · 异画可多装 1 条") : ""}
                  </small>
                )}
              </div>
              {v5SubAffixes.map((sub) => {
                const isEquipped = v5AffixState.equipped.includes(sub.id);
                const canToggle = ownsCard && onUpdateCardAffix && (v5SubAffixes.length > 1 || !isEquipped);
                return (
                  <SubAffixRow
                    key={sub.id}
                    affix={sub}
                    mode="equip"
                    equipped={isEquipped}
                    canToggle={Boolean(canToggle)}
                    disabled={affixBusy}
                    cardId={card.id}
                    cardName={card.name}
                    onToggle={() => handleToggleAffix(sub.id)}
                  />
                );
              })}
              {v5SubAffixes.length === 0 && (
                <span className="dap-empty">{ownsCard ? t("还没有副词条，拆包时有机会附带。") : t("收藏后可装备副词条。")}</span>
              )}
            </div>

            {affixError && (
              <div className="bdd-error" role="alert">
                <span>{affixError}</span>
              </div>
            )}

            {ownsCard && onToggleBookDeck && (
              <button
                type="button"
                className={"gi-btn gi-btn--sm dap-deck-btn" + (inBook ? " gi-btn--paper" : "")}
                disabled={affixBusy}
                onClick={handleToggleDeck}
              >
                <BookDeckGlyph size={15} />
                <span>{editingDraft ? t(inBook ? "从当前配置取出" : "放入当前配置") : inBook ? t("从 Book! 取出") : t("放入 Book! 生效")}</span>
              </button>
            )}
          </section>
        )}

        {specialEffect && !isDeckEligible && (
          <section
            className={`card-ability-plaque is-${specialEffect.kind} tone-${specialEffect.tone}${ownsCard ? " is-active" : ""}`}
            aria-label={t("特殊功能：{title}", { title: tx(specialEffect.title) })}
          >
            <div className="cap-head">
              <div className="cap-title">
                <SpecialAbilityIcon cardId={card.id} size={16} />
                <span className="cap-kind">{tx(specialEffect.kindLabel)}</span>
                <strong>{tx(specialEffect.title)}</strong>
              </div>
              <span className="cap-status">{ownsCard ? t("已解锁") : tx(specialEffect.modeLabel)}</span>
            </div>
            <p className="cap-desc">
              <CoinText keywords text={tx(specialEffect.summary)} flavorCardId={card.id} pipeline={livePipeline} showBuffDetails={false} />
            </p>
          </section>
        )}

        {/* Spells are one-shot — each copy casts once (in shop or inside a Hunter Duel). */}
        {isSpell && (() => {
          const spellSpec = SPELLS[String(card.id)] || null;
          const phaseLabel =
            spellSpec?.phase === "battle"
              ? t("对决中使用")
              : spellSpec?.phase === "start"
                ? t("发起对决 · 奇遇")
                : t("商店随时可用");
          return (
            <div className="spell-future-panel">
              <div className="spell-future-head">
                <span className="spell-future-tag">
                  <Wand2 size={13} /> {t("一次性咒语")} · {phaseLabel}
                </span>
                {spellLeft != null && (
                  <span className="gi-seal-chip is-angel" aria-label={t("还能发动 {n} 次", { n: spellLeft })}>
                    {t("剩余 ×{n}", { n: spellLeft })}
                  </span>
                )}
              </div>
              {spellSpec?.text && (
                <p className="spell-future-note" style={{ fontWeight: 600, marginBottom: 4 }}>
                  <CoinText keywords text={tx(spellSpec.text)} />
                </p>
              )}
              <p className="spell-future-note">
                {!ownsCard
                  ? t("拆「咒语包」得到它；每张只能发动一次。")
                  : spellLeft === 0
                    ? t("已用完：再抽到这张才能再发动。")
                    : spellSpec?.phase === "battle"
                      ? t("对决专用咒语：进入「猎人对决」后在手牌栏点选施放（商店咒语袋仅作收纳查看），用一次少一张。")
                      : t("在商店「咒语卡」里发动，用一次少一张。")}
              </p>
            </div>
          );
        })()}

        {/* 022 脱拉A梦 coins are claimed exclusively via Book! Workbench (v6) to prevent legacy double-dip */}

        <CardEasterEgg
          card={card}
          owned={owned}
          ownedCardIds={ownedCardIds}
          book={book}
          spells={spells}
          luck={luck}
          dice={dice}
          onLuckUpdated={onLuckUpdated}
          onOpenDice={onOpenDice}
          onTriggerEasterEgg={onTriggerEasterEgg}
          luckVisible={inBook}
        />

        <CardStoryNotes cardId={card.id} progress={storyProgress} onVisitSeries={onVisitSeries} context="detail" />

        {isGM && <p className="archive-note">{t("GM 专用档案卡，不会出现在玩家卡包里。")}</p>}

        {card.source && capabilities.allowExternalLinks && (
          <a rel="noreferrer" target="_blank" className="source-link" href={card.source}>
            {t("Hunter × Hunter Wiki 原作档案 ↗")}
          </a>
        )}
      </div>
    </div>
  );
}

/* ==========================================================================
   CATALOG — compact gallery grid used by the pack pool dialog.
   (The collection binder itself now lives inside Book!, see BookStage.jsx.)
   - Strict zero-spoiler fog-of-war: unowned cards show UnknownCardSlot only,
     never match by name and never by rarity.
   ========================================================================== */

const RANK_FILTERS = [
  { id: "all", label: "全部等级" },
  { id: "mythic", label: "SS 神话" },
  { id: "cosmos", label: "S 传说" },
  { id: "holo", label: "A 史诗" },
  { id: "satin", label: "B/C 精良" },
  { id: "matte", label: "D–H 普通" },
];

const normalize = (x) => String(x ?? "").toLowerCase();

export function Catalog({ cards, owned, ownedCardIds, altCardIds, initialType = "all", onDetail, spells = null, stereoUnlocked = null }) {
  const { t, tx } = useI18n();
  const type = initialType;
  const [q, setQ] = useState("");
  const [rankFilter, setRankFilter] = useState("all");
  const [hoveredKey, setHoveredKey] = useState(null);
  const [lockedToast, setLockedToast] = useState("");
  const [limit, setLimit] = useState(36);
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const toastTimerRef = useRef(0);
  const stereoIds = useMemo(() => normalizeStereoUnlocked(stereoUnlocked), [stereoUnlocked]);

  const searchEntries = useMemo(() => cards
    .filter((card) => card.type !== "gm" && (type === "all" || type === card.type))
    .map((card) => ({
      card,
      discovered: owned.get(card.id + "-normal") > 0 || owned.get(card.id + "-alt") > 0 || stereoIds.has(String(card.id)),
    })), [cards, owned, stereoIds, type]);

  useEffect(() => () => clearTimeout(toastTimerRef.current), []);

  const showLockedHint = useCallback((entry) => {
    playClick();
    clearTimeout(toastTimerRef.current);
    setLockedToast(
      isEventOnly(entry.card)
        ? t("编号 {num} 事件限定：只在冒险事件中出现", { num: entry.card.number })
        : t("编号 {num} 尚未发掘，请前往玛莎多拉魔法商店开启卡包解锁", { num: entry.card.number }),
    );
    toastTimerRef.current = setTimeout(() => setLockedToast(""), 2400);
  }, [t]);

  const entries = useMemo(() => {
    const query = q.toLowerCase().trim();
    const list = [];
    for (const card of cards) {
      if (card.type === "gm") continue;
      if (type !== "all" && card.type !== type) continue;
      const nNorm = owned.get(card.id + "-normal") || 0;
      const nAlt = owned.get(card.id + "-alt") || 0;
      const stereo = isRegisteredStereoCard(card.id) && stereoIds.has(String(card.id));
      const alt = nAlt > 0 || altCardIds?.has(String(card.id));
      const normal = nNorm > 0 || (!alt && !stereo && ownedCardIds?.has(String(card.id)));
      const discovered = normal || alt || stereo;
      if (rankFilter !== "all") {
        if (!discovered) continue;
        if (getRarityTier(card).id !== rankFilter) continue;
      }
      if (query) {
        const haystack = discovered ? [card.searchNames, card.name, card.en, card.number].filter(Boolean).join(" ") : card.number;
        if (!normalize(haystack).includes(query)) continue;
      }
      if (!discovered) {
        list.push({ key: `${card.id}-unknown`, card, discovered: false, variant: "normal", copies: 0 });
      } else {
        if (normal) list.push({ key: `${card.id}-normal`, card, discovered: true, variant: "normal", copies: nNorm });
        if (alt) list.push({ key: `${card.id}-alt`, card, discovered: true, variant: "alt", copies: nAlt });
        if (stereo) list.push({ key: `${card.id}-stereo`, card, discovered: true, variant: "stereo", copies: 0 });
      }
    }
    return list;
  }, [cards, owned, ownedCardIds, altCardIds, q, rankFilter, type, stereoIds]);

  useEffect(() => {
    setLimit(36);
    setHoveredKey(null);
  }, [q, rankFilter]);

  useEffect(() => {
    if (!hoveredKey || navigator.connection?.saveData) return undefined;
    const entry = entries.find((candidate) => candidate.key === hoveredKey && candidate.discovered);
    if (!entry) return undefined;
    const timer = setTimeout(() => warmDetail(entry.card, entry.variant), 110);
    return () => clearTimeout(timer);
  }, [entries, hoveredKey]);

  // Gently prewarm the next slice just ahead of the current limit.
  useEffect(() => {
    if (navigator.connection?.saveData) return undefined;
    const timer = setTimeout(() => {
      for (const entry of entries.slice(limit, limit + 12)) {
        if (entry.discovered && entry.variant !== "stereo") void warmCardPreview(thumbURL(entry.card.id, entry.variant), "low").catch(() => {});
      }
    }, 240);
    return () => clearTimeout(timer);
  }, [entries, limit]);

  const activeFilterCount = (q.trim() ? 1 : 0) + (rankFilter !== "all" ? 1 : 0);
  const activeRankLabel = RANK_FILTERS.find((r) => r.id === rankFilter)?.label || "";
  const mobileFilterParts = [q.trim() ? `“${q.trim()}”` : "", rankFilter !== "all" ? t(activeRankLabel) : ""].filter(Boolean);

  const rankChips = (
    RANK_FILTERS.map((rf) => (
      <button
        key={rf.id}
        type="button"
        className={"rank-chip chip-" + rf.id + (rankFilter === rf.id ? " active" : "")}
        onClick={() => {
          playClick();
          setRankFilter(rf.id);
        }}
      >
        {t(rf.label)}
      </button>
    ))
  );

  return (
    <div className="pool-catalog">
      <div className="pool-body">
        {/* Mobile compact search & filter bar (<= 720px) */}
        <div className="book-mobile-bar">
          <button
            type="button"
            className={"book-mobile-search-trigger" + (activeFilterCount > 0 ? " has-filters" : "")}
            aria-label={t("展开搜索与筛选条件")}
            onClick={() => {
              playClick();
              setFilterModalOpen(true);
            }}
          >
            <Search size={14} className="bms-icon" />
            <span className="bms-text">
              {mobileFilterParts.length > 0 ? mobileFilterParts.join(" · ") : t("搜索与筛选（{n} 卡位）", { n: entries.length })}
            </span>
            <span className="bms-filter-pill">
              <SlidersHorizontal size={12} />
              <span>{t("筛选")}</span>
              {activeFilterCount > 0 && <em className="bms-badge">{activeFilterCount}</em>}
            </span>
          </button>
        </div>

        {/* Desktop inline controls (> 720px) */}
        <div className="book-desktop-controls">
          <div className="book-toolbar">
            <label className="search book-search">
              <Search size={15} />
              <CardSearchField entries={searchEntries} value={q} placeholder={t("搜索已发掘卡名或编号…")} onChange={(e) => setQ(e.target.value)} />
            </label>
          </div>
          <div className="book-rank-bar">
            <div className="rank-pills" role="group" aria-label={t("稀有度筛选")}>
              {rankChips}
            </div>
            <span className="book-count-meta">
              <Layers size={13} /> {t("当前展示 {n} 个卡位", { n: entries.length })}
            </span>
          </div>
        </div>

        {filterModalOpen && (
          <Dialog title={t("搜索与筛选条件")} onClose={() => setFilterModalOpen(false)}>
            <div className="book-filter-sheet">
              <div className="bfs-group">
                <label className="bfs-label" htmlFor="book-modal-q">{t("关键词 / 编号")}</label>
                <div className="search bfs-search">
                  <Search size={15} />
                  <CardSearchField entries={searchEntries} id="book-modal-q" value={q} placeholder={t("搜索已发掘卡名或编号…")} onChange={(e) => setQ(e.target.value)} />
                  {q && (
                    <button type="button" className="bfs-clear-input" aria-label={t("清空关键词")} onClick={() => setQ("")}>
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>
              <div className="bfs-group">
                <span className="bfs-label">{t("稀有度等级")}</span>
                <div className="bfs-chip-row">{rankChips}</div>
              </div>
              <div className="bfs-actions">
                <button
                  type="button"
                  className="secondary bfs-reset"
                  disabled={activeFilterCount === 0}
                  onClick={() => {
                    playClick();
                    setQ("");
                    setRankFilter("all");
                  }}
                >
                  <RotateCcw size={14} />
                  <span>{t("重置条件")}</span>
                </button>
                <button
                  type="button"
                  className="gi-btn gi-btn--sm bfs-apply"
                  onClick={() => {
                    playClick();
                    setFilterModalOpen(false);
                  }}
                >
                  <span>{t("查看 {n} 个卡位", { n: entries.length })}</span>
                </button>
              </div>
            </div>
          </Dialog>
        )}

        {lockedToast && (
          <div className="book-locked-toast" role="status">
            <Lock size={13} />
            <span>{lockedToast}</span>
          </div>
        )}

        {entries.length === 0 ? (
          <div className="empty book-empty">
            <BookOpen />
            <h3>{t("没有符合条件的卡牌")}</h3>
            <p>{t("未发掘的卡牌不会在筛选中泄露；去魔法商店撕开新卡包吧。")}</p>
            {(q || rankFilter !== "all") && (
              <button
                type="button"
                className="gi-btn gi-btn--paper gi-btn--sm"
                onClick={() => {
                  playClick();
                  setQ("");
                  setRankFilter("all");
                }}
              >
                {t("重置全部筛选")}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="gallery-card-grid">
              {entries.slice(0, limit).map((entry) => {
                if (!entry.discovered) {
                  const eventOnly = isEventOnly(entry.card);
                  return (
                    <button key={entry.key} type="button" className="gallery-card-btn is-unknown" onClick={() => showLockedHint(entry)}>
                      <div className="gallery-card-wrap">
                        <UnknownCardSlot number={entry.card.number} label={t("未知")} />
                      </div>
                      <div className="gallery-card-meta">
                        <strong>
                          ？？？
                          {eventOnly && <em className="gb-event-chip">{t("事件限定")}</em>}
                        </strong>
                        <small>№ {entry.card.number}{eventOnly ? "" : t(" · 未发掘")}</small>
                      </div>
                    </button>
                  );
                }
                const isActive = hoveredKey === entry.key;
                const isStereo = entry.variant === "stereo";
                const specialEffect = getSpecialCardEffect(entry.card.id);
                const spellLeft = entry.card.type === "spell" ? spellsLeftOf(entry.card.id, spells, entry.copies, null) : null;
                return (
                  <button
                    key={entry.key}
                    type="button"
                    className={"gallery-card-btn is-owned" + (entry.variant === "alt" ? " has-alt" : "") + (isStereo ? " has-stereo" : "")}
                    onPointerDown={() => warmDetail(entry.card, entry.variant)}
                    onFocus={() => warmDetail(entry.card, entry.variant)}
                    onMouseEnter={() => setHoveredKey(entry.key)}
                    onMouseLeave={() => {
                      if (hoveredKey === entry.key) setHoveredKey(null);
                    }}
                    onClick={() => {
                      playClick();
                      onDetail(entry.card, entry.variant);
                    }}
                  >
                    <div className="gallery-card-wrap">
                      {isStereo
                        ? <StereoThumbnail cardId={entry.card.id} />
                        : <CardFace card={entry.card} variant={entry.variant} lite={!isActive} compact thumbnail />}
                    </div>
                    <div className="gallery-card-meta">
                      <strong>
                        {entry.card.name}
                        {specialEffect && <em className={"pb-special is-" + specialEffect.kind}>{tx(specialEffect.badge)}</em>}
                        {spellLeft != null && (
                          <em className={"pb-special" + (spellLeft > 0 ? " is-active" : "")} title={t("剩余可发动次数")}>
                            {spellLeft > 0 ? `×${spellLeft}` : t("已用完")}
                          </em>
                        )}
                      </strong>
                      <small>
                        № {entry.card.number} · {entry.card.rank}
                        {isStereo ? t(" · 立体全幅") : entry.variant === "alt" ? t(" · 异画") : ""}
                      </small>
                    </div>
                  </button>
                );
              })}
            </div>

            {entries.length > limit && (
              <button
                type="button"
                className="gi-btn gi-btn--paper gi-btn--sm load-more"
                onClick={() => {
                  playClick();
                  setLimit((n) => n + 36);
                }}
              >
                {t("继续展开更多卡位 ({n} 剩余)", { n: entries.length - limit })}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
