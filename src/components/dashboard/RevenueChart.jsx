import React, { useId, useLayoutEffect, useRef, useState } from "react";

const MIN_HEIGHT = 240;
const PAD = { top: 12, right: 8, bottom: 28, left: 48 };

const compact = (value) =>
  value >= 1000
    ? `${(value / 1000).toLocaleString("en-US", { maximumFractionDigits: value >= 10000 ? 0 : 1 })}k`
    : value.toLocaleString("en-US", { maximumFractionDigits: 0 });

const money = (value) => value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

const TICK_COUNT = 4;

// Picks a friendly gridline step (1, 2, 2.5 or 5 × 10^n) so every tick is a round number.
function niceMax(value) {
  if (value <= 0) return 100;
  const raw = value / TICK_COUNT;
  const exponent = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * exponent >= raw) * exponent;
  return step * TICK_COUNT;
}

function useSize(ref) {
  const [size, setSize] = useState({ width: 640, height: MIN_HEIGHT });
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const update = () =>
      setSize({ width: node.clientWidth || 640, height: Math.max(MIN_HEIGHT, node.clientHeight) });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

/** Single-series revenue bar chart with a per-bar hover tooltip. */
export default function RevenueChart({ data, currency, emptyText = "No sales in this period yet." }) {
  const wrapRef = useRef(null);
  const { width, height } = useSize(wrapRef);
  const [hover, setHover] = useState(null);
  const gradientId = `db-bar-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const max = niceMax(Math.max(0, ...data.map((d) => d.revenue)));
  const plotW = Math.max(10, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const slot = plotW / Math.max(1, data.length);
  const barW = Math.max(4, Math.min(36, slot * 0.62));
  const ticks = Array.from({ length: TICK_COUNT + 1 }, (_, i) => (max / TICK_COUNT) * i);
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.floor(plotW / 44)));
  const y = (value) => PAD.top + plotH - (value / max) * plotH;
  const hasData = data.some((d) => d.count > 0);
  const active = hover === null ? null : data[hover];

  return (
    <div className="db-chart" ref={wrapRef} onMouseLeave={() => setHover(null)}>
      <svg width={width} height={height} role="img" aria-label="Revenue over time">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#14b8a6" />
            <stop offset="100%" stopColor="#0f766e" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              className={tick === 0 ? "db-chart-base" : "db-chart-grid"}
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text className="db-chart-axis" x={PAD.left - 8} y={y(tick)} dy="0.32em" textAnchor="end">
              {compact(tick)}
            </text>
          </g>
        ))}

        {data.map((d, i) => {
          const cx = PAD.left + slot * i + slot / 2;
          const top = y(d.revenue);
          const h = Math.max(0, PAD.top + plotH - top);
          const r = Math.min(4, barW / 2, h);
          const x0 = cx - barW / 2;
          const base = PAD.top + plotH;
          return (
            <g key={d.key}>
              {h > 0 && (
                <path
                  fill={`url(#${gradientId})`}
                  className={`db-chart-bar${hover === i ? " is-active" : ""}${hover !== null && hover !== i ? " is-dim" : ""}`}
                  d={`M${x0},${base} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + barW - r} Q${x0 + barW},${top} ${x0 + barW},${top + r} V${base} Z`}
                />
              )}
              {i % labelEvery === 0 && (
                <text className="db-chart-axis" x={cx} y={height - 8} textAnchor="middle">
                  {d.label}
                </text>
              )}
              <rect
                className="db-chart-hit"
                x={PAD.left + slot * i}
                y={PAD.top}
                width={slot}
                height={plotH}
                onMouseEnter={() => setHover(i)}
              />
            </g>
          );
        })}
      </svg>

      {!hasData && (
        <div className="db-chart-empty">
          <span>{emptyText}</span>
        </div>
      )}

      {active && (
        <div
          className="db-chart-tip"
          style={{
            left: Math.min(Math.max(PAD.left + slot * hover + slot / 2, 80), width - 80),
            top: Math.max(4, y(active.revenue) - 8),
          }}
        >
          <span className="db-chart-tip-title">{active.detail}</span>
          <strong>
            {money(active.revenue)} <small>{currency}</small>
          </strong>
          <span>
            {active.count} {active.count === 1 ? "sale" : "sales"} · profit {money(active.profit)}
          </span>
        </div>
      )}

      <table className="sr-only">
        <caption>Revenue by period</caption>
        <thead>
          <tr>
            <th>Period</th>
            <th>Revenue ({currency})</th>
            <th>Sales</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <td>{d.detail}</td>
              <td>{money(d.revenue)}</td>
              <td>{d.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
