import React from "react";

export function TrendChart({ data = [], series = [], height = 210 }) {
  if (!data.length || !series.length) {
    return <div className="empty-state">暂无趋势数据</div>;
  }

  const width = 680;
  const padL = 38;
  const padR = 14;
  const padT = 14;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => series.map((s) => Number(d[s.key] || 0))),
  );
  const yTicks = [0, Math.round(maxVal / 2), maxVal];
  const xStep = data.length > 1 ? plotW / (data.length - 1) : 0;

  const pointX = (idx) => padL + (data.length === 1 ? plotW / 2 : idx * xStep);
  const pointY = (val) => padT + plotH - (Math.max(0, Number(val || 0)) / maxVal) * plotH;

  const labelStep = Math.max(1, Math.ceil(data.length / 7));

  return (
    <div>
      <svg className="svg-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="每日趋势图">
        {yTicks.map((tick, i) => {
          const y = pointY(tick);
          return (
            <g key={i}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray="3 3"
              />
              <text x={padL - 8} y={y + 4} textAnchor="end" fill="#6c758c" fontSize="10.5">
                {tick}
              </text>
            </g>
          );
        })}

        {series.map((s) => {
          const pts = data.map((d, i) => `${pointX(i).toFixed(1)},${pointY(d[s.key]).toFixed(1)}`).join(" ");
          const areaPts = `${pointX(0).toFixed(1)},${(padT + plotH).toFixed(1)} ${pts} ${pointX(data.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)}`;
          return (
            <g key={s.key}>
              {s.fill && <polygon points={areaPts} fill={s.fill} />}
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={pts}
              />
              {data.map((d, i) => (
                <circle key={i} cx={pointX(i)} cy={pointY(d[s.key])} r="3" fill={s.color}>
                  <title>{`${d.dayUtc} · ${s.label}: ${d[s.key] ?? 0}`}</title>
                </circle>
              ))}
            </g>
          );
        })}

        {data.map((d, i) => {
          if (i % labelStep !== 0 && i !== data.length - 1) return null;
          return (
            <text
              key={d.dayUtc}
              x={pointX(i)}
              y={height - 6}
              textAnchor="middle"
              fill="#6c758c"
              fontSize="10.5"
            >
              {d.dayUtc.slice(5)}
            </text>
          );
        })}
      </svg>

      <div className="chart-legend">
        {series.map((s) => (
          <span key={s.key}>
            <span className="legend-dot" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function FunnelChart({ steps = [] }) {
  if (!steps.length) return <div className="empty-state">暂无漏斗数据</div>;
  const base = Math.max(1, Number(steps[0]?.count || 0));

  return (
    <div className="funnel-list">
      {steps.map((step) => {
        const count = Number(step.count || 0);
        const pct = Math.min(100, (count / base) * 100);
        return (
          <div className="funnel-row" key={step.id}>
            <span>{step.label}</span>
            <div className="funnel-track">
              <div className="funnel-fill" style={{ width: `${pct}%` }} />
            </div>
            <span className="funnel-meta num">
              {count.toLocaleString("zh-CN")} ({pct.toFixed(1)}%)
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function BarHistogram({ items = [], color = "var(--accent)", onSelect = null }) {
  if (!items.length) return <div className="empty-state">暂无分布数据</div>;
  const max = Math.max(1, ...items.map((it) => Number(it.count || 0)));

  return (
    <div className="hist-grid">
      {items.map((it) => {
        const count = Number(it.count || 0);
        const pct = (count / max) * 100;
        const clickable = typeof onSelect === "function" && count > 0;
        return (
          <button
            key={it.bucket}
            type="button"
            className={`hist-row${clickable ? " clickable" : ""}`}
            onClick={() => clickable && onSelect(it.bucket)}
            disabled={!clickable}
          >
            <span className="hist-label mono">{it.bucket}</span>
            <div className="hist-track">
              <div className="hist-fill" style={{ width: `${pct}%`, background: color }} />
            </div>
            <span className="funnel-meta num">{count.toLocaleString("zh-CN")}</span>
          </button>
        );
      })}
    </div>
  );
}

export function BreakdownList({ items = [], labelMap = null, suffix = "" }) {
  if (!items.length) return <div className="empty-state">暂无分布</div>;
  const total = Math.max(1, items.reduce((acc, it) => acc + Number(it.count || 0), 0));

  return (
    <div className="breakdown-list">
      {items.map((it) => {
        const key = String(it.key ?? "unknown");
        const count = Number(it.count || 0);
        const pct = ((count / total) * 100).toFixed(1);
        return (
          <div className="breakdown-row" key={key}>
            <span className="mono">{labelMap?.[key] || key}</span>
            <span className="num" style={{ color: "var(--text-dim)" }}>
              {count.toLocaleString("zh-CN")}{suffix} ({pct}%)
            </span>
          </div>
        );
      })}
    </div>
  );
}
