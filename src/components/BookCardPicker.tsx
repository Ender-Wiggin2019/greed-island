import React, { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Search, Sparkles } from "lucide-react";
import { SubAffixChip, SubAffixRow } from "./SubAffixUI.tsx";
import { getCatalogCard } from "../domain/cards-catalog.ts";
import { thumbURL } from "../game.js";
import { getRarityTier } from "../utils/rarity.js";
import type { SubAffix, SubAffixDescriptor } from "../domain/types.ts";
import { playClick, playDialClick } from "../utils/sound.js";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import "../styles/book-picker.css";

export interface BookCardPickerItem {
  cardId: string;
  name?: string;
  rank?: string;
  number?: string;
  hasAltArt?: boolean;
  inDeck?: boolean;
  /** Short card footer metadata line */
  meta?: string;
  /** Optional corner pill badge, e.g. "×3", "已剪", "Lv.4" */
  badge?: string;
  badgeTone?: string;
  subAffixes?: Array<SubAffix | SubAffixDescriptor>;
  marked?: boolean;
  disabled?: boolean;
}

export interface BookCardPickerProps {
  items: BookCardPickerItem[];
  selectedId?: string | null;
  onSelect: (cardId: string, el: HTMLElement | null) => void;
  onSelectionHidden?: () => void;
  emptyText?: string;
  selectTone?: "sun" | "coral" | "sea" | "violet";
  disabled?: boolean;
  ariaLabel?: string;
  /** Optional left-page header eyebrow */
  heading?: string;
  /** Cards per page (defaults to 12) */
  pageSize?: number;
  /** Show quick filter toggles for "出战中" and "有副词条" when relevant items exist */
  showQuickFilters?: boolean;
  /** Optional custom right-page inspector content for the currently selected card */
  renderInspector?: (item: ResolvedPickerItem | null) => React.ReactNode;
}

export interface ResolvedPickerItem extends BookCardPickerItem {
  card: { id: string; name: string; rank: string; number: string };
  name: string;
  rawName: string;
  rank: string;
  number: string;
}

const RANK_GROUPS = [
  { id: "all", label: "全部" },
  { id: "high", label: "SS/S/A" },
  { id: "mid", label: "B/C/D" },
  { id: "low", label: "E-H" },
] as const;

type RankGroupId = (typeof RANK_GROUPS)[number]["id"];

function matchesRankGroup(rank: string, group: RankGroupId): boolean {
  if (group === "all") return true;
  const r = String(rank || "").toUpperCase();
  if (group === "high") return r === "SS" || r === "S" || r === "A";
  if (group === "mid") return r === "B" || r === "C" || r === "D";
  return ["E", "F", "G", "H"].includes(r);
}

/**
 * Dedicated Book!-spread paginated card selector.
 * Desktop renders a 2-page binder spread (left: 12-card paginated grid with
 * search/filters; right: card inspector, affix picker & preview).
 * Mobile stacks a compact selected-card strip above the paginated grid.
 */
export default function BookCardPicker({
  items,
  selectedId = null,
  onSelect,
  onSelectionHidden,
  emptyText = "当前没有可选卡牌。",
  selectTone = "sun",
  disabled = false,
  ariaLabel = "选择卡牌",
  heading,
  pageSize = 12,
  showQuickFilters = true,
  renderInspector,
}: BookCardPickerProps) {
  const { t, tx, cardName, cardNameById } = useI18n();
  const [query, setQuery] = useState("");
  const [rankGroup, setRankGroup] = useState<RankGroupId>("all");
  const [onlyDeck, setOnlyDeck] = useState(false);
  const [onlyAffix, setOnlyAffix] = useState(false);
  const [page, setPage] = useState(0);

  const resolved: ResolvedPickerItem[] = useMemo(
    () =>
      items.map((item) => {
        const cat = getCatalogCard(item.cardId);
        const rawName = item.name || cat?.name || item.cardId;
        const localizedName = cardNameById(item.cardId, cardName(rawName));
        return {
          ...item,
          card: cat || {
            id: item.cardId,
            name: localizedName,
            rank: item.rank || "C",
            number: item.number || item.cardId,
          },
          name: localizedName,
          rawName,
          rank: item.rank || cat?.rank || "C",
          number: item.number || cat?.number || item.cardId,
        };
      }),
    [cardName, cardNameById, items],
  );

  const hasDeckTags = useMemo(() => resolved.some((i) => i.inDeck), [resolved]);
  const hasAffixTags = useMemo(() => resolved.some((i) => (i.subAffixes?.length || 0) > 0), [resolved]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return resolved.filter((item) => {
      if (!matchesRankGroup(item.rank, rankGroup)) return false;
      if (onlyDeck && !item.inDeck) return false;
      if (onlyAffix && !(item.subAffixes && item.subAffixes.length > 0)) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.rawName.toLowerCase().includes(q) ||
        item.number.toLowerCase().includes(q) ||
        item.cardId.toLowerCase().includes(q) ||
        item.rank.toLowerCase().includes(q)
      );
    });
  }, [onlyAffix, onlyDeck, query, rankGroup, resolved]);

  const safePageSize = Math.max(4, pageSize);
  const totalPages = Math.max(1, Math.ceil(filtered.length / safePageSize));
  const clampedPage = Math.min(page, totalPages - 1);

  useEffect(() => {
    setPage(0);
  }, [query, rankGroup, onlyDeck, onlyAffix]);

  useEffect(() => {
    if (page !== clampedPage) setPage(clampedPage);
  }, [clampedPage, page]);

  useEffect(() => {
    if (onSelectionHidden && selectedId && !filtered.some((item) => item.cardId === selectedId)) {
      onSelectionHidden();
    }
  }, [filtered, onSelectionHidden, selectedId]);

  const pageItems = useMemo(
    () => filtered.slice(clampedPage * safePageSize, (clampedPage + 1) * safePageSize),
    [clampedPage, filtered, safePageSize],
  );

  const selectedItem = useMemo(
    () => resolved.find((item) => item.cardId === selectedId) ?? null,
    [resolved, selectedId],
  );

  if (resolved.length === 0) {
    return <p className="gi-wmodal-desc gi-bp-empty">{tx(emptyText)}</p>;
  }

  const showTools = resolved.length > 6 || hasDeckTags || hasAffixTags;

  return (
    <div className={`gi-bp tone-${selectTone}`} role="group" aria-label={tx(ariaLabel)}>
      <div className="gi-bp-spread">
        {/* Left Binder Page: Search, Filters, 12-Card Paginated Grid & Page Turner */}
        <section className="gi-bp-left" aria-label={t("卡牌列表")}>
          {heading && <span className="gi-eyebrow gi-bp-heading">{tx(heading)}</span>}
          {showTools && (
            <div className="gi-bp-toolbar">
              {(typeof __GI_TOY_BUILD__ === "undefined" || !__GI_TOY_BUILD__) && (
                <label className="gi-bp-search">
                  <Search size={14} aria-hidden="true" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t("搜索卡名或编号（共 {n} 张）", { n: resolved.length })}
                    aria-label={t("搜索卡牌")}
                  />
                </label>
              )}
              <div className="gi-bp-filters">
                <div className="gi-bp-ranks" role="group" aria-label={t("按稀有度筛选")}>
                  {RANK_GROUPS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className={"gi-bp-pill" + (rankGroup === g.id ? " is-on" : "")}
                      aria-pressed={rankGroup === g.id}
                      onClick={() => {
                        playClick();
                        setRankGroup(g.id);
                      }}
                    >
                      {g.id === "all" ? t(g.label) : g.label}
                    </button>
                  ))}
                </div>
                {showQuickFilters && (hasDeckTags || hasAffixTags) && (
                  <div className="gi-bp-quick">
                    {hasDeckTags && (
                      <button
                        type="button"
                        className={"gi-bp-pill is-accent" + (onlyDeck ? " is-on" : "")}
                        aria-pressed={onlyDeck}
                        onClick={() => {
                          playClick();
                          setOnlyDeck((v) => !v);
                        }}
                      >
                        {t("出战中")}
                      </button>
                    )}
                    {hasAffixTags && (
                      <button
                        type="button"
                        className={"gi-bp-pill is-accent" + (onlyAffix ? " is-on" : "")}
                        aria-pressed={onlyAffix}
                        onClick={() => {
                          playClick();
                          setOnlyAffix((v) => !v);
                        }}
                      >
                        {t("有副词条")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {filtered.length === 0 ? (
            <p className="gi-wmodal-desc gi-bp-empty">{t("没有符合筛选条件的卡牌。")}</p>
          ) : (
            <div className="gi-bp-grid">
              {pageItems.map((item) => {
                const isSelected = selectedId === item.cardId;
                const tier = getRarityTier(item.card);
                const variant = item.hasAltArt ? "alt" : "normal";
                const cls = [
                  "gi-bp-card",
                  tier.key,
                  isSelected ? "is-selected" : "",
                  item.marked ? "is-marked" : "",
                  item.hasAltArt ? "is-alt" : "",
                ]
                  .filter(Boolean)
                  .join(" ");

                return (
                  <button
                    key={item.cardId}
                    type="button"
                    className={cls}
                    disabled={disabled || item.disabled}
                    aria-pressed={isSelected || Boolean(item.marked)}
                    onClick={(e) => {
                      playDialClick();
                      onSelect(item.cardId, e.currentTarget);
                    }}
                  >
                    <span className="gi-bp-art">
                      <img
                        src={thumbURL(item.cardId, variant)}
                        alt={item.name}
                        loading="lazy"
                        decoding="async"
                      />
                      <span className={`gi-bp-rank ${tier.key}`}>{item.rank}</span>
                      {item.badge && (
                        <span className={`gi-bp-badge${item.badgeTone ? ` is-${item.badgeTone}` : ""}`}>
                          {tx(item.badge)}
                        </span>
                      )}
                      {item.inDeck && !item.badge && (
                        <span className="gi-bp-badge is-sea">{t("出战")}</span>
                      )}
                      {(isSelected || item.marked) && (
                        <span className="gi-bp-check" aria-hidden="true">
                          <Check size={12} />
                        </span>
                      )}
                    </span>

                    <span className="gi-bp-body">
                      <strong className="gi-bp-name" title={item.name}>
                        {item.name}
                      </strong>
                      <span className="gi-bp-subline">
                        <span className="gi-bp-no">№ {item.number}</span>
                        {item.meta && <small className="gi-bp-meta">{tx(item.meta)}</small>}
                      </span>
                      {Array.isArray(item.subAffixes) && item.subAffixes.length > 0 && (
                        <span className="gi-bp-subs">
                          {item.subAffixes.slice(0, 2).map((s) => (
                            <SubAffixChip key={s.id} affix={s} size="sm" />
                          ))}
                          {item.subAffixes.length > 2 && (
                            <span className="gi-bp-more">+{item.subAffixes.length - 2}</span>
                          )}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <nav className="gi-bp-pager" aria-label={t("卡页翻页")}>
              <button
                type="button"
                className="gi-bp-pbtn"
                disabled={clampedPage <= 0}
                onClick={() => {
                  playClick();
                  setPage((p) => Math.max(0, p - 1));
                }}
              >
                <ChevronLeft size={15} aria-hidden="true" />
                <span>{t("上一页")}</span>
              </button>
              <span className="gi-bp-pageinfo">
                {t("第 {cur} / {total} 页", { cur: clampedPage + 1, total: totalPages })}
                <small>{t(" · 共 {n} 张", { n: filtered.length })}</small>
              </span>
              <button
                type="button"
                className="gi-bp-pbtn"
                disabled={clampedPage >= totalPages - 1}
                onClick={() => {
                  playClick();
                  setPage((p) => Math.min(totalPages - 1, p + 1));
                }}
              >
                <span>{t("下一页")}</span>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </nav>
          )}
        </section>

        {/* Right Binder Page: Selected Card Preview, Sub-Affixes & Custom Controls */}
        <aside className="gi-bp-right" aria-label={t("已选卡牌详情")}>
          {selectedItem ? (
            <div className="gi-bp-detail">
              <div className="gi-bp-hero">
                <div className={"gi-bp-hero-art" + (selectedItem.hasAltArt ? " is-alt" : "")}>
                  <img
                    src={thumbURL(selectedItem.cardId, selectedItem.hasAltArt ? "alt" : "normal")}
                    alt={selectedItem.name}
                    decoding="async"
                  />
                </div>
                <div className="gi-bp-hero-copy">
                  <div className="gi-bp-hero-tags">
                    <span className={`gi-bp-rank-tag ${getRarityTier(selectedItem.card).key}`}>
                      {selectedItem.rank}
                    </span>
                    <span className="gi-bp-hero-no">№ {selectedItem.number}</span>
                    {selectedItem.hasAltArt && (
                      <span className="gi-bp-alt-pill">
                        <Sparkles size={11} aria-hidden="true" /> {t("全幅异画")}
                      </span>
                    )}
                  </div>
                  <h4 className="gi-bp-hero-title">{selectedItem.name}</h4>
                  {selectedItem.meta && (
                    <p className="gi-bp-hero-meta">{tx(selectedItem.meta)}</p>
                  )}
                </div>
              </div>

              {renderInspector ? (
                <div className="gi-bp-custom">{renderInspector(selectedItem)}</div>
              ) : (
                selectedItem.subAffixes &&
                selectedItem.subAffixes.length > 0 && (
                  <div className="gi-bp-affixes">
                    <span className="gi-eyebrow">{t("当前副词条")}</span>
                    {selectedItem.subAffixes.map((sub) => (
                      <SubAffixRow
                        key={sub.id}
                        affix={sub}
                        mode="info"
                        compact
                        cardId={selectedItem.cardId}
                        cardName={selectedItem.name}
                      />
                    ))}
                  </div>
                )
              )}
            </div>
          ) : (
            <div className="gi-bp-placeholder">
              <p>{t("在左侧卡页点选一张卡牌查看详情")}</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
