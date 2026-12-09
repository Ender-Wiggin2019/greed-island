import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const UI_ROOT = new URL("../components/", import.meta.url);
const MAIN_FILE = new URL("../main.jsx", import.meta.url);
// Shared UI (both editions) and the first edition's own components.
const SHARED_UI_ROOT = new URL("../../shared/ui/", import.meta.url);
const V1_UI_ROOT = new URL("../../editions/v1/src/components/", import.meta.url);
const V1_MAIN_FILE = new URL("../../editions/v1/src/main.jsx", import.meta.url);

// Match Unicode emojis (pictographic symbols & emoji presentations) while allowing
// standard typographic symbols like arrows (← → ↗) and geometric stars (★ ✦).
const ALLOWED_TYPOGRAPHY = new Set(["★", "✦", "↗", "↖", "↘", "↙", "←", "→", "↑", "↓", "—", "–", "·", "•", "※"]);
const EMOJI_RE = /(?:\p{Emoji_Presentation}|\p{Extended_Pictographic})/gu;

function findUiEmojis(filePath) {
  const source = fs.readFileSync(filePath, "utf8");
  const hits = [];
  source.split("\n").forEach((line, idx) => {
    const matches = [...line.matchAll(EMOJI_RE)]
      .map((m) => m[0])
      .filter((ch) => !ALLOWED_TYPOGRAPHY.has(ch));
    if (matches.length > 0) {
      hits.push(`${path.basename(filePath)}:${idx + 1} -> ${matches.join(" ")}`);
    }
  });
  return hits;
}

test("UI components and entry files contain zero Unicode emojis per docs/ui-design-guidelines.md", () => {
  const files = [MAIN_FILE, V1_MAIN_FILE];
  for (const root of [UI_ROOT, SHARED_UI_ROOT, V1_UI_ROOT]) {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (entry.isFile() && /\.(jsx?|css)$/.test(entry.name)) {
        files.push(new URL(entry.name, root));
      }
    }
  }

  const violations = files.flatMap((fileUrl) => findUiEmojis(fileUrl));
  assert.deepEqual(
    violations,
    [],
    `Found forbidden Unicode emoji(s) in UI files (use custom SVGs in IslandGlyphs.jsx instead):\n${violations.join("\n")}`,
  );
});

// One currency: the Book! edition shows coins as <Coin/> + number, never "J".
// Scans code (comments skipped) for an amount followed by a standalone "J".
const CURRENCY_J_RE = /(?:\d|\}|\$\{[^}]*\})\s?J(?![A-Za-z0-9_])/;
const V2_TEXT_FILES = [
  MAIN_FILE,
  new URL("../book-engine.js", import.meta.url),
  new URL("./island-collections.js", import.meta.url),
];

function findCurrencyJ(filePath) {
  const source = fs.readFileSync(filePath, "utf8");
  const hits = [];
  source.split("\n").forEach((line, idx) => {
    const code = line.trim();
    if (code.startsWith("//") || code.startsWith("*") || code.startsWith("/*")) return;
    if (CURRENCY_J_RE.test(line)) hits.push(`${path.basename(filePath)}:${idx + 1} -> ${code.slice(0, 80)}`);
  });
  return hits;
}

test("Book! edition never shows the letter J as a currency (coin icon + number only)", () => {
  const files = [...V2_TEXT_FILES];
  for (const entry of fs.readdirSync(UI_ROOT, { withFileTypes: true })) {
    if (entry.isFile() && /\.jsx?$/.test(entry.name)) files.push(new URL(entry.name, UI_ROOT));
  }
  const violations = files.flatMap((fileUrl) => findCurrencyJ(fileUrl));
  assert.deepEqual(violations, [], `Found "J" currency text in Book! UI:\n${violations.join("\n")}`);
});

test("every coin gain helper goes through the shared coin-fx module", () => {
  const coinFx = fs.readFileSync(new URL("./coin-fx.js", import.meta.url), "utf8");
  assert.match(coinFx, /export function celebrateCoins\(/);
  const main = fs.readFileSync(MAIN_FILE, "utf8");
  assert.match(main, /<CoinFxLayer \/>/, "main.jsx mounts the coin-fx layer once");
  assert.doesNotMatch(main, /heldWelcomeCoins/, "the purse hold is generalised by coin-fx");
});
