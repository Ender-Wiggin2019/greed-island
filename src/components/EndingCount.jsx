import React, { useEffect, useMemo, useState } from "react";
import { useI18n } from "../i18n/react.jsx";
import { advanceCountTime, endingCountAt, endingFanIds } from "../utils/ending-count";
import { playEndingCount } from "../utils/sound";
import { IslandCollectionRing, IslandStarDial } from "./IslandGlyphs";
import CardFace from "./CardFace";

const Dial = React.memo(IslandStarDial);
const CollectionFan = React.memo(function CollectionFan({ fan, beat, altCardIds }) {
  return (
    <div className="end-count-fan" aria-hidden="true">
      {fan.map((card, i) => {
        const angle = (i % 2 ? 1 : -1) * (Math.floor(i / 2) + .5) * 360 / fan.length;
        return (
          <div className="end-count-spoke" key={card.id} style={{ transform: `rotate(${angle}deg)` }}>
            <div className="end-count-card" data-dealt={i < beat} data-card={card.id}>
              <CardFace card={card} variant={altCardIds.has(card.id) ? "alt" : "normal"} compact lite thumbnail />
            </div>
          </div>
        );
      })}
    </div>
  );
});

// Animation state belongs only to this screen. Finishing or skipping it
// never claims a card, writes the save, or advances the true ending.
export default function EndingCount({ name, cards, discovered, altCardIds, total, onDone }) {
  const { t } = useI18n();
  const [{ count, beat }, setFrame] = useState(() => endingCountAt(0));
  const fan = useMemo(() => {
    const byId = new Map(cards.map(card => [card.id, card]));
    return endingFanIds(discovered).map(id => byId.get(id)).filter(Boolean);
  }, [cards, discovered]);

  useEffect(() => {
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let frame, previous, elapsed = 0, lastCount = 0, lastBeat = -1;
    function tick(now) {
      // Returning from a hidden tab should not swallow the final four beats.
      if (!document.hidden && previous != null) elapsed = advanceCountTime(elapsed, now - previous);
      previous = now;
      const next = endingCountAt(elapsed);
      if (next.done || motion?.matches) {
        onDone();
        return;
      }
      if (!document.hidden && next.beat !== lastBeat) {
        lastBeat = next.beat;
        playEndingCount(next.beat);
        if (next.count === total) navigator.vibrate?.(35);
      }
      if (next.count !== lastCount) {
        lastCount = next.count;
        setFrame(next);
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [total, onDone]);

  return (
    <section className="end-count" data-complete={count === total}
      role="progressbar" aria-label={t("图鉴收录")} aria-valuenow={count} aria-valuemin={0} aria-valuemax={total}>
      <CollectionFan fan={fan} beat={beat} altCardIds={altCardIds} />
      <div className="end-count-dial" aria-hidden="true">
        <Dial className="end-crest" />
        <IslandCollectionRing count={count} total={total} />
        <div className="end-count-type">
          <span className="end-overline">BOOK!</span>
          <b>{count}</b>
          <span className="end-count-label">{count === total ? t("全卡收集") : t("共 {total} 张", { total })}</span>
        </div>
      </div>
      <strong>{t("{name}的卡册", { name })}</strong>
    </section>
  );
}
