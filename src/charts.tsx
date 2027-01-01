import { money } from "./model";

export type Slice = {
  label: string;
  value: number;
  color: string;
};

export function DonutChart({
  slices,
  centerLabel,
  centerValue,
  size = 168,
}: {
  slices: Slice[];
  centerLabel: string;
  centerValue: string;
  size?: number;
}) {
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const r = 64;
  const stroke = 22;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="donut-wrap">
      <svg
        width={size}
        height={size}
        viewBox="0 0 180 180"
        className="donut-svg"
        role="img"
        aria-label={centerLabel}
      >
        <circle
          cx="90"
          cy="90"
          r={r}
          fill="none"
          stroke="#e8edf5"
          strokeWidth={stroke}
        />
        {total > 0 &&
          slices.map((s) => {
            if (s.value <= 0) return null;
            const frac = s.value / total;
            const dash = frac * c;
            const el = (
              <circle
                key={s.label}
                cx="90"
                cy="90"
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={stroke}
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 90 90)"
                strokeLinecap="butt"
              />
            );
            offset += dash;
            return el;
          })}
        <text
          x="90"
          y="85"
          textAnchor="middle"
          className="donut-center-label"
        >
          {centerLabel}
        </text>
        <text
          x="90"
          y="108"
          textAnchor="middle"
          className="donut-center-val"
        >
          {centerValue}
        </text>
      </svg>
      <div className="donut-legend">
        {slices.map((s) => {
          const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
          return (
            <div className="legend-row" key={s.label}>
              <span className="legend-dot" style={{ background: s.color }} />
              <span className="grow">{s.label}</span>
              <b>{money(s.value)}</b>
              <small>{pct}%</small>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export type BarDatum = {
  label: string;
  cash: number;
  online: number;
};

export function StackedBarChart({
  data,
  cashLabel,
  onlineLabel,
}: {
  data: BarDatum[];
  cashLabel: string;
  onlineLabel: string;
}) {
  const max = Math.max(
    1,
    ...data.map((d) => d.cash + d.online),
  );
  if (!data.length) return null;

  return (
    <div className="bar-chart">
      <div className="bar-chart-legend">
        <span>
          <i style={{ background: "#14284b" }} /> {cashLabel}
        </span>
        <span>
          <i style={{ background: "#0ea5a4" }} /> {onlineLabel}
        </span>
      </div>
      <div className="bar-grid">
        {data.map((d) => {
          const total = d.cash + d.online;
          const totalPct = Math.max(total > 0 ? 4 : 0, (total / max) * 100);
          const cashPct = total > 0 ? (d.cash / total) * 100 : 0;
          const onlinePct = total > 0 ? (d.online / total) * 100 : 0;
          return (
            <div
              className="bar-col"
              key={d.label}
              title={`${d.label}: ${money(total)} (${cashLabel} ${money(d.cash)}, ${onlineLabel} ${money(d.online)})`}
            >
              <div className="bar-track">
                <div className="bar-stack" style={{ height: `${totalPct}%` }}>
                  {d.online > 0 && (
                    <div
                      className="bar-seg"
                      style={{ height: `${onlinePct}%`, background: "#0ea5a4" }}
                    />
                  )}
                  {d.cash > 0 && (
                    <div
                      className="bar-seg"
                      style={{ height: `${cashPct}%`, background: "#14284b" }}
                    />
                  )}
                </div>
              </div>
              <small className="bar-label">{d.label}</small>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function HorizontalBars({
  rows,
  formatVal,
}: {
  rows: { label: string; sub?: string; value: number; color?: string }[];
  formatVal: (v: number) => string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="hbars">
      {rows.map((r) => (
        <div className="hbar-row" key={r.label + (r.sub || "")}>
          <div className="row between" style={{ gap: 8 }}>
            <div className="grow truncate">
              <b>{r.label}</b>
              {r.sub && <small> · {r.sub}</small>}
            </div>
            <b>{formatVal(r.value)}</b>
          </div>
          <div className="hbar-track">
            <div
              className="hbar-fill"
              style={{
                width: `${Math.max(4, (r.value / max) * 100)}%`,
                background: r.color || "#14284b",
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
