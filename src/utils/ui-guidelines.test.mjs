import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SRC_ROOT = fileURLToPath(new URL("../", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const UI_ROOT = path.join(SRC_ROOT, "components");
const WIDGETS_ROOT = path.join(SRC_ROOT, "widgets");
const DOMAIN_ROOT = path.join(SRC_ROOT, "domain");
const MAIN_FILE = path.join(SRC_ROOT, "main.jsx");
// Shared UI (both editions) and the first edition's own components.
const SHARED_UI_ROOT = path.join(REPO_ROOT, "shared", "ui");
const V1_UI_ROOT = path.join(REPO_ROOT, "editions", "v1", "src", "components");
const V1_MAIN_FILE = path.join(REPO_ROOT, "editions", "v1", "src", "main.jsx");

// Match Unicode emojis (pictographic symbols & emoji presentations) while allowing
// standard typographic symbols like arrows (← → ↗) and geometric stars (★ ✦).
const ALLOWED_TYPOGRAPHY = new Set(["★", "✦", "↗", "↖", "↘", "↙", "←", "→", "↑", "↓", "—", "–", "·", "•", "※"]);
const EMOJI_RE = /(?:\p{Emoji_Presentation}|\p{Extended_Pictographic})/gu;

function walkFiles(dir, pattern) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(abs, pattern));
    } else if (entry.isFile() && pattern.test(entry.name)) {
      results.push(abs);
    }
  }
  return results;
}

function relLabel(absPath) {
  return path.relative(REPO_ROOT, absPath);
}

function findUiEmojis(filePath) {
  const source = fs.readFileSync(filePath, "utf8");
  const hits = [];
  source.split("\n").forEach((line, idx) => {
    const matches = [...line.matchAll(EMOJI_RE)]
      .map((m) => m[0])
      .filter((ch) => !ALLOWED_TYPOGRAPHY.has(ch));
    if (matches.length > 0) {
      hits.push(`${relLabel(filePath)}:${idx + 1} -> ${matches.join(" ")}`);
    }
  });
  return hits;
}

test("UI components and entry files contain zero Unicode emojis per docs/ui-design-guidelines.md", () => {
  const files = [MAIN_FILE, V1_MAIN_FILE];
  for (const root of [UI_ROOT, WIDGETS_ROOT, DOMAIN_ROOT, SHARED_UI_ROOT, V1_UI_ROOT]) {
    files.push(...walkFiles(root, /\.(jsx?|tsx?|css)$/));
  }
  // Exclude test files themselves from emoji scans (they may document test fixtures).
  const targetFiles = files.filter((f) => !/\.test\.[cm]?[jt]sx?$/.test(f));

  const violations = targetFiles.flatMap((filePath) => findUiEmojis(filePath));
  assert.deepEqual(
    violations,
    [],
    `Found forbidden Unicode emoji(s) in UI files (use custom SVGs in IslandGlyphs.jsx instead):\n${violations.join("\n")}`,
  );
});

// One currency: the Book! edition shows coins as <Coin/> + number, never "J" or "戒尼".
// Also ban immersion-breaking mobile-gacha slang: 收菜, 白嫖, 小丑牌, 欧气, 肝.
// Allowed clear game terms: 打工, 产出, 领取, 储存上限, Buff, 增益, 冷却, CD, 刷新.
const CURRENCY_J_RE = /(?:\d|\}|\$\{[^}]*\})\s?J(?![A-Za-z0-9_])/;
const BANNED_COPY_RE = /(收菜|白嫖|小丑牌|欧气|戒尼|(?<![心肺猪鸭鹅])肝(?![脏炎]))/;

function findForbiddenCopy(filePath) {
  const source = fs.readFileSync(filePath, "utf8");
  const hits = [];
  source.split("\n").forEach((line, idx) => {
    const code = line.trim();
    if (code.startsWith("//") || code.startsWith("*") || code.startsWith("/*")) return;
    if (CURRENCY_J_RE.test(line)) {
      hits.push(`${relLabel(filePath)}:${idx + 1} [currency J] -> ${code.slice(0, 90)}`);
    }
    const slang = line.match(BANNED_COPY_RE);
    if (slang) {
      hits.push(`${relLabel(filePath)}:${idx + 1} [banned term "${slang[1]}"] -> ${code.slice(0, 90)}`);
    }
  });
  return hits;
}

test("Book! edition never shows currency letter J or immersion-breaking slang", () => {
  const files = [
    MAIN_FILE,
    path.join(SRC_ROOT, "book-engine.js"),
    path.join(SRC_ROOT, "spell-engine.js"),
    path.join(SRC_ROOT, "pack-ladder.js"),
    path.join(SRC_ROOT, "adventure-actions.js"),
    path.join(SRC_ROOT, "utils", "island-collections.js"),
    ...walkFiles(UI_ROOT, /\.(jsx?|tsx?)$/),
    ...walkFiles(WIDGETS_ROOT, /\.(jsx?|tsx?)$/),
    ...walkFiles(DOMAIN_ROOT, /\.(jsx?|tsx?)$/),
  ].filter((f) => fs.existsSync(f) && !/\.test\.[cm]?[jt]sx?$/.test(f) && !/\.stories\.[jt]sx?$/.test(f));

  const violations = files.flatMap((filePath) => findForbiddenCopy(filePath));
  assert.deepEqual(violations, [], `Found forbidden currency/slang copy in Book! edition:\n${violations.join("\n")}`);
});

test("v2 cards.json and card-locales.json conform to dual-track schema with zero banned player copy", () => {
  const cards = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "data", "cards.json"), "utf8"));
  const locales = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "data", "card-locales.json"), "utf8"));
  assert.equal(cards.length, 170);

  const violations = [];
  for (const card of cards) {
    assert.ok(card.provenance && typeof card.provenance === "object", `${card.id} missing provenance`);
    assert.ok(["official", "game_assigned"].includes(card.provenance.number), `${card.id} invalid provenance.number`);
    assert.ok(["official", "game_assigned"].includes(card.provenance.rankLimit), `${card.id} invalid provenance.rankLimit`);
    assert.ok(["official", "game_authored", "game_enriched"].includes(card.provenance.description), `${card.id} invalid provenance.description`);
    assert.ok(typeof card.gameDescription === "string" && card.gameDescription.trim().length > 0, `${card.id} missing gameDescription`);
    assert.equal(card.description, card.gameDescription, `${card.id} description must mirror gameDescription`);
    assert.equal(card.number, card.gameNumber, `${card.id} number must mirror gameNumber`);
    assert.equal(card.rank, card.gameRank, `${card.id} rank must mirror gameRank`);
    if (card.type !== "gm") {
      assert.notEqual(card.gameNumber, "—", `${card.id} non-GM card must not have — number`);
      assert.notEqual(card.gameRank, "—", `${card.id} non-GM card must not have — rank`);
      assert.ok(card.limit !== null || card.limitText === "∞", `${card.id} non-GM card must have numeric limit or ∞`);
    }

    const playerTexts = [
      card.name,
      card.gameDescription,
      locales[card.id]?.zh?.name,
      locales[card.id]?.zh?.gameDescription || locales[card.id]?.zh?.description,
    ].filter(Boolean);
    for (const text of playerTexts) {
      if (CURRENCY_J_RE.test(text) || BANNED_COPY_RE.test(text)) {
        violations.push(`${card.id}: ${text}`);
      }
      const emojis = [...text.matchAll(EMOJI_RE)].map((m) => m[0]).filter((ch) => !ALLOWED_TYPOGRAPHY.has(ch));
      if (emojis.length > 0) violations.push(`${card.id} emoji: ${emojis.join(" ")}`);
    }
  }
  assert.deepEqual(violations, [], `Found forbidden copy in card catalog:\n${violations.join("\n")}`);
});

test("every coin gain helper goes through the shared coin-fx module", () => {
  const coinFx = fs.readFileSync(path.join(SRC_ROOT, "utils", "coin-fx.js"), "utf8");
  assert.match(coinFx, /export function celebrateCoins\(/);
  const main = fs.readFileSync(MAIN_FILE, "utf8");
  assert.match(main, /<CoinFxLayer \/>/, "main.jsx mounts the coin-fx layer once");
  assert.doesNotMatch(main, /heldWelcomeCoins/, "the purse hold is generalised by coin-fx");
});
