import test from "node:test";
import assert from "node:assert/strict";
import { inspectCardPrint } from "./mobile-render-check.js";

class FakeElement {
  constructor({ classes = [], rect = {}, clientWidth, clientHeight, scrollWidth, scrollHeight, style = {} } = {}) {
    const classSet = new Set(classes);
    this.classList = { contains: (name) => classSet.has(name) };
    this._rect = {
      left: rect.left ?? 0,
      top: rect.top ?? 0,
      width: rect.width ?? 0,
      height: rect.height ?? 0,
    };
    this._rect.right = rect.right ?? this._rect.left + this._rect.width;
    this._rect.bottom = rect.bottom ?? this._rect.top + this._rect.height;
    this.clientWidth = clientWidth ?? this._rect.width;
    this.clientHeight = clientHeight ?? this._rect.height;
    this.scrollWidth = scrollWidth ?? this.clientWidth;
    this.scrollHeight = scrollHeight ?? this.clientHeight;
    this.style = style;
    this.children = new Map();
    this.attributes = new Set();
    this.ownerDocument = null;
  }

  querySelector(selector) {
    const direct = this.children.get(selector);
    if (direct) return direct;
    for (const child of this.children.values()) {
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }

  getBoundingClientRect() {
    return { ...this._rect };
  }

  add(selector, child) {
    child.ownerDocument = this.ownerDocument;
    this.children.set(selector, child);
    return child;
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  setAttribute(name) {
    this.attributes.add(name);
  }
}

function makeDocument() {
  return {
    defaultView: {
      getComputedStyle(node) {
        return node?.style || {};
      },
    },
  };
}

function makeCard({ full = false, width = 204.8, height = 294.7, overflow = {}, printScale = width / 640 } = {}) {
  const document = makeDocument();
  const root = new FakeElement({
    classes: ["gi-card-root", full ? "variant-full" : "variant-normal"],
    rect: { width, height },
    style: { "--print-scale": String(printScale) },
  });
  root.ownerDocument = document;
  const front = root.add(".gi-card-front", new FakeElement({ rect: { width, height } }));
  const title = front.add(full ? ".gi-full-name" : ".gi-c-name", new FakeElement({
    rect: { left: 12, top: 20, width: width - 24, height: 22 },
    clientWidth: width - 24,
    clientHeight: 22,
    scrollWidth: overflow.titleWidth ?? width - 24,
    scrollHeight: overflow.titleHeight ?? 22,
    style: { fontSize: "12.3px", fontFamily: '"GI Display", sans-serif' },
  }));
  if (!full) {
    title.add(".gi-name-lines", new FakeElement({
      rect: { left: 12, top: 20, width: width - 24, height: 22 },
      clientWidth: width - 24,
      clientHeight: 22,
      scrollWidth: overflow.titleWidth ?? width - 24,
      scrollHeight: overflow.titleHeight ?? 22,
      style: { fontSize: "12.3px", fontFamily: '"GI Display", sans-serif' },
    }));
  }
  front.add(full ? ".gi-full-num" : ".gi-c-num", new FakeElement({
    rect: { left: 12, top: 12, width: 30, height: 20 },
    clientWidth: 30,
    clientHeight: 20,
    scrollWidth: overflow.numberWidth ?? 30,
    scrollHeight: 20,
    style: { fontSize: "10px", fontFamily: "Georgia, serif" },
  }));
  front.add(full ? ".gi-full-rank" : ".gi-c-rank", new FakeElement({
    rect: { left: width - 42, top: 12, width: 30, height: 20 },
    clientWidth: 30,
    clientHeight: 20,
    scrollWidth: overflow.rankWidth ?? 30,
    scrollHeight: 20,
    style: { fontSize: "10px", fontFamily: "Georgia, serif" },
  }));
  if (!full) {
    front.add(".gi-effect-desc", new FakeElement({
      rect: { left: 12, top: height - 90, width: width - 24, height: 72 },
      clientWidth: width - 24,
      clientHeight: 72,
      scrollWidth: width - 24,
      scrollHeight: overflow.bodyHeight ?? 72,
      style: { fontSize: "8.6px", fontFamily: '"GI Display", sans-serif' },
    }));
  }
  return root;
}

test("inspectCardPrint accepts a correctly sized normal card", () => {
  const result = inspectCardPrint(makeCard());
  assert.equal(result.ok, true);
  assert.deepEqual(result.issues, []);
  assert.equal(result.width, 204.8);
  assert.equal(result.namePx, 3.9);
  assert.equal(result.bodyPx, 2.8);
  assert.equal(result.systemFont, false);
});

test("inspectCardPrint accepts a correctly sized full-art card without a body", () => {
  const result = inspectCardPrint(makeCard({ full: true, width: 256, height: 368.9 }));
  assert.equal(result.ok, true);
  assert.equal(result.bodyPx, null);
  assert.equal(result.namePx, 4.9);
});

test("inspectCardPrint reports title, badge and body overflow", () => {
  const result = inspectCardPrint(makeCard({
    overflow: { titleHeight: 30, numberWidth: 42, rankWidth: 40, bodyHeight: 96 },
  }));
  assert.equal(result.ok, false);
  assert.ok(result.issues.includes("标题溢出"));
  assert.ok(result.issues.includes("编号徽章溢出"));
  assert.ok(result.issues.includes("等级徽章溢出"));
  assert.ok(result.issues.includes("正文溢出"));
});

test("inspectCardPrint reports print trimming flags and a missing normal body", () => {
  const trimmed = makeCard();
  trimmed.setAttribute("data-trim-name");
  trimmed.setAttribute("data-trim-body");
  const trimmedResult = inspectCardPrint(trimmed);
  assert.ok(trimmedResult.issues.includes("标题裁切"));
  assert.ok(trimmedResult.issues.includes("正文裁切"));

  const missingBody = makeCard();
  missingBody.querySelector(".gi-card-front").children.delete(".gi-effect-desc");
  const missingBodyResult = inspectCardPrint(missingBody);
  assert.equal(missingBodyResult.ok, false);
  assert.ok(missingBodyResult.issues.includes("结构缺失"));
});

test("inspectCardPrint rejects an invisible card and an incomplete card", () => {
  const hidden = makeCard({ width: 0, height: 0 });
  const hiddenResult = inspectCardPrint(hidden);
  assert.equal(hiddenResult.ok, false);
  assert.ok(hiddenResult.issues.includes("未显示"));

  const incomplete = new FakeElement({ classes: ["gi-card-root"], rect: { width: 200, height: 288 } });
  incomplete.ownerDocument = makeDocument();
  const incompleteResult = inspectCardPrint(incomplete);
  assert.equal(incompleteResult.ok, false);
  assert.ok(incompleteResult.issues.includes("结构缺失"));
});

test("inspectCardPrint reports ratio and system-font fallback", () => {
  const card = makeCard({ width: 200, height: 200, printScale: 0.5 });
  const title = card.querySelector(".gi-card-front").querySelector(".gi-c-name");
  title.style.fontFamily = "PingFang SC, sans-serif";
  title.querySelector(".gi-name-lines").style.fontFamily = "PingFang SC, sans-serif";
  const result = inspectCardPrint(card);
  assert.equal(result.ok, false);
  assert.ok(result.issues.includes("比例异常"));
  assert.ok(result.issues.includes("宽度异常"));
  assert.ok(!result.issues.includes("系统字体"));
  assert.equal(result.systemFont, true);
});

test("small font ink overhang is tolerated but shifted title lines are flagged", () => {
  const card = makeCard({overflow:{titleHeight:24}});
  assert.equal(inspectCardPrint(card).ok, true);
  const lines = card.querySelector(".gi-name-lines");
  lines.scrollHeight = lines.clientHeight + 4;
  assert.equal(inspectCardPrint(card).ok, true);
  lines._rect.left += 6;
  lines._rect.right += 6;
  assert.ok(inspectCardPrint(card).issues.includes("标题错位"));
});
