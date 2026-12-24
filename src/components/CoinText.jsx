import { CardKeywords } from "./CardKeywords";
import React from "react";
import { useI18n } from "../i18n/react.jsx";
import { Coins } from "./Coin";

/* Engine / server strings carry coin amounts as plain text ("钱包每 20 金币",
 * "+10 金币", localized "20 コイン" / "20 Coins", or legacy "150 J"). <CoinText>
 * translates runtime text and renders every amount as coin + number so the
 * player only ever sees the one currency glyph. */
export const COIN_AMOUNT_RE = /([+＋]?)(\d[\d,]*)\s?(?:金币|コイン|[Cc]oins?(?![A-Za-z])|J(?![A-Za-z]))/g;

/** Split `text` into plain strings and { sign, value } coin amounts. */
export function splitCoinText(text) {
  const src = String(text ?? "");
  const parts = [];
  let last = 0;
  COIN_AMOUNT_RE.lastIndex = 0;
  let m;
  while ((m = COIN_AMOUNT_RE.exec(src))) {
    if (m.index > last) parts.push(src.slice(last, m.index));
    parts.push({ sign: m[1] ? "+" : "", value: Number(m[2].replace(/,/g, "")) || 0 });
    last = m.index + m[0].length;
  }
  if (last < src.length) parts.push(src.slice(last));
  return parts;
}

export function CoinText({
  text,
  size = "xs",
  className = "",
  keywords = false,
  flavorCardId = undefined,
  pipeline = null,
  showBuffDetails = true,
}) {
  const { tx } = useI18n();
  const parts = splitCoinText(tx(text));
  const nodes = parts.map((p, i) =>
    typeof p !== "string" ? <Coins key={i} value={p.value} sign={p.sign} size={size} />
      : keywords ? (
        <CardKeywords
          key={i}
          text={p}
          flavorCardId={flavorCardId}
          pipeline={pipeline}
          showBuffDetails={showBuffDetails}
        />
      ) : p,
  );
  return className ? <span className={className}>{nodes}</span> : <>{nodes}</>;
}

export default CoinText;
