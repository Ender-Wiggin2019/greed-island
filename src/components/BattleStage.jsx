import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Shield,
  Sparkles,
  Swords,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Coin, Coins } from "./Coin";
import { CoinText } from "./CoinText";
import CardFace, { CardBack } from "./CardFace";
import {
  AdvLootBagGlyph,
  BattleStatusGlyph,
  HunterBustGlyph,
  IntentGlyph,
  NpcPortraitGlyph,
  SpellGroupGlyph,
} from "./IslandGlyphs";
import { thumbURL } from "../game";
import { getCatalogCard } from "../domain/cards-catalog.ts";
import { getPrimaryAffixView } from "../domain/widgets-engine.ts";
import { getRarityTier } from "../utils/rarity";
import { prefersReducedMotion } from "../utils/coin-fx";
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
 * 猎人咒语对决 · BattleStage (Heist Duel Redesign)
 *
 * Core loop:
 *  - Read opponent's binder page (subtle rarity aura + NEW star even face-down)
 *  - Cast Peek spells -> cards flip open -> CLICK any revealed card to ZOOM IN
 *    for full HD CardFace inspection, Book! effect preview, prev/next browsing,
 *    and direct 1-click "Lock / Steal Now" action (click/Esc to zoom out)
 *  - 4-verb 1-click console: 看(peek) · 抢(steal) · 反(guard) · 跑(escape)
 *  - Free base action「物理奇袭」(strike) + risky「徒步逃跑 xx%」
 *  - Active Book! Armory cards displayed & highlighted inline without a new slot
 * ========================================================================== */

const BEAT_MS_FAST = 440;
const BEAT_MS_NORMAL = 600;
const BEAT_MS_IMPACT = 760;

const GROUP_LABEL = { peek: "看", steal: "抢", guard: "反", escape: "跑" };
const GROUP_FULL_LABEL = { peek: "窥探看牌", steal: "偷牌干扰", guard: "防御反制", escape: "必成脱身" };
const GROUP_ORDER = { peek: 0, steal: 1, guard: 2, escape: 3 };
const TARGETABLE_STEAL_IDS = new Set(["1007", "1021", "1011", "1008", "1018"]);
const WARP_ESCAPE_IDS = new Set(["1039", "1009", "1016", "1012", "1013", "1014"]);

const ALERT_STAGES = [
  { label: "松懈", tone: "calm" },
  { label: "警觉", tone: "warn" },
  { label: "暴怒", tone: "hot" },
  { label: "破绽", tone: "max" },
];

const OUTCOMES = {
  win: { title: "完胜收网", tone: "win", sub: "对手彻底失势，卡页与钱袋全部归你" },
  escaped: { title: "满载脱身", tone: "escape", sub: "你拎着全部战利品成功脱身" },
  left: { title: "对手撤退", tone: "left", sub: "对手退场，已抢到的战利品归你" },
  truce: { title: "握手言和", tone: "truce", sub: "双方收手，平分对手半数钱袋" },
  lost_loot: { title: "战利品散落", tone: "lost", sub: "被左迁送走，本场战利品未能带走" },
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
  npcHeal: /调整呼吸|气势回升/,
  npcPeek: /盯上/,
  npcCharge: /凝聚|蓄力|越聚越浓|解放/,
  npcStun: /震住|动弹不得|失神|愣住|失衡/,
  npcBlocked: /挡下了你的/,
  youHit: /得手|摸走|偷走|夺走|命中|砸落|征收|复制出|换走|换来|看穿|一览无余|锁定|缠上|晃了晃|连退|被逐出|掉下|奇袭|吸走|吸来|洗劫/,
  youGuard: /防壁|城门|反射之光|暗幕|圣水|坚牢|化作/,
  youFlee: /转身就跑|甩开|送到了岛上|闪跃|传回|随机脱身|同行|再来|漂流/,
  youFail: /被他拦住|扑了个空|没有可|空空/,
  sysBlock: /挡下|护住|扑了个空|失效|替你|挡住|掉包|替挡/,
  sysReflect: /反射|反劈|反手|反杀/,
  sysHit: /破甲|无视|破盾|破壁|碎了|震住|一锤|转嫁|叼来|射落|翻倍|撕碎|震晕/,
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
    if (RE.npcHeal.test(t)) return "foeHeal";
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
  // Drop redundant "你施放了「X」" lead-in line when the very next line already narrates the exact result,
  // keeping each action crisp (1–2 punchy beats instead of 4 slow lines).
  return raw.filter((line, idx) => {
    if (line.tone === "cast" && raw[idx + 1] && raw[idx + 1].who === "you") return false;
    return true;
  });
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

/* ---------------------------------------------------------------------------
 * Subcomponents
 * ------------------------------------------------------------------------- */

function Art({ id, variant = "normal" }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [id, variant]);
  return (
    <span className="adv-art">
      {!failed && <img src={thumbURL(id, variant)} alt="" loading="lazy" draggable="false" onError={() => setFailed(true)} />}
    </span>
  );
}

function AlertAndResolveBar({ alert = 0, maxAlert = 3, resolve = 4, maxResolve = 4 }) {
  const safeAlertMax = Math.max(1, Number(maxAlert) || 3);
  const a = Math.max(0, Math.min(safeAlertMax, Number(alert) || 0));
  const stage = ALERT_STAGES[Math.min(ALERT_STAGES.length - 1, a)] || ALERT_STAGES[0];
  const safeResMax = Math.max(1, Number(maxResolve) || 1);
  const r = Math.max(0, Math.min(safeResMax, Number(resolve) || 0));

  return (
    <div className="bt-meters">
      <div
        className={"bt-alert is-" + stage.tone}
        role="meter"
        aria-label={`对手警戒 ${a} / ${safeAlertMax}（${stage.label}）`}
        aria-valuemin={0}
        aria-valuemax={safeAlertMax}
        aria-valuenow={a}
      >
        <span className="bt-alert-tag">警戒</span>
        <span className="bt-alert-pips" aria-hidden="true">
          {Array.from({ length: safeAlertMax }, (_, i) => (
            <i key={i} className={i < a ? "is-on" : ""} />
          ))}
        </span>
        <b className="bt-alert-state">{stage.label}</b>
      </div>

      <div
        className={"bt-resolve-mini" + (r <= 1 ? " is-low" : "")}
        role="meter"
        aria-label={`对手气势 ${r} / ${safeResMax}`}
        aria-valuemin={0}
        aria-valuemax={safeResMax}
        aria-valuenow={r}
        title="打空对手气势或洗劫空卡页即可完胜"
      >
        <span className="bt-resolve-mini-label">气势</span>
        <span className="bt-resolve-mini-track" style={{ "--seg": safeResMax }}>
          {Array.from({ length: safeResMax }, (_, i) => (
            <i key={i} className={i < r ? "is-on" : ""} />
          ))}
        </span>
        <b>{r}/{safeResMax}</b>
      </div>
    </div>
  );
}

function PouchPageStrip({
  pouch,
  canAct,
  canLockTarget,
  chosenIndex,
  onChoose,
  onZoomPouch,
  onHiddenTap,
}) {
  const cards = Array.isArray(pouch?.cards) ? pouch.cards : [];
  const coins = pouch?.coins;
  const hasVisibleCard = cards.some((c) => c && !c.hidden);

  return (
    <div className="bt-pouch-page" aria-label="对手卡页">
      <div className="bt-pouch-head">
        <span className="bt-pouch-label">对手卡页</span>
        <span className={"bt-pouch-coins" + (coins == null ? " is-hidden" : "")}>
          <Coin size="xs" />
          <b>{coins == null ? "？" : Number(coins).toLocaleString("zh-CN")}</b>
        </span>
        {pouch?.topRank && (
          <span className="bt-pouch-top" data-rank={rankKey(pouch.topRank)}>
            最高 {rankKey(pouch.topRank)}
          </span>
        )}
        {pouch?.hasNew && (
          <span className="bt-pouch-new-hint">
            <Sparkles size={11} aria-hidden="true" />
            藏有未收录新卡
          </span>
        )}
      </div>

      <ul className="bt-pouch-grid">
        {cards.map((c, i) => {
          if (c?.hidden) {
            const auraTier = getRarityTier({ rank: c.auraRank || "C" });
            return (
              <li key={`h-${i}`} className="bt-pouch-item">
                <button
                  type="button"
                  className={"bt-pocket-card is-back" + (c.isAlt ? " is-alt-aura" : "")}
                  data-rank={rankKey(c.auraRank)}
                  aria-label={`未翻开的口袋卡（隐约透出 ${rankKey(c.auraRank)} 级光晕）`}
                  title="先打出看牌咒语（偷窥/透视/念视）即可翻开并放大查看"
                  onClick={() => {
                    playLockedTap();
                    onHiddenTap?.();
                  }}
                >
                  <CardBack auraTier={auraTier} isAlt={Boolean(c.isAlt)} compact />
                  {c.isNew && <span className="bt-new-pill">NEW</span>}
                  <span className="bt-back-rank-dot" data-rank={rankKey(c.auraRank)} aria-hidden="true" />
                </button>
              </li>
            );
          }

          const locked = chosenIndex === i;
          return (
            <li key={`${c.id}-${i}`} className="bt-pouch-item">
              <div className={"bt-pocket-wrap" + (locked ? " is-locked" : "")}>
                <button
                  type="button"
                  className={"bt-pocket-card is-revealed" + (locked ? " is-chosen-target" : "")}
                  data-rank={rankKey(c.rank)}
                  aria-label={`点击放大查看：${c.name || c.id}（${rankKey(c.rank)} 级${c.isNew ? "，图鉴未收录" : ""}）`}
                  onClick={() => {
                    playClick();
                    onZoomPouch?.(i);
                  }}
                >
                  <Art id={c.id} variant={c.variant} />
                  {c.isNew && <span className="bt-new-pill">NEW</span>}
                  <span className="bt-zoom-chip" aria-hidden="true">
                    <ZoomIn size={11} />
                  </span>
                  <span className="bt-pocket-foot">
                    <b className="bt-pocket-name">{c.name || c.id}</b>
                    <i className="bt-pocket-rank" data-rank={rankKey(c.rank)}>
                      {rankKey(c.rank)}
                    </i>
                  </span>
                </button>
                {canAct && canLockTarget && (
                  <button
                    type="button"
                    className={"bt-lock-pin" + (locked ? " is-on" : "")}
                    aria-pressed={locked}
                    aria-label={locked ? `取消锁定 ${c.name}` : `锁定 ${c.name} 为偷窃目标`}
                    title={locked ? "已锁定为下次偷窃目标（点击取消）" : "锁定为下次偷窃目标"}
                    onClick={(e) => {
                      e.stopPropagation();
                      playClick();
                      onChoose?.(locked ? null : i);
                    }}
                  >
                    <Crosshair size={12} aria-hidden="true" />
                    <span>{locked ? "已锁" : "锁定"}</span>
                  </button>
                )}
              </div>
            </li>
          );
        })}
        {cards.length === 0 && <li className="bt-pouch-empty">对手卡页已洗劫一空</li>}
      </ul>

      {hasVisibleCard && (
        <p className="bt-pouch-tip">
          <ZoomIn size={12} aria-hidden="true" />
          点击已翻开卡牌放大端详 · 放大页可直接偷走或锁定目标
        </p>
      )}
    </div>
  );
}

/**
 * Click-to-zoom lightbox for opponent's revealed card page, player's loot bag,
 * or active Book! armory cards. Click the card, backdrop, 「缩小」 button, or Esc to zoom out.
 */
function OpponentPageZoom({
  zoomState,
  byId,
  bookState,
  canAct,
  castsLeft,
  chosenPouchIndex,
  targetableSpells,
  onNavigate,
  onToggleLock,
  onQuickSteal,
  onClose,
}) {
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
  const variant = entry.variant === "alt" ? "alt" : "normal";
  const exp = Number(bookState?.cardExp?.[String(entry.id)]) || 0;
  const primary = getPrimaryAffixView(fullCard, { exp, hasAltArt: variant === "alt" });
  const isPouch = source === "pouch";
  const pouchIndex = entry.pouchIndex;
  const isLocked = isPouch && chosenPouchIndex === pouchIndex;
  const hasMultiple = items.length > 1;

  const sourceTag =
    source === "pouch" ? "对手卡页 · 放大端详" : source === "loot" ? "战利品袋 · 放大端详" : "Book! 出战武装 · 放大端详";

  return (
    <div
      className="bt-zoom-veil"
      role="dialog"
      aria-modal="true"
      aria-label={`放大查看卡牌：${fullCard.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          playClick();
          onClose();
        }
      }}
    >
      <div className="bt-zoom-shell">
        <div className="bt-zoom-bar">
          <span className="bt-zoom-eyebrow">{sourceTag}</span>
          {hasMultiple && (
            <span className="bt-zoom-counter">
              {safeIdx + 1} / {items.length}
            </span>
          )}
          <button
            ref={closeBtnRef}
            type="button"
            className="bt-zoom-close"
            onClick={() => {
              playClick();
              onClose();
            }}
          >
            <ZoomOut size={16} aria-hidden="true" />
            <span>缩小返回</span>
          </button>
        </div>

        <div className="bt-zoom-stage">
          {hasMultiple && (
            <button
              type="button"
              className="bt-zoom-nav is-prev"
              aria-label="上一张卡"
              onClick={() => {
                playClick();
                onNavigate((safeIdx - 1 + items.length) % items.length);
              }}
            >
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
          )}

          <div
            className="bt-zoom-card-frame"
            role="button"
            tabIndex={0}
            aria-label="点击卡牌缩小返回对决"
            title="点击卡牌缩小返回对决"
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
            <span className="bt-zoom-click-hint">
              <ZoomOut size={12} aria-hidden="true" />
              点击卡牌缩小
            </span>
          </div>

          {hasMultiple && (
            <button
              type="button"
              className="bt-zoom-nav is-next"
              aria-label="下一张卡"
              onClick={() => {
                playClick();
                onNavigate((safeIdx + 1) % items.length);
              }}
            >
              <ChevronRight size={22} aria-hidden="true" />
            </button>
          )}

          <aside className="bt-zoom-info gi-paper">
            <div className="bt-zoom-head">
              <span className="bt-zoom-num">№ {fullCard.number || fullCard.id}</span>
              <span className="bt-zoom-rank" data-rank={rankKey(fullCard.rank || entry.rank)}>
                {rankKey(fullCard.rank || entry.rank)} 级
              </span>
              {variant === "alt" && <span className="bt-zoom-alt-pill">全幅异画</span>}
            </div>

            <h3 className="bt-zoom-name">{fullCard.name}</h3>

            {isPouch && (
              <div className={"bt-zoom-dex " + (entry.isNew ? "is-new" : "is-owned")}>
                {entry.isNew
                  ? "图鉴未收录 · 抢到手立即解锁新图鉴"
                  : `图鉴已收录 · 当前持有 ×${Math.max(1, Number(entry.ownedCopies) || 1)}（再得可推进突破）`}
              </div>
            )}

            {primary?.effectLine && (
              <div className="bt-zoom-effect">
                <small>Book! 出战效果</small>
                <p>{primary.effectLine}</p>
              </div>
            )}

            {isPouch && canAct && castsLeft > 0 && (
              <div className="bt-zoom-actions">
                <button
                  type="button"
                  className={"gi-btn gi-btn--paper bt-zoom-lock-btn" + (isLocked ? " is-locked" : "")}
                  onClick={() => {
                    playClick();
                    onToggleLock(pouchIndex);
                  }}
                >
                  <Crosshair size={16} aria-hidden="true" />
                  <span>{isLocked ? "已锁定目标（点此取消）" : "锁定为偷窃目标"}</span>
                </button>

                {targetableSpells.length > 0 && (
                  <div className="bt-zoom-steals">
                    <small>立即指定偷取这张卡</small>
                    <div className="bt-zoom-steal-row">
                      {targetableSpells.map((sp) => (
                        <button
                          key={sp.id}
                          type="button"
                          className="gi-btn bt-zoom-steal-btn"
                          onClick={() => onQuickSteal(sp, pouchIndex)}
                        >
                          <SpellGroupGlyph group="steal" size={15} />
                          <span>用「{sp.name}」偷走</span>
                          <em>×{sp.count}</em>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <p className="bt-zoom-footnote">点击卡牌、空白处或按 Esc 缩小返回</p>
          </aside>
        </div>

        {hasMultiple && (
          <div className="bt-zoom-dots" role="tablist" aria-label="切换查看本页其他卡牌">
            {items.map((it, idx) => (
              <button
                key={`${it.id}-${idx}`}
                type="button"
                role="tab"
                aria-selected={idx === safeIdx}
                className={"bt-zoom-dot" + (idx === safeIdx ? " is-now" : "")}
                onClick={() => {
                  playClick();
                  onNavigate(idx);
                }}
                aria-label={`查看 ${it.name || it.id}`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function IntentBubble({ intent, fx }) {
  const known = Boolean(intent);
  const kind = intent?.kind || "unknown";
  return (
    <div
      className={
        "bt-intent" +
        (known ? " is-" + kind : " is-unknown") +
        (intent?.charged ? " is-charged" : "") +
        (fx === "foeCharge" ? " is-flare" : "")
      }
      role="status"
      aria-label={known ? `对手下一步：${intent.label}` : "对手下一步：看不透"}
    >
      <span className="bt-intent-icon" aria-hidden="true">
        {known ? <IntentGlyph kind={kind} size={18} /> : <b>？</b>}
      </span>
      <span className="bt-intent-copy">
        <small>对手预告</small>
        <span className="bt-intent-label">{known ? intent.label : "未知意图"}</span>
      </span>
    </div>
  );
}

function StatusPips({ status, hasFakeDecoy }) {
  const list = Array.isArray(status) ? status : [];
  if (list.length === 0 && !hasFakeDecoy) return null;
  return (
    <ul className="bt-status" aria-label="你的防护">
      {list.map((s) => (
        <li key={s.kind} className={"bt-pip is-" + s.kind} title={s.label}>
          <BattleStatusGlyph kind={s.kind} size={14} />
          <span className="bt-pip-label">{s.label}</span>
          {s.kind !== "fortress" && <b>{s.count}</b>}
        </li>
      ))}
      {hasFakeDecoy && (
        <li className="bt-pip is-decoy" title="手头持有「1020 赝品」，遭对手偷窃时有概率暗中掉包并震晕对手">
          <Shield size={13} aria-hidden="true" />
          <span className="bt-pip-label">赝品诱饵</span>
        </li>
      )}
    </ul>
  );
}

function ArmoryStrip({ items, activeLogText, onZoomArmory }) {
  if (!Array.isArray(items) || items.length === 0) return null;
  return (
    <div className="bt-armory-strip" aria-label="Book! 出战武装生效中">
      <span className="bt-armory-head">
        <Shield size={12} aria-hidden="true" />
        Book! 武装
      </span>
      <ul className="bt-armory-list">
        {items.map((a, idx) => {
          const triggered = Boolean(activeLogText && a.name && activeLogText.includes(a.name));
          return (
            <li key={a.id}>
              <button
                type="button"
                className={"bt-armory-chip" + (triggered ? " is-triggered" : "")}
                title={`${a.name}（${a.effectLine}）· 点击放大查看`}
                onClick={() => {
                  playClick();
                  onZoomArmory?.(idx);
                }}
              >
                <Art id={a.id} />
                <span className="bt-armory-name">{a.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SpellCard({ spell, disabled, hasLoot, onHover, onCast }) {
  const group = spell.group || "steal";
  const highlightEscape = group === "escape" && hasLoot && spell.count > 0;
  return (
    <li>
      <button
        type="button"
        className={
          "bt-spell is-" +
          group +
          (spell.count <= 0 ? " is-empty" : "") +
          (highlightEscape ? " is-escape-ready" : "")
        }
        data-rank={rankKey(spell.rank)}
        disabled={disabled}
        aria-label={`${spell.name}（${rankKey(spell.rank)} 级 · ${GROUP_FULL_LABEL[group] || "咒语"}）×${spell.count}：${spell.text || ""}`}
        onMouseEnter={() => onHover?.(spell)}
        onFocus={() => onHover?.(spell)}
        onMouseLeave={() => onHover?.(null)}
        onBlur={() => onHover?.(null)}
        onClick={() => onCast(spell)}
      >
        <Art id={spell.id} />
        <span className="bt-spell-verb">{GROUP_LABEL[group] || "咒"}</span>
        <span className="bt-spell-rank" data-rank={rankKey(spell.rank)}>
          {rankKey(spell.rank)}
        </span>
        {spell.count !== 1 && (
          <span className="bt-spell-count" aria-hidden="true">
            {spell.count > 0 ? `×${spell.count}` : "用完"}
          </span>
        )}
        {highlightEscape && <span className="bt-escape-tag">带赃跑</span>}
        <span className="bt-spell-name">
          <SpellGroupGlyph group={group} size={11} />
          {spell.name}
        </span>
      </button>
    </li>
  );
}

function OutcomeCard({ outcome, onClose }) {
  const btnRef = useRef(null);
  useEffect(() => {
    const raf = requestAnimationFrame(() => btnRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(raf);
  }, []);
  const meta = OUTCOMES[outcome?.result] || OUTCOMES.left;
  const coins = Math.max(0, Number(outcome?.coins) || 0);
  const cards = Array.isArray(outcome?.cards) ? outcome.cards : [];
  const lost = Math.max(0, Number(outcome?.walletLost) || 0);
  const nothing = coins <= 0 && cards.length === 0;
  const text = nothing && outcome?.result === "escaped" ? "你成功脱身了。" : cleanText(outcome?.text || meta.sub);

  return (
    <div className="bt-outcome-veil" role="dialog" aria-modal="true" aria-label={`对决结束：${meta.title}`}>
      <div className={"bt-outcome gi-paper is-" + meta.tone}>
        <span className="bt-outcome-stamp">{meta.title}</span>
        <p className="bt-outcome-text">
          <CoinText text={text} />
        </p>
        <div className="bt-outcome-gains">
          {coins > 0 && (
            <span className="bt-gain-coins">
              <Coins value={coins} sign="+" size="md" />
            </span>
          )}
          {cards.map((c, i) => (
            <span key={`${c.id}-${i}`} className="bt-gain-card" style={{ "--i": i }}>
              <Art id={c.id} variant={c.variant} />
              {c.variant === "alt" && <i className="bt-gain-alt">全幅</i>}
            </span>
          ))}
          {nothing && <span className="bt-gain-none">这一场没带走战利品</span>}
        </div>
        {lost > 0 && (
          <p className="bt-outcome-lost">
            途中被顺走 <Coins value={lost} size="xs" />
          </p>
        )}
        <button
          ref={btnRef}
          type="button"
          className="gi-btn gi-btn--lg bt-outcome-btn"
          onClick={() => {
            playClick();
            onClose?.();
          }}
        >
          {nothing ? "离开" : "收下战利品"}
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Main Stage
 * ------------------------------------------------------------------------- */

export default function BattleStage({ battle, byId, coins = null, bookState = null, onAction, onClose }) {
  const [view, setView] = useState(battle || null);
  const [phase, setPhase] = useState("idle"); // idle | pending | playing | ended
  const [lines, setLines] = useState([]);
  const [index, setIndex] = useState(0);
  const [hoveredSpell, setHoveredSpell] = useState(null);
  const [chosenPouchIndex, setChosenPouchIndex] = useState(null);
  const [zoomState, setZoomState] = useState(null); // { source: "pouch"|"loot"|"armory", items, cursor }
  const [outcome, setOutcome] = useState(null);
  const [error, setError] = useState("");
  const [nudge, setNudge] = useState("");
  const [fx, setFx] = useState({ foe: null, me: null, key: 0 });
  const [resolveOverride, setResolveOverride] = useState(null);
  const [lootPulseKey, setLootPulseKey] = useState(0);
  const [lastLine, setLastLine] = useState(null);

  const pendingRef = useRef(null);
  const actingRef = useRef(false);
  const linesRef = useRef([]);
  const indexRef = useRef(0);
  const phaseRef = useRef("idle");
  const prevLootCountRef = useRef(0);
  const lootRef = useRef(null);
  const closeRef = useRef(null);
  const handRef = useRef(null);
  const seenSpellsRef = useRef(new Map());
  const reduced = useMemo(() => prefersReducedMotion(), []);
  phaseRef.current = phase;

  useEffect(() => {
    if (!battle) return;
    setView((cur) => {
      if (!cur || cur.id !== battle.id) return battle;
      return phaseRef.current === "idle" ? battle : cur;
    });
  }, [battle]);

  // Clear stale chosenPouchIndex whenever opponent pouch shrinks or resets
  useEffect(() => {
    const cards = view?.pouch?.cards || [];
    if (chosenPouchIndex !== null && (!cards[chosenPouchIndex] || cards[chosenPouchIndex].hidden)) {
      setChosenPouchIndex(null);
    }
  }, [view?.pouch?.cards, chosenPouchIndex]);

  // Pulse loot bag whenever a new card or coin arrives!
  useEffect(() => {
    const count = (view?.loot?.cards?.length || 0) + (view?.loot?.coins > 0 ? 1 : 0);
    if (count > prevLootCountRef.current) {
      setLootPulseKey((k) => k + 1);
    }
    prevLootCountRef.current = count;
  }, [view?.loot?.cards?.length, view?.loot?.coins]);

  /* Scroll lock, focus in, focus back out. */
  useEffect(() => {
    const prev = document.body.style.overflow;
    const prevFocus = document.activeElement;
    document.body.style.overflow = "hidden";
    const raf = requestAnimationFrame(() => {
      const first = handRef.current?.querySelector("button:not(:disabled)");
      (first || closeRef.current)?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prev;
      if (prevFocus instanceof HTMLElement && prevFocus !== document.body && prevFocus.isConnected) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  /* Intro greeting: show immediately without blocking input! */
  useEffect(() => {
    const intro = normalizeLog(battle?.log);
    if (intro.length) setLastLine(intro[intro.length - 1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Battle hand: keep spells seen this duel, sorted into 4 crisp verb groups (看·抢·反·跑). */
  const hand = useMemo(() => {
    const seen = seenSpellsRef.current;
    const now = new Map((view?.spells || []).map((s) => [s.id, s]));
    for (const s of now.values()) seen.set(s.id, s);
    return [...seen.values()]
      .map((s) => ({ ...s, count: now.get(s.id)?.count ?? 0 }))
      .sort(
        (a, b) =>
          (a.count > 0 ? 0 : 1) - (b.count > 0 ? 0 : 1) ||
          (GROUP_ORDER[a.group] ?? 9) - (GROUP_ORDER[b.group] ?? 9) ||
          String(a.id).localeCompare(String(b.id)),
      );
  }, [view?.spells]);

  const castsLeft = Number(view?.castsLeft ?? 1);
  const canAct = phase === "idle" && Boolean(view) && !outcome;

  const targetableSpells = useMemo(() => {
    const allowAllSteals = Boolean(view?.player?.stealChooseCard);
    return hand.filter(
      (s) =>
        s.count > 0 &&
        (s.canTargetPouch || TARGETABLE_STEAL_IDS.has(String(s.id)) || (allowAllSteals && String(s.id) === "1006")),
    );
  }, [hand, view?.player?.stealChooseCard]);

  const finishPlayback = useCallback(() => {
    if (phaseRef.current === "ended") return;
    const pending = pendingRef.current;
    pendingRef.current = null;
    actingRef.current = false;
    setResolveOverride(null);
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

  /* Fast beat auto-advance (no sluggish per-character typing!). */
  useEffect(() => {
    if (phase !== "playing") return undefined;
    const line = lines[index];
    if (!line) return undefined;
    const isImpact = ["reflect", "hitFoe", "hitMe", "flee"].includes(line.tone);
    const delay = reduced
      ? 360
      : isImpact
        ? BEAT_MS_IMPACT
        : line.who === "sys"
          ? BEAT_MS_FAST
          : BEAT_MS_NORMAL;
    const t = setTimeout(advance, delay);
    return () => clearTimeout(t);
  }, [phase, lines, index, advance, reduced]);

  /* Line entry: instant visual FX + sound. */
  useEffect(() => {
    if (phase !== "playing") return;
    const line = lines[index];
    if (!line) return;
    setLastLine(line);
    const pending = pendingRef.current;
    const tone = line.tone;
    let foe = null;
    let me = null;
    switch (tone) {
      case "cast": {
        me = "cast";
        const spell = pending?.spell;
        playSpellCast(castSound(spell?.id, spell?.group), -0.3);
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
      case "foeHeal":
        foe = "heal";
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
    if (foe === "hit" || foe === "heal") {
      const nextResolve = pending?.battle
        ? pending.battle.resolve
        : pending?.ended && pending?.outcome?.result === "win" ? 0 : null;
      if (nextResolve != null) setResolveOverride(nextResolve);
    }
    if (foe || me) setFx((f) => ({ foe, me, key: f.key + 1 }));
  }, [phase, index, lines]);

  /* Keyboard handling: Zoom modal takes priority (Esc closes zoom, Left/Right browses page). */
  useEffect(() => {
    const onKey = (e) => {
      if (zoomState) {
        if (e.key === "Escape") {
          e.preventDefault();
          playClick();
          setZoomState(null);
        } else if (e.key === "ArrowLeft" && zoomState.items.length > 1) {
          e.preventDefault();
          playClick();
          setZoomState((z) => (z ? { ...z, cursor: (z.cursor - 1 + z.items.length) % z.items.length } : null));
        } else if (e.key === "ArrowRight" && zoomState.items.length > 1) {
          e.preventDefault();
          playClick();
          setZoomState((z) => (z ? { ...z, cursor: (z.cursor + 1) % z.items.length } : null));
        }
        return;
      }
      if (e.key === "Escape") {
        if (phase === "playing" || phase === "pending") return;
        e.preventDefault();
        playClick();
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
  }, [zoomState, phase, onClose, advance]);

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
      const ended = Boolean(res?.ended);
      const pending = { battle: res?.battle || null, ended, outcome: res?.outcome || null, spell };
      startPlayback(nextLines, pending);
    } catch (err) {
      actingRef.current = false;
      setError(err?.message || "咒语受阻，请稍后再试。");
      playLockedTap();
      setPhase("idle");
    }
  }

  function castSpell(spell, explicitPouchIndex = null) {
    if (!canAct || spell.count <= 0 || castsLeft <= 0) return;
    playClick();
    const payload = { kind: "spell", spellId: spell.id };
    const idxToUse = explicitPouchIndex !== null ? explicitPouchIndex : chosenPouchIndex;
    const isTargetable =
      spell.canTargetPouch ||
      TARGETABLE_STEAL_IDS.has(String(spell.id)) ||
      (view?.player?.stealChooseCard && String(spell.id) === "1006");
    if (isTargetable && typeof idxToUse === "number") {
      payload.targetPouchIndex = idxToUse;
      setChosenPouchIndex(null);
    }
    act(payload, spell);
  }

  function doStrike() {
    if (!canAct) return;
    playClick();
    act({ kind: "strike" }, null);
  }

  function shootBowArrow() {
    if (!canAct || (Number(view?.player?.bowArrows) || 0) <= 0) return;
    playClick();
    act({ kind: "bow_arrow" }, null);
  }

  function tryFlee() {
    if (!canAct) return;
    playClick();
    act({ kind: "flee" }, null);
  }

  function pass() {
    if (!canAct || !view?.canPass) return;
    playClick();
    act({ kind: "pass" }, null);
  }

  function openPouchZoom(pouchIndex) {
    const cards = Array.isArray(view?.pouch?.cards) ? view.pouch.cards : [];
    const revealedItems = cards
      .map((c, idx) => (c && !c.hidden ? { ...c, pouchIndex: idx } : null))
      .filter(Boolean);
    const cursor = revealedItems.findIndex((it) => it.pouchIndex === pouchIndex);
    if (cursor < 0) return;
    setZoomState({ source: "pouch", items: revealedItems, cursor });
  }

  function openLootZoom(lootIdx) {
    const cards = Array.isArray(view?.loot?.cards) ? view.loot.cards : [];
    if (!cards[lootIdx]) return;
    setZoomState({ source: "loot", items: cards, cursor: lootIdx });
  }

  function openArmoryZoom(armoryIdx) {
    const items = Array.isArray(view?.activeArmory) ? view.activeArmory : [];
    if (!items[armoryIdx]) return;
    setZoomState({ source: "armory", items, cursor: armoryIdx });
  }

  if (!view) return null;

  const resolveShown = resolveOverride ?? view.resolve;
  const playing = phase === "playing";
  const line = playing ? lines[index] : null;
  const lootCards = Array.isArray(view.loot?.cards) ? view.loot.cards : [];
  const lootCoins = Math.max(0, Number(view.loot?.coins) || 0);
  const hasLoot = lootCards.length > 0 || lootCoins > 0;
  const turn = Math.max(1, Number(view.turn) || 1);
  const maxTurns = Math.max(turn, Number(view.maxTurns) || 6);
  const fleePct = Math.max(0, Math.min(100, Number(view.fleeChance) || 0));
  const lockedCard = chosenPouchIndex !== null ? view.pouch?.cards?.[chosenPouchIndex] : null;
  const activeLogText = line?.text || lastLine?.text || "";

  let boxText = "";
  let boxWho = "sys";
  if (line) {
    boxText = line.text;
    boxWho = line.who;
  } else if (phase === "pending") {
    boxText = "念力涌动中……";
  } else if (hoveredSpell) {
    boxText = `「${hoveredSpell.name} · ${rankKey(hoveredSpell.rank)}」${hoveredSpell.text || ""}`;
    boxWho = "hint";
  } else if (nudge) {
    boxText = nudge;
    boxWho = "hint";
  } else if (lockedCard && !lockedCard.hidden) {
    boxText = `已锁定目标「${lockedCard.name}」：点击任意偷窃咒语直接将其顺走！`;
    boxWho = "hint";
  } else if (view.canPass) {
    boxText = "模型王加持：还能再打 1 张咒语，或结束本回合。";
    boxWho = "hint";
  } else if (hasLoot && hand.some((s) => s.group === "escape" && s.count > 0)) {
    boxText = "战利品已到手！继续加码偷牌，或打出「同行 / 再来 / 漂流」100% 带卡脱身！";
    boxWho = "sys";
  } else {
    boxText =
      lastLine?.text ||
      "先看穿对手卡页（可点击放大），顺走稀卡，再用同行 / 再来安全带走战利品！";
    boxWho = lastLine?.who === "npc" ? "npc" : "sys";
  }

  return (
    <div
      className={
        "bt-stage" +
        (phase === "ended" ? " is-ended" : "") +
        (playing ? " is-playing" : "") +
        (fx.me === "flee" ? " is-warp-flash" : "")
      }
      role="dialog"
      aria-modal="true"
      aria-label={`猎人咒语对决 · ${view.name}`}
    >
      <div className="bt-backdrop" aria-hidden="true" />

      <header className="bt-top">
        <div className="bt-title">
          <span className="gi-eyebrow">GREED ISLAND HEIST DUEL</span>
          <b className="gi-title">猎人咒语对决</b>
        </div>
        <div className="bt-turn" aria-label={`第 ${turn} / ${maxTurns} 回合`}>
          <span className="bt-turn-text">
            第 <b>{turn}</b> / {maxTurns} 拍
          </span>
          <span className="bt-turn-pips" aria-hidden="true">
            {Array.from({ length: maxTurns }, (_, i) => (
              <i key={i} className={i < turn - 1 ? "is-past" : i === turn - 1 ? "is-now" : ""} />
            ))}
          </span>
        </div>
        <div className="bt-top-right">
          <span className="adv-purse" data-coin-target="pulse" aria-label={coins == null ? "钱包" : `当前金币 ${coins}`}>
            <Coin size="sm" />
            {coins != null && <b>{Number(coins).toLocaleString("zh-CN")}</b>}
          </span>
          <button
            ref={closeRef}
            type="button"
            className="adv-close"
            disabled={phase === "pending" || playing}
            onClick={() => {
              playClick();
              onClose?.();
            }}
            aria-label={phase === "ended" ? "离开对决" : "暂离对决（可在商店旅途条继续）"}
          >
            <X size={16} aria-hidden="true" />
            <span>{phase === "ended" ? "离开" : "暂离"}</span>
          </button>
        </div>
      </header>

      <div className="bt-arena">
        {/* Foe row: Binder Page card + Bust & Intent */}
        <section className="bt-foe" aria-label={`对手 ${view.name}`}>
          <div className={"bt-foe-card gi-paper" + (fx.foe === "hit" ? " is-hit" : "")} key={`fc-${fx.foe === "hit" ? fx.key : "s"}`}>
            <div className="bt-nameplate">
              <b className="bt-foe-name">{view.name}</b>
              <small className="bt-foe-title">{view.title}</small>
            </div>

            <AlertAndResolveBar
              alert={view.alert}
              maxAlert={view.maxAlert}
              resolve={resolveShown}
              maxResolve={view.maxResolve}
            />

            <div className="bt-foe-flags">
              {view.npcStatus?.wall && (
                <span className="bt-flag is-wall">
                  <BattleStatusGlyph kind="wall" size={13} />
                  防壁
                </span>
              )}
              {view.npcStatus?.stunned && (
                <span className="bt-flag is-stun">
                  <IntentGlyph kind="stunned" size={13} />
                  震晕
                </span>
              )}
              {view.npcStatus?.pinned && (
                <span className="bt-flag is-pinned">
                  <Crosshair size={12} aria-hidden="true" />
                  磁力锁足
                </span>
              )}
            </div>

            <PouchPageStrip
              pouch={view.pouch}
              canAct={canAct && castsLeft > 0}
              canLockTarget={targetableSpells.length > 0}
              chosenIndex={chosenPouchIndex}
              onChoose={setChosenPouchIndex}
              onZoomPouch={openPouchZoom}
              onHiddenTap={() =>
                setNudge("这是未翻开的口袋卡：先施放「偷窥 / 透视 / 念视」翻开卡页，即可点击放大查看并指定偷走！")
              }
            />
          </div>

          <div className={"bt-figure is-foe" + (fx.foe ? " fx-" + fx.foe : "")} key={`ff-${fx.foe ? fx.key : "s"}`}>
            <IntentBubble intent={view.intent} fx={fx.foe === "charge" ? "foeCharge" : null} />
            <span className="bt-platform" aria-hidden="true" />
            <span className={"bt-bust is-npc is-" + (view.portraitKey || "npc")} aria-hidden="true">
              <NpcPortraitGlyph portraitKey={view.portraitKey} size={112} />
            </span>
            <span className="bt-shield-ring" aria-hidden="true" />
            <span className="bt-burst" aria-hidden="true" />
          </div>
        </section>

        {/* Player row: Bust + Status, Book! Armory & Clickable Loot Bag */}
        <section className="bt-me" aria-label="你">
          <div className={"bt-figure is-me" + (fx.me ? " fx-" + fx.me : "")} key={`mf-${fx.me ? fx.key : "s"}`}>
            <span className="bt-platform" aria-hidden="true" />
            <span className="bt-bust is-player" aria-hidden="true">
              <HunterBustGlyph size={104} />
            </span>
            <span className="bt-shield-ring" aria-hidden="true" />
            <span className="bt-burst" aria-hidden="true" />
          </div>

          <div className={"bt-me-card gi-paper" + (fx.me === "hit" ? " is-hit" : "")} key={`mc-${fx.me === "hit" ? fx.key : "s"}`}>
            <div className="bt-nameplate">
              <b className="bt-me-name">你的战利品袋</b>
              <StatusPips status={view.player?.status} hasFakeDecoy={Boolean(view.player?.hasFakeDecoy)} />
            </div>

            <ArmoryStrip items={view.activeArmory} activeLogText={activeLogText} onZoomArmory={openArmoryZoom} />

            <div
              className={"bt-loot" + (hasLoot ? " has-loot" : "")}
              ref={lootRef}
              key={`loot-${lootPulseKey}`}
              aria-label="本场战利品"
            >
              <span className="bt-loot-bag" aria-hidden="true">
                <AdvLootBagGlyph size={24} />
              </span>
              <span className="bt-loot-coins">
                <Coins value={lootCoins} size="sm" />
              </span>
              <ul className="bt-loot-cards">
                {lootCards.map((c, i) => (
                  <li key={`${c.id}-${i}`}>
                    <button
                      type="button"
                      className="bt-mini is-clickable"
                      data-rank={rankKey(c.rank)}
                      title={`点击放大查看战利品：${c.name || c.id} · ${rankKey(c.rank)}`}
                      onClick={() => {
                        playClick();
                        openLootZoom(i);
                      }}
                    >
                      <Art id={c.id} variant={c.variant} />
                      <i className="bt-mini-rank">{rankKey(c.rank)}</i>
                    </button>
                  </li>
                ))}
                {lootCards.length === 0 && lootCoins <= 0 && <li className="bt-loot-empty">偷到的卡与金币会装进这里</li>}
              </ul>
            </div>

            {Number(view.walletLost) > 0 && (
              <p className="bt-wallet-lost">
                被顺走 <Coins value={view.walletLost} size="xs" />
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Crisp single-beat status ticker */}
      <div
        className={"bt-textbox gi-paper is-" + boxWho + (playing ? " is-live" : "")}
        onClick={playing ? advance : undefined}
        role="log"
        aria-live="polite"
      >
        <p className="bt-text">
          {line && <span className="bt-speaker">{line.who === "you" ? "你" : line.who === "npc" ? view.name : "战报"}</span>}
          <span className="bt-text-body">{boxText}</span>
        </p>
        {error && !playing && <p className="bt-error" role="alert">{error}</p>}
        {playing && (
          <span className="bt-text-ctrl">
            <i className="bt-next" aria-hidden="true" />
            <button
              type="button"
              className="bt-skip"
              onClick={(e) => {
                e.stopPropagation();
                playClick();
                finishPlayback();
              }}
            >
              跳过
            </button>
          </span>
        )}
      </div>

      {/* 4-Verb Direct-Cast Command Console */}
      <footer className="bt-command">
        <div className="bt-hand-wrap">
          <div className="bt-hand-head">
            <span className="bt-hand-label">
              对决手牌 · 单击即施放
              {castsLeft > 1 && <em>本拍可打 {castsLeft} 张</em>}
            </span>
            <span className="bt-verb-legend" aria-hidden="true">
              <i className="is-peek">看</i>
              <i className="is-steal">抢</i>
              <i className="is-guard">反</i>
              <i className="is-escape">跑</i>
            </span>
          </div>
          {hand.length === 0 ? (
            <p className="bt-hand-empty">手头暂无对决咒语，可用右侧「物理奇袭」破盾敲钱，或「徒步逃跑」脱身。</p>
          ) : (
            <ul className="bt-hand" ref={handRef} aria-label="对决手牌：单击直接施放">
              {hand.map((s) => (
                <SpellCard
                  key={s.id}
                  spell={s}
                  hasLoot={hasLoot}
                  disabled={!canAct || s.count <= 0 || castsLeft <= 0}
                  onHover={setHoveredSpell}
                  onCast={(sp) => castSpell(sp)}
                />
              ))}
            </ul>
          )}
        </div>

        <div className="bt-actions">
          <button
            type="button"
            className="gi-btn bt-strike-btn"
            disabled={!canAct}
            onClick={doStrike}
            title="免费基础动作（不消耗咒语）：砸碎对手防壁并震晕，或贴身敲落 6–10 金币"
          >
            <Swords size={18} aria-hidden="true" />
            <span>物理奇袭</span>
            <small>免咒语</small>
          </button>

          <button
            type="button"
            className={"gi-btn gi-btn--paper bt-flee-btn" + (fleePct >= 100 ? " is-sure" : "")}
            disabled={!canAct}
            onClick={tryFlee}
            title="徒步脱身保留全部战利品；失败会被对手反抢（打出同行 / 再来 / 漂流可 100% 必成）"
          >
            <IntentGlyph kind="leave" size={18} />
            <span>徒步逃跑</span>
            <b>{fleePct >= 100 ? "100%" : `${fleePct}%`}</b>
          </button>

          {Number(view.player?.bowArrows) > 0 && (
            <button
              type="button"
              className="gi-btn gi-btn--sm bt-bow-btn"
              disabled={!canAct}
              onClick={shootBowArrow}
              title="消耗 1 支挫折之弓箭矢，击碎对手气势直接完胜"
            >
              挫折之箭（余 {view.player.bowArrows}）
            </button>
          )}

          {view.canPass && (
            <button type="button" className="gi-btn gi-btn--ghost bt-pass-btn" disabled={!canAct} onClick={pass}>
              结束本回合
            </button>
          )}
        </div>
      </footer>

      {zoomState && (
        <OpponentPageZoom
          zoomState={zoomState}
          byId={byId}
          bookState={bookState}
          canAct={canAct}
          castsLeft={castsLeft}
          chosenPouchIndex={chosenPouchIndex}
          targetableSpells={targetableSpells}
          onNavigate={(nextCursor) => setZoomState((z) => (z ? { ...z, cursor: nextCursor } : null))}
          onToggleLock={(pouchIdx) => setChosenPouchIndex((prev) => (prev === pouchIdx ? null : pouchIdx))}
          onQuickSteal={(sp, pouchIdx) => castSpell(sp, pouchIdx)}
          onClose={() => setZoomState(null)}
        />
      )}

      {phase === "ended" && outcome && <OutcomeCard outcome={outcome} onClose={onClose} />}
    </div>
  );
}
