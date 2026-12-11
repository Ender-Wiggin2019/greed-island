import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import CardStoryNotes from "./CardStoryNotes";
import CardLanguagePicker from "./CardLanguagePicker";
import CardEasterEgg from "./CardEasterEgg";
import Dialog from "./Dialog";
import {
  AffixPrismGlyph,
  AngelWingGlyph,
  BluePlanetGlyph,
  BookDeckGlyph,
  GreedRingGlyph,
  IcosahedronGlyph,
  PaladinCrestGlyph,
  PassbookGlyph,
  PocketWatchGlyph,
  RainbowPrismGlyph,
  SilverHoundGlyph,
} from "./IslandGlyphs";
import { ToraemonPocketCardPanel } from "./ToraemonPocket";
import { isGameDeckCard } from "../book-engine";
import { resolveCardDisplayDescription } from "../domain/cards-catalog.ts";
import {
  describeSubAffix,
  maxSubAffixSlots,
  normalizeCardAffixStateV5,
  toggleEquippedSubAffixV5,
} from "../domain/sub-affixes.ts";
import { getPrimaryAffixView } from "../domain/widgets-engine.ts";
import { getCardTagDescriptors } from "../domain/card-tags.ts";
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
import { playClick } from "../utils/sound";
import "../styles/greed-book.css"; // .gb-event-chip

/* ==========================================================================
   3D COLLECTOR CARD INSPECTOR (CardDetail)
   - Enforces discovery fog-of-war: unowned Full-Art or Normal cannot be spoiled!
   - Spell cards are one-shot: a 剩余 ×N badge (optional `spells` prop =
     session.adventure.spells, [{ id, count }], castable spells only).
   - Unowned event-reserved cards say 「事件限定」 instead of a pack hint.
   ========================================================================== */

function warmDetail(card, variant) {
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
  luck = 0,
  dice = null,
  onLuckUpdated = null,
  onOpenDice = null,
  pocket = null,
  claimingPocket = false,
  onClaimPocket = null,
  onVisitSeries = null,
  spells = null,
}) {
  const normalCopies = owned.get(card.id + "-normal") || 0;
  const altCopies = owned.get(card.id + "-alt") || 0;
  const totalCopies = normalCopies + altCopies;
  const isGM = card.type === "gm";
  const catalogUnlocked = Array.isArray(book?.catalogUnlocked) && book.catalogUnlocked.includes(String(card.id));
  const catalogAltUnlocked = Array.isArray(book?.catalogAltUnlocked) && book.catalogAltUnlocked.includes(String(card.id));
  const consumableStock = isConsumableCard(String(card.id)) ? book?.consumables?.[card.id] || null : null;
  const cardTags = getCardTagDescriptors(String(card.id));

  const canViewNormal = isGM || normalCopies > 0 || catalogUnlocked;
  const canViewAlt = altCopies > 0 || catalogAltUnlocked;

  // Ensure initial variant is strictly an unlocked variant
  const safeInitial =
    initialVariant === "alt" && canViewAlt
      ? "alt"
      : canViewNormal
        ? "normal"
        : canViewAlt
          ? "alt"
          : "normal";

  const [variant, setVariant] = useState(safeInitial);
  const [flipped, setFlipped] = useState(false);
  const [affixBusy, setAffixBusy] = useState(false);
  const [affixError, setAffixError] = useState("");

  const tier = getRarityTier(card);
  const finishLabel = getFinishLabel(card, variant);
  const specialEffect = getSpecialCardEffect(card.id);
  const ownsCard = totalCopies > 0;
  const inBook = Array.isArray(book?.deck) && book.deck.includes(String(card.id));
  const isDeckEligible = isGameDeckCard(card);
  const maxAffixSlots = maxSubAffixSlots(canViewAlt);
  const v5AffixState = normalizeCardAffixStateV5(book?.v5Affixes?.[card.id], canViewAlt);
  const v5SubAffixes = v5AffixState.unlocked
    .map((a) => describeSubAffix(a))
    .filter(Boolean);
  const primarySummary = getPrimaryAffixView(card, {
    exp: book?.cardExp?.[card.id] || 0,
    hasAltArt: canViewAlt,
  });
  const displayDesc = resolveCardDisplayDescription(card);
  const provenanceDesc = card?.provenance?.description || "official";
  const isSpell = card.type === "spell";
  const spellLeft = isSpell && ownsCard ? spellsLeftOf(card.id, spells, totalCopies, book) : null;
  const eventOnly = !ownsCard && isEventOnly(card);

  async function handleToggleAffix(affixId) {
    if (!onUpdateCardAffix || affixBusy || !ownsCard) return;
    setAffixError("");
    const next = toggleEquippedSubAffixV5(v5AffixState, affixId, canViewAlt);
    if (!next) return;
    setAffixBusy(true);
    try {
      playClick();
      await onUpdateCardAffix(card.id, next);
    } catch (e) {
      setAffixError(e?.message || "切换副词条失败，请检查 Book! 容量上限。");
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
      setAffixError(e?.message || "无法调整 Book! 出战状态。");
    } finally {
      setAffixBusy(false);
    }
  }

  return (
    <div className={"card-detail detail-" + tier.id + (variant === "alt" ? " detail-alt" : "")}>
      <div className="detail-stage">
        <div className="detail-spotlight" aria-hidden="true" />
        <div className="large-card">
          <CardFace
            card={card}
            variant={variant}
            tilt={!flipped}
            flipped={flipped}
          />
        </div>

        {/* Interactive Tactile Inspection Bar (auto-shimmer is innate on high rarities — no toggle button!) */}
        <div className="detail-controls">
          <button
            type="button"
            className={"detail-ctrl-btn" + (flipped ? " active" : "")}
            onClick={() => {
              playClick();
              setFlipped((f) => !f);
            }}
          >
            <RotateCw size={14} />
            <span>{flipped ? "翻回正面" : "查看卡背"}</span>
          </button>
        </div>
      </div>

      <div className="card-notes">
        <div className="series-label">
          <i /> GREED ISLAND · № {card.number}
        </div>
        <h3>{card.name}</h3>
        {card.en && card.name !== card.en && <p className="foreign-name">{card.en}</p>}

        {/* Rarity & Craftsmanship Finish Plaque */}
        <div className={"finish-plaque " + tier.key + (variant === "alt" ? " is-alt" : "")}>
          <span className="finish-swatch" aria-hidden="true" />
          <div>
            <small>{tier.en}{variant === "alt" ? " + FULL ART ETCHED" : ""}</small>
            <strong>{finishLabel}</strong>
          </div>
        </div>

        <div className="pills">
          <span className={"pill-rank " + tier.key}>
            {tier.id === "mythic" && <Crown size={12} />}
            等级 {formatRankLimit(card)}
          </span>
          <span>{typeName[card.type]}</span>
          {cardTags.map((t) => (
            <span key={t.id}>{t.label}</span>
          ))}
          {consumableStock && (
            <span>余 {consumableStock.remaining}/{consumableStock.max} 次</span>
          )}
          {eventOnly && <em className="gb-event-chip">事件限定</em>}
          {(card.limit != null || card.limitText === "∞") && (
            <span>转换上限 {card.limit ?? card.limitText}</span>
          )}
        </div>

        <p className="detail-desc">
          {displayDesc}
          {provenanceDesc !== "official" && (
            <small style={{ display: "block", marginTop: 4, opacity: 0.7 }}>
              {provenanceDesc === "game_authored" ? "· 贪婪之岛游戏补完档案" : "· 贪婪之岛游戏润色档案"}
            </small>
          )}
        </p>

        {/* Unified V5 Same-Name Primary Affix, Growth Progress & Scarce A/S/SS Sub-Affixes */}
        {isDeckEligible && primarySummary && (
          <section className="detail-affix-panel" aria-label="同名主词条与副词条">
            <div className="dap-head">
              <div className="dap-title">
                <BookDeckGlyph size={15} />
                <strong>{primarySummary.name}{ownsCard ? ` · Lv.${primarySummary.level}` : ""}</strong>
              </div>
              <span className={"dap-status" + (inBook ? " is-in-book" : "")}>
                {inBook
                  ? "在 Book! 中 · 生效"
                  : ownsCard
                    ? primarySummary.maxed
                      ? "已满级"
                      : primarySummary.stepNeed != null
                        ? `升阶 ${primarySummary.stepCopies}/${primarySummary.stepNeed} 张`
                        : `累计 ${primarySummary.exp}/${primarySummary.nextExp} 张`
                    : catalogUnlocked
                      ? "已耗尽 · 图鉴保留"
                      : "未收藏"}
              </span>
            </div>

            <p style={{ margin: "0 0 8px", fontSize: 13.5, lineHeight: 1.45, color: "var(--cream)" }}>
              {primarySummary.effectLine}
            </p>

            {ownsCard && (
              <>
                <div className="gi-wtile-track" style={{ marginBottom: 6 }} aria-hidden="true">
                  <div className="gi-wtile-fill" style={{ width: `${Math.round(primarySummary.progress * 100)}%` }} />
                </div>
                <small style={{ display: "block", color: "var(--on-night-2)", marginBottom: 8 }}>
                  重复抽到同名卡按张数升阶（升阶需 1 / 2 / 4 / 8 张；抽中全幅异画直接计作 +6 张）
                  {primarySummary.altBoostLabel ? ` · ${primarySummary.altBoostLabel}` : ""}
                </small>
              </>
            )}

            <div className="dap-lines" style={{ display: "grid", gap: 6 }}>
              {v5SubAffixes.map((sub) => {
                const isEquipped = v5AffixState.equipped.includes(sub.id);
                const canToggle = ownsCard && onUpdateCardAffix && (v5SubAffixes.length > 1 || !isEquipped);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    className={"gi-buff-chip " + (isEquipped ? "is-sun" : "is-night")}
                    style={{
                      justifyContent: "space-between",
                      width: "100%",
                      minHeight: 36,
                      cursor: canToggle ? "pointer" : "default",
                      opacity: isEquipped ? 1 : 0.72,
                    }}
                    disabled={affixBusy || !canToggle}
                    onClick={() => canToggle && handleToggleAffix(sub.id)}
                    title={sub.detail}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <b>{sub.short}</b>
                      <span>{sub.text}</span>
                    </span>
                    <small>{isEquipped ? "已装备" : "点击装备"}</small>
                  </button>
                );
              })}
              {v5SubAffixes.length === 0 && (
                <span className="muted dap-empty">
                  {ownsCard ? "暂无副词条（拆包 28% 概率或异画觉醒 A/S/SS 辅助副词条）" : "收藏后可查看并配置副词条。"}
                </span>
              )}
            </div>
            {v5SubAffixes.length > 1 && (
              <small className="dap-hint">
                点击切换装备 · 可装 {maxAffixSlots} 条{canViewAlt ? "" : "（异画可装 2 条）"}
              </small>
            )}

            {affixError && (
              <div className="bdd-error" role="alert">
                <span>{affixError}</span>
              </div>
            )}

            {ownsCard && (
              <div className="dap-actions">
                <span className="dap-count-pill">
                  累计持有：共 <b>×{totalCopies}</b>（通常 ×{normalCopies} · 异画 ×{altCopies}）
                </span>
                {onToggleBookDeck && (
                  <button
                    type="button"
                    className={(inBook ? "secondary" : "gold-btn") + " dap-deck-btn"}
                    disabled={affixBusy}
                    onClick={handleToggleDeck}
                  >
                    <BookDeckGlyph size={14} />
                    <span>{inBook ? "从 Book! 取出" : "放入 Book!"}</span>
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {specialEffect && !isDeckEligible && (
          <section
            className={`card-ability-plaque is-${specialEffect.kind} tone-${specialEffect.tone}${ownsCard ? " is-active" : ""}`}
            aria-label={`特殊功能：${specialEffect.title}`}
          >
            <div className="cap-head">
              <div className="cap-title">
                <SpecialAbilityIcon cardId={card.id} size={16} />
                <span className="cap-kind">{specialEffect.kindLabel}</span>
                <strong>{specialEffect.title}</strong>
              </div>
              <span className="cap-status">
                {ownsCard ? "已解锁" : specialEffect.modeLabel}
              </span>
            </div>
            <p className="cap-desc">{specialEffect.summary}</p>
          </section>
        )}

        <CardStoryNotes
          cardId={card.id}
          progress={storyProgress}
          onVisitSeries={onVisitSeries}
          context="detail"
        />

        {/* A-22 Toraemon Interactive Belly-Pocket Wealth Claim Panel */}
        {String(card.id) === STARTER_CARD_ID && pocket?.unlocked && (
          <ToraemonPocketCardPanel
            pocket={pocket}
            claiming={claimingPocket}
            onClaim={onClaimPocket}
          />
        )}

        {/* v4: spells are one-shot — each copy casts once from the shop. */}
        {isSpell && (
          <div className="spell-future-panel">
            <div className="spell-future-head">
              <span className="spell-future-tag">
                <Wand2 size={13} /> 一次性咒语
              </span>
              {spellLeft != null && (
                <span className="gi-seal-chip is-angel" aria-label={`还能发动 ${spellLeft} 次`}>
                  剩余 ×{spellLeft}
                </span>
              )}
            </div>
            <p className="spell-future-note">
              {!ownsCard
                ? "拆「咒语包」得到它；每张只能发动一次。"
                : spellLeft === 0
                  ? "已用完：再抽到这张才能再发动。"
                  : "在商店「咒语与旅途」里发动，用一次少一张。"}
            </p>
          </div>
        )}

        {card.type === "gm" && (
          <p className="archive-note">原卡仅印有「RULER ONLY」。此处的图案根据游戏管理权限绘制。</p>
        )}

        {card.referenceImage === null && (
          <p className="archive-note">
            尚无可核对的原卡画面，本图依据已知名称与设定绘制。
          </p>
        )}

        {/* Strict Owned-Only Normal vs Full-Art Switcher */}
        <div className="switcher detail-switcher" aria-label="卡图版本">
          <button
            type="button"
            aria-pressed={variant === "normal"}
            onFocus={() => warmDetail(card, "normal")}
            onPointerEnter={() => canViewNormal && warmDetail(card, "normal")}
            onPointerDown={() => canViewNormal && warmDetail(card, "normal")}
            disabled={!canViewNormal}
            title={canViewNormal ? "查看通常版" : "尚未获得通常版"}
            onClick={() => {
              if (!canViewNormal) return;
              playClick();
              setFlipped(false);
              setVariant("normal");
            }}
          >
            {!canViewNormal && <Lock size={12} />}
            <span>通常版</span>
            {!isGM && (
              <em className={"sw-count" + (normalCopies > 0 ? " has" : "")}>
                {normalCopies > 0 ? `×${normalCopies}` : "未获得"}
              </em>
            )}
          </button>

          <button
            type="button"
            aria-pressed={variant === "alt"}
            onFocus={() => warmDetail(card, "alt")}
            onPointerEnter={() => canViewAlt && warmDetail(card, "alt")}
            onPointerDown={() => canViewAlt && warmDetail(card, "alt")}
            disabled={!canViewAlt}
            title={canViewAlt ? "查看全幅异画版" : "开启卡包获得全幅异画后解锁鉴赏"}
            onClick={() => {
              if (!canViewAlt) return;
              playClick();
              setFlipped(false);
              setVariant("alt");
            }}
          >
            {canViewAlt ? <Sparkles size={14} /> : <Lock size={12} />}
            <span>全幅异画</span>
            {!isGM && (
              <em className={"sw-count" + (altCopies > 0 ? " has" : "")}>
                {altCopies > 0 ? `×${altCopies}` : "未获得"}
              </em>
            )}
          </button>
        </div>

        <CardEasterEgg
          card={card}
          owned={owned}
          ownedCardIds={ownedCardIds}
          luck={luck}
          dice={dice}
          onLuckUpdated={onLuckUpdated}
          onOpenDice={onOpenDice}
        />

        <p className="muted detail-owned-note">
          {isGM
            ? "GM 专用档案卡 · 玩家卡包仅收录指定口袋、咒语与自由口袋卡"
            : `已收集：通常版 ${normalCopies} 张 · 全幅异画 ${altCopies} 张`}
        </p>

        <CardLanguagePicker />

        {card.source && (
          <a
            rel="noreferrer"
            target="_blank"
            className="source-link"
            href={card.source}
          >
            查看 Hunter × Hunter Wiki 档案 ↗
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

export function Catalog({ cards, owned, initialType = "all", onDetail, spells = null }) {
  const type = initialType;
  const [q, setQ] = useState("");
  const [rankFilter, setRankFilter] = useState("all");
  const [hoveredKey, setHoveredKey] = useState(null);
  const [lockedToast, setLockedToast] = useState("");
  const [limit, setLimit] = useState(36);
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const toastTimerRef = useRef(0);

  useEffect(() => () => clearTimeout(toastTimerRef.current), []);

  const showLockedHint = useCallback((entry) => {
    playClick();
    clearTimeout(toastTimerRef.current);
    setLockedToast(
      isEventOnly(entry.card)
        ? `编号 ${entry.card.number} 事件限定：只在冒险事件中出现`
        : `编号 ${entry.card.number} 尚未发掘，请前往玛莎多拉魔法商店开启卡包解锁`,
    );
    toastTimerRef.current = setTimeout(() => setLockedToast(""), 2400);
  }, []);

  const entries = useMemo(() => {
    const query = q.toLowerCase().trim();
    const list = [];
    for (const card of cards) {
      if (card.type === "gm") continue;
      if (type !== "all" && card.type !== type) continue;
      const nNorm = owned.get(card.id + "-normal") || 0;
      const nAlt = owned.get(card.id + "-alt") || 0;
      const discovered = nNorm > 0 || nAlt > 0;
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
      } else if (isGM) {
        list.push({ key: `${card.id}-gm`, card, discovered: true, variant: "normal", copies: 1 });
      } else {
        if (nNorm > 0) list.push({ key: `${card.id}-normal`, card, discovered: true, variant: "normal", copies: nNorm });
        if (nAlt > 0) list.push({ key: `${card.id}-alt`, card, discovered: true, variant: "alt", copies: nAlt });
      }
    }
    return list;
  }, [cards, owned, q, rankFilter, type]);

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
        if (entry.discovered) void warmCardPreview(thumbURL(entry.card.id, entry.variant), "low").catch(() => {});
      }
    }, 240);
    return () => clearTimeout(timer);
  }, [entries, limit]);

  const activeFilterCount = (q.trim() ? 1 : 0) + (rankFilter !== "all" ? 1 : 0);
  const activeRankLabel = RANK_FILTERS.find((r) => r.id === rankFilter)?.label || "";
  const mobileFilterParts = [q.trim() ? `“${q.trim()}”` : "", rankFilter !== "all" ? activeRankLabel : ""].filter(Boolean);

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
        {rf.label}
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
            aria-label="展开搜索与筛选条件"
            onClick={() => {
              playClick();
              setFilterModalOpen(true);
            }}
          >
            <Search size={14} className="bms-icon" />
            <span className="bms-text">
              {mobileFilterParts.length > 0 ? mobileFilterParts.join(" · ") : `搜索与筛选（${entries.length} 卡位）`}
            </span>
            <span className="bms-filter-pill">
              <SlidersHorizontal size={12} />
              <span>筛选</span>
              {activeFilterCount > 0 && <em className="bms-badge">{activeFilterCount}</em>}
            </span>
          </button>
        </div>

        {/* Desktop inline controls (> 720px) */}
        <div className="book-desktop-controls">
          <div className="book-toolbar">
            <label className="search book-search">
              <Search size={15} />
              <input value={q} type="search" placeholder="搜索已发掘卡名或编号…" onChange={(e) => setQ(e.target.value)} />
            </label>
          </div>
          <div className="book-rank-bar">
            <div className="rank-pills" role="group" aria-label="稀有度筛选">
              {rankChips}
            </div>
            <span className="book-count-meta">
              <Layers size={13} /> 当前展示 {entries.length} 个卡位
            </span>
          </div>
        </div>

        {filterModalOpen && (
          <Dialog title="搜索与筛选条件" onClose={() => setFilterModalOpen(false)}>
            <div className="book-filter-sheet">
              <div className="bfs-group">
                <label className="bfs-label" htmlFor="book-modal-q">关键词 / 编号</label>
                <div className="search bfs-search">
                  <Search size={15} />
                  <input id="book-modal-q" value={q} type="search" placeholder="搜索已发掘卡名或编号…" onChange={(e) => setQ(e.target.value)} />
                  {q && (
                    <button type="button" className="bfs-clear-input" aria-label="清空关键词" onClick={() => setQ("")}>
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>
              <div className="bfs-group">
                <span className="bfs-label">稀有度等级</span>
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
                  <span>重置条件</span>
                </button>
                <button
                  type="button"
                  className="gold-btn bfs-apply"
                  onClick={() => {
                    playClick();
                    setFilterModalOpen(false);
                  }}
                >
                  <span>查看 {entries.length} 个卡位</span>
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
            <h3>没有符合条件的卡牌</h3>
            <p>未发掘的卡牌不会在筛选中泄露；去魔法商店撕开新卡包吧。</p>
            {(q || rankFilter !== "all") && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  playClick();
                  setQ("");
                  setRankFilter("all");
                }}
              >
                重置全部筛选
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
                        <UnknownCardSlot number={entry.card.number} label="未知" />
                      </div>
                      <div className="gallery-card-meta">
                        <strong>
                          ？？？
                          {eventOnly && <em className="gb-event-chip">事件限定</em>}
                        </strong>
                        <small>№ {entry.card.number}{eventOnly ? "" : " · 未发掘"}</small>
                      </div>
                    </button>
                  );
                }
                const isActive = hoveredKey === entry.key;
                const specialEffect = getSpecialCardEffect(entry.card.id);
                const spellLeft = entry.card.type === "spell" ? spellsLeftOf(entry.card.id, spells, entry.copies, null) : null;
                return (
                  <button
                    key={entry.key}
                    type="button"
                    className={"gallery-card-btn is-owned" + (entry.variant === "alt" ? " has-alt" : "")}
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
                      <CardFace card={entry.card} variant={entry.variant} lite={!isActive} compact thumbnail />
                    </div>
                    <div className="gallery-card-meta">
                      <strong>
                        {entry.card.name}
                        {specialEffect && <em className={"pb-special is-" + specialEffect.kind}>{specialEffect.badge}</em>}
                        {spellLeft != null && (
                          <em className={"pb-special" + (spellLeft > 0 ? " is-active" : "")} title="剩余可发动次数">
                            {spellLeft > 0 ? `×${spellLeft}` : "已用完"}
                          </em>
                        )}
                      </strong>
                      <small>
                        № {entry.card.number} · {entry.card.rank}
                        {entry.variant === "alt" ? " · 异画" : ""}
                      </small>
                    </div>
                  </button>
                );
              })}
            </div>

            {entries.length > limit && (
              <button
                type="button"
                className="secondary load-more"
                onClick={() => {
                  playClick();
                  setLimit((n) => n + 36);
                }}
              >
                继续展开更多卡位 ({entries.length - limit} 剩余)
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
