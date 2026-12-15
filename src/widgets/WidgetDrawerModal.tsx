import React, { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight } from "lucide-react";
import WidgetSheet from "./WidgetSheet.tsx";
import WidgetInstrument from "./WidgetInstrument.tsx";
import { formatCountdown, plainEffect, presentTile } from "./widget-presentation.ts";
import { HourglassGlyph, WidgetGlyph } from "../components/IslandGlyphs.jsx";
import { Coins } from "../components/Coin.jsx";
import { CoinText } from "../components/CoinText.jsx";
import CardPickerGrid, { type CardPickerItem } from "../components/CardPickerGrid.tsx";
import { SubAffixChip, SubAffixRow } from "../components/SubAffixUI.tsx";
import { thumbURL } from "../game.js";
import type { WidgetInteractionPayload, WidgetRuntimeView, SubAffix } from "../domain/types.ts";
import { CARD_CATALOG, getCatalogCard } from "../domain/cards-catalog.ts";
import { CONSUMABLE_SPECS, isConsumableCard } from "../domain/consumables.ts";
import { resolveGenieCardWishPlan, type GenieCardWishPlan } from "../domain/widgets-engine.ts";
import { SLIMMING_POTION_ID, canSlimCard } from "../domain/book-limits.ts";
import { PAUSE_PRESERVE_CARD_IDS } from "../domain/card-tags.ts";
import { describeSubAffix } from "../domain/sub-affixes.ts";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";
import { playBubblePop, playDialClick, playSwitchLever } from "../utils/sound.js";

export interface DrawerOwnedCard {
  cardId: string;
  name: string;
  rank?: string;
  number?: string;
  copies?: number;
  hasAltArt?: boolean;
  subAffixes?: SubAffix[];
  lockedByRepair?: boolean;
  isDeckCard?: boolean;
}

export interface WidgetDrawerModalProps {
  view: WidgetRuntimeView | null;
  deckViews: WidgetRuntimeView[];
  ownedDuplicates?: Array<{ cardId: string; name: string; copies: number; rank?: string; number?: string; hasAltArt?: boolean; subAffixes?: SubAffix[] }>;
  ownedCards?: DrawerOwnedCard[];
  slimmedCardIds?: string[];
  damagedConsumables?: Array<{ cardId: string; name: string; remaining: number; max: number; unitLabel: string; repairDurationMs?: number; rank?: string; number?: string; hasAltArt?: boolean }>;
  severableCards?: Array<{ cardId: string; name: string; severed: boolean; rank?: string; number?: string; hasAltArt?: boolean }>;
  genieWishPlan?: GenieCardWishPlan;
  unlockedPacks?: Array<{ id: string; name: string }>;
  walletCoins?: number;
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

function formatRepairEta(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return "可恢复";
  const totalMin = Math.max(1, Math.ceil(ms / 60_000));
  if (totalMin < 60) return `预计 ${totalMin} 分钟`;
  const hours = Number((totalMin / 60).toFixed(1));
  return `预计 ${hours} 小时`;
}

function reserveEtaLabel(rank?: string): string {
  const r = String(rank || "C").toUpperCase();
  if (r === "A") return "约 6 小时";
  if (r === "B") return "约 3 小时";
  if (r === "C" || r === "D") return "约 1 小时";
  if (r === "E" || r === "F") return "约 30 分钟";
  return "约 10 分钟";
}

export default function WidgetDrawerModal({
  view,
  deckViews,
  ownedDuplicates = [],
  ownedCards = [],
  slimmedCardIds = [],
  damagedConsumables = [],
  severableCards = [],
  genieWishPlan,
  unlockedPacks,
  walletCoins = 0,
  busy = false,
  onSubmit,
  onClose,
}: WidgetDrawerModalProps) {
  void unlockedPacks;
  const [selectedTarget, setSelectedTarget] = useState<string>("");
  const [selectedChoice, setSelectedChoice] = useState<string>("");
  const [selectedSource, setSelectedSource] = useState<string>("");
  const [selectedAffixId, setSelectedAffixId] = useState<string>("");
  const [poppedCount, setPoppedCount] = useState(0);
  const [sweptStars, setSweptStars] = useState<number[]>([]);
  const [restaurantMenu, setRestaurantMenu] = useState({ starter: "海露汤", main: "秘境烤肉" });

  const ownedById = useMemo(
    () => new Map(ownedCards.map((c) => [c.cardId, c])),
    [ownedCards],
  );

  // Regular cards eligible for 029 reservation (non-S/SS, non-reserved) and 064 love potion (non-SS, non-reserved)
  const reservableCatalog = useMemo(
    () =>
      CARD_CATALOG.filter(
        (c) =>
          (c.type === "slot" || c.type === "item") &&
          c.rank !== "S" &&
          c.rank !== "SS" &&
          !RESERVED_EVENT_CARD_IDS.has(c.id),
      ),
    [],
  );

  const wishlistCatalog = useMemo(
    () =>
      CARD_CATALOG.filter(
        (c) =>
          (c.type === "slot" || c.type === "item") &&
          c.rank !== "SS" &&
          !RESERVED_EVENT_CARD_IDS.has(c.id),
      ),
    [],
  );

  if (!view) return null;
  const { cardId, manifest } = view;
  const tile = presentTile(view);
  const otherDeck = deckViews.filter((v) => v.cardId !== cardId);
  const cameraTargets = otherDeck.filter((v) => !PAUSE_PRESERVE_CARD_IDS.has(v.cardId));
  const deckOwnedCards = ownedCards.filter((c) => c.isDeckCard !== false);
  const nonAltOwned = ownedCards.filter((c) => !c.hasAltArt);
  const cardsWithSubAffix = deckOwnedCards.filter(
    (c) => c.cardId !== "022" && c.cardId !== "012" && !c.lockedByRepair && (c.subAffixes?.length || 0) > 0,
  );
  const mailDuplicates = ownedDuplicates.filter((d) => d.cardId !== "022" && !ownedById.get(d.cardId)?.lockedByRepair);

  const toPickerItem = (c: DrawerOwnedCard, extra: Partial<CardPickerItem> = {}): CardPickerItem => ({
    cardId: c.cardId,
    name: c.name,
    rank: c.rank,
    number: c.number,
    hasAltArt: c.hasAltArt,
    subAffixes: c.subAffixes,
    badge: c.copies && c.copies > 1 ? `×${c.copies}` : undefined,
    ...extra,
  });

  function submit(payload: WidgetInteractionPayload, el: HTMLElement | null) {
    if (busy) return;
    void onSubmit(payload, el);
  }

  /* ---------- Build Drawer Content + Sticky Footer CTA ---------- */
  let bodyContent: React.ReactNode = null;
  let footerContent: React.ReactNode = null;

  if (cardId === "012") {
    /* ===== 012 黄金辞典: 3-step visual card + common SubAffixRow transfer ritual ===== */
    const effectiveSourceId =
      cardsWithSubAffix.some((c) => c.cardId === selectedSource)
        ? selectedSource
        : cardsWithSubAffix[0]?.cardId || "";
    const sourceCard = cardsWithSubAffix.find((c) => c.cardId === effectiveSourceId) || null;
    const sourceAffixes = sourceCard?.subAffixes || [];
    const effectiveAffixId =
      sourceAffixes.some((a) => a.id === selectedAffixId)
        ? selectedAffixId
        : sourceAffixes[0]?.id || "";
    const pickedAffix = sourceAffixes.find((a) => a.id === effectiveAffixId) || null;
    const targetCandidates = deckOwnedCards.filter((c) => c.cardId !== effectiveSourceId);
    const effectiveTargetId =
      targetCandidates.some((c) => c.cardId === selectedTarget) ? selectedTarget : "";
    const targetCard = targetCandidates.find((c) => c.cardId === effectiveTargetId) || null;

    const sourceItems: CardPickerItem[] = cardsWithSubAffix.map((c) =>
      toPickerItem(c, {
        meta: (c.copies || 1) <= 1 ? "仅 1 张 · 转移后消失" : `持有 ×${c.copies} · 消耗 1 张`,
      }),
    );
    const targetItems: CardPickerItem[] = targetCandidates.map((c) =>
      toPickerItem(c, {
        meta: c.subAffixes?.length ? `已有 ${c.subAffixes.length} 条副词条` : "暂无副词条",
      }),
    );

    bodyContent =
      cardsWithSubAffix.length === 0 ? (
        <div className="gi-wmodal-stage-pad">
          <p className="gi-wmodal-desc">
            当前没有带有可转移副词条的源卡牌（脱拉A梦与黄金辞典自身受保护，不可作为源卡销毁）。去商店拆包或用神隐之洞觉醒副词条后再来吧。
          </p>
        </div>
      ) : (
        <div className="gi-dict-flow">
          <section className="gi-dict-step">
            <header className="gi-dict-step-head">
              <span className="gi-step-num is-coral">1</span>
              <div>
                <h4>选择提供词条的源卡牌</h4>
                <p>确认后将销毁 1 张源卡牌，把选中的副词条抽出传承</p>
              </div>
            </header>
            <CardPickerGrid
              items={sourceItems}
              selectedId={effectiveSourceId}
              selectTone="coral"
              ariaLabel="选择源卡牌"
              onSelect={(cid) => {
                setSelectedSource(cid);
                const nextSrc = cardsWithSubAffix.find((c) => c.cardId === cid);
                setSelectedAffixId(nextSrc?.subAffixes?.[0]?.id || "");
                if (selectedTarget === cid) setSelectedTarget("");
              }}
            />
          </section>

          {sourceCard && (
            <section className="gi-dict-step">
              <header className="gi-dict-step-head">
                <span className="gi-step-num is-violet">2</span>
                <div>
                  <h4>从「{sourceCard.name}」选择要转移的副词条</h4>
                  <p>点选词条即可锁定传承，点右侧信息图标可查看 A/S/SS 品阶对照</p>
                </div>
              </header>
              <div className="gi-dict-affix-list">
                {sourceAffixes.map((sub) => (
                  <SubAffixRow
                    key={sub.id}
                    affix={sub}
                    mode="select"
                    selected={effectiveAffixId === sub.id}
                    cardName={sourceCard.name}
                    onSelect={(desc) => setSelectedAffixId(desc.id)}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="gi-dict-step">
            <header className="gi-dict-step-head">
              <span className="gi-step-num is-sun">3</span>
              <div>
                <h4>选择接收副词条的目标卡牌</h4>
                <p>若目标卡已有同名词条，系统会自动保留更高品阶</p>
              </div>
            </header>
            <CardPickerGrid
              items={targetItems}
              selectedId={effectiveTargetId}
              selectTone="sun"
              ariaLabel="选择目标卡牌"
              onSelect={(cid) => setSelectedTarget(cid)}
            />
          </section>

          {sourceCard && pickedAffix && (
            <section className="gi-dict-preview" aria-label="传承预览">
              <div className="gi-dict-preview-row">
                <div className="gi-dict-mini is-src">
                  <img
                    src={thumbURL(sourceCard.cardId, sourceCard.hasAltArt ? "alt" : "normal")}
                    alt={sourceCard.name}
                    loading="lazy"
                  />
                  <span>{sourceCard.name}</span>
                  <em>销毁 1 张</em>
                </div>
                <div className="gi-dict-bridge">
                  <SubAffixChip affix={pickedAffix} size="md" />
                  <ArrowRight size={18} aria-hidden="true" />
                </div>
                <div className={"gi-dict-mini is-dst" + (targetCard ? "" : " is-empty")}>
                  {targetCard ? (
                    <>
                      <img
                        src={thumbURL(targetCard.cardId, targetCard.hasAltArt ? "alt" : "normal")}
                        alt={targetCard.name}
                        loading="lazy"
                      />
                      <span>{targetCard.name}</span>
                      <em>接收词条</em>
                    </>
                  ) : (
                    <span className="gi-dict-placeholder">待选目标卡</span>
                  )}
                </div>
              </div>
              {(sourceCard.copies || 1) <= 1 && (
                <p className="gi-dict-warn">
                  <AlertTriangle size={14} aria-hidden="true" />
                  <span>「{sourceCard.name}」目前仅持有 1 张，传承后会从卡册移出（图鉴收录永久保留）。</span>
                </p>
              )}
            </section>
          )}
        </div>
      );

    footerContent = (
      <button
        type="button"
        className="gi-btn gi-btn--coral"
        disabled={busy || !view.ready || !sourceCard || !pickedAffix || !targetCard}
        onClick={(e) => {
          if (!sourceCard || !pickedAffix || !targetCard) return;
          submit(
            {
              cardId,
              action: "primary",
              cardIds: [sourceCard.cardId],
              targetCardId: targetCard.cardId,
              choice: pickedAffix.id,
            },
            e.currentTarget,
          );
        }}
      >
        {!view.ready
          ? "黄金辞典蓄力中"
          : !targetCard
            ? "请先选择目标卡牌"
            : `确认将「${describeSubAffix(pickedAffix!)?.short}」传承给「${targetCard.name}」`}
      </button>
    );
  } else if (cardId === "005") {
    /* ===== 005 神隐之洞 ===== */
    const effTarget = deckOwnedCards.some((c) => c.cardId === selectedTarget) ? selectedTarget : deckOwnedCards[0]?.cardId || "";
    const targetObj = ownedById.get(effTarget);
    const items = deckOwnedCards.map((c) =>
      toPickerItem(c, {
        meta: c.subAffixes?.length ? `${c.subAffixes.length} 条副词条` : "暂无 · 必觉醒 A+",
      }),
    );
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">选一张卡放进神隐之洞重铸或升阶副词条</span>
        <CardPickerGrid items={items} selectedId={effTarget} selectTone="violet" onSelect={(cid) => setSelectedTarget(cid)} />
        {targetObj && (targetObj.subAffixes?.length || 0) > 0 && (
          <div className="gi-dict-affix-list">
            <span className="gi-eyebrow">当前副词条</span>
            {targetObj.subAffixes!.map((s) => (
              <SubAffixRow key={s.id} affix={s} mode="info" compact cardName={targetObj.name} />
            ))}
          </div>
        )}
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !view.ready || !effTarget}
        onClick={(e) => submit({ cardId, action: "primary", targetCardId: effTarget }, e.currentTarget)}
      >
        {view.ready ? `将「${targetObj?.name || "卡牌"}」放入神隐之洞` : "神隐之洞还在蓄力"}
      </button>
    );
  } else if (cardId === "017") {
    /* ===== 017 大天使的气息 ===== */
    const effTarget = nonAltOwned.some((c) => c.cardId === selectedTarget) ? selectedTarget : nonAltOwned[0]?.cardId || "";
    const targetObj = nonAltOwned.find((c) => c.cardId === effTarget);
    const items = nonAltOwned.map((c) => toPickerItem(c, { meta: "点化为全幅异画" }));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">选一张普通卡牌点化成全幅异画（解锁第 2 副词条槽与 +20% 强度）</span>
        <CardPickerGrid
          items={items}
          selectedId={effTarget}
          selectTone="violet"
          emptyText="所有已收录卡牌均已解锁全幅异画！"
          onSelect={(cid) => setSelectedTarget(cid)}
        />
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !view.ready || !effTarget}
        onClick={(e) => submit({ cardId, action: "primary", targetCardId: effTarget }, e.currentTarget)}
      >
        {view.ready ? `点化「${targetObj?.name || "卡牌"}」为全幅异画` : "圣光还在凝聚"}
      </button>
    );
  } else if (cardId === "014") {
    /* ===== 014 断缘之剪 ===== */
    const items: CardPickerItem[] = severableCards.map((c) => ({
      cardId: c.cardId,
      name: c.name,
      rank: c.rank,
      number: c.number,
      hasAltArt: c.hasAltArt,
      marked: c.severed,
      badge: c.severed ? "已剪掉" : undefined,
      badgeTone: c.severed ? "coral" : undefined,
      meta: c.severed ? "点击放回卡池" : "点击移出卡池",
    }));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">点击任意常规指定卡移出抽卡池，再点一次复原（{view.progressLabel}）</span>
        <CardPickerGrid
          items={items}
          selectTone="coral"
          disabled={busy}
          emptyText="暂无可剪除的常规指定卡。"
          onSelect={(cid, el) => submit({ cardId, action: "primary", targetCardId: cid }, el)}
        />
      </div>
    );
  } else if (cardId === "029") {
    /* ===== 029 强制预约券 ===== */
    const reservedId = view.custom?.reservedCardId ? String(view.custom.reservedCardId) : null;
    if (reservedId) {
      const cat = getCatalogCard(reservedId);
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <span className="gi-eyebrow">预约派送单</span>
          <div className="gi-reserve-ticket">
            <div className="gi-reserve-art">
              <img src={thumbURL(reservedId, "normal")} alt={cat?.name || reservedId} loading="lazy" />
            </div>
            <div className="gi-reserve-copy">
              <strong>{cat?.name || reservedId}</strong>
              <small>№ {cat?.number || reservedId} · {cat?.rank || ""} 级</small>
              <p className="gi-wmodal-desc">
                {view.ready ? "预约卡牌已送达！现在签收直接收入卡册。" : "专员正在全岛搜寻配送，到点必达。"}
              </p>
            </div>
          </div>
        </div>
      );
      footerContent = (
        <button
          type="button"
          className="gi-btn"
          disabled={busy || !view.ready}
          onClick={(e) => submit({ cardId, action: "claim_reservation" }, e.currentTarget)}
        >
          {view.ready ? `签收「${cat?.name || reservedId}」` : "正在派送中"}
        </button>
      );
    } else {
      const effTarget = reservableCatalog.some((c) => c.id === selectedTarget) ? selectedTarget : reservableCatalog[0]?.id || "";
      const picked = getCatalogCard(effTarget);
      const items: CardPickerItem[] = reservableCatalog.map((c) => ({
        cardId: c.id,
        name: c.name,
        rank: c.rank,
        number: c.number,
        badge: ownedById.has(c.id) ? "已有" : "未收录",
        badgeTone: ownedById.has(c.id) ? "sea" : "sun",
        meta: reserveEtaLabel(c.rank),
      }));
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <span className="gi-eyebrow">选一张 S 级以下的常规卡，到点 100% 必得</span>
          <CardPickerGrid items={items} selectedId={effTarget} selectTone="sun" onSelect={(cid) => setSelectedTarget(cid)} />
        </div>
      );
      footerContent = (
        <button
          type="button"
          className="gi-btn"
          disabled={busy || !effTarget}
          onClick={(e) => submit({ cardId, action: "primary", targetCardId: effTarget }, e.currentTarget)}
        >
          盖章预约「{picked?.name || effTarget}」（{reserveEtaLabel(picked?.rank)}）
        </button>
      );
    }
  } else if (cardId === "031") {
    /* ===== 031 往返明信片: 2-step source duplicate + recipient growth target ===== */
    const effSource = mailDuplicates.some((d) => d.cardId === selectedSource) ? selectedSource : mailDuplicates[0]?.cardId || "";
    const effTarget = deckOwnedCards.some((c) => c.cardId === selectedTarget)
      ? selectedTarget
      : otherDeck[0]?.cardId || deckOwnedCards[0]?.cardId || cardId;
    const srcObj = mailDuplicates.find((d) => d.cardId === effSource);
    const dstObj = ownedById.get(effTarget);
    const srcItems: CardPickerItem[] = mailDuplicates.map((d) => ({
      cardId: d.cardId,
      name: d.name,
      rank: d.rank,
      number: d.number,
      hasAltArt: d.hasAltArt,
      badge: `×${d.copies}`,
      meta: d.rank === "SS" ? "回函 +4 张进度" : d.rank === "S" ? "回函 +3 张进度" : d.rank === "A" ? "回函 +2 张进度" : "回函 +1 张进度",
    }));
    const dstItems: CardPickerItem[] = deckOwnedCards.map((c) => toPickerItem(c, { meta: "接收成长进度" }));

    bodyContent =
      mailDuplicates.length === 0 ? (
        <div className="gi-wmodal-stage-pad">
          <p className="gi-wmodal-desc">暂无可寄出的多余普通重复卡（需持有 2 张以上，且脱拉A梦不可寄出）。</p>
        </div>
      ) : (
        <div className="gi-dict-flow">
          <section className="gi-dict-step">
            <header className="gi-dict-step-head">
              <span className="gi-step-num is-coral">1</span>
              <div>
                <h4>选择寄出的多余重复卡（消耗 1 张）</h4>
                <p>寄出越稀有的卡，回函成长进度越丰厚</p>
              </div>
            </header>
            <CardPickerGrid items={srcItems} selectedId={effSource} selectTone="coral" onSelect={(cid) => setSelectedSource(cid)} />
          </section>
          <section className="gi-dict-step">
            <header className="gi-dict-step-head">
              <span className="gi-step-num is-sun">2</span>
              <div>
                <h4>选择接收成长进度的目标卡</h4>
                <p>回函将直接推进该卡牌的突破等级</p>
              </div>
            </header>
            <CardPickerGrid items={dstItems} selectedId={effTarget} selectTone="sun" onSelect={(cid) => setSelectedTarget(cid)} />
          </section>
        </div>
      );
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !view.ready || !effSource || !effTarget}
        onClick={(e) => submit({ cardId, action: "primary", cardIds: [effSource], targetCardId: effTarget }, e.currentTarget)}
      >
        {view.ready ? `寄出「${srcObj?.name || ""}」→ 强化「${dstObj?.name || ""}」` : "邮路还在准备中"}
      </button>
    );
  } else if (cardId === "035") {
    /* ===== 035 变色龙猫 ===== */
    const effTarget = otherDeck.some((d) => d.cardId === selectedTarget) ? selectedTarget : otherDeck[0]?.cardId || "";
    const targetView = otherDeck.find((d) => d.cardId === effTarget);
    const items: CardPickerItem[] = otherDeck.map((d) => ({
      cardId: d.cardId,
      name: d.manifest.title,
      hasAltArt: d.hasAltArt,
      badge: `Lv.${d.level}`,
      meta: plainEffect(d.manifest.effectLine),
      subAffixes: d.subAffixes,
    }));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">选一位 Book! 中的出战伙伴模仿其能力</span>
        <CardPickerGrid
          items={items}
          selectedId={effTarget}
          selectTone="violet"
          emptyText="先把其他卡牌放进 Book!，变色龙猫才能模仿它们。"
          onSelect={(cid) => setSelectedTarget(cid)}
        />
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !effTarget}
        onClick={(e) => submit({ cardId, action: "mimic", targetCardId: effTarget }, e.currentTarget)}
      >
        锁定拟态「{targetView?.manifest.title || "目标"}」
      </button>
    );
  } else if (cardId === "036") {
    /* ===== 036 回收屋 ===== */
    const repairId = view.custom?.repairTargetId ? String(view.custom.repairTargetId) : null;
    if (repairId) {
      const spec = CONSUMABLE_SPECS[repairId];
      const cat = getCatalogCard(repairId);
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <span className="gi-eyebrow">闭门回收屋</span>
          <div className="gi-reserve-ticket">
            <div className="gi-reserve-art">
              <img src={thumbURL(repairId, "normal")} alt={spec?.name || repairId} loading="lazy" />
            </div>
            <div className="gi-reserve-copy">
              <strong>{spec?.name || repairId}</strong>
              <p className="gi-wmodal-desc">
                {view.ready
                  ? "已补满全部次数，现在开门验收取回完好卡牌！"
                  : "正在闭门修补中（缺得越多耗时越长），中途推门偷看会立刻作废并原样退回！"}
              </p>
            </div>
          </div>
        </div>
      );
      footerContent = view.ready ? (
        <button
          type="button"
          className="gi-btn"
          disabled={busy}
          onClick={(e) => submit({ cardId, action: "repair_claim" }, e.currentTarget)}
        >
          开门验收「{spec?.name || repairId}」
        </button>
      ) : (
        <button
          type="button"
          className="gi-btn gi-btn--coral"
          disabled={busy}
          onClick={(e) => submit({ cardId, action: "repair_peek" }, e.currentTarget)}
        >
          忍不住偷看（作废并退回）
        </button>
      );
    } else {
      const effTarget = damagedConsumables.some((c) => c.cardId === selectedTarget)
        ? selectedTarget
        : damagedConsumables[0]?.cardId || "";
      const picked = damagedConsumables.find((c) => c.cardId === effTarget);
      const items: CardPickerItem[] = damagedConsumables.map((c) => ({
        cardId: c.cardId,
        name: c.name,
        rank: c.rank,
        number: c.number,
        hasAltArt: c.hasAltArt,
        badge: c.remaining === 0 ? `空 0/${c.max}${c.unitLabel}` : `${c.remaining}/${c.max}${c.unitLabel}`,
        badgeTone: "coral",
        meta:
          c.remaining === 0
            ? `已用空 · ${formatRepairEta(c.repairDurationMs)}`
            : `缺 ${c.max - c.remaining} ${c.unitLabel} · ${formatRepairEta(c.repairDurationMs)}`,
      }));
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <span className="gi-eyebrow">选一张有损耗或已用空的消耗卡锁入回收屋恢复（能力越强耗时越长）</span>
          <CardPickerGrid
            items={items}
            selectedId={effTarget}
            selectTone="sea"
            emptyText="现在没有需要恢复的消耗卡（用过或已用空的药水与消耗卡都能放入回收屋恢复）。"
            onSelect={(cid) => setSelectedTarget(cid)}
          />
        </div>
      );
      footerContent = (
        <button
          type="button"
          className="gi-btn"
          disabled={busy || !effTarget}
          onClick={(e) => submit({ cardId, action: "primary", targetCardId: effTarget }, e.currentTarget)}
        >
          {picked ? `锁入「${picked.name}」开始恢复（${formatRepairEta(picked.repairDurationMs)}）` : "关门开始恢复"}
        </button>
      );
    }
  } else if (cardId === "072") {
    /* ===== 072 疯狂博士整形机 ===== */
    const isBroken = Boolean(view.custom?.broken);
    const effTarget = deckOwnedCards.some((c) => c.cardId === selectedTarget)
      ? selectedTarget
      : deckViews[0]?.cardId || deckOwnedCards[0]?.cardId || "";
    const targetObj = ownedById.get(effTarget);
    const items = deckOwnedCards.map((c) =>
      toPickerItem(c, {
        meta: c.subAffixes?.length ? `当前 ${c.subAffixes.length} 条副词条` : "暂无副词条",
      }),
    );
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        {isBroken ? (
          <div className="gi-dict-warn">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>整形机器已损坏！请前往商店咒语袋施放「1034 净化」一键修复。</span>
          </div>
        ) : (
          <>
            <span className="gi-eyebrow">选一张卡上手术台重洗副词条（94% 成功 / 5% 失手 / 1% 损坏）</span>
            <CardPickerGrid items={items} selectedId={effTarget} selectTone="violet" onSelect={(cid) => setSelectedTarget(cid)} />
            {targetObj && (targetObj.subAffixes?.length || 0) > 0 && (
              <div className="gi-dict-affix-list">
                <span className="gi-eyebrow">当前副词条</span>
                {targetObj.subAffixes!.map((s) => (
                  <SubAffixRow key={s.id} affix={s} mode="info" compact cardName={targetObj.name} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn gi-btn--coral"
        disabled={busy || isBroken || !view.ready || !effTarget}
        onClick={(e) => {
          playSwitchLever();
          submit({ cardId, action: "primary", targetCardId: effTarget }, e.currentTarget);
        }}
      >
        {isBroken ? "机器损坏 · 需用净化修复" : !view.ready ? "冷却中" : `为「${targetObj?.name || "卡牌"}」拉下手术电闸`}
      </button>
    );
  } else if (cardId === "096") {
    /* ===== 096 千里眼之蛇 ===== */
    const effTarget = mailDuplicates.some((d) => d.cardId === selectedTarget) ? selectedTarget : mailDuplicates[0]?.cardId || "";
    const picked = mailDuplicates.find((d) => d.cardId === effTarget);
    const items: CardPickerItem[] = mailDuplicates.map((d) => ({
      cardId: d.cardId,
      name: d.name,
      rank: d.rank,
      number: d.number,
      hasAltArt: d.hasAltArt,
      badge: `×${d.copies}`,
      meta: "消耗 1 张 → 吐出 1015 念视",
    }));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">挑 1 张多余普通重复卡投喂小蛇，吐出「1015 念视」咒语</span>
        <CardPickerGrid
          items={items}
          selectedId={effTarget}
          selectTone="coral"
          emptyText="当前没有多余的普通重复卡，先去商店拆包吧。"
          onSelect={(cid) => setSelectedTarget(cid)}
        />
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !view.ready || !effTarget}
        onClick={(e) => submit({ cardId, action: "primary", targetCardId: effTarget }, e.currentTarget)}
      >
        {!view.ready ? "冷却中" : picked ? `投喂「${picked.name}」炼咒` : "投喂炼咒"}
      </button>
    );
  } else if (cardId === "097") {
    /* ===== 097 3D 相机 ===== */
    const effTarget = cameraTargets.some((d) => d.cardId === selectedTarget) ? selectedTarget : cameraTargets[0]?.cardId || "";
    const picked = cameraTargets.find((d) => d.cardId === effTarget);
    const items: CardPickerItem[] = cameraTargets.map((d) => ({
      cardId: d.cardId,
      name: d.manifest.title,
      hasAltArt: d.hasAltArt,
      badge: `Lv.${d.level}`,
      meta: "定格复现金币收益",
    }));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">选一张 Book! 中的短周期卡按下快门，当场复现一笔丰厚金币</span>
        <CardPickerGrid
          items={items}
          selectedId={effTarget}
          selectTone="sea"
          emptyText="Book! 中暂无可拍摄的短周期卡牌（长蓄力圣地与奇蛋不可拍摄）。"
          onSelect={(cid) => setSelectedTarget(cid)}
        />
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn gi-btn--sea"
        disabled={busy || !view.ready || !effTarget}
        onClick={(e) => submit({ cardId, action: "primary", targetCardId: effTarget }, e.currentTarget)}
      >
        {!view.ready ? "冷却中" : picked ? `定格拍摄「${picked.manifest.title}」` : "按下立体快门"}
      </button>
    );
  } else if (cardId === "098") {
    /* ===== 098 银犬 ===== */
    const activeChoice = selectedChoice === "growth_bottle" ? "growth_bottle" : "half_price";
    const effTarget = otherDeck.some((d) => d.cardId === selectedTarget)
      ? selectedTarget
      : otherDeck[0]?.cardId || cardId;
    const deckPickerItems: CardPickerItem[] = otherDeck.map((d) => ({
      cardId: d.cardId,
      name: d.manifest.title,
      hasAltArt: d.hasAltArt,
      badge: `Lv.${d.level}`,
      meta: "+2 张成长进度",
    }));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">二选一兑换（白银 {view.progressLabel}）</span>
        <div className="gi-wmodal-grid">
          <button
            type="button"
            className={"gi-wmodal-choice" + (activeChoice === "half_price" ? " is-selected" : "")}
            onClick={() => {
              playDialClick();
              setSelectedChoice("half_price");
            }}
          >
            <strong>白银半价券</strong>
            <small>下一次购包立享 5 折半价</small>
          </button>
          <button
            type="button"
            className={"gi-wmodal-choice" + (activeChoice === "growth_bottle" ? " is-selected" : "")}
            onClick={() => {
              playDialClick();
              setSelectedChoice("growth_bottle");
            }}
          >
            <strong>万能成长瓶</strong>
            <small>给指定卡 +2 张突破进度</small>
          </button>
        </div>
        {activeChoice === "growth_bottle" && deckPickerItems.length > 0 && (
          <CardPickerGrid
            items={deckPickerItems}
            selectedId={effTarget}
            selectTone="sun"
            compact
            onSelect={(cid) => setSelectedTarget(cid)}
          />
        )}
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !view.ready}
        onClick={(e) =>
          submit(
            {
              cardId,
              action: "primary",
              choice: activeChoice,
              targetCardId: effTarget,
            },
            e.currentTarget,
          )
        }
      >
        {view.ready ? "消耗 100 白银兑换" : "白银还没攒满 100"}
      </button>
    );
  } else if (cardId === "063") {
    /* ===== 063 虚拟餐厅 ===== */
    const activeChoice = selectedChoice || "speed";
    const effTarget = deckViews.some((d) => d.cardId === selectedTarget) ? selectedTarget : deckViews[0]?.cardId || cardId;
    const deckPickerItems: CardPickerItem[] = deckViews.map((d) => ({
      cardId: d.cardId,
      name: d.manifest.title,
      hasAltArt: d.hasAltArt,
      badge: `Lv.${d.level}`,
      meta: "+1 张成长进度",
    }));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">搭配风味菜品，并挑选一份营养剂效果</span>
        <div className="gi-wmodal-chiprow">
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
            { id: "speed", title: "疾风营养剂", sub: "15 分钟全场产速 +40%" },
            { id: "growth", title: "成长营养剂", sub: "指定 1 卡 +1 张突破进度" },
            { id: "journey", title: "探索营养剂", sub: "旅途进度 +35" },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={"gi-wmodal-choice" + (activeChoice === opt.id ? " is-selected" : "")}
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
        {activeChoice === "growth" && (
          <CardPickerGrid
            items={deckPickerItems}
            selectedId={effTarget}
            selectTone="sun"
            compact
            onSelect={(cid) => setSelectedTarget(cid)}
          />
        )}
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !view.ready}
        onClick={(e) =>
          submit(
            {
              cardId,
              action: "primary",
              choice: activeChoice,
              targetCardId: effTarget,
              menu: restaurantMenu,
            },
            e.currentTarget,
          )
        }
      >
        {view.ready ? "享用秘制大餐" : "厨房备餐冷却中"}
      </button>
    );
  } else if (cardId === "015") {
    /* ===== 015 任性魔神 ===== */
    const plan =
      genieWishPlan ??
      resolveGenieCardWishPlan(
        null,
        ownedCards.map((c) => c.cardId),
        ownedCards.filter((c) => c.hasAltArt).map((c) => c.cardId),
      );
    const cardWishDisabled = plan.tier === "exhausted";
    const cardWishOption =
      plan.tier === "slot"
        ? {
            id: "card",
            title: "未收录指定卡",
            sub: `优先变出 1 张未收录指定卡（还缺 ${plan.missingSlotCount} 张；齐后改给非指定卡）`,
            disabled: false,
          }
        : plan.tier === "non_slot"
          ? {
              id: "card",
              title: "未收录非指定卡",
              sub: `常规指定卡已齐，变出 1 张未收录非指定卡（还缺 ${plan.missingNonSlotCount} 张；齐后改给全幅异画）`,
              disabled: false,
            }
          : plan.tier === "alt"
            ? {
                id: "card",
                title: "未收录全幅异画",
                sub: `常规卡牌已全齐，变出 1 张尚未拥有的全幅异画（还缺 ${plan.missingAltCount} 张）`,
                disabled: false,
              }
            : {
                id: "card",
                title: "常规卡与全幅已全齐",
                sub: "已收录常规卡与对应全幅异画均已集齐，请改选稀有包券或财富金币",
                disabled: true,
              };
    const activeChoice = selectedChoice && !(selectedChoice === "card" && cardWishDisabled) ? selectedChoice : "pack";
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">三选一心愿</span>
        <div className="gi-wmodal-grid">
          {[
            { id: "pack", title: "稀有包券 ×1", sub: "签收 1 张免费稀有卡包券", disabled: false },
            cardWishOption,
            { id: "coins", title: "财富金币礼金", sub: "立刻获得 75 金币（享出战卡收益加成）", disabled: false },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={opt.disabled}
              className={
                "gi-wmodal-choice" +
                (activeChoice === opt.id ? " is-selected" : "") +
                (opt.disabled ? " is-disabled" : "")
              }
              onClick={() => {
                if (opt.disabled) return;
                playDialClick();
                setSelectedChoice(opt.id);
              }}
            >
              <strong>{opt.title}</strong>
              <small><CoinText text={opt.sub} /></small>
            </button>
          ))}
        </div>
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !view.ready}
        onClick={(e) => submit({ cardId, action: "primary", choice: activeChoice }, e.currentTarget)}
      >
        {view.ready ? "向魔神许愿" : "魔神小憩冷却中"}
      </button>
    );
  } else if (cardId === "060") {
    /* ===== 060 失物速递 ===== */
    const activeChoice = selectedChoice || "card";
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">挑一个失物包裹签收</span>
        <div className="gi-wmodal-grid">
          {[
            { id: "card", title: "卡册遗失包裹", sub: "优先找回 1 张未收录低中阶卡" },
            { id: "spell", title: "蜡封咒语卷轴", sub: "拾回 1 张实用咒语卡" },
            { id: "coins", title: "失落旅人钱袋", sub: "拆出金币酬谢（享出战卡收益加成）" },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              className={"gi-wmodal-choice" + (activeChoice === p.id ? " is-selected" : "")}
              onClick={() => {
                playDialClick();
                setSelectedChoice(p.id);
              }}
            >
              <strong>{p.title}</strong>
              <small>{p.sub}</small>
            </button>
          ))}
        </div>
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !view.ready}
        onClick={(e) => submit({ cardId, action: "primary", choice: activeChoice }, e.currentTarget)}
      >
        {view.ready ? "签收失物包裹" : "快递在途冷却中"}
      </button>
    );
  } else if (cardId === "061") {
    /* ===== 061 投币式体检 ===== */
    const canAfford = walletCoins >= 10;
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">每次体检投入 <Coins value={10} /></span>
        <p className="gi-wmodal-desc">
          75%「无异常」返还健康红利金币并推进 +20 旅途；25%「发现异常」前往诊所调理，反获赠 1 张实用消耗药水！
        </p>
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn gi-btn--leaf"
        disabled={busy || !view.ready || !canAfford}
        onClick={(e) => {
          playSwitchLever();
          submit({ cardId, action: "primary" }, e.currentTarget);
        }}
      >
        {!view.ready ? "体检机冷却中" : !canAfford ? "金币不足 10" : <><Coins value={10} /> 投币拉杆体检</>}
      </button>
    );
  } else if (cardId === "585") {
    /* ===== 585 泡泡马 ===== */
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">
          {view.ready ? "按 1 → 4 顺序戳破红白念泡赢取金币" : "泡泡马休息中，等冷却结束再吹新泡"}
        </span>
        <div className="gi-bubble-row">
          {[0, 1, 2, 3].map((idx) => {
            const popped = idx < poppedCount;
            const next = view.ready && idx === poppedCount;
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
    );
  } else if (cardId === "046") {
    /* ===== 046 金粉少女 ===== */
    const bonusActive = sweptStars.length / 6 >= 0.7;
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">
          擦亮金星 {sweptStars.length}/6（{bonusActive ? "已激活 +30% 额外金粉！" : "擦亮至少 5 颗多拿 30%"}）
        </span>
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
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !view.ready}
        onClick={(e) => submit({ cardId, action: "primary", sweepRatio: sweptStars.length / 6 }, e.currentTarget)}
      >
        {view.ready ? (bonusActive ? "收取金粉金币（+30%）" : "收取金粉金币") : "金粉正在积蓄中"}
      </button>
    );
  } else if (cardId === "006") {
    /* ===== 006 产酒之泉 ===== */
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">酒窖 · {view.progressLabel}</span>
        <p className="gi-wmodal-desc">
          陈酿阶数越高拍卖价越丰厚；蓄满 6 阶开坛还将额外推进 +25 岛屿旅途进度。
        </p>
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn gi-btn--coral"
        disabled={busy || !view.ready}
        onClick={(e) => submit({ cardId, action: "primary" }, e.currentTarget)}
      >
        {view.ready ? "立即开坛售酒" : "尚未发酵出第 1 阶"}
      </button>
    );
  } else if (cardId === "008") {
    /* ===== 008 不可思议之池 ===== */
    const hasFish = view.charges > 0;
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">鱼塘 · {view.progressLabel}</span>
        <p className="gi-wmodal-desc">
          {hasFish
            ? view.ready
              ? `池中已有 ${view.charges} 尾鱼正在持续繁殖（最多 24 尾），留下 2 尾鱼苗后可捕捞其余鱼群。`
              : `池中已有 ${view.charges} 尾鱼正在持续繁殖；至少繁殖出第 3 尾后才能捕捞。`
            : "鱼塘空空如也，先投放首批 2 尾鱼苗，放着就会不断繁殖。"}
        </p>
      </div>
    );
    footerContent = (
      <div className="gi-wsheet-foot-row">
        <button
          type="button"
          className="gi-btn gi-btn--sea"
          disabled={busy || hasFish}
          onClick={(e) => submit({ cardId, action: "pond_stock" }, e.currentTarget)}
        >
          {hasFish ? "已有鱼群" : "投放鱼苗"}
        </button>
        <button
          type="button"
          className="gi-btn"
          disabled={busy || !hasFish || !view.ready}
          onClick={(e) => submit({ cardId, action: "pond_harvest" }, e.currentTarget)}
        >
          {view.ready ? "捕捞换金币" : "鱼苗尚未繁殖"}
        </button>
      </div>
    );
  } else if (isConsumableCard(cardId)) {
    /* ===== 11 Finite-Charge Consumables ===== */
    const spec = CONSUMABLE_SPECS[cardId];
    if (spec.needsTarget === "duel_only") {
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <span className="gi-eyebrow">剩余 {view.progressLabel}</span>
          <p className="gi-wmodal-desc">
            「{spec.name}」需要在猎人对决中直接拉弓施放，免费射出必胜「离开」之箭；平时无需在此选择目标。
          </p>
        </div>
      );
    } else if (spec.needsTarget === "wishlist_card") {
      // 064 魔女的媚药: regular non-SS (INCLUDING S-rank!)
      const effTarget = wishlistCatalog.some((c) => c.id === selectedTarget) ? selectedTarget : wishlistCatalog[0]?.id || "";
      const picked = getCatalogCard(effTarget);
      const items: CardPickerItem[] = wishlistCatalog.map((c) => ({
        cardId: c.id,
        name: c.name,
        rank: c.rank,
        number: c.number,
        badge: ownedById.has(c.id) ? "已有" : "未收录",
        badgeTone: ownedById.has(c.id) ? "sea" : "sun",
        meta: "下包权重 ×8",
      }));
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <span className="gi-eyebrow">选择心愿卡（含 S 级）· 剩余 {view.progressLabel}，用空可在回收屋恢复</span>
          <CardPickerGrid items={items} selectedId={effTarget} selectTone="coral" onSelect={(cid) => setSelectedTarget(cid)} />
        </div>
      );
      footerContent = (
        <button
          type="button"
          className="gi-btn gi-btn--coral"
          disabled={busy || !view.ready || !effTarget}
          onClick={(e) => submit({ cardId, action: "primary", targetCardId: effTarget }, e.currentTarget)}
        >
          {spec.actionLabel}「{picked?.name || ""}」（余 {view.charges}）
        </button>
      );
    } else {
      const isSlimming = cardId === SLIMMING_POTION_ID;
      const candidates =
        spec.needsTarget === "widget_card"
          ? [
              ...otherDeck.map((d) => ({
                cardId: d.cardId,
                name: d.manifest.title,
                rank: getCatalogCard(d.cardId)?.rank,
                number: getCatalogCard(d.cardId)?.number,
                hasAltArt: d.hasAltArt,
                subAffixes: d.subAffixes,
              })),
              ...deckOwnedCards.filter((c) => c.cardId !== cardId && !otherDeck.some((d) => d.cardId === c.cardId)),
            ]
          : deckOwnedCards.filter((c) => (
            c.cardId !== cardId && (!isSlimming || (canSlimCard(c.cardId) && !slimmedCardIds.includes(c.cardId)))
          ));
      const effTarget = candidates.some((c) => c.cardId === selectedTarget) ? selectedTarget : candidates[0]?.cardId || "";
      const picked = candidates.find((c) => c.cardId === effTarget);
      const items: CardPickerItem[] = candidates.map((c) => ({
        cardId: c.cardId,
        name: c.name,
        rank: c.rank,
        number: c.number,
        hasAltArt: c.hasAltArt,
        subAffixes: cardId === "033" ? c.subAffixes : undefined,
        meta:
          cardId === "033"
            ? c.subAffixes?.length
              ? "24 小时全词条升 SS"
              : "暂无副词条"
            : isSlimming ? "永久少占 1 页" : "设为目标",
      }));
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <span className="gi-eyebrow">{isSlimming ? `1 瓶装 · ${view.progressLabel}（空瓶可在回收屋恢复）` : `选择目标卡牌 · 剩余 ${view.progressLabel}，用空可在回收屋恢复`}</span>
          {isSlimming && !view.ready
            ? <p className="gi-wmodal-desc">{view.statusLine}</p>
            : <CardPickerGrid items={items} selectedId={effTarget} selectTone="coral" onSelect={(cid) => setSelectedTarget(cid)} />}
        </div>
      );
      footerContent = (
        <button
          type="button"
          className="gi-btn gi-btn--coral"
          disabled={busy || !view.ready || !effTarget}
          onClick={(e) => submit({ cardId, action: "primary", targetCardId: effTarget }, e.currentTarget)}
        >
          {isSlimming ? (picked ? `为「${picked.name}」永久减页` : "选择减页卡牌") : `${spec.actionLabel}「${picked?.name || ""}」（余 ${view.charges}）`}
        </button>
      );
    }
  }

  return (
    <WidgetSheet
      number={/^\d+$/.test(cardId) ? cardId : undefined}
      ariaLabel={manifest.title}
      title={
        <>
          <WidgetGlyph name={manifest.icon} size={20} />
          <span>{manifest.title}</span>
        </>
      }
      subtitle={<CoinText text={plainEffect(manifest.effectLine)} />}
      accent={manifest.accent}
      onClose={busy ? undefined : onClose}
      footer={footerContent}
    >
      <div className="gi-wmodal-body">
        <div className={`gi-wsheet-status gi-dev accent-${manifest.accent}`}>
          <WidgetInstrument view={view} p={tile} />
          <p className="gi-dev-status">
            <span className="gi-dev-status-text">
              <CoinText text={view.statusLine} />
            </span>
            {tile.countdownMs > 0 && (
              <span className="gi-dev-eta">
                <HourglassGlyph size={12} />
                <b>{formatCountdown(tile.countdownMs)}</b>
                <small>{tile.countdownLabel}</small>
              </span>
            )}
          </p>
        </div>

        {bodyContent}
      </div>
    </WidgetSheet>
  );
}
