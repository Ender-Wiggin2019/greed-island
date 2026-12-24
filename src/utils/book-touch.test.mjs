import test from "node:test";
import assert from "node:assert/strict";
import {
  BOOK_TOUCH_MOVE_TOLERANCE,
  isForeignPointer,
  isLongPressDragSource,
  touchPressShouldCancel,
} from "./book-touch.js";

test("Book! keeps a short tap and micro-jitter in the pending press window", () => {
  assert.equal(
    touchPressShouldCancel({ startX: 100, startY: 200, x: 108, y: 207 }),
    false,
  );
  assert.equal(
    touchPressShouldCancel({ startX: 100, startY: 200, x: 100, y: 200 + BOOK_TOUCH_MOVE_TOLERANCE }),
    false,
  );
});

test("Book! cancels a pending long press once a swipe leaves the tolerance", () => {
  assert.equal(
    touchPressShouldCancel({ startX: 100, startY: 200, x: 100, y: 213 }),
    true,
  );
});

test("Book! cancels even a stationary finger when the stage has started scrolling", () => {
  assert.equal(
    touchPressShouldCancel({ startX: 100, startY: 200, x: 100, y: 200, scrollDeltaY: 1 }),
    true,
  );
});

test("Book! cancels a pending or active pointer when a second pointer joins", () => {
  assert.equal(
    touchPressShouldCancel({ startX: 100, startY: 200, x: 100, y: 200, multiTouch: true }),
    true,
  );
  assert.equal(isForeignPointer(2, 1), true);
  assert.equal(isForeignPointer(1, 1), false);
});

test("Book! uses the same touch boundary for binder, pocket and sever cards", () => {
  assert.equal(isLongPressDragSource("binder"), true);
  assert.equal(isLongPressDragSource("pocket"), true);
  assert.equal(isLongPressDragSource("sever"), true);
  assert.equal(isLongPressDragSource("mouse"), false);
});
