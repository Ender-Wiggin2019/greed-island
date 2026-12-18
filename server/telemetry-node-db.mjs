/* D1-compatible adapter over Node 22 built-in `node:sqlite` for local dev & tests. */

import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_SCHEMA_PATH = path.resolve(SERVER_DIR, '../drizzle/telemetry/0001_init.sql');

class NodeD1PreparedStatement {
  constructor(sqlite, sql, params = []) {
    this.sqlite = sqlite;
    this.sql = sql;
    this.params = params;
  }

  bind(...values) {
    return new NodeD1PreparedStatement(
      this.sqlite,
      this.sql,
      values.map((v) => (v === undefined ? null : v)),
    );
  }

  async first(column) {
    const stmt = this.sqlite.prepare(this.sql);
    const row = stmt.get(...this.params);
    if (!row) return null;
    if (column !== undefined) return row[column] ?? null;
    return { ...row };
  }

  async all() {
    const stmt = this.sqlite.prepare(this.sql);
    const rows = stmt.all(...this.params).map((r) => ({ ...r }));
    return { success: true, results: rows };
  }

  async run() {
    const stmt = this.sqlite.prepare(this.sql);
    const info = stmt.run(...this.params);
    return {
      success: true,
      meta: {
        changes: Number(info?.changes ?? 0),
        last_row_id: Number(info?.lastInsertRowid ?? 0),
      },
    };
  }
}

export class NodeTelemetryD1 {
  constructor(dbPath = ':memory:', { schemaPath = DEFAULT_SCHEMA_PATH } = {}) {
    this.sqlite = new DatabaseSync(dbPath);
    this.sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    const schemaSql = readFileSync(schemaPath, 'utf8');
    this.sqlite.exec(schemaSql);
  }

  prepare(sql) {
    return new NodeD1PreparedStatement(this.sqlite, sql);
  }

  async batch(statements) {
    const results = [];
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      for (const stmt of statements) {
        const isSelect = /^\s*SELECT\b/i.test(stmt.sql);
        results.push(isSelect ? await stmt.all() : await stmt.run());
      }
      this.sqlite.exec('COMMIT');
    } catch (error) {
      try { this.sqlite.exec('ROLLBACK'); } catch { /* ignore */ }
      throw error;
    }
    return results;
  }

  close() {
    this.sqlite.close();
  }
}
