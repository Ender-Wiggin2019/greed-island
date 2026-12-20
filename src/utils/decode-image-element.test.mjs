import assert from "node:assert/strict";
import test from "node:test";
import { waitForImageElement } from "./decode-image-element.js";

function image({ complete = true, naturalWidth = 320, decode } = {}) {
  const target = new EventTarget();
  Object.assign(target, { complete, naturalWidth });
  if (decode) target.decode = decode;
  return target;
}

test("waitForImageElement resolves a decoded, renderable image", async () => {
  const target = image({ decode: async () => {} });
  assert.equal(await waitForImageElement(target, { timeoutMs: 20 }), target);
});

test("a rejected decode can fall back only to a complete image with pixels", async () => {
  const target = image({ decode: () => Promise.reject(new Error("decode failed")) });
  assert.equal(await waitForImageElement(target, { timeoutMs: 20 }), target);

  const broken = image({ naturalWidth: 0, decode: () => Promise.reject(new Error("decode failed")) });
  await assert.rejects(waitForImageElement(broken, { timeoutMs: 20 }), /timed out|usable pixels/i);
});

test("a missing decode waits for load and requires usable pixels", async () => {
  const target = image({ complete: false, naturalWidth: 0 });
  const pending = waitForImageElement(target, { timeoutMs: 40 });
  setTimeout(() => {
    target.complete = true;
    target.naturalWidth = 640;
    target.dispatchEvent(new Event("load"));
  }, 5);
  assert.equal(await pending, target);
});

test("a hanging decode times out and abort cancels the wait", async () => {
  const hanging = image({ complete: false, naturalWidth: 0, decode: () => new Promise(() => {}) });
  await assert.rejects(waitForImageElement(hanging, { timeoutMs: 10 }), /timed out/i);

  const controller = new AbortController();
  const pending = waitForImageElement(hanging, { signal: controller.signal, timeoutMs: 100 });
  controller.abort(new Error("closed"));
  await assert.rejects(pending, /closed/);
});
