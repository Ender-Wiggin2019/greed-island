#!/usr/bin/env node
/* Admin CLI utility to generate a batch of invisible, single-use recovery codes
 * across the preset tiers (150, 200, 300, 500, 1000 J).
 *
 * Outputs:
 *   1. SQL file containing ONLY salted SHA-256 hashes + masked last-4 hints
 *      (safe to execute via `wrangler d1 execute <db> --remote --file=<sql>`).
 *   2. Plaintext master sheet saved strictly to a local admin path OUTSIDE git.
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import {
  RECOVERY_TIERS,
  generateRecoveryCode,
  hashRecoveryCode,
  maskRecoveryCode,
  tierLabelForCoins,
} from '../server/recovery-codes.mjs';

function parseArg(name, fallback) {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

function sqlQuote(str) {
  return `'${String(str).replaceAll("'", "''")}'`;
}

async function main() {
  const perTier = Math.max(1, Math.min(50, Math.floor(Number(parseArg('per-tier', '10')) || 10)));
  const tiersRaw = parseArg('tiers', RECOVERY_TIERS.join(','));
  const tiers = tiersRaw
    .split(',')
    .map((x) => Math.floor(Number(x.trim())))
    .filter((n) => Number.isSafeInteger(n) && n >= 10 && n <= 100_000);
  const sqlOut = parseArg('sql-out', '');
  const sheetOut = parseArg('sheet-out', '');
  const note = parseArg('note', '预设管理员补偿批次');
  const recoverUrl = parseArg('url', 'https://hxh-test.ender-wiggin.com/#recover');

  if (!sqlOut || !sheetOut) {
    console.error('Usage: node tools/seed-recovery-codes.mjs --sql-out=/tmp/seed.sql --sheet-out=/path/to/codes.txt [--per-tier=10] [--url=...]');
    process.exit(1);
  }

  const now = Date.now();
  const sqlLines = [];
  const sheetLines = [
    '# 贪婪之岛 · 管理员专用一次性补偿恢复码清单（严禁提交至 Git 或公开分享整份文件）',
    `# 生成时间：${new Date(now).toISOString()}`,
    `# 玩家恢复页面：${recoverUrl}`,
    '# 规则：每枚恢复码全局一次性有效；玩家核销后将覆盖当前存档、发放精准档位金币，保留免费 022 首包（不重复发 +100 见面礼）。',
    '',
  ];

  let total = 0;
  for (const coins of tiers) {
    const label = tierLabelForCoins(coins);
    sheetLines.push(`## 【${coins} 金币档】${label}（共 ${perTier} 枚）`);
    for (let i = 1; i <= perTier; i += 1) {
      const code = generateRecoveryCode();
      const codeHash = await hashRecoveryCode(code);
      const codeHint = maskRecoveryCode(code);
      sqlLines.push(
        `INSERT OR IGNORE INTO recovery_codes (code_hash, code_hint, coins, tier_label, note, created_by, created_at) VALUES (${sqlQuote(codeHash)}, ${sqlQuote(codeHint)}, ${coins}, ${sqlQuote(label)}, ${sqlQuote(note)}, 'Ender', ${now});`,
      );
      sheetLines.push(`${String(i).padStart(2, '0')}. ${code}   # 尾号 ${codeHint.slice(-4)} · ${coins} J`);
      total += 1;
    }
    sheetLines.push('');
  }

  mkdirSync(path.dirname(path.resolve(sqlOut)), { recursive: true });
  mkdirSync(path.dirname(path.resolve(sheetOut)), { recursive: true });
  writeFileSync(sqlOut, `${sqlLines.join('\n')}\n`, 'utf8');
  writeFileSync(sheetOut, `${sheetLines.join('\n')}\n`, { encoding: 'utf8', mode: 0o600 });

  console.log(JSON.stringify({ ok: true, total, tiers, perTier, sqlOut, sheetOut }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
