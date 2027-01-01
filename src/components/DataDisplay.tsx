import type { ReactNode } from "react";
import { Badge } from "./Primitives";

export function MetricCard({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="dk-metric">
      <div className="dk-metric-head">
        <span>{label}</span>
        {icon}
      </div>
      <div className="dk-metric-val">{value}</div>
      {sub && <div className="dk-metric-sub">{sub}</div>}
    </div>
  );
}

export function ProductCard({
  title,
  meta,
  price,
  badge,
  selected,
  onClick,
}: {
  title: string;
  meta: string;
  price: string;
  badge?: string;
  selected?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`dk-product-card ${selected ? "selected" : ""}`}
      onClick={onClick}
    >
      <strong style={{ fontSize: "var(--text-base)", lineHeight: 1.35 }}>
        {title}
      </strong>
      <small style={{ color: "var(--color-text-muted)", fontSize: "var(--text-xs)" }}>
        {meta}
      </small>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", marginTop: "auto" }}>
        <strong className="dk-num" style={{ color: "var(--color-primary-hover)" }}>
          {price}
        </strong>
        {badge && <Badge tone="primary">{badge}</Badge>}
      </div>
    </button>
  );
}

export type Column<T> = {
  key: string;
  header: string;
  align?: "left" | "right";
  render: (row: T) => ReactNode;
};

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  empty,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  empty?: ReactNode;
}) {
  if (!rows.length && empty) return <>{empty}</>;
  return (
    <div className="dk-table-wrap">
      <table className="dk-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={c.align === "right" ? "right" : undefined}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((c) => (
                <td key={c.key} className={c.align === "right" ? "right" : undefined}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MobileListCard({
  leading,
  title,
  subtitle,
  trailing,
  onClick,
}: {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      className="dk-list-card"
      onClick={onClick}
      style={onClick ? { cursor: "pointer" } : undefined}
    >
      {leading}
      <div className="dk-list-card-meta">
        <div className="dk-list-card-title">{title}</div>
        {subtitle && <div className="dk-list-card-sub">{subtitle}</div>}
      </div>
      {trailing}
    </Tag>
  );
}

export function DateRangeFilter({
  from,
  to,
  max,
  onFrom,
  onTo,
  presets,
}: {
  from: string;
  to: string;
  max?: string;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
  presets?: ReactNode;
}) {
  return (
    <div className="dk-date-filter">
      {presets}
      <input
        type="date"
        aria-label="From date"
        value={from}
        max={to}
        onChange={(e) => e.target.value && onFrom(e.target.value)}
      />
      <span style={{ color: "var(--color-text-muted)", fontSize: "var(--text-xs)" }}>→</span>
      <input
        type="date"
        aria-label="To date"
        value={to}
        min={from}
        max={max}
        onChange={(e) => e.target.value && onTo(e.target.value)}
      />
    </div>
  );
}
