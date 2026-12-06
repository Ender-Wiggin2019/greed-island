import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const UI_ROOT = new URL("../components/", import.meta.url);
const MAIN_FILE = new URL("../main.jsx", import.meta.url);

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
  const files = [MAIN_FILE];
  for (const entry of fs.readdirSync(UI_ROOT, { withFileTypes: true })) {
    if (entry.isFile() && /\.(jsx?|css)$/.test(entry.name)) {
      files.push(new URL(entry.name, UI_ROOT));
    }
  }

  const violations = files.flatMap((fileUrl) => findUiEmojis(fileUrl));
  assert.deepEqual(
    violations,
    [],
    `Found forbidden Unicode emoji(s) in UI files (use custom SVGs in IslandGlyphs.jsx instead):\n${violations.join("\n")}`,
  );
});
