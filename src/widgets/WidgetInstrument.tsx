import React from "react";
import type { WidgetRuntimeView } from "../domain/types.ts";
import { Coin, Coins } from "../components/Coin.jsx";
import { WidgetGlyph } from "../components/IslandGlyphs.jsx";
import { LUCK_TIERS, luckTierIndex, type TilePresentation } from "./widget-presentation.ts";
import { useI18n } from "../i18n/react.jsx";
import "../i18n/dict-ui-book.js";

/**
 * Physical "instrument" faces for the Book! workbench tiles. Each kind reads
 * like a real object (coin sockets, casino chips, stamp cells, a glass tube,
 * a clock face, an egg in a nest, a night dial, a bankbook) so the tile
 * explains itself without words.
 */

interface InstrumentProps {
  view: WidgetRuntimeView;
  p: TilePresentation;
  /** Local hour 0-23 (for the 020 night dial). */
  hour?: number;
  size?: "tile" | "sheet";
}

function Readout({ children, hot = false }: { children: React.ReactNode; hot?: boolean }) {
  return <span className={"gi-inst-read" + (hot ? " is-hot" : "")}>{children}</span>;
}

function Count({ value, max, unit }: { value: number; max: number; unit: string }) {
  const { tx } = useI18n();
  const unitText = unit ? tx(unit) : "";
  return (
    <>
      <b>{value}</b>
      {max > 0 && <small>/{max}</small>}
      {unitText && <em>{unitText}</em>}
    </>
  );
}

/* ---------- Coin sockets (treasury producers) ---------- */
function Vault({ p }: InstrumentProps) {
  const { t } = useI18n();
  const sockets = Array.from({ length: Math.min(8, p.max) }, (_, i) => i);
  return (
    <div className="gi-inst gi-inst--vault" role="img" aria-label={t("已攒 {val} 份，最多 {max} 份", { val: p.value, max: p.max })}>
      <div className="gi-inst-well">
        {sockets.map((i) => {
          const full = i < p.value;
          const filling = !full && i === p.value && p.partial > 0;
          return (
            <span
              key={i}
              className={"gi-socket" + (full ? " is-full" : "") + (filling ? " is-filling" : "")}
              style={filling ? ({ "--p": `${Math.round(p.partial * 360)}deg` } as React.CSSProperties) : undefined}
            >
              {full && <Coin size="sm" />}
            </span>
          );
        })}
      </div>
      <Readout hot={p.value > 0}>
        <Count value={p.value} max={p.max} unit={p.unit} />
      </Readout>
    </div>
  );
}

/* ---------- Casino chips / consumable stock ---------- */
function Chips({ p, view }: InstrumentProps) {
  const { t, tx } = useI18n();
  const chips = Array.from({ length: Math.min(10, p.max) }, (_, i) => i);
  return (
    <div className="gi-inst gi-inst--chips" role="img" aria-label={t("剩余 {val}/{max} {unit}", { val: p.value, max: p.max, unit: tx(p.unit) })}>
      <div className="gi-inst-well">
        {chips.map((i) => (
          <span key={i} className={"gi-chiptoken" + (i < p.value ? " is-full" : "") + (view.cardId === "025" ? " is-dice" : "")}>
            <i />
          </span>
        ))}
      </div>
      <Readout hot={p.value > 0}>
        <Count value={p.value} max={p.max} unit={p.unit} />
      </Readout>
    </div>
  );
}

/* ---------- Stamp / ember / map cells ---------- */
function Cells({ p, view }: InstrumentProps) {
  const { tx } = useI18n();
  const cells = Array.from({ length: p.max }, (_, i) => i);
  const shape = view.cardId === "027" ? "stamp" : view.cardId === "102" ? "ticket" : "ember";
  const unitText = p.unit ? tx(p.unit) : "";
  return (
    <div className={"gi-inst gi-inst--cells is-" + shape} role="img" aria-label={unitText ? `${p.value}/${p.max} ${unitText}` : `${p.value}/${p.max}`}>
      <div className="gi-inst-well">
        {cells.map((i) => (
          <span key={i} className={"gi-cell" + (i < p.value ? " is-full" : "")}>
            <i className="gi-sparkle" />
          </span>
        ))}
      </div>
      <Readout hot={p.value >= p.max}>
        <Count value={p.value} max={p.max} unit={p.unit} />
      </Readout>
    </div>
  );
}

/* ---------- Glass tube gauge ---------- */
function Gauge({ p, view }: InstrumentProps) {
  const { tx } = useI18n();
  const ratio = Math.max(0, Math.min(1, view.progressRatio));
  const coinValue = view.cardId === "076" || view.cardId === "089";
  const progressText = view.progressLabel ? tx(view.progressLabel) : "";
  return (
    <div className="gi-inst gi-inst--gauge" role="img" aria-label={progressText}>
      <div className="gi-inst-well gi-tube">
        <span className="gi-tube-fill" style={{ width: `${Math.round(ratio * 100)}%` }}>
          {view.cardId === "004" && ratio > 0.12 && <span className="gi-tube-bubbles" aria-hidden="true"><i /><i /><i /></span>}
        </span>
        <span className="gi-tube-ticks" aria-hidden="true" />
      </div>
      <Readout hot={ratio >= 1}>
        {coinValue ? (
          p.value > 0 ? <Coins value={p.value} sign="+" /> : <small>{progressText || "—"}</small>
        ) : (
          <Count value={p.value} max={p.max} unit={p.unit} />
        )}
      </Readout>
    </div>
  );
}

/* ---------- Clock face (cooldown / long charge) ---------- */
function Dial({ p, view }: InstrumentProps) {
  const { t } = useI18n();
  const ratio = Math.max(0, Math.min(1, view.progressRatio));
  const ready = p.attention;
  return (
    <div className="gi-inst gi-inst--dial" role="img" aria-label={ready ? t("已就绪") : t("进度 {pct}%", { pct: Math.round(ratio * 100) })}>
      <span className={"gi-clock" + (ready ? " is-ready" : "")} style={{ "--p": `${Math.round(ratio * 360)}deg` } as React.CSSProperties}>
        <i className="gi-clock-hand" style={{ transform: `rotate(${Math.round(ratio * 360)}deg)` }} />
        <b className="gi-clock-hub" />
      </span>
      <div className="gi-inst-well gi-tube is-thin">
        <span className="gi-tube-fill" style={{ width: `${Math.round(ratio * 100)}%` }} />
      </div>
      <Readout hot={ready}>{ready ? <b>{t("就绪")}</b> : <><b>{Math.round(ratio * 100)}</b><em>%</em></>}</Readout>
    </div>
  );
}

/* ---------- Incubator egg with crack stages ---------- */
function EggFace({ ratio, hatched, ready }: { ratio: number; hatched: boolean; ready: boolean }) {
  const stage = hatched ? 4 : ready ? 3 : ratio >= 0.65 ? 2 : ratio >= 0.3 ? 1 : 0;
  return (
    <svg className={"gi-egg is-stage-" + stage} viewBox="0 0 40 44" aria-hidden="true">
      <ellipse className="gi-egg-nest" cx="20" cy="38" rx="16" ry="5" />
      {hatched ? (
        <>
          <path className="gi-egg-shell" d="M7 27 L10 24 L13 27 L17 23 L20 27 L23 23 L27 27 L30 24 L33 27 C33 35 27 40 20 40 C13 40 7 35 7 27Z" />
          <path className="gi-egg-star" d="M20 4 L22.4 11.6 L30 14 L22.4 16.4 L20 24 L17.6 16.4 L10 14 L17.6 11.6Z" />
        </>
      ) : (
        <>
          <path className="gi-egg-shell" d="M20 4 C28 4 33 16 33 25 C33 34 27 40 20 40 C13 40 7 34 7 25 C7 16 12 4 20 4Z" />
          <path className="gi-egg-spot" d="M14 18 l3 -2 l2 3 l-3 2Z M24 28 l3 -1 l1 3 l-3 1Z" />
          {stage >= 1 && <path className="gi-egg-crack" d="M12 22 L16 24 L14 27 L18 29" />}
          {stage >= 2 && <path className="gi-egg-crack" d="M27 14 L24 18 L28 20 L25 24" />}
          {stage >= 3 && <path className="gi-egg-crack" d="M9 26 L14 25 L17 30 L22 27 L26 31 L31 26" />}
        </>
      )}
    </svg>
  );
}

function Egg({ p, view }: InstrumentProps) {
  const { t } = useI18n();
  const ratio = p.max > 0 ? p.value / p.max : 0;
  const isStone = view.cardId === "007";
  const ticks = Array.from({ length: isStone ? 6 : 12 }, (_, i) => i);
  const lit = Math.round(ratio * ticks.length);
  return (
    <div className="gi-inst gi-inst--egg" role="img" aria-label={p.dormant ? t("已破壳") : t("孵化 {val}/{max}", { val: p.value, max: p.max })}>
      <EggFace ratio={ratio} hatched={p.dormant} ready={p.attention && ratio >= 1} />
      <div className="gi-inst-well gi-egg-ticks">
        {ticks.map((i) => (
          <i key={i} className={i < lit ? "is-lit" : ""} />
        ))}
      </div>
      <Readout hot={ratio >= 1}>
        {p.dormant ? <b>{t("觉醒")}</b> : isStone ? <><b>{p.value}</b><em>%</em></> : <Count value={p.value} max={p.max} unit="" />}
      </Readout>
    </div>
  );
}

/* ---------- 020 night dial: 0–7 o'clock window ---------- */
function Sleep({ view, hour = new Date().getHours() }: InstrumentProps) {
  const { t } = useI18n();
  const angle = (hour / 24) * 360;
  const eligible = view.ready;
  const claimed = view.progressLabel === "已领";
  return (
    <div className="gi-inst gi-inst--sleep" role="img" aria-label={t("凌晨 0 到 7 点的安眠时段")}>
      <span className="gi-night-dial">
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="17" className="gi-night-face" />
          {/* 0h..7h arc (0h at top) */}
          <path className="gi-night-arc" d="M20 20 L20 3 A17 17 0 0 1 36.4 15.6 Z" />
          <path className="gi-night-moon" d="M27 9.5 a4 4 0 1 0 3.6 5.6 a3.2 3.2 0 1 1 -3.6 -5.6Z" />
          <line x1="20" y1="20" x2="20" y2="7" className="gi-night-hand" transform={`rotate(${angle} 20 20)`} />
          <circle cx="20" cy="20" r="2.2" className="gi-night-hub" />
        </svg>
      </span>
      <div className="gi-night-legend">
        <span><i className="is-night" />{t("安眠时段 0–7 点")}</span>
        <span><i className="is-now" />{t("现在 {hour}:00", { hour: String(hour).padStart(2, "0") })}</span>
      </div>
      <Readout hot={eligible}>
        {eligible ? <Coins value={Number(view.progressLabel.replace(/\D/g, "")) || 0} sign="+" /> : <b>{claimed ? t("已领") : t("今晚")}</b>}
      </Readout>
    </div>
  );
}

/* ---------- 013 luck bankbook ---------- */
export function PassbookMeter({ luck, size = "tile" }: { luck: number; size?: "tile" | "sheet" }) {
  const { t, tx } = useI18n();
  const v = Math.max(0, Math.min(100, Math.floor(Number(luck) || 0)));
  const tier = luckTierIndex(v);
  return (
    <div className={"gi-pbmeter is-" + size + " is-tier-" + tier} role="img" aria-label={t("奇运积蓄 {val}/100 · {tier}", { val: v, tier: tx(LUCK_TIERS[tier].name) })}>
      <div className="gi-pbmeter-track">
        <span className="gi-pbmeter-fill" style={{ width: `${v}%` }} />
        {LUCK_TIERS.map((tierStop, i) => (
          <span key={tierStop.at} className={"gi-pbmeter-stop" + (v >= tierStop.at ? " is-on" : "") + (i === tier ? " is-here" : "")} style={{ left: `${tierStop.at}%` }} />
        ))}
      </div>
      {size === "sheet" && (
        <div className="gi-pbmeter-labels" aria-hidden="true">
          {LUCK_TIERS.map((tierStop, i) => (
            <em key={tierStop.at} className={i === tier ? "is-here" : ""} style={{ left: `${tierStop.at}%` }}>
              {tx(tierStop.name)}
            </em>
          ))}
        </div>
      )}
    </div>
  );
}

function Passbook({ p }: InstrumentProps) {
  return (
    <div className="gi-inst gi-inst--passbook">
      <PassbookMeter luck={p.value} />
      <Readout hot={p.value >= 100}>
        <b>{p.value}</b>
        <small>/100</small>
      </Readout>
    </div>
  );
}

/* ---------- Always-available workshop ---------- */
function Tool({ view }: InstrumentProps) {
  const { t, tx } = useI18n();
  return (
    <div className="gi-inst gi-inst--tool">
      <span className="gi-tool-badge" aria-hidden="true">
        <WidgetGlyph name={view.manifest.icon} size={18} />
      </span>
      <span className="gi-tool-note">{view.progressLabel ? tx(view.progressLabel) : t("随时可用")}</span>
    </div>
  );
}

export default function WidgetInstrument(props: InstrumentProps) {
  switch (props.p.instrument) {
    case "vault":
      return <Vault {...props} />;
    case "chips":
      return <Chips {...props} />;
    case "cells":
      return <Cells {...props} />;
    case "gauge":
      return <Gauge {...props} />;
    case "dial":
      return <Dial {...props} />;
    case "egg":
      return <Egg {...props} />;
    case "sleep":
      return <Sleep {...props} />;
    case "passbook":
      return <Passbook {...props} />;
    default:
      return <Tool {...props} />;
  }
}
