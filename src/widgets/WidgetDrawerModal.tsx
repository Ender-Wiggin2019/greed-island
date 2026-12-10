import React, { useState } from "react";
import Dialog from "../components/Dialog.jsx";
import { WidgetGlyph } from "../components/IslandGlyphs.jsx";
import type { WidgetInteractionPayload, WidgetRuntimeView } from "../domain/types.ts";
import { getCatalogCard } from "../domain/cards-catalog.ts";
import { playBubblePop, playClick, playDialClick, playSwitchLever } from "../utils/sound.js";

export interface WidgetDrawerModalProps {
  view: WidgetRuntimeView | null;
  deckViews: WidgetRuntimeView[];
  ownedDuplicates?: Array<{ cardId: string; name: string; copies: number }>;
  severableCards?: Array<{ cardId: string; name: string; severed: boolean }>;
  unlockedPacks?: Array<{ id: string; name: string }>;
  busy?: boolean;
  onSubmit: (payload: WidgetInteractionPayload, source: HTMLElement | null) => Promise<void> | void;
  onOpenDiceStage?: () => void;
  onClose: () => void;
}

const STAR_COORDS = [
  { id: 0, left: "12%", top: "18%" },
  { id: 1, left: "34%", top: "58%" },
  { id: 2, left: "52%", top: "22%" },
  { id: 3, left: "72%", top: "55%" },
  { id: 4, left: "82%", top: "18%" },
  { id: 5, left: "20%", top: "64%" },
];

export default function WidgetDrawerModal({
  view,
  deckViews,
  ownedDuplicates = [],
  severableCards = [],
  unlockedPacks = [
    { id: "relic", name: "基础包" },
    { id: "adventure", name: "冒险包" },
    { id: "wilds", name: "生态包" },
    { id: "dorias", name: "奇运包" },
  ],
  busy = false,
  onSubmit,
  onOpenDiceStage,
  onClose,
}: WidgetDrawerModalProps) {
  const [selectedTarget, setSelectedTarget] = useState<string>("");
  const [selectedChoice, setSelectedChoice] = useState<string>("");
  const [selectedPair, setSelectedPair] = useState<string[]>([]);
  const [poppedCount, setPoppedCount] = useState(0);
  const [sweptStars, setSweptStars] = useState<number[]>([]);
  const [tvChannel, setTvChannel] = useState<number>(1);
  const [restaurantMenu, setRestaurantMenu] = useState({ starter: "海露汤", main: "秘境烤肉", dessert: "星芒布丁" });

  if (!view) return null;
  const { cardId, manifest } = view;
  const otherDeck = deckViews.filter((v) => v.cardId !== cardId);

  function submit(payload: WidgetInteractionPayload, el: HTMLElement | null) {
    if (busy) return;
    void onSubmit(payload, el);
  }

  return (
    <Dialog
      title={
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <WidgetGlyph name={manifest.icon} size={18} />
          <span>{manifest.title}</span>
        </span>
      }
      onClose={busy ? undefined : onClose}
    >
      <div className="gi-wmodal-body">
        <p className="gi-wmodal-desc">{manifest.effectLine}</p>

        {/* 051 掌上飞龙: pick target active widget to refresh CD */}
        {cardId === "051" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">选择要立即刷新 CD 的组件</span>
            <div className="gi-wmodal-grid">
              {otherDeck.map((other) => (
                <button
                  key={other.cardId}
                  type="button"
                  className={"gi-wmodal-choice" + (selectedTarget === other.cardId ? " is-selected" : "")}
                  onClick={() => {
                    playDialClick();
                    setSelectedTarget(other.cardId);
                  }}
                >
                  <strong>{other.manifest.shortTitle}</strong>
                  <small>{other.cooldownRemainingMs > 0 ? "冷却中 · 可刷新" : "就绪态"}</small>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="gi-btn"
              disabled={busy || otherDeck.length === 0}
              onClick={(e) => submit({ cardId, action: "primary", targetCardId: selectedTarget || otherDeck[0]?.cardId }, e.currentTarget)}
            >
              立即刷新 CD
            </button>
          </div>
        )}

        {/* 035 变色龙猫: lock onto another active partner */}
        {cardId === "035" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">选择要拟态强化的在岗伙伴</span>
            <div className="gi-wmodal-grid">
              {otherDeck.map((other) => (
                <button
                  key={other.cardId}
                  type="button"
                  className={"gi-wmodal-choice" + (selectedTarget === other.cardId ? " is-selected" : "")}
                  onClick={() => {
                    playDialClick();
                    setSelectedTarget(other.cardId);
                  }}
                >
                  <strong>{other.manifest.shortTitle}</strong>
                  <small>{other.activeBuff?.label || other.manifest.effectLine}</small>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="gi-btn"
              disabled={busy || otherDeck.length === 0}
              onClick={(e) => submit({ cardId, action: "mimic", targetCardId: selectedTarget || otherDeck[0]?.cardId }, e.currentTarget)}
            >
              锁定拟态目标
            </button>
          </div>
        )}

        {/* 098 银犬: choose Half-Price Silver Seal or EXP Bottle */}
        {cardId === "098" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">炼银兑宝二选一（当前刻度 {view.progressLabel}）</span>
            <div className="gi-wmodal-grid">
              <button
                type="button"
                className={"gi-wmodal-choice" + ((selectedChoice || "half_price") === "half_price" ? " is-selected" : "")}
                onClick={() => {
                  playDialClick();
                  setSelectedChoice("half_price");
                }}
              >
                <strong>半价买包银章</strong>
                <small>下包任意卡包立减 50%</small>
              </button>
              <button
                type="button"
                className={"gi-wmodal-choice" + (selectedChoice === "exp" ? " is-selected" : "")}
                onClick={() => {
                  playDialClick();
                  setSelectedChoice("exp");
                }}
              >
                <strong>成长经验瓶</strong>
                <small>指定在岗卡 +4~8 成长经验</small>
              </button>
            </div>
            {selectedChoice === "exp" && otherDeck.length > 0 && (
              <div className="gi-wmodal-grid">
                {otherDeck.map((other) => (
                  <button
                    key={other.cardId}
                    type="button"
                    className={"gi-chip" + (selectedTarget === other.cardId ? " is-on" : "")}
                    onClick={() => setSelectedTarget(other.cardId)}
                  >
                    {other.manifest.shortTitle}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className="gi-btn"
              disabled={busy || !view.ready}
              onClick={(e) =>
                submit(
                  {
                    cardId,
                    action: "primary",
                    choice: selectedChoice || "half_price",
                    targetCardId: selectedTarget || otherDeck[0]?.cardId || cardId,
                  },
                  e.currentTarget,
                )
              }
            >
              {view.ready ? "立即兑现" : "刻度未满 100"}
            </button>
          </div>
        )}

        {/* 096 千里眼之蛇: feed 1 duplicate card -> spell card */}
        {cardId === "096" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">挑 1 张多余重复卡投喂小蛇</span>
            {ownedDuplicates.length === 0 ? (
              <p className="gi-wmodal-desc">当前没有多余的普通重复卡，先去商店拆包吧。</p>
            ) : (
              <div className="gi-wmodal-grid">
                {ownedDuplicates.slice(0, 8).map((d) => (
                  <button
                    key={d.cardId}
                    type="button"
                    className={"gi-wmodal-choice" + (selectedTarget === d.cardId ? " is-selected" : "")}
                    onClick={() => {
                      playDialClick();
                      setSelectedTarget(d.cardId);
                    }}
                  >
                    <strong>{d.name}</strong>
                    <small>持有 ×{d.copies}</small>
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className="gi-btn"
              disabled={busy || ownedDuplicates.length === 0}
              onClick={(e) => submit({ cardId, action: "primary", targetCardId: selectedTarget || ownedDuplicates[0]?.cardId }, e.currentTarget)}
            >
              投喂炼咒
            </button>
          </div>
        )}

        {/* 585 泡泡马: 4-bubble pop sequence */}
        {cardId === "585" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">按 1 → 4 顺序戳破红白念泡</span>
            <div className="gi-bubble-row">
              {[0, 1, 2, 3].map((idx) => {
                const popped = idx < poppedCount;
                const next = idx === poppedCount;
                return (
                  <button
                    key={idx}
                    type="button"
                    className={`gi-bubble-orb ${idx % 2 === 0 ? "is-red" : "is-white"}${popped ? " is-popped" : ""}`}
                    disabled={!next || busy}
                    onClick={(e) => {
                      playBubblePop(idx % 2 === 0 ? "red" : "white");
                      const nextCount = poppedCount + 1;
                      setPoppedCount(nextCount);
                      if (nextCount >= 4) {
                        submit({ cardId, action: "primary" }, e.currentTarget);
                      }
                    }}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 014 断缘之剪: shears board */}
        {cardId === "014" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">点击卡牌剪出或复原抽卡池（当前等级 {view.level} 剪位）</span>
            <div className="gi-wmodal-grid">
              {severableCards.slice(0, 12).map((c) => (
                <button
                  key={c.cardId}
                  type="button"
                  className={"gi-wmodal-choice" + (c.severed ? " is-selected" : "")}
                  disabled={busy}
                  onClick={(e) => submit({ cardId, action: "primary", targetCardId: c.cardId }, e.currentTarget)}
                >
                  <strong>{c.name}</strong>
                  <small>{c.severed ? "已剪除 · 点击复原" : "点击剪出卡池"}</small>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 029 强制预约券 */}
        {cardId === "029" && (
          <div className="gi-wmodal-stage-pad">
            {view.custom?.reservedPack ? (
              <>
                <span className="gi-eyebrow">商会特批预约单状态</span>
                <p className="gi-wmodal-desc">
                  已预约卡包：<b>{String(view.custom.reservedPack)}</b>（{view.ready ? "已到货，点击立即签收" : "加急调货中"}）
                </p>
                <button
                  type="button"
                  className="gi-btn"
                  disabled={busy || !view.ready}
                  onClick={(e) => submit({ cardId, action: "claim_reservation" }, e.currentTarget)}
                >
                  签收特批券
                </button>
              </>
            ) : (
              <>
                <span className="gi-eyebrow">勾选要盖章预约的卡包</span>
                <div className="gi-wmodal-grid">
                  {unlockedPacks.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={"gi-wmodal-choice" + ((selectedChoice || unlockedPacks[0]?.id) === p.id ? " is-selected" : "")}
                      onClick={() => {
                        playDialClick();
                        setSelectedChoice(p.id);
                      }}
                    >
                      <strong>{p.name}</strong>
                      <small>Lv.{view.level >= 5 ? "5 免单券" : `${view.level} 特批折价券`}</small>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="gi-btn"
                  disabled={busy}
                  onClick={(e) => submit({ cardId, action: "primary", packId: selectedChoice || unlockedPacks[0]?.id }, e.currentTarget)}
                >
                  盖章预约
                </button>
              </>
            )}
          </div>
        )}

        {/* 072 疯狂博士的整形机器: full stage with power switch lever */}
        {cardId === "072" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">副词条重塑手术室 · 95% 觉醒 A/S/SS 副词条</span>
            <div className="gi-wmodal-grid">
              {deckViews.map((d) => (
                <button
                  key={d.cardId}
                  type="button"
                  className={"gi-wmodal-choice" + ((selectedTarget || deckViews[0]?.cardId) === d.cardId ? " is-selected" : "")}
                  onClick={() => {
                    playDialClick();
                    setSelectedTarget(d.cardId);
                  }}
                >
                  <strong>{d.manifest.shortTitle}</strong>
                  <small>当前副词条 {d.subAffixes.length} 条</small>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="gi-btn gi-btn--coral"
              disabled={busy}
              onClick={(e) => {
                playSwitchLever();
                submit({ cardId, action: "primary", targetCardId: selectedTarget || deckViews[0]?.cardId }, e.currentTarget);
              }}
            >
              拉下电闸手术
            </button>
          </div>
        )}

        {/* 036 回收屋: closed repair room */}
        {cardId === "036" && (
          <div className="gi-wmodal-stage-pad">
            {view.custom?.repairCards ? (
              <>
                <span className="gi-eyebrow">闭门维修房</span>
                <p className="gi-wmodal-desc">
                  {view.ready ? "重炼已完工！现在开门验收高阶奖励。" : "门内正在重炼，切记中途偷看将直接作废！"}
                </p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {view.ready ? (
                    <button
                      type="button"
                      className="gi-btn"
                      disabled={busy}
                      onClick={(e) => submit({ cardId, action: "repair_claim" }, e.currentTarget)}
                    >
                      开门验收
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="gi-btn gi-btn--coral"
                      disabled={busy}
                      onClick={(e) => submit({ cardId, action: "repair_peek" }, e.currentTarget)}
                    >
                      忍不住偷看（作废）
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <span className="gi-eyebrow">选 2 张多余重复卡锁门重炼 15 分钟</span>
                <div className="gi-wmodal-grid">
                  {ownedDuplicates.slice(0, 8).map((d) => {
                    const picked = selectedPair.includes(d.cardId);
                    return (
                      <button
                        key={d.cardId}
                        type="button"
                        className={"gi-wmodal-choice" + (picked ? " is-selected" : "")}
                        onClick={() => {
                          playDialClick();
                          setSelectedPair((cur) =>
                            picked ? cur.filter((x) => x !== d.cardId) : [...cur, d.cardId].slice(-2),
                          );
                        }}
                      >
                        <strong>{d.name}</strong>
                        <small>持有 ×{d.copies}</small>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="gi-btn"
                  disabled={busy || selectedPair.length < 2}
                  onClick={(e) => submit({ cardId, action: "primary", cardIds: selectedPair }, e.currentTarget)}
                >
                  锁门开始重炼 ({selectedPair.length}/2)
                </button>
              </>
            )}
          </div>
        )}

        {/* 097 3D相机 */}
        {cardId === "097" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">立体显影取景框 · 对准目标按快门</span>
            <div className="gi-wmodal-grid">
              {otherDeck.map((other) => (
                <button
                  key={other.cardId}
                  type="button"
                  className={"gi-wmodal-choice" + ((selectedTarget || otherDeck[0]?.cardId) === other.cardId ? " is-selected" : "")}
                  onClick={() => {
                    playDialClick();
                    setSelectedTarget(other.cardId);
                  }}
                >
                  <strong>{other.manifest.shortTitle}</strong>
                  <small>{other.manifest.effectLine}</small>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="gi-btn gi-btn--sea"
              disabled={busy || otherDeck.length === 0}
              onClick={(e) => submit({ cardId, action: "primary", targetCardId: selectedTarget || otherDeck[0]?.cardId }, e.currentTarget)}
            >
              按下立体快门
            </button>
          </div>
        )}

        {/* 063 虚拟餐厅: 3-course menu -> nutrient buff */}
        {cardId === "063" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">幻境主厨点餐台 · 搭配前菜 / 主菜 / 甜点</span>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {["海露汤", "森林沙拉"].map((item) => (
                <button
                  key={item}
                  type="button"
                  className={"gi-chip" + (restaurantMenu.starter === item ? " is-on" : "")}
                  onClick={() => setRestaurantMenu((m) => ({ ...m, starter: item }))}
                >
                  前菜·{item}
                </button>
              ))}
              {["秘境烤肉", "深海鱼排"].map((item) => (
                <button
                  key={item}
                  type="button"
                  className={"gi-chip" + (restaurantMenu.main === item ? " is-on" : "")}
                  onClick={() => setRestaurantMenu((m) => ({ ...m, main: item }))}
                >
                  主菜·{item}
                </button>
              ))}
            </div>
            <div className="gi-wmodal-grid">
              {[
                { id: "exp", title: "全卡经验 +2", sub: "在岗全卡同步成长" },
                { id: "cd", title: "CD 瞬间加速", sub: "冷却中组件减半" },
                { id: "journey", title: "旅途直冲", sub: "旅途进度 +55" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={"gi-wmodal-choice" + ((selectedChoice || "exp") === opt.id ? " is-selected" : "")}
                  onClick={() => {
                    playDialClick();
                    setSelectedChoice(opt.id);
                  }}
                >
                  <strong>{opt.title}</strong>
                  <small>{opt.sub}</small>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="gi-btn"
              disabled={busy}
              onClick={(e) => submit({ cardId, action: "primary", choice: selectedChoice || "exp", menu: restaurantMenu }, e.currentTarget)}
            >
              享用秘制大餐
            </button>
          </div>
        )}

        {/* 025 风险骰子: Quick roll or open 3D Dorias Casino Stage */}
        {cardId === "025" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">多利亚斯赌台 · 二十面风险骰</span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="gi-btn"
                disabled={busy}
                onClick={(e) => submit({ cardId, action: "primary" }, e.currentTarget)}
              >
                桌面快掷一骰
              </button>
              {onOpenDiceStage && (
                <button
                  type="button"
                  className="gi-btn gi-btn--coral"
                  onClick={() => {
                    playClick();
                    onClose();
                    onOpenDiceStage();
                  }}
                >
                  进入 3D 赌台
                </button>
              )}
            </div>
          </div>
        )}

        {/* 015 任性魔神: 3 wishes */}
        {cardId === "015" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">魔神神灯圣殿 · 三选一心愿</span>
            <div className="gi-wmodal-grid">
              {[
                { id: "pack", title: "稀有 / 全幅包券", sub: "直接签收高阶卡包券" },
                { id: "upgrade", title: "成长直升 + 副词条", sub: "首格卡直升并觉醒 A+" },
                { id: "coins", title: "丰厚金币礼金", sub: "立得高额金币" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={"gi-wmodal-choice" + ((selectedChoice || "pack") === opt.id ? " is-selected" : "")}
                  onClick={() => {
                    playDialClick();
                    setSelectedChoice(opt.id);
                  }}
                >
                  <strong>{opt.title}</strong>
                  <small>{opt.sub}</small>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="gi-btn"
              disabled={busy}
              onClick={(e) => submit({ cardId, action: "primary", choice: selectedChoice || "pack", targetCardId: deckViews[0]?.cardId }, e.currentTarget)}
            >
              向魔神许愿
            </button>
          </div>
        )}

        {/* 024 如果电视: 3-channel knob */}
        {cardId === "024" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">平行未来显像管电视 · 旋转频道锁定</span>
            <div className="gi-wmodal-grid">
              {[
                { ch: 1, title: "频道 1 · 福缘奇遇", sub: "下次必出正向奇遇奖励" },
                { ch: 2, title: "频道 2 · 猎人交锋", sub: "下次必出对战交锋" },
                { ch: 3, title: "频道 3 · 稀有线索", sub: "下次必出稀有剧情线索" },
              ].map((c) => (
                <button
                  key={c.ch}
                  type="button"
                  className={"gi-wmodal-choice" + (tvChannel === c.ch ? " is-selected" : "")}
                  onClick={() => {
                    playDialClick();
                    setTvChannel(c.ch);
                  }}
                >
                  <strong>{c.title}</strong>
                  <small>{c.sub}</small>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="gi-btn gi-btn--sea"
              disabled={busy}
              onClick={(e) => submit({ cardId, action: "primary", channel: tvChannel }, e.currentTarget)}
            >
              录制锁定频道
            </button>
          </div>
        )}

        {/* 011 黄金天秤 */}
        {cardId === "011" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">命运二选一秤盘 · 金针指向更优解</span>
            <div className="gi-wmodal-grid">
              <button
                type="button"
                className="gi-wmodal-choice is-selected"
                disabled={busy}
                onClick={(e) => submit({ cardId, action: "primary", choice: "left" }, e.currentTarget)}
              >
                <strong>左盘 · 奇运注能</strong>
                <small>立即获得丰厚奇运</small>
              </button>
              <button
                type="button"
                className="gi-wmodal-choice"
                disabled={busy}
                onClick={(e) => submit({ cardId, action: "primary", choice: "right" }, e.currentTarget)}
              >
                <strong>右盘 · 旅途提速</strong>
                <small>推进一大截旅途进度</small>
              </button>
            </div>
          </div>
        )}

        {/* 012 黄金辞典 */}
        {cardId === "012" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">每日金光词页 · 点亮词灵悬赏</span>
            <div className="gi-wmodal-grid">
              {["奇兽", "咒语", "异画"].map((kw) => (
                <button
                  key={kw}
                  type="button"
                  className={"gi-wmodal-choice" + ((selectedChoice || "奇兽") === kw ? " is-selected" : "")}
                  onClick={() => {
                    playDialClick();
                    setSelectedChoice(kw);
                  }}
                >
                  <strong>关键词 · {kw}</strong>
                  <small>铭记获 3 次悬赏加成</small>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="gi-btn"
              disabled={busy}
              onClick={(e) => submit({ cardId, action: "primary", choice: selectedChoice || "奇兽" }, e.currentTarget)}
            >
              铭记金光词条
            </button>
          </div>
        )}

        {/* 060 失物速递 */}
        {cardId === "060" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">招领包裹三选一</span>
            <div className="gi-wmodal-grid">
              {[
                { id: "A", title: "微颤的蜡封卷轴", sub: "隐约透出念力咒纹" },
                { id: "B", title: "带着草香的帆布包", sub: "沾满荒野林间露水" },
                { id: "C", title: "古铜指南针匣", sub: "指针微微偏向秘境" },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="gi-wmodal-choice"
                  disabled={busy}
                  onClick={(e) => submit({ cardId, action: "primary", choice: p.id }, e.currentTarget)}
                >
                  <strong>{p.title}</strong>
                  <small>{p.sub}</small>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 034 万能问卷 */}
        {cardId === "034" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">向岛上 NPC 投递问卷换取情报</span>
            <div className="gi-wmodal-grid">
              {["询问秘境捷径", "打听奇兽行踪", "探听对手底牌"].map((q) => (
                <button
                  key={q}
                  type="button"
                  className="gi-wmodal-choice"
                  disabled={busy}
                  onClick={(e) => submit({ cardId, action: "primary", choice: q }, e.currentTarget)}
                >
                  <strong>{q}</strong>
                  <small>推进旅途 + 下战看穿 2 卡</small>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 061 投币式体检 */}
        {cardId === "061" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">投币体检舱 · 每次投入 10 金币</span>
            <p className="gi-wmodal-desc">检出体魄充沛获全队成长 +40%，小概率触发念力觉醒赠稀有包券并拉满旅途进度！</p>
            <button
              type="button"
              className="gi-btn gi-btn--leaf"
              disabled={busy}
              onClick={(e) => {
                playSwitchLever();
                submit({ cardId, action: "primary" }, e.currentTarget);
              }}
            >
              投 10 金币拉杆
            </button>
          </div>
        )}

        {/* 046 金粉少女: swipe/tap golden stars */}
        {cardId === "046" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">轻点擦集飘落金星（已收集 {sweptStars.length}/6 · 满星 +30% 金币）</span>
            <div className="gi-gold-dust-board">
              {STAR_COORDS.map((st) => {
                const swept = sweptStars.includes(st.id);
                return (
                  <button
                    key={st.id}
                    type="button"
                    className={"gi-gold-spark-dot" + (swept ? " is-swept" : "")}
                    style={{ left: st.left, top: st.top }}
                    onPointerEnter={() => {
                      if (!swept) {
                        playDialClick();
                        setSweptStars((cur) => (cur.includes(st.id) ? cur : [...cur, st.id]));
                      }
                    }}
                    onClick={() => {
                      if (!swept) {
                        playDialClick();
                        setSweptStars((cur) => (cur.includes(st.id) ? cur : [...cur, st.id]));
                      }
                    }}
                    aria-label="擦集金星"
                  >
                    <i className="gi-sparkle" />
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="gi-btn"
              disabled={busy}
              onClick={(e) => submit({ cardId, action: "primary", sweepRatio: sweptStars.length / 6 }, e.currentTarget)}
            >
              收取金粉金币
            </button>
          </div>
        )}

        {/* 006 产酒之泉 */}
        {cardId === "006" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">陈酿酒窖 · 当前 {view.progressLabel}</span>
            <p className="gi-wmodal-desc">陈酿阶数越高单价越昂贵，满 6 阶开坛还将附带旅途奇遇进度。</p>
            <button
              type="button"
              className="gi-btn gi-btn--coral"
              disabled={busy}
              onClick={(e) => submit({ cardId, action: "primary" }, e.currentTarget)}
            >
              立即开坛售酒
            </button>
          </div>
        )}

        {/* 008 不可思议之池 */}
        {cardId === "008" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">生态混养鱼塘 · 当前 {view.progressLabel}</span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="gi-btn gi-btn--sea"
                disabled={busy}
                onClick={(e) => submit({ cardId, action: "pond_stock" }, e.currentTarget)}
              >
                投放鱼苗
              </button>
              <button
                type="button"
                className="gi-btn"
                disabled={busy || view.charges <= 0}
                onClick={(e) => submit({ cardId, action: "pond_harvest" }, e.currentTarget)}
              >
                捕捞兑付金币
              </button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
