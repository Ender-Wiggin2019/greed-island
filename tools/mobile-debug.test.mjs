import test from "node:test";
import assert from "node:assert/strict";
import { browserLabel, findings, frameStats, noIssue, toggleObservation } from "../debug/diagnostics.js";

test("mobile reports identify the browser without copying identifiers from the UA", () => {
  const sample = "Mozilla/5.0 (Linux; Android 12; secret-model) AppleWebKit/537.36 Chrome/114.0.0.0 HuaweiBrowser/14.3.7.312 Mobile Safari/537.36 private-id/123";
  assert.equal(browserLabel(sample), "华为浏览器 14.3.7.312 · Chromium 114 · Android 12");
  assert.equal(browserLabel("iPhone; CPU iPhone OS 17_5 like Mac OS X Version/17.5 Safari/605.1.15"), "Safari 17.5 · iOS 17.5");
  assert.equal(browserLabel("private-id/123"), "浏览器版本未知");
});

test("frame chart preserves isolated stalls and distinguishes missing samples", () => {
  assert.equal(frameStats([]), null);
  const gaps = Array(180).fill(16.67);
  gaps[90] = 150;
  const stats = frameStats(gaps);
  assert.equal(stats.p95, 17);
  assert.equal(stats.slow, 1);
  assert.equal(Math.max(...stats.bars), 150);
  assert.equal(stats.bars.length, 40);
});

test("manual observations stay distinct from test signals and cannot contradict one another", () => {
  assert.deepEqual(toggleObservation([noIssue], "闪烁"), ["闪烁"]);
  assert.deepEqual(toggleObservation(["缺图", "闪烁"], noIssue), [noIssue]);
  const run = { packs: [{width:640}], prints: [{ok:true}], failed: [], probe: [{css:6,actual:6}], device: {reduced:true} };
  assert.deepEqual(findings(run), []);
  assert.deepEqual(findings({...run, interrupted:"转到后台"}), ["转到后台"]);
  assert.deepEqual(findings({...run, probe:[{css:6,actual:12}], unreadyFrames:3}), ["小字可能被放大", "翻牌中图片未就绪"]);
  assert.deepEqual(findings({...run, packs:[{width:384}], missing:1}), ["卡包使用备用图", "图片加载异常"]);
});
