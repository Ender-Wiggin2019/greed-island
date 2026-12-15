import React, { useState } from "react";
import { Check, ChevronRight, Sparkles } from "lucide-react";
import StoryIcon from "./StoryIcon";
import { getStoryTheme } from "../utils/story-themes";
import { playAffixSelect, playClick } from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";
import "../styles/card-stories.css";

export default function CardStoryNotes({
  cardId,
  progress = [],
  fallback = null,
  onVisitSeries,
  context = "detail",
}) {
  const { t, tx } = useI18n();
  const groups = (progress || []).filter((group) => Object.hasOwn(group.members, cardId));
  const [selectedId, setSelectedId] = useState(null);
  const selected = groups.find((group) => group.id === selectedId) || groups[0];

  if (!selected) {
    return fallback ? (
      <div className={`card-story-fallback is-${context}`}>
        <p className="card-story-caption">{tx(fallback)}</p>
      </div>
    ) : null;
  }

  const activeTheme = getStoryTheme(selected.id);
  const activeComplete = selected.total > 0 && selected.owned >= selected.total;
  const activePct = selected.total > 0 ? Math.min(100, Math.round((selected.owned / selected.total) * 100)) : 0;

  return (
    <div
      className={`card-story-notes is-${context}${activeComplete ? " has-complete-active" : ""}`}
      style={{
        "--tag-accent": activeTheme.accent,
        "--tag-accent-2": activeTheme.accent2,
      }}
    >
      {context === "detail" && (
        <div className="card-story-eyebrow">
          <span className="card-story-eyebrow-title">
            <Sparkles size={12} aria-hidden="true" />
            {t("所属系列")}
          </span>
          {groups.length > 1 && <span className="card-story-eyebrow-hint">{t("共 {n} 组 · 点选切换", { n: groups.length })}</span>}
        </div>
      )}

      {groups.length > 1 && (
      <div className="card-story-tags" role="group" aria-label={t("所属收藏系列")}>
        {groups.map((group) => {
          const theme = getStoryTheme(group.id);
          const complete = group.total > 0 && group.owned >= group.total;
          const isCanon = theme.category === "canon";
          const isSelected = group.id === selected.id;
          const pct = group.total > 0 ? Math.min(100, Math.round((group.owned / group.total) * 100)) : 0;
          const classes = [
            "story-tag",
            isCanon ? "is-canon" : "is-lore",
            complete ? "is-complete" : group.owned > 0 ? "is-partial" : "is-empty",
            isSelected ? "is-active" : "is-inactive",
          ].join(" ");
          const style = {
            "--tag-accent": theme.accent,
            "--tag-accent-2": theme.accent2,
            "--tag-pct": `${pct}%`,
          };
          const content = (
            <>
              <span className="story-tag-emblem" aria-hidden="true">
                {complete ? <Check size={11} strokeWidth={3} /> : <StoryIcon name={theme.icon} size={11} />}
              </span>
              <span className="story-tag-name">
                {isCanon && <i className="story-tag-diamond" aria-hidden="true" />}
                {tx(group.name)}
              </span>
              <small className="story-tag-count" aria-label={complete ? t("已集齐") : undefined}>
                {group.owned}/{group.total}
              </small>
              <span className="story-tag-meter" aria-hidden="true">
                <i />
              </span>
            </>
          );

          return groups.length === 1 ? (
            <span className={classes} style={style} key={group.id}>
              {content}
            </span>
          ) : (
            <button
              className={classes}
              style={style}
              key={group.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                if (group.id !== selected.id) {
                  playAffixSelect(complete);
                  setSelectedId(group.id);
                }
              }}
            >
              {content}
            </button>
          );
        })}
      </div>
      )}

      <div
        key={selected.id}
        className={
          "card-story-chronicle" +
          (activeTheme.category === "canon" ? " is-canon" : " is-lore") +
          (activeComplete ? " is-complete" : "")
        }
      >
        <div className="card-story-chronicle-head">
          <div className="card-story-chronicle-meta">
            <span className="story-chronicle-kind">
              <StoryIcon name={activeTheme.icon} size={12} />
              {tx(selected.name)}
            </span>
            {activeComplete ? (
              <span className="story-chronicle-status is-complete">
                <Check size={11} strokeWidth={3} aria-hidden="true" />
                {t("系列已集齐")}
              </span>
            ) : (
              <span className="story-chronicle-progress">
                <i className="story-mini-track" aria-hidden="true">
                  <em style={{ width: `${activePct}%` }} />
                </i>
                <b>
                  {selected.owned}/{selected.total}
                </b>
              </span>
            )}
          </div>

          {onVisitSeries && (
            <a
              className="story-pass-link"
              href={`#license/series/${selected.id}`}
              onClick={() => {
                playClick();
                onVisitSeries?.();
              }}
            >
              <span>{t("查看系列")}</span>
              <ChevronRight size={12} aria-hidden="true" />
            </a>
          )}
        </div>

        <p className="card-story-caption" aria-live="polite">
          {tx(selected.members[cardId])}
        </p>
      </div>
    </div>
  );
}
