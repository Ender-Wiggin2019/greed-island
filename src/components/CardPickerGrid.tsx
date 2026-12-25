import React, { useEffect, useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import CardSearchField from "./CardSearchField.jsx";
import { SubAffixChip } from "./SubAffixUI.tsx";
import { getCatalogCard } from "../domain/cards-catalog.ts";
import { thumbURL } from "../game.js";
import { getRarityTier } from "../utils/rarity.js";
import type { SubAffix, SubAffixDescriptor } from "../domain/types.ts";
import { playDialClick } from "../utils/sound.js";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

export interface CardPickerItem {
  cardId: string;
  name?: string;
  rank?: string;
  number?: string;
  hasAltArt?: boolean;
  /** Short bottom metadata line, e.g. "持有 ×3", "剩余 3/5 粒", "已剪掉" */
  meta?: string;
  /** Optional corner pill badge, e.g. "×3", "已剪", "Lv.4" */
  badge?: string;
  /** Accent style for badge: "coral" | "sun" | "leaf" | "sea" | "violet" */
  badgeTone?: string;
  subAffixes?: Array<SubAffix | SubAffixDescriptor>;
  /** Highlighted / toggled state (e.g. severed cards in 014) */
  marked?: boolean;
  disabled?: boolean;
}

export interface CardPickerGridProps {
  items: CardPickerItem[];
  selectedId?: string | null;
  onSelect: (cardId: string, el: HTMLElement | null) => void;
  /** Single-target rituals must not confirm a selection hidden by a search. */
  onSelectionHidden?: () => void;
  emptyText?: string;
  /** Show search & rank filter bar automatically when item count exceeds this threshold (default 8). */
  searchThreshold?: number;
  /** Optional tone on selected card ("sun" | "coral" | "sea" | "violet") */
  selectTone?: "sun" | "coral" | "sea" | "violet";
  disabled?: boolean;
  compact?: boolean;
  ariaLabel?: string;
}

const RANK_GROUPS = [
  { id: "all", label: "全部" },
  { id: "high", label: "SS/S/A" },
  { id: "mid", label: "B/C/D" },
  { id: "low", label: "E-H" },
] as const;

function matchesRankGroup(rank: string, group: string): boolean {
  if (group === "all") return true;
  const r = String(rank || "").toUpperCase();
  if (group === "high") return r === "SS" || r === "S" || r === "A";
  if (group === "mid") return r === "B" || r === "C" || r === "D";
  return ["E", "F", "G", "H"].includes(r);
}

/**
 * Canonical visual card picker for Book! drawers and rituals (012, 005, 017,
 * 014, 029, 031, 035, 036, 072, 096, 097, 098, 697, and consumables).
 * Always renders real card artwork, zero arbitrary `.slice()` truncation,
 * and shows unified `<SubAffixChip>` tags whenever a card carries sub-affixes.
 */
export default function CardPickerGrid({
  items,
  selectedId = null,
  onSelect,
  onSelectionHidden,
  emptyText = "当前没有可选卡牌。",
  searchThreshold = 8,
  selectTone = "sun",
  disabled = false,
  compact = false,
  ariaLabel = "选择卡牌",
}: CardPickerGridProps) {
  const { t, tx, cardName, cardNameById } = useI18n();
  const [query, setQuery] = useState("");
  const [rankGroup, setRankGroup] = useState<string>("all");

  const resolved = useMemo(
    () =>
      items.map((item) => {
        const cat = getCatalogCard(item.cardId);
        const rawName = item.name || cat?.name || item.cardId;
        const localizedName = cardNameById(item.cardId, cardName(rawName));
        return {
          ...item,
          card: cat || { id: item.cardId, name: localizedName, rank: item.rank || "C", number: item.number || item.cardId },
          name: localizedName,
          rawName,
          rank: item.rank || cat?.rank || "C",
          number: item.number || cat?.number || item.cardId,
        };
      }),
    [cardName, cardNameById, items],
  );

  const showTools = resolved.length > searchThreshold;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return resolved.filter((item) => {
      if (!matchesRankGroup(item.rank, rankGroup)) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.rawName.toLowerCase().includes(q) ||
        item.number.toLowerCase().includes(q) ||
        item.cardId.toLowerCase().includes(q) ||
        item.rank.toLowerCase().includes(q)
      );
    });
  }, [query, rankGroup, resolved]);

  useEffect(() => {
    if (onSelectionHidden && selectedId && !filtered.some((item) => item.cardId === selectedId)) {
      onSelectionHidden();
    }
  }, [filtered, onSelectionHidden, selectedId]);

  if (resolved.length === 0) {
    return <p className="gi-wmodal-desc gi-cpick-empty">{tx(emptyText)}</p>;
  }

  return (
    <div className={`gi-cpick tone-${selectTone}${compact ? " is-compact" : ""}`} role="group" aria-label={tx(ariaLabel)}>
      {showTools && (
        <div className="gi-cpick-tools">
          <label className="gi-cpick-search">
            <Search size={14} aria-hidden="true" />
            <CardSearchField
              entries={resolved.map(({ card }) => ({ card, discovered: true }))}
              value={query}
              onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setQuery(e.target.value)}
              placeholder={t("搜索卡名或编号（共 {n} 张）", { n: resolved.length })}
              aria-label={t("搜索卡牌")}
            />
          </label>
          <div className="gi-cpick-ranks" role="group" aria-label={t("按稀有度筛选")}>
            {RANK_GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                className={"gi-cpick-rbtn" + (rankGroup === g.id ? " is-on" : "")}
                aria-pressed={rankGroup === g.id}
                onClick={() => setRankGroup(g.id)}
              >
                {g.id === "all" ? t(g.label) : g.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <p className="gi-wmodal-desc gi-cpick-empty">{t("没有符合筛选条件的卡牌。")}</p>
      ) : (
        <div className="gi-cpick-grid">
          {filtered.map((item) => {
            const isSelected = selectedId === item.cardId;
            const tier = getRarityTier(item.card);
            const variant = item.hasAltArt ? "alt" : "normal";
            const cls = [
              "gi-cpick-card",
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
                <span className="gi-cpick-art">
                  <img
                    src={thumbURL(item.cardId, variant)}
                    alt={item.name}
                    loading="lazy"
                    decoding="async"
                  />
                  <span className={`gi-cpick-rank ${tier.key}`}>{item.rank}</span>
                  {item.badge && (
                    <span className={`gi-cpick-badge${item.badgeTone ? ` is-${item.badgeTone}` : ""}`}>
                      {tx(item.badge)}
                    </span>
                  )}
                  {(isSelected || item.marked) && (
                    <span className="gi-cpick-check" aria-hidden="true">
                      <Check size={13} />
                    </span>
                  )}
                </span>

                <span className="gi-cpick-body">
                  <strong className="gi-cpick-name" title={item.name}>
                    {item.name}
                  </strong>
                  <span className="gi-cpick-no">№ {item.number}</span>
                  {item.meta && <small className="gi-cpick-meta">{tx(item.meta)}</small>}
                  {Array.isArray(item.subAffixes) && item.subAffixes.length > 0 && (
                    <span className="gi-cpick-subs">
                      {item.subAffixes.slice(0, 2).map((s) => (
                        <SubAffixChip key={s.id} affix={s} size="sm" />
                      ))}
                      {item.subAffixes.length > 2 && (
                        <span className="gi-cpick-more">+{item.subAffixes.length - 2}</span>
                      )}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
