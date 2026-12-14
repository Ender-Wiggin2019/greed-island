import test from "node:test";
import assert from "node:assert/strict";
import { createFakeLocalStorage } from "./fake-idb.helper.mjs";
import { recoverOpening } from "./opening-recovery.js";

for (const scope of ["local", "local:v2"]) {
  for (const packId of ["starter", "relic", "milestone-passbook"]) {
    test(`${scope} ${packId} resumes exactly one committed receipt across the reply gap`, () => {
      const storage = createFakeLocalStorage();
      const milestone = packId.startsWith("milestone");
      const key = packId === "starter" ? `gi:starter:${scope}:u` : `gi:${milestone ? "milestone" : "purchase"}:${scope}:u:${packId}`;
      const receipt = { pack:{ id:packId }, idempotencyKey:"confirmed", openingId:"o", cards:[{ id:"022" }] };
      const opts = { scope, userId:"u", packId, milestone, local:true, history:[receipt] };
      storage.setItem(key, "unconfirmed");
      assert.equal(recoverOpening(storage, opts), null);
      assert.equal(storage.getItem(key),"unconfirmed");
      storage.setItem(key,"confirmed");
      const result = recoverOpening(storage, opts);
      assert.deepEqual(result.opening, { ...receipt, replayed:true });
      assert.equal(storage.getItem(key),null);
      assert.deepEqual(recoverOpening(storage, opts),result);
      assert.equal(recoverOpening(storage, { ...opts, history:[] }), null);
      assert.equal(storage.getItem(result.key),null);
    });
  }
}
