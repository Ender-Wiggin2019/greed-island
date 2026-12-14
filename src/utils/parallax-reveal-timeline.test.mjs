import test from "node:test";
import assert from "node:assert/strict";

import {
  evaluateParallaxReveal,
  REVEAL_BEATS,
} from "./parallax-reveal-timeline.ts";

test("materialize reveal timeline progresses cleanly through staggered planes to magnetic lock-in", () => {
  const samples = [0, 0.05, 0.2, 0.4, 0.6, 0.72, 0.815, 0.86, 1.0];
  for (const p of samples) {
    const f = evaluateParallaxReveal(p, "materialize");
    assert.ok(Number.isFinite(f.camera.rotateX), `finite rotateX at ${p}`);
    assert.ok(Number.isFinite(f.camera.rotateY), `finite rotateY at ${p}`);
    assert.ok(f.camera.scale > 0.5 && f.camera.scale < 1.5, `sane scale at ${p}`);
    for (const [name, pose] of Object.entries(f.planes)) {
      assert.ok(Number.isFinite(pose.tx) && Number.isFinite(pose.tz), `finite ${name} at ${p}`);
      assert.ok(pose.opacity >= 0 && pose.opacity <= 1, `bounded opacity for ${name} at ${p}`);
    }
  }

  // Early stage: far drops in while mid and near are still hidden
  const early = evaluateParallaxReveal(0.18, "materialize");
  assert.equal(early.isExplodedSpace, true);
  assert.ok(early.planes.far.opacity > 0.6, "z-far should be visible during far beat");
  assert.equal(early.planes.mid.opacity, 0, "z-mid should wait until its staggered window");
  assert.equal(early.planes.near.opacity, 0, "z-near should wait until after z-mid");

  // Tension hold: all layers suspended wide in 3D exploded space
  const hold = evaluateParallaxReveal(0.72, "materialize");
  assert.equal(hold.beat.id, "hold");
  assert.equal(hold.isExplodedSpace, true);
  assert.ok(hold.planes.far.tz < -100, "z-far stays recessed during tension hold");
  assert.ok(hold.planes.near.tz > 90, "z-near hovers forward during tension hold");
  assert.ok(hold.planes.foil.tz > hold.planes.near.tz, "foil sits in front of z-near");

  // Magnetic lock-in: all planes snap cleanly to z=0, viewport seals, and shockwave erupts
  const lock = evaluateParallaxReveal(0.822, "materialize");
  assert.equal(lock.isExplodedSpace, false);
  assert.equal(lock.planes.far.tz, 0);
  assert.equal(lock.planes.mid.tz, 0);
  assert.equal(lock.planes.near.tz, 0);
  assert.ok(lock.impactFlash > 0.85, "impact specular flash peaks right at lock-in");
  assert.ok(lock.shockwave > 0, "shockwave expands right at lock-in");

  // Final settled state: ready to hand off seamlessly to live interactive parallax
  const end = evaluateParallaxReveal(1.0, "materialize");
  assert.equal(end.isComplete, true);
  assert.equal(end.beat.id, "settled");
  assert.equal(end.camera.rotateY, 0);
  assert.equal(end.camera.scale, 1);
});

test("cascade-lock mode explodes immediately then locks far -> mid -> near -> foil sequentially", () => {
  const spread = evaluateParallaxReveal(0.24, "cascade-lock");
  assert.equal(spread.isExplodedSpace, true);
  assert.ok(spread.planes.far.tz < -80);
  assert.ok(spread.planes.near.tz > 80);

  // Mid-cascade: z-far already locked to 0 while z-near & foil remain elevated
  const midCascade = evaluateParallaxReveal(0.45, "cascade-lock");
  assert.equal(midCascade.planes.far.tz, 0);
  assert.ok(midCascade.planes.near.tz > 60);
  assert.ok(midCascade.planes.foil.tz > 140);

  const settled = evaluateParallaxReveal(1.0, "cascade-lock");
  assert.equal(settled.isComplete, true);
  assert.equal(settled.isExplodedSpace, false);
  assert.equal(REVEAL_BEATS.length, 7);
});
