import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Crown,
  Grid3X3,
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
import BookCover from "./BookCover";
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
import { AffixLine } from "./AffixLine";
import { ToraemonPocketCardPanel } from "./ToraemonPocket";
import {
  cardMaxAffixSlots,
  describeExclusiveAffix,
  describeUniversalAffix,
  isGameDeckCard,
  normalizeCardAffixEntry,
  toggleEquippedAffix,
} from "../book-engine";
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
import { warmCardPreview } from "../utils/card-previews";
import { formatRankLimit, getFinishLabel, getRarityTier } from "../utils/rarity";
import { playCardFlip, playClick, playHoverTick, playPageTurn } from "../utils/sound";

/* ==========================================================================
   3D COLLECTOR CARD INSPECTOR (CardDetail)
   - Enforces discovery fog-of-war: unowned Full-Art or Normal cannot be spoiled!
   - Spell cards feature a dedicated "Future Casting · Coming Soon" arcane action!
   ========================================================================== */

function warmDetail(card, variant) {
  void warmCardPreview(displayURL(card.id, variant)).catch(() => {});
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
}) {
  const normalCopies = owned.get(card.id + "-normal") || 0;
  const altCopies = owned.get(card.id + "-alt") || 0;
  const totalCopies = normalCopies + altCopies;
  const isGM = card.type === "gm";

  const canViewNormal = isGM || normalCopies > 0;
  const canViewAlt = altCopies > 0;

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
  const [spellNotice, setSpellNotice] = useState(false);
  const [affixBusy, setAffixBusy] = useState(false);
  const [affixError, setAffixError] = useState("");

  const tier = getRarityTier(card);
  const finishLabel = getFinishLabel(card, variant);
  const specialEffect = getSpecialCardEffect(card.id);
  const exclusiveAffix = describeExclusiveAffix(card);
  const ownsCard = totalCopies > 0;
  const inBook = Array.isArray(book?.deck) && book.deck.includes(String(card.id));
  const isDeckEligible = isGameDeckCard(card);
  const maxAffixSlots = cardMaxAffixSlots(canViewAlt);
  const affixEntry = normalizeCardAffixEntry(book?.cardAffixes?.[card.id], canViewAlt);

  async function handleToggleAffix(affixId) {
    if (!onUpdateCardAffix || affixBusy || !ownsCard) return;
    setAffixError("");
    const next = toggleEquippedAffix(affixEntry, affixId, maxAffixSlots);
    if (!next) return;
    setAffixBusy(true);
    try {
      playClick();
      await onUpdateCardAffix(card.id, next);
    } catch (e) {
      setAffixError(e?.message || "切换词条失败，请检查 Book! 容量上限。");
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

  function triggerSpellPreview() {
    playCardFlip(2, false);
    setSpellNotice(true);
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
          {(card.limit != null || card.limitText === "∞") && (
            <span>转换上限 {card.limit ?? card.limitText}</span>
          )}
        </div>

        <p className="detail-desc">{card.description}</p>

        {/* Book! Exclusive + Switchable Universal Affixes Panel */}
        {isDeckEligible && (
          <section className="detail-affix-panel" aria-label="Book! 专属与通用词条">
            <div className="dap-head">
              <div className="dap-title">
                <AffixPrismGlyph size={16} />
                <strong>词条</strong>
              </div>
              <span className={"dap-status" + (inBook ? " is-in-book" : "")}>
                {inBook ? "在 Book! 中 · 生效" : ownsCard ? "放入 Book! 后生效" : "未收藏"}
              </span>
            </div>

            <div className="dap-lines">
              {exclusiveAffix && <AffixLine affix={exclusiveAffix} detail={{ cardName: card.name }} />}
              {affixEntry.unlocked.map((aff) => {
                const info = describeUniversalAffix(aff);
                if (!info) return null;
                const isEquipped = affixEntry.equipped.includes(aff.id);
                const canToggle = ownsCard && onUpdateCardAffix && (affixEntry.unlocked.length > 1 || !isEquipped);
                return (
                  <AffixLine
                    key={aff.id}
                    affix={info}
                    active={isEquipped}
                    onToggle={canToggle ? () => handleToggleAffix(aff.id) : null}
                    toggleHint={`可装 ${maxAffixSlots} 条`}
                    detail={{ cardName: card.name, growthStacks: book?.growth?.[card.id] || 0 }}
                  />
                );
              })}
              {affixEntry.unlocked.length === 0 && (
                <span className="muted dap-empty">{ownsCard ? "再抽到这张卡，会长出随机词条。" : "收藏后才会显露词条。"}</span>
              )}
            </div>
            {affixEntry.unlocked.length > 1 && (
              <small className="dap-hint">
                点词条看详情 · 右侧切换装备 · 可装 {maxAffixSlots} 条{canViewAlt ? "" : "（异画可装 2 条）"}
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

        {/* Requirement #4: Spell Card Future Casting Prompt */}
        {card.type === "spell" && (
          <div className="spell-future-panel">
            <div className="spell-future-head">
              <span className="spell-future-tag">
                <Wand2 size={13} /> 咒语发动 · 敬请期待
              </span>
              <button
                type="button"
                className="spell-cast-btn"
                onClick={triggerSpellPreview}
              >
                <Sparkles size={13} />
                <span>发动咒语（即将开放）</span>
              </button>
            </div>
            <p className="spell-future-note">
              {spellNotice
                ? `✦ 咒语发动系统正在构筑中：未来将支持对好友或集卡书发动「${card.name}」的专属念能力效果，敬请期待！`
                : "咒语卡未来将实装「发动 / 使用」功能（追踪、同行、偷窥、防御等互动玩法），敬请期待。"}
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
   AUTHENTIC TWO-PAGE PHYSICAL GREED ISLAND "BOOK" WITH 3D PAGE-TURN PHYSICS
   - Strict zero-spoiler fog-of-war (unowned slots show UnknownCardSlot only)
   - Canonical order; default displays both Normal + Full-Art if both owned,
     with a top toggle to merge and display only the rarest owned variant!
   - Performance optimized: only the currently hovered pocket runs WebGL foil!
   ========================================================================== */

const BINDER_TABS = [
  { id: "slot", label: "指定口袋", sub: "000–099" },
  { id: "spell", label: "咒语口袋", sub: "1001–1040" },
  { id: "item", label: "自由口袋", sub: "道具" },
  { id: "gm", label: "GM 机密", sub: "档案" },
  { id: "all", label: "全部", sub: "ALL" },
];

const RANK_FILTERS = [
  { id: "all", label: "全部等级" },
  { id: "mythic", label: "SS 神话" },
  { id: "cosmos", label: "S 传说" },
  { id: "holo", label: "A 史诗" },
  { id: "satin", label: "B/C 精良" },
  { id: "matte", label: "D–H 普通" },
];

const SLOTS_PER_PAGE = 4; // 2x2 per page -> 8 generous cards per two-page open spread!
const SLOTS_PER_SPREAD = SLOTS_PER_PAGE * 2;
const FLIP_DURATION_MS = 540;

function PageGrid({
  slots,
  pageNumber,
  sectionLabel,
  side,
  hoveredKey,
  onHoverKey,
  onOpenDetail,
  onUnknownClick,
  pocket = null,
  isStaticLeaf = false,
}) {
  return (
    <div className={"book-page-surface side-" + side}>
      <div className="book-page-running-head">
        <span>{side === "left" ? "GREED ISLAND · BOOK" : sectionLabel}</span>
        <b>P.{String(pageNumber).padStart(2, "0")}</b>
      </div>

      <div className="book-page-grid">
        {slots.map((entry, idx) => {
          if (!entry) {
            return (
              <div key={"blank-" + idx} className="book-pocket is-blank" aria-hidden="true">
                <div className="book-pocket-blank-inner">
                  <span>EMPTY POCKET</span>
                </div>
              </div>
            );
          }

          if (!entry.discovered) {
            return (
              <button
                key={entry.key}
                type="button"
                className="book-pocket is-unknown"
                onClick={() => onUnknownClick?.(entry)}
                aria-label={`编号 ${entry.card.number} 尚未收录`}
              >
                <div className="book-pocket-sleeve">
                  <UnknownCardSlot number={entry.card.number} label="尚未收录" />
                </div>
                <div className="book-pocket-foot">
                  <span className="pocket-num">№ {entry.card.number}</span>
                  <em className="pb-unknown">
                    <Lock size={10} /> 未知
                  </em>
                </div>
              </button>
            );
          }

          const isActive = !isStaticLeaf && hoveredKey === entry.key;
          const tier = getRarityTier(entry.card);
          const specialEffect = getSpecialCardEffect(entry.card.id);

          return (
            <button
              key={entry.key}
              type="button"
              className={[
                "book-pocket",
                "is-owned",
                entry.variant === "alt" ? "is-alt-pocket" : "",
                tier.key,
              ]
                .filter(Boolean)
                .join(" ")}
              onPointerDown={() => !isStaticLeaf && warmDetail(entry.card, entry.variant)}
              onFocus={() => !isStaticLeaf && warmDetail(entry.card, entry.variant)}
              onMouseEnter={() => {
                if (!isStaticLeaf) {
                  onHoverKey?.(entry.key);
                  playHoverTick();
                }
              }}
              onMouseLeave={() => {
                if (!isStaticLeaf && hoveredKey === entry.key) {
                  onHoverKey?.(null);
                }
              }}
              onClick={() => {
                playClick();
                onOpenDetail?.(entry.card, entry.variant);
              }}
            >
              <div className="book-pocket-sleeve">
                <CardFace
                  card={entry.card}
                  variant={entry.variant}
                  tilt={isActive}
                  lite={!isActive}
                  compact
                  thumbnail
                />
                <div className="book-vinyl-glint" aria-hidden="true" />
              </div>

              <div className="book-pocket-foot">
                <span className="pocket-num">№ {entry.card.number}</span>
                <span className="pocket-badges">
                  {specialEffect && (
                    <em
                      className={"pb-special is-" + specialEffect.kind}
                      title={`${specialEffect.kindLabel} · ${specialEffect.title}：${specialEffect.summary}`}
                    >
                      {specialEffect.badge}
                    </em>
                  )}
                  {String(entry.card.id) === STARTER_CARD_ID && pocket?.unlocked && pocket.charges > 0 && (
                    <em className="pb-pocket-ready" title="脱拉A梦腹袋有待领取金币，点击拜访领取">
                      +{pocket.claimableCoins}
                    </em>
                  )}
                  {entry.variant === "alt" && (
                    <em className="pb-alt">
                      <Sparkles size={10} /> 异画
                    </em>
                  )}
                  {entry.mergedBoth && (
                    <em className="pb-both" title="同时拥有通常版与全幅异画">
                      双版
                    </em>
                  )}
                  {entry.card.type === "gm" ? (
                    <em className="pb-gm">GM</em>
                  ) : (
                    <em className="pb-qty">×{entry.copies}</em>
                  )}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="book-page-running-foot">
        <span>{side === "left" ? "← 上一跨页" : "下一跨页 →"}</span>
      </div>
    </div>
  );
}

export function Catalog({
  ready = true,
  cards,
  owned,
  initialType = "all",
  pool = false,
  pocket = null,
  onDetail,
}) {
  const [type, setType] = useState(pool ? initialType : "slot");
  const [bookOpen, setBookOpen] = useState(pool);
  const [q, setQ] = useState("");
  const [scope, setScope] = useState("all"); // all | owned | alt
  const [rankFilter, setRankFilter] = useState("all");
  const [mergeRarest, setMergeRarest] = useState(false); // false = show both normal & full-art if owned; true = merge to rarest!
  const [viewMode, setViewMode] = useState(pool ? "gallery" : "book"); // book | gallery
  const [spreadIdx, setSpreadIdx] = useState(0);
  const [flipState, setFlipState] = useState(null); // { dir: "next"|"prev", from: number, to: number }
  const [hoveredKey, setHoveredKey] = useState(null);
  const [lockedToast, setLockedToast] = useState("");
  const [limit, setLimit] = useState(36);
  const [filterModalOpen, setFilterModalOpen] = useState(false);

  const flipTimerRef = useRef(0);
  const toastTimerRef = useRef(0);
  const swipeStartRef = useRef(null);

  useEffect(() => {
    return () => {
      clearTimeout(flipTimerRef.current);
      clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showLockedHint = useCallback((entry) => {
    playClick();
    clearTimeout(toastTimerRef.current);
    setLockedToast(`编号 ${entry.card.number} 尚未发掘，请前往玛莎多拉魔法商店开启卡包解锁`);
    toastTimerRef.current = setTimeout(() => setLockedToast(""), 2400);
  }, []);

  const normalize = (x) => String(x ?? "").toLowerCase();

  // Stats per binder tab
  const tabStats = useMemo(() => {
    const map = {};
    for (const tab of BINDER_TABS) {
      const subset = tab.id === "all" ? cards : cards.filter((c) => c.type === tab.id);
      const collected = subset.filter(
        (c) => owned.has(c.id + "-normal") || owned.has(c.id + "-alt"),
      ).length;
      map[tab.id] = { total: subset.length, collected };
    }
    return map;
  }, [cards, owned]);

  // Build canonical ordered entries with ZERO spoilers for undiscovered cards/variants!
  const entries = useMemo(() => {
    const query = q.toLowerCase().trim();
    const list = [];

    for (const card of cards) {
      if (type !== "all" && card.type !== type) continue;

      const nNorm = owned.get(card.id + "-normal") || 0;
      const nAlt = owned.get(card.id + "-alt") || 0;
      const isGM = card.type === "gm";
      const discovered = isGM || nNorm > 0 || nAlt > 0;

      // Filter by scope
      if (scope === "owned" && !discovered) continue;
      if (scope === "alt" && nAlt <= 0) continue;

      // Filter by rank: NEVER leak unowned card ranks!
      if (rankFilter !== "all") {
        if (!discovered) continue;
        if (getRarityTier(card).id !== rankFilter) continue;
      }

      // Filter by search query: NEVER match hidden name/en on undiscovered cards!
      if (query) {
        if (discovered) {
          const haystack = [card.searchNames, card.name, card.en, card.number]
            .filter(Boolean)
            .join(" ");
          if (!normalize(haystack).includes(query)) continue;
        } else {
          if (!normalize(card.number).includes(query)) continue;
        }
      }

      if (!discovered) {
        list.push({
          key: `${card.id}-unknown`,
          card,
          discovered: false,
          variant: "normal",
          copies: 0,
        });
        continue;
      }

      if (isGM) {
        list.push({
          key: `${card.id}-gm`,
          card,
          discovered: true,
          variant: "normal",
          copies: 1,
        });
        continue;
      }

      if (scope === "alt") {
        list.push({
          key: `${card.id}-alt`,
          card,
          discovered: true,
          variant: "alt",
          copies: nAlt,
        });
        continue;
      }

      if (nNorm > 0 && nAlt > 0) {
        if (mergeRarest) {
          list.push({
            key: `${card.id}-merged`,
            card,
            discovered: true,
            variant: "alt",
            copies: nNorm + nAlt,
            mergedBoth: true,
          });
        } else {
          list.push({
            key: `${card.id}-normal`,
            card,
            discovered: true,
            variant: "normal",
            copies: nNorm,
          });
          list.push({
            key: `${card.id}-alt`,
            card,
            discovered: true,
            variant: "alt",
            copies: nAlt,
          });
        }
      } else if (nAlt > 0) {
        list.push({
          key: `${card.id}-alt`,
          card,
          discovered: true,
          variant: "alt",
          copies: nAlt,
        });
      } else {
        list.push({
          key: `${card.id}-normal`,
          card,
          discovered: true,
          variant: "normal",
          copies: nNorm,
        });
      }
    }

    return list;
  }, [cards, mergeRarest, owned, q, rankFilter, scope, type]);

  const totalSpreads = Math.max(1, Math.ceil(entries.length / SLOTS_PER_SPREAD));
  const safeSpread = Math.min(spreadIdx, totalSpreads - 1);

  useEffect(() => {
    clearTimeout(flipTimerRef.current);
    setFlipState(null);
    setSpreadIdx(0);
    setLimit(36);
    setHoveredKey(null);
  }, [type, q, scope, rankFilter, mergeRarest, viewMode]);

  const getSpreadPages = useCallback(
    (sIdx) => {
      const base = sIdx * SLOTS_PER_SPREAD;
      const left = Array.from({ length: SLOTS_PER_PAGE }, (_, i) => entries[base + i] || null);
      const right = Array.from(
        { length: SLOTS_PER_PAGE },
        (_, i) => entries[base + SLOTS_PER_PAGE + i] || null,
      );
      return { left, right };
    },
    [entries],
  );

  const turnSpread = useCallback(
    (targetIdx) => {
      const clamped = Math.max(0, Math.min(totalSpreads - 1, targetIdx));
      if (clamped === safeSpread || flipState) return;
      const dir = clamped > safeSpread ? "next" : "prev";
      playPageTurn();
      setHoveredKey(null);

      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (reduced) {
        setSpreadIdx(clamped);
        return;
      }

      setFlipState({ dir, from: safeSpread, to: clamped });
      clearTimeout(flipTimerRef.current);
      flipTimerRef.current = setTimeout(() => {
        setSpreadIdx(clamped);
        setFlipState(null);
      }, FLIP_DURATION_MS);
    },
    [flipState, safeSpread, totalSpreads],
  );

  // Keyboard Left/Right arrows for authentic page turning
  useEffect(() => {
    if (pool || !bookOpen || viewMode !== "book") return;
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") turnSpread(safeSpread + 1);
      if (e.key === "ArrowLeft") turnSpread(safeSpread - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bookOpen, pool, safeSpread, turnSpread, viewMode]);

  useEffect(() => {
    if (!hoveredKey || navigator.connection?.saveData) return;
    const entry = entries.find((candidate) => candidate.key === hoveredKey && candidate.discovered);
    if (!entry) return;
    const timer = setTimeout(() => warmDetail(entry.card, entry.variant), 110);
    return () => clearTimeout(timer);
  }, [entries, hoveredKey]);

  const warmSpread = useCallback(
    (targetSpread, priority = "low") => {
      if (navigator.connection?.saveData) return;
      if (targetSpread < 0 || targetSpread >= totalSpreads) return;
      const base = targetSpread * SLOTS_PER_SPREAD;
      const slice = entries.slice(base, base + SLOTS_PER_SPREAD);
      for (const entry of slice) {
        if (entry.discovered) {
          void warmCardPreview(thumbURL(entry.card.id, entry.variant), priority).catch(() => {});
        }
      }
    },
    [entries, totalSpreads],
  );

  // Preload both NEXT and PREVIOUS spreads around the current spread (and spreads 0 & 1 on cover!)
  useEffect(() => {
    if (pool || navigator.connection?.saveData) return;
    if (viewMode === "book") {
      const timer = setTimeout(() => {
        if (!bookOpen) {
          warmSpread(0, "high");
          warmSpread(1, "low");
          return;
        }
        warmSpread(safeSpread + 1, "low");
        warmSpread(safeSpread - 1, "low");
      }, 120);
      return () => clearTimeout(timer);
    }

    // Gallery mode: gently prewarm the next slice just ahead of the current limit
    const timer = setTimeout(() => {
      const ahead = entries.slice(limit, limit + 12);
      for (const entry of ahead) {
        if (entry.discovered) void warmCardPreview(thumbURL(entry.card.id, entry.variant), "low").catch(() => {});
      }
    }, 240);
    return () => clearTimeout(timer);
  }, [bookOpen, entries, limit, pool, safeSpread, viewMode, warmSpread]);

  // Swipe left/right on the open book to flip pages
  function onBookPointerDown(e) {
    if (!e.isPrimary || e.target?.closest("button")) return;
    swipeStartRef.current = e.clientX;
  }
  function onBookPointerUp(e) {
    if (swipeStartRef.current == null) return;
    const dx = e.clientX - swipeStartRef.current;
    swipeStartRef.current = null;
    if (dx < -60) turnSpread(safeSpread + 1);
    else if (dx > 60) turnSpread(safeSpread - 1);
  }

  // Closed Hardcover Book state
  if (!pool && !bookOpen) {
    const collectible = cards.filter((c) => c.type !== "gm");
    const collectedCount = collectible.filter(
      (c) => owned.has(c.id + "-normal") || owned.has(c.id + "-alt"),
    ).length;
    const altCount = collectible.filter((c) => owned.has(c.id + "-alt")).length;

    return (
      <div className="gi-book-shell gi-book-closed">
        <BookCover
          ready={ready}
          collected={collectedCount}
          total={collectible.length}
          alt={altCount}
          onOpen={() => {
            playPageTurn();
            setBookOpen(true);
          }}
        />
      </div>
    );
  }

  const sectionLabel = BINDER_TABS.find((t) => t.id === type)?.label || "图鉴";

  // Determine static base pages + 3D folding leaf pages during an active page turn
  const currentPages = getSpreadPages(safeSpread);
  const targetPages = flipState ? getSpreadPages(flipState.to) : null;

  const baseLeftSlots =
    flipState?.dir === "prev" ? targetPages.left : currentPages.left;
  const baseLeftNum =
    (flipState?.dir === "prev" ? flipState.to : safeSpread) * 2 + 1;

  const baseRightSlots =
    flipState?.dir === "next" ? targetPages.right : currentPages.right;
  const baseRightNum =
    (flipState?.dir === "next" ? flipState.to : safeSpread) * 2 + 2;

  const leftStackDepth = Math.min(10, Math.max(2, safeSpread * 2 + 2));
  const rightStackDepth = Math.min(10, Math.max(2, (totalSpreads - 1 - safeSpread) * 2 + 2));

  const activeFilterCount =
    (q.trim() ? 1 : 0) +
    (scope !== "all" ? 1 : 0) +
    (rankFilter !== "all" ? 1 : 0) +
    (mergeRarest ? 1 : 0);

  const activeRankLabel = RANK_FILTERS.find((r) => r.id === rankFilter)?.label || "";
  const activeScopeLabel =
    scope === "owned" ? "已发掘" : scope === "alt" ? "仅异画" : "";
  const mobileFilterParts = [
    q.trim() ? `“${q.trim()}”` : "",
    activeScopeLabel,
    rankFilter !== "all" ? activeRankLabel : "",
    mergeRarest && scope !== "alt" ? "合并最稀有" : "",
  ].filter(Boolean);

  const resetAllFilters = () => {
    playClick();
    setQ("");
    setScope("all");
    setRankFilter("all");
    setMergeRarest(false);
  };

  return (
    <div className={pool ? "pool-catalog" : "gi-book-shell"}>
      {/* Protruding Top Leather Book Header + Brass Chapter Tabs */}
      {!pool && (
        <div className="book-top-bar">
          <div className="book-tabs" role="tablist" aria-label="集卡册章节">
            {BINDER_TABS.filter((t) => t.id === "all" || cards.some((c) => c.type === t.id)).map(
              (tab) => {
                const st = tabStats[tab.id] || { total: 0, collected: 0 };
                const active = type === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={"book-tab" + (active ? " active" : "")}
                    onClick={() => {
                      playPageTurn();
                      setType(tab.id);
                    }}
                  >
                    <span className="tab-title">{tab.label}</span>
                    <span className="tab-meta">
                      {tab.id === "gm" ? `${st.total} 档案` : `${st.collected}/${st.total}`}
                    </span>
                  </button>
                );
              },
            )}
          </div>

          <button
            type="button"
            className="gi-book-close-btn"
            onClick={() => {
              playPageTurn();
              setBookOpen(false);
            }}
          >
            <BookOpen size={14} />
            <span className="close-label-long">合上封面</span>
            <span className="close-label-short">合上</span>
          </button>
        </div>
      )}

      {/* Control Strip */}
      <div className={pool ? "pool-body" : "gi-book-desk"}>
        {/* Mobile Compact Single-Line Search & Filter Bar (<= 720px) */}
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
              {mobileFilterParts.length > 0
                ? mobileFilterParts.join(" · ")
                : `搜索与筛选（${entries.length} 卡位）`}
            </span>
            <span className="bms-filter-pill">
              <SlidersHorizontal size={12} />
              <span>筛选</span>
              {activeFilterCount > 0 && <em className="bms-badge">{activeFilterCount}</em>}
            </span>
          </button>

          {!pool && (
            <button
              type="button"
              className="book-mobile-view-btn"
              aria-label={viewMode === "book" ? "切换为平铺总览" : "切换为实体书视图"}
              title={viewMode === "book" ? "切换总览网格" : "切换实体书"}
              onClick={() => {
                playClick();
                setViewMode((v) => (v === "book" ? "gallery" : "book"));
              }}
            >
              {viewMode === "book" ? <Grid3X3 size={16} /> : <BookOpen size={16} />}
            </button>
          )}
        </div>

        {/* Desktop Direct Inline Controls (> 720px) */}
        <div className="book-desktop-controls">
          <div className="book-toolbar">
            <label className="search book-search">
              <Search size={15} />
              <input
                value={q}
                type="search"
                placeholder="搜索已发掘卡名或编号…"
                onChange={(e) => setQ(e.target.value)}
              />
            </label>

            {!pool && (
              <div className="switcher book-scope" aria-label="收藏筛选">
                {[
                  ["all", "全部卡位"],
                  ["owned", "已发掘"],
                  ["alt", "仅异画"],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={scope === id}
                    onClick={() => {
                      playClick();
                      setScope(id);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* Requirement #1: Dual-Variant Display Mode (Show Both vs Merge Rarest) */}
            {!pool && scope !== "alt" && (
              <div className="switcher book-merge" aria-label="同卡版本展示方式">
                <button
                  type="button"
                  aria-pressed={!mergeRarest}
                  title="同时拥有通常与全幅异画时，按顺序并排展示两张"
                  onClick={() => {
                    playClick();
                    setMergeRarest(false);
                  }}
                >
                  <span>双版并展</span>
                </button>
                <button
                  type="button"
                  aria-pressed={mergeRarest}
                  title="合并相同编号卡牌，仅展示已获得的最高稀有度版本"
                  onClick={() => {
                    playClick();
                    setMergeRarest(true);
                  }}
                >
                  <Sparkles size={12} />
                  <span>合并最稀有</span>
                </button>
              </div>
            )}

            {!pool && (
              <div className="switcher book-view-toggle" aria-label="视图切换">
                <button
                  type="button"
                  aria-pressed={viewMode === "book"}
                  title="双页实体书视图"
                  onClick={() => {
                    playClick();
                    setViewMode("book");
                  }}
                >
                  <BookOpen size={14} />
                  <span>实体书</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "gallery"}
                  title="紧凑网格总览"
                  onClick={() => {
                    playClick();
                    setViewMode("gallery");
                  }}
                >
                  <Grid3X3 size={14} />
                  <span>总览</span>
                </button>
              </div>
            )}
          </div>

          {/* Rarity Tier Filter Pills */}
          <div className="book-rank-bar">
            <div className="rank-pills" role="group" aria-label="稀有度筛选">
              {RANK_FILTERS.map((rf) => (
                <button
                  key={rf.id}
                  type="button"
                  className={
                    "rank-chip chip-" + rf.id + (rankFilter === rf.id ? " active" : "")
                  }
                  onClick={() => {
                    playClick();
                    setRankFilter(rf.id);
                  }}
                >
                  {rf.label}
                </button>
              ))}
            </div>
            <span className="book-count-meta">
              <Layers size={13} /> 当前展示 {entries.length} 个卡位
            </span>
          </div>
        </div>

        {/* Mobile Search & Filter Dialog */}
        {filterModalOpen && (
          <Dialog title="搜索与筛选条件" onClose={() => setFilterModalOpen(false)}>
            <div className="book-filter-sheet">
              <div className="bfs-group">
                <label className="bfs-label" htmlFor="book-modal-q">关键词 / 编号</label>
                <div className="search bfs-search">
                  <Search size={15} />
                  <input
                    id="book-modal-q"
                    value={q}
                    type="search"
                    placeholder="搜索已发掘卡名或编号…"
                    onChange={(e) => setQ(e.target.value)}
                  />
                  {q && (
                    <button
                      type="button"
                      className="bfs-clear-input"
                      aria-label="清空关键词"
                      onClick={() => setQ("")}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>

              {!pool && (
                <div className="bfs-group">
                  <span className="bfs-label">收藏范围</span>
                  <div className="bfs-chip-row">
                    {[
                      ["all", "全部卡位"],
                      ["owned", "已发掘"],
                      ["alt", "仅异画"],
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className={"rank-chip" + (scope === id ? " active" : "")}
                        onClick={() => {
                          playClick();
                          setScope(id);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!pool && scope !== "alt" && (
                <div className="bfs-group">
                  <span className="bfs-label">同卡双版展示</span>
                  <div className="bfs-chip-row">
                    <button
                      type="button"
                      className={"rank-chip" + (!mergeRarest ? " active" : "")}
                      onClick={() => {
                        playClick();
                        setMergeRarest(false);
                      }}
                    >
                      双版并展
                    </button>
                    <button
                      type="button"
                      className={"rank-chip" + (mergeRarest ? " active" : "")}
                      onClick={() => {
                        playClick();
                        setMergeRarest(true);
                      }}
                    >
                      <Sparkles size={12} /> 合并最稀有
                    </button>
                  </div>
                </div>
              )}

              <div className="bfs-group">
                <span className="bfs-label">稀有度等级</span>
                <div className="bfs-chip-row">
                  {RANK_FILTERS.map((rf) => (
                    <button
                      key={rf.id}
                      type="button"
                      className={
                        "rank-chip chip-" + rf.id + (rankFilter === rf.id ? " active" : "")
                      }
                      onClick={() => {
                        playClick();
                        setRankFilter(rf.id);
                      }}
                    >
                      {rf.label}
                    </button>
                  ))}
                </div>
              </div>

              {!pool && (
                <div className="bfs-group">
                  <span className="bfs-label">浏览视图</span>
                  <div className="bfs-chip-row">
                    <button
                      type="button"
                      className={"rank-chip" + (viewMode === "book" ? " active" : "")}
                      onClick={() => {
                        playClick();
                        setViewMode("book");
                      }}
                    >
                      <BookOpen size={13} /> 实体书
                    </button>
                    <button
                      type="button"
                      className={"rank-chip" + (viewMode === "gallery" ? " active" : "")}
                      onClick={() => {
                        playClick();
                        setViewMode("gallery");
                      }}
                    >
                      <Grid3X3 size={13} /> 平铺总览
                    </button>
                  </div>
                </div>
              )}

              <div className="bfs-actions">
                <button
                  type="button"
                  className="secondary bfs-reset"
                  disabled={activeFilterCount === 0}
                  onClick={resetAllFilters}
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

        {/* Locked Slot Feedback Toast */}
        {lockedToast && (
          <div className="book-locked-toast" role="status">
            <Lock size={13} />
            <span>{lockedToast}</span>
          </div>
        )}

        {/* EMPTY STATE */}
        {entries.length === 0 ? (
          <div className="empty book-empty">
            <BookOpen />
            <h3>没有符合条件的卡牌口袋</h3>
            <p>未发掘的卡牌不会在筛选中泄露；去魔法商店撕开新卡包吧。</p>
            {(q || rankFilter !== "all" || scope !== "all") && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  playClick();
                  setQ("");
                  setScope("all");
                  setRankFilter("all");
                }}
              >
                重置全部筛选
              </button>
            )}
          </div>
        ) : viewMode === "book" ? (
          /* ================================================================
             PHYSICAL TWO-PAGE OPEN LEATHER BOOK WITH 3D FOLDING PAGE TURN
             ================================================================ */
          <div
            className="physical-book-wrapper"
            onPointerDown={onBookPointerDown}
            onPointerUp={onBookPointerUp}
          >
            <div
              className="physical-book-cover"
              style={{
                "--left-stack": `${leftStackDepth}px`,
                "--right-stack": `${rightStackDepth}px`,
              }}
            >
              {/* Left & Right Thick Stacked Paper Edges */}
              <div className="book-edge-stack edge-left" aria-hidden="true" />
              <div className="book-edge-stack edge-right" aria-hidden="true" />

              {/* Open Two-Page Spread Stage */}
              <div className="book-open-spread">
                {/* Base Left Page */}
                <div className="book-half book-half-left">
                  <PageGrid
                    slots={baseLeftSlots}
                    pageNumber={baseLeftNum}
                    sectionLabel={sectionLabel}
                    side="left"
                    hoveredKey={hoveredKey}
                    onHoverKey={setHoveredKey}
                    onOpenDetail={onDetail}
                    onUnknownClick={showLockedHint}
                    pocket={pocket}
                  />
                  {/* Interactive Dog-Ear Corner for Previous Spread */}
                  {safeSpread > 0 && !flipState && (
                    <button
                      type="button"
                      className="book-corner-curl curl-left"
                      aria-label="翻回上一页"
                      title="翻回上一页 (←)"
                      onPointerEnter={() => warmSpread(safeSpread - 1, "high")}
                      onFocus={() => warmSpread(safeSpread - 1, "high")}
                      onClick={() => turnSpread(safeSpread - 1)}
                    >
                      <ChevronLeft size={14} />
                    </button>
                  )}
                </div>

                {/* Central Recessed Leather Spine Gutter + Brass Binder Rings + Silk Ribbon */}
                <div className="book-center-spine" aria-hidden="true">
                  <div className="book-gutter-shadow" />
                  <div className="book-brass-rings">
                    {[0, 1, 2, 3].map((r) => (
                      <span key={r} className="book-ring-bridge" />
                    ))}
                  </div>
                  <div className="book-silk-ribbon" />
                </div>

                {/* Base Right Page */}
                <div className="book-half book-half-right">
                  <PageGrid
                    slots={baseRightSlots}
                    pageNumber={baseRightNum}
                    sectionLabel={sectionLabel}
                    side="right"
                    hoveredKey={hoveredKey}
                    onHoverKey={setHoveredKey}
                    onOpenDetail={onDetail}
                    onUnknownClick={showLockedHint}
                    pocket={pocket}
                  />
                  {/* Interactive Dog-Ear Corner for Next Spread */}
                  {safeSpread < totalSpreads - 1 && !flipState && (
                    <button
                      type="button"
                      className="book-corner-curl curl-right"
                      aria-label="翻至下一页"
                      title="翻至下一页 (→)"
                      onPointerEnter={() => warmSpread(safeSpread + 1, "high")}
                      onFocus={() => warmSpread(safeSpread + 1, "high")}
                      onClick={() => turnSpread(safeSpread + 1)}
                    >
                      <ChevronRight size={14} />
                    </button>
                  )}
                </div>

                {/* REAL 3D FOLDING PAGE LEAF OVERLAY (mounts strictly during the 540ms turn!) */}
                {flipState && (
                  <div
                    className={"book-turn-leaf dir-" + flipState.dir}
                    aria-hidden="true"
                  >
                    <div className="leaf-face leaf-front">
                      <PageGrid
                        slots={
                          flipState.dir === "next"
                            ? currentPages.right
                            : currentPages.left
                        }
                        pageNumber={
                          flipState.dir === "next"
                            ? flipState.from * 2 + 2
                            : flipState.from * 2 + 1
                        }
                        sectionLabel={sectionLabel}
                        side={flipState.dir === "next" ? "right" : "left"}
                        isStaticLeaf
                      />
                      <div className="leaf-fold-shade" />
                    </div>
                    <div className="leaf-face leaf-back">
                      <PageGrid
                        slots={
                          flipState.dir === "next"
                            ? targetPages.left
                            : targetPages.right
                        }
                        pageNumber={
                          flipState.dir === "next"
                            ? flipState.to * 2 + 1
                            : flipState.to * 2 + 2
                        }
                        sectionLabel={sectionLabel}
                        side={flipState.dir === "next" ? "left" : "right"}
                        isStaticLeaf
                      />
                      <div className="leaf-fold-shade" />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Book Footer Pager */}
            <div className="book-pager">
              <button
                type="button"
                className="pager-btn"
                disabled={safeSpread === 0 || Boolean(flipState)}
                onPointerEnter={() => warmSpread(safeSpread - 1, "high")}
                onFocus={() => warmSpread(safeSpread - 1, "high")}
                onClick={() => turnSpread(safeSpread - 1)}
              >
                <ChevronLeft size={16} />
                <span>上一页</span>
              </button>

              <div className="pager-info">
                <strong>
                  第 {safeSpread * 2 + 1}–{safeSpread * 2 + 2} 页（共 {totalSpreads} 跨页）
                </strong>
                <span>点击书页卷角、左右滑动或按 ← / → 翻页</span>
              </div>

              <button
                type="button"
                className="pager-btn"
                disabled={safeSpread >= totalSpreads - 1 || Boolean(flipState)}
                onPointerEnter={() => warmSpread(safeSpread + 1, "high")}
                onFocus={() => warmSpread(safeSpread + 1, "high")}
                onClick={() => turnSpread(safeSpread + 1)}
              >
                <span>下一页</span>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        ) : (
          /* COMPACT GALLERY GRID (Pool Dialog & Gallery Mode — strictly zero spoilers!) */
          <>
            <div className="gallery-card-grid">
              {entries.slice(0, limit).map((entry) => {
                if (!entry.discovered) {
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      className="gallery-card-btn is-unknown"
                      onClick={() => showLockedHint(entry)}
                    >
                      <div className="gallery-card-wrap">
                        <UnknownCardSlot number={entry.card.number} label="未知" />
                      </div>
                      <div className="gallery-card-meta">
                        <strong>？？？</strong>
                        <small>№ {entry.card.number} · 未发掘</small>
                      </div>
                    </button>
                  );
                }

                const isActive = hoveredKey === entry.key;
                const specialEffect = getSpecialCardEffect(entry.card.id);
                return (
                  <button
                    key={entry.key}
                    type="button"
                    className={
                      "gallery-card-btn is-owned" +
                      (entry.variant === "alt" ? " has-alt" : "")
                    }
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
                      <CardFace
                        card={entry.card}
                        variant={entry.variant}
                        tilt={isActive && !pool}
                        lite={!isActive}
                        compact
                        thumbnail
                      />
                    </div>
                    <div className="gallery-card-meta">
                      <strong>
                        {entry.card.name}
                        {specialEffect && (
                          <em className={"pb-special is-" + specialEffect.kind}>
                            {specialEffect.badge}
                          </em>
                        )}
                      </strong>
                      <small>
                        № {entry.card.number} · {entry.card.rank}
                        {entry.variant === "alt" ? " · 异画" : ""}
                        {!pool && entry.copies > 0 ? ` · ×${entry.copies}` : ""}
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
