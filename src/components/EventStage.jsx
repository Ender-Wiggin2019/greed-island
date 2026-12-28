import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronRight, Info, X } from "lucide-react";
import { Coin, Coins } from "./Coin";
import { CoinText } from "./CoinText";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-event-rewards.js";
import CardPickerGrid from "./CardPickerGrid.tsx";
import BubbleBalloonGame from "./BubbleBalloonGame.jsx";
import { SubAffixCodex } from "./SubAffixUI";
import { SUB_AFFIX_DEFS, describeSubAffix, upgradeSubAffixRank } from "../domain/sub-affixes.ts";
import { acquireScrollLock } from "../utils/scroll-lock";
import {
  AdvCardBackGlyph,
  AdvTicketGlyph,
  AffixGlyphV4,
  AffixPrismGlyph,
  AngelWingGlyph,
  FairyCrownGlyph,
  GreedRingGlyph,
  GrowthSproutGlyph,
  HourglassGlyph,
  IcosahedronGlyph,
  IntentGlyph,
  IslandMapGlyph,
  JourneyCompassGlyph,
  MasterEggGlyph,
  PackSealGlyph,
  RainbowPrismGlyph,
  RelicGlyph,
  StreakFlameGlyph,
} from "./IslandGlyphs";
import { ARENA_SITE } from "../domain/arena-encounters.js";
import { canyon, portraits, portraitStyle, portraitFor, stadium } from "../../experiments/nen-arena/art.js";
import biskyEncounter from "../../experiments/nen-arena/art/bisky-encounter.webp";
import { displayURL, series, thumbURL } from "../game";
import { assetUrl } from "../../shared/pwa/assets.js";
import { SPELLS } from "../spell-engine";
import { prefersReducedMotion } from "../utils/coin-fx";
import {
  playAffixLine,
  playBubbleMistake,
  playClick,
  playGainMaterialize,
  playLockedTap,
  playPageTurn,
} from "../utils/sound";
import "../styles/adventure.css";
import "../styles/adventure-event.css";

function anchorPointOf(el) {
  if (!el || typeof el.getBoundingClientRect !== "function") return null;
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 || r.height > 0)) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/* ============================================================================
 * 岛屿奇遇弹窗 · EventStage (v7 Progressive-Disclosure Story & Decisions)
 *
 * Centered Island Pop modal popup:
 *   TOP    Reused card artwork banner (normal 4:3 or 3-layer parallax for
 *          legendary shrines), mood-graded vignette, tier sticker, live purse,
 *          scene card badge, atmospheric subtitle + title + concise story.
 *   BOTTOM Pure in-world decision options (zero outcome spoilers, zero hidden-
 *          option labels; shows only literal upfront costs or scanned Step-2
 *          affixes) -> smooth in-modal Target Card Picker showing current card
 *          state only -> dramatic Outcome Showcase that self-explains what
 *          happened and unveils all rewards.
 * ========================================================================== */

const KIND_LABEL = {
  reserved: "原作剧情",
  daily: "岛屿奇遇",
  gamble: "命运赌局",
  ambush: "意外遭遇",
  story: "主线篇章",
};

const TIER_GLYPH = {
  legendary: (s) => <AngelWingGlyph size={s} />,
  rare: (s) => <AffixPrismGlyph size={s} />,
  twist: (s) => <IntentGlyph kind="break" size={s} />,
  story: (s) => <GreedRingGlyph size={s} />,
  common: (s) => <JourneyCompassGlyph size={s} />,
};

const KIND_GLYPH = {
  reserved: (s) => <GreedRingGlyph size={s} />,
  daily: (s) => <JourneyCompassGlyph size={s} />,
  gamble: (s) => <IcosahedronGlyph size={s} />,
  ambush: (s) => <IntentGlyph kind="break" size={s} />,
  story: (s) => <GreedRingGlyph size={s} />,
};

function packTitle(packId) {
  return series[packId]?.title || "卡包";
}

function cardName(byId, id) {
  return byId?.get?.(String(id))?.name || SPELLS[String(id)]?.name || String(id);
}

const AFFIX_ID_BY_NAME = Object.freeze(
  Object.fromEntries(Object.values(SUB_AFFIX_DEFS).map((def) => [def.name, def.id])),
);
const INLINE_AFFIX_RE = /(?:【|「)(扩容|增幅|迅捷|丰饶|悟性|旅运|吉兆)(?:\s*(SS|S|A))?(?:】|」)/g;

/** Highlighted clickable sub-affix badge that opens SubAffixCodex with full A/S/SS explanation. */
function AffixHighlightChip({ affix, cardName: cardLabel = "", showEffect = false, compact = false, onInspect }) {
  if (!affix) return null;
  const desc = affix.detail ? affix : describeSubAffix(affix);
  if (!desc) return null;
  return (
    <button
      type="button"
      className={
        "evm-affix-chip rank-" +
        desc.rank +
        (compact ? " is-compact" : "") +
        (showEffect ? " has-effect" : "")
      }
      title={`${desc.name} ${desc.rank}：${desc.detail}（点击查看完整词条说明）`}
      aria-label={`查看词条「${desc.name} ${desc.rank}」详解：${desc.detail}`}
      onClick={(e) => {
        e.stopPropagation();
        playClick();
        onInspect?.(desc, cardLabel || undefined);
      }}
    >
      <span className={"evm-affix-chip-badge rank-" + desc.rank}>
        <AffixGlyphV4 id={desc.id} size={compact ? 11 : 13} />
        <b>{desc.name} {desc.rank}</b>
      </span>
      {showEffect && <span className="evm-affix-chip-effect">{desc.text}</span>}
      <Info size={compact ? 11 : 13} className="evm-affix-chip-info" aria-hidden="true" />
    </button>
  );
}

/** Renders story / outcome prose with bracketed sub-affix names highlighted and clickable for explanation. */
function AffixInlineText({ text, onInspect }) {
  const src = String(text || "");
  if (!src) return null;
  const nodes = [];
  let last = 0;
  INLINE_AFFIX_RE.lastIndex = 0;
  let match;
  while ((match = INLINE_AFFIX_RE.exec(src)) !== null) {
    if (match.index > last) {
      nodes.push(<CoinText key={`t${last}`} text={src.slice(last, match.index)} />);
    }
    const name = match[1];
    const rank = match[2] || "S";
    const id = AFFIX_ID_BY_NAME[name];
    const desc = id ? describeSubAffix({ id, rank }) : null;
    if (desc && onInspect) {
      nodes.push(
        <button
          key={`a${match.index}`}
          type="button"
          className={"evm-inline-affix rank-" + desc.rank}
          title={`${desc.name} ${desc.rank}：${desc.detail}（点击查看完整词条说明）`}
          onClick={(e) => {
            e.stopPropagation();
            playClick();
            onInspect(desc);
          }}
        >
          <AffixGlyphV4 id={desc.id} size={12} />
          <b>{match[2] ? `${desc.name} ${desc.rank}` : desc.name}</b>
        </button>,
      );
    } else {
      nodes.push(<CoinText key={`r${match.index}`} text={match[0]} />);
    }
    last = match.index + match[0].length;
  }
  if (last < src.length) {
    nodes.push(<CoinText key={`t${last}`} text={src.slice(last)} />);
  }
  return <>{nodes}</>;
}

function Thumb({ id, variant = "normal", className = "" }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [id, variant]);
  return (
    <span className={"adv-art " + className}>
      {!failed && (
        <img
          src={thumbURL(id, variant)}
          alt=""
          loading="lazy"
          draggable="false"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

// The response follows the choice ID, even if the choices are reordered.
const biskyReactions = { greet: 1, ambush: 2, run: 3 };
const visitorPoses = {
  hisoka: { enter: "fan", reply_0: "thread", reply_1: "coin", reply_2: "coin" },
  chrollo: { enter: "close", reply_0: "turn", reply_1: "open" },
  genthru: { enter: "offer", reply_0: "spark", reply_1: "adjust", reply_2: "spark" },
};
function visitorStyle(id, ended, choiceId) {
  if (id === "bisky") return portraitStyle(biskyEncounter, ended ? biskyReactions[choiceId] ?? 1 : 0, 2);
  if (!portraits[id]) return;
  return portraitFor(id, ended ? 0 : 6, visitorPoses[id]?.[ended ? choiceId : "enter"]).style;
}

/* Top Hero Banner reusing existing crisp 4:3 card artwork (no parallax on events). */
function HeroArtBanner({
  portraitId,
  choiceId,
  cardId,
  heroArtAsset,
  sceneLabel,
  card,
  mood,
  tier,
  tierLabel,
  step,
  steps,
  coins,
  purseDelta,
  heroPulse,
  phase,
  ended,
  closeRef,
  onClose,
}) {
  const { tx } = useI18n();
  const [artFailed, setArtFailed] = useState(false);

  useEffect(() => {
    setArtFailed(false);
  }, [cardId, heroArtAsset]);

  const portrait = visitorStyle(portraitId, ended, choiceId);
  const backdrop = ["hisoka", "chrollo", "forger", "boss"].includes(portraitId) ? stadium : canyon;
  const heroSrc = portrait ? backdrop : heroArtAsset ? assetUrl(heroArtAsset) : cardId ? displayURL(cardId, "normal") : "";
  const showNormalArt = Boolean(heroSrc && !artFailed);
  const TierIcon = TIER_GLYPH[tier] || KIND_GLYPH[tier] || TIER_GLYPH.common;
  const lockedClose = phase === "committing" || phase === "resolving";

  return (
    <div
      className={
        "evm-hero is-mood-" +
        (mood || "gold") +
        (tier === "legendary" ? " is-legendary" : "") +
        (heroPulse ? ` is-pulse-${heroPulse}` : "")
      }
    >
      {showNormalArt ? (
        <img
          className="evm-hero-img"
          src={heroSrc}
          alt={sceneLabel || card?.name || ""}
          draggable="false"
          onError={() => setArtFailed(true)}
        />
      ) : (
        <div className="evm-hero-pattern" aria-hidden="true">
          <span className="evm-hero-medallion">{TierIcon(52)}</span>
        </div>
      )}

      <div className="evm-hero-scrim" aria-hidden="true" />
      <div className="evm-hero-sunburst" aria-hidden="true" />
      {portrait && (
        <div key={choiceId || portraitId} className="evm-visitor" aria-hidden="true" data-visitor={portraitId}>
          <span style={portrait} />
        </div>
      )}
      <div className="evm-hero-flash" aria-hidden="true" />

      {/* Top HUD bar inside banner */}
      <header className="evm-hud">
        <div className="evm-hud-left">
          <span className={"evm-tier-badge is-tier-" + (tier || "common")}>
            {TierIcon(14)}
            <span>{tx(tierLabel)}</span>
          </span>
          {step > 1 && steps > 1 && (
            <ol className="evm-steps" aria-label={`第 ${step} / ${steps} 幕`}>
              {Array.from({ length: steps }, (_, i) => (
                <li
                  key={i}
                  className={i < step - 1 ? "is-past" : i === step - 1 ? "is-now" : ""}
                />
              ))}
            </ol>
          )}
        </div>

        <div className="evm-hud-right">
          {coins != null && (
            <span className="evm-purse-wrap">
              <span className="evm-purse" data-coin-target="pulse" aria-label={`当前金币 ${coins}`}>
                <Coin size="xs" />
                <b>{Number(coins).toLocaleString("zh-CN")}</b>
              </span>
              {purseDelta && (
                <span
                  key={purseDelta.id}
                  className={"evm-purse-pop" + (purseDelta.amount < 0 ? " is-minus" : "")}
                  aria-hidden="true"
                >
                  {purseDelta.amount > 0 ? `+${purseDelta.amount}` : `−${Math.abs(purseDelta.amount)}`}
                </span>
              )}
            </span>
          )}
          <button
            ref={closeRef}
            type="button"
            className="evm-close"
            disabled={lockedClose}
            onClick={() => {
              playClick();
              onClose?.();
            }}
            aria-label={ended ? "关闭" : "暂离（可在旅途条继续）"}
            title={ended ? "关闭" : "暂离（稍后可从旅途条继续）"}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Bottom scene card badge pinned onto the card art */}
      <div className="evm-hero-foot">
        {sceneLabel ? (
          <span className="evm-scene-tag">
            <span>{tx(sceneLabel)}</span>
          </span>
        ) : card ? (
          <span className="evm-scene-tag">
            <i>№ {card.number || card.id}</i>
            <span>{card.name}</span>
          </span>
        ) : null}
      </div>
    </div>
  );
}

/* Compact upfront-cost pill (ONLY literal costs paid right now: coins, spell, spare duplicates). */
function UpfrontCostPill({ tag, byId }) {
  switch (tag.kind) {
    case "coins":
      if (!(Number(tag.amount) > 0)) return null;
      return (
        <span className="evm-cost-pill">
          <Coin size="xs" />
          <b>−{Number(tag.amount).toLocaleString("zh-CN")}</b>
        </span>
      );
    case "spell":
      if (!tag.spellId) return null;
      return (
        <span className="evm-cost-pill has-thumb">
          <Thumb id={tag.spellId} />
          <span>消耗「{SPELLS[tag.spellId]?.name || cardName(byId, tag.spellId)}」</span>
        </span>
      );
    case "dupCost":
      return (
        <span className="evm-cost-pill">
          <AdvCardBackGlyph size={12} />
          <span>{tag.label || `多余重复卡 ×${tag.amount || 1}`}</span>
        </span>
      );
    default:
      return null;
  }
}

function ChoiceCard({ choice, index, byId, disabled, picked, receded, onPick, onInspectAffix }) {
  const upfrontCosts = (Array.isArray(choice.costs) ? choice.costs : []).filter(
    (t) =>
      t &&
      !t.penalty &&
      (t.kind === "coins" || t.kind === "spell" || t.kind === "dupCost") &&
      (t.kind !== "coins" || Number(t.amount) > 0),
  );
  const enabled = choice.enabled !== false && !choice.disabled;
  const reason = choice.reason || choice.disabledReason || null;
  const disclosed = choice.disclosedAffix || null;

  if (disclosed) {
    return (
      <li
        className={"evm-choice-item" + (picked ? " is-picked" : "") + (receded ? " is-receded" : "")}
        style={{ "--i": index }}
      >
        <div
          className={[
            "evm-choice-shell",
            !enabled ? "is-locked" : "",
            picked ? "is-picked" : "",
            receded ? "is-receded" : "",
            `is-disclosed rank-${disclosed.rank}`,
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <button
            type="button"
            className="evm-choice-main"
            disabled={disabled || !enabled}
            onClick={(e) => onPick(choice, e.currentTarget)}
            aria-describedby={!enabled && reason ? `evm-reason-${choice.id}` : undefined}
          >
            <span className="evm-choice-head">
              <span className={"evm-choice-key" + (picked ? " is-picked" : "")} aria-hidden="true">
                {picked ? <Check size={15} strokeWidth={3} /> : index + 1}
              </span>
              <span className="evm-choice-titles">
                <b className="evm-choice-label">
                  <CoinText text={choice.label || ""} />
                </b>
                <span className="evm-choice-sub">
                  <CoinText text={choice.sublabel || disclosed.detail || disclosed.text || ""} />
                </span>
              </span>

              {(upfrontCosts.length > 0 || choice.recommended) && (
                <span className={"evm-choice-trail" + (upfrontCosts.length > 0 ? " has-costs" : "")}>
                  {upfrontCosts.map((t, i) => (
                    <UpfrontCostPill key={`c${i}`} tag={t} byId={byId} />
                  ))}
                  {choice.recommended && (
                    <span
                      className="evm-scale-hint"
                      title="黄金天秤微微倾斜"
                      aria-label="黄金天秤微微倾斜"
                    >
                      <FairyCrownGlyph size={14} />
                    </span>
                  )}
                </span>
              )}
            </span>

            {!enabled && reason && (
              <span className="evm-choice-foot">
                <span className="evm-reason" id={`evm-reason-${choice.id}`}>
                  <PackSealGlyph size={13} />
                  <CoinText text={reason} />
                </span>
              </span>
            )}
          </button>

          <div className="evm-choice-affix-bar">
            <AffixHighlightChip
              affix={disclosed}
              showEffect
              compact
              onInspect={onInspectAffix}
            />
            <span className="evm-choice-affix-tip">点击词条查看品阶与详解</span>
          </div>
        </div>
      </li>
    );
  }

  return (
    <li className={"evm-choice-item" + (picked ? " is-picked" : "") + (receded ? " is-receded" : "")} style={{ "--i": index }}>
      <button
        type="button"
        className={[
          "evm-choice",
          !enabled ? "is-locked" : "",
          picked ? "is-picked" : "",
          receded ? "is-receded" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        disabled={disabled || !enabled}
        onClick={(e) => onPick(choice, e.currentTarget)}
        aria-describedby={!enabled && reason ? `evm-reason-${choice.id}` : undefined}
      >
        <span className="evm-choice-head">
          <span className={"evm-choice-key" + (picked ? " is-picked" : "")} aria-hidden="true">
            {picked ? <Check size={15} strokeWidth={3} /> : index + 1}
          </span>
          <span className="evm-choice-titles">
            <b className="evm-choice-label">
              <CoinText text={choice.label || ""} />
            </b>
            {choice.sublabel && (
              <span className="evm-choice-sub"><CoinText text={choice.sublabel} /></span>
            )}
          </span>

          {(upfrontCosts.length > 0 || choice.recommended) && (
            <span className={"evm-choice-trail" + (upfrontCosts.length > 0 ? " has-costs" : "")}>
              {upfrontCosts.map((t, i) => (
                <UpfrontCostPill key={`c${i}`} tag={t} byId={byId} />
              ))}
              {choice.recommended && (
                <span
                  className="evm-scale-hint"
                  title="黄金天秤微微倾斜"
                  aria-label="黄金天秤微微倾斜"
                >
                  <FairyCrownGlyph size={14} />
                </span>
              )}
            </span>
          )}
        </span>

        {!enabled && reason && (
          <span className="evm-choice-foot">
            <span className="evm-reason" id={`evm-reason-${choice.id}`}>
              <PackSealGlyph size={13} />
              <CoinText text={reason} />
            </span>
          </span>
        )}
      </button>
    </li>
  );
}

/* Smooth in-modal Target Card Picker for affix grant / upgrade / EXP / alt-art choices. */
function TargetPickerPanel({ choice, selectedId, busy, onSelect, onBack, onConfirm, onInspectAffix }) {
  const { t, tx } = useI18n();
  const candidates = Array.isArray(choice?.targetCandidates) ? choice.targetCandidates : [];
  const chosen = candidates.find((c) => c.cardId === selectedId) || null;
  const pickerItems = useMemo(
    () =>
      candidates.map((c) => ({
        cardId: String(c.cardId),
        name: c.name,
        rank: c.rank,
        hasAltArt: Boolean(c.hasAlt),
        badge: c.inDeck ? t("出战") : undefined,
        badgeTone: c.inDeck ? "sun" : undefined,
        meta: choice.targetMode === "damaged_consumable" || !c.maxLevel
          ? c.hint
          : [`Lv.${c.level}/${c.maxLevel}`, c.hasAlt && t("全幅")].filter(Boolean).join(" · "),
        subAffixes: Array.isArray(c.affixes) ? c.affixes : undefined,
      })),
    [candidates, choice.targetMode, t],
  );
  const disclosed = choice?.disclosedAffix || null;
  const isUpgradePick = choice?.targetMode === "upgradable_affix" && Boolean(chosen?.upgradableAffix);
  const upgradedNextDesc = useMemo(() => {
    if (!isUpgradePick || !chosen?.upgradableAffix) return null;
    const nextRank = upgradeSubAffixRank(chosen.upgradableAffix.rank, 1);
    return describeSubAffix({ id: chosen.upgradableAffix.id, rank: nextRank });
  }, [chosen?.upgradableAffix, isUpgradePick]);

  return (
    <div className="evm-picker">
      <div className="evm-picker-head">
        <button
          type="button"
          className="evm-picker-back"
          disabled={busy}
          onClick={() => {
            playClick();
            onBack();
          }}
        >
          <ArrowLeft size={15} aria-hidden="true" />
          <span>返回重选</span>
        </button>
        <div className="evm-picker-titles">
          <span className="evm-picker-eyebrow">{tx(choice.targetPrompt || "选择目标卡牌")}</span>
          <b className="evm-picker-choice">
            <AffixInlineText text={choice.label} onInspect={onInspectAffix} />
            <span className="evm-picker-total"> · {t("{count} 张卡", { count: candidates.length })}</span>
          </b>
        </div>
      </div>

      {disclosed && (
        <div className="evm-picker-disclosed">
          <span className="evm-picker-inspect-kicker">即将铭刻词条（点词条看详解）</span>
          <div className="evm-picker-inspect-row">
            <AffixHighlightChip affix={disclosed} showEffect onInspect={onInspectAffix} />
          </div>
        </div>
      )}

      <div className="evm-picker-grid">
        <CardPickerGrid
          items={pickerItems}
          selectedId={chosen?.cardId || null}
          onSelectionHidden={() => onSelect(null)}
          selectTone="sun"
          compact
          searchThreshold={8}
          ariaLabel={tx(choice.targetPrompt || "选择目标卡牌")}
          disabled={busy}
          onSelect={(cardId) => {
            if (!busy) onSelect(cardId);
          }}
        />
      </div>

      {chosen && (isUpgradePick || (chosen.affixes && chosen.affixes.length > 0)) && (
        <div className="evm-picker-inspect" aria-live="polite">
          {isUpgradePick && chosen.upgradableAffix && upgradedNextDesc ? (
            <>
              <span className="evm-picker-inspect-kicker">
                「{chosen.name}」词条升阶预览（点词条看详解）
              </span>
              <div className="evm-picker-upgrade-row">
                <AffixHighlightChip
                  affix={chosen.upgradableAffix}
                  cardName={chosen.name}
                  showEffect
                  compact
                  onInspect={onInspectAffix}
                />
                <ArrowRight size={15} className="evm-picker-arrow" aria-hidden="true" />
                <AffixHighlightChip
                  affix={upgradedNextDesc}
                  cardName={chosen.name}
                  showEffect
                  compact
                  onInspect={onInspectAffix}
                />
              </div>
            </>
          ) : (
            <>
              <span className="evm-picker-inspect-kicker">
                「{chosen.name}」当前词条（点词条看详解）
              </span>
              <div className="evm-picker-inspect-row">
                {chosen.affixes.map((a) => (
                  <AffixHighlightChip
                    key={a.id}
                    affix={a}
                    cardName={chosen.name}
                    showEffect
                    compact
                    onInspect={onInspectAffix}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <div className="evm-picker-foot">
        <button
          type="button"
          className="gi-btn gi-btn--lg evm-confirm-btn"
          disabled={busy || !chosen}
          onClick={(e) => {
            if (!chosen) return;
            onConfirm(choice, chosen.cardId, e.currentTarget);
          }}
        >
          <JourneyCompassGlyph size={18} />
          <span>{busy ? "结算中…" : chosen ? `确认选择「${chosen.name}」` : "请先选一张卡"}</span>
        </button>
      </div>
    </div>
  );
}

/* Gains from an outcome (works for both v4 spell-engine & v7 journey-story-events). */
function outcomeGains(outcome) {
  const d = outcome?.delta || outcome || {};
  const coins = Number(d.coins) || 0;
  const luck = Number(d.luck) || 0;
  const cards = Array.isArray(d.cards) ? d.cards : [];
  let packs = Array.isArray(d.packs) ? d.packs : [];
  if (!packs.length && d.freePacks && typeof d.freePacks === "object") {
    packs = Object.entries(d.freePacks).flatMap(([id, n]) =>
      Array.from({ length: Math.max(0, Number(n) || 0) }, () => id),
    );
  }
  const affixChanges = Array.isArray(outcome?.affixChanges)
    ? outcome.affixChanges
    : Array.isArray(d.affixChanges)
      ? d.affixChanges
      : [];
  const highlights = Array.isArray(outcome?.highlights)
    ? outcome.highlights
    : Array.isArray(d.highlights)
      ? d.highlights
      : [];
  return { coins, luck, cards, packs, affixChanges, highlights };
}

function OutcomePanel({
  result,
  byId,
  duelGate = null,
  hasActiveBattle = false,
  onNext,
  onOpenMap,
  onFightNow = null,
  onInspectAffix,
  onInspectCard,
}) {
  const { t, tx } = useI18n();
  const btnRef = useRef(null);
  const [fighting, setFighting] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => btnRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(raf);
  }, []);

  const { outcome, ended } = result;
  const meetingDuelNpcId = outcome?.meetingDuelNpcId || null;
  const canFightNow = Boolean(
    ended &&
      meetingDuelNpcId &&
      onFightNow &&
      !hasActiveBattle &&
      duelGate?.allowed !== false,
  );
  const won = outcome?.won;
  const g = outcomeGains(outcome);
  const stampText = outcome?.stamp || (won === true ? "大有收获" : won === false ? "略有波折" : "抉择落定");
  const nonAffixHighlights = g.highlights.filter((h) => h.kind !== "affix");
  const altHighlightedIds = new Set(
    nonAffixHighlights.filter((h) => h.kind === "altArt" && h.cardId).map((h) => String(h.cardId)),
  );
  const displayCards = g.cards.filter((c) => !(c.variant === "alt" && altHighlightedIds.has(String(c.id))));
  const hasGain =
    g.coins !== 0 ||
    g.luck !== 0 ||
    displayCards.length > 0 ||
    g.packs.length > 0 ||
    g.affixChanges.length > 0 ||
    nonAffixHighlights.length > 0;
  const label = ended ? "收下启程" : "继续前行";

  return (
    <div
      className={"evm-outcome gi-paper" + (won === true ? " is-won" : won === false ? " is-lost" : "")}
      role="status"
    >
      <span className="evm-outcome-stamp">{tx(stampText)}</span>
      <p className="evm-outcome-text">
        <AffixInlineText text={outcome?.text || "你完成了这次抉择。"} onInspect={onInspectAffix} />
      </p>

      {/* Spotlight banner for newly granted / upgraded sub-affixes */}
      {g.affixChanges.length > 0 && (
        <div className="evm-affix-showcase">
          {g.affixChanges.map((item, idx) => {
            const rank = item.affix?.rank || "A";
            const upgraded = item.action === "upgraded" && item.previousRank;
            const cName = item.cardName || cardName(byId, item.cardId);
            return (
              <div key={`${item.cardId}-${item.affix?.id}-${idx}`} className={"evm-ax-card rank-" + rank}>
                <Thumb id={item.cardId} className="evm-ax-thumb" />
                <div className="evm-ax-body">
                  <div className="evm-ax-top">
                    <span className="evm-ax-cardname">{cName}</span>
                    <span className={"evm-ax-badge rank-" + rank}>
                      {upgraded ? `${item.previousRank} → ${rank}` : `新觉醒 · ${rank}`}
                    </span>
                  </div>
                  <div className="evm-ax-line">
                    <AffixHighlightChip
                      affix={item.affix}
                      cardName={cName}
                      showEffect
                      compact
                      onInspect={onInspectAffix}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Rich reward chips: alt-art, EXP, eggs, sanctuaries, buffs, coins, vouchers, cards */}
      {hasGain && (
        <div className="evm-gains">
          {nonAffixHighlights.map((h, i) => {
            const inspect = h.cardId && onInspectCard && byId?.get(String(h.cardId));
            const Gain = inspect ? "button" : "span";
            return <Gain
              {...(inspect ? { type: "button", onClick: () => onInspectCard(inspect, h.kind === "altArt" ? "alt" : "normal") } : {})}
              key={`h${i}`}
              className={"evm-gain is-hi is-hi-" + (h.kind || "buff")}
              style={{ "--i": i }}
            >
              {h.cardId ? (
                <Thumb id={h.cardId} variant={h.kind === "altArt" ? "alt" : "normal"} className="evm-gain-thumb" />
              ) : h.kind === "altArt" ? (
                <RainbowPrismGlyph size={15} />
              ) : h.kind === "exp" ? (
                <GrowthSproutGlyph size={15} />
              ) : h.kind === "egg" ? (
                <MasterEggGlyph size={15} />
              ) : h.kind === "sanctuary" ? (
                <HourglassGlyph size={15} />
              ) : h.kind === "relic" ? (
                <RelicGlyph id="countdown" size={15} />
              ) : (
                <StreakFlameGlyph size={15} />
              )}
              <span className="evm-gain-copy">
                <b>{tx(h.label)}</b>
                {h.detail && <small>{h.detail}</small>}
              </span>
            </Gain>;
          })}
          {g.coins !== 0 && (
            <span
              className={"evm-gain is-coins" + (g.coins < 0 ? " is-minus" : " is-coin-gain")}
              style={{ "--i": nonAffixHighlights.length }}
            >
              <Coins value={Math.abs(g.coins)} sign={g.coins > 0 ? "+" : "−"} size="sm" />
            </span>
          )}
          {g.luck !== 0 && (
            <span
              className={"evm-gain" + (g.luck < 0 ? " is-minus" : "")}
              style={{ "--i": nonAffixHighlights.length + (g.coins !== 0 ? 1 : 0) }}
            >
              <GreedRingGlyph size={15} />
              <span>奇运 {g.luck > 0 ? "+" : "−"}{Math.abs(g.luck)}</span>
            </span>
          )}
          {g.packs.map((p, i) => (
            <span
              key={`p${i}`}
              className="evm-gain is-pack"
              style={{ "--i": nonAffixHighlights.length + i + 1 }}
            >
              <AdvTicketGlyph size={15} />
              <b>{packTitle(p)}券 ×1</b>
            </span>
          ))}
          {displayCards.map((c, i) => (
            <button type="button"
              disabled={!onInspectCard || !byId?.has(String(c.id))}
              onClick={() => onInspectCard?.(byId.get(String(c.id)), c.variant || "normal")}
              key={`c${i}`}
              className={"evm-gain is-card" + (c.variant === "alt" ? " is-alt-card" : "")}
              style={{ "--i": nonAffixHighlights.length + g.packs.length + i + 1 }}
            >
              <Thumb id={c.id} variant={c.variant} className="evm-gain-thumb" />
              <span className="evm-gain-copy">
                <b>{cardName(byId, c.id)}</b>
                <small>{c.variant === "alt" ? t("全幅异画") + " · " : ""}{t("查看详情")}</small>
              </span>
            </button>
          ))}
        </div>
      )}

      {ended && outcome?.unlockedSiteId === ARENA_SITE && (
        <p className="evm-map-note">
          <IslandMapGlyph size={21} />
          <span>
            {meetingDuelNpcId && duelGate?.allowed === false
              ? t("当前背包暂无可用对决咒语，战书已保留在地图「岩石荒地战斗场」，备好咒语后随时赴约。")
              : meetingDuelNpcId
                ? t("已收下正式实战战书！可立刻亮牌实战，或稍后在地图「岩石荒地战斗场」赴约。")
                : t("打开地图，点「岩石荒地战斗场」。有空再去，旅途照常继续。")}
          </span>
        </p>
      )}
      {canFightNow ? (
        <div className="evm-exits">
          <button
            ref={btnRef}
            type="button"
            className="gi-btn gi-btn--lg evm-next-btn"
            disabled={fighting}
            onClick={async () => {
              if (fighting) return;
              playClick();
              setFighting(true);
              try {
                await onFightNow(meetingDuelNpcId);
              } finally {
                setFighting(false);
              }
            }}
          >
            <IntentGlyph kind="break" size={18} />
            <span>{fighting ? t("正在亮牌…") : t("立刻亮牌实战")}</span>
          </button>
          {onOpenMap && (
            <button
              type="button"
              className="gi-btn gi-btn--sea gi-btn--lg"
              disabled={fighting}
              onClick={() => {
                playClick();
                onOpenMap(ARENA_SITE);
              }}
            >
              <IslandMapGlyph size={18} />
              <span>{t("前往地图战斗场")}</span>
            </button>
          )}
          <button
            type="button"
            className="gi-btn gi-btn--night gi-btn--lg"
            disabled={fighting}
            onClick={onNext}
          >
            <span>{t("收下战书，稍后再战")}</span>
          </button>
        </div>
      ) : ended && outcome?.unlocksMap && onOpenMap ? (
        <div className="evm-exits">
          <button
            ref={btnRef}
            type="button"
            className="gi-btn gi-btn--lg evm-next-btn"
            onClick={() => {
              playClick();
              onOpenMap(outcome.unlockedSiteId || null);
            }}
          >
            <IslandMapGlyph size={18} />
            <span>
              {outcome.unlockedSiteId === ARENA_SITE
                ? t("在地图上查看")
                : outcome.unlockedSiteId === "antokiba_trade"
                ? <>前往地图拜访<span className="evm-destination">{outcome.unlockedSiteName || "安多奇拔交换店"}</span></>
                : outcome.unlockedSiteName
                  ? <>前往地图挑战<span className="evm-destination">{outcome.unlockedSiteName}</span></>
                  : "前往「地图」探索常驻小游戏"}
            </span>
          </button>
          <button
            type="button"
            className="gi-btn gi-btn--night gi-btn--lg"
            onClick={onNext}
          >
            <span>{outcome.unlockedSiteId === ARENA_SITE ? t("继续旅途") : "稍后再去"}</span>
          </button>
        </div>
      ) : (
        <button
          ref={btnRef}
          type="button"
          className={
            "gi-btn gi-btn--lg evm-next-btn" +
            (ended ? "" : " gi-btn--sea")
          }
          onClick={onNext}
        >
          <span>{label}</span>
          {!ended && <ChevronRight size={19} aria-hidden="true" />}
        </button>
      )}
    </div>
  );
}

/**
 * @param {{
 *   event: any,
 *   byId: ReadonlyMap<string, any> | null,
 *   coins?: number | null,
 *   onInspectCard?: ((card: any, variant: string) => void) | null,
 *   onChoose?: (choiceId: string, el: HTMLElement | null, targetCardId?: string | null) => Promise<any>,
 *   onClose?: () => void,
 *   onOpenMap?: () => void,
 * }} props
 */
export default function EventStage({
  event,
  byId,
  coins = null,
  duelGate = null,
  hasActiveBattle = false,
  onChoose,
  onClose,
  onOpenMap = null,
  onFightNow = null,
  onInspectCard = null,
}) {
  const { t, tx } = useI18n();
  const [view, setView] = useState(event || null);
  const [phase, setPhase] = useState("choose"); // choose | committing | resolving | outcome
  const [committingChoiceId, setCommittingChoiceId] = useState(null);
  const [pickingChoice, setPickingChoice] = useState(null);
  const [selectedTargetId, setSelectedTargetId] = useState(null);
  const [result, setResult] = useState(null);
  const [purseDelta, setPurseDelta] = useState(null);
  const [heroPulse, setHeroPulse] = useState(null);
  const [inspectedAffix, setInspectedAffix] = useState(null);
  const [error, setError] = useState("");
  const phaseRef = useRef("choose");
  const closeRef = useRef(null);
  const listRef = useRef(null);
  const modalRef = useRef(null);
  const decisionRef = useRef(null);
  const choiceScrollRef = useRef(null);
  const timersRef = useRef([]);
  const mountedRef = useRef(true);
  phaseRef.current = phase;

  const scheduleTimer = (fn, ms) => {
    const id = setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const id of timersRef.current) clearTimeout(id);
      timersRef.current = [];
    };
  }, []);

  /* Adopt a new prop only while choosing (an ended event keeps its outcome view). */
  useEffect(() => {
    if (!event) return;
    setView((cur) => {
      if (!cur || cur.id !== event.id) return event;
      return phaseRef.current === "choose" ? event : cur;
    });
  }, [event]);

  useEffect(() => {
    const prevFocus = document.activeElement;
    const release = acquireScrollLock();
    const raf = requestAnimationFrame(() => {
      const first = listRef.current?.querySelector("button:not(:disabled)");
      (first || closeRef.current)?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      release();
      if (prevFocus instanceof HTMLElement && prevFocus !== document.body && prevFocus.isConnected) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (document.querySelector("dialog[open]")) return;
      if (inspectedAffix) {
        if (e.key === "Escape") {
          e.preventDefault();
          setInspectedAffix(null);
        }
        return;
      }
      if (e.key === "Escape") {
        if (phaseRef.current === "committing" || phaseRef.current === "resolving") return;
        e.preventDefault();
        playClick();
        if (pickingChoice) {
          setPickingChoice(null);
          return;
        }
        onClose?.();
        return;
      }
      if (phaseRef.current === "choose" && !pickingChoice && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const buttons = listRef.current?.querySelectorAll(
          "button.evm-choice:not(:disabled), button.evm-choice-main:not(:disabled)",
        );
        if (buttons && buttons[idx]) {
          e.preventDefault();
          buttons[idx].click();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inspectedAffix, onClose, pickingChoice]);

  const steps = Math.max(1, Number(view?.steps) || 1);
  const step = Math.max(1, Math.min(steps, Number(view?.step) || 1));
  const choices = useMemo(() => (Array.isArray(view?.choices) ? view.choices : []), [view?.choices]);

  // Measure the new panel after it mounts. The banner and story can be any
  // height, and a long list of choices may already have been scrolled.
  useLayoutEffect(() => {
    const modal = modalRef.current;
    const panel = decisionRef.current;
    if (!modal || !panel) return;
    if (result || pickingChoice) {
      modal.scrollTop = Math.max(0, panel.offsetTop - (result ? 20 : 9));
      if (result) choiceScrollRef.current = null;
    } else if (choiceScrollRef.current !== null) {
      modal.scrollTop = choiceScrollRef.current;
      choiceScrollRef.current = null;
    }
  }, [pickingChoice, result]);

  if (!view) return null;

  async function executeChoice(choice, targetCardId, el, extraPayload = null) {
    if (phase !== "choose" || choice.enabled === false || !onChoose) return;
    const origin = anchorPointOf(el);
    const reduced = prefersReducedMotion();
    playClick();
    setError("");
    setCommittingChoiceId(choice.id);
    setHeroPulse("commit");
    setPhase("committing");

    // Tactile lock-in beat so the player feels their decision stamp before outcome unfolds
    if (!reduced && !extraPayload) {
      await new Promise((resolve) => scheduleTimer(resolve, 240));
      if (!mountedRef.current) return;
    }

    setPhase("resolving");
    try {
      const res = await onChoose(choice.id, origin, targetCardId || null, extraPayload);
      if (!mountedRef.current) return;
      const outcome = res?.outcome || null;
      const ended = Boolean(res?.ended);
      const nextEventView = res?.event || null;
      const g = outcomeGains(outcome);

      if (g.coins !== 0) {
        setPurseDelta({ amount: g.coins, id: Date.now() });
        scheduleTimer(() => {
          if (mountedRef.current) setPurseDelta(null);
        }, 1250);
      }

      // Seamless in-event transition for Event #1 Bubble Horse (White/Red pick -> live balloon -> fail retry)
      const seamlessChoice =
        choice.id === "pick_white" ||
        choice.id === "pick_red" ||
        choice.id === "retry_white" ||
        choice.id === "retry_red" ||
        choice.id === "retry_balloon";
      if (!ended && nextEventView && (seamlessChoice || nextEventView.node === "retry_failed")) {
        setPickingChoice(null);
        setSelectedTargetId(null);
        setCommittingChoiceId(null);
        setResult(null);
        setView(nextEventView);
        setPhase("choose");
        if (nextEventView.node === "retry_failed") {
          setHeroPulse("lost");
          scheduleTimer(() => {
            if (mountedRef.current) setHeroPulse(null);
          }, 550);
          playBubbleMistake();
        } else {
          setHeroPulse(null);
          playPageTurn();
        }
        return;
      }

      setPickingChoice(null);
      setSelectedTargetId(null);
      setCommittingChoiceId(null);
      setResult({ outcome, ended, next: nextEventView, choiceId: choice.id });
      setPhase("outcome");

      const nextPulse = outcome?.won === false || g.coins < 0 ? "lost" : "won";
      setHeroPulse(nextPulse);
      scheduleTimer(() => {
        if (mountedRef.current) setHeroPulse(null);
      }, 650);

      if (g.affixChanges.length > 0) {
        const topRank = g.affixChanges.some((a) => a.affix?.rank === "SS")
          ? "SS"
          : g.affixChanges.some((a) => a.affix?.rank === "S")
            ? "S"
            : "A";
        playAffixLine(topRank, { exclusive: topRank === "SS", index: 0 });
      } else if (outcome?.won === false || g.coins < 0) {
        playBubbleMistake();
      } else if (g.coins > 0 || g.cards.length || g.packs.length || g.highlights.length) {
        playGainMaterialize();
      } else {
        playPageTurn();
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err?.message || "这条路走不通，请稍后再试。");
      playLockedTap();
      setCommittingChoiceId(null);
      setHeroPulse(null);
      setPhase("choose");
    }
  }

  function handleChoiceTap(choice, el) {
    if (phase !== "choose" || choice.enabled === false) return;
    const cands = Array.isArray(choice.targetCandidates) ? choice.targetCandidates : [];
    if (choice.targetMode && cands.length > 0) {
      playClick();
      setError("");
      choiceScrollRef.current = modalRef.current?.scrollTop ?? 0;
      setPickingChoice(choice);
      setSelectedTargetId(cands[0].cardId);
      return;
    }
    void executeChoice(choice, null, el);
  }

  function next() {
    playClick();
    if (!result || result.ended) {
      onClose?.();
      return;
    }
    const nextView = result.next || event;
    if (nextView) setView(nextView);
    setResult(null);
    setPickingChoice(null);
    setSelectedTargetId(null);
    setPhase("choose");
    playPageTurn();
    modalRef.current?.scrollTo?.({ top: 0, behavior: "smooth" });
    requestAnimationFrame(() => listRef.current?.querySelector("button:not(:disabled)")?.focus({ preventScroll: true }));
  }

  const kind = view.kind || "daily";
  const tier = view.tier || (kind === "ambush" ? "twist" : kind === "reserved" ? "rare" : "common");
  const tierLabel = view.tierLabel || KIND_LABEL[kind] || "岛屿奇遇";
  const mood = view.mood || (kind === "ambush" ? "danger" : kind === "gamble" ? "casino" : kind === "reserved" ? "mystic" : "gold");
  const card = view.cardId ? byId?.get?.(String(view.cardId)) : null;
  const hasDisclosedChoices = choices.some((c) => Boolean(c.disclosedAffix));

  return (
    <div
      className={"evm-overlay is-mood-" + mood + " is-tier-" + tier}
      role="dialog"
      aria-modal="true"
      aria-label={view.title}
      onClick={(e) => {
        if (e.target === e.currentTarget && phase !== "committing" && phase !== "resolving") {
          playClick();
          onClose?.();
        }
      }}
    >
      <article
        className={
          "evm-modal" +
          (view.portraitId ? " is-meeting" : "") +
          (pickingChoice ? " is-picking" : "") +
          (view.minigame ? " is-minigame" : "")
        }
        ref={modalRef}
      >
        {/* TOP HALF: Illustrated Card Art Banner + Story */}
        <HeroArtBanner
          portraitId={view.portraitId}
          choiceId={result?.choiceId}
          cardId={view.cardId}
          heroArtAsset={view.heroArtAsset}
          sceneLabel={view.sceneLabel}
          card={card}
          mood={mood}
          tier={tier}
          tierLabel={tierLabel}
          step={step}
          steps={steps}
          coins={coins}
          purseDelta={purseDelta}
          heroPulse={heroPulse}
          phase={phase}
          ended={Boolean(result?.ended)}
          closeRef={closeRef}
          onClose={onClose}
        />

        <div className="evm-content" key={`${view.id}-${step}-${view.node || "start"}-${view.minigame?.attempt ?? 1}`}>
          <section className="evm-story-head">
            <h2 className="gi-title evm-title">{tx(view.title)}</h2>
            {(!view.portraitId || !result?.ended) && <p className="evm-narration">
              <AffixInlineText
                text={view.narration || ""}
                onInspect={(affix, cName) => setInspectedAffix({ affix, cardName: cName })}
              />
            </p>}
          </section>

          {/* BOTTOM HALF: Pure Decisions / Target Card Picker / Outcome */}
          <section className="evm-decision-zone" ref={decisionRef}>
            {phase === "outcome" && result ? (
              <OutcomePanel
                result={result}
                byId={byId}
                duelGate={duelGate}
                hasActiveBattle={hasActiveBattle}
                onNext={next}
                onInspectCard={onInspectCard}
                onOpenMap={onOpenMap}
                onFightNow={onFightNow}
                onInspectAffix={(affix, cName) => setInspectedAffix({ affix, cardName: cName })}
              />
            ) : pickingChoice ? (
              <TargetPickerPanel
                choice={pickingChoice}
                selectedId={selectedTargetId}
                busy={phase === "committing" || phase === "resolving"}
                onSelect={setSelectedTargetId}
                onBack={() => {
                  setError("");
                  setPickingChoice(null);
                }}
                onConfirm={(c, tid, el) => executeChoice(c, tid, el)}
                onInspectAffix={(affix, cName) => setInspectedAffix({ affix, cardName: cName })}
              />
            ) : view.minigame?.kind === "bubble_balloon" ? (
              <div className="evm-minigame-wrap">
                <div className="evm-decision-head">
                  <span className="gi-eyebrow">{t("气球充念")}</span>
                </div>
                <BubbleBalloonGame
                  key={`${view.id}-${view.minigame.attempt ?? 1}`}
                  mode="event"
                  bubbleColor={view.minigame.bubbleColor === "red" ? "red" : "white"}
                  ready={phase === "choose"}
                  busy={phase !== "choose"}
                  coinMult={1}
                  attempt={view.minigame.attempt ?? 1}
                  retryCost={view.minigame.retryCost ?? 3}
                  onComplete={(res, el) => {
                    const targetChoice = choices.find((c) => c.id === view.minigame?.choiceId) || choices[0];
                    if (targetChoice) {
                      void executeChoice(targetChoice, null, el, {
                        pressure: res.pressure,
                        popped: res.popped,
                        bubbleColor: res.bubbleColor,
                      });
                    }
                  }}
                />
              </div>
            ) : (
              <>
                {view.storyRewardText && (
                  <div className="evm-story-reward-preview">
                    <b>{t("本章必得")}</b>
                    <span><CoinText text={view.storyRewardText} /></span>
                  </div>
                )}
                <div className="evm-decision-head">
                  <span className="gi-eyebrow">
                    {view.storyRewardText ? t("额外奖励三选一") : hasDisclosedChoices ? "择一铭刻" : t("做出你的抉择")}
                  </span>
                </div>
                <ol className="evm-choices" ref={listRef} aria-label="你的选择">
                  {choices.map((c, i) => (
                    <ChoiceCard
                      key={c.id}
                      choice={c}
                      index={i}
                      byId={byId}
                      disabled={phase !== "choose"}
                      picked={committingChoiceId === c.id}
                      receded={Boolean(committingChoiceId && committingChoiceId !== c.id)}
                      onPick={handleChoiceTap}
                      onInspectAffix={(affix, cName) => setInspectedAffix({ affix, cardName: cName })}
                    />
                  ))}
                </ol>
              </>
            )}
            {error && <p className="evm-error" role="alert">{error}</p>}
          </section>
        </div>
      </article>

      <SubAffixCodex
        affix={inspectedAffix?.affix || null}
        cardName={inspectedAffix?.cardName}
        onClose={() => setInspectedAffix(null)}
      />
    </div>
  );
}
