import type { ReactNode } from "react";

export function PaymentSelector<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div className="dk-seg" role="group" aria-label={ariaLabel}>
      {options.map((opt) => (
        <button
          type="button"
          key={opt.value}
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
        >
          {opt.icon}
          <span>{opt.label}</span>
        </button>
      ))}
    </div>
  );
}

export function BillingCart({
  title,
  countLabel,
  totalLabel,
  totalValue,
  children,
  action,
}: {
  title: string;
  countLabel?: string;
  totalLabel: string;
  totalValue: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <aside className="dk-cart">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <strong style={{ fontSize: "var(--text-lg)" }}>{title}</strong>
        {countLabel && <span className="dk-badge">{countLabel}</span>}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, minHeight: 0, overflowY: "auto" }}>
        {children}
      </div>
      <div className="dk-cart-total">
        <span>{totalLabel}</span>
        <strong>{totalValue}</strong>
      </div>
      {action}
    </aside>
  );
}
