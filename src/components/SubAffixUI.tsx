import React, { useEffect, useRef, useState } from "react";
import { Check, Info, X } from "lucide-react";
import { AffixGlyphV4 } from "./IslandGlyphs.jsx";
import {
  SUB_AFFIX_RANKS,
  describeSubAffix,
} from "../domain/sub-affixes.ts";
import type { SubAffix, SubAffixDescriptor, SubAffixId, SubAffixRank } from "../domain/types.ts";
import { acquireScrollLock } from "../utils/scroll-lock.js";
import { playAffixPeek, playClick } from "../utils/sound.js";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

/* ============================================================================
 * UNIFIED v6 SUB-AFFIX UI — Single source of truth for all 7 scarce A/S/SS
 * auxiliary sub-affixes across CardDetail, Book! CardInspector, Opening,
 * WidgetDrawerModal (012 Golden Dictionary / 005 / 072 / 033), and Genie.
 *
 * Exports:
 *   <SubAffixChip />   compact badge (card thumbnails, transfer preview, summary)
 *   <SubAffixRow />    full Island Pop interactive row (select / equip / info)
 *   <SubAffixCodex />  Top-Layer <dialog> detail card with real A/S/SS ladder
 * ============================================================================ */

const SUB_AFFIX_LORE: Readonly<Record<SubAffixId, string>> = Object.freeze({
  expand: "指定口袋的格数是死的——除非它学会挤进书页的夹缝。",
  amplify: "把「发」的念气再凝厚一分，原本的效应便跟着水涨船高。",
  haste: "在贪婪之岛上，快人一步就能多抢一轮先机。",
  capacity: "多留几格余地，醒来时收获也多沉一分。",
  insight: "比司吉常说：同样的修行，开窍之后事半功倍。",
  wander: "每一步落脚，都会把下一场岛屿奇遇拉得更近。",
  fortune: "多利亚斯老赌客的口头禅：好运总是成双而来。",
});

function toDescriptor(input: SubAffix | SubAffixDescriptor | null | undefined): SubAffixDescriptor | null {
  if (!input || !input.id) return null;
  if ("short" in input && "detail" in input && "name" in input && "text" in input) {
    return input as SubAffixDescriptor;
  }
  return describeSubAffix(input as SubAffix);
}

export interface SubAffixChipProps {
  affix: SubAffix | SubAffixDescriptor;
  size?: "sm" | "md";
  showText?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  className?: string;
}

export function SubAffixChip({
  affix,
  size = "sm",
  showText = false,
  onClick,
  className = "",
}: SubAffixChipProps) {
  const { tx } = useI18n();
  const desc = toDescriptor(affix);
  if (!desc) return null;
  const cls = [
    "gi-subchip",
    `rank-${desc.rank}`,
    `is-${size}`,
    onClick ? "is-clickable" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const inner = (
    <>
      <span className={"gi-subchip-rank" + (desc.rank === "SS" ? " is-double" : "")}>{desc.rank}</span>
      <span className="gi-subchip-glyph" aria-hidden="true">
        <AffixGlyphV4 id={desc.id} size={size === "sm" ? 12 : 14} />
      </span>
      <b className="gi-subchip-name">{tx(desc.name)}</b>
      {showText && <span className="gi-subchip-text">{tx(desc.text)}</span>}
    </>
  );

  if (onClick) {
    return (
      <button type="button" className={cls} title={tx(desc.detail)} onClick={onClick}>
        {inner}
      </button>
    );
  }
  return (
    <span className={cls} title={tx(desc.detail)}>
      {inner}
    </span>
  );
}

export interface SubAffixCodexProps {
  affix: SubAffix | SubAffixDescriptor | null;
  cardId?: string;
  cardName?: string;
  equipped?: boolean;
  canToggle?: boolean;
  onToggle?: () => void;
  onClose: () => void;
}

export function SubAffixCodex({
  affix,
  cardId,
  cardName: cardNameProp,
  equipped = false,
  canToggle = false,
  onToggle,
  onClose,
}: SubAffixCodexProps) {
  const { t, tx, lang, cardName: translateCard } = useI18n();
  const desc = cardId ? describeSubAffix(affix, cardId) : toDescriptor(affix);
  const ref = useRef<HTMLDialogElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!desc) return;
    playAffixPeek(desc.rank);
    const el = ref.current;
    if (el && !el.open) el.showModal();
    const release = acquireScrollLock();
    return () => {
      if (el?.open) el.close();
      release();
    };
  }, [desc?.id, desc?.rank]);

  if (!desc) return null;
  const ladder = SUB_AFFIX_RANKS.map((rank) => ({
    rank,
    detail: tx(describeSubAffix({ id: desc.id, rank }, cardId)?.detail ?? ""),
    here: rank === desc.rank,
  }));
  const displayName = tx(desc.name);
  const lore = t(SUB_AFFIX_LORE[desc.id]);

  return (
    <dialog
      ref={ref}
      className={`gi-subcodex-dialog rank-${desc.rank}`}
      aria-label={t("副词条图鉴 · {name} {rank}", { name: displayName, rank: desc.rank })}
      onCancel={(e) => {
        e.preventDefault();
        closeRef.current?.();
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === ref.current) {
          playClick();
          closeRef.current?.();
        }
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className={`gi-subcodex-card rank-${desc.rank}`}>
        <button
          type="button"
          className="gi-subcodex-close"
          aria-label={t("关闭")}
          onClick={() => {
            playClick();
            onClose();
          }}
        >
          <X size={18} />
        </button>

        <header className="gi-subcodex-head">
          <span className={`gi-subcodex-medal rank-${desc.rank}`} aria-hidden="true">
            <AffixGlyphV4 id={desc.id} size={26} />
            <b className={desc.rank === "SS" ? "is-double" : ""}>{desc.rank}</b>
          </span>
          <div className="gi-subcodex-title">
            <span className="gi-subcodex-kicker">
              {cardNameProp
                ? t("稀缺副词条 · {card}", { card: translateCard(cardNameProp) })
                : t("稀缺副词条")}
            </span>
            <h3>
              {displayName}
              <em>{t("{rank} 阶", { rank: desc.rank })}</em>
            </h3>
            <p className="gi-subcodex-summary">{tx(desc.detail)}</p>
          </div>
        </header>

        <section className="gi-subcodex-sec">
          <h4>{t("品阶对照（A / S / SS）")}</h4>
          <ol className="gi-subcodex-ladder">
            {ladder.map((row) => (
              <li key={row.rank} className={`rank-${row.rank}${row.here ? " is-here" : ""}`}>
                <b className={row.rank === "SS" ? "is-double" : ""}>{row.rank}</b>
                <span>{row.detail}</span>
                {row.here && <em className="gi-subcodex-here">{t("当前")}</em>}
              </li>
            ))}
          </ol>
        </section>

        <p className="gi-subcodex-lore">{lang === "ja" ? `「${lore}」` : `“${lore}”`}</p>

        {canToggle && onToggle && (
          <footer className="gi-subcodex-foot">
            <button
              type="button"
              className={"gi-btn gi-btn--sm" + (equipped ? " gi-btn--paper" : "")}
              onClick={() => {
                playClick();
                onToggle();
                onClose();
              }}
            >
              {equipped ? t("卸下此副词条") : t("装备此副词条")}
            </button>
          </footer>
        )}
      </div>
    </dialog>
  );
}

export interface SubAffixRowProps {
  affix: SubAffix | SubAffixDescriptor;
  mode?: "select" | "equip" | "info";
  selected?: boolean;
  equipped?: boolean;
  canToggle?: boolean;
  disabled?: boolean;
  compact?: boolean;
  status?: "new" | "upgraded" | "duplicate" | null;
  previousRank?: SubAffixRank | null;
  cardId?: string;
  cardName?: string;
  onSelect?: (desc: SubAffixDescriptor) => void;
  onToggle?: (desc: SubAffixDescriptor) => void;
  className?: string;
}

export function SubAffixRow({
  affix,
  mode = "info",
  selected = false,
  equipped = false,
  canToggle = false,
  disabled = false,
  compact = false,
  status = null,
  previousRank = null,
  cardId,
  cardName,
  onSelect,
  onToggle,
  className = "",
}: SubAffixRowProps) {
  const { t, tx } = useI18n();
  const [codexOpen, setCodexOpen] = useState(false);
  const desc = cardId ? describeSubAffix(affix, cardId) : toDescriptor(affix);
  if (!desc) return null;
  const displayName = tx(desc.name);
  const displayText = tx(desc.text);

  const cls = [
    "gi-subrow",
    `rank-${desc.rank}`,
    `mode-${mode}`,
    compact ? "is-compact" : "",
    selected ? "is-selected" : "",
    equipped ? "is-equipped" : "",
    mode === "equip" && !equipped ? "is-idle" : "",
    disabled ? "is-disabled" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  function handleMainClick(e: React.MouseEvent) {
    e.stopPropagation();
    if (disabled) return;
    if (mode === "select" && onSelect) {
      playClick();
      onSelect(desc!);
      return;
    }
    setCodexOpen(true);
  }

  return (
    <>
      <div
        className={cls}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-pressed={mode === "select" ? selected : undefined}
        aria-label={t("{name} {rank} 阶：{text}", { name: displayName, rank: desc.rank, text: displayText })}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={handleMainClick}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            if (mode === "select" && onSelect) {
              playClick();
              onSelect(desc);
            } else {
              setCodexOpen(true);
            }
          }
        }}
      >
        <span className="gi-subrow-rank" aria-hidden="true">
          <b className={desc.rank === "SS" ? "is-double" : ""}>{desc.rank}</b>
        </span>
        <span className="gi-subrow-glyph" aria-hidden="true">
          <AffixGlyphV4 id={desc.id} size={compact ? 15 : 17} />
        </span>
        <span className="gi-subrow-copy">
          <strong className="gi-subrow-name">{displayName}</strong>
          <span className="gi-subrow-text">{displayText}</span>
        </span>

        {status === "new" && <em className="gi-subrow-tag is-new">{t("新觉醒")}</em>}
        {status === "upgraded" && (
          <em className="gi-subrow-tag is-up">
            {previousRank ? `${previousRank}→${desc.rank}` : t("升阶")}
          </em>
        )}
        {status === "duplicate" && <em className="gi-subrow-tag is-dup">{t("已有")}</em>}

        {mode === "equip" && canToggle && onToggle ? (
          <button
            type="button"
            className={"gi-subrow-socket" + (equipped ? " is-on" : "")}
            disabled={disabled}
            aria-pressed={equipped}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (!disabled) onToggle(desc);
            }}
          >
            {equipped && <Check size={12} aria-hidden="true" />}
            <span>{equipped ? t("装备中") : t("装备")}</span>
          </button>
        ) : mode === "select" ? (
          <span className="gi-subrow-right">
            <button
              type="button"
              className="gi-subrow-info"
              aria-label={t("查看「{name}」品阶详情", { name: displayName })}
              title={t("查看品阶详情")}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setCodexOpen(true);
              }}
            >
              <Info size={14} />
            </button>
            <span className={"gi-subrow-check" + (selected ? " is-on" : "")} aria-hidden="true">
              {selected ? <Check size={13} /> : null}
            </span>
          </span>
        ) : (
          <span className="gi-subrow-info-icon" aria-hidden="true">
            <Info size={14} />
          </span>
        )}
      </div>

      {codexOpen && (
        <SubAffixCodex
          affix={desc}
          cardId={cardId}
          cardName={cardName}
          equipped={equipped}
          canToggle={mode === "equip" && canToggle && Boolean(onToggle)}
          onToggle={onToggle ? () => onToggle(desc) : undefined}
          onClose={() => setCodexOpen(false)}
        />
      )}
    </>
  );
}
