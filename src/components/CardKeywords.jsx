import React, { useState } from "react";
import { createPortal } from "react-dom";
import Dialog from "./Dialog";
import { splitCardKeywords } from "../utils/card-keywords.js";
import {
  buffRelationLabel,
  cardDisplayName,
  getCardBuffRelations,
} from "../utils/card-buff-relations.js";
import { useI18n } from "../i18n/react.jsx";
import "../styles/card-keywords.css";

/**
 * Compact read-only relationship ledger shared by card print, inspector, and
 * affix codex. `pipeline` is optional: without it the card's authored rule is
 * still explained; with it the currently resolved links and chain are shown.
 */
export function BuffRelationList({ cardId, pipeline = null, compact = false, inline = false }) {
  const { t, tx } = useI18n();
  const id = String(cardId ?? "");
  const relations = getCardBuffRelations(id, pipeline);
  const Row = inline ? "span" : "li";
  const List = inline ? "span" : "ul";
  const rowA11y = inline ? { role: "listitem" } : {};
  const rows = [];
  if (relations.rule) {
    rows.push(
      <Row key="rule" className="gi-buff-rule" {...rowA11y}>
        <b>{tx(relations.rule.title)}</b>
        <span>{tx(relations.rule.detail)}</span>
      </Row>,
    );
  }
  for (const link of relations.incoming) {
    rows.push(
      <Row key={`in:${link.fromCardId}:${link.toCardId}:${link.label}`} {...rowA11y}>
        <b>{t("受谁增益")}</b>
        <span>{tx(buffRelationLabel(link, "incoming", pipeline))}</span>
        {!relations.receivesNumericBuff && <em>{t("目标效果固定，不受数值增幅影响")}</em>}
      </Row>,
    );
  }
  for (const link of relations.outgoing) {
    const targetName = cardDisplayName(link.toCardId);
    const targetCanScale = getCardBuffRelations(link.toCardId, pipeline).receivesNumericBuff;
    rows.push(
      <Row key={`out:${link.fromCardId}:${link.toCardId}:${link.label}`} {...rowA11y}>
        <b>{t("增益了谁")}</b>
        <span>{tx(buffRelationLabel(link, "outgoing", pipeline))}</span>
        {!targetCanScale && <em>{t("{name} 的效果固定，不吃数值增幅", { name: targetName })}</em>}
      </Row>,
    );
  }
  for (const chain of relations.chains) {
    rows.push(
      <Row key={`chain:${chain.cards.join(">")}`} className="gi-buff-chain" {...rowA11y}>
        <b>{t("链式路径")}</b>
        <span>{chain.cards.map((id2) => cardDisplayName(id2)).join(" → ")}</span>
        <em>{t("按从左到右逐跳结算，后一步吃到的是前一步的实际增益")}</em>
      </Row>,
    );
  }
  if (rows.length === 0) {
    rows.push(
      <Row key="none" className="gi-buff-empty" {...rowA11y}>
        {t("当前没有可显示的卡位增益关系")}
      </Row>,
    );
  }
  return (
    <List
      className={`gi-buff-relations${compact ? " is-compact" : ""}${inline ? " is-inline" : ""}`}
      role={inline ? "list" : undefined}
    >
      {rows}
    </List>
  );
}

function BuffDisclosure({ cardId, pipeline }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const relations = getCardBuffRelations(cardId, pipeline);
  if (!relations.rule && relations.incoming.length === 0 && relations.outgoing.length === 0) return null;
  return (
    <span className="gi-buff-disclosure">
      <button
        type="button"
        className="gi-buff-disclosure-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen((value) => !value);
        }}
      >
        {open ? t("收起增益详情") : t("查看增益详情")}
      </button>
      {open && createPortal(
        <Dialog title={cardDisplayName(cardId) + " · " + t("增益详情")} onClose={() => setOpen(false)}>
          <BuffRelationList cardId={cardId} pipeline={pipeline} />
        </Dialog>, document.body,
      )}
    </span>
  );
}

export function CardKeywords({ text, flavorCardId = undefined, pipeline = null, showBuffDetails = true }) {
  const { tx } = useI18n();
  const parts = splitCardKeywords(text, flavorCardId);
  return (
    <>
      {parts.map((part, i) => typeof part === "string"
        ? part
        : (
          <mark
            key={i}
            className="gi-keyword"
            data-kind={part.kind}
            title={part.tip ? tx(part.tip) : undefined}
          >
            {part.text}
          </mark>
        ))}
      {showBuffDetails && flavorCardId && <BuffDisclosure cardId={flavorCardId} pipeline={pipeline} />}
    </>
  );
}

export function CardAttribute({ tag, label }) {
  return <span className="gi-card-attribute" data-kind={tag.id}>{label}</span>;
}
