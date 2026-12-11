import React, { useState } from "react";
import WidgetSheet from "./WidgetSheet.tsx";
import WidgetInstrument from "./WidgetInstrument.tsx";
import { formatCountdown, presentTile } from "./widget-presentation.ts";
import { HourglassGlyph } from "../components/IslandGlyphs.jsx";
import { Coins } from "../components/Coin.jsx";
import { WidgetGlyph } from "../components/IslandGlyphs.jsx";
import type { WidgetInteractionPayload, WidgetRuntimeView, SubAffix } from "../domain/types.ts";
import { CARD_CATALOG, getCatalogCard } from "../domain/cards-catalog.ts";
import { CONSUMABLE_SPECS, isConsumableCard } from "../domain/consumables.ts";
import { describeSubAffix } from "../domain/sub-affixes.ts";
import { playBubblePop, playClick, playDialClick, playSwitchLever } from "../utils/sound.js";

export interface WidgetDrawerModalProps {
  view: WidgetRuntimeView | null;
  deckViews: WidgetRuntimeView[];
  ownedDuplicates?: Array<{ cardId: string; name: string; copies: number; rank?: string }>;
  ownedCards?: Array<{ cardId: string; name: string; rank?: string; hasAltArt?: boolean; subAffixes?: SubAffix[] }>;
  damagedConsumables?: Array<{ cardId: string; name: string; remaining: number; max: number; unitLabel: string }>;
  severableCards?: Array<{ cardId: string; name: string; severed: boolean }>;
  unlockedPacks?: Array<{ id: string; name: string }>;
  busy?: boolean;
  onSubmit: (payload: WidgetInteractionPayload, source: HTMLElement | null) => Promise<void> | void;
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
  ownedCards = [],
  damagedConsumables = [],
  severableCards = [],
  unlockedPacks = [
    { id: "relic", name: "基础包" },
    { id: "adventure", name: "冒险包" },
    { id: "wilds", name: "生态包" },
    { id: "dorias", name: "奇运包" },
  ],
  busy = false,
  onSubmit,
  onClose,
}: WidgetDrawerModalProps) {
  const [selectedTarget, setSelectedTarget] = useState<string>("");
  const [selectedChoice, setSelectedChoice] = useState<string>("");
  const [selectedSource, setSelectedSource] = useState<string>("");
  const [poppedCount, setPoppedCount] = useState(0);
  const [sweptStars, setSweptStars] = useState<number[]>([]);
  const [tvChannel, setTvChannel] = useState<number>(1);
  const [restaurantMenu, setRestaurantMenu] = useState({ starter: "海露汤", main: "秘境烤肉", dessert: "星芒布丁" });
  void unlockedPacks;
  void tvChannel;
  void setTvChannel;

  if (!view) return null;
  const { cardId, manifest } = view;
  const tile = presentTile(view);
  const otherDeck = deckViews.filter((v) => v.cardId !== cardId);
  const reservableCatalog = CARD_CATALOG.filter(
    (c) => (c.type === "slot" || c.type === "item") && c.rank !== "S" && c.rank !== "SS",
  );
  const nonAltOwned = ownedCards.filter((c) => !c.hasAltArt);
  const cardsWithSubAffix = ownedCards.filter((c) => c.cardId !== "022" && (c.subAffixes?.length || 0) > 0);
  const lowDuplicates = ownedDuplicates.filter((d) => d.cardId !== "022" && ["H", "G", "F"].includes(d.rank || ""));

  function submit(payload: WidgetInteractionPayload, el: HTMLElement | null) {
    if (busy) return;
    void onSubmit(payload, el);
  }

  return (
    <WidgetSheet
      number={/^\d+$/.test(cardId) ? cardId : undefined}
      title={
        <>
          <WidgetGlyph name={manifest.icon} size={20} />
          <span>{manifest.title}</span>
        </>
      }
      subtitle={manifest.effectLine}
      accent={manifest.accent}
      onClose={busy ? undefined : onClose}
    >
      <div className="gi-wmodal-body">
        <div className={`gi-wsheet-status gi-dev accent-${manifest.accent}`}>
          <WidgetInstrument view={view} p={tile} />
          <p className="gi-dev-status">
            <span className="gi-dev-status-text">{view.statusLine}</span>
            {tile.countdownMs > 0 && (
              <span className="gi-dev-eta">
                <HourglassGlyph size={12} />
                <b>{formatCountdown(tile.countdownMs)}</b>
                <small>{tile.countdownLabel}</small>
              </span>
            )}
          </p>
        </div>

        {/* 051 掌上飞龙: pick target active widget to refresh CD */}
        {cardId === "051" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">选一张卡，让它立刻跳过冷却</span>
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
                  <small>{other.cooldownRemainingMs > 0 ? "冷却中" : "已就绪"}</small>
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
            <span className="gi-eyebrow">选一位伙伴来模仿</span>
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
                  <small>{other.manifest.effectLine}</small>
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
            <span className="gi-eyebrow">二选一兑换（白银 {view.progressLabel}）</span>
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
                <small>给一张卡 +4~8 成长</small>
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
              {view.ready ? "立即兑换" : "白银还没满 100"}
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
            <span className="gi-eyebrow">点卡牌把它剪出卡池，再点一次复原（{view.progressLabel}）</span>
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
                  <small>{c.severed ? "已剪掉 · 点击复原" : "点击剪掉"}</small>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 029 强制预约券: reserve ANY non-S/SS regular card */}
        {cardId === "029" && (
          <div className="gi-wmodal-stage-pad">
            {view.custom?.reservedCardId ? (
              <>
                <span className="gi-eyebrow">预约单</span>
                <p className="gi-wmodal-desc">
                  已预约卡牌：<b>{getCatalogCard(String(view.custom.reservedCardId))?.name || String(view.custom.reservedCardId)}</b>（{view.ready ? "已到货，签收就是你的！" : "正在送来的路上"}）
                </p>
                <button
                  type="button"
                  className="gi-btn"
                  disabled={busy || !view.ready}
                  onClick={(e) => submit({ cardId, action: "claim_reservation" }, e.currentTarget)}
                >
                  签收预约卡牌
                </button>
              </>
            ) : (
              <>
                <span className="gi-eyebrow">选一张 S 级以下的卡（越稀有送得越久）</span>
                <div className="gi-wmodal-grid">
                  {reservableCatalog.slice(0, 24).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={"gi-wmodal-choice" + ((selectedTarget || reservableCatalog[0]?.id) === c.id ? " is-selected" : "")}
                      onClick={() => {
                        playDialClick();
                        setSelectedTarget(c.id);
                      }}
                    >
                      <strong>{c.name}</strong>
                      <small>{c.rank} 级 · № {c.number}</small>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="gi-btn"
                  disabled={busy}
                  onClick={(e) => submit({ cardId, action: "primary", targetCardId: selectedTarget || reservableCatalog[0]?.id }, e.currentTarget)}
                >
                  盖章预约
                </button>
              </>
            )}
          </div>
        )}

        {/* 005 神隐之洞: 6h -> re-roll 1 card to a strictly higher-tier sub-affix */}
        {cardId === "005" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">选一张卡放进洞里重铸副词条</span>
            <div className="gi-wmodal-grid">
              {ownedCards.slice(0, 16).map((c) => (
                <button
                  key={c.cardId}
                  type="button"
                  className={"gi-wmodal-choice" + ((selectedTarget || ownedCards[0]?.cardId) === c.cardId ? " is-selected" : "")}
                  onClick={() => {
                    playDialClick();
                    setSelectedTarget(c.cardId);
                  }}
                >
                  <strong>{c.name}</strong>
                  <small>已有副词条 {c.subAffixes?.length || 0} 条</small>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="gi-btn"
              disabled={busy || !view.ready || ownedCards.length === 0}
              onClick={(e) => submit({ cardId, action: "primary", targetCardId: selectedTarget || ownedCards[0]?.cardId }, e.currentTarget)}
            >
              {view.ready ? "放进神隐之洞" : "还在蓄力"}
            </button>
          </div>
        )}

        {/* 012 黄金辞典: 8h -> destroy 1 source card & transfer 1 sub-affix onto target card */}
        {cardId === "012" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">把一张卡的副词条转给另一张（源卡会消失）</span>
            {cardsWithSubAffix.length === 0 ? (
              <p className="gi-wmodal-desc">暂无带有可转移副词条的源卡牌（脱拉A梦受保护不可销毁）。</p>
            ) : (
              <>
                <small style={{ color: "var(--coral-hi)" }}>第一步：选出词条的卡（会消失）</small>
                <div className="gi-wmodal-grid">
                  {cardsWithSubAffix.slice(0, 10).map((c) => {
                    const firstDesc = c.subAffixes?.[0] ? describeSubAffix(c.subAffixes[0]) : null;
                    return (
                      <button
                        key={c.cardId}
                        type="button"
                        className={"gi-wmodal-choice" + ((selectedSource || cardsWithSubAffix[0]?.cardId) === c.cardId ? " is-selected" : "")}
                        onClick={() => {
                          playDialClick();
                          setSelectedSource(c.cardId);
                        }}
                      >
                        <strong>{c.name}</strong>
                        <small>{firstDesc ? firstDesc.short : "含副词条"}</small>
                      </button>
                    );
                  })}
                </div>
                <small style={{ color: "var(--sun)" }}>第二步：选接收词条的卡</small>
                <div className="gi-wmodal-grid">
                  {ownedCards
                    .filter((c) => c.cardId !== (selectedSource || cardsWithSubAffix[0]?.cardId))
                    .slice(0, 10)
                    .map((c) => (
                      <button
                        key={c.cardId}
                        type="button"
                        className={"gi-wmodal-choice" + (selectedTarget === c.cardId ? " is-selected" : "")}
                        onClick={() => {
                          playDialClick();
                          setSelectedTarget(c.cardId);
                        }}
                      >
                        <strong>{c.name}</strong>
                        <small>接收词条</small>
                      </button>
                    ))}
                </div>
                <button
                  type="button"
                  className="gi-btn gi-btn--coral"
                  disabled={busy || !view.ready || !selectedTarget}
                  onClick={(e) => {
                    const srcId = selectedSource || cardsWithSubAffix[0]?.cardId;
                    const srcCard = cardsWithSubAffix.find((c) => c.cardId === srcId);
                    submit(
                      {
                        cardId,
                        action: "primary",
                        cardIds: [srcId],
                        targetCardId: selectedTarget,
                        choice: srcCard?.subAffixes?.[0]?.id,
                      },
                      e.currentTarget,
                    );
                  }}
                >
                  {view.ready ? "确认传承" : "还在蓄力"}
                </button>
              </>
            )}
          </div>
        )}

        {/* 017 大天使的气息: 24h -> turn ANY normal owned card into Full-Art! */}
        {cardId === "017" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">选一张卡点化成全幅异画</span>
            {nonAltOwned.length === 0 ? (
              <p className="gi-wmodal-desc">所有已收录卡牌均已解锁全幅异画！</p>
            ) : (
              <div className="gi-wmodal-grid">
                {nonAltOwned.slice(0, 16).map((c) => (
                  <button
                    key={c.cardId}
                    type="button"
                    className={"gi-wmodal-choice" + ((selectedTarget || nonAltOwned[0]?.cardId) === c.cardId ? " is-selected" : "")}
                    onClick={() => {
                      playDialClick();
                      setSelectedTarget(c.cardId);
                    }}
                  >
                    <strong>{c.name}</strong>
                    <small>{c.rank || ""} 级 · 点化全幅</small>
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className="gi-btn"
              disabled={busy || !view.ready || nonAltOwned.length === 0}
              onClick={(e) => submit({ cardId, action: "primary", targetCardId: selectedTarget || nonAltOwned[0]?.cardId }, e.currentTarget)}
            >
              {view.ready ? "点化成全幅异画" : "圣光还在凝聚"}
            </button>
          </div>
        )}

        {/* 031 给死者的往返明信片: mail 1 duplicate card -> growth copies */}
        {cardId === "031" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">选一张多余的重复卡寄出，换回成长点</span>
            {ownedDuplicates.filter((d) => d.cardId !== "022").length === 0 ? (
              <p className="gi-wmodal-desc">暂无可寄出的多余重复卡（脱拉A梦不可寄出）。</p>
            ) : (
              <div className="gi-wmodal-grid">
                {ownedDuplicates
                  .filter((d) => d.cardId !== "022")
                  .slice(0, 8)
                  .map((d) => (
                    <button
                      key={d.cardId}
                      type="button"
                      className={"gi-wmodal-choice" + ((selectedSource || d.cardId) === d.cardId ? " is-selected" : "")}
                      onClick={() => {
                        playDialClick();
                        setSelectedSource(d.cardId);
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
              disabled={busy || !view.ready || ownedDuplicates.filter((d) => d.cardId !== "022").length === 0}
              onClick={(e) => {
                const src = selectedSource || ownedDuplicates.find((d) => d.cardId !== "022")?.cardId || "";
                submit({ cardId, action: "primary", cardIds: [src], targetCardId: selectedTarget || otherDeck[0]?.cardId || cardId }, e.currentTarget);
              }}
            >
              {view.ready ? "寄出明信片" : "邮路还没准备好"}
            </button>
          </div>
        )}

        {/* 697 黑色素蜥蜴: swallow excess H/G/F duplicate card -> coins */}
        {cardId === "697" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">喂一张多余的低阶重复卡（H / G / F 级）</span>
            {lowDuplicates.length === 0 ? (
              <p className="gi-wmodal-desc">当前没有多余的 H / G / F 级低阶重复卡。</p>
            ) : (
              <div className="gi-wmodal-grid">
                {lowDuplicates.slice(0, 8).map((d) => (
                  <button
                    key={d.cardId}
                    type="button"
                    className={"gi-wmodal-choice" + ((selectedTarget || lowDuplicates[0]?.cardId) === d.cardId ? " is-selected" : "")}
                    onClick={() => {
                      playDialClick();
                      setSelectedTarget(d.cardId);
                    }}
                  >
                    <strong>{d.name}</strong>
                    <small>{d.rank} 级 · ×{d.copies}</small>
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className="gi-btn"
              disabled={busy || lowDuplicates.length === 0}
              onClick={(e) => submit({ cardId, action: "primary", targetCardId: selectedTarget || lowDuplicates[0]?.cardId }, e.currentTarget)}
            >
              投喂换金币
            </button>
          </div>
        )}

        {/* 12 Finite-Charge Consumables target picker */}
        {isConsumableCard(cardId) && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">
              选择目标 · 还能用 {view.progressLabel}，用完这张卡就会消失
            </span>
            {CONSUMABLE_SPECS[cardId].needsTarget === "wishlist_card" ? (
              <div className="gi-wmodal-grid">
                {reservableCatalog.slice(0, 20).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={"gi-wmodal-choice" + ((selectedTarget || reservableCatalog[0]?.id) === c.id ? " is-selected" : "")}
                    onClick={() => {
                      playDialClick();
                      setSelectedTarget(c.id);
                    }}
                  >
                    <strong>{c.name}</strong>
                    <small>{c.rank} 级</small>
                  </button>
                ))}
              </div>
            ) : (
              <div className="gi-wmodal-grid">
                {ownedCards
                  .filter((c) => c.cardId !== cardId)
                  .slice(0, 16)
                  .map((c) => (
                    <button
                      key={c.cardId}
                      type="button"
                      className={"gi-wmodal-choice" + ((selectedTarget || ownedCards.find((x) => x.cardId !== cardId)?.cardId) === c.cardId ? " is-selected" : "")}
                      onClick={() => {
                        playDialClick();
                        setSelectedTarget(c.cardId);
                      }}
                    >
                      <strong>{c.name}</strong>
                      <small>{c.cardId === "091" && cardId === "14170" ? "彩蛋 · 连满 2 层旅途!" : "设为目标"}</small>
                    </button>
                  ))}
              </div>
            )}
            <button
              type="button"
              className="gi-btn gi-btn--coral"
              disabled={busy || !view.ready}
              onClick={(e) => {
                const fallbackTarget =
                  CONSUMABLE_SPECS[cardId].needsTarget === "wishlist_card"
                    ? reservableCatalog[0]?.id
                    : ownedCards.find((x) => x.cardId !== cardId)?.cardId;
                submit({ cardId, action: "primary", targetCardId: selectedTarget || fallbackTarget }, e.currentTarget);
              }}
            >
              {CONSUMABLE_SPECS[cardId].actionLabel}（余 {view.charges}）
            </button>
          </div>
        )}

        {/* 072 疯狂博士的整形机器: full stage with power switch lever */}
        {cardId === "072" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">选一张卡上手术台，重洗副词条</span>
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
              拉下电闸，开始手术
            </button>
          </div>
        )}

        {/* 036 回收屋: closed repair room for damaged consumable cards */}
        {cardId === "036" && (
          <div className="gi-wmodal-stage-pad">
            {view.custom?.repairTargetId ? (
              <>
                <span className="gi-eyebrow">闭门回收屋</span>
                <p className="gi-wmodal-desc">
                  正在修复：<b>{CONSUMABLE_SPECS[String(view.custom.repairTargetId)]?.name || String(view.custom.repairTargetId)}</b>。
                  {view.ready ? " 已补满全部次数，现在开门验收！" : " 缺得越多耗时越长，中途推门偷看会立刻作废！"}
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
                <span className="gi-eyebrow">选一张用过的消耗卡放进去修满</span>
                {damagedConsumables.length === 0 ? (
                  <p className="gi-wmodal-desc">现在没有要修的消耗卡（用过但还没用完的才能修）。</p>
                ) : (
                  <div className="gi-wmodal-grid">
                    {damagedConsumables.map((c) => (
                      <button
                        key={c.cardId}
                        type="button"
                        className={"gi-wmodal-choice" + ((selectedTarget || damagedConsumables[0]?.cardId) === c.cardId ? " is-selected" : "")}
                        onClick={() => {
                          playDialClick();
                          setSelectedTarget(c.cardId);
                        }}
                      >
                        <strong>{c.name}</strong>
                        <small>剩余 {c.remaining}/{c.max}{c.unitLabel}</small>
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  className="gi-btn"
                  disabled={busy || damagedConsumables.length === 0}
                  onClick={(e) => submit({ cardId, action: "primary", targetCardId: selectedTarget || damagedConsumables[0]?.cardId }, e.currentTarget)}
                >
                  关门开始修理
                </button>
              </>
            )}
          </div>
        )}

        {/* 097 3D相机 */}
        {cardId === "097" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">选一张卡拍下，它会立刻免冷却发动一次</span>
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
            <span className="gi-eyebrow">搭配一份营养餐</span>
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
                { id: "cd", title: "冷却加速", sub: "冷却中的卡等待减半" },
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

        {/* 015 任性魔神: 3 wishes */}
        {cardId === "015" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">三选一心愿</span>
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
            <span className="gi-eyebrow">选一个频道</span>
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
            <span className="gi-eyebrow">二选一</span>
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
            <span className="gi-eyebrow">每次体检投 <Coins value={10} /></span>
            <p className="gi-wmodal-desc">体检结果好会让全队成长加快，偶尔还会送稀有包券。</p>
            <button
              type="button"
              className="gi-btn gi-btn--leaf"
              disabled={busy}
              onClick={(e) => {
                playSwitchLever();
                submit({ cardId, action: "primary" }, e.currentTarget);
              }}
            >
              <Coins value={10} /> 投币拉杆
            </button>
          </div>
        )}

        {/* 046 金粉少女: swipe/tap golden stars */}
        {cardId === "046" && (
          <div className="gi-wmodal-stage-pad">
            <span className="gi-eyebrow">擦亮金星 {sweptStars.length}/6（全部擦亮多拿 30%）</span>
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
            <span className="gi-eyebrow">酒窖 · {view.progressLabel}</span>
            <p className="gi-wmodal-desc">陈得越久卖得越贵；满 6 阶开坛还会推进旅途。</p>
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
            <span className="gi-eyebrow">鱼塘 · {view.progressLabel}</span>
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
                捕捞换金币
              </button>
            </div>
          </div>
        )}
      </div>
    </WidgetSheet>
  );
}
