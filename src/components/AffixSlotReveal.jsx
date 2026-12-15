/* ============================================================================
 * AFFIX SLOT REVEAL — the opening stage's 词条 broadcast.
 *
 * Lines land one at a time. The exclusive line (the card's own seal) stamps
 * straight in; every rolled line first spins like a slot reel: names and rank
 * blocks flick past, slowing down, and higher ranks spin longer. S / SS lines
 * get an omen glow before they stop. The parent adds the stage-wide effects
 * (particles, flash, shake) from `onLand`.
 *
 * Props
 *   lines      getPullAffixLines() result
 *   rate       opening speed (1 | 2 | 4): every timer is divided by it
 *   skip       true: land everything now (tap-to-skip)
 *   playKey    changes restart the sequence
 *   onLand(i, line, rowEl)   one line stopped
 *   onDone()                 every line is down
 * ========================================================================== */
import React, { useEffect, useRef, useState } from "react";
import { AffixLine } from "./AffixLine";
import { AffixGlyphV4 } from "./IslandGlyphs";
import { AFFIX_RANK_ORDER, UNIVERSAL_AFFIX_LIST } from "../book-engine";
import { playAffixLine, playAffixOmen, playDiceRollTick } from "../utils/sound";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

const SPIN_MS = { D: 560, B: 760, A: 1020, S: 1560, SS: 2200 };
const AFTER_MS = { D: 200, B: 260, A: 380, S: 560, SS: 760 };
const OMEN_AT = { A: 0.7, S: 0.5, SS: 0.38 }; // fraction of the spin where the glow starts
const FIRST_TICK_MS = 46;
const TICK_GROWTH = 1.13;

function reelFace(finalRank, omen) {
  const def = UNIVERSAL_AFFIX_LIST[Math.floor(Math.random() * UNIVERSAL_AFFIX_LIST.length)];
  // Low ranks mostly; during the omen the block teases the real rank.
  const ranks = omen ? [finalRank, "B", finalRank, "A", finalRank] : ["D", "D", "B", "B", "A", "S"];
  return { id: def?.id || "expand", name: def?.name || "", rank: ranks[Math.floor(Math.random() * ranks.length)] };
}

/** Tick times (ms from spin start), easing out until they reach the spin length. */
function tickPlan(total) {
  const out = [];
  let t = 0;
  let gap = FIRST_TICK_MS;
  while (t + gap < total) {
    t += gap;
    out.push(t);
    gap *= TICK_GROWTH;
  }
  return out;
}

export default function AffixSlotReveal({ lines = [], rate = 1, skip = false, playKey = "", onLand, onDone }) {
  const { tx } = useI18n();
  const [landed, setLanded] = useState(0);
  const [spin, setSpin] = useState(null); // { index, face, tick, omen }
  const rowRefs = useRef([]);
  const cbRef = useRef({ onLand, onDone });
  cbRef.current = { onLand, onDone };
  const doneRef = useRef(false);
  const keyRef = useRef(null);

  useEffect(() => {
    if (keyRef.current !== playKey) {
      keyRef.current = playKey;
      doneRef.current = false;
    }
    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      cbRef.current.onDone?.();
    };
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (skip || reduced || lines.length === 0) {
      setSpin(null);
      setLanded(lines.length);
      finish();
      return undefined;
    }

    setLanded(0);
    setSpin(null);
    const r = Math.max(1, Number(rate) || 1);
    const timers = [];
    const at = (fn, ms) => timers.push(setTimeout(fn, ms / r));
    let t = 160;

    lines.forEach((line, i) => {
      const rank = AFFIX_RANK_ORDER.includes(line.rank) ? line.rank : "D";
      const land = () => {
        setSpin(null);
        setLanded(i + 1);
        playAffixLine(rank, { exclusive: line.kind === "exclusive", index: i });
        cbRef.current.onLand?.(i, line, rowRefs.current[i] || null);
      };

      if (line.kind === "exclusive") {
        at(land, t);
        t += 420;
        return;
      }

      const spinMs = SPIN_MS[rank] || SPIN_MS.D;
      const omenFrom = OMEN_AT[rank] ? spinMs * OMEN_AT[rank] : Infinity;
      const ticks = tickPlan(spinMs);
      at(() => setSpin({ index: i, face: reelFace(rank, false), tick: 0, omen: false }), t);
      ticks.forEach((offset, k) => {
        at(() => {
          const omen = offset >= omenFrom;
          setSpin({ index: i, face: reelFace(rank, omen), tick: k + 1, omen });
          playDiceRollTick(k, ticks.length);
        }, t + offset);
      });
      if (Number.isFinite(omenFrom)) at(() => playAffixOmen(rank), t + omenFrom);
      at(land, t + spinMs);
      t += spinMs + (AFTER_MS[rank] || AFTER_MS.D);
    });
    at(finish, t);
    return () => timers.forEach(clearTimeout);
    // playKey restarts the sequence deliberately; rate is read at start.
  }, [playKey, skip, lines.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="as-list" role="list">
      {lines.map((line, i) => {
        const rank = line.rank || "D";
        const ref = (el) => {
          rowRefs.current[i] = el;
        };
        if (i < landed) {
          return (
            <div key={line.id + i} ref={ref} role="listitem" className={`as-row is-landed rank-${rank}`}>
              <AffixLine affix={line} status={line.status} />
            </div>
          );
        }
        const spinning = spin?.index === i;
        const face = spinning ? spin.face : null;
        return (
          <div
            key={line.id + i}
            ref={ref}
            role="listitem"
            aria-hidden="true"
            className={[
              "as-row",
              spinning ? "is-spinning" : "is-waiting",
              spinning && spin.omen ? `is-omen omen-${rank}` : "",
            ].filter(Boolean).join(" ")}
          >
            <span className={`as-reel rank-${face?.rank || "D"}`}>
              <span className="as-reel-rank">
                <b key={spinning ? spin.tick : "w"}>{face ? face.rank : "?"}</b>
              </span>
              {face && (
                <span className="as-reel-glyph" key={"g" + spin.tick}>
                  <AffixGlyphV4 id={face.id} size={18} />
                </span>
              )}
              <span className="as-reel-name">
                {face ? <span key={"n" + spin.tick}>{tx(face.name)}</span> : null}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
