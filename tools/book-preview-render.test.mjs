import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CARD_CATALOG } from "../src/domain/cards-catalog.ts";

// Render the JSX itself. Pure quote tests cannot detect an unbound variable
// in the Book! preview, which would leave the entire battle page blank.
test("Book! renders the same six-card production quote on desktop and phone", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "book-preview-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  // Hooks and the renderer must resolve to the same React installation.
  await symlink(fileURLToPath(new URL("../node_modules", import.meta.url)), join(dir, "node_modules"), "junction");
  const outfile = join(dir, "book.mjs");
  await build({
    entryPoints: [fileURLToPath(new URL("../src/components/BookStage.jsx", import.meta.url))],
    bundle: true, format: "esm", packages: "external", jsx: "automatic", platform: "node",
    loader: { ".svg": "text" }, target: "node22", logLevel: "error", outfile,
    define: { "import.meta.env.DEV": "false", "import.meta.env.PROD": "true" },
  });
  const { default: BookStage } = await import(pathToFileURL(outfile));
  const deck = ["001", "035", "030", "048", "049", "022"];
  const ownedCardIds = new Set([...deck, "009", "072", "033", "013", "025", "006", "008", "060", "047", "099", "673"]);
  const owned = new Map([...ownedCardIds].map((id) => [id + "-normal", 1]));
  const bookState = {
    bookVersion: 2, schemaVersion: 6, rulesVersion: 4, growthVersion: 3,
    deck, cardExp: {}, cushionTargetId: "022", tutorial: { step: "done" },
    widgets: {
      "022": { cardId: "022", accrualAt: Date.now() - 902_000 },
      "035": { cardId: "035", targetCardId: "001" },
    },
  };
  const session = { coins: 500, bookState, book: { ...bookState, baseSlots: 4 } };
  const previousWindow = globalThis.window;
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });
  const cutIds = ["003", "004", "006", "007", "009", "010", "011", "012"];
  const shearsIds = new Set(["014", "022", ...cutIds]);
  const shearsOwned = new Map([...shearsIds].map((id) => [id + "-normal", 1]));
  function renderShears(exp, severed) {
    const state = { ...bookState, deck: ["014", "022"], cardExp: { "014": exp }, severed };
    return renderToStaticMarkup(createElement(BookStage, {
      cards: CARD_CATALOG, owned: shearsOwned, ownedCardIds: shearsIds, coins: 500,
      session: { ...session, bookState: state, book: { ...state, baseSlots: 4 } },
      adventure: {},
    }));
  }
  for (const mobile of [false, true]) {
    globalThis.window = { matchMedia: (query) => ({ matches: query.includes("max-width") && mobile }) };
    const html = renderToStaticMarkup(createElement(BookStage, {
      cards: CARD_CATALOG, owned, ownedCardIds, session, coins: 500, adventure: {},
    }));
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    assert.match(text, /脱拉A梦 · 65 \/ 份 · 每 5 分钟/);
    assert.match(text, /全队产金 \+33\.5%/);
    assert.doesNotMatch(text, /首张产金加成|首张产速|前两张基础产金全额|前两张产金卡基础全额|口袋第 \d+/);
    const producers = ["046", "093", "022"];
    const slow = { ...bookState, deck: producers, widgets: {} };
    const slowHtml = renderToStaticMarkup(createElement(BookStage, {
      cards: CARD_CATALOG, owned: new Map(producers.map(id => [id + "-normal", 1])),
      ownedCardIds: new Set(producers), coins: 500, adventure: {},
      session: { ...session, bookState: slow, book: { ...slow, baseSlots: 3 } },
    }));
    assert.doesNotMatch(slowHtml, /首张产金加成|首张产速|前两张基础产金全额|前两张产金卡基础全额|口袋第 \d+/);
    const first = renderShears(0, []);
    assert.equal(first.match(/data-sever-slot=/g)?.length, 8);
    assert.equal(first.match(/sv-slot is-locked/g)?.length, 6);
    assert.match(first, /第 3 剪位 · 014 升到 Lv.2（经验 1）解锁/);
    assert.match(first, /第 8 剪位 · 014 升到 Lv.7（经验 24）解锁/);
    const last = renderShears(24, cutIds);
    assert.equal(last.match(/sv-slot is-cut/g)?.length, 8);
    assert.equal(last.match(/class="sv-restore"/g)?.length, 8);
  }
});
