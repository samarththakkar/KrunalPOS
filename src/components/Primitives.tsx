import {
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { Search, X } from "lucide-react";

export function Button({
  variant = "default",
  size = "md",
  full = false,
  className = "",
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "danger" | "ghost";
  size?: "sm" | "md";
  full?: boolean;
}) {
  const cls = [
    "dk-btn",
    variant !== "default" ? `dk-btn-${variant}` : "",
    size === "sm" ? "dk-btn-sm" : "",
    full ? "dk-btn-full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return <button type={type} className={cls} {...rest} />;
}

export function Input({
  label,
  hint,
  id: providedId,
  className = "",
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  hint?: string;
}) {
  const autoId = useId();
  const id = providedId || autoId;
  return (
    <div className="dk-field">
      {label && (
        <label htmlFor={id} className="dk-field-label">
          {label}
        </label>
      )}
      <input id={id} className={`dk-input ${className}`} {...rest} />
      {hint && <small style={{ color: "var(--color-text-muted)" }}>{hint}</small>}
    </div>
  );
}

export function Select({
  label,
  id: providedId,
  className = "",
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
}) {
  const autoId = useId();
  const id = providedId || autoId;
  return (
    <div className="dk-field">
      {label && (
        <label htmlFor={id} className="dk-field-label">
          {label}
        </label>
      )}
      <select id={id} className={`dk-select ${className}`} {...rest}>
        {children}
      </select>
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  onClear,
  action,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  onClear?: () => void;
  action?: ReactNode;
}) {
  return (
    <div className="dk-search">
      <Search size={18} style={{ color: "var(--color-text-muted)", flex: "none" }} />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          className="dk-icon-btn"
          style={{ width: 32, height: 32, minHeight: 32 }}
          aria-label="Clear search"
          onClick={() => {
            onChange("");
            onClear?.();
          }}
        >
          <X size={16} />
        </button>
      )}
      {action}
    </div>
  );
}

export function Badge({
  tone = "default",
  children,
}: {
  tone?: "default" | "primary" | "success" | "accent" | "error";
  children: ReactNode;
}) {
  return (
    <span className={`dk-badge ${tone !== "default" ? `dk-badge-${tone}` : ""}`}>
      {children}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="dk-empty">
      {icon}
      <strong>{title}</strong>
      {description && <small>{description}</small>}
      {action}
    </div>
  );
}

export function SkeletonLoader({ rows = 3 }: { rows?: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }} aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="dk-skeleton"
          style={{ width: i === rows - 1 ? "72%" : "100%", height: 18 }}
        />
      ))}
    </div>
  );
}

export function Toast({
  message,
  kind = "info",
  onClose,
}: {
  message: string;
  kind?: "info" | "success" | "error";
  onClose: () => void;
}) {
  return (
    <div className={`dk-toast dk-toast-${kind}`} role="status" aria-live="polite">
      <span style={{ flex: 1 }}>{message}</span>
      <button
        type="button"
        className="dk-icon-btn"
        style={{ width: 28, height: 28, minHeight: 28, color: "inherit" }}
        aria-label="Close notification"
        onClick={onClose}
      >
        <X size={16} />
      </button>
    </div>
  );
}
