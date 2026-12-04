import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "./worker.mjs";
import { SCHEMA_SQL } from "./schema.mjs";

class FakeStatement {
  constructor(database, sql, values = []) { this.database = database; this.sql = sql; this.values = values; }
  bind(...values) { return new FakeStatement(this.database, this.sql, values); }
  async run() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return { success: true, meta: { changes: result.changes, last_row_id: result.lastInsertRowid } };
  }
  async first() { return this.database.prepare(this.sql).get(...this.values) ?? null; }
  async all() { return { success: true, results: this.database.prepare(this.sql).all(...this.values), meta: { changes: 0 } }; }
}

class FakeD1 {
  constructor() {
    this.database = new DatabaseSync(":memory:");
    this.database.exec("PRAGMA foreign_keys = ON;");
    this.database.exec(SCHEMA_SQL);
  }
  prepare(sql) { return new FakeStatement(this.database, sql); }
  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = [];
      for (const statement of statements) {
        if (/^\s*SELECT\b/iu.test(statement.sql)) {
          const row = this.database.prepare(statement.sql).get(...statement.values);
          results.push({ success: true, results: row ? [row] : [], meta: { changes: 0 } });
        } else {
          const result = this.database.prepare(statement.sql).run(...statement.values);
          results.push({ success: true, meta: { changes: result.changes, last_row_id: result.lastInsertRowid } });
        }
      }
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

test("Worker accepts same-origin and allowlisted cross-origin registration", async () => {
  const db = new FakeD1();
  const env = {
    DB: db,
    CORS_ORIGINS: "https://frontend.example",
    INITIAL_COINS: "200",
    COINS_PER_INTERVAL: "3",
    COOKIE_SAMESITE: "None",
    ASSETS: { fetch: async () => new Response("static") },
  };
  const sameOrigin = await worker.fetch(new Request("https://api.example/api/health", { headers: { Origin: "https://api.example" } }), env);
  assert.equal(sameOrigin.status, 200);
  assert.deepEqual(await sameOrigin.json(), { ok: true });
  const sameGuest = await worker.fetch(new Request("https://api.example/api/auth/guest", { method: "POST", headers: { Origin: "https://api.example" } }), env);
  assert.equal(sameGuest.status, 200);
  assert.equal((await sameGuest.clone().json()).coins, 0);
  assert.equal((await sameGuest.clone().json()).coinRate.amount, 0);
  const sameCookie = sameGuest.headers.get("set-cookie").split(";", 1)[0];
  const sameRegistered = await worker.fetch(new Request("https://api.example/api/auth/register", {
    method: "POST",
    headers: { Origin: "https://api.example", Cookie: sameCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ username: "Bob", password: "correct-horse" }),
  }), env);
  assert.equal(sameRegistered.status, 200);

  const origin = "https://frontend.example";
  const preflight = await worker.fetch(new Request("https://api.example/api/auth/guest", {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" },
  }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);

  const guest = await worker.fetch(new Request("https://api.example/api/auth/guest", { method: "POST", headers: { Origin: origin } }), env);
  assert.equal(guest.status, 200);
  assert.equal((await guest.clone().json()).coins, 0);
  assert.match(guest.headers.get("set-cookie"), /SameSite=None/);
  assert.match(guest.headers.get("set-cookie"), /Secure/);
  const cookie = guest.headers.get("set-cookie").split(";", 1)[0];
  const registered = await worker.fetch(new Request("https://api.example/api/auth/register", {
    method: "POST",
    headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ username: "Alice", password: "correct-horse" }),
  }), env);
  assert.equal(registered.status, 200);
  assert.equal(registered.headers.get("access-control-allow-origin"), origin);

  const denied = await worker.fetch(new Request("https://api.example/api/cards", { headers: { Origin: "https://other.example" } }), env);
  assert.equal(denied.status, 403);
});

test('Worker keeps static validators private and leaves API responses uncached', async () => {
  const db = new FakeD1();
  const env = {
    DB: db,
    ASSETS: {
      fetch: async (request) => new Response(request.method === 'HEAD' ? null : 'static-artwork-fixture', {
        headers: {
          'Content-Type': 'image/webp',
          'Content-Length': String('static-artwork-fixture'.length),
          ETag: '"asset-v1"',
          'Last-Modified': 'Wed, 03 Dec 2025 00:00:00 GMT',
        },
      }),
    },
  };

  const first = await worker.fetch(new Request('https://api.example/art/fixture.webp'), env);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('cache-control'), 'private, max-age=3600, must-revalidate');
  assert.equal(first.headers.get('etag'), '"asset-v1"');
  assert.equal(first.headers.get('content-length'), String('static-artwork-fixture'.length));

  const revalidated = await worker.fetch(new Request('https://api.example/art/fixture.webp', { headers: { 'If-None-Match': 'W/"asset-v1"' } }), env);
  assert.equal(revalidated.status, 304);
  assert.equal(await revalidated.text(), '');
  assert.equal(revalidated.headers.get('content-length'), null);

  const head = await worker.fetch(new Request('https://api.example/art/fixture.webp', { method: 'HEAD' }), env);
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-length'), String('static-artwork-fixture'.length));
  assert.equal(await head.text(), '');

  const method = await worker.fetch(new Request('https://api.example/art/fixture.webp', { method: 'POST' }), env);
  assert.equal(method.status, 405);
  assert.equal(method.headers.get('allow'), 'GET, HEAD');

  const api = await worker.fetch(new Request('https://api.example/api/health'), env);
  assert.equal(api.status, 200);
  assert.equal(api.headers.get('cache-control'), 'no-store');
  assert.equal(api.headers.get('etag'), null);
});
