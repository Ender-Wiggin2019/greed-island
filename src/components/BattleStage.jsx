import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Crosshair, MessageCircle, Sparkles, Swords, X, ZoomIn, ZoomOut } from "lucide-react";
import { Coin, Coins } from "./Coin";
import { acquireScrollLock } from "../utils/scroll-lock";
import { CoinText } from "./CoinText";
import CardFace, { CardBack } from "./CardFace";
import { SubAffixChip } from "./SubAffixUI.tsx";
import FoePortrait, { foeAccent } from "./duel/FoePortrait";
import { AdvLootBagGlyph, AlertComicGlyph, BattleStatusGlyph, IntentGlyph, SpellGroupGlyph } from "./IslandGlyphs";
import { thumbURL } from "../game";
import { getCatalogCard } from "../domain/cards-catalog.ts";
import { describeSubAffix } from "../domain/sub-affixes.ts";
import { getPrimaryAffixView } from "../domain/widgets-engine.ts";
import { getRarityTier } from "../utils/rarity";
import { prefersReducedMotion } from "../utils/coin-fx";
import { useI18n } from "../i18n/react.jsx";
import { BattleReview } from "./duel/BattleReview.jsx";
import { BattleStatusDetails, BattleStatusList } from "./duel/BattleStatusDetails.jsx";
import {
  playBomberTick,
  playClick,
  playDiceUnlucky,
  playExtractFanfare,
  playLockedTap,
  playReflectExplosion,
  playSpellCast,
} from "../utils/sound";
import "../styles/adventure.css";
import "../styles/adventure-battle.css";

/* ============================================================================
 * 猎人偷卡博弈 · BattleStage (5 拍纯偷卡对决，无气势血条)
 *
 * One opponent, one heist:
 *  - The foe owns the top of the stage: an illustrated portrait reacting beat
 *    by beat with comic alert badges, the 3-stage 警戒 tactical track (with live
 *    move preview!), telegraphed intent, and the binder page you are robbing.
 *  - The feed narrates each beat as speech (foe), call-outs (you) or reports.
 *  - You have no avatar — your side is the loot tray and the spell dock.
 *    Tap a spell to read it (auto-locking the rarest revealed card for steals),
 *    tap again (or 施放) to cast.
 * ========================================================================== */

const BEAT_MS_FAST = 280;
const BEAT_MS_NORMAL = 400;
const BEAT_MS_IMPACT = 540;

const GROUP_LABEL = { peek: "看", steal: "抢", guard: "反", escape: "跑" };
const GROUP_FULL_LABEL = { peek: "窥探看牌", steal: "偷牌干扰", guard: "防御反制", escape: "必成脱身" };
const GROUP_ORDER = { peek: 0, steal: 1, guard: 2, escape: 3 };
const GROUP_KEYS = ["peek", "steal", "guard", "escape"];
const TARGETABLE_STEAL_IDS = new Set(["1007", "1021", "1011", "1008", "1018"]);
const POUCH_SWEEP_STEAL_IDS = new Set(["1006", "1007", "1021", "1008", "1018", "1005"]);
const ALERT_RAISE_SPELL_IDS = new Set(["1006", "1007", "1021", "1008", "1018", "1028", "1005"]);
const WARP_ESCAPE_IDS = new Set(["1039", "1009", "1016", "1012", "1013", "1014"]);
const RANK_PRIORITY = { SS: 100, S: 85, A: 70, B: 55, C: 40, D: 30, E: 22, F: 15, G: 10, H: 5 };

const ALERT_STAGES = [
  { label: "松懈", tone: "calm", rule: "逃跑 +15% · 无重招" },
  { label: "警觉", tone: "warn", rule: "对手开始反抢" },
  { label: "暴怒", tone: "hot", rule: "攻势变凶 · 再 +1 出破绽" },
  { label: "破绽！", tone: "max", rule: "杀招已明 · 反射一击反杀" },
];
const ALERT_STEP_NAMES = ["警觉", "暴怒", "破绽"];

const INTENT_TONE = {
  steal: "hostile",
  rob: "hostile",
  break: "hostile",
  teleport: "hostile",
  charge: "danger",
  wall: "guard",
  peek: "watch",
  leave: "calm",
  idle: "calm",
  stunned: "stun",
};

const OUTCOMES = {
  win: { title: "完胜收网", tone: "win", sub: "对手防线彻底溃败，卡页与钱袋全部归你", mood: "defeated" },
  escaped: { title: "满载脱身", tone: "escape", sub: "你拎着全部战利品成功脱身", mood: "angry" },
  left: { title: "对手撤退", tone: "left", sub: "对手退场，已抢到的战利品归你", mood: "scared" },
  truce: { title: "握手言和", tone: "truce", sub: "双方收手，平分对手半数钱袋", mood: "idle" },
  lost_loot: { title: "战利品散落", tone: "lost", sub: "被左迁送走，本场战利品未能带走", mood: "smug" },
};

function castSound(spellId, group) {
  if (WARP_ESCAPE_IDS.has(String(spellId)) || group === "escape") return "warp";
  if (["1028", "1029", "1021"].includes(String(spellId))) return "break";
  if (String(spellId) === "1004") return "reflect";
  if (group === "peek") return "scan";
  if (group === "guard") return "block";
  return "steal";
}

const RE = {
  npcHit: /抢回|顺走|毁掉|打散|送走了|揪住/,
  npcWall: /竖起了「防壁」/,
  npcPeek: /盯上/,
  npcCharge: /凝聚|蓄力|越聚越浓|解放/,
  npcStun: /震住|动弹不得|失神|愣住|失衡/,
  npcBlocked: /挡下了你的/,
  youHit: /得手|摸走|偷走|夺走|命中|砸落|征收|复制出|换走|换来|看穿|一览无余|锁定|缠上|晃了晃|连退|被逐出|掉下|奇袭|挑衅|吸走|吸来|洗劫/,
  youGuard: /防壁|城门|反射之光|暗幕|圣水|坚牢|化作/,
  youFlee: /转身就跑|甩开|送到了岛上|闪跃|传回|随机脱身|同行|再来|漂流|挫折之弓|安全脱身/,
  youFail: /被他拦住|扑了个空|没有可|空空/,
  sysBlock: /挡下|护住|扑了个空|失效|替你|挡住|掉包|替挡/,
  sysReflect: /反射|反劈|反手|反杀/,
  sysHit: /破甲|无视|破盾|破壁|碎了|震住|一锤|转嫁|叼来|射落|翻倍|撕碎|震晕|多抢/,
  silent: /无声复制|零警戒|静音首击|未惊动对手/,
};

function lineTone(line) {
  const t = line.text || "";
  if (line.who === "you") {
    if (t.startsWith("你施放了")) return "cast";
    if (RE.youFail.test(t)) return "miss";
    if (RE.youFlee.test(t)) return "flee";
    if (RE.youHit.test(t)) return "hitFoe";
    if (RE.youGuard.test(t)) return "guard";
    return "you";
  }
  if (line.who === "npc") {
    if (RE.npcBlocked.test(t)) return "foeBlock";
    if (RE.npcHit.test(t)) return "hitMe";
    if (RE.npcWall.test(t)) return "foeGuard";
    if (RE.npcCharge.test(t)) return "foeCharge";
    if (RE.npcStun.test(t)) return "foeStun";
    if (RE.npcPeek.test(t)) return "foePeek";
    return "npc";
  }
  if (RE.sysReflect.test(t)) return "reflect";
  if (RE.sysBlock.test(t)) return "block";
  if (RE.sysHit.test(t)) return "hitFoe";
  return "sys";
}

function cleanText(text) {
  return String(text || "").replace(/「\d{3,5}\s*/g, "「");
}

function normalizeLog(log) {
  if (!Array.isArray(log)) return [];
  const raw = log
    .map((l) => (typeof l === "string" ? { who: "sys", text: l } : l && l.text ? { who: l.who || "sys", text: String(l.text) } : null))
    .filter(Boolean)
    .map((l) => ({ ...l, text: cleanText(l.text) }))
    .map((l) => ({ ...l, tone: lineTone(l) }));
  // Drop the "你施放了「X」" lead-in when the next line already narrates the result.
  return raw.filter((line, idx) => !(line.tone === "cast" && raw[idx + 1] && raw[idx + 1].who === "you"));
}

function rankKey(rank) {
  const r = String(rank || "").toUpperCase();
  return r && r !== "-" && r !== "—" ? r : "—";
}

function resolveFullCard(byId, id, fallback = null) {
  const sid = String(id || "");
  if (byId instanceof Map && byId.has(sid)) return byId.get(sid);
  if (byId && typeof byId === "object" && byId[sid]) return byId[sid];
  return getCatalogCard(sid) || fallback;
}

function isTargetableSpell(spell, view) {
  if (!spell || spell.count <= 0) return false;
  const sid = String(spell.id);
  return Boolean(
    spell.canTargetPouch ||
      TARGETABLE_STEAL_IDS.has(sid) ||
      ((view?.player?.stealChooseCard || view?.player?.lockBest) && (sid === "1006" || sid === "1005")),
  );
}

function isReflectSpell(spell, view) {
  if (!spell || spell.count <= 0) return false;
  const id = String(spell.id);
  return id === "1004" || (Boolean(view?.player?.wallToReflect) && (id === "1003" || id === "1019"));
}

/** Picks the highest-value revealed card index (prioritizing uncollected NEW cards) for auto-prelock. */
function bestRevealedPouchIndex(pouchCards) {
  if (!Array.isArray(pouchCards)) return null;
  let bestIdx = null;
  let bestScore = -1;
  pouchCards.forEach((c, idx) => {
    if (!c || c.hidden) return;
    const score = (c.isNew ? 500 : 0) + (c.variant === "alt" ? 120 : 0) + (RANK_PRIORITY[rankKey(c.rank)] || 10);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });
  return bestIdx;
}

/** Computes a live Alert preview pill & segment highlight for the hovered/selected move. */
function computeAlertPreview({ spell, hoverAction, view, maxAlert, exposed, stunned, t }) {
  const alert = Math.max(0, Math.min(maxAlert, Number(view?.alert) || 0));
  if (hoverAction === "strike") {
    if (view?.npcStatus?.wall) return { kind: "neutral", delta: 0, pill: t("破壁震晕 · 警戒 +0") };
    if (alert < maxAlert) {
      const next = Math.min(maxAlert, alert + 1);
      return {
        kind: next >= maxAlert ? "expose" : "up",
        delta: 1,
        nextAlert: next,
        pill: next >= maxAlert ? t("敲钱挑衅 → 逼出破绽！") : t("敲钱挑衅 · 警戒 +1"),
      };
    }
    return { kind: "atmax", delta: 0, nextAlert: alert, pill: t("已在破绽态") };
  }
  if (!spell || spell.count <= 0) return null;
  const id = String(spell.id);
  const foeWall = Boolean(view?.npcStatus?.wall);
  const ignoresWall = Boolean(
    id === "1021" ||
      id === "1028" ||
      view?.player?.ignoreWall ||
      view?.player?.firstStrikePierce ||
      view?.player?.muscleDuelBoost,
  );
  if (isReflectSpell(spell, view) && exposed && !stunned && view?.intent?.kind !== "teleport") {
    return { kind: "kill", delta: 0, nextAlert: alert, pill: t("完美反杀 · 完胜收网！") };
  }
  if (foeWall && !ignoresWall && ["1006", "1007", "1011", "1008", "1018", "1022"].includes(id)) {
    return { kind: "neutral", delta: 0, nextAlert: alert, pill: t("会被防壁挡下 · 先奇袭破壁") };
  }
  if (id === "1011") {
    return { kind: "silent", delta: 0, nextAlert: alert, pill: t("无声复制 · 警戒 +0") };
  }
  if (id === "1022") {
    const next = Math.max(0, alert - 2);
    return {
      kind: alert > 0 ? "down" : "neutral",
      delta: next - alert,
      nextAlert: next,
      pill: alert > 0 ? t("震晕消怒 · 警戒 {delta}", { delta: next - alert }) : t("震晕 1 回合"),
    };
  }
  if (ALERT_RAISE_SPELL_IDS.has(id)) {
    if (view?.player?.stealthNextSteal) return { kind: "silent", delta: 0, nextAlert: alert, pill: t("神眼隐匿 · 警戒 +0") };
    if (view?.player?.firstStrikeSilent) return { kind: "silent", delta: 0, nextAlert: alert, pill: t("白枪静音 · 警戒 +0") };
    if (alert < maxAlert) {
      const next = Math.min(maxAlert, alert + 1);
      return {
        kind: next >= maxAlert ? "expose" : "up",
        delta: 1,
        nextAlert: next,
        pill: next >= maxAlert ? t("警戒 +1 → 逼出破绽！") : t("警戒 +1"),
      };
    }
    return { kind: "atmax", delta: 0, nextAlert: alert, pill: t("对手已处破绽态") };
  }
  return null;
}

function numLocale(lang) {
  return lang === "ja" ? "ja-JP" : lang === "en" ? "en-US" : "zh-CN";
}

/* ---------------------------------------------------------------------------
 * Small pieces
 * ------------------------------------------------------------------------- */

function Art({ id, variant = "normal" }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [id, variant]);
  return (
    <span className="adv-art">
      {!failed && <img src={thumbURL(id, variant)} alt="" loading="lazy" draggable="false" onError={() => setFailed(true)} />}
    </span>
  );
}

/** 3-stage Heist Alert tactical track with live spell/action preview. */
function AlertTrack({ value, max, exposed, preview }) {
  const { t } = useI18n();
  const safeMax = Math.max(1, Number(max) || 3);
  const a = Math.max(0, Math.min(safeMax, Number(value) || 0));
  const stage = ALERT_STAGES[Math.min(ALERT_STAGES.length - 1, a)] || ALERT_STAGES[0];
  const stageLabel = t(stage.label);
  const stageRule = t(stage.rule);
  const tone = exposed ? "max" : stage.tone;
  const previewKind = preview?.kind || null;
  const nextAlert = preview?.nextAlert ?? a;

  return (
    <div
      className={
        "ds-alert-card is-" +
        tone +
        (exposed ? " is-exposed" : "") +
        (previewKind ? " has-preview is-prev-" + previewKind : "")
      }
      role="meter"
      aria-label={t("对手警戒 {value} / {max}（{label}，{rule}）", { value: a, max: safeMax, label: stageLabel, rule: stageRule })}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={a}
    >
      <div className="ds-alert-head">
        <span className="ds-meter-tag">{t("警戒")}</span>
        <b className="ds-alert-state">
          {a > 0 && <AlertComicGlyph level={a} size={13} />}
          <span>{exposed && a < safeMax ? t("蓄力破绽！") : stageLabel}</span>
        </b>
        {preview?.pill ? (
          <span className={"ds-alert-preview is-" + previewKind}>{preview.pill}</span>
        ) : (
          <span className="ds-alert-rule">{stageRule}</span>
        )}
      </div>
      <div className="ds-alert-track" aria-hidden="true">
        {Array.from({ length: safeMax }, (_, i) => {
          const step = i + 1;
          const on = step <= a;
          const prevUp = (previewKind === "up" || previewKind === "expose") && step > a && step <= nextAlert;
          const prevDown = previewKind === "down" && step <= a && step > nextAlert;
          const prevKill = previewKind === "kill";
          return (
            <span
              key={i}
              className={
                "ds-alert-seg" +
                (on ? " is-on" : "") +
                (step === safeMax ? " is-cap" : "") +
                (prevUp ? " is-prev-up" : "") +
                (prevUp && step === safeMax ? " is-prev-expose" : "") +
                (prevDown ? " is-prev-down" : "") +
                (prevKill ? " is-prev-kill" : "")
              }
            >
              <em>{ALERT_STEP_NAMES[i] ? t(ALERT_STEP_NAMES[i]) : step}</em>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function IntentRow({ intent, charging, exposed }) {
  const { t, tx, lang } = useI18n();
  const known = Boolean(intent);
  const kind = intent?.kind || "unknown";
  const tone = known ? INTENT_TONE[kind] || "calm" : "unknown";
  const intentLabel = known ? tx(intent.label) : "";
  return (
    <div
      className={
        "ds-intent is-" +
        tone +
        (intent?.charged || charging ? " is-charged" : "") +
        (exposed && known && kind !== "stunned" ? " is-exposed" : "")
      }
      role="status"
      aria-label={known ? t("对手下一步：{label}", { label: intentLabel }) : t("对手下一步：看不透")}
    >
      <span className="ds-intent-icon" aria-hidden="true">
        {known ? <IntentGlyph kind={kind} size={16} /> : <b>{lang === "en" ? "?" : "？"}</b>}
      </span>
      <span className="ds-intent-copy">
        <small>{exposed && known && kind !== "stunned" ? t("破绽杀招 · 已暴露") : t("下一步")}</small>
        <span>{known ? intentLabel : t("看不透 · 窥探类咒语或满警戒可看穿")}</span>
      </span>
    </div>
  );
}

function FoeFlags({ npcStatus, npcBuffs, onStatus }) {
  const { t } = useI18n();
  if (Array.isArray(npcBuffs) && npcBuffs.length > 0) {
    return (
      <div className="ds-flags">
        <BattleStatusList statuses={npcBuffs} side="npc" ariaLabel={t("对手状态")} onSelect={onStatus} compact />
      </div>
    );
  }
  if (!npcStatus?.wall && !npcStatus?.stunned && !npcStatus?.pinned) return null;
  return (
    <ul className="ds-flags" aria-label={t("对手状态")}>
      {npcStatus.wall && (
        <li className="ds-flag is-wall" title={t("对手竖着防壁：大多数偷牌会被挡下，免费破壁奇袭可一拳砸碎")}>
          <BattleStatusGlyph kind="wall" size={13} />
          {t("防壁")}
        </li>
      )}
      {npcStatus.stunned && (
        <li className="ds-flag is-stun" title={t("对手被震住，下回合无法行动")}>
          <IntentGlyph kind="stunned" size={13} />
          {t("震晕")}
        </li>
      )}
      {npcStatus.pinned && (
        <li className="ds-flag is-pinned" title={t("磁力牵制：对手无法逃跑")}>
          <Crosshair size={12} aria-hidden="true" />
          {t("牵制")}
        </li>
      )}
    </ul>
  );
}

function PortraitStage({ portraitKey, name, mood, fx, fxKey, alert, exposed, stunned, walled, charging, floaters }) {
  const { t, tx } = useI18n();
  const alertLv = Math.max(0, Math.min(3, Number(alert) || 0));
  const badgeLv = exposed ? 3 : alertLv;
  const badgeText = badgeLv >= 3 ? t("破绽!") : badgeLv === 2 ? t("暴怒") : t("警觉");
  return (
    <div
      className={
        "ds-portrait is-alert-" +
        alertLv +
        (exposed ? " is-exposed" : "") +
        (fx ? " fx-" + fx : "") +
        (stunned ? " is-stunned" : "") +
        (walled ? " is-walled" : "") +
        (charging ? " is-charging" : "")
      }
    >
      <div className="ds-portrait-frame" key={fx ? `fx-${fxKey}` : "still"}>
        <FoePortrait portraitKey={portraitKey} mood={mood} title={t("{name}的头像", { name: tx(name) })} />
        <span className="ds-portrait-flash" aria-hidden="true" />
      </div>
      {badgeLv >= 1 && !stunned && (
        <span
          className={"ds-portrait-alert is-lv" + badgeLv}
          key={`al-${badgeLv}`}
          aria-hidden="true"
        >
          <AlertComicGlyph level={badgeLv} size={14} />
          <b>{badgeText}</b>
        </span>
      )}
      {walled && <span className="ds-portrait-wall" aria-hidden="true" />}
      {stunned && (
        <span className="ds-stun-orbit" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}
      <span className="ds-portrait-burst" key={fx === "hit" ? `b-${fxKey}` : "b"} aria-hidden="true" />
      <span className="ds-floaters" aria-hidden="true">
        {floaters.map((f) => (
          <b key={f.id} className={"ds-floater is-" + f.tone}>
            {f.text}
          </b>
        ))}
      </span>
    </div>
  );
}

function FeedLine({ line, pending, foeName, playing, error, onAdvance, onSkip, onOpenHistory }) {
  const { t, tx } = useI18n();
  const who = pending ? "pending" : line?.who || "sys";
  const speaker = who === "npc" ? tx(foeName) : who === "you" ? t("你") : who === "pending" ? "" : t("战报");
  const text = pending ? t("念力涌动中……") : tx(line?.text || "");
  return (
    <div className={"ds-feed is-" + who + (line?.tone ? " tone-" + line.tone : "") + (playing ? " is-live" : "")} onClick={playing ? onAdvance : undefined} role="log" aria-live="polite">
      <div className="ds-feed-bubble" key={`${who}-${text}`}>
        {speaker && <span className="ds-feed-speaker">{speaker}</span>}
        <p className="ds-feed-text"><CoinText text={text} /></p>
        {playing && (
          <button type="button" className="ds-skip" onClick={(e) => { e.stopPropagation(); playClick(); onSkip(); }}>
            {t("跳过")}
          </button>
        )}
      </div>
      <div className="ds-feed-tools">
        <button
          type="button"
          className="ds-history-open"
          onClick={(e) => {
            e.stopPropagation();
            playClick();
            onOpenHistory?.();
          }}
          aria-label={t("打开战斗回顾")}
        >
          <MessageCircle size={13} aria-hidden="true" />
          <span>{t("战斗回顾")}</span>
        </button>
      </div>
      {error && !playing && (
        <p className="ds-error" role="alert">
          {tx(error)}
        </p>
      )}
    </div>
  );
}

function PouchPage({ pouch, targeting, chosenIndex, onCardTap, onZoom, onHiddenTap, pageRef }) {
  const { t, tx, lang, cardNameById } = useI18n();
  const cards = Array.isArray(pouch?.cards) ? pouch.cards : [];
  const coins = pouch?.coins;
  const hidden = cards.filter((c) => c?.hidden).length;
  return (
    <section className={"ds-page" + (targeting ? " is-targeting" : "")} aria-label={t("对手卡页")} ref={pageRef}>
      <header className="ds-page-head">
        <span className="ds-page-title">{t("对手卡页")}</span>
        <span className={"ds-page-coins" + (coins == null ? " is-hidden" : "")} title={coins == null ? t("钱袋未看穿") : t("对手钱袋")}>
          <Coin size="xs" />
          <b>{coins == null ? (lang === "en" ? "?" : "？") : Number(coins).toLocaleString(numLocale(lang))}</b>
        </span>
        {pouch?.topRank && (
          <span className="ds-page-top" data-rank={rankKey(pouch.topRank)}>
            {t("最高 {rank}", { rank: rankKey(pouch.topRank) })}
          </span>
        )}
        {pouch?.hasNew && (
          <span className="ds-page-new">
            <Sparkles size={11} aria-hidden="true" />
            {t("藏有新卡")}
          </span>
        )}
        <span className="ds-page-count">
          {t("{revealed}/{total} 已翻开", { revealed: cards.length - hidden, total: cards.length })}
        </span>
      </header>

      {targeting && <p className="ds-target-hint">{t("已自动锁定目标 · 点任意明牌可切换偷取对象")}</p>}

      <ul className="ds-page-cards">
        {cards.map((c, i) => {
          if (c?.hidden) {
            const auraTier = getRarityTier({ rank: c.auraRank || "C" });
            return (
              <li key={`h-${i}`} className="ds-slot">
                <button
                  type="button"
                  className={"ds-pcard is-back" + (c.isAlt ? " is-alt" : "")}
                  data-rank={rankKey(c.auraRank)}
                  aria-label={t("未翻开的卡（隐约透出 {rank} 级光晕）", { rank: rankKey(c.auraRank) })}
                  onClick={() => {
                    playLockedTap();
                    onHiddenTap?.();
                  }}
                >
                  <CardBack auraTier={auraTier} isAlt={Boolean(c.isAlt)} compact />
                  <span className="ds-aura" data-rank={rankKey(c.auraRank)} aria-hidden="true" />
                  {c.isNew && <span className="ds-new">NEW</span>}
                </button>
              </li>
            );
          }
          const chosen = chosenIndex === i;
          const cName = cardNameById(c.id, c.name || c.id);
          const rk = rankKey(c.rank);
          const subDesc = c.v5SubAffix || (c.rolledAffixes?.[0] ? describeSubAffix(c.rolledAffixes[0]) : null);
          const cardAria = targeting
            ? chosen
              ? t("取消目标：{name}（{rank} 级）", { name: cName, rank: rk })
              : t("设为偷取目标：{name}（{rank} 级）", { name: cName, rank: rk })
            : c.isNew
              ? t("放大查看：{name}（{rank} 级，图鉴未收录）", { name: cName, rank: rk })
              : t("放大查看：{name}（{rank} 级）", { name: cName, rank: rk });
          return (
            <li key={`${c.id}-${i}`} className="ds-slot">
              <button
                type="button"
                className={"ds-pcard is-face" + (chosen ? " is-chosen" : "") + (targeting ? " is-target" : "")}
                data-rank={rk}
                aria-pressed={targeting ? chosen : undefined}
                aria-label={cardAria}
                onClick={() => onCardTap(i)}
              >
                <Art id={c.id} variant={c.variant} />
                <span className="ds-pcard-rank" data-rank={rk}>
                  {rk}
                </span>
                {c.isNew && <span className="ds-new">NEW</span>}
                {c.variant === "alt" && <span className="ds-alt">{t("全幅")}</span>}
                {subDesc && (
                  <span className={`ds-pcard-affix rank-${subDesc.rank}`} title={tx(subDesc.detail)}>
                    <b>{subDesc.rank}</b>
                    <em>{tx(subDesc.name)}</em>
                  </span>
                )}
                <span className="ds-pcard-name">{cName}</span>
                {targeting && (
                  <span className="ds-reticle" aria-hidden="true">
                    <Crosshair size={22} />
                  </span>
                )}
                {chosen && <span className="ds-chosen-tag">{t("目标")}</span>}
              </button>
              {targeting && (
                <button
                  type="button"
                  className="ds-pcard-zoom"
                  aria-label={t("放大查看 {name}", { name: cName })}
                  onClick={() => {
                    playClick();
                    onZoom(i);
                  }}
                >
                  <ZoomIn size={12} aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
        {cards.length === 0 && <li className="ds-page-empty">{t("卡页已被洗劫一空")}</li>}
      </ul>
    </section>
  );
}

function LootTray({ view, lootRef, bagRef, pulseKey, onZoomLoot, onZoomArmory, activeLogText, meHit, onStatus }) {
  const { t, tx, cardNameById } = useI18n();
  const lootCards = Array.isArray(view.loot?.cards) ? view.loot.cards : [];
  const lootCoins = Math.max(0, Number(view.loot?.coins) || 0);
  const status = Array.isArray(view.player?.buffs)
    ? view.player.buffs
    : Array.isArray(view.player?.status)
      ? view.player.status
      : [];
  const armory = Array.isArray(view.activeArmory) ? view.activeArmory : [];
  const hasDecoy = Boolean(view.player?.hasFakeDecoy);
  const empty = lootCards.length === 0 && lootCoins <= 0;
  return (
    <section className={"ds-tray" + (meHit ? " is-hit" : "")} aria-label={t("你的战利品与防护")} ref={lootRef}>
      <div className="ds-loot" key={`loot-${pulseKey}`}>
        <span className="ds-loot-bag" ref={bagRef} aria-hidden="true">
          <AdvLootBagGlyph size={22} />
        </span>
        <span className="ds-loot-coins">
          <Coins value={lootCoins} size="sm" />
        </span>
        <ul className="ds-loot-cards" aria-label={t("本场战利品")}>
          {lootCards.map((c, i) => {
            const cName = cardNameById(c.id, c.name || c.id);
            return (
              <li key={`${c.id}-${i}`}>
                <button
                  type="button"
                  className="ds-mini"
                  data-rank={rankKey(c.rank)}
                  title={`${cName} · ${rankKey(c.rank)}`}
                  aria-label={t("放大查看战利品：{name}", { name: cName })}
                  onClick={() => {
                    playClick();
                    onZoomLoot(i);
                  }}
                >
                  <Art id={c.id} variant={c.variant} />
                  <i>{rankKey(c.rank)}</i>
                </button>
              </li>
            );
          })}
          {empty && <li className="ds-loot-empty">{t("偷到的卡与金币装进这里")}</li>}
        </ul>
        {Number(view.walletLost) > 0 && (
          <span className="ds-lost" title={t("被对手顺走的金币")}>
            −<Coins value={view.walletLost} size="xs" />
          </span>
        )}
      </div>

      {(status.length > 0 || hasDecoy || armory.length > 0 || view.duelPresetName) && (
        <div className="ds-guard-row">
          {view.duelPresetName && !view.tutorial && (
            <span className="ds-duel-page-chip" title={t("本次对决出战页（不影响日常挂机与开包页）")}>
              {t("出战页 · {name}", { name: tx(view.duelPresetName) })}
            </span>
          )}
          {status.length > 0 || hasDecoy ? (
            <BattleStatusList
              statuses={status.length > 0 ? status : [{ id: "decoy", label: t("赝品诱饵"), short: t("被偷时可能掉包"), detail: t("对手发动偷窃时，有 45% 机会把目标换成赝品，并令对手震晕一回合。"), count: 1, unit: "" }]}
              side="player"
              ariaLabel={t("你的防护")}
              onSelect={onStatus}
              compact
            />
          ) : null}
          {armory.length > 0 && (
            <ul className="ds-armory" aria-label={t("Book! 出战武装")}>
              {armory.map((a, idx) => {
                const triggered = Boolean(activeLogText && a.name && activeLogText.includes(a.name));
                const aName = cardNameById(a.id, a.name || a.id);
                const aEffect = tx(a.effectLine || "");
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      className={"ds-arm" + (triggered ? " is-triggered" : "")}
                      title={t("{name}：{effect}", { name: aName, effect: aEffect })}
                      aria-label={t("Book! 武装 {name}：{effect}（点击放大）", { name: aName, effect: aEffect })}
                      onClick={() => {
                        playClick();
                        onZoomArmory(idx);
                      }}
                    >
                      <Art id={a.id} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function SpellCard({ spell, selected, disabled, callout, onHover, onTap }) {
  const { t, cardNameById } = useI18n();
  const group = spell.group || "steal";
  const empty = spell.count <= 0;
  const spName = cardNameById(spell.id, spell.name || spell.id);
  const rk = rankKey(spell.rank);
  const grpFull = t(GROUP_FULL_LABEL[group] || "咒语");
  const aria = callout && selected
    ? t("{name}（{rank} 级 · {group}）×{count}，{callout}，再点一次施放", { name: spName, rank: rk, group: grpFull, count: spell.count, callout: callout.label })
    : callout
      ? t("{name}（{rank} 级 · {group}）×{count}，{callout}", { name: spName, rank: rk, group: grpFull, count: spell.count, callout: callout.label })
      : selected
        ? t("{name}（{rank} 级 · {group}）×{count}，再点一次施放", { name: spName, rank: rk, group: grpFull, count: spell.count })
        : t("{name}（{rank} 级 · {group}）×{count}", { name: spName, rank: rk, group: grpFull, count: spell.count });
  return (
    <li className="ds-hand-slot">
      <button
        type="button"
        className={
          "ds-spell is-" +
          group +
          (selected ? " is-selected" : "") +
          (empty ? " is-empty" : "") +
          (callout ? " is-callout is-callout-" + callout.tone : "")
        }
        data-rank={rk}
        aria-pressed={selected}
        disabled={disabled}
        aria-label={aria}
        onMouseEnter={() => onHover(spell.id)}
        onMouseLeave={() => onHover(null)}
        onClick={() => onTap(spell)}
      >
        <Art id={spell.id} />
        <span className="ds-spell-verb">{t(GROUP_LABEL[group] || "咒")}</span>
        <span className="ds-spell-rank" data-rank={rk}>
          {rk}
        </span>
        <span className="ds-spell-name">{spName}</span>
        <span className="ds-spell-count">{empty ? t("用完") : `×${spell.count}`}</span>
        {callout && !selected && <span className={"ds-spell-flag is-" + callout.tone}>{callout.label}</span>}
        {selected && !empty && <span className="ds-spell-again">{t("再点施放")}</span>}
      </button>
    </li>
  );
}

/* ---------------------------------------------------------------------------
 * Zoom lightbox (foe page / loot / armory)
 * ------------------------------------------------------------------------- */

function CardZoom({ zoomState, byId, bookState, canAct, castsLeft, chosenPouchIndex, targetableSpells, onNavigate, onToggleLock, onQuickSteal, onClose }) {
  const { t, tx, cardNameById } = useI18n();
  const closeBtnRef = useRef(null);
  useEffect(() => {
    const raf = requestAnimationFrame(() => closeBtnRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!zoomState || !zoomState.items?.length) return null;
  const { source, items, cursor } = zoomState;
  const safeIdx = Math.max(0, Math.min(items.length - 1, cursor));
  const entry = items[safeIdx];
  if (!entry) return null;

  const fullCard = resolveFullCard(byId, entry.id, {
    id: entry.id,
    name: entry.name || entry.id,
    rank: entry.rank || "C",
    type: entry.type || "slot",
    number: entry.id,
    description: "",
  });
  const fullName = cardNameById(fullCard.id, fullCard.name);
  const variant = entry.variant === "alt" ? "alt" : "normal";
  const exp = Number(bookState?.cardExp?.[String(entry.id)]) || 0;
  const primary = getPrimaryAffixView(fullCard, { exp, hasAltArt: variant === "alt" });
  const zoomSubAffix = entry.v5SubAffix || (entry.rolledAffixes?.[0] ? describeSubAffix(entry.rolledAffixes[0]) : null);
  const isPouch = source === "pouch";
  const pouchIndex = entry.pouchIndex;
  const isLocked = isPouch && chosenPouchIndex === pouchIndex;
  const many = items.length > 1;
  const sourceTag = source === "pouch" ? t("对手卡页") : source === "loot" ? t("本场战利品") : t("Book! 出战武装");
  const go = (d) => {
    playClick();
    onNavigate((safeIdx + d + items.length) % items.length);
  };

  return (
    <div
      className="ds-zoom-veil"
      role="dialog"
      aria-modal="true"
      aria-label={t("放大查看卡牌：{name}", { name: fullName })}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          playClick();
          onClose();
        }
      }}
    >
      <div className="ds-zoom">
        <header className="ds-zoom-bar">
          <span className="ds-zoom-src">{sourceTag}</span>
          {many && (
            <span className="ds-zoom-count">
              {safeIdx + 1} / {items.length}
            </span>
          )}
          <button
            ref={closeBtnRef}
            type="button"
            className="ds-zoom-close"
            onClick={() => {
              playClick();
              onClose();
            }}
          >
            <ZoomOut size={15} aria-hidden="true" />
            <span>{t("返回对决")}</span>
          </button>
        </header>

        <div className="ds-zoom-body">
          <div className="ds-zoom-card">
            {many && (
              <button type="button" className="ds-zoom-nav is-prev" aria-label={t("上一张")} onClick={() => go(-1)}>
                <ChevronLeft size={22} aria-hidden="true" />
              </button>
            )}
            <div
              className="ds-zoom-face"
              role="button"
              tabIndex={0}
              aria-label={t("点击卡牌返回对决")}
              onClick={() => {
                playClick();
                onClose();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  playClick();
                  onClose();
                }
              }}
            >
              <CardFace card={fullCard} variant={variant} tilt showcase />
            </div>
            {many && (
              <button type="button" className="ds-zoom-nav is-next" aria-label={t("下一张")} onClick={() => go(1)}>
                <ChevronRight size={22} aria-hidden="true" />
              </button>
            )}
          </div>

          <aside className="ds-zoom-info gi-paper">
            <div className="ds-zoom-head">
              <span className="ds-zoom-num">№ {fullCard.number || fullCard.id}</span>
              <span className="ds-zoom-rank" data-rank={rankKey(fullCard.rank || entry.rank)}>
                {t("{rank} 级", { rank: rankKey(fullCard.rank || entry.rank) })}
              </span>
              {variant === "alt" && <span className="ds-zoom-alt">{t("全幅异画")}</span>}
            </div>
            <h3 className="ds-zoom-name">{fullName}</h3>
            {isPouch && (
              <p className={"ds-zoom-dex " + (entry.isNew ? "is-new" : "is-owned")}>
                {entry.isNew
                  ? t("图鉴未收录 · 抢到即解锁")
                  : t("图鉴已收录 · 持有 ×{count}", { count: Math.max(1, Number(entry.ownedCopies) || 1) })}
              </p>
            )}
            {primary?.effectLine && (
              <div className="ds-zoom-effect">
                <small>{t("Book! 出战效果")}</small>
                <p><CoinText keywords text={tx(primary.effectLine)} /></p>
              </div>
            )}
            {zoomSubAffix && (
              <div className="ds-zoom-subaffix">
                <small>{t("附带稀缺副词条")}</small>
                <SubAffixChip affix={zoomSubAffix} size="md" showText />
              </div>
            )}
            {isPouch && canAct && castsLeft > 0 && targetableSpells.length > 0 && (
              <div className="ds-zoom-actions">
                <button
                  type="button"
                  className={"gi-btn gi-btn--paper gi-btn--sm ds-zoom-lock" + (isLocked ? " is-locked" : "")}
                  onClick={() => {
                    playClick();
                    onToggleLock(pouchIndex);
                  }}
                >
                  <Crosshair size={15} aria-hidden="true" />
                  {isLocked ? t("已设为目标（取消）") : t("设为偷取目标")}
                </button>
                {targetableSpells.map((sp) => (
                  <button key={sp.id} type="button" className="gi-btn gi-btn--coral ds-zoom-steal" onClick={() => onQuickSteal(sp, pouchIndex)}>
                    <SpellGroupGlyph group="steal" size={15} />
                    <span>{t("用「{name}」偷走", { name: cardNameById(sp.id, sp.name) })}</span>
                    <em>×{sp.count}</em>
                  </button>
                ))}
              </div>
            )}
          </aside>
        </div>

        {many && (
          <div className="ds-zoom-dots" role="tablist" aria-label={t("切换卡牌")}>
            {items.map((it, idx) => (
              <button
                key={`${it.id}-${idx}`}
                type="button"
                role="tab"
                aria-selected={idx === safeIdx}
                className={"ds-zoom-dot" + (idx === safeIdx ? " is-now" : "")}
                onClick={() => {
                  playClick();
                  onNavigate(idx);
                }}
                aria-label={t("查看 {name}", { name: cardNameById(it.id, it.name || it.id) })}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Outcome
 * ------------------------------------------------------------------------- */

function OutcomeCard({ outcome, portraitKey, foeName, keptPresetName = null, onClose, onReview }) {
  const { t, tx } = useI18n();
  const btnRef = useRef(null);
  useEffect(() => {
    const raf = requestAnimationFrame(() => btnRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(raf);
  }, []);
  const meta = OUTCOMES[outcome?.result] || OUTCOMES.left;
  const coins = Math.max(0, Number(outcome?.coins) || 0);
  const cards = Array.isArray(outcome?.cards) ? outcome.cards : [];
  const newCount = Array.isArray(outcome?.newCards) ? outcome.newCards.length : 0;
  const lost = Math.max(0, Number(outcome?.walletLost) || 0);
  const nothing = coins <= 0 && cards.length === 0;
  const metaTitle = nothing && outcome?.result === "escaped" ? t("安全脱身") : t(meta.title);
  const text = nothing && outcome?.result === "escaped" ? t("你成功脱身了。") : tx(cleanText(outcome?.text || meta.sub));

  return (
    <div className="ds-outcome-veil" role="dialog" aria-modal="true" aria-label={t("对决结束：{title}", { title: metaTitle })}>
      <div className={"ds-outcome gi-paper is-" + meta.tone}>
        <div className="ds-outcome-portrait">
          <FoePortrait portraitKey={portraitKey} mood={meta.mood} title={t("{name}的头像", { name: tx(foeName) })} />
        </div>
        <span className="ds-outcome-stamp">{metaTitle}</span>
        <p className="ds-outcome-text">
          <CoinText text={text} />
          {outcome?.medal && <strong> · {t("首领印记")}「{t(outcome.medal)}」</strong>}
        </p>
        <div className="ds-outcome-gains">
          {coins > 0 && (
            <span className="ds-gain-coins">
              <Coins value={coins} sign="+" size="md" />
            </span>
          )}
          {cards.map((c, i) => {
            const subDesc = c.v5SubAffix || (c.rolledAffixes?.[0] ? describeSubAffix(c.rolledAffixes[0]) : null);
            return (
              <span key={`${c.id}-${i}`} className="ds-gain-card" style={{ "--i": i }} data-rank={rankKey(c.rank)}>
                <Art id={c.id} variant={c.variant} />
                {c.isNew && <b className="ds-gain-new">NEW</b>}
                {subDesc && (
                  <em className={`ds-gain-affix rank-${subDesc.rank}`}>
                    {subDesc.rank} {tx(subDesc.name)}
                  </em>
                )}
                {c.variant === "alt" && <i>{t("全幅")}</i>}
              </span>
            );
          })}
          {nothing && <span className="ds-gain-none">{t("这一场没带走战利品")}</span>}
        </div>
        {lost > 0 && (
          <p className="ds-outcome-lost">
            {t("途中被顺走")} <Coins value={lost} size="xs" />
          </p>
        )}
        {keptPresetName && (
          <p className="ds-outcome-kept">
            {t("已继续保持日常页「{name}」运转", { name: tx(keptPresetName) })}
          </p>
        )}
        {onReview && (
          <button type="button" className="gi-btn gi-btn--paper ds-outcome-review" onClick={onReview}>
            <MessageCircle size={15} aria-hidden="true" />
            {t("查看战斗回顾")}
          </button>
        )}
        <button
          ref={btnRef}
          type="button"
          className="gi-btn gi-btn--lg ds-outcome-btn"
          onClick={() => {
            playClick();
            onClose?.();
          }}
        >
          {newCount > 0 ? t("拆封新卡（{count}）", { count: newCount }) : nothing ? t("离开") : t("收下战利品")}
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Stage
 * ------------------------------------------------------------------------- */

export default function BattleStage({ battle, byId, coins = null, bookState = null, onAction, onClose }) {
  const { t, tx, lang, cardNameById } = useI18n();
  const [view, setView] = useState(battle || null);
  const [phase, setPhase] = useState("idle"); // idle | pending | playing | ended
  const [lines, setLines] = useState([]);
  const [index, setIndex] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [hoverId, setHoverId] = useState(null);
  const [hoverAction, setHoverAction] = useState(null);
  const [filter, setFilter] = useState("all");
  const [chosenPouchIndex, setChosenPouchIndex] = useState(null);
  const [zoomState, setZoomState] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [statusDetail, setStatusDetail] = useState(null);
  const [history, setHistory] = useState(() => normalizeLog(battle?.log));
  const [error, setError] = useState("");
  const [nudge, setNudge] = useState("");
  const [fx, setFx] = useState({ foe: null, me: null, key: 0 });
  const [lootPulseKey, setLootPulseKey] = useState(0);
  const [lastLine, setLastLine] = useState(null);
  const [floaters, setFloaters] = useState([]);

  const pendingRef = useRef(null);
  const actingRef = useRef(false);
  const linesRef = useRef([]);
  const indexRef = useRef(0);
  const phaseRef = useRef("idle");
  const prevLootRef = useRef({ cards: battle?.loot?.cards?.length || 0, coins: Number(battle?.loot?.coins) || 0 });
  const prevAlertRef = useRef(battle?.alert ?? null);
  const floaterSeq = useRef(0);
  const lootRef = useRef(null);
  const bagRef = useRef(null);
  const pageRef = useRef(null);
  const closeRef = useRef(null);
  const handRef = useRef(null);
  const reduced = useMemo(() => prefersReducedMotion(), []);
  phaseRef.current = phase;

  useEffect(() => {
    if (!battle) return;
    setView((cur) => {
      if (!cur || cur.id !== battle.id) return battle;
      return phaseRef.current === "idle" ? battle : cur;
    });
  }, [battle]);

  useEffect(() => {
    if (!battle?.id) return;
    setHistory(normalizeLog(battle.log));
    setHistoryOpen(false);
    setStatusDetail(null);
  }, [battle?.id]);

  useEffect(() => {
    const cards = view?.pouch?.cards || [];
    if (chosenPouchIndex !== null && (!cards[chosenPouchIndex] || cards[chosenPouchIndex].hidden)) setChosenPouchIndex(null);
  }, [view?.pouch?.cards, chosenPouchIndex]);

  const pushFloater = useCallback(
    (text, tone) => {
      const id = ++floaterSeq.current;
      setFloaters((list) => [...list.slice(-3), { id, text, tone }]);
      setTimeout(() => setFloaters((list) => list.filter((f) => f.id !== id)), reduced ? 900 : 1300);
    },
    [reduced],
  );

  /* Loot arrivals: pulse the bag and fly the newest card from the foe page into it. */
  useEffect(() => {
    const cardsNow = view?.loot?.cards?.length || 0;
    const coinsNow = Number(view?.loot?.coins) || 0;
    const prev = prevLootRef.current;
    if (cardsNow > prev.cards || coinsNow > prev.coins) setLootPulseKey((k) => k + 1);
    if (coinsNow > prev.coins) pushFloater(`+${coinsNow - prev.coins}`, "coin");
    if (cardsNow > prev.cards && !reduced) {
      const card = view.loot.cards[cardsNow - 1];
      const from = pageRef.current?.getBoundingClientRect();
      const to = bagRef.current?.getBoundingClientRect();
      if (card && from && to && typeof document !== "undefined") {
        const ghost = document.createElement("div");
        ghost.className = "ds-fly-card";
        ghost.innerHTML = `<img src="${thumbURL(card.id, card.variant)}" alt="" />`;
        document.body.appendChild(ghost);
        const sx = from.left + from.width / 2 - 34;
        const sy = from.top + from.height / 2 - 47;
        const ex = to.left + to.width / 2 - 34;
        const ey = to.top + to.height / 2 - 47;
        const anim = ghost.animate(
          [
            { transform: `translate(${sx}px, ${sy}px) scale(1.15) rotate(-6deg)`, opacity: 1 },
            { transform: `translate(${(sx + ex) / 2}px, ${Math.min(sy, ey) - 60}px) scale(1) rotate(8deg)`, opacity: 1, offset: 0.5 },
            { transform: `translate(${ex}px, ${ey}px) scale(0.3) rotate(0deg)`, opacity: 0.2 },
          ],
          { duration: 720, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        );
        anim.onfinish = () => ghost.remove();
        anim.oncancel = () => ghost.remove();
      }
    }
    prevLootRef.current = { cards: cardsNow, coins: coinsNow };
  }, [view?.loot?.cards, view?.loot?.coins, reduced, pushFloater]);

  /* Scroll lock, focus in, focus back out (ref-counted!). */
  useEffect(() => {
    const prevFocus = document.activeElement;
    const release = acquireScrollLock();
    const raf = requestAnimationFrame(() => {
      const first = handRef.current?.querySelector("button:not(:disabled)");
      (first || closeRef.current)?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      release();
      if (prevFocus instanceof HTMLElement && prevFocus !== document.body && prevFocus.isConnected) prevFocus.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const intro = normalizeLog(battle?.log);
    if (intro.length) setLastLine(intro[intro.length - 1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Hand: castable spells only (spent 0-count spells exit cleanly), ordered 看·抢·反·跑. */
  const hand = useMemo(() => {
    return (view?.spells || [])
      .filter((s) => s && s.count > 0)
      .sort(
        (a, b) =>
          (GROUP_ORDER[a.group] ?? 9) - (GROUP_ORDER[b.group] ?? 9) ||
          String(a.id).localeCompare(String(b.id)),
      );
  }, [view?.spells]);

  const groupCounts = useMemo(() => {
    const out = { all: 0, peek: 0, steal: 0, guard: 0, escape: 0 };
    for (const s of hand) {
      out.all += 1;
      if (out[s.group] != null) out[s.group] += 1;
    }
    return out;
  }, [hand]);

  useEffect(() => {
    if (filter !== "all" && (groupCounts[filter] || 0) === 0) setFilter("all");
  }, [filter, groupCounts]);

  const shownHand = filter === "all" ? hand : hand.filter((s) => s.group === filter);
  const castsLeft = Number(view?.castsLeft ?? 1);
  const canAct = phase === "idle" && Boolean(view) && !outcome;
  const selected = selectedId ? hand.find((s) => s.id === selectedId) || null : null;
  const previewSpell = (hoverId && hand.find((s) => s.id === hoverId)) || selected;
  const revealedCount = (view?.pouch?.cards || []).filter((c) => c && !c.hidden).length;
  const targeting = canAct && castsLeft > 0 && isTargetableSpell(selected, view) && revealedCount > 0;

  /* Auto-prelock the best/NEW revealed card when entering target mode so the player saves a click. */
  useEffect(() => {
    if (!targeting) return;
    if (chosenPouchIndex === null) {
      const autoIdx = bestRevealedPouchIndex(view?.pouch?.cards);
      if (autoIdx !== null) setChosenPouchIndex(autoIdx);
    }
  }, [targeting, chosenPouchIndex, view?.pouch?.cards]);

  const targetableSpells = useMemo(() => hand.filter((s) => isTargetableSpell(s, view)), [hand, view]);

  /* Entering target mode on a short screen: bring the foe page into view. */
  useEffect(() => {
    if (!targeting) return;
    pageRef.current?.scrollIntoView?.({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }, [targeting, reduced]);

  const finishPlayback = useCallback(() => {
    if (phaseRef.current === "ended") return;
    const pending = pendingRef.current;
    pendingRef.current = null;
    actingRef.current = false;
    setFx((f) => ({ foe: null, me: null, key: f.key + 1 }));
    if (!pending) {
      setPhase("idle");
      return;
    }
    if (pending.battle) setView(pending.battle);
    if (pending.ended) {
      const out = pending.outcome || { result: "left" };
      setOutcome(out);
      setPhase("ended");
      phaseRef.current = "ended";
      if (out.result === "win") playExtractFanfare(Math.max(1, (out.cards || []).length));
      else if (out.result === "lost_loot") playDiceUnlucky();
      else playSpellCast("warp");
    } else {
      setPhase("idle");
    }
  }, []);

  function startPlayback(nextLines, pending) {
    pendingRef.current = pending;
    if (!nextLines.length) {
      finishPlayback();
      return;
    }
    linesRef.current = nextLines;
    indexRef.current = 0;
    setLines(nextLines);
    setIndex(0);
    setPhase("playing");
  }

  const advance = useCallback(() => {
    const next = indexRef.current + 1;
    if (next >= linesRef.current.length) {
      finishPlayback();
      return;
    }
    indexRef.current = next;
    setIndex(next);
  }, [finishPlayback]);

  useEffect(() => {
    if (phase !== "playing") return undefined;
    const line = lines[index];
    if (!line) return undefined;
    const isImpact = ["reflect", "hitFoe", "hitMe", "flee"].includes(line.tone);
    const delay = reduced ? 380 : isImpact ? BEAT_MS_IMPACT : line.who === "sys" ? BEAT_MS_FAST : BEAT_MS_NORMAL;
    const t = setTimeout(advance, delay);
    return () => clearTimeout(t);
  }, [phase, lines, index, advance, reduced]);

  /* Beat entry: portrait reaction, stage FX and sound. */
  useEffect(() => {
    if (phase !== "playing") return;
    const line = lines[index];
    if (!line) return;
    setLastLine(line);
    const pending = pendingRef.current;
    let foe = null;
    let me = null;
    switch (line.tone) {
      case "cast": {
        me = "cast";
        playSpellCast(castSound(pending?.spell?.id, pending?.spell?.group), -0.3);
        break;
      }
      case "hitFoe":
        foe = "hit";
        if (pending?.spell) playSpellCast(castSound(pending.spell.id, pending.spell.group), -0.2);
        else playSpellCast("break", -0.2);
        break;
      case "guard":
        me = "guard";
        playSpellCast("block", -0.2);
        break;
      case "flee":
        me = "flee";
        playSpellCast("warp", -0.1);
        break;
      case "miss":
        me = "miss";
        break;
      case "foeBlock":
      case "foeGuard":
        foe = "guard";
        playSpellCast("block", 0.4);
        break;
      case "foeCharge":
        foe = "charge";
        playBomberTick(1);
        break;
      case "foeStun":
        foe = "stun";
        break;
      case "foePeek":
        foe = "peek";
        playSpellCast("scan", 0.4);
        break;
      case "hitMe":
        me = "hit";
        playSpellCast("break", -0.3);
        break;
      case "block":
        me = "block";
        playSpellCast("block", -0.3);
        break;
      case "reflect":
        me = "reflect";
        foe = "hit";
        playReflectExplosion();
        break;
      default:
        break;
    }
    if (RE.silent.test(line.text || "")) {
      pushFloater(t("无声 +0"), "silent");
    }
    if (foe || me) setFx((f) => ({ foe, me, key: f.key + 1 }));
  }, [phase, index, lines, pushFloater, t]);

  /* Alert floaters on the portrait (replaces legacy 气势 floaters). */
  useEffect(() => {
    if (view?.alert == null) return;
    const cur = Number(view.alert) || 0;
    const prev = prevAlertRef.current;
    prevAlertRef.current = cur;
    if (prev == null || prev === cur) return;
    const d = cur - prev;
    const cap = Math.max(1, Number(view.maxAlert) || 3);
    if (d > 0 && cur >= cap) pushFloater(t("破绽露出！"), "exposed");
    else if (d > 0) pushFloater(t("警戒 +{d}", { d }), "alert-up");
    else pushFloater(t("警戒 {d}", { d }), "alert-down");
  }, [view?.alert, view?.maxAlert, pushFloater, t]);

  /* Keyboard: zoom first, then selection, then the stage. */
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || historyOpen || statusDetail) return;
      if (zoomState) {
        if (e.key === "Escape") {
          e.preventDefault();
          playClick();
          setZoomState(null);
        } else if (e.key === "ArrowLeft" && zoomState.items.length > 1) {
          e.preventDefault();
          setZoomState((z) => (z ? { ...z, cursor: (z.cursor - 1 + z.items.length) % z.items.length } : null));
        } else if (e.key === "ArrowRight" && zoomState.items.length > 1) {
          e.preventDefault();
          setZoomState((z) => (z ? { ...z, cursor: (z.cursor + 1) % z.items.length } : null));
        }
        return;
      }
      if (e.key === "Escape") {
        if (phase === "playing" || phase === "pending") return;
        e.preventDefault();
        playClick();
        if (selectedId) {
          setSelectedId(null);
          setChosenPouchIndex(null);
          return;
        }
        onClose?.();
        return;
      }
      if (phase === "playing" && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomState, phase, onClose, advance, selectedId, historyOpen, statusDetail]);

  async function act(payload, spell) {
    if (!canAct || !onAction || actingRef.current) return;
    actingRef.current = true;
    setError("");
    setNudge("");
    setZoomState(null);
    setPhase("pending");
    try {
      const res = await onAction(payload, lootRef.current);
      const nextLines = normalizeLog(res?.log);
      if (nextLines.length) setHistory((current) => [...current, ...nextLines].slice(-24));
      const pending = { battle: res?.battle || null, ended: Boolean(res?.ended), outcome: res?.outcome || null, spell };
      setSelectedId(null);
      setHoverId(null);
      setHoverAction(null);
      startPlayback(nextLines, pending);
    } catch (err) {
      actingRef.current = false;
      setError(err?.message ? tx(err.message) : t("咒语受阻，请稍后再试。"));
      playLockedTap();
      setPhase("idle");
    }
  }

  function castSpell(spell, explicitPouchIndex = null) {
    if (!canAct || !spell || spell.count <= 0 || castsLeft <= 0) return;
    playClick();
    const payload = { kind: "spell", spellId: spell.id };
    const idx = explicitPouchIndex !== null ? explicitPouchIndex : chosenPouchIndex;
    if (isTargetableSpell(spell, view) && typeof idx === "number") payload.targetPouchIndex = idx;
    setChosenPouchIndex(null);
    act(payload, spell);
  }

  function tapSpell(spell) {
    if (!canAct) return;
    if (spell.count <= 0 || castsLeft <= 0) {
      playLockedTap();
      setSelectedId(spell.id);
      return;
    }
    if (selectedId === spell.id) {
      castSpell(spell);
      return;
    }
    playClick();
    setNudge("");
    setSelectedId(spell.id);
    if (isTargetableSpell(spell, view)) {
      setChosenPouchIndex((cur) => (cur !== null ? cur : bestRevealedPouchIndex(view?.pouch?.cards)));
    } else {
      setChosenPouchIndex(null);
    }
  }

  function simple(kind) {
    if (!canAct) return;
    if (kind === "bow_arrow" && (Number(view?.player?.bowArrows) || 0) <= 0) return;
    if (kind === "pass" && !view?.canPass) return;
    playClick();
    act({ kind }, null);
  }

  function openPouchZoom(pouchIndex) {
    const cards = Array.isArray(view?.pouch?.cards) ? view.pouch.cards : [];
    const items = cards.map((c, idx) => (c && !c.hidden ? { ...c, pouchIndex: idx } : null)).filter(Boolean);
    const cursor = items.findIndex((it) => it.pouchIndex === pouchIndex);
    if (cursor >= 0) setZoomState({ source: "pouch", items, cursor });
  }

  function onPageCardTap(i) {
    if (targeting) {
      playClick();
      setChosenPouchIndex((prev) => (prev === i ? null : i));
      return;
    }
    playClick();
    openPouchZoom(i);
  }

  function openLootZoom(i) {
    const cards = Array.isArray(view?.loot?.cards) ? view.loot.cards : [];
    if (cards[i]) setZoomState({ source: "loot", items: cards, cursor: i });
  }

  function openArmoryZoom(i) {
    const items = Array.isArray(view?.activeArmory) ? view.activeArmory : [];
    if (items[i]) setZoomState({ source: "armory", items, cursor: i });
  }

  function onHandWheel(e) {
    const el = e.currentTarget;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) el.scrollLeft += e.deltaY;
  }

  if (!view) return null;

  const playing = phase === "playing";
  const line = playing ? lines[index] : lastLine;
  const lootCards = Array.isArray(view.loot?.cards) ? view.loot.cards : [];
  const pouchCards = Array.isArray(view.pouch?.cards) ? view.pouch.cards : [];
  const hasLoot = lootCards.length > 0 || (Number(view.loot?.coins) || 0) > 0;
  const turn = Math.max(1, Number(view.turn) || 1);
  const maxTurns = Math.max(turn, Number(view.maxTurns) || 5);
  const fleePct = Math.max(0, Math.min(100, Number(view.fleeChance) || 0));
  const lockedCard = chosenPouchIndex !== null ? pouchCards[chosenPouchIndex] : null;
  const activeLogText = (playing ? lines[index]?.text : lastLine?.text) || "";
  const charging = Boolean(view.intent?.charged) || fx.foe === "charge";
  const stunned = Boolean(view.npcStatus?.stunned) || fx.foe === "stun";
  const maxAlert = Math.max(1, Number(view.maxAlert) || 3);
  const alertVal = Math.max(0, Math.min(maxAlert, Number(view.alert) || 0));
  const exposed = Boolean(view.alertExposed || alertVal >= maxAlert || charging);
  const hiddenLeft = pouchCards.some((c) => c?.hidden);
  const hasPeek = hand.some((s) => s.group === "peek" && s.count > 0);
  const hasEscape = hand.some((s) => s.group === "escape" && s.count > 0);
  const hasReflectReady = exposed && !stunned && hand.some((s) => isReflectSpell(s, view));
  const lastCardLeft = pouchCards.length === 1;

  const alertPreview = canAct
    ? computeAlertPreview({ spell: previewSpell, hoverAction, view, maxAlert, exposed, stunned, t })
    : null;

  let foeMood = "idle";
  if (fx.foe === "hit") foeMood = "hurt";
  else if (stunned) foeMood = "stun";
  else if (fx.foe === "charge") foeMood = "angry";
  else if (fx.me === "hit") foeMood = "smug";
  else if (fx.foe === "guard" || fx.foe === "peek") foeMood = "focus";
  else if (fx.me === "block" || fx.me === "guard" || fx.me === "flee") foeMood = "angry";
  else if (fx.me === "miss") foeMood = "smug";
  else if (pouchCards.length <= 1 && !view.npcStatus?.wall) foeMood = "scared";
  else if (exposed || alertVal >= 2) foeMood = "angry";

  let hint = "";
  if (nudge) hint = nudge;
  else if (view.canPass) hint = t("模型王加持：还能再打 1 张咒语，或结束本拍。");
  else if (hasReflectReady) hint = t("破绽已露！打出「反射」即可一击反杀完胜收网！");
  else if (lastCardLeft) hint = t("对手卡页仅剩最后 1 张：偷空即可完胜并收光钱袋！");
  else if (hasLoot && hasEscape) hint = t("战利品已到手！继续贪空卡页，或打「跑」类咒语 100% 带赃脱身。");
  else if (hiddenLeft && hasPeek && revealedCount === 0) hint = t("先用「看」类咒语翻开对手卡页，再挑稀卡下手。");
  else if (hand.length === 0) hint = t("手头没有对决咒语：用「破壁/敲钱挑衅」控场，或「徒步逃跑」脱身。");
  else hint = t("点选咒语预览警戒变化 · 再点一次施放");

  const selectedName = selected ? cardNameById(selected.id, selected.name) : "";
  const lockedCardName = lockedCard && !lockedCard.hidden ? cardNameById(lockedCard.id, lockedCard.name) : "";
  const castLabel = !selected
    ? t("选择咒语")
    : selected.count <= 0
      ? t("已用完")
      : isReflectSpell(selected, view) && exposed && !stunned
        ? t("反杀「{name}」", { name: selectedName })
        : targeting && lockedCard && !lockedCard.hidden
          ? t("偷走「{name}」", { name: lockedCardName })
          : t("施放「{name}」", { name: selectedName });
  const castDisabled = !canAct || !selected || selected.count <= 0 || castsLeft <= 0;

  const strikeIsBreak = Boolean(view.npcStatus?.wall);
  const strikeWillExpose = !strikeIsBreak && alertVal === maxAlert - 1;
  const strikeLabel = strikeIsBreak ? t("破壁奇袭") : t("敲钱挑衅");
  const strikeSub = strikeIsBreak ? t("碎壁+震晕") : strikeWillExpose ? t("→ 逼出破绽!") : t("撞钱+警戒");

  function spellCallout(s) {
    if (exposed && !stunned && isReflectSpell(s, view)) return { label: t("反杀！"), tone: "kill" };
    if (lastCardLeft && POUCH_SWEEP_STEAL_IDS.has(String(s.id))) return { label: t("洗劫完胜"), tone: "sweep" };
    if (s.group === "escape" && hasLoot) return { label: t("带赃跑"), tone: "escape" };
    return null;
  }

  const localizedFoeName = tx(view.name || "");
  const localizedFoeTitle = tx(view.title || "");

  return (
    <div
      className={
        "ds-stage" +
        (phase === "ended" ? " is-ended" : "") +
        (playing ? " is-playing" : "") +
        (phase === "pending" ? " is-pending" : "") +
        (fx.me === "flee" ? " is-warp" : "") +
        (fx.me === "hit" ? " is-hurt" : "") +
        (fx.me === "reflect" ? " is-reflect" : "")
      }
      style={{ "--foe-accent": foeAccent(view.portraitKey) }}
      role="dialog"
      aria-modal="true"
      aria-label={t("猎人咒语对决 · {name}", { name: localizedFoeName })}
    >
      <div className="ds-backdrop" aria-hidden="true" />
      <div className="ds-vignette" key={`v-${fx.me === "hit" || fx.me === "reflect" ? fx.key : "s"}`} aria-hidden="true" />

      <header className="ds-top">
        <button
          ref={closeRef}
          type="button"
          className="ds-close"
          disabled={phase === "pending" || playing}
          onClick={() => {
            playClick();
            onClose?.();
          }}
          aria-label={phase === "ended" ? t("离开对决") : battle.fromArena ? t("暂离对决（可从地图的战斗场继续）") : t("暂离对决（可在商店咒语袋继续）")}
        >
          <X size={16} aria-hidden="true" />
          <span>{phase === "ended" ? t("离开") : t("暂离")}</span>
        </button>
        <div className="ds-turn" aria-label={t("第 {turn} / {max} 拍", { turn, max: maxTurns })}>
          <span className="ds-turn-title">{t("猎人偷卡博弈")}</span>
          <span className="ds-turn-track">
            <span className="ds-turn-pips" aria-hidden="true">
              {Array.from({ length: maxTurns }, (_, i) => (
                <i key={i} className={i < turn - 1 ? "is-past" : i === turn - 1 ? "is-now" : ""} />
              ))}
            </span>
            <b>
              {turn}
              <small>{t("/{max} 拍", { max: maxTurns })}</small>
            </b>
          </span>
        </div>
        <span className="adv-purse ds-purse" data-coin-target="pulse" aria-label={coins == null ? t("钱包") : t("当前金币 {coins}", { coins })}>
          <Coin size="sm" />
          {coins != null && <b>{Number(coins).toLocaleString(numLocale(lang))}</b>}
        </span>
      </header>

      <main className="ds-board">
        <section className="ds-foe" aria-label={t("对手 {name}", { name: localizedFoeName })}>
          <PortraitStage
            portraitKey={view.portraitKey}
            name={view.name}
            mood={foeMood}
            fx={fx.foe}
            fxKey={fx.key}
            alert={alertVal}
            exposed={exposed}
            stunned={stunned}
            walled={Boolean(view.npcStatus?.wall)}
            charging={charging}
            floaters={floaters}
          />
          <div className="ds-foe-info">
            <div className="ds-nameplate">
              <b className="ds-foe-name">{localizedFoeName}</b>
              <small className="ds-foe-title">{localizedFoeTitle}</small>
            </div>
            <AlertTrack value={alertVal} max={maxAlert} exposed={exposed} preview={alertPreview} />
            <IntentRow intent={view.intent} charging={charging} exposed={exposed} />
            <FoeFlags npcStatus={view.npcStatus} npcBuffs={view.npcBuffs} onStatus={setStatusDetail} />
          </div>
        </section>

        <FeedLine
          line={line}
          pending={phase === "pending"}
          foeName={view.name}
          playing={playing}
          error={error}
          onAdvance={advance}
          onSkip={finishPlayback}
          onOpenHistory={() => setHistoryOpen(true)}
        />

        <PouchPage
          pouch={view.pouch}
          targeting={targeting}
          chosenIndex={chosenPouchIndex}
          onCardTap={onPageCardTap}
          onZoom={openPouchZoom}
          onHiddenTap={() => setNudge(t("这张卡还没翻开：先打出「看」类咒语（偷窥 / 透视 / 念视）翻开卡页。"))}
          pageRef={pageRef}
        />

        <LootTray
          view={view}
          lootRef={lootRef}
          bagRef={bagRef}
          pulseKey={lootPulseKey}
          onZoomLoot={openLootZoom}
          onZoomArmory={openArmoryZoom}
          activeLogText={activeLogText}
          meHit={fx.me === "hit"}
          onStatus={setStatusDetail}
        />
      </main>

      <footer className="ds-dock" aria-label={t("你的行动")}>
        <div className={"ds-info" + (previewSpell ? " is-" + (previewSpell.group || "steal") : " is-hint")}>
          {previewSpell ? (
            <div className="ds-info-copy">
              <div className="ds-info-head">
                <span className="ds-info-verb">{t(GROUP_LABEL[previewSpell.group] || "咒")}</span>
                <b className="ds-info-name">{cardNameById(previewSpell.id, previewSpell.name)}</b>
                <span className="ds-info-rank" data-rank={rankKey(previewSpell.rank)}>
                  {rankKey(previewSpell.rank)}
                </span>
                <span className="ds-info-count">{previewSpell.count > 0 ? `×${previewSpell.count}` : t("已用完")}</span>
              </div>
              <p className="ds-info-text"><CoinText text={previewSpell.text ? tx(previewSpell.text) : t(GROUP_FULL_LABEL[previewSpell.group] || "")} /></p>
              {previewSpell === selected && targeting && (
                <p className="ds-info-target">
                  <Crosshair size={12} aria-hidden="true" />
                  {lockedCard && !lockedCard.hidden ? t("目标：{name}", { name: lockedCardName }) : t("可在上方卡页点选目标")}
                </p>
              )}
            </div>
          ) : (
            <p className="ds-info-hint">{hint}</p>
          )}
          <button type="button" className="gi-btn ds-cast" disabled={castDisabled} onClick={() => castSpell(selected)}>
            {selected ? <SpellGroupGlyph group={selected.group || "steal"} size={17} /> : null}
            <span>{castLabel}</span>
          </button>
        </div>

        {(hand.length > 8 || castsLeft > 1) && (
          <div className="ds-filter" role="tablist" aria-label={t("按用途筛选咒语")}>
            {hand.length > 8 &&
              ["all", ...GROUP_KEYS]
                .filter((g) => g === "all" || (groupCounts[g] || 0) > 0)
                .map((g) => (
                  <button
                    key={g}
                    type="button"
                    role="tab"
                    aria-selected={filter === g}
                    className={"ds-filter-chip is-" + g + (filter === g ? " is-on" : "")}
                    onClick={() => {
                      playClick();
                      setFilter(g);
                    }}
                  >
                    {g === "all" ? t("全部") : t(GROUP_LABEL[g])}
                    <b>{groupCounts[g]}</b>
                  </button>
                ))}
            {castsLeft > 1 && <span className="ds-casts">{t("本拍可打 {count} 张", { count: castsLeft })}</span>}
          </div>
        )}

        {hand.length > 0 ? (
          <ul className="ds-hand" ref={handRef} onWheel={onHandWheel} aria-label={t("对决手牌")}>
            {shownHand.map((s) => (
              <SpellCard
                key={s.id}
                spell={s}
                selected={selectedId === s.id}
                callout={spellCallout(s)}
                disabled={!canAct}
                onHover={setHoverId}
                onTap={tapSpell}
              />
            ))}
          </ul>
        ) : null}

        <div className="ds-actions">
          <button
            type="button"
            className={"gi-btn gi-btn--coral ds-act ds-strike" + (strikeWillExpose ? " is-bait" : "")}
            disabled={!canAct}
            onMouseEnter={() => setHoverAction("strike")}
            onMouseLeave={() => setHoverAction(null)}
            onFocus={() => setHoverAction("strike")}
            onBlur={() => setHoverAction(null)}
            onClick={() => simple("strike")}
            title={
              strikeIsBreak
                ? t("免费基础动作：一拳砸碎对手防壁并震晕 1 回合")
                : t("免费基础动作：敲落 8–12 金币并挑衅对手（警戒 +1，可用于逼出 3/3 破绽）")
            }
          >
            <Swords size={17} aria-hidden="true" />
            <span>{strikeLabel}</span>
            <small>{strikeSub}</small>
          </button>
          <button
            type="button"
            className={"gi-btn gi-btn--paper ds-act ds-flee" + (fleePct >= 100 ? " is-sure" : "")}
            disabled={!canAct}
            onClick={() => simple("flee")}
            title={t("徒步脱身保留全部战利品（0 警戒松懈时 +15%）；失败会被对手反抢（「跑」类咒语 100% 必成）")}
          >
            <IntentGlyph kind="leave" size={17} />
            <span>{fleePct >= 100 ? t("安全脱身") : t("徒步逃跑")}</span>
            <b>{fleePct}%</b>
          </button>
          {Number(view.player?.bowArrows) > 0 && (
            <button
              type="button"
              className="gi-btn gi-btn--sea ds-act ds-bow"
              disabled={!canAct}
              onClick={() => simple("bow_arrow")}
              title={t("消耗 1 支挫折之弓箭矢施放「离开」，100% 带着全部战利品安全脱身")}
            >
              <IntentGlyph kind="leave" size={17} />
              <span>{t("挫折之箭")}</span>
              <b>×{view.player.bowArrows}</b>
            </button>
          )}
          {view.canPass && (
            <button type="button" className="gi-btn gi-btn--ghost ds-act ds-pass" disabled={!canAct} onClick={() => simple("pass")}>
              {t("结束本拍")}
            </button>
          )}
        </div>
      </footer>

      {zoomState && (
        <CardZoom
          zoomState={zoomState}
          byId={byId}
          bookState={bookState}
          canAct={canAct}
          castsLeft={castsLeft}
          chosenPouchIndex={chosenPouchIndex}
          targetableSpells={targetableSpells}
          onNavigate={(c) => setZoomState((z) => (z ? { ...z, cursor: c } : null))}
          onToggleLock={(i) => setChosenPouchIndex((prev) => (prev === i ? null : i))}
          onQuickSteal={(sp, i) => castSpell(sp, i)}
          onClose={() => setZoomState(null)}
        />
      )}

      {phase === "ended" && outcome && (
        <OutcomeCard
          outcome={outcome}
          portraitKey={view.portraitKey}
          foeName={view.name}
          keptPresetName={
            view.duelPresetId && bookState?.activePresetId && view.duelPresetId !== bookState.activePresetId
              ? bookState.presets?.[bookState.activePresetId]?.name || null
              : null
          }
          onClose={onClose}
          onReview={() => setHistoryOpen(true)}
        />
      )}

      {historyOpen && (
        <BattleReview
          lines={history}
          title={t("战斗回顾")}
          subtitle={t("按时间顺序查看本场夺卡战战报。")}
          labels={{ you: t("你"), npc: localizedFoeName, sys: t("战报") }}
          onClose={() => setHistoryOpen(false)}
        />
      )}
      <BattleStatusDetails
        status={statusDetail}
        sideLabel={statusDetail?.side === "npc" ? t("对手状态") : t("我方状态")}
        onClose={() => setStatusDetail(null)}
      />
    </div>
  );
}
