import assert from "node:assert/strict";
import test from "node:test";
import { flyLeaf, leafPose, turningParts } from "../components/book/leaf-motion.js";

const angle = (pose) => Number(/rotateY\((-?[\d.]+)deg\)/.exec(pose.leaf.transform)[1]);

test("a leaf lies flat and unshaded at both ends of the turn", () => {
  const flat = leafPose(0);
  assert.equal(angle(flat), 0);
  assert.equal(Number(flat.face.opacity), 1);
  const over = leafPose(1);
  assert.equal(angle(over), -180);
  assert.equal(Number(over.face.opacity), 0, "dissolved over the far side");
  for (const pose of [flat, over]) {
    assert.equal(Number(pose.curl.opacity), 0);
    assert.equal(Number(pose.cast.opacity), 0);
  }
  assert.equal(angle(leafPose(0.5)), -90);
  assert.ok(Number(leafPose(0.5).curl.opacity) > 0.6);
  // An overshooting finger must not flip the leaf past its ends.
  assert.deepEqual(leafPose(-0.4), flat);
  assert.deepEqual(leafPose(1.7), over);
});

function fakeLeaf() {
  const calls = [];
  const element = (name, children = []) => ({
    name,
    children,
    lastElementChild: children.at(-1) ?? null,
    animate(frames, timing) {
      calls.push({ name, frames, timing });
      return { name };
    },
  });
  const face = (side) => element(side, [element(`${side}-page`), element(`${side}-curl`)]);
  return { leaf: element("leaf", [face("front"), face("back")]), cast: element("cast"), calls };
}

test("a turn hands every part to the browser as one animation with the same clock", () => {
  const { leaf, cast, calls } = fakeLeaf();
  const parts = turningParts(leaf, cast);
  assert.deepEqual(parts.map(([part, el]) => `${part}:${el.name}`),
    ["leaf:leaf", "face:front", "curl:front-curl", "face:back", "curl:back-curl", "cast:cast"]);

  const flights = flyLeaf(parts, 0.25, 1, 420);
  assert.equal(flights[0].name, "leaf", "the pager lands on the leaf's own finish");
  assert.equal(new Set(calls.map((call) => JSON.stringify(call.timing))).size, 1);
  const { frames, timing } = calls[0];
  assert.equal(timing.duration, 420);
  assert.equal(timing.fill, "both", "the last pose holds until the new page is on screen");
  assert.deepEqual(frames[0], leafPose(0.25).leaf, "continues from where the finger let go");
  assert.deepEqual(frames.at(-1), leafPose(1).leaf);
  // Compositor-only: anything else would bring the main thread back into every frame.
  for (const call of calls) {
    for (const frame of call.frames) assert.match(Object.keys(frame).join(), /^(transform|opacity)$/);
  }
  assert.deepEqual(turningParts(undefined, cast), [], "a neighbour that is not mounted yet");
});
