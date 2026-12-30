import React, { useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight } from "lucide-react";
import WidgetSheet from "./WidgetSheet.tsx";
import WidgetInstrument from "./WidgetInstrument.tsx";
import { formatCountdown, plainEffect, presentTile } from "./widget-presentation.ts";
import { HourglassGlyph, WidgetGlyph } from "../components/IslandGlyphs.jsx";
import { Coins } from "../components/Coin.jsx";
import { CoinText } from "../components/CoinText.jsx";
import BookCardPicker, { type BookCardPickerItem } from "../components/BookCardPicker.tsx";
import { SubAffixChip, SubAffixRow } from "../components/SubAffixUI.tsx";
import { thumbURL } from "../game.js";
import type {
  SubAffix,
  SubAffixDescriptor,
  SubAffixId,
  SubAffixRank,
  WidgetInteractionPayload,
  WidgetRuntimeView,
} from "../domain/types.ts";
import { ECONOMY } from "../domain/economy-config.ts";
import { POND_CAP } from "../domain/staged-production.ts";
import { CARD_CATALOG, getCatalogCard } from "../domain/cards-catalog.ts";
import { CONSUMABLE_SPECS, isConsumableCard } from "../domain/consumables.ts";
import { BUBBLE_RIPEN_MS } from "../domain/widgets-engine.ts";
import { SLIMMING_POTION_ID, canSlimCard } from "../domain/book-limits.ts";
import { PAUSE_PRESERVE_CARD_IDS, SHORT_YIELD_CARD_IDS } from "../domain/card-tags.ts";
import { isGameDeckCard } from "../book-engine.js";
import {
  SUB_AFFIX_DEFS,
  SUB_AFFIX_IDS,
  describeSubAffix,
  maxSubAffixSlots,
  subAffixRankOrder,
} from "../domain/sub-affixes.ts";
import {
  candyGrantForLevel,
  getCardGrowthSpec,
  postcardGrantForLevel,
  resolveCardLevelValue,
  slimmingTierForLevel,
} from "../cards/core/growth-curves.ts";
import { RESERVED_EVENT_CARD_IDS } from "../pack-ladder.js";
import { playClick, playDialClick, playSwitchLever } from "../utils/sound.js";
import BubbleBalloonGame from "../components/BubbleBalloonGame.jsx";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

type TranslateFn = (zh: string, vars?: Record<string, string | number>) => string;

function localizeEffect(raw: string, lang: string, tx: (s: string) => string): string {
  const plain = plainEffect(raw);
  if (lang === "zh") return plain;
  const fromPlain = tx(plain);
  if (fromPlain !== plain) return fromPlain;
  const fromRaw = tx(raw);
  if (fromRaw !== raw) return fromRaw;
  return fromPlain;
}

function canShowShadowTicketTarget(view: WidgetRuntimeView): boolean {
  const id = view.cardId;
  if (!SHORT_YIELD_CARD_IDS.has(id) && !PAUSE_PRESERVE_CARD_IDS.has(id) && !["004", "029", "036"].includes(id)) {
    return false;
  }
  if (view.progressLabel === "超页") return false;
  if (id === "004") return view.status !== "impact" && view.progressRatio < 1;
  if (view.custom?.__started !== true) return false;
  if (id === "029") return Boolean(view.custom?.reservedCardId) && view.cooldownRemainingMs > 0;
  if (id === "036") return Boolean(view.custom?.repairTargetId) && view.cooldownRemainingMs > 0;
  if (id === "008") {
    return Number(view.custom?.fishCount) > 0 && view.progressRatio < 1;
  }
  if (PAUSE_PRESERVE_CARD_IDS.has(id)) {
    return view.progressRatio > 0 && view.progressRatio < 1;
  }
  return view.cooldownRemainingMs > 0 || view.progressRatio < 1;
}

export interface DrawerOwnedCard {
  cardId: string;
  name: string;
  rank?: string;
  number?: string;
  copies?: number;
  hasAltArt?: boolean;
  inDeck?: boolean;
  subAffixes?: SubAffix[];
  equippedAffixIds?: string[];
  lockedByRepair?: boolean;
  isDeckCard?: boolean;
  maxed?: boolean;
}

export interface DrawerMimicCandidate {
  cardId: string;
  name: string;
  rank?: string;
  number?: string;
  level: number;
  levelBonus?: number;
  hasAltArt?: boolean;
  effectLine: string;
  subAffixes?: SubAffixDescriptor[];
  active?: boolean;
}

export interface WidgetDrawerModalProps {
  view: WidgetRuntimeView | null;
  deckViews: WidgetRuntimeView[];
  mimicCandidates?: DrawerMimicCandidate[];
  currentMimicTargetId?: string | null;
  ownedDuplicates?: Array<{
    cardId: string;
    name: string;
    copies: number;
    rank?: string;
    number?: string;
    hasAltArt?: boolean;
    subAffixes?: SubAffix[];
  }>;
  ownedCards?: DrawerOwnedCard[];
  slimmedCardIds?: string[];
  damagedConsumables?: Array<{
    cardId: string;
    name: string;
    remaining: number;
    max: number;
    unitLabel: string;
    repairDurationMs?: number;
    rank?: string;
    number?: string;
    hasAltArt?: boolean;
    normalCopies?: number;
    altCopies?: number;
    copies?: number;
    currentExp?: number;
    maxExp?: number;
    expGain?: number;
  }>;
  severableCards?: Array<{
    cardId: string;
    name: string;
    severed: boolean;
    rank?: string;
    number?: string;
    hasAltArt?: boolean;
    normalCopies?: number;
    altCopies?: number;
    copies?: number;
    currentExp?: number;
    maxExp?: number;
    expGain?: number;
  }>;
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

function formatRepairEta(ms: number | undefined, t: TranslateFn): string {
  if (!ms || !Number.isFinite(ms)) return t("可恢复");
  const totalMin = Math.max(1, Math.ceil(ms / 60_000));
  if (totalMin < 60) return t("预计 {min} 分钟", { min: totalMin });
  const hours = Number((totalMin / 60).toFixed(1));
  return t("预计 {hours} 小时", { hours });
}

function reserveEtaLabel(rank: string | undefined, t: TranslateFn): string {
  const r = String(rank || "C").toUpperCase();
  if (r === "S") return t("约 12 小时");
  if (r === "A") return t("约 6 小时");
  if (r === "B") return t("约 3 小时");
  if (r === "C" || r === "D") return t("约 1 小时");
  if (r === "E" || r === "F") return t("约 30 分钟");
  return t("约 10 分钟");
}

function formatExpandDesc(rank: SubAffixRank, t: TranslateFn): string {
  if (rank === "SS") return t("不占书页且 Book! 容量 +1 页");
  if (rank === "S") return t("放入 Book! 不占书页");
  return t("放入 Book! 仅占半页");
}

export default function WidgetDrawerModal({
  view,
  deckViews,
  mimicCandidates = [],
  currentMimicTargetId = null,
  ownedDuplicates = [],
  ownedCards = [],
  slimmedCardIds = [],
  damagedConsumables = [],
  severableCards = [],
  unlockedPacks,
  walletCoins = 0,
  busy = false,
  onSubmit,
  onClose,
}: WidgetDrawerModalProps) {
  void unlockedPacks;
  const { t, tx, lang, cardName, cardNameById } = useI18n();
  const displayName = (id: string, fallback?: string) => cardNameById(id, fallback ? cardName(fallback) : id);

  const [selectedTarget, setSelectedTarget] = useState<string>("");
  const [selectedChoice, setSelectedChoice] = useState<string>("");
  const [selectedSource, setSelectedSource] = useState<string>("");
  const [selectedAffixId, setSelectedAffixId] = useState<string>("");
  const [wizardStep, setWizardStep] = useState<"source" | "target">("source");
  const [affixChoiceId, setAffixChoiceId] = useState<string>("");
  const [replaceSlotIndex, setReplaceSlotIndex] = useState<number>(0);
  const [sweptStars, setSweptStars] = useState<number[]>([]);
  const [genieFriction, setGenieFriction] = useState(0);
  const genieFrictionRef = useRef<{ pointerId: number | null; lastX: number; direction: number }>({
    pointerId: null,
    lastX: 0,
    direction: 0,
  });
  const [restaurantMenu, setRestaurantMenu] = useState({ starter: "海露汤", main: "秘境烤肉" });

  const ownedById = useMemo(
    () => new Map(ownedCards.map((c) => [c.cardId, c])),
    [ownedCards],
  );

  // Dynamic catalogs: unlock reserved cards once recorded; 029 Lv.7 unlocks S-rank regular cards!
  const allowReserveS = (view?.cardId === "029" ? view.level : 1) >= 7;
  const reservableCatalog = useMemo(
    () =>
      CARD_CATALOG.filter(
        (c) =>
          (c.type === "slot" || c.type === "item") &&
          c.rank !== "SS" &&
          (c.rank !== "S" || allowReserveS) &&
          (!RESERVED_EVENT_CARD_IDS.has(c.id) || ownedById.has(c.id)),
      ),
    [allowReserveS, ownedById],
  );

  const wishlistCatalog = useMemo(
    () =>
      CARD_CATALOG.filter(
        (c) =>
          (c.type === "slot" || c.type === "item") &&
          c.rank !== "SS" &&
          (!RESERVED_EVENT_CARD_IDS.has(c.id) || ownedById.has(c.id)),
      ),
    [ownedById],
  );

  if (!view) return null;
  const { cardId, manifest } = view;
  const tile = presentTile(view);
  const otherDeck = deckViews.filter((v) => v.cardId !== cardId);
  const isValidGrowthView = (candidate: WidgetRuntimeView): boolean => {
    const catalogCard = getCatalogCard(candidate.cardId);
    const ownedCard = ownedById.get(candidate.cardId);
    return Boolean(
      ownedCard &&
        ownedCard.isDeckCard !== false &&
        catalogCard &&
        isGameDeckCard(catalogCard) &&
        getCardGrowthSpec(candidate.cardId) &&
        candidate.nextExp !== null &&
        candidate.progressLabel !== "超页",
    );
  };
  const cameraTargets = otherDeck.filter((v) => !PAUSE_PRESERVE_CARD_IDS.has(v.cardId) && v.manifest.isTimedOutput);
  const shadowTicketTargets = otherDeck.filter(
    canShowShadowTicketTarget,
  );
  const deckOwnedCards = ownedCards.filter((c) => c.isDeckCard !== false);
  const nonAltOwned = ownedCards.filter((c) => !c.hasAltArt);
  const cardsWithSubAffix = deckOwnedCards.filter(
    (c) => c.cardId !== "012" && !c.lockedByRepair && (c.subAffixes?.length || 0) > 0,
  );
  const mailDuplicates = ownedDuplicates.filter((d) => d.cardId !== "022" && !ownedById.get(d.cardId)?.lockedByRepair);

  const toPickerItem = (c: DrawerOwnedCard, extra: Partial<BookCardPickerItem> = {}): BookCardPickerItem => ({
    cardId: c.cardId,
    name: c.name,
    rank: c.rank,
    number: c.number,
    hasAltArt: c.hasAltArt,
    inDeck: c.inDeck,
    subAffixes: c.subAffixes,
    badge: c.copies && c.copies > 1 ? `×${c.copies}` : undefined,
    ...extra,
  });

  function submit(payload: WidgetInteractionPayload, el: HTMLElement | null) {
    if (busy) return;
    void onSubmit(payload, el);
  }

  function advanceGenieFriction(direction: number) {
    const state = genieFrictionRef.current;
    if (state.direction === direction) return;
    state.direction = direction;
    setGenieFriction((value) => Math.min(6, value + 1));
  }

  function beginGenieFriction(event: React.PointerEvent<HTMLDivElement>) {
    if (busy || !view?.ready) return;
    genieFrictionRef.current = { pointerId: event.pointerId, lastX: event.clientX, direction: 0 };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function moveGenieFriction(event: React.PointerEvent<HTMLDivElement>) {
    const state = genieFrictionRef.current;
    if (state.pointerId !== event.pointerId) return;
    const delta = event.clientX - state.lastX;
    if (Math.abs(delta) < 10) return;
    const direction = delta > 0 ? 1 : -1;
    state.lastX = event.clientX;
    advanceGenieFriction(direction);
  }

  function endGenieFriction(event: React.PointerEvent<HTMLDivElement>) {
    const state = genieFrictionRef.current;
    if (state.pointerId !== event.pointerId) return;
    state.pointerId = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  }

  function keyGenieFriction(event: React.KeyboardEvent<HTMLDivElement>) {
    if (busy || !view?.ready) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    advanceGenieFriction(event.key === "ArrowRight" ? 1 : -1);
  }

  /* ---------- Build Drawer Content + Sticky Footer CTA ---------- */
  let bodyContent: React.ReactNode = null;
  let footerContent: React.ReactNode = null;
  let usesBookPicker = false;

  if (cardId === "012") {
    /* ===== 012 黄金辞典: 2-step Book! transfer ritual ===== */
    usesBookPicker = cardsWithSubAffix.length > 0;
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
    const targetCandidates = deckOwnedCards.filter((card) => {
      if (card.cardId === effectiveSourceId || !pickedAffix) return false;
      const existing = card.subAffixes?.find((affix) => affix.id === pickedAffix.id);
      return !existing || subAffixRankOrder(existing.rank) < subAffixRankOrder(pickedAffix.rank);
    });
    const effectiveTargetId =
      targetCandidates.some((c) => c.cardId === selectedTarget)
        ? selectedTarget
        : targetCandidates[0]?.cardId || "";
    const targetCard = targetCandidates.find((c) => c.cardId === effectiveTargetId) || null;

    const sourceItems: BookCardPickerItem[] = cardsWithSubAffix.map((c) =>
      toPickerItem(c, {
        meta: t("转移 1 条副词条 · 来源卡保留"),
      }),
    );
    const targetItems: BookCardPickerItem[] = targetCandidates.map((c) =>
      toPickerItem(c, {
        meta: c.subAffixes?.length ? t("已有 {n} 条副词条", { n: c.subAffixes.length }) : t("暂无副词条"),
      }),
    );
    const sourceDisplayName = sourceCard ? displayName(sourceCard.cardId, sourceCard.name) : "";
    const targetDisplayName = targetCard ? displayName(targetCard.cardId, targetCard.name) : "";

    bodyContent =
      cardsWithSubAffix.length === 0 ? (
        <div className="gi-wmodal-stage-pad">
          <p className="gi-wmodal-desc">
            {t("当前没有带有可转移副词条的源卡牌（来源卡会保留，黄金辞典自身不可作为源卡）。去商店拆包或用神隐之洞觉醒副词条后再来吧。")}
          </p>
        </div>
      ) : (
        <div className="gi-wmodal-stage-pad">
          <div className="gi-wizard-bar">
            <div className="gi-wizard-steps">
              <span className={"gi-wizard-step" + (wizardStep === "source" ? " is-active" : "")}>
                <b>1</b>
                <span>{t("选源卡与副词条")}</span>
              </span>
              <ArrowRight size={14} aria-hidden="true" />
              <span className={"gi-wizard-step" + (wizardStep === "target" ? " is-active" : "")}>
                <b>2</b>
                <span>{t("选接收目标卡")}</span>
              </span>
            </div>
            {wizardStep === "target" && (
              <button
                type="button"
                className="gi-wizard-back"
                onClick={() => {
                  playClick();
                  setWizardStep("source");
                }}
              >
                <ArrowLeft size={13} aria-hidden="true" />
                <span>{t("返回改选源卡")}</span>
              </button>
            )}
          </div>

          {wizardStep === "source" ? (
            <BookCardPicker
              key="012-src"
              items={sourceItems}
              selectedId={effectiveSourceId}
              selectTone="coral"
              heading={t("第 1 步 · 选择提供 1 条副词条的源卡牌（传承后来源卡保留）")}
              ariaLabel={t("选择源卡牌")}
              onSelect={(cid) => {
                setSelectedSource(cid);
                const nextSrc = cardsWithSubAffix.find((c) => c.cardId === cid);
                setSelectedAffixId(nextSrc?.subAffixes?.[0]?.id || "");
                if (selectedTarget === cid) setSelectedTarget("");
              }}
              renderInspector={() =>
                sourceCard ? (
                  <>
                    <span className="gi-eyebrow">{t("点选要抽出的副词条")}</span>
                    <div className="gi-dict-affix-list">
                      {sourceAffixes.map((sub) => (
                        <SubAffixRow
                          key={sub.id}
                          affix={sub}
                          mode="select"
                          compact
                          selected={effectiveAffixId === sub.id}
                          cardId={sourceCard.cardId}
                          cardName={sourceDisplayName}
                          onSelect={(desc) => setSelectedAffixId(desc.id)}
                        />
                      ))}
                    </div>
                  </>
                ) : null
              }
            />
          ) : (
            <BookCardPicker
              key="012-dst"
              items={targetItems}
              selectedId={effectiveTargetId}
              selectTone="sun"
              heading={t("第 2 步 · 选择接收「{affix}」的卡牌", {
                affix: tx(describeSubAffix(pickedAffix)?.short || ""),
              })}
              emptyText={t("没有卡牌可以接收这条副词条。请选择其他词条。")}
              ariaLabel={t("选择目标卡牌")}
              onSelect={(cid) => setSelectedTarget(cid)}
              renderInspector={() =>
                sourceCard && pickedAffix ? (
                  <>
                    <span className="gi-eyebrow">{t("传承预览")}</span>
                    <div className="gi-dict-preview-row">
                      <div className="gi-dict-mini is-src">
                        <img
                          src={thumbURL(sourceCard.cardId, sourceCard.hasAltArt ? "alt" : "normal")}
                          alt={sourceDisplayName}
                          loading="lazy"
                        />
                        <span>{sourceDisplayName}</span>
                        <em>{t("来源卡保留")}</em>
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
                              alt={targetDisplayName}
                              loading="lazy"
                            />
                            <span>{targetDisplayName}</span>
                            <em>{t("接收词条")}</em>
                          </>
                        ) : (
                          <span className="gi-dict-placeholder">{t("待选目标卡")}</span>
                        )}
                      </div>
                    </div>
                    {targetCard && (targetCard.subAffixes?.length || 0) > 0 && (
                      <div className="gi-bp-affixes">
                        <span className="gi-eyebrow">{t("目标现有副词条")}</span>
                        {targetCard.subAffixes!.map((sub) => (
                          <SubAffixRow
                            key={sub.id}
                            affix={sub}
                            mode="info"
                            compact
                            cardId={targetCard.cardId}
                            cardName={targetDisplayName}
                          />
                        ))}
                      </div>
                    )}
                  </>
                ) : null
              }
            />
          )}
        </div>
      );

    footerContent =
      wizardStep === "source" ? (
        <button
          type="button"
          className="gi-btn"
          disabled={busy || !sourceCard || !pickedAffix}
          onClick={() => {
            playClick();
            setWizardStep("target");
          }}
        >
          {t("下一步：选择接收目标卡")}
        </button>
      ) : (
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
            ? t("黄金辞典蓄力中")
            : !targetCard
              ? t("请先选择目标卡牌")
              : t("确认将「{affix}」传承给「{name}」", {
                  affix: tx(describeSubAffix(pickedAffix)?.short || ""),
                  name: targetDisplayName,
                })}
        </button>
      );
  } else if (cardId === "005") {
    /* ===== 005 神隐之洞 (Lv.7 unlocks choosing exact sub-affix type!) ===== */
    usesBookPicker = true;
    const highTierPct = Math.min(100, Math.round(resolveCardLevelValue("005", view.level, 30)));
    const canChooseType = view.level >= 7;
    const effTarget = deckOwnedCards.some((c) => c.cardId === selectedTarget)
      ? selectedTarget
      : deckOwnedCards[0]?.cardId || "";
    const targetObj = ownedById.get(effTarget);
    const targetDisplayName = targetObj ? displayName(targetObj.cardId, targetObj.name) : t("卡牌");
    const items = deckOwnedCards.map((c) =>
      toPickerItem(c, {
        meta: c.subAffixes?.length ? t("{n} 条副词条", { n: c.subAffixes.length }) : t("暂无 · 必觉醒 A+"),
      }),
    );
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <BookCardPicker
          items={items}
          selectedId={effTarget}
          selectTone="violet"
          heading={
            canChooseType
              ? t("满级神隐之洞：选 1 张卡，并可自选目标副词条种类（高阶概率 {pct}%）", { pct: highTierPct })
              : t("选一张卡放进神隐之洞重铸或升阶副词条（当前高阶 S/SS 概率 {pct}%）", { pct: highTierPct })
          }
          ariaLabel={t("选择重铸卡牌")}
          onSelect={(cid) => setSelectedTarget(cid)}
          renderInspector={() => (
            <>
              {targetObj && (targetObj.subAffixes?.length || 0) > 0 ? (
                <div className="gi-bp-affixes">
                  <span className="gi-eyebrow">{t("当前副词条")}</span>
                  {targetObj.subAffixes!.map((s) => (
                    <SubAffixRow
                      key={s.id}
                      affix={s}
                      mode="info"
                      compact
                      cardId={targetObj.cardId}
                      cardName={targetDisplayName}
                    />
                  ))}
                </div>
              ) : (
                <p className="gi-wmodal-desc">{t("该卡尚未觉醒副词条，放入后必觉醒 A 阶以上新副词条。")}</p>
              )}

              {canChooseType && (
                <div className="gi-bp-affixes">
                  <span className="gi-eyebrow">{t("满级特权 · 指定副词条种类（可选）")}</span>
                  <div className="gi-bp-choice-grid">
                    <button
                      type="button"
                      className={"gi-bp-choice-btn" + (!affixChoiceId ? " is-on" : "")}
                      onClick={() => {
                        playDialClick();
                        setAffixChoiceId("");
                      }}
                    >
                      <strong>{t("自动重铸 / 升阶")}</strong>
                      <small>{t("优先提升已有词条")}</small>
                    </button>
                    {SUB_AFFIX_IDS.map((aid) => {
                      const def = SUB_AFFIX_DEFS[aid];
                      const ownedRank = targetObj?.subAffixes?.find((s) => s.id === aid)?.rank;
                      return (
                        <button
                          key={aid}
                          type="button"
                          className={"gi-bp-choice-btn" + (affixChoiceId === aid ? " is-on" : "")}
                          onClick={() => {
                            playDialClick();
                            setAffixChoiceId(aid);
                          }}
                        >
                          <strong>{t(def.name)}</strong>
                          <small>
                            {ownedRank === "SS"
                              ? t("已达 SS 阶")
                              : ownedRank
                                ? t("当前 {r} → 升阶", { r: ownedRank })
                                : t("定向觉醒")}
                          </small>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        />
      </div>
    );
    const chosenAffixName = affixChoiceId ? SUB_AFFIX_DEFS[affixChoiceId as SubAffixId]?.name : null;
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !view.ready || !effTarget}
        onClick={(e) =>
          submit(
            {
              cardId,
              action: "primary",
              targetCardId: effTarget,
              affixChoiceId: canChooseType && affixChoiceId ? (affixChoiceId as SubAffixId) : undefined,
            },
            e.currentTarget,
          )
        }
      >
        {!view.ready
          ? t("神隐之洞还在蓄力")
          : chosenAffixName
            ? t("定向为「{name}」铸造【{affix}】", { name: targetDisplayName, affix: t(chosenAffixName) })
            : t("将「{name}」放入神隐之洞", { name: targetDisplayName })}
      </button>
    );
  } else if (cardId === "017") {
    usesBookPicker = true;
    const regularOwned = ownedCards.filter((c) => {
      const targetCard = getCatalogCard(c.cardId);
      return Boolean(
        targetCard &&
        c.cardId !== "017" &&
        !RESERVED_EVENT_CARD_IDS.has(c.cardId) &&
        isGameDeckCard(targetCard),
      );
    });
    const regularNonAltOwned = regularOwned.filter((c) => !c.hasAltArt);
    const affixOnlyFallback = regularNonAltOwned.length === 0 && regularOwned.length > 0;
    const pickerPool = affixOnlyFallback
      ? [...regularOwned].sort((a, b) => {
          const aAllSS = (a.subAffixes?.filter((s) => s.rank === "SS").length || 0) >= SUB_AFFIX_IDS.length;
          const bAllSS = (b.subAffixes?.filter((s) => s.rank === "SS").length || 0) >= SUB_AFFIX_IDS.length;
          if (aAllSS !== bAllSS) return aAllSS ? 1 : -1;
          return (a.subAffixes?.length || 0) - (b.subAffixes?.length || 0);
        })
      : regularNonAltOwned;
    const effTarget = pickerPool.some((c) => c.cardId === selectedTarget)
      ? selectedTarget
      : pickerPool[0]?.cardId || "";
    const targetObj = pickerPool.find((c) => c.cardId === effTarget);
    const targetDisplayName = targetObj ? displayName(targetObj.cardId, targetObj.name) : t("卡牌");
    const items = pickerPool.map((c) =>
      toPickerItem(c, { meta: affixOnlyFallback ? t("圣光赐福 · SS 词条") : t("点化全幅 + 新词条") }),
    );
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <BookCardPicker
          items={items}
          selectedId={effTarget}
          selectTone="violet"
          heading={
            affixOnlyFallback
              ? t("常规全幅异画已齐 · 选一张普通 Book! 卡牌赐福 SS 副词条")
              : t("选一张已收录、尚无全幅异画的普通 Book! 卡牌")
          }
          emptyText={t("暂无可接受大天使赐福的普通 Book! 卡牌。")}
          onSelect={(cid) => setSelectedTarget(cid)}
          renderInspector={() => (
            <>
              <p className="gi-wmodal-desc">
                {affixOnlyFallback
                  ? t("为「{name}」赐福副词条", { name: targetDisplayName })
                  : t("将一张普通版「{name}」变为全幅异画。", { name: targetDisplayName })}
              </p>
              {targetObj && (targetObj.subAffixes?.length || 0) > 0 && (
                <div className="gi-bp-affixes">
                  <span className="gi-eyebrow">{t("当前已有副词条")}</span>
                  {targetObj.subAffixes!.map((s) => (
                    <SubAffixRow
                      key={s.id}
                      affix={s}
                      mode="info"
                      compact
                      cardId={targetObj.cardId}
                      cardName={targetDisplayName}
                    />
                  ))}
                </div>
              )}
            </>
          )}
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
        {view.ready
          ? affixOnlyFallback
            ? t("为「{name}」赐福副词条", { name: targetDisplayName })
            : t("点化「{name}」为全幅异画", { name: targetDisplayName })
          : t("圣光还在凝聚")}
      </button>
    );
  } else if (cardId === "102") {
    /* ===== 102 兑换券: Angel's Breath resonance upgrade or one-shot charge advance ===== */
    const custom = view.custom || {};
    const copies = Math.max(0, Math.floor(Number(custom.voucherCopies) || 0));
    const hasAngel = Boolean(custom.angelHasCopy);
    const canResonate = Boolean(custom.angelCanResonate);
    const resonateStage = typeof custom.angelResonateStage === "string" ? custom.angelResonateStage : null;
    const angelAffixFallback = Boolean(custom.angelAffixFallback);
    const canAccelerate = !canResonate && Boolean(custom.angelCanAccelerate);
    const remainingMs = Math.max(0, Number(custom.angelRemainingMs) || 0);
    const boostPct = Number(custom.angelBoostPct) || 0;
    const nominalPct = Number(custom.angelNominalBoostPct) || 50;
    const remainingHours = Number((remainingMs / 3_600_000).toFixed(1));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">{t("兑换券 · 余 {n} 张", { n: copies })}</span>
        <p className="gi-wmodal-desc">
          {canResonate
            ? resonateStage === "normal"
              ? t("消耗 3 张兑换券产生共鸣，引来传说中的「017 大天使的气息」。")
              : resonateStage === "alt"
                ? t("消耗 3 张兑换券产生共鸣，将「017 大天使的气息」晋升为全幅异画。")
                : t("消耗 3 张兑换券产生共鸣，将「017 大天使的气息」晋升为立体全幅。")
            : canAccelerate
              ? t("本次消耗 1 张，推进大天使的气息 {pct}%（最多 {max}%）；当前还差 {hours} 小时，接近满格时只结算剩余部分。", {
                  pct: boostPct,
                  max: nominalPct,
                  hours: remainingHours,
                })
              : hasAngel && remainingMs <= 0
                ? angelAffixFallback
                  ? t("大天使的气息已经蓄满，常规全幅已齐时可先前往大天使赐福副词条，再使用兑换券加速。")
                  : t("大天使的气息已经蓄满，请先点化一张普通 Book! 卡牌。")
                : t("集齐 3 张可引来或升格大天使的气息；已有大天使时，1 张可推进一次蓄力。")}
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
        {view.ready
          ? canResonate
            ? t("兑现圣息共鸣")
            : canAccelerate
              ? t("消耗 1 张，推进圣息（余 {hours} 小时）", { hours: remainingHours })
              : t("兑现圣息共鸣")
          : t("兑换券尚未满足发动条件")}
      </button>
    );
  } else if (cardId === "014") {
    /* ===== 014 断缘之剪 ===== */
    usesBookPicker = true;
    const effectiveSeverTarget = severableCards.some((c) => c.cardId === selectedTarget)
      ? selectedTarget
      : severableCards[0]?.cardId || "";
    const selectedSeverCard = severableCards.find((c) => c.cardId === effectiveSeverTarget) || null;
    const selectedSeverName = selectedSeverCard ? displayName(selectedSeverCard.cardId, selectedSeverCard.name) : "";
    const consumedVariant = selectedSeverCard && (selectedSeverCard.normalCopies || 0) > 0 ? t("普通版") : t("全幅异画");
    const items: BookCardPickerItem[] = severableCards.map((c) => ({
      cardId: c.cardId,
      name: c.name,
      rank: c.rank,
      number: c.number,
      hasAltArt: c.hasAltArt,
      inDeck: ownedById.get(c.cardId)?.inDeck,
      badge: c.copies && c.copies > 1 ? `×${c.copies}` : undefined,
      meta: t("当前经验 {current}/{max} · 本次 +{gain}，扣 {variant} 1 张", {
        current: c.currentExp || 0,
        max: c.maxExp || 0,
        gain: c.expGain ?? 0,
        variant: (c.normalCopies || 0) > 0 ? t("普通版") : t("全幅异画"),
      }),
    }));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <BookCardPicker
          items={items}
          selectTone="coral"
          disabled={busy}
          heading={t("选择一张重复卡牌，剪掉 1 张并给该卡经验（{progress}）", { progress: tx(view.progressLabel) })}
          emptyText={t("暂无可剪除的重复卡牌。")}
          selectedId={effectiveSeverTarget}
          onSelect={(cid) => setSelectedTarget(cid)}
          renderInspector={() => (
            <p className="gi-wmodal-desc">
              {selectedSeverCard
                ? t("当前经验 {current}/{max}，本次获得 +{gain} 点经验；将扣 {variant} 1 张，至少保留 1 张。该卡仍可继续从卡池抽到。", {
                    current: selectedSeverCard.currentExp || 0,
                    max: selectedSeverCard.maxExp || 0,
                    gain: selectedSeverCard.expGain ?? 0,
                    variant: consumedVariant,
                  })
                : t("蓄力 2 小时后，选择一张重复卡牌剪掉 1 张并获得该卡经验；满级卡不会消耗副本。")}
            </p>
          )}
        />
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn gi-btn--coral"
        disabled={busy || !view.ready || !selectedSeverCard}
        onClick={(e) => submit({ cardId, action: "primary", targetCardId: effectiveSeverTarget }, e.currentTarget)}
      >
        {selectedSeverCard ? t("剪掉 1 张「{name}」", { name: selectedSeverName }) : t("请选择重复卡牌")}
      </button>
    );
  } else if (cardId === "029") {
    /* ===== 029 强制预约券 ===== */
    const reservedId = view.custom?.reservedCardId ? String(view.custom.reservedCardId) : null;
    if (reservedId) {
      const cat = getCatalogCard(reservedId);
      const reservedName = displayName(reservedId, cat?.name || reservedId);
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <span className="gi-eyebrow">{t("预约派送单")}</span>
          <div className="gi-reserve-ticket">
            <div className="gi-reserve-art">
              <img src={thumbURL(reservedId, "normal")} alt={reservedName} loading="lazy" />
            </div>
            <div className="gi-reserve-copy">
              <strong>{reservedName}</strong>
              <small>
                {cat?.rank
                  ? t("№ {num} · {rank} 级", { num: cat?.number || reservedId, rank: cat.rank })
                  : `№ ${cat?.number || reservedId}`}
              </small>
              <p className="gi-wmodal-desc">
                {view.ready ? t("预约卡牌已送达！现在签收直接收入卡册。") : t("专员正在全岛搜寻配送，到点必达。")}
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
          {view.ready ? t("签收「{name}」", { name: reservedName }) : t("正在派送中")}
        </button>
      );
    } else {
      usesBookPicker = true;
      const effTarget = reservableCatalog.some((c) => c.id === selectedTarget)
        ? selectedTarget
        : reservableCatalog[0]?.id || "";
      const picked = getCatalogCard(effTarget);
      const pickedName = picked ? displayName(picked.id, picked.name) : effTarget;
      const speedBonus = Math.round(resolveCardLevelValue("029", view.level, 0));
      const items: BookCardPickerItem[] = reservableCatalog.map((c) => ({
        cardId: c.id,
        name: c.name,
        rank: c.rank,
        number: c.number,
        badge: ownedById.has(c.id) ? t("已有") : t("未收录"),
        badgeTone: ownedById.has(c.id) ? "sea" : "sun",
        meta: reserveEtaLabel(c.rank, t),
      }));
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <BookCardPicker
            items={items}
            selectedId={effTarget}
            selectTone="sun"
            heading={
              allowReserveS
                ? t("满级预约券：可预约任意非 SS 常规/已解锁卡（含 S 级），到点 100% 必得")
                : t("选一张 S 级以下常规卡（升至满级可预约 S 级），到点 100% 必得")
            }
            onSelect={(cid) => setSelectedTarget(cid)}
            renderInspector={() => (
              <p className="gi-wmodal-desc">
                {speedBonus > 0
                  ? t("当前派送速度 +{pct}% · 基础耗时 {eta}（含速度光环加成）。", {
                      pct: speedBonus,
                      eta: reserveEtaLabel(picked?.rank, t),
                    })
                  : t("基础耗时 {eta}（受 Book! 速度光环加成），到点直接签收入册。", {
                      eta: reserveEtaLabel(picked?.rank, t),
                    })}
              </p>
            )}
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
          {t("盖章预约「{name}」（{eta}）", { name: pickedName, eta: reserveEtaLabel(picked?.rank, t) })}
        </button>
      );
    }
  } else if (cardId === "031") {
    /* ===== 031 往返明信片: 2-step Book! source duplicate + recipient growth target ===== */
    usesBookPicker = mailDuplicates.length > 0;
    const grant = postcardGrantForLevel(view.level);
    const baseExpLabel = grant.bonusChance > 0 ? `${grant.base}~${grant.base + grant.bonusAmount}` : `${grant.base}`;
    const postcardTargets = deckOwnedCards.filter(
      (c) => c.cardId !== cardId && !c.maxed && Boolean(getCardGrowthSpec(c.cardId)),
    );
    const effSource = mailDuplicates.some((d) => d.cardId === selectedSource)
      ? selectedSource
      : mailDuplicates[0]?.cardId || "";
    const effTarget = postcardTargets.some((c) => c.cardId === selectedTarget)
      ? selectedTarget
      : postcardTargets[0]?.cardId || "";
    const srcObj = mailDuplicates.find((d) => d.cardId === effSource);
    const dstObj = ownedById.get(effTarget);
    const srcDisplayName = srcObj ? displayName(srcObj.cardId, srcObj.name) : "";
    const dstDisplayName = dstObj ? displayName(dstObj.cardId, dstObj.name) : "";
    const srcItems: BookCardPickerItem[] = mailDuplicates.map((d) => {
      const rankBonus = d.rank === "SS" ? 6 : d.rank === "S" ? 4 : d.rank === "A" ? 2 : 0;
      return {
        cardId: d.cardId,
        name: d.name,
        rank: d.rank,
        number: d.number,
        hasAltArt: d.hasAltArt,
        badge: `×${d.copies}`,
        meta: t("基础 +{base} 经验（含阶位 +{rb}）", { base: grant.base + rankBonus, rb: rankBonus }),
      };
    });
    const dstItems: BookCardPickerItem[] = postcardTargets.map((c) =>
      toPickerItem(c, { meta: t("接收回函经验") }),
    );

    bodyContent =
      mailDuplicates.length === 0 ? (
        <div className="gi-wmodal-stage-pad">
          <p className="gi-wmodal-desc">{t("暂无可寄出的多余普通重复卡（需持有 2 张以上，且脱拉A梦不可寄出）。")}</p>
        </div>
      ) : postcardTargets.length === 0 ? (
        <div className="gi-wmodal-stage-pad">
          <p className="gi-wmodal-desc">{t("当前没有可获得经验的已持有出战卡（未满级且有成长）。")}</p>
        </div>
      ) : (
        <div className="gi-wmodal-stage-pad">
          <div className="gi-wizard-bar">
            <div className="gi-wizard-steps">
              <span className={"gi-wizard-step" + (wizardStep === "source" ? " is-active" : "")}>
                <b>1</b>
                <span>{t("选寄出重复卡")}</span>
              </span>
              <ArrowRight size={14} aria-hidden="true" />
              <span className={"gi-wizard-step" + (wizardStep === "target" ? " is-active" : "")}>
                <b>2</b>
                <span>{t("选收信强化卡")}</span>
              </span>
            </div>
            {wizardStep === "target" && (
              <button
                type="button"
                className="gi-wizard-back"
                onClick={() => {
                  playClick();
                  setWizardStep("source");
                }}
              >
                <ArrowLeft size={13} aria-hidden="true" />
                <span>{t("返回改选寄出卡")}</span>
              </button>
            )}
          </div>

          {wizardStep === "source" ? (
            <BookCardPicker
              key="031-src"
              items={srcItems}
              selectedId={effSource}
              selectTone="coral"
              heading={t("第 1 步 · 选择寄出的多余重复卡（消耗 1 张，当前基础回函 +{base} 经验）", {
                base: baseExpLabel,
              })}
              onSelect={(cid) => setSelectedSource(cid)}
              renderInspector={() => (
                <p className="gi-wmodal-desc">
                  {t("寄出的重复卡稀有度越高，回函额外经验越多（A +2 / S +4 / SS +6），且受 Book! 倍率加成。")}
                </p>
              )}
            />
          ) : (
            <BookCardPicker
              key="031-dst"
              items={dstItems}
              selectedId={effTarget}
              selectTone="sun"
              heading={t("第 2 步 · 选择接收回函经验的目标卡牌")}
              onSelect={(cid) => setSelectedTarget(cid)}
              renderInspector={() => (
                <p className="gi-wmodal-desc">
                  {t("即将寄出「{src}」（消耗 1 张），回函经验将直接注入「{dst}」。", {
                    src: srcDisplayName,
                    dst: dstDisplayName,
                  })}
                </p>
              )}
            />
          )}
        </div>
      );

    footerContent =
      wizardStep === "source" ? (
        <button
          type="button"
          className="gi-btn"
          disabled={busy || !effSource || !effTarget}
          onClick={() => {
            playClick();
            setWizardStep("target");
          }}
        >
          {t("下一步：选择接收经验的目标卡")}
        </button>
      ) : (
        <button
          type="button"
          className="gi-btn"
          disabled={busy || !view.ready || !effSource || !effTarget}
          onClick={(e) =>
            submit({ cardId, action: "primary", cardIds: [effSource], targetCardId: effTarget }, e.currentTarget)
          }
        >
          {view.ready ? t("寄出「{src}」→ 强化「{dst}」", { src: srcDisplayName, dst: dstDisplayName }) : t("邮路还在准备中")}
        </button>
      );
  } else if (cardId === "035") {
    /* ===== 035 变色龙猫 ===== */
    usesBookPicker = true;
    const activeCandidates = mimicCandidates.filter((d) => d.active !== false);
    const defaultTarget =
      (currentMimicTargetId && activeCandidates.some((d) => d.cardId === currentMimicTargetId)
        ? currentMimicTargetId
        : activeCandidates[0]?.cardId) || "";
    const effTarget = activeCandidates.some((d) => d.cardId === selectedTarget) ? selectedTarget : defaultTarget;
    const targetCandidate = activeCandidates.find((d) => d.cardId === effTarget);
    const targetDisplayName = targetCandidate ? displayName(targetCandidate.cardId, targetCandidate.name) : t("目标");
    const items: BookCardPickerItem[] = mimicCandidates.map((d) => ({
      cardId: d.cardId,
      name: d.name,
      rank: d.rank,
      number: d.number,
      hasAltArt: d.hasAltArt,
      inDeck: true,
      badge: d.active === false ? t("超页") : d.levelBonus ? `Lv.${d.level}+${d.levelBonus}` : `Lv.${d.level}`,
      meta: d.active === false ? t("页数不足未生效") : localizeEffect(d.effectLine, lang, tx),
      subAffixes: d.subAffixes,
      disabled: d.active === false,
    }));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <BookCardPicker
          items={items}
          selectedId={effTarget}
          selectTone="violet"
          heading={t("选一位 Book! 中的被动伙伴复制其能力（按变色龙猫自身等级生效）")}
          emptyText={t("Book! 中暂无可复制的被动卡牌（工作台主动卡与消耗品不可复制），先放入如「一坪的海岸线」「香气少女」等被动伙伴吧。")}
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
        {t("锁定拟态「{name}」", { name: targetDisplayName })}
      </button>
    );
  } else if (cardId === "036") {
    /* ===== 036 回收屋 (Lv.7 removes peek penalty!) ===== */
    const repairId = view.custom?.repairTargetId ? String(view.custom.repairTargetId) : null;
    const safePeek = view.level >= 7;
    if (repairId) {
      const spec = CONSUMABLE_SPECS[repairId];
      const cat = getCatalogCard(repairId);
      const repairName = displayName(repairId, spec?.name || cat?.name || repairId);
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <span className="gi-eyebrow">{t("闭门回收屋")}</span>
          <div className="gi-reserve-ticket">
            <div className="gi-reserve-art">
              <img src={thumbURL(repairId, "normal")} alt={repairName} loading="lazy" />
            </div>
            <div className="gi-reserve-copy">
              <strong>{repairName}</strong>
              <p className="gi-wmodal-desc">
                {view.ready
                  ? t("已补满全部次数，现在开门验收取回完好卡牌！")
                  : safePeek
                    ? t("满级回收屋无惧偷看：随时推门查看剩余时间也不会作废修复进度。")
                    : t("正在闭门修补中（缺得越多耗时越长），中途推门偷看会立刻作废并原样退回！")}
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
          {t("开门验收「{name}」", { name: repairName })}
        </button>
      ) : (
        <button
          type="button"
          className={"gi-btn" + (safePeek ? " gi-btn--sea" : " gi-btn--coral")}
          disabled={busy}
          onClick={(e) => submit({ cardId, action: "repair_peek" }, e.currentTarget)}
        >
          {safePeek ? t("安心推门查看进度（满级无惩罚）") : t("忍不住偷看（作废并退回）")}
        </button>
      );
    } else {
      usesBookPicker = true;
      const effTarget = damagedConsumables.some((c) => c.cardId === selectedTarget)
        ? selectedTarget
        : damagedConsumables[0]?.cardId || "";
      const picked = damagedConsumables.find((c) => c.cardId === effTarget);
      const pickedName = picked ? displayName(picked.cardId, picked.name) : "";
      const items: BookCardPickerItem[] = damagedConsumables.map((c) => {
        const unit = tx(c.unitLabel);
        const eta = formatRepairEta(c.repairDurationMs, t);
        return {
          cardId: c.cardId,
          name: c.name,
          rank: c.rank,
          number: c.number,
          hasAltArt: c.hasAltArt,
          badge:
            c.remaining === 0
              ? t("空 0/{max}{unit}", { max: c.max, unit })
              : t("{rem}/{max}{unit}", { rem: c.remaining, max: c.max, unit }),
          badgeTone: "coral",
          meta:
            c.remaining === 0
              ? t("已用空 · {eta}", { eta })
              : t("缺 {miss} {unit} · {eta}", { miss: c.max - c.remaining, unit, eta }),
        };
      });
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <BookCardPicker
            items={items}
            selectedId={effTarget}
            selectTone="sea"
            heading={t("选一张有损耗或已用空的消耗卡锁入回收屋恢复（能力越强耗时越长）")}
            emptyText={t("现在没有需要恢复的消耗卡（用过或已用空的药水与消耗卡都能放入回收屋恢复）。")}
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
          {picked
            ? t("锁入「{name}」开始恢复（{eta}）", { name: pickedName, eta: formatRepairEta(picked.repairDurationMs, t) })
            : t("关门开始恢复")}
        </button>
      );
    }
  } else if (cardId === "072") {
    /* ===== 072 疯狂博士整形机 ===== */
    const isBroken = Boolean(view.custom?.broken);
    usesBookPicker = !isBroken;
    const failPct = Math.max(0, Math.round(resolveCardLevelValue("072", view.level, 20)));
    const brokenPct = failPct > 0 ? Number(Math.min(1, failPct * 0.1).toFixed(1)) : 0;
    const successPct = Math.max(0, Number((100 - failPct).toFixed(1)));
    const effTarget = deckOwnedCards.some((c) => c.cardId === selectedTarget)
      ? selectedTarget
      : deckViews[0]?.cardId || deckOwnedCards[0]?.cardId || "";
    const targetObj = ownedById.get(effTarget);
    const targetDisplayName = targetObj ? displayName(targetObj.cardId, targetObj.name) : t("卡牌");
    const items = deckOwnedCards.map((c) =>
      toPickerItem(c, {
        meta: c.subAffixes?.length ? t("当前 {n} 条副词条", { n: c.subAffixes.length }) : t("暂无副词条"),
      }),
    );
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        {isBroken ? (
          <div className="gi-dict-warn">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{t("整形机器已损坏！请前往商店咒语袋施放「1034 净化」一键修复。")}</span>
          </div>
        ) : (
          <BookCardPicker
            items={items}
            selectedId={effTarget}
            selectTone="violet"
            heading={
              failPct === 0
                ? t("满级整形机：100% 成功无失手、永不损坏！")
                : t("选一张卡上手术台重洗副词条（{ok}% 成功 / 失手 {fail}% / 损坏 {brk}%）", {
                    ok: successPct,
                    fail: failPct,
                    brk: brokenPct,
                  })
            }
            onSelect={(cid) => setSelectedTarget(cid)}
          />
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
        {isBroken
          ? t("机器损坏 · 需用净化修复")
          : !view.ready
            ? t("冷却中")
            : t("为「{name}」拉下手术电闸", { name: targetDisplayName })}
      </button>
    );
  } else if (cardId === "096") {
    /* ===== 096 千里眼之蛇 (Lv.7 spits 2 spells!) ===== */
    usesBookPicker = true;
    const spitCount = view.level >= 7 ? 2 : 1;
    const effTarget = mailDuplicates.some((d) => d.cardId === selectedTarget)
      ? selectedTarget
      : mailDuplicates[0]?.cardId || "";
    const picked = mailDuplicates.find((d) => d.cardId === effTarget);
    const pickedName = picked ? displayName(picked.cardId, picked.name) : "";
    const items: BookCardPickerItem[] = mailDuplicates.map((d) => ({
      cardId: d.cardId,
      name: d.name,
      rank: d.rank,
      number: d.number,
      hasAltArt: d.hasAltArt,
      badge: `×${d.copies}`,
      meta: spitCount >= 2 ? t("消耗 1 张 → 吐出 2 张咒语") : t("消耗 1 张 → 吐出 1015 念视"),
    }));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <BookCardPicker
          items={items}
          selectedId={effTarget}
          selectTone="coral"
          heading={
            spitCount >= 2
              ? t("满级千里眼之蛇：投喂 1 张多余重复卡，直接吐出 2 张实用咒语！")
              : t("挑 1 张多余普通重复卡投喂小蛇，吐出「1015 念视」咒语")
          }
          emptyText={t("当前没有多余的普通重复卡，先去商店拆包吧。")}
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
        {!view.ready ? t("冷却中") : picked ? t("投喂「{name}」炼咒", { name: pickedName }) : t("投喂炼咒")}
      </button>
    );
  } else if (cardId === "097") {
    /* ===== 097 3D 相机 ===== */
    usesBookPicker = true;
    const effTarget = cameraTargets.some((d) => d.cardId === selectedTarget)
      ? selectedTarget
      : cameraTargets[0]?.cardId || "";
    const picked = cameraTargets.find((d) => d.cardId === effTarget);
    const pickedName = picked ? displayName(picked.cardId, picked.manifest.title) : "";
    const items: BookCardPickerItem[] = cameraTargets.map((d) => ({
      cardId: d.cardId,
      name: d.manifest.title,
      hasAltArt: d.hasAltArt,
      inDeck: true,
      badge: d.levelBonus ? `Lv.${d.baseLevel ?? d.level}+${d.levelBonus}` : `Lv.${d.baseLevel ?? d.level}`,
      meta: t("定格复现金币收益"),
    }));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <BookCardPicker
          items={items}
          selectedId={effTarget}
          selectTone="sea"
          heading={t("选一张 Book! 中的定时卡按下快门，当场复现一笔丰厚金币")}
          emptyText={t("Book! 中暂无可拍摄的定时卡牌（长蓄力圣地与奇蛋不可拍摄）。")}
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
        {!view.ready ? t("冷却中") : picked ? t("定格拍摄「{name}」", { name: pickedName }) : t("按下立体快门")}
      </button>
    );
  } else if (cardId === "098") {
    /* ===== 098 银犬 ===== */
    const activeChoice = selectedChoice === "growth_bottle" ? "growth_bottle" : "half_price";
    const growthTargets = otherDeck.filter(isValidGrowthView);
    usesBookPicker = activeChoice === "growth_bottle" && growthTargets.length > 0;
    const effTarget = growthTargets.some((d) => d.cardId === selectedTarget)
      ? selectedTarget
      : growthTargets[0]?.cardId || "";
    const deckPickerItems: BookCardPickerItem[] = growthTargets.map((d) => ({
      cardId: d.cardId,
      name: d.manifest.title,
      hasAltArt: d.hasAltArt,
      inDeck: true,
      badge: d.levelBonus ? `Lv.${d.baseLevel ?? d.level}+${d.levelBonus}` : `Lv.${d.baseLevel ?? d.level}`,
      meta: t("+4 经验（含倍率加成）"),
    }));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">{t("二选一兑换（白银 {progress}）", { progress: tx(view.progressLabel) })}</span>
        <div className="gi-wmodal-grid">
          <button
            type="button"
            className={"gi-wmodal-choice" + (activeChoice === "half_price" ? " is-selected" : "")}
            onClick={() => {
              playDialClick();
              setSelectedChoice("half_price");
            }}
          >
            <strong>{t("白银半价券")}</strong>
            <small>{t("下一次购包立享 5 折半价")}</small>
          </button>
          <button
            type="button"
            className={"gi-wmodal-choice" + (activeChoice === "growth_bottle" ? " is-selected" : "")}
            onClick={() => {
              playDialClick();
              setSelectedChoice("growth_bottle");
            }}
          >
            <strong>{t("经验瓶")}</strong>
            <small>{t("给指定出战卡提供成长经验")}</small>
          </button>
        </div>
        {activeChoice === "growth_bottle" && (
          <BookCardPicker
            items={deckPickerItems}
            selectedId={effTarget}
            selectTone="sun"
            heading={t("选择接收经验瓶的卡牌")}
            emptyText={t("当前没有可获得经验的已持有出战卡（未满级且有成长）。")}
            onSelect={(cid) => setSelectedTarget(cid)}
          />
        )}
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !view.ready || (activeChoice === "growth_bottle" && !effTarget)}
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
        {view.ready ? t("消耗 100 白银兑换") : t("白银还没攒满 100")}
      </button>
    );
  } else if (cardId === "063") {
    /* ===== 063 虚拟餐厅 ===== */
    const activeChoice = selectedChoice || "speed";
    const growthTargets = deckViews.filter(isValidGrowthView);
    usesBookPicker = activeChoice === "growth" && growthTargets.length > 0;
    const mealMult = resolveCardLevelValue("063", view.level, 1);
    const speedPct = Math.round(ECONOMY.mealSpeedPct * mealMult);
    const growthPts = Math.max(1, Math.round(1 * mealMult));
    const journeyPts = Math.round(35 * mealMult);
    const effTarget = growthTargets.some((d) => d.cardId === selectedTarget)
      ? selectedTarget
      : growthTargets[0]?.cardId || "";
    const deckPickerItems: BookCardPickerItem[] = growthTargets.map((d) => ({
      cardId: d.cardId,
      name: d.manifest.title,
      hasAltArt: d.hasAltArt,
      inDeck: true,
      badge: d.levelBonus ? `Lv.${d.baseLevel ?? d.level}+${d.levelBonus}` : `Lv.${d.baseLevel ?? d.level}`,
      meta: t("+{n} 经验", { n: growthPts }),
    }));
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">{t("搭配风味菜品，并挑选一份营养剂效果")}</span>
        <div className="gi-wmodal-chiprow">
          {["海露汤", "森林沙拉"].map((item) => (
            <button
              key={item}
              type="button"
              className={"gi-chip" + (restaurantMenu.starter === item ? " is-on" : "")}
              onClick={() => setRestaurantMenu((m) => ({ ...m, starter: item }))}
            >
              {t("前菜·{item}", { item: t(item) })}
            </button>
          ))}
          {["秘境烤肉", "深海鱼排"].map((item) => (
            <button
              key={item}
              type="button"
              className={"gi-chip" + (restaurantMenu.main === item ? " is-on" : "")}
              onClick={() => setRestaurantMenu((m) => ({ ...m, main: item }))}
            >
              {t("主菜·{item}", { item: t(item) })}
            </button>
          ))}
        </div>
        <div className="gi-wmodal-grid">
          {[
            { id: "speed", title: t("疾风营养剂"), sub: t("15 分钟全场产速 +{pct}%", { pct: speedPct }) },
            { id: "growth", title: t("成长营养剂"), sub: t("指定 1 卡 +{n} 经验", { n: growthPts }) },
            { id: "journey", title: t("探索营养剂"), sub: t("旅途进度 +{n}", { n: journeyPts }) },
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
          <BookCardPicker
            items={deckPickerItems}
            selectedId={effTarget}
            selectTone="sun"
            heading={t("选择享用成长营养剂的卡牌")}
            emptyText={t("当前没有可获得经验的已持有出战卡（未满级且有成长）。")}
            onSelect={(cid) => setSelectedTarget(cid)}
          />
        )}
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !view.ready || (activeChoice === "growth" && !effTarget)}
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
        {view.ready ? t("享用秘制大餐") : t("厨房备餐冷却中")}
      </button>
    );
  } else if (cardId === "015") {
    /* ===== 015 任性魔神 ===== */
    const frictionReady = genieFriction >= 6;
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">{t("左右摩擦灯身 · 许愿仪式")}</span>
        <p className="gi-wmodal-desc">
          {t("在灯身上左右来回摩擦，完成 6 次方向变化后，才可以向魔神许愿。")}
        </p>
        <div
          className="gi-genie-friction"
          role="slider"
          tabIndex={0}
          aria-label={t("左右摩擦灯身")}
          aria-valuemin={0}
          aria-valuemax={6}
          aria-valuenow={genieFriction}
          onPointerDown={beginGenieFriction}
          onPointerMove={moveGenieFriction}
          onPointerUp={endGenieFriction}
          onPointerCancel={endGenieFriction}
          onKeyDown={keyGenieFriction}
        >
          <span className="gi-genie-friction-track" aria-hidden="true">
            <span className="gi-genie-friction-fill" style={{ width: `${(genieFriction / 6) * 100}%` }} />
          </span>
          <strong>{frictionReady ? t("摩擦灯身完成 · 可以许愿") : t("左右摩擦灯身 {n}/6", { n: genieFriction })}</strong>
          <small>{t("左右来回滑动，键盘可用 ←/→ 交替，不要只向一个方向")}</small>
        </div>
        <div className="gi-wmodal-grid">
          <div className="gi-wmodal-choice is-selected">
            <strong>{t("向魔神许愿")}</strong>
            <small>{t("完成摩擦灯身后发动许愿，结果会在结算时显示")}</small>
          </div>
        </div>
      </div>
    );
    footerContent = (
      <button
        type="button"
        className="gi-btn"
        disabled={busy || !view.ready || !frictionReady}
        onClick={(e) => submit({ cardId, action: "primary", choice: "card" }, e.currentTarget)}
      >
        {!view.ready ? t("魔神冷却中") : !frictionReady ? t("先完成左右摩擦灯身") : t("向魔神许愿")}
      </button>
    );
  } else if (cardId === "060") {
    /* ===== 060 失物速递 ===== */
    const activeChoice = selectedChoice || "card";
    const parcelCoinsPreview = view.previewCoins ?? resolveCardLevelValue("060", view.level, 24);
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">{t("挑一个失物包裹签收")}</span>
        <div className="gi-wmodal-grid">
          {[
            { id: "card", title: t("卡册遗失包裹"), sub: t("找回 1 张未收录的 B～H 级常规卡，收齐后改领金币") },
            { id: "spell", title: t("蜡封咒语卷轴"), sub: t("拾回 1 张实用咒语卡（含同行 / 漂流等探索咒语）") },
            {
              id: "coins",
              title: t("失落旅人钱袋"),
              sub: view.vigorDoubledPreview
                ? t("拆出 +{n} 金币酬谢（已含出战加成 · 精力双倍）", { n: parcelCoinsPreview })
                : t("拆出 +{n} 金币酬谢（已含出战加成）", { n: parcelCoinsPreview }),
            },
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
        {view.ready ? t("签收失物包裹") : t("快递在途冷却中")}
      </button>
    );
  } else if (cardId === "061") {
    /* ===== 061 投币式体检 ===== */
    const canAfford = walletCoins >= 10;
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">
          {t("每次体检投入")} <Coins value={10} />
        </span>
        <p className="gi-wmodal-desc">
          {t("75%「无异常」返还健康红利金币并推进旅途进度；25%「发现异常」前往诊所调理，反获赠 1 张实用消耗药水！")}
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
        {!view.ready ? (
          t("体检机冷却中")
        ) : !canAfford ? (
          t("金币不足 10")
        ) : (
          <>
            <Coins value={10} /> {t("投币拉杆体检")}
          </>
        )}
      </button>
    );
  } else if (cardId === "585") {
    /* ===== 585 泡泡马 · 红白气球蓄力充念 ===== */
    const bColor = view.custom?.bubbleColor === "red" ? "red" : "white";
    const ripenRemainingMs = Number(view.custom?.ripenRemainingMs) || 0;
    const coinMult = Number(view.custom?.coinMult) || 1;
    const dragonTempered = Boolean(view.custom?.dragonTempered);
    const cdText = view.cooldownRemainingMs > 0
      ? t("泡泡马蓄气冷却中（剩余 {time}）", { time: formatCountdown(view.cooldownRemainingMs) })
      : t("泡泡马休息中，等冷却结束再吹新泡");
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <BubbleBalloonGame
          mode="workbench"
          bubbleColor={bColor}
          ready={view.ready}
          busy={busy}
          coinMult={coinMult}
          ripenRemainingMs={ripenRemainingMs}
          ripenTotalMs={BUBBLE_RIPEN_MS}
          dragonTempered={dragonTempered}
          cooldownText={cdText}
          onComplete={(res: { pressure: number; popped: boolean; bubbleColor: "white" | "red" }, el: HTMLElement | null) => {
            submit(
              {
                cardId,
                action: "primary",
                pressure: res.pressure,
                popped: res.popped,
                bubbleColor: res.bubbleColor,
              },
              el,
            );
          }}
        />
      </div>
    );
  } else if (cardId === "046") {
    /* ===== 046 金粉少女 ===== */
    const bonusActive = sweptStars.length / 6 >= 0.7;
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">
          {t("擦亮金星 {n}/6（{hint}）", {
            n: sweptStars.length,
            hint: bonusActive ? t("已激活 +30% 额外金粉！") : t("擦亮至少 5 颗多拿 30%"),
          })}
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
                aria-label={t("擦集金星")}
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
        {view.ready ? (bonusActive ? t("收取金粉金币（+30%）") : t("收取金粉金币")) : t("金粉正在积蓄中")}
      </button>
    );
  } else if (cardId === "006") {
    /* ===== 006 产酒之泉 ===== */
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">{t("酒窖 · {progress}", { progress: tx(view.progressLabel) })}</span>
        <p className="gi-wmodal-desc">
          {t("陈酿阶数越高拍卖价越丰厚；蓄满 6 阶开坛还将额外推进 +25 岛屿旅途进度。")}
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
        {view.ready ? t("立即开坛售酒") : t("尚未发酵出第 1 阶")}
      </button>
    );
  } else if (cardId === "008") {
    /* ===== 008 不可思议之池 ===== */
    const pondFish = Math.max(0, Math.min(POND_CAP, Math.floor(Number(view.charges) || 0)));
    const saleableFish = Math.max(0, pondFish - ECONOMY.pondSeed);
    const pondRatio = pondFish / POND_CAP;
    const schoolMarks = pondFish > 0 ? Math.min(12, Math.max(2, Math.ceil(Math.log2(Math.max(2, pondFish))))) : 0;
    const harvestPreview = Math.max(0, Math.floor(Number(view.previewCoins) || 0));
    const hasFish = pondFish > 0;
    const nextCycle = (view.etaMs ?? 0) > 0 ? formatCountdown(view.etaMs ?? 0) : t("已达容量");
    bodyContent = (
      <div className="gi-wmodal-stage-pad">
        <span className="gi-eyebrow">{t("鱼塘 · {progress}", { progress: tx(view.progressLabel) })}</span>
        <div className="gi-pond-visual" role="img" aria-label={t("鱼塘观测：{n} 尾，共 {max} 尾容量", { n: pondFish, max: POND_CAP })}>
          <div className="gi-pond-visual-head">
            <span>{t("鱼群观测")}</span>
            <strong>{pondFish.toLocaleString()} / {POND_CAP.toLocaleString()} {t("尾")}</strong>
          </div>
          <div className="gi-pond-water" aria-hidden="true">
            <div className="gi-pond-water-fill" style={{ width: `${Math.max(4, pondRatio * 100)}%` }} />
            <div className="gi-pond-school" style={{ opacity: pondFish > 0 ? 0.55 + Math.min(0.45, Math.log2(Math.max(1, pondFish)) / 22) : 0 }}>
              {Array.from({ length: schoolMarks }, (_, index) => <i key={index} className="gi-pond-fish-mark" />)}
            </div>
          </div>
          <div className="gi-pond-stats">
            <span><small>{t("可捕捞鱼群")}</small><strong>{saleableFish.toLocaleString()} {t("尾")}</strong></span>
            <span><small>{t("当前预估")}</small><strong><Coins value={harvestPreview} /></strong></span>
            <span><small>{t("下一轮繁殖")}</small><strong>{nextCycle}</strong></span>
          </div>
        </div>
        <p className="gi-wmodal-desc">
          {hasFish
            ? view.ready
              ? t("池中已有 {n} 尾鱼；留下 2 尾鱼苗后可捕捞，其余鱼群按规模折算金币。", { n: pondFish })
              : t("池中已有 {n} 尾鱼正在指数繁殖；至少繁殖出第 3 尾后才能捕捞。", { n: pondFish })
            : t("鱼塘空空如也，先投放首批 2 尾鱼苗，放着就会不断繁殖。")}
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
          {hasFish ? t("已有鱼群") : t("投放鱼苗")}
        </button>
        <button
          type="button"
          className="gi-btn"
          disabled={busy || !hasFish || !view.ready}
          onClick={(e) => submit({ cardId, action: "pond_harvest" }, e.currentTarget)}
        >
          {view.ready ? t("捕捞换金币") : t("鱼苗尚未繁殖")}
        </button>
      </div>
    );
  } else if (isConsumableCard(cardId)) {
    /* ===== 11 Finite-Charge Consumables ===== */
    const spec = CONSUMABLE_SPECS[cardId];
    const specName = displayName(cardId, spec.name);
    const specAction = tx(spec.actionLabel);
    if (spec.needsTarget === "duel_only") {
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <span className="gi-eyebrow">{t("剩余 {progress}", { progress: tx(view.progressLabel) })}</span>
          <p className="gi-wmodal-desc">
            {t("将「{name}」装备至本次对决出战页后，开战即可拉弓射出「离开」之箭，100% 带着已得战利品安全脱身；平时无需在此选择目标。", {
              name: specName,
            })}
          </p>
        </div>
      );
    } else if (spec.needsTarget === "wishlist_card") {
      // 064 魔女的媚药: regular non-SS + unlocked reserved non-SS
      usesBookPicker = true;
      const weightMult = Math.round(resolveCardLevelValue("064", view.level, 8));
      const effTarget = wishlistCatalog.some((c) => c.id === selectedTarget)
        ? selectedTarget
        : wishlistCatalog[0]?.id || "";
      const picked = getCatalogCard(effTarget);
      const pickedName = picked ? displayName(picked.id, picked.name) : "";
      const items: BookCardPickerItem[] = wishlistCatalog.map((c) => ({
        cardId: c.id,
        name: c.name,
        rank: c.rank,
        number: c.number,
        badge: ownedById.has(c.id) ? t("已有") : t("未收录"),
        badgeTone: ownedById.has(c.id) ? "sea" : "sun",
        meta: t("下包权重 ×{mult}", { mult: weightMult }),
      }));
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <BookCardPicker
            items={items}
            selectedId={effTarget}
            selectTone="coral"
            heading={t("选择心愿卡（含 S 级与已解锁限定卡）· 剩余 {progress}，用空可在回收屋恢复", {
              progress: tx(view.progressLabel),
            })}
            onSelect={(cid) => setSelectedTarget(cid)}
            renderInspector={() => (
              <p className="gi-wmodal-desc">
                {t("饮下后，下一包抽取该卡池时，「{name}」的权重提升至 ×{mult}。", {
                  name: pickedName,
                  mult: weightMult,
                })}
              </p>
            )}
          />
        </div>
      );
      footerContent = (
        <button
          type="button"
          className="gi-btn gi-btn--coral"
          disabled={busy || !view.ready || !effTarget}
          onClick={(e) => submit({ cardId, action: "primary", targetCardId: effTarget }, e.currentTarget)}
        >
          {t("{action}「{name}」（余 {n}）", { action: specAction, name: pickedName, n: view.charges })}
        </button>
      );
    } else if (cardId === SLIMMING_POTION_ID) {
      /* ===== 066 魔女的瘦身药: Native 【扩容】 sub-affix A -> S -> SS + slot-full replacement ===== */
      usesBookPicker = view.ready;
      const slimTier = slimmingTierForLevel(view.level);
      const appliedSet = new Set(slimmedCardIds);
      const appliedCount = appliedSet.size;
      const quotaFull = appliedCount >= slimTier.maxTargets;

      const computeNextRank = (c: DrawerOwnedCard): SubAffixRank | null => {
        const existing = c.subAffixes?.find((a) => a.id === "expand");
        if (!existing) {
          if (!appliedSet.has(c.cardId) && quotaFull) return null;
          return slimTier.baseGrantRank;
        }
        if (existing.rank === "A" && subAffixRankOrder(slimTier.maxRank) >= subAffixRankOrder("S")) return "S";
        if (existing.rank === "S" && slimTier.maxRank === "SS") return "SS";
        return null;
      };

      const rawCandidates = deckOwnedCards.filter((c) => c.cardId !== cardId && canSlimCard(c.cardId));
      const selectable = rawCandidates.filter((c) => computeNextRank(c) !== null);
      const effTarget = selectable.some((c) => c.cardId === selectedTarget)
        ? selectedTarget
        : selectable[0]?.cardId || "";
      const picked = rawCandidates.find((c) => c.cardId === effTarget) || null;
      const pickedName = picked ? displayName(picked.cardId, picked.name) : "";
      const pickedNextRank = picked ? computeNextRank(picked) : null;
      const pickedExistingExpand = picked?.subAffixes?.find((a) => a.id === "expand") || null;

      const pickedEquippedIds = picked?.equippedAffixIds || [];
      const pickedMaxSlots = maxSubAffixSlots(Boolean(picked?.hasAltArt));
      const needsSlotReplace = Boolean(
        picked && !pickedEquippedIds.includes("expand") && pickedEquippedIds.length >= pickedMaxSlots,
      );
      const safeReplaceIdx =
        needsSlotReplace && replaceSlotIndex >= 0 && replaceSlotIndex < pickedEquippedIds.length
          ? replaceSlotIndex
          : 0;

      const items: BookCardPickerItem[] = rawCandidates.map((c) => {
        const nextRank = computeNextRank(c);
        const curExpand = c.subAffixes?.find((a) => a.id === "expand");
        const isApplied = appliedSet.has(c.cardId);
        return toPickerItem(c, {
          disabled: nextRank === null,
          badge: curExpand
            ? t("扩容 {r}", { r: curExpand.rank })
            : isApplied
              ? t("已施药")
              : undefined,
          badgeTone: curExpand?.rank === "SS" ? "sun" : curExpand ? "sea" : undefined,
          meta: nextRank
            ? curExpand
              ? t("扩容 {from} → {to}", { from: curExpand.rank, to: nextRank })
              : t("赋予【扩容 {to}】", { to: nextRank })
            : curExpand
              ? t("当前等级已达最高阶")
              : t("本级名额已满"),
        });
      });

      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          {!view.ready ? (
            <p className="gi-wmodal-desc">{tx(view.statusLine)}</p>
          ) : (
            <BookCardPicker
              items={items}
              selectedId={effTarget}
              selectTone="coral"
              heading={t("已作用 {used}/{max} 张 · 瓶内余 {rem}/{cap} 剂 · 当前最高可升至【扩容 {top}】", {
                used: appliedCount,
                max: slimTier.maxTargets,
                rem: view.charges,
                cap: slimTier.bottleCharges,
                top: slimTier.maxRank,
              })}
              emptyText={t("当前没有可赋予或升阶【扩容】的卡牌（提升瘦身药等级可扩大名额与最高阶位）。")}
              onSelect={(cid) => {
                setSelectedTarget(cid);
                setReplaceSlotIndex(0);
              }}
              renderInspector={() =>
                picked && pickedNextRank ? (
                  <>
                    <span className="gi-eyebrow">{t("原生【扩容】词条预览")}</span>
                    <p className="gi-wmodal-desc">
                      {pickedExistingExpand
                        ? t("「{name}」将从【扩容 {from}】升阶至【扩容 {to}】：{desc}。", {
                            name: pickedName,
                            from: pickedExistingExpand.rank,
                            to: pickedNextRank,
                            desc: formatExpandDesc(pickedNextRank, t),
                          })
                        : t("「{name}」将获得【扩容 {to}】副词条：{desc}。", {
                            name: pickedName,
                            to: pickedNextRank,
                            desc: formatExpandDesc(pickedNextRank, t),
                          })}
                    </p>
                    {needsSlotReplace && (
                      <div className="gi-bp-affixes">
                        <span className="gi-eyebrow">{t("装备槽已满 · 选择由【扩容】替换哪条已装备词条")}</span>
                        <div className="gi-bp-choice-grid">
                          {pickedEquippedIds.map((aid, idx) => {
                            const subObj = picked.subAffixes?.find((s) => s.id === aid);
                            const desc = subObj ? describeSubAffix(subObj, picked.cardId) : null;
                            return (
                              <button
                                key={`${aid}-${idx}`}
                                type="button"
                                className={"gi-bp-choice-btn" + (safeReplaceIdx === idx ? " is-on" : "")}
                                onClick={() => {
                                  playDialClick();
                                  setReplaceSlotIndex(idx);
                                }}
                              >
                                <strong>{desc ? tx(desc.short) : aid}</strong>
                                <small>{t("替换为扩容 {r}（原词条保留在仓库）", { r: pickedNextRank })}</small>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                ) : null
              }
            />
          )}
        </div>
      );

      footerContent = (
        <button
          type="button"
          className="gi-btn gi-btn--coral"
          disabled={busy || !view.ready || !picked || !pickedNextRank}
          onClick={(e) =>
            submit(
              {
                cardId,
                action: "primary",
                targetCardId: effTarget,
                replaceSlotIndex: needsSlotReplace ? safeReplaceIdx : undefined,
              },
              e.currentTarget,
            )
          }
        >
          {picked && pickedNextRank
            ? t("为「{name}」赋予【扩容 {r}】", { name: pickedName, r: pickedNextRank })
            : t("选择可赋予扩容的卡牌")}
        </button>
      );
    } else {
      /* ===== Target-picking consumables: 032 黄莺糖, 033 荷尔蒙饼干, 067 增高药, 092 影武者套票 ===== */
      usesBookPicker = true;
      const candy = cardId === "032" ? candyGrantForLevel(view.level) : null;
      const durationHours = cardId === "033" || cardId === "067"
        ? Math.round(resolveCardLevelValue(cardId, view.level, 24))
        : 24;
      const shadowPct = cardId === "092" ? Math.round(resolveCardLevelValue("092", view.level, 30)) : 30;

      const candidates =
        spec.needsTarget === "widget_card"
          ? (cardId === "092" ? shadowTicketTargets : otherDeck).map((d) => ({
              cardId: d.cardId,
              name: d.manifest.title,
              rank: getCatalogCard(d.cardId)?.rank,
              number: getCatalogCard(d.cardId)?.number,
              hasAltArt: d.hasAltArt,
              inDeck: true,
              subAffixes: d.subAffixes,
            }))
          : deckOwnedCards.filter((c) => {
              if (c.cardId === cardId) return false;
              if (cardId === "032") return !c.maxed;
              if (cardId === "033") {
                const equipped = new Set(c.equippedAffixIds || []);
                return Boolean(c.subAffixes?.some((affix) => equipped.has(affix.id) && affix.rank !== "SS"));
              }
              return true;
            });
      const effTarget = candidates.some((c) => c.cardId === selectedTarget)
        ? selectedTarget
        : candidates[0]?.cardId || "";
      const picked = candidates.find((c) => c.cardId === effTarget);
      const pickedName = picked ? displayName(picked.cardId, picked.name) : "";
      const items: BookCardPickerItem[] = candidates.map((c) => {
        const equippedAffixIds = "equippedAffixIds" in c ? c.equippedAffixIds : undefined;
        return {
          cardId: c.cardId,
          name: c.name,
          rank: c.rank,
          number: c.number,
          hasAltArt: c.hasAltArt,
          inDeck: c.inDeck,
          subAffixes: cardId === "033"
            ? c.subAffixes?.filter((affix) => equippedAffixIds?.includes(affix.id))
            : c.subAffixes,
          meta:
            cardId === "033"
              ? c.subAffixes?.some((affix) => equippedAffixIds?.includes(affix.id) && affix.rank !== "SS")
                ? t("{h} 小时全词条升 SS", { h: durationHours })
                : t("暂无副词条")
              : cardId === "067"
                ? t("{h} 小时临时等级 +1", { h: durationHours })
                : cardId === "032" && candy
                  ? candy.bonusChance > 0
                    ? t("经验 +{a}~{b}", { a: candy.base, b: candy.base + candy.bonusAmount })
                    : t("经验 +{a}", { a: candy.base })
                  : cardId === "092"
                    ? t("短周期立刻就绪 / 长蓄力 +{pct}%", { pct: shadowPct })
                    : t("设为目标"),
        };
      });
      bodyContent = (
        <div className="gi-wmodal-stage-pad">
          <BookCardPicker
            items={items}
            selectedId={effTarget}
            selectTone="coral"
            heading={
              cardId === "033"
                ? t("选择有已装备副词条的目标卡牌 · 剩余 {progress}", { progress: tx(view.progressLabel) })
                : t("选择目标卡牌 · 剩余 {progress}，用空可在回收屋恢复", { progress: tx(view.progressLabel) })
            }
            emptyText={cardId === "033" ? t("当前没有可提升的已装备副词条卡牌，饼干不会产生效果。") : undefined}
            onSelect={(cid) => setSelectedTarget(cid)}
          />
        </div>
      );
      footerContent = (
        <button
          type="button"
          className="gi-btn gi-btn--coral"
          disabled={busy || !view.ready || !effTarget}
          onClick={(e) => submit({ cardId, action: "primary", targetCardId: effTarget }, e.currentTarget)}
        >
          {t("{action}「{name}」（余 {n}）", { action: specAction, name: pickedName, n: view.charges })}
        </button>
      );
    }
  }

  const sheetTitle = displayName(cardId, manifest.title);

  return (
    <WidgetSheet
      className={usesBookPicker ? "is-book-picker" : ""}
      number={/^\d+$/.test(cardId) ? cardId : undefined}
      ariaLabel={sheetTitle}
      title={
        <>
          <WidgetGlyph name={manifest.icon} size={20} />
          <span>{sheetTitle}</span>
        </>
      }
      subtitle={<CoinText keywords text={localizeEffect(manifest.effectLine, lang, tx)} />}
      accent={manifest.accent}
      onClose={busy ? undefined : onClose}
      footer={footerContent}
    >
      <div className="gi-wmodal-body">
        <div className={`gi-wsheet-status gi-dev accent-${manifest.accent}`}>
          <WidgetInstrument view={view} p={tile} />
          <p className="gi-dev-status">
            <span className="gi-dev-status-text">
              <CoinText text={tx(view.statusLine)} />
            </span>
            {tile.countdownMs > 0 && (
              <span className="gi-dev-eta">
                <HourglassGlyph size={12} />
                <b>{tx(formatCountdown(tile.countdownMs))}</b>
                <small>{tx(tile.countdownLabel)}</small>
              </span>
            )}
          </p>
        </div>

        {bodyContent}
      </div>
    </WidgetSheet>
  );
}
