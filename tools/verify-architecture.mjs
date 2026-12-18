#!/usr/bin/env node
/* ============================================================================
 * ARCHITECTURE BOUNDARY VERIFIER (Strict One-Way Monorepo Layering Gate)
 *
 * Enforces:
 *   1. Every workspace package under packages/* and apps/* has valid package.json
 *   2. Shared UI (`src/`) NEVER references `window.toy`, `@gi/platform-bilibili`,
 *      or `@gi/platform-mock` directly — only `@gi/runtime-contract`.
 *   3. `packages/runtime-contract` and `packages/core` NEVER import concrete
 *      platform implementations (`@gi/platform-*`, `@gi/backend-*`).
 *   4. `apps/bilibili-toy` NEVER imports `@gi/platform-web` or `@gi/backend-server`.
 *   5. `apps/self-host` NEVER imports `@gi/platform-bilibili` or `@gi/platform-mock`.
 * ============================================================================ */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");

function walkCode(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name.startsWith(".")) continue;
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) walkCode(abs, out);
    else if (/\.(js|mjs|jsx|ts|tsx)$/.test(name) && !/\.test\.|\.stories\./.test(name)) {
      out.push(abs);
    }
  }
  return out;
}

const failures = [];

function checkDir(relDir, rules, { ignoreFiles = [] } = {}) {
  const absDir = path.join(ROOT, relDir);
  for (const abs of walkCode(absDir)) {
    const rel = path.relative(ROOT, abs).split(path.sep).join("/");
    if (ignoreFiles.includes(rel)) continue;
    const text = readFileSync(abs, "utf8");
    for (const { pattern, message } of rules) {
      if (pattern.test(text)) {
        failures.push(`${rel}: ${message}`);
      }
    }
  }
}

// 1. Check required workspace packages exist
const requiredWorkspaces = [
  "packages/core",
  "packages/runtime-contract",
  "packages/backend-local",
  "packages/backend-server",
  "packages/platform-web",
  "packages/platform-bilibili",
  "packages/platform-mock",
  "packages/game-ui",
  "apps/web-release",
  "apps/bilibili-toy",
  "apps/self-host",
];
for (const ws of requiredWorkspaces) {
  if (!existsSync(path.join(ROOT, ws, "package.json"))) {
    failures.push(`Missing workspace package.json: ${ws}`);
  }
}

// 2. Shared frontend `src/` must stay 100% platform-SDK agnostic
checkDir(
  "src",
  [
    { pattern: /\bwindow\.toy\b/, message: "Shared frontend must NOT touch window.toy directly; use @gi/runtime-contract" },
    { pattern: /from\s+["']@gi\/platform-bilibili/, message: "Shared frontend must NOT import @gi/platform-bilibili" },
    { pattern: /from\s+["']@gi\/platform-mock/, message: "Shared frontend must NOT import @gi/platform-mock" },
    { pattern: /from\s+["']@gi\/platform-web/, message: "Only src/main.jsx standalone fallback may import @gi/platform-web" },
  ],
  { ignoreFiles: ["src/main.jsx"] },
);
checkDir("src", [
  { pattern: /\bwindow\.toy\b/, message: "src/main.jsx must NOT touch window.toy directly" },
  { pattern: /from\s+["']@gi\/platform-bilibili/, message: "src/main.jsx must NOT import @gi/platform-bilibili" },
]);

// 3. Pure contracts and core rules cannot depend on concrete implementations
checkDir("packages/runtime-contract/src", [
  { pattern: /from\s+["']@gi\/platform-/, message: "runtime-contract must NOT depend on concrete platform packages" },
  { pattern: /from\s+["']@gi\/backend-/, message: "runtime-contract must NOT depend on concrete backend packages" },
  { pattern: /\bwindow\.toy\b/, message: "runtime-contract must NOT touch window.toy" },
]);
checkDir("packages/core/src", [
  { pattern: /from\s+["']@gi\/platform-/, message: "core must NOT depend on platform packages" },
  { pattern: /from\s+["']@gi\/backend-/, message: "core must NOT depend on backend packages" },
  { pattern: /\bwindow\./, message: "core must remain DOM/window-free" },
]);

// 4. Channel apps cannot cross-import rival platforms
checkDir("apps/bilibili-toy/src", [
  { pattern: /from\s+["']@gi\/platform-web/, message: "apps/bilibili-toy must NOT import @gi/platform-web" },
  { pattern: /from\s+["']@gi\/backend-server/, message: "apps/bilibili-toy pure static app must NOT import @gi/backend-server" },
  { pattern: /\.\.\/\.\.\/\.\.\/src\//, message: "apps/bilibili-toy should import via workspace packages (@gi/game-ui, @gi/backend-local, @gi/core), not ../../../src/" },
]);
checkDir("apps/self-host/src", [
  { pattern: /from\s+["']@gi\/platform-bilibili/, message: "apps/self-host must NOT import @gi/platform-bilibili" },
  { pattern: /from\s+["']@gi\/platform-mock/, message: "apps/self-host must NOT import @gi/platform-mock" },
]);

if (failures.length > 0) {
  console.error(`\nArchitecture boundary check FAILED (${failures.length}):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}

console.log(`Architecture boundary check PASSED (${requiredWorkspaces.length} workspaces verified).`);
