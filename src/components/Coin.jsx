import React from "react";

/* The one currency glyph of the Book! edition (styles: `.coin` in shell.css).
 * Sizes: xs (scales with the surrounding text), sm 16px, md 22px, lg 30px.
 * Always pair it with a number — never with the letter "J". */
export const COIN_ART_URL = "/art/icons/coin.webp";

export function Coin({ size = "md", className = "" }) {
  return (
    <span className={"coin coin-" + size + (className ? " " + className : "")} aria-label="金币">
      <img className="coin-art" src={COIN_ART_URL} alt="" aria-hidden="true" draggable="false" />
    </span>
  );
}

/** Inline amount — coin + number: <Coins value={120} sign="+" />. */
export function Coins({ value, size = "xs", sign = "", className = "" }) {
  const n = Number(value) || 0;
  return (
    <span className={"gi-coins" + (className ? " " + className : "")}>
      <Coin size={size} />
      {sign}
      {n.toLocaleString("zh-CN")}
    </span>
  );
}

export default Coin;
