import React, { useMemo, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import CardImage from "./CardImage";
import { CoinText } from "./CoinText";
import Dialog from "./Dialog";
import { getCatalogCard } from "../domain/cards-catalog.ts";
import {
  CARD_ADJUSTMENT_RELEASES,
  getOwnedCardAdjustments,
  normalizeCardId,
  normalizeCardAdjustments,
} from "../card-adjustments.js";
import { BookDeckGlyph } from "./IslandGlyphs";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import "../styles/card-adjustments.css";

const FILTERS = [
  { id: "all", label: "全部" },
  { id: "card", label: "卡牌" },
  { id: "system", label: "系统" },
];

function formatDate(value) {
  const text = String(value || "");
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  return match ? `${match[1]}.${match[2]}.${match[3]}` : text;
}

function toOwnedSet(ids) {
  if (ids == null) return new Set();
  if (typeof ids === "string" || typeof ids === "number") return new Set([normalizeCardId(ids)]);
  try {
    return new Set([...ids].map(normalizeCardId));
  } catch {
    return new Set();
  }
}

function changeEntries(release) {
  if (Array.isArray(release?.changes) && release.changes.length) return release.changes;
  const cardIds = Array.isArray(release?.cardIds) ? release.cardIds : [];
  if (!cardIds.length) return [{ before: release?.before || "", after: release?.after || "" }];
  return cardIds.map((cardId) => ({
    cardId,
    before: release?.before || "",
    after: release?.after || "",
  }));
}

function releaseCardIds(release) {
  const direct = Array.isArray(release?.cardIds) ? release.cardIds : [];
  const changed = changeEntries(release).map((change) => change?.cardId).filter((id) => id != null);
  return [...new Set([...direct, ...changed].map(normalizeCardId))];
}

function isCardRelease(release) {
  return release?.kind === "card" || releaseCardIds(release).length > 0;
}

function AdjustmentIcon() {
  return (
    <span className="ca-system-mark" aria-hidden="true">
      <BookDeckGlyph size={22} />
    </span>
  );
}

function CardArtRail({ cardIds }) {
  const { t, cardNameById } = useI18n();
  if (!cardIds.length) return null;
  return (
    <div className="ca-card-rail" aria-label={t("涉及卡牌")}>
      {cardIds.map((cardId) => {
        const card = getCatalogCard(cardId);
        if (!card) return null;
        const localized = cardNameById(card.id, card.name);
        return (
          <div className="ca-card-thumb" key={card.id} title={`№ ${card.number} ${localized}`}>
            <CardImage card={{ ...card, name: localized }} variant="normal" thumbnail className="ca-card-thumb-image" />
          </div>
        );
      })}
    </div>
  );
}

function displayTitle(release, cardIds, { t, tx, cardNameById }) {
  const title = String(release?.title || "调整记录");
  if (cardIds.length !== 1) return release?.title ? tx(title) : t("调整记录");
  const card = getCatalogCard(cardIds[0]);
  if (!card) return release?.title ? tx(title) : t("调整记录");
  return title === `${card.number} ${card.name}` || title === `${card.id} ${card.name}`
    ? cardNameById(card.id, card.name)
    : tx(title);
}

function ChangeLine({ change, release, index, showCardLabel = false }) {
  const { t, tx, cardNameById } = useI18n();
  const cardId = change?.cardId == null ? null : normalizeCardId(change.cardId);
  const card = cardId == null ? null : getCatalogCard(cardId);
  const before = change?.before ?? release?.before ?? "—";
  const after = change?.after ?? release?.after ?? "—";
  return (
    <div className="ca-change" data-card-id={cardId == null ? undefined : cardId}>
      {card && showCardLabel && <span className="ca-change-card">{card.number} {cardNameById(card.id, card.name)}</span>}
      <div className="ca-change-side ca-change-before">
        <span>{t("调整前")}</span>
        <strong><CoinText text={tx(String(before))} /></strong>
      </div>
      <ChevronRight className="ca-change-arrow" size={19} aria-hidden="true" />
      <div className="ca-change-side ca-change-after">
        <span>{t("调整后")}</span>
        <strong><CoinText text={tx(String(after))} /></strong>
      </div>
      {index > 0 && <span className="ca-change-index" aria-hidden="true">{index + 1}</span>}
    </div>
  );
}

export function CardAdjustmentRow({ release, ownedCardIds = null, compact = false }) {
  const { t, tx, cardNameById } = useI18n();
  const cardIds = releaseCardIds(release);
  const owned = toOwnedSet(ownedCardIds);
  const ownedMatch = cardIds.some((cardId) => owned.has(cardId));
  const changes = changeEntries(release);
  const classes = [
    "ca-row",
    isCardRelease(release) ? "is-card" : "is-system",
    ownedMatch ? "is-owned" : "",
    compact ? "is-compact" : "",
  ].filter(Boolean).join(" ");

  return (
    <article className={classes} data-release-id={release?.id} data-kind={isCardRelease(release) ? "card" : "system"}>
      <header className="ca-row-head">
        {isCardRelease(release) ? (
          <CardArtRail cardIds={cardIds} />
        ) : (
          <span className="ca-row-icon"><AdjustmentIcon /></span>
        )}
        <div className="ca-row-title">
          <h3>{displayTitle(release, cardIds, { t, tx, cardNameById })}</h3>
          <time dateTime={release?.date}>{formatDate(release?.date)}</time>
        </div>
        {ownedMatch && <span className="ca-owned-mark">{t("已持有")}</span>}
      </header>
      <div className="ca-change-list">
        {changes.map((change, index) => (
          <ChangeLine
            key={`${release?.id || "release"}-${change?.cardId || "system"}-${index}`}
            change={change}
            release={release}
            index={index}
            showCardLabel={changes.length > 1}
          />
        ))}
      </div>
      {release?.note && <p className="ca-row-note">{tx(release.note)}</p>}
      {release?.tags?.length ? (
        <div className="ca-tags" aria-label={t("分类")}>
          {release.tags.map((tag) => <span key={tag}>{tx(tag)}</span>)}
        </div>
      ) : null}
    </article>
  );
}

export function CardAdjustmentList({
  releases = CARD_ADJUSTMENT_RELEASES,
  filter = "all",
  ownedCardIds = null,
  showFilters = false,
  onFilterChange = null,
  compact = false,
  emptyText = "暂无调整记录",
}) {
  const { t, tx } = useI18n();
  const rows = useMemo(() => normalizeCardAdjustments(releases), [releases]);
  const visible = rows.filter((release) => {
    if (filter === "card") return isCardRelease(release);
    if (filter === "system") return !isCardRelease(release);
    return true;
  });
  return (
    <div className={`ca-list-wrap${compact ? " is-compact" : ""}`}>
      {showFilters && (
        <div className="ca-filters" role="tablist" aria-label={t("调整记录筛选")}>
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="gi-chip"
              role="tab"
              aria-selected={filter === item.id}
              aria-pressed={filter === item.id}
              onClick={() => onFilterChange?.(item.id)}
            >
              {t(item.label)}
            </button>
          ))}
        </div>
      )}
      {visible.length ? (
        <div className="ca-list">
          {visible.map((release) => (
            <CardAdjustmentRow
              key={release.id}
              release={release}
              ownedCardIds={ownedCardIds}
              compact={compact}
            />
          ))}
        </div>
      ) : (
        <p className="ca-empty" role="status">{tx(emptyText)}</p>
      )}
    </div>
  );
}

export function CardAdjustmentsPage({
  ownedCardIds = [],
  onBack = null,
  releases = CARD_ADJUSTMENT_RELEASES,
}) {
  const { t } = useI18n();
  const [filter, setFilter] = useState("all");
  const ownedRows = useMemo(() => getOwnedCardAdjustments(releases, ownedCardIds), [ownedCardIds, releases]);
  const ownedCardCount = useMemo(
    () => new Set(ownedRows.flatMap((release) => releaseCardIds(release))).size,
    [ownedRows],
  );
  return (
    <section className="ca-page" aria-labelledby="ca-page-title">
      <header className="ca-page-head">
        <div className="ca-page-heading">
          {onBack && (
            <button type="button" className="gi-btn gi-btn--ghost gi-btn--sm ca-back" onClick={onBack}>
              <ArrowLeft size={16} aria-hidden="true" />
              {t("返回")}
            </button>
          )}
          <span className="gi-eyebrow">{t("BOOK! · 调整记录")}</span>
          <h1 id="ca-page-title" className="gi-title">{t("卡牌调整")}</h1>
          <p>{t("已发布的卡牌与系统数值变更。")}</p>
        </div>
        <div className="ca-page-counts" aria-label={t("调整记录数量")}>
          <span><strong>{ownedCardCount}</strong> {t("张持有卡受影响")}</span>
          <span><strong>{normalizeCardAdjustments(releases).length}</strong> {t("条记录")}</span>
        </div>
      </header>
      <CardAdjustmentList
        releases={releases}
        filter={filter}
        onFilterChange={setFilter}
        showFilters
        ownedCardIds={ownedCardIds}
      />
    </section>
  );
}

export function CardAdjustmentsDialog({
  releases = [],
  onClose = null,
  onOpenPage = null,
}) {
  const { t } = useI18n();
  return (
    <Dialog title={t("与你有关的卡牌调整")} onClose={onClose} className="ca-dialog" wide>
      <div className="ca-dialog-body">
        <CardAdjustmentList
          releases={releases}
          filter="card"
          compact
          emptyText={t("当前没有你持有卡牌的调整")}
        />
        <div className="ca-dialog-actions">
          {onOpenPage && (
            <button type="button" className="gi-btn gi-btn--paper" onClick={onOpenPage}>
              {t("查看完整调整记录")}
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

// Named aliases keep the contract clear for navigation and notice callers.
export const CardAdjustments = CardAdjustmentsPage;
export const CardAdjustmentModal = CardAdjustmentsDialog;
export const CardAdjustmentsModal = CardAdjustmentsDialog;
export const CardAdjustmentsList = CardAdjustmentList;

export default CardAdjustmentsPage;
