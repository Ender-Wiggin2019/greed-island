import React, { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Lock } from "lucide-react";
import HunterLicense, { licenseNumberFor } from "./HunterLicense";
import { EndingKeepsakes } from "./EndingRecord.jsx";
import { portraits } from "./island-portraits";
import StoryIcon from "./StoryIcon";
import { AffixPrismGlyph, BrassPadlockGlyph, MilestoneGlyph, TrophyCupGlyph } from "./IslandGlyphs";
import { thumbURL } from "../game";
import { getRarityTier } from "../utils/rarity";
import { getParallaxCardAsset, getParallaxRaritySpec } from "../utils/parallax-cards.ts";
import { STEREO_SOURCES, stereoSourceProgress } from "../utils/art-sources.js";
import { ISLAND_MAP_ACHIEVEMENTS } from "../domain/island-map.ts";
import {
  REGISTERED_STEREO_CARD_IDS,
  normalizeStereoUnlocked,
  stereoProgress,
} from "../utils/stereo-collection.js";
import { getStoryTheme } from "../utils/story-themes";
import { playAffixSelect, playClick } from "../utils/sound";
import { stereoFinishName } from "../utils/stereo-motion.js";
import { normalizeIslandMapAchievementIds } from "../utils/map-achievements.js";
import StereoThumbnail from "./StereoThumbnail";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import "../styles/stereo-collection.css";

/* ============================================================================
 * 猎人通行证 · trophy page
 *   pass card (+ 存为图片) → 3 trophy counters → 6 milestone medals →
 *   story sets (系列收藏): collapsed rows with a member strip, near-complete
 *   and complete sets float to the top; expand a row for the member roll.
 * ========================================================================== */

const FIRST_ROWS = 8;
/** "差一点": a set missing at most this many cards (and at least half done). */
const NEAR_GAP = 2;

function storyState(story) {
  if (story.total > 0 && story.owned >= story.total) return "complete";
  const missing = story.total - story.owned;
  if (story.owned > 0 && missing <= NEAR_GAP && story.owned * 2 >= story.total) return "near";
  return story.owned > 0 ? "partial" : "empty";
}

const STATE_ORDER = { complete: 0, near: 1, partial: 2, empty: 3 };

function StoryRow({ story, theme, state, rewardClaimed, catalogById, ownedCardIds, ownedVariantById, linked, onInspect }) {
  const { t, tx } = useI18n();
  const pct = story.total > 0 ? Math.min(100, Math.round((story.owned / story.total) * 100)) : 0;
  const missing = Math.max(0, story.total - story.owned);
  const members = Object.entries(story.members);
  return (
    <details
      id={"series-" + story.id}
      className={"lp-set is-" + state + (theme.category === "canon" ? " is-canon" : "") + (linked ? " is-linked" : "")}
      style={{ "--set-accent": theme.accent, "--set-accent-2": theme.accent2, "--set-pct": `${pct}%` }}
      open={linked || undefined}
    >
      <summary className="lp-set-head">
        <span className="lp-set-emblem" aria-hidden="true">
          {state === "complete" ? <TrophyCupGlyph size={22} /> : <StoryIcon name={theme.icon} size={19} />}
        </span>
        <span className="lp-set-main">
          <span className="lp-set-title">
            <b>{tx(story.name)}</b>
            {theme.category === "canon" && <i className="lp-set-canon">{t("主线")}</i>}
          </span>
          <span className="lp-set-strip" aria-hidden="true">
            {members.map(([id]) => {
              const found = ownedCardIds.has(id);
              const card = catalogById.get(id);
              const tier = card ? getRarityTier(card) : null;
              const variant = ownedVariantById.get(id) || "normal";
              return found && card ? (
                <img
                  key={id}
                  className={"lp-pip is-owned " + (tier?.key || "") + (variant === "alt" ? " is-alt" : "")}
                  src={thumbURL(card.id, variant)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              ) : (
                <i key={id} className="lp-pip is-missing" />
              );
            })}
          </span>
        </span>
        <span className="lp-set-side">
          <span className="lp-set-count">
            <b>{story.owned}</b>/{story.total}
          </span>
          {state === "complete" ? (
            <span className={"lp-set-flag is-complete" + (rewardClaimed ? " is-rewarded" : " is-pending-reward")}>
              {rewardClaimed ? t("已领全幅") : t("已集齐")}
            </span>
          ) : state === "near" ? (
            <span className="lp-set-flag is-near">{t("差 {n} 张", { n: missing })}</span>
          ) : null}
        </span>
        <span className="lp-set-toggle" aria-hidden="true">
          <ChevronDown size={16} />
        </span>
        <span className="lp-set-meter" aria-hidden="true"><i /></span>
      </summary>

      <div className="lp-set-body">
        <p className="lp-set-desc">{tx(story.description)}</p>
        <p className={"lp-set-reward-note" + (state === "complete" ? (rewardClaimed ? " is-claimed" : " is-ready") : "")}>
          <AffixPrismGlyph size={14} aria-hidden="true" />
          <span>
            {state === "complete"
              ? rewardClaimed
                ? t("首次集齐奖励已领取：已获赠 1 张本系列全幅异画。")
                : t("本系列已集齐且尚未领取全幅奖励：下次抽卡抽到本系列任意卡牌即可获赠 1 张本系列全幅异画。")
              : t("首次集齐全部 {total} 张卡牌，即获赠 1 张本系列全幅异画。", { total: story.total })}
          </span>
        </p>
        <ul className="lp-members">
          {members.map(([id, scene]) => {
            const card = catalogById.get(id);
            const found = ownedCardIds.has(id);
            const variant = ownedVariantById.get(id) || "normal";
            const tier = card ? getRarityTier(card) : null;
            const canInspect = Boolean(found && card && onInspect);
            const body = (
              <>
                <span className={"lp-member-thumb " + (found ? tier?.key || "" : "is-locked") + (found && variant === "alt" ? " is-alt" : "")}>
                  {found && card ? (
                    <img src={thumbURL(card.id, variant)} alt="" loading="lazy" decoding="async" />
                  ) : (
                    <Lock size={13} aria-hidden="true" />
                  )}
                </span>
                <span className="lp-member-copy">
                  <span className="lp-member-name">
                    <small>№ {card?.number ?? id}</small>
                    <b>{found ? card?.name ?? id : t("尚未收录")}</b>
                    {found && variant === "alt" && <em className="lp-member-alt">{t("异画")}</em>}
                  </span>
                  {found && scene && <span className="lp-member-scene">{tx(scene)}</span>}
                </span>
              </>
            );
            return (
              <li key={id} className={"lp-member" + (found ? " is-owned" : " is-missing")}>
                {canInspect ? (
                  <button
                    type="button"
                    className="lp-member-btn"
                    aria-label={t("查看 {name}", { name: card.name })}
                    onClick={() => {
                      playClick();
                      onInspect(card, variant);
                    }}
                  >
                    {body}
                  </button>
                ) : (
                  <div className="lp-member-btn is-static">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}

function StoryCollectionLedger({ storyCollections, ownedCardIds, ownedVariantById, seriesRewardsClaimedSet, cardCatalog, onInspect }) {
  const { t } = useI18n();
  const [filter, setFilter] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const [linkedSeries, setLinkedSeries] = useState(() =>
    typeof location !== "undefined" ? location.hash.split("/series/")[1] || "" : "",
  );

  useEffect(() => {
    const onHash = () => setLinkedSeries(location.hash.split("/series/")[1] || "");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const catalogById = useMemo(() => new Map(cardCatalog.map((card) => [card.id, card])), [cardCatalog]);

  const enriched = useMemo(
    () =>
      storyCollections
        .map((story, index) => ({
          story,
          index,
          theme: getStoryTheme(story.id),
          state: storyState(story),
          ratio: story.total > 0 ? story.owned / story.total : 0,
        }))
        .sort(
          (a, b) =>
            STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
            b.ratio - a.ratio ||
            (a.theme.category === b.theme.category ? 0 : a.theme.category === "canon" ? -1 : 1) ||
            a.index - b.index,
        ),
    [storyCollections],
  );

  const counts = useMemo(() => {
    const c = { complete: 0, near: 0 };
    for (const item of enriched) if (item.state in c) c[item.state] += 1;
    return c;
  }, [enriched]);

  const visible = useMemo(() => {
    if (filter === "near") return enriched.filter((x) => x.state === "near");
    if (filter === "complete") return enriched.filter((x) => x.state === "complete");
    return enriched;
  }, [enriched, filter]);

  const linkedVisible = linkedSeries && enriched.some((x) => x.story.id === linkedSeries);
  const expanded = showAll || filter !== "all" || linkedVisible;
  const rows = expanded ? visible : visible.slice(0, FIRST_ROWS);

  useEffect(() => {
    if (!linkedSeries) return undefined;
    setFilter("all");
    const raf = requestAnimationFrame(() => {
      const group = document.getElementById("series-" + linkedSeries);
      if (group) {
        group.open = true;
        group.scrollIntoView({ behavior: "smooth", block: "start" });
        group.querySelector("summary")?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [linkedSeries]);

  const tabs = [
    { id: "all", label: t("全部"), count: enriched.length },
    { id: "near", label: t("差一点"), count: counts.near },
    { id: "complete", label: t("已集齐"), count: counts.complete },
  ];

  return (
    <section className="lp-section lp-sets" aria-labelledby="lp-sets-title">
      <header className="lp-section-head">
        <h2 id="lp-sets-title">{t("系列收藏")}</h2>
        <span className="lp-section-note">{t("首次集齐任意系列，即获赠 1 张本系列全幅异画")}</span>
      </header>

      <div className="lp-tabs" role="group" aria-label={t("筛选系列")}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className="gi-chip lp-tab"
            aria-pressed={filter === tab.id}
            onClick={() => {
              if (filter === tab.id) return;
              playAffixSelect(tab.id === "complete");
              setFilter(tab.id);
            }}
          >
            {tab.label}
            <small>{tab.count}</small>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="lp-empty">
          {filter === "complete" ? t("还没有集齐的系列。点开下面任意一组，看看还差哪几张。") : t("暂时没有只差一两张的系列，继续拆包吧。")}
        </p>
      ) : (
        <div className="lp-set-list">
          {rows.map(({ story, theme, state }) => (
            <StoryRow
              key={story.id}
              story={story}
              theme={theme}
              state={state}
              rewardClaimed={seriesRewardsClaimedSet.has(story.id)}
              catalogById={catalogById}
              ownedCardIds={ownedCardIds}
              ownedVariantById={ownedVariantById}
              linked={linkedSeries === story.id}
              onInspect={onInspect}
            />
          ))}
        </div>
      )}

      {!expanded && visible.length > FIRST_ROWS && (
        <button
          type="button"
          className="gi-btn gi-btn--night lp-more"
          onClick={() => {
            playClick();
            setShowAll(true);
          }}
        >
          {t("展开其余 {n} 个系列", { n: visible.length - FIRST_ROWS })}
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

function Milestones({ milestones }) {
  const { t } = useI18n();
  const earned = milestones.filter((m) => m.earned).length;
  return (
    <section className="lp-section" aria-labelledby="lp-medal-title">
      <header className="lp-section-head">
        <h2 id="lp-medal-title">{t("成就徽章")}</h2>
        <span className="lp-section-count">
          <b>{earned}</b>/{milestones.length}
        </span>
      </header>
      <ul className="lp-medals">
        {milestones.map((m) => {
          const pct = m.goal > 0 ? Math.min(100, Math.round((m.value / m.goal) * 100)) : 0;
          return (
            <li key={m.kind} className={"lp-medal is-" + m.kind + (m.earned ? " is-earned" : " is-locked")}>
              <span className="lp-medal-face" aria-hidden="true">
                {m.kind.startsWith("stereo-") ? <AffixPrismGlyph size={26} /> : <MilestoneGlyph kind={m.kind} size={26} />}
                {m.earned && (
                  <i className="lp-medal-tick">
                    <Check size={10} strokeWidth={3.4} />
                  </i>
                )}
              </span>
              <span className="lp-medal-copy">
                <b>{m.label}</b>
                <small>{m.detail}</small>
                {!m.earned && m.goal > 1 && (
                  <span className="lp-medal-meter" role="meter" aria-valuemin={0} aria-valuemax={m.goal} aria-valuenow={m.value} aria-label={`${m.label} ${m.value}/${m.goal}`}>
                    <span className="lp-medal-track"><i style={{ width: `${pct}%` }} /></span>
                    <em>
                      {m.value}/{m.goal}
                    </em>
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function StereoCollectionLedger({ cards, stereoUnlocked, onInspect, discoveredTrials }) {
  const { t, tx } = useI18n();
  const unlocked = useMemo(() => normalizeStereoUnlocked(stereoUnlocked), [stereoUnlocked]);
  const catalogById = useMemo(() => new Map(cards.map((card) => [String(card.id), card])), [cards]);
  const progress = stereoProgress(unlocked);
  const [source, setSource] = useState("all");
  const [missingOnly, setMissingOnly] = useState(false);
  const groups = stereoSourceProgress(unlocked);
  const labels = { all: t("全部"), pack: t("立体全幅包"), trial: t("秘境宗师"), map: t("地图挑战"), voucher: t("兑换券") };
  const visibleIds = REGISTERED_STEREO_CARD_IDS.filter((id) =>
    (source === "all" || STEREO_SOURCES.get(id).kind === source) && (!missingOnly || !unlocked.has(id)));
  const countType = (type) => REGISTERED_STEREO_CARD_IDS.filter((id) => catalogById.get(id)?.type === type).length;
  return (
    <section className="lp-section stereo-register" aria-labelledby="stereo-register-title">
      <header className="lp-section-head stereo-register-head">
        <div>
          <span className="gi-eyebrow">STEREO REGISTER</span>
          <h2 id="stereo-register-title">{t("立体全幅图鉴")}</h2>
        </div>
        <span className="lp-section-count stereo-register-count">
          <b>{progress.current}</b>/{progress.total}
        </span>
      </header>
      <p className="stereo-register-note">
        {t("指定卡 {slot} 种、道具卡 {item} 种、咒语卡 {spell} 种。每种只计一次，限定卡不入包。", {
          slot: countType("slot"), item: countType("item"), spell: countType("spell"),
        })}
      </p>
      <div className="stereo-sources" role="group" aria-label={t("获取途径")}>
        {Object.entries(labels).map(([kind, label]) => {
          const counts = kind === "all" ? progress : groups[kind];
          return counts && (
            <button key={kind} type="button" aria-pressed={source === kind} onClick={() => { playClick(); setSource(kind); }}>
              {label} {counts.current}/{counts.total}
            </button>
          );
        })}
        <label><input type="checkbox" checked={missingOnly} onChange={(event) => setMissingOnly(event.target.checked)} /> {t("只看未收录")}</label>
      </div>
      {!visibleIds.length && <p className="stereo-register-note">{t("已收齐")}</p>}
      <div className="stereo-register-grid">
        {visibleIds.map((id) => {
          const card = catalogById.get(id);
          const found = unlocked.has(id) && Boolean(card);
          const asset = getParallaxCardAsset(id);
          const finish = tx(stereoFinishName(id));
          const rankCode = getParallaxRaritySpec(asset?.rarity)?.code || "S★";
          const route = STEREO_SOURCES.get(id);
          const trial = route.kind === "trial" && discoveredTrials?.find((entry) => entry.cardId === id);
          const hint = trial ? t("{site} · 宗师试炼", { site: tx(trial.landmarkName) }) : tx(route.hint);
          const label = found
            ? t("查看 {name} 的{finish}", { name: card.name, finish })
            : `№ ${card?.number ?? id} · ${hint}`;
          return (
            <button
              key={id}
              type="button"
              className={"stereo-register-card" + (found ? " is-found" : " is-locked")}
              disabled={!found || !onInspect}
              aria-label={label}
              onClick={() => {
                if (!found || !onInspect) return;
                playClick();
                onInspect(card, "stereo");
              }}
            >
              <span className="stereo-register-art" aria-hidden="true">
                {found ? (
                  <StereoThumbnail cardId={card.id} />
                ) : (
                  <BrassPadlockGlyph size={17} />
                )}
              </span>
              <span className="stereo-register-copy">
                {found ? (
                  <>
                    <b>{card.name}</b>
                    <small>№ {card.number} · {rankCode} {finish}</small>
                  </>
                ) : (
                  <>
                    <b>№ {card?.number ?? id}</b>
                    <small>{hint}</small>
                  </>
                )}
              </span>
              {found && <AffixPrismGlyph size={15} className="stereo-register-mark" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default function PlayerLicense({ user, pass, ceremony, cards, collection, storyProgress, ownedCardIds, altCardIds, discoveredTrials, seriesRewardsClaimed = [], onInspect = null, stereoUnlocked = null, mapAchievements = [] }) {
  const { t, lang } = useI18n();
  const locale = lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
  const seriesRewardsClaimedSet = useMemo(
    () => new Set((Array.isArray(seriesRewardsClaimed) ? seriesRewardsClaimed : []).map(String)),
    [seriesRewardsClaimed],
  );
  const collectible = cards.filter((card) => card.type !== "gm");
  const stereoIds = useMemo(() => normalizeStereoUnlocked(stereoUnlocked), [stereoUnlocked]);
  const stereoStats = useMemo(() => stereoProgress(stereoIds), [stereoIds]);
  const stereoCount = stereoStats.current;
  const alt = new Set(altCardIds ?? collection.filter((entry) => entry.variant === "alt").map(({ card }) => String(card.id)));
  for (const id of stereoIds) alt.add(id);
  const altCount = collectible.filter((card) => alt.has(String(card.id))).length;
  const normal = new Set(collection.filter((entry) => entry.variant === "normal").map(({ card }) => String(card.id)));
  const ownedVariantById = useMemo(() => {
    const map = new Map(Array.from(altCardIds || [], (id) => [id, "alt"]));
    for (const entry of collection) {
      const cid = String(entry.card.id);
      if (entry.variant === "alt" || !map.has(cid)) map.set(cid, entry.variant);
    }
    return map;
  }, [altCardIds, collection]);
  const copies = collection.reduce((sum, entry) => sum + entry.copies, 0);
  const spells = collectible.filter((card) => card.type === "spell");
  const slots = collectible.filter((card) => card.type === "slot");
  const ownedOf = (list) => list.filter((card) => ownedCardIds.has(card.id)).length;
  const spellsOwned = ownedOf(spells);
  const slotsOwned = ownedOf(slots);
  const mapAchSet = normalizeIslandMapAchievementIds(mapAchievements);
  const mapMilestones = ISLAND_MAP_ACHIEVEMENTS.map((ach) => ({
    kind: ach.glyphKind,
    earned: mapAchSet.has(ach.id),
    label: t(ach.label),
    detail: t(ach.detail),
    value: mapAchSet.has(ach.id) ? 1 : 0,
    goal: 1,
  }));
  const milestones = [
    { kind: "first", earned: copies > 0, label: t("初次拆封"), detail: t("在玛莎多拉拆开第一包"), value: copies > 0 ? 1 : 0, goal: 1 },
    { kind: "alt", earned: altCount > 0, label: t("异画收藏者"), detail: t("收下第一张全幅异画"), value: altCount > 0 ? 1 : 0, goal: 1 },
    ...mapMilestones,
    { kind: "regular", earned: ownedCardIds.size >= 50, label: t("岛上常客"), detail: t("收录 50 种卡"), value: Math.min(50, ownedCardIds.size), goal: 50 },
    { kind: "spell", earned: spells.length > 0 && spellsOwned === spells.length, label: t("咒语精通"), detail: t("集齐 {n} 种咒语卡", { n: spells.length }), value: spellsOwned, goal: spells.length },
    { kind: "pocket", earned: slots.length > 0 && slotsOwned === slots.length, label: t("指定口袋完成"), detail: t("集齐指定口袋 000–099"), value: slotsOwned, goal: slots.length },
    { kind: "stereo-first", earned: stereoCount > 0, label: t("立体初醒"), detail: t("收下第一张立体全幅"), value: stereoCount > 0 ? 1 : 0, goal: 1 },
    { kind: "stereo-triad", earned: stereoStats.total >= 3 && stereoCount >= 3, label: t("立体三重奏"), detail: t("收录 3 种立体全幅"), value: Math.min(3, stereoCount), goal: 3 },
    { kind: "stereo-master", earned: stereoCount >= 5, label: t("立体全幅典藏家"), detail: t("收录 5 种立体全幅"), value: Math.min(5, stereoCount), goal: 5 },
    { kind: "master", earned: ownedCardIds.size === collectible.length, label: t("贪婪之岛典藏家"), detail: t("集齐全部卡种"), value: ownedCardIds.size, goal: collectible.length },
  ];
  const earnedMilestones = milestones.filter((m) => m.earned);
  const completedStoryCollections = storyProgress.filter((story) => story.total > 0 && story.owned >= story.total).length;
  const number = licenseNumberFor(user.id);
  const bookPct = collectible.length ? Math.round((ownedCardIds.size / collectible.length) * 100) : 0;

  const trophies = [
    { id: "book", label: t("图鉴收录"), value: ownedCardIds.size, total: collectible.length, tone: "sun" },
    { id: "alt", label: t("全幅异画"), value: altCount, total: collectible.length, tone: "pink" },
    { id: "stereo", label: t("立体全幅"), value: stereoCount, total: stereoStats.total, tone: "stereo" },
    { id: "sets", label: t("系列集齐"), value: completedStoryCollections, total: storyProgress.length, tone: "leaf" },
  ];

  return (
    <section className="inner-page license-page">
      <header className="lp-hero">
        <span className="gi-eyebrow">HUNTER LICENSE</span>
        <h1 className="gi-title">{t("猎人通行证")}</h1>
      </header>

      <HunterLicense
        playerName={pass?.name || user.username || t("见习收藏家")}
        portraitSrc={portraits[pass?.portrait]?.src}
        playerNumber={"GI-" + number}
        rank={stereoCount >= 5 ? t("立体典藏家") : ownedCardIds.size === collectible.length ? t("典藏家") : ownedCardIds.size >= 50 ? t("资深收藏家") : t("岛上探索者")}
        collection={{ current: ownedCardIds.size, total: collectible.length }}
        alt={{ current: altCount, total: collectible.length }}
        achievements={earnedMilestones}
        badges={{
          current: earnedMilestones.length + completedStoryCollections,
          total: milestones.length + storyProgress.length,
        }}
        stats={{
          cardsDrawn: copies,
          normalCards: { current: normal.size, total: collectible.length },
          altCards: { current: altCount, total: collectible.length },
          stereoCards: stereoStats,
        }}
        fileName={"greed-island-" + number + ".png"}
      />

      {(ceremony?.saved?.first || ceremony?.progress.firstReady) && <EndingKeepsakes ceremony={ceremony} cards={cards} />}

      <section className="lp-trophies" aria-label={t("收藏总览")}>
        {trophies.map((trophy) => {
          const pct = trophy.total > 0 ? Math.min(100, Math.round((trophy.value / trophy.total) * 100)) : 0;
          return (
            <div key={trophy.id} className={"lp-trophy is-" + trophy.tone}>
              <span className="lp-trophy-label">{trophy.label}</span>
              <span className="lp-trophy-num">
                <b>{trophy.value}</b>
                <small>/{trophy.total}</small>
              </span>
              <span className="lp-trophy-meter" aria-hidden="true">
                <i style={{ width: `${pct}%` }} />
              </span>
            </div>
          );
        })}
        <p className="lp-trophy-foot">
          {t("累计开出")} <b>{copies.toLocaleString(locale)}</b> {t("张卡 · 图鉴完成")} <b>{bookPct}%</b>
        </p>
      </section>

      <Milestones milestones={milestones} />

      <StereoCollectionLedger discoveredTrials={discoveredTrials} cards={cards} stereoUnlocked={stereoIds} onInspect={onInspect} />

      <StoryCollectionLedger
        storyCollections={storyProgress}
        ownedCardIds={ownedCardIds}
        ownedVariantById={ownedVariantById}
        seriesRewardsClaimedSet={seriesRewardsClaimedSet}
        cardCatalog={cards}
        onInspect={onInspect}
      />
    </section>
  );
}
