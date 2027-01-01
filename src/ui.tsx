import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { ArrowLeft, ChevronRight, Eye, EyeOff, Search, X } from "lucide-react";
import { api, type Translate, errorText } from "./api";
import { transliterate } from "./names";
import type { Bill, BusinessProfile, Product, User } from "./model";
export type Screen =
  "home" | "pos" | "loose" | "recent" | "receipts" | "customers" | "purchases" | "suppliers" | "expenses" | "products" | "reports" | "team" | "printer" | "settings" | "receipt";
export type DashWidgets = {
  kpi: boolean;
  charts: boolean;
  top: boolean;
  recent: boolean;
};
export type ToastKind = "success" | "error" | "info";
export const Context = createContext<{
  t: Translate;
  gu: boolean;
  user: User;
  products: Product[];
  business: BusinessProfile;
  setBusiness: (b: BusinessProfile) => void;
  dashWidgets: DashWidgets;
  setDashWidgets: (w: DashWidgets) => void;
  editingBill?: Bill;
  editBill: (b: Bill) => void;
  clearEditingBill: () => void;
  allowBackdated: boolean;
  setAllowBackdated: (v: boolean) => void;
  refresh: () => Promise<Product[]>;
  go: (s: Screen) => void;
  show: (b: Bill) => void;
  notice: (v: string, kind?: ToastKind) => void;
}>(null!);
export const useShop = () => useContext(Context);
export function Head({
  title,
  sub,
  action,
  back,
}: {
  title: string;
  sub?: string;
  action?: ReactNode;
  back?: () => void;
}) {
  const { t } = useShop();
  return (
    <header className="heading">
      {back && (
        <button className="icon" aria-label={t("Back", "પાછા")} onClick={back}>
          <ArrowLeft />
        </button>
      )}
      <div className="grow">
        {sub && <div className="eyebrow">{sub}</div>}
        <h1>{title}</h1>
      </div>
      {action}
    </header>
  );
}
export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  const { t } = useShop();
  async function convertAndSearch(e: React.FormEvent) {
    e.preventDefault();
    const raw = value.trim();
    if (!raw || !/[a-z]/i.test(raw)) return;
    const words = raw.match(/[a-z]+/gi) || [];
    const unique = [...new Set(words.map((w) => w.toLowerCase()))];
    await Promise.all(
      unique.map(async (w) => {
        if (guClientCache.has(w)) return;
        try {
          const res = await api<{ suggestions: string[] }>(
            "transliterate?text=" + encodeURIComponent(w),
          );
          if (Array.isArray(res?.suggestions) && res.suggestions.length) {
            guClientCache.set(w, res.suggestions);
          }
        } catch {}
      }),
    );
    const converted = convertWithCache(raw);
    if (converted && converted !== value) onChange(converted);
  }
  return (
    <form className="search" onSubmit={convertAndSearch}>
      <Search size={19} />
      <input
        type="search"
        enterKeyHint="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          className="plain"
          onClick={() => onChange("")}
          aria-label="×"
        >
          <X size={18} />
        </button>
      )}
      <button type="submit" className="search-btn">
        {t("Search", "શોધો")}
      </button>
    </form>
  );
}
export function Field({
  title,
  type,
  ...attrs
}: React.InputHTMLAttributes<HTMLInputElement> & { title: string }) {
  const [shown, show] = useState(false);
  const id = useId();
  const shop = useShop();
  if (type !== "password")
    return (
      <label>
        {title}
        <input {...attrs} type={type} />
      </label>
    );
  return (
    <div className="field">
      <label htmlFor={attrs.id || id}>{title}</label>
      <div className="password-wrap">
        <input
          {...attrs}
          id={attrs.id || id}
          type={shown ? "text" : "password"}
        />
        <button
          type="button"
          className="plain"
          aria-label={
            shown
              ? (shop?.t("Hide", "છુપાવો") ?? "Hide")
              : (shop?.t("Show", "બતાવો") ?? "Show")
          }
          onClick={() => show((v) => !v)}
        >
          {shown ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  );
}
export function Blank({ children }: { children: ReactNode }) {
  return <div className="blank">{children}</div>;
}
export function Pager({
  n,
  page,
  set,
}: {
  n: number;
  page: number;
  set: (v: number) => void;
}) {
  const { t } = useShop();
  return n <= 1 ? null : (
    <div className="row between pager">
      <button disabled={!page} onClick={() => set(page - 1)}>
        {t("Previous", "અગાઉ")}
      </button>
      <small>
        {page + 1} / {n}
      </small>
      <button disabled={page + 1 >= n} onClick={() => set(page + 1)}>
        {t("Next", "આગળ")}
        <ChevronRight size={16} />
      </button>
    </div>
  );
}
export function useData<T>(url: string) {
  const { t } = useShop();
  const [data, set] = useState<T>(),
    [error, err] = useState(""),
    [id, bump] = useState(0);
  useEffect(() => {
    let live = true;
    err("");
    api<T>(url)
      .then((v) => {
        if (live) set(v);
      })
      .catch((e) => {
        if (live) err(errorText(e, t));
      });
    return () => {
      live = false;
    };
  }, [url, id]);
  useEffect(() => {
    const onRealtime = (e: Event) => {
      const type = (e as CustomEvent<string>).detail;
      if (
        (type === "bills" && (url.startsWith("sales") || url.startsWith("my-bills"))) ||
        (type === "users" && url.startsWith("users"))
      )
        bump((i) => i + 1);
    };
    window.addEventListener("ksa-realtime", onRealtime);
    return () => window.removeEventListener("ksa-realtime", onRealtime);
  }, [url]);
  const reload = () => bump((i) => i + 1);
  const wait = error ? (
    <Blank>
      {error} <button onClick={reload}>{t("Retry", "ફરી પ્રયાસ")}</button>
    </Blank>
  ) : !data ? (
    <Blank>{t("Loading…", "લોડ થઈ રહ્યું છે…")}</Blank>
  ) : null;
  return { data, reload, wait };
}
const guClientCache = new Map<string, string[]>();
export function convertWithCache(text: string) {
  return text.trim().replace(/[a-z]+/gi, (w) => {
    const cached = guClientCache.get(w.toLowerCase());
    return cached?.[0] || transliterate(w);
  });
}
export function GujaratiInput({
  value,
  onValue,
  inputRef,
  ...attrs
}: Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "onBlur" | "onKeyDown"
> & {
  value: string;
  onValue: (next: string) => void;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const [chips, setChips] = useState<string[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const match = value.match(/([a-z]+)\s*$/i);
  const activeWord = match ? match[1] : "";
  const activeStart = match ? match.index! : -1;

  useEffect(() => {
    window.clearTimeout(timer.current);
    const key = activeWord.toLowerCase();
    if (!key) {
      setChips([]);
      return;
    }
    const localGuess = transliterate(key);
    const fallback = localGuess && localGuess !== key ? [localGuess] : [];
    const cached = guClientCache.get(key);
    if (cached) {
      setChips(cached);
      return;
    }
    setChips(fallback);
    let alive = true;
    timer.current = window.setTimeout(() => {
      api<{ suggestions: string[] }>(
        "transliterate?text=" + encodeURIComponent(activeWord),
      )
        .then((res) => {
          const list = Array.isArray(res?.suggestions) ? res.suggestions : [];
          if (list.length) {
            guClientCache.set(key, list);
            if (alive) setChips(list);
          } else if (alive) {
            setChips(fallback);
          }
        })
        .catch(() => {
          if (alive) setChips(fallback);
        });
    }, 150);
    return () => {
      alive = false;
      window.clearTimeout(timer.current);
    };
  }, [activeWord]);

  function pick(guWord: string) {
    if (!activeWord || activeStart < 0) return;
    const prefix = value.slice(0, activeStart);
    onValue(prefix + guWord + " ");
    setChips([]);
  }

  return (
    <>
      <input
        {...attrs}
        ref={inputRef}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        value={value}
        onChange={(e) => onValue(e.target.value)}
        onBlur={() => {
          const converted = convertWithCache(value);
          if (converted !== value) onValue(converted);
          setChips([]);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing)
            e.currentTarget.blur();
        }}
      />
      {chips.length > 0 && (
        <div className="gu-suggestions" role="listbox" aria-label="Gujarati suggestions">
          {chips.map((word) => (
            <button
              type="button"
              key={word}
              className="gu-chip"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(word)}
            >
              {word}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
export function find(products: Product[], q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return products;
  const terms = s.split(/\s+/);
  const guTerms = terms.map((v) =>
    /[a-z]/i.test(v) ? convertWithCache(v).toLowerCase() : v,
  );
  return products
    .filter((p) => {
      const hay = [p.code, p.gu].join(" ").toLowerCase();
      return terms.every((v, i) => hay.includes(v) || hay.includes(guTerms[i]));
    })
    .sort(
      (a, b) =>
        Number(b.code.toLowerCase() === s) - Number(a.code.toLowerCase() === s),
    );
}
