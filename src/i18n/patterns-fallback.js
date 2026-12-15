import { registerPatterns } from "./index.js";

/* Generic fallback patterns registered last so specific engine patterns always run first. */
registerPatterns(
  [
    [/^获得\s*(\d[\d,]*)\s*金币([。！!]?)$/, (_m, n, p) => `${n} コインを獲得${p === "！" || p === "!" ? "！" : p === "。" ? "。" : ""}`],
    [/^消耗\s*(\d[\d,]*)\s*金币([。！!]?)$/, (_m, n, p) => `${n} コインを消費${p === "。" ? "。" : ""}`],
    [/^([+＋-])(\d[\d,]*)\s*金币$/, (_m, sign, n) => `${sign === "＋" ? "+" : sign}${n} コイン`],
  ],
  [
    [/^获得\s*(\d[\d,]*)\s*金币([。！!]?)$/, (_m, n, p) => `Gained ${n} Coins${p === "！" || p === "!" ? "!" : p === "。" ? "." : ""}`],
    [/^消耗\s*(\d[\d,]*)\s*金币([。！!]?)$/, (_m, n, p) => `Spent ${n} Coins${p === "。" ? "." : ""}`],
    [/^([+＋-])(\d[\d,]*)\s*金币$/, (_m, sign, n) => `${sign === "＋" ? "+" : sign}${n} Coins`],
  ],
);
