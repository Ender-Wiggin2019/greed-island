import React from "react";
import { MasterEggGlyph, VaultGlyph } from "../IslandGlyphs";

/* ============================================================================
 * SLOT BADGES — the tiny read-outs that sit on a card in the Book! pockets.
 *   GrowthTag  Lv badge (eggs: egg glyph → 「觉醒」) + thin exp bar + exp/next
 *   VaultTag   vault glyph + fill (pips for small charge counts, else a bar)
 *   RoleChip   what the card does on 开库: blue-gold +N (加) / flame ×N (乘)
 * Pure presentational; styles live in styles/greed-book.css (.gb-grow /
 * .gb-vault / .gb-role). Numbers only — no sentences on the card itself.
 * ============================================================================ */

const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

export const fmtNum = (n) => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
};

/** Level badge + exp bar for one growthView (book-engine). */
export function GrowthTag({ growth, className = "" }) {
  if (!growth) return null;
  const egg = Boolean(growth.egg);
  const awake = Boolean(growth.awakened);
  const maxed = growth.nextExp == null;
  const p = awake || maxed ? 1 : clamp01(growth.progress);
  const hasStep = growth.stepNeed != null && growth.stepCopies != null;
  const count = maxed ? "满" : hasStep ? `${growth.stepCopies}/${growth.stepNeed}` : `${growth.exp}/${growth.nextExp}`;
  const label = egg
    ? awake
      ? `${growth.label || "孵化"} · 已破壳`
      : `孵化 ${count} 张`
    : `Lv.${growth.level} · 同名张数 ${count}${maxed ? "" : " 张"}`;
  return (
    <span
      className={["gb-grow", egg ? "is-egg" : "", awake ? "is-awake" : "", maxed ? "is-max" : "", className].filter(Boolean).join(" ")}
      role="img"
      aria-label={label}
      title={label}
    >
      <b className="gb-grow-lv">
        {egg ? awake ? "觉醒" : <MasterEggGlyph size={10} /> : `Lv.${growth.level}`}
      </b>
      <span className="gb-grow-bar" aria-hidden="true">
        <i style={{ transform: `scaleX(${p})` }} />
      </span>
      {!(egg && awake) && <em className="gb-grow-n" aria-hidden="true">{count}</em>}
    </span>
  );
}

/** Fill indicator for one VaultView (book-engine computeVaultViews). */
export function VaultTag({ vault, className = "" }) {
  if (!vault) return null;
  const byAmount = Number(vault.maxAmount) > 0;
  const max = byAmount ? vault.maxAmount : vault.maxUnits;
  const p = clamp01((byAmount ? vault.amount : vault.units) / (max || 1));
  const pips = (vault.kind === "charges" || vault.kind === "tree") && vault.maxUnits > 0 && vault.maxUnits <= 6;
  const label = `${vault.name} · ${vault.progressText || ""}${vault.ready ? " · 可领" : ""}`;
  return (
    <span
      className={["gb-vault", `is-${vault.kind}`, vault.ready ? "is-ready" : "", vault.frozen ? "is-frozen" : "", className].filter(Boolean).join(" ")}
      role="img"
      aria-label={label}
      title={label}
    >
      <VaultGlyph kind={vault.kind} size={10} />
      {pips ? (
        <span className="gb-vault-pips" aria-hidden="true">
          {Array.from({ length: vault.maxUnits }, (_, i) => (
            <i key={i} className={i < vault.units ? "is-on" : ""} />
          ))}
        </span>
      ) : (
        <span className="gb-vault-bar" aria-hidden="true">
          <i style={{ transform: `scaleX(${p})` }} />
        </span>
      )}
    </span>
  );
}

/**
 * Harvest role of one slot, aggregated from simulateVaultHarvest preview steps:
 * role = { base, multAdd, x, hits }. Multiplier first (flame), else base (blue-gold).
 */
export function roleParts(role) {
  if (!role) return [];
  const parts = [];
  const x = Number(role.x) || 1;
  const multAdd = Number(role.multAdd) || 0;
  const base = Number(role.base) || 0;
  if (Math.abs(x - 1) > 0.001) parts.push({ kind: "mult", text: `×${fmtNum(x)}` });
  else if (Math.abs(multAdd) > 0.001) parts.push({ kind: "mult", text: `${multAdd > 0 ? "+" : ""}${fmtNum(multAdd)}倍` });
  if (Math.abs(base) >= 0.05) {
    parts.push({ kind: base < 0 ? "minus" : "add", text: `${base > 0 ? "+" : ""}${fmtNum(base)}` });
  }
  // The add chip reads first (left → right: 加 then 乘).
  return parts.sort((a, b) => (a.kind === "mult") - (b.kind === "mult"));
}

export function RoleChip({ role, className = "" }) {
  const parts = roleParts(role);
  if (parts.length === 0) return null;
  const hits = Number(role.hits) || 1;
  const label = `开库 ${parts.map((p) => p.text).join(" ")}${hits > 1 ? ` · 触发 ${hits} 次` : ""}`;
  return (
    <span className={["gb-role", hits > 1 ? "is-multi" : "", className].filter(Boolean).join(" ")} role="img" aria-label={label} title={label}>
      {parts.map((p, i) => (
        <b key={p.kind} className={`gb-role-chip is-${p.kind}${i > 0 ? " is-second" : ""}`}>
          {p.text}
        </b>
      ))}
      {hits > 1 && <small className="gb-role-hits">{hits}次</small>}
    </span>
  );
}
