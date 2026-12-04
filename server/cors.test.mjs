import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./index.mjs";

function cardsFixture() {
  return [{ id: "spell-0", number: "1001", name: "Spell", type: "spell", rank: "G", limitText: "∞" }];
}

async function makeClient() {
  const app = createApp({
    dbPath: ":memory:",
    cards: cardsFixture(),
    corsOrigins: ["http://localhost:5173"],
    secureCookies: true,
    cookieSameSite: "None",
    config: { initialCoins: 200, coinIntervalMs: 1, coinsPerInterval: 3 },
  });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${app.address().port}`;
  return {
    app,
    base,
    close: async () => {
      await new Promise((resolve) => app.close(resolve));
      app.closeDatabase();
    },
  };
}

test("allowlisted external origins receive credentialed CORS and SameSite=None cookies", async (t) => {
  const client = await makeClient();
  t.after(() => client.close());
  const origin = "http://localhost:5173";
  const preflight = await fetch(`${client.base}/api/auth/guest`, {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type, idempotency-key",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.equal(preflight.headers.get("access-control-allow-credentials"), "true");
  assert.match(preflight.headers.get("access-control-allow-headers"), /Idempotency-Key/);

  const guest = await fetch(`${client.base}/api/auth/guest`, { method: "POST", headers: { Origin: origin } });
  assert.equal(guest.status, 200);
  const guestBody = await guest.json();
  assert.equal(guestBody.coins, 0);
  assert.equal(guestBody.coinRate.amount, 0);
  assert.equal(guestBody.pocket.charges, 0);
  assert.equal(guest.headers.get("access-control-allow-origin"), origin);
  assert.match(guest.headers.get("set-cookie"), /SameSite=None/);
  assert.match(guest.headers.get("set-cookie"), /Secure/);
  const cookie = guest.headers.get("set-cookie").split(";", 1)[0];
  const registered = await fetch(`${client.base}/api/auth/register`, {
    method: "POST",
    headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ username: "Alice", password: "correct-horse" }),
  });
  assert.equal(registered.status, 200);
  assert.equal(registered.headers.get("access-control-allow-origin"), origin);

  const sameOrigin = `http://127.0.0.1:${client.app.address().port}`;
  const sameGuest = await fetch(`${client.base}/api/auth/guest`, { method: "POST", headers: { Origin: sameOrigin } });
  assert.equal((await sameGuest.json()).coins, 0);
  const sameCookie = sameGuest.headers.get("set-cookie").split(";", 1)[0];
  const sameRegistered = await fetch(`${client.base}/api/auth/register`, {
    method: "POST",
    headers: { Origin: sameOrigin, Cookie: sameCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ username: "Bob", password: "correct-horse" }),
  });
  assert.equal(sameRegistered.status, 200);
  assert.equal(sameRegistered.headers.get("access-control-allow-origin"), sameOrigin);

  const denied = await fetch(`${client.base}/api/cards`, { headers: { Origin: "https://other.example" } });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
});
