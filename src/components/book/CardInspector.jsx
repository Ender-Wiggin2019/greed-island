import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Sparkles, X } from "lucide-react";
import { guideClass } from "../GuideSpotlight";
import { BookDeckGlyph } from "../IslandGlyphs";
import { GrowthRules } from "../GrowthReport";
import { CoinText } from "../CoinText";
import { SubAffixRow } from "../SubAffixUI.tsx";
import CardGrowthLadder from "../CardGrowthLadder.tsx";
import { maxSubAffixSlots } from "../../domain/sub-affixes.ts";
import { EGG_HATCH_EXP } from "../../cards/core/growth-curves.ts";
import { getPrimaryAffixView } from "../../domain/widgets-engine.ts";
import { acceptsDirectBoost } from "../../domain/book-pipeline.ts";
import { hasCardTag } from "../../domain/card-tags.ts";
import { cardAttributes } from "../../domain/card-attributes.ts";
import { BuffRelationList, CardAttribute, CardKeywords } from "../CardKeywords";
import { getCardBuffRelations } from "../../utils/card-buff-relations.js";
import { getSpecialCardEffect } from "../../game-rules.js";
import { SPELLS } from "../../spell-engine.js";
import { BOOK_MAX_CARDS } from "../../domain/book-limits.ts";
import { GM_EASTER_EGG_SPECS } from "../../domain/gm-eggs.ts";
import { displayURL, typeName } from "../../game";
import { cycleTime } from "../../domain/production-preview.ts";
import { chanceLabel } from "../../domain/effect-scaling.ts";
import { warmCardPreview } from "../../utils/card-previews";
import { warmCardFoil } from "../../utils/foilShader";
import { getRenderQuality } from "../../utils/render-quality";
import { playClick } from "../../utils/sound";
import { useI18n } from "../../i18n/react.jsx";
import "../../i18n/dict-ui-book.js";

/* ============================================================================
 * CARD INSPECTOR — the index card that pops out of a sleeve.
 * Desktop: a popover anchored beside the sleeve. Phone: a bottom action sheet
 * above the tab bar. Same content: the one-line core effect, growth level,
 * 1–2 universal affixes (toggle to equip), equip / remove / reorder, detail.
 *
 * Props
 *   item         binder entry (binder-model.buildBinderEntries)
 *   slot         resolved Book! slot when the card is placed (live affixes, growth)
 *   deckIndex    position in the deck (-1 = not placed) · deckLength
 *   anchor       DOMRect-like of the sleeve (desktop popover) · sheet (phone)
 *   busy         disables the actions while a save is in flight
 *   guide        first-run spotlight on 「放入出战页」 (tutorial step "place")
 *   onAdd(id) · onRemove(id) · onNudge(id, dir) · onToggleAffix(item, affixId)
 *   onDetail(card, variant) · onClose()
 *   gmTargets       existing NPC / affix / full-art targets for GM shortcuts
 * ============================================================================ */

const GAP = 12;
const DETAIL_WARM_MS = 320; // the sheet has slid in

export default function CardInspector({
  item,
  slot = null,
  pipeline = null,
  production = null,
  activeBadge = null,
  deckIndex = -1,
  deckLength = 0,
  maxCards = BOOK_MAX_CARDS,
  anchor = null,
  sheet = false,
  busy = false,
  guide = false,
  onAdd,
  onRemove,
  onNudge,
  onToggleAffix,
  onDetail,
  onClose,
  deckCreatures = [],
  cushionTargetId = null,
  onBindCushion,
  onTriggerGmToy,
  gmTargets = null,
  hasHiddenEgg = false,
}) {
  const { t, tx, cardNameById } = useI18n();
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [relationsOpen, setRelationsOpen] = useState(false);

  useLayoutEffect(() => {
    if (sheet || !anchor || !ref.current) {
      setPos(null);
      return;
    }
    const el = ref.current;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = anchor.right + GAP;
    let side = "right";
    if (left + w > vw - 8) {
      left = anchor.left - GAP - w;
      side = "left";
    }
    if (left < 8) left = Math.max(8, Math.min(vw - w - 8, anchor.left + anchor.width / 2 - w / 2));
    const top = Math.max(76, Math.min(vh - h - 12, anchor.top + anchor.height / 2 - h / 2));
    setPos({ left, top, side });
  }, [anchor, sheet, item?.id, slot, deckIndex]);

  // 「详情」 is one tap away: have its picture decoded and its foil shader compiled.
  const detailURL = item ? displayURL(item.card.id, item.hasAlt ? "alt" : "normal") : null;
  useEffect(() => {
    if (!detailURL) return undefined;
    const id = setTimeout(() => {
      if (!navigator.connection?.saveData) void warmCardPreview(detailURL).catch(() => {});
      if (getRenderQuality() !== "low") warmCardFoil();
    }, DETAIL_WARM_MS);
    return () => clearTimeout(id);
  }, [detailURL]);

  if (!item) return null;
  const { card } = item;
  const gmSpec = item.isGM ? GM_EASTER_EGG_SPECS[String(card.id)] : null;
  const inDeck = deckIndex >= 0;
  const maxSlots = maxSubAffixSlots(item.hasAlt);
  const primary = item.primary || getPrimaryAffixView(card, { hasAltArt: item.hasAlt });
  const specialEffect = !item.deckCard ? getSpecialCardEffect(card.id) : null;
  const v5Unlocked = item.v5Unlocked || [];
  const v5EquippedIds = item.v5Entry?.equipped || [];
  const tags = cardAttributes(String(card.id));
  const timingLabels = { yield_short: "短周期收益", yield_long: "长周期收益", yield_timed: "定时收益" };
  const traits = [...(item.spaceSources || []),
    ...(item.filterTags || []).map((id) => timingLabels[id]).filter(Boolean)];
  const stock = item.consumableStock || null;
  const isCushion = String(card.id) === "030";
  const link = inDeck && !slot?.overflow && pipeline?.auraLinks?.find(
    (edge) => edge.fromCardId === card.id && edge.toCardId === pipeline.slots[deckIndex + 1]?.cardId,
  );
  const isAquamarine = inDeck && card.id === "074" && !slot?.overflow && pipeline;
  const helpers = isAquamarine ? pipeline.slots.slice(0, deckIndex).filter(entry => entry.active).length : 0;
  const aquamarineHint = isAquamarine
    ? link
      ? acceptsDirectBoost(pipeline.slots[deckIndex + 1]?.mimicCardId ?? link.toCardId)
        ? t("左侧 {n} 张 · {bonus} → {target}", {
            n: helpers, bonus: tx(link.label), target: cardNameById(link.toCardId, link.toCardId),
          })
        : t("右侧卡牌的效果固定，不受数值增幅影响")
      : helpers === 0
        ? t("左侧至少放 1 张出战卡，才能产生增幅")
        : pipeline.slots[deckIndex + 1]?.active
          ? t("右侧卡牌的效果固定，不受数值增幅影响")
          : t("右侧紧邻的格子需要一张生效中的卡")
    : null;
  const showCushionPicker = isCushion && inDeck && typeof onBindCushion === "function";
  const buffRelations = getCardBuffRelations(String(card.id), pipeline);
  const hasBuffRelations = Boolean(
    buffRelations.rule || buffRelations.incoming.length > 0 || buffRelations.outgoing.length > 0,
  );

  const isMasterEgg = hasCardTag(String(card.id), "egg") && String(card.id) !== "007";
  const eggHatched = Boolean(isMasterEgg && (item.growth?.awakened ?? ((primary?.exp ?? 0) >= EGG_HATCH_EXP)));
  const eggProgress = isMasterEgg ? Math.min(EGG_HATCH_EXP, Math.max(0, Number(item.growth?.exp ?? primary?.exp) || 0)) : 0;
  const pipeSlot = pipeline?.byCardId?.get(String(card.id)) || null;
  const resolvedBaseLv = primary && (!isMasterEgg || eggHatched) ? primary.level : 0;
  const maxLv = primary?.maxLevel ?? 7;
  const levelBonus = (!isMasterEgg || eggHatched) && pipeSlot?.active ? Math.max(0, Math.floor(pipeSlot.effectiveLevel) - resolvedBaseLv) : 0;
  const levelLabel = isMasterEgg && !eggHatched
    ? t("孵化 {cur}/{need}", { cur: eggProgress, need: EGG_HATCH_EXP })
    : isMasterEgg
      ? levelBonus > 0
        ? t("觉醒 Lv.{lv}/{max} (+{bonus})", { lv: primary?.level ?? 1, max: maxLv, bonus: levelBonus })
        : t("觉醒 Lv.{lv}/{max}", { lv: primary?.level ?? 1, max: maxLv })
      : levelBonus > 0
        ? `Lv.${primary?.level ?? 1}/${maxLv} (+${levelBonus})`
        : `Lv.${primary?.level ?? 1}/${maxLv}`;

  return (
    <div
      ref={ref}
      className={`gb-inspector ${sheet ? "is-sheet" : "is-pop"} ${item.tier.key}${pos ? ` from-${pos.side}` : ""}`}
      style={pos ? { left: pos.left, top: pos.top } : sheet ? undefined : { visibility: "hidden" }}
      role="dialog"
      aria-label={t("{name} · 词条与出战", { name: card.name })}
      data-no-swipe=""
    >
      {sheet && <i className="gb-insp-grip" aria-hidden="true" />}
      <header className="gb-insp-head">
        <span className={`gb-insp-rank ${item.tier.key}`}>{card.rank}</span>
        <div className="gb-insp-name">
          <strong>{card.name}</strong>
          <small>
            № {card.number} · <CardKeywords text={tx(typeName[card.type] || "")} />
            {item.hasAlt ? t(" · 异画") : ""}
            {stock
              ? stock.remaining === 0
                ? t(" · 空瓶 0/{max}（可送回收屋恢复）", { max: stock.max })
                : t(" · 剩 {rem}/{max}", { rem: stock.remaining, max: stock.max })
              : item.depleted
                ? t(" · 已用完")
                : item.copies > 1
                  ? t(" · 持有 {n} 张", { n: item.copies })
                  : ""}
          </small>
          {tags.length > 0 && (
            <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4, marginTop: 3 }}>
              {tags.map((tag) => (
                <CardAttribute key={tag.id} tag={tag} label={tx(tag.label)} />
              ))}
            </span>
          )}
        </div>
        <button type="button" className="gb-insp-x" onClick={onClose} aria-label={t("收起")}>
          <X size={16} />
        </button>
      </header>

      {traits.length > 0 && <div className="gb-inspector-traits">
        {traits.map((label) => <span key={label}>{t(label)}</span>)}
      </div>}
      {inDeck && slot && <small className="gb-insp-note">
        {t("当前占用 {n} 页", { n: slot.pageCost })}
        {slot.bonusPages > 0 && t(" · 增加 {n} 页", { n: slot.bonusPages })}
      </small>}

      {item.deckCard && primary ? (
        <div className="gb-insp-lines" style={{ display: "grid", gap: 8 }}>
          <div className="gi-wmodal-stage-pad" style={{ padding: "8px 10px", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
              <strong style={{ fontSize: 13, color: "var(--cream)" }}>
                {inDeck ? (slot?.overflow ? t("页数不够 · 未生效") : t("生效中")) : t("放入后")} · {levelLabel}
              </strong>
              <small style={{ color: "var(--sun)" }}>
                {primary.maxed
                  ? t("已满级 · 重复卡换金币")
                  : t("还差 {n} 经验升级", {
                      n: Math.max(
                        1,
                        primary.stepNeed != null
                          ? primary.stepNeed - primary.stepCopies
                          : (Number(primary.nextExp) || 0) - (Number(primary.exp) || 0),
                      ),
                    })}
              </small>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.4, color: "var(--on-night-2)" }}>
              <CoinText
                keywords
                text={tx(primary.effectLine)}
                flavorCardId={card.id}
                pipeline={pipeline}
                showBuffDetails={false}
              />
            </p>
            {inDeck && !slot?.overflow && production && (
              <strong className="gb-aura-hint">
                <CoinText text={t(
                  production.id === "006" ? "每 {time} 升一阶，新酒首阶 {coins} 金币，满阶 {full} 金币"
                    : production.id === "008" ? "投苗后每 {time} 多两尾，约 {coins} 金币，满塘 {full} 金币"
                    : production.id === "060" ? "选金币包裹得 {coins} 金币，冷却 {time}"
                    : "每 {time} 新攒约 {coins} 金币",
                  { time: cycleTime(production.intervalMs, t), coins: production.coins, full: production.fullCoins },
                )} />
                {production.doubleChance === 1 ? t(" · 已含必定双倍")
                  : production.doubleChance > 0 ? t(" · {chance} 额外翻倍", { chance: chanceLabel(production.doubleChance) }) : null}
              </strong>
            )}
            {inDeck && !slot?.overflow && activeBadge && !slot?.ticket && !production && (
              <strong className="gb-aura-hint"><CoinText text={tx(activeBadge.label)} /></strong>
            )}
            {aquamarineHint && <strong className="gb-aura-hint">{aquamarineHint}</strong>}
            {inDeck && slot?.ticket && (
              <strong className="gb-ticket-discount">
                {slot.ticket.basePct === slot.ticket.pct
                  ? t("这张票减价 {pct}%", { pct: slot.ticket.pct })
                  : t("这张票减价 {base}% → {pct}%", { base: slot.ticket.basePct, pct: slot.ticket.pct })}
              </strong>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div className="gi-wtile-track" aria-hidden="true" style={{ flex: 1 }}>
                <div className="gi-wtile-fill" style={{ width: `${Math.round(primary.progress * 100)}%` }} />
              </div>
              <small style={{ color: "var(--on-night-3)", fontSize: 11, fontFamily: "var(--font-num)" }}>
                {primary.maxed ? "MAX" : `EXP ${primary.stepCopies}/${primary.stepNeed ?? "-"}`}
              </small>
            </div>
            <CardGrowthLadder
              cardId={card.id}
              currentLevel={primary.level}
              unhatchedEgg={isMasterEgg && !eggHatched}
              theme="dark"
            />
            <button
              type="button"
              className="gi-insp-rules-toggle"
              aria-expanded={rulesOpen}
              onClick={() => {
                playClick();
                setRulesOpen((v) => !v);
              }}
              style={{
                justifySelf: "start",
                padding: 0,
                border: 0,
                background: "none",
                color: "var(--sky-hi)",
                fontSize: 11.5,
                textDecoration: "underline",
                textUnderlineOffset: 3,
                cursor: "pointer",
              }}
            >
              {rulesOpen ? t("收起成长规则") : t("怎么获得经验？")}
            </button>
            {rulesOpen && <GrowthRules compact />}
            {primary.isWidget && (
              <small style={{ color: "var(--on-night-3)", fontSize: 11 }}>{t("放入后，商店工作台会出现它的快捷卡位")}</small>
            )}
            {primary.altBoostLabel && (
              <small style={{ color: "var(--sun-hi)", fontSize: 11 }}>{tx(primary.altBoostLabel)}</small>
            )}
          </div>

          {showCushionPicker && (
            <div className="gi-wmodal-stage-pad" style={{ padding: "8px 10px", gap: 6 }}>
              <span className="gi-eyebrow"><CardKeywords text={t("愿望软垫 · 垫于哪张【生物】卡下？")} /></span>
              {deckCreatures.length === 0 ? (
                <small style={{ color: "var(--on-night-2)" }}>
                  <CardKeywords text={t("放入能受增幅的生物卡，软垫会自动托住第一张")} />
                </small>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {deckCreatures.map((cr) => {
                    const active = pipeline?.cushionTargetId === cr.id;
                    return (
                      <button
                        key={cr.id}
                        type="button"
                        disabled={busy}
                        className={"gi-buff-chip " + (active ? "is-sun" : "is-night")}
                        style={{ cursor: "pointer" }}
                        onClick={() => {
                          playClick();
                          onBindCushion(cushionTargetId === cr.id ? null : cr.id);
                        }}
                      >
                        {cardNameById(cr.id, cr.name)}
                        {active ? (cushionTargetId === cr.id ? t(" · 已垫入") : t(" · 自动")) : ""}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {v5Unlocked.length > 0 ? (
            <div style={{ display: "grid", gap: 6 }}>
              {v5Unlocked.map((sub) => {
                const isOn = v5EquippedIds.includes(sub.id);
                const canToggle = Boolean(onToggleAffix) && (v5Unlocked.length > 1 || !isOn);
                return (
                  <SubAffixRow
                    key={sub.id}
                    affix={sub}
                    mode="equip"
                    compact
                    equipped={isOn}
                    canToggle={canToggle}
                    disabled={busy}
                    cardId={card.id}
                    cardName={card.name}
                    onToggle={() => onToggleAffix?.(item, sub.id)}
                  />
                );
              })}
              {v5Unlocked.length > 1 && (
                <small className="gb-insp-note">
                  {t("点右侧按钮装上或卸下 · 最多 {max} 条", { max: maxSlots })}
                  {item.hasAlt || maxSlots > 1 ? "" : t(" · 异画可装 2 条")}
                </small>
              )}
            </div>
          ) : (
            <small className="gb-insp-note">{t("还没有副词条 · 再开到这张卡时有机会觉醒")}</small>
          )}
        </div>
      ) : (
        <div className="gb-insp-lines" style={{ display: "grid", gap: 6 }}>
          {specialEffect && (
            <div className="gi-wmodal-stage-pad" style={{ padding: "8px 10px", gap: 4 }}>
              <strong style={{ fontSize: 12.5, color: "var(--sun-hi)" }}>{tx(specialEffect.title)}</strong>
              <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.4, color: "var(--on-night-2)" }}>
                <CoinText
                  keywords
                  text={tx(specialEffect.summary)}
                  flavorCardId={card.id}
                  pipeline={pipeline}
                  showBuffDetails={false}
                />
              </p>
            </div>
          )}
          <p className="gb-insp-desc">
            <CardKeywords text={item.isGM
              ? card.description
              : item.depleted
                ? t("次数用完了。图鉴记录还在，再开到就能补满。")
                : card.type === "spell"
                  ? (() => {
                      const sp = SPELLS[String(card.id)] || null;
                      const effectPrefix = sp?.text ? `${tx(sp.text)} · ` : "";
                      return sp?.phase === "battle"
                        ? `${effectPrefix}${t("对决专用咒语：不用放进出战页，进入猎人对决后在手牌栏施放。")}`
                        : `${effectPrefix}${t("咒语卡不用放进出战页，在商店的咒语袋里施放。")}`;
                    })()
                  : card.description}
                flavorCardId={card.type === "spell" ? undefined : card.id}
                pipeline={pipeline}
                showBuffDetails={false}
              />
          </p>
          {item.isGM && gmSpec?.uiEntry === "opponent" && (
            <section
              className="gi-wmodal-stage-pad"
              style={{ padding: "8px 10px", gap: 6, display: "grid" }}
              aria-label={t("选择要排除的对手")}
            >
              <small style={{ color: "var(--on-night-2)" }}>
                {t("点选一位对手，今后的旅途将避开对方。再次点选即可撤销。")}
              </small>
              {gmTargets?.opponents?.length > 0 ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }} role="list">
                  {gmTargets.opponents.map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      className={"gi-buff-chip " + (target.excluded ? "is-sun" : "is-night")}
                      disabled={busy || !onTriggerGmToy}
                      title={target.subtitle || target.name}
                      onClick={() => {
                        playClick();
                        onTriggerGmToy?.(item.id, target.id, { remove: target.excluded });
                      }}
                    >
                      {target.excluded ? t("撤销 {name}", { name: target.name }) : t("排除 {name}", { name: target.name })}
                    </button>
                  ))}
                </div>
              ) : (
                <small style={{ color: "var(--on-night-2)" }}>{t("暂无可排除的对手。")}</small>
              )}
            </section>
          )}
          {item.isGM && gmSpec?.uiEntry === "affix" && (
            <section
              className="gi-wmodal-stage-pad"
              style={{ padding: "8px 10px", gap: 6, display: "grid" }}
              aria-label={t("选择要装配副词条的卡牌")}
            >
              <small style={{ color: "var(--on-night-2)" }}>{t("选一张卡，免费更换已解锁的副词条。")}</small>
              {gmTargets?.affixCards?.length > 0 ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }} role="list">
                  {gmTargets.affixCards.map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      className="gi-buff-chip is-night"
                      disabled={busy || !onDetail}
                      title={target.affixSummary || target.name}
                      onClick={() => {
                        playClick();
                        onDetail?.(target.card, target.variant);
                      }}
                    >
                      {target.name}
                    </button>
                  ))}
                </div>
              ) : (
                <small style={{ color: "var(--on-night-2)" }}>{t("暂无已解锁副词条的卡。")}</small>
              )}
            </section>
          )}
          {item.isGM && gmSpec?.uiEntry === "foil" && (
            <section
              className="gi-wmodal-stage-pad"
              style={{ padding: "8px 10px", gap: 6, display: "grid" }}
              aria-label={t("选择要鉴赏的全幅异画")}
            >
              <small style={{ color: "var(--on-night-2)" }}>{t("点选已持有的全幅异画，欣赏大图与箔光。")}</small>
              {gmTargets?.fullArtCards?.length > 0 ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }} role="list">
                  {gmTargets.fullArtCards.map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      className="gi-buff-chip is-night"
                      disabled={busy || !onDetail}
                      onClick={() => {
                        playClick();
                        onDetail?.(target.card, "alt");
                      }}
                    >
                      {target.name}
                    </button>
                  ))}
                </div>
              ) : (
                <small style={{ color: "var(--on-night-2)" }}>{t("收录全幅异画后，就能在这里鉴赏。")}</small>
              )}
            </section>
          )}
        </div>
      )}

      {hasBuffRelations && (
        <section className="gb-insp-relations gi-wmodal-stage-pad" aria-label={t("增益关系") }>
          <button
            type="button"
            className="gb-insp-relations-toggle"
            aria-expanded={relationsOpen}
            onClick={() => {
              playClick();
              setRelationsOpen((value) => !value);
            }}
          >
            <span>{relationsOpen ? t("收起增益关系") : t("查看增益关系")}</span>
            <small>{t("谁在增强这张卡，或这张卡正在增强谁")}</small>
          </button>
          {relationsOpen && <BuffRelationList cardId={card.id} pipeline={pipeline} compact />}
        </section>
      )}

      <footer className="gb-insp-actions">
        {item.deckCard &&
          (inDeck ? (
            <>
              <button type="button" className="gi-btn gi-btn--paper gi-btn--sm" onClick={() => onNudge?.(item.id, -1)} disabled={busy || deckIndex <= 0} aria-label={t("左移")}>
                <ArrowLeft size={15} />
              </button>
              <button type="button" className="gi-btn gi-btn--paper gi-btn--sm" onClick={() => onNudge?.(item.id, 1)} disabled={busy || deckIndex >= deckLength - 1} aria-label={t("右移")}>
                <ArrowRight size={15} />
              </button>
              <button type="button" className="gi-btn gi-btn--coral gi-btn--sm" onClick={() => onRemove?.(item.id)} disabled={busy}>
                {t("取出")}
              </button>
            </>
          ) : (
            <button
              type="button"
              className={guideClass(
                guide,
                deckLength >= maxCards ? "gi-btn gi-btn--night gi-btn--sm gb-insp-equip" : "gi-btn gi-btn--sm gb-insp-equip",
              )}
              onClick={() => onAdd?.(item.id)}
              disabled={busy}
            >
              <BookDeckGlyph size={15} /> {deckLength >= maxCards ? t("已达 {max} 张上限", { max: maxCards }) : t("放入出战页")}
            </button>
          ))}
        {item.isGM && gmSpec?.uiEntry === "toy" && gmSpec.actionable && onTriggerGmToy && (
          <button
            type="button"
            className="gi-btn gi-btn--sm"
            disabled={busy}
            title={t(gmSpec.toyDescription)}
            onClick={() => {
              playClick();
              onTriggerGmToy(item.id);
            }}
          >
            {t(gmSpec.toyLabel)}
          </button>
        )}
        <button
          type="button"
          className={
            hasHiddenEgg
              ? "gi-btn gi-btn--sm gb-insp-more"
              : "gi-btn gi-btn--night gi-btn--sm gb-insp-more"
          }
          onClick={() => {
            playClick();
            onDetail?.(card, item.hasAlt ? "alt" : "normal");
          }}
        >
          {hasHiddenEgg ? (
            <>
              <Sparkles size={14} aria-hidden="true" /> {t("查看奇遇")}
            </>
          ) : (
            t("详情")
          )}
        </button>
      </footer>
    </div>
  );
}
