import React, { useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import "../styles/card-stories.css";

export default function CardStoryNotes({ cardId, progress, fallback = null, onVisitSeries }) {
  const groups = progress.filter((group) => Object.hasOwn(group.members, cardId));
  const [selectedId, setSelectedId] = useState(null);
  const selected = groups.find((group) => group.id === selectedId) || groups[0];

  if (!selected) return fallback ? <p className="card-story-caption">{fallback}</p> : null;

  return (
    <div className="card-story-notes">
      <div className="card-story-tags" aria-label="所属收藏系列">
        {groups.map((group) => {
          const complete = group.owned === group.total;
          const label = (
            <>
              {complete && <Check size={13} aria-label="已集齐" />}
              {group.name} <small>({group.owned}/{group.total})</small>
            </>
          );
          return groups.length === 1 ? (
            <span className="story-tag" key={group.id}>{label}</span>
          ) : (
            <button
              className="story-tag"
              key={group.id}
              type="button"
              aria-pressed={group.id === selected.id}
              onClick={() => setSelectedId(group.id)}
            >{label}</button>
          );
        })}
        {onVisitSeries && (
          <a className="story-pass-link" href={`#license/series/${selected.id}`} onClick={onVisitSeries}>
            查看通行证 <ChevronRight size={13} />
          </a>
        )}
      </div>
      <p className="card-story-caption" aria-live="polite">{selected.members[cardId]}</p>
    </div>
  );
}
