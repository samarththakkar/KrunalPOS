import { createRoot } from "react-dom/client";
import { useEffect, useState, useRef, type FormEvent } from "react";
import { io } from "socket.io-client";
import {
  LayoutDashboard,
  Package,
  ReceiptText,
  Users,
  Printer,
  ShoppingBag,
  LogOut,
  Plus,
  WifiOff,
  ArrowRight,
  RotateCw,
  X,
  Menu,
  Settings,
  Download,
} from "lucide-react";
import {
  api,
  origin,
  native,
  isIOS,
  APP_VERSION,
  checkAppUpdate,
  type UpdateInfo,
  session,
  errorText,
} from "./api";
import { Context, Field, type Screen, type ToastKind } from "./ui";
import { type User, type Product, type Bill } from "./model";
import { Owner, Products, Team } from "./owner";
import { POS, MyBills } from "./pos";
import { PrinterPage, Receipt } from "./printer";
import "./style.css";
const tr = (g: boolean) => (a: string, b: string) => (g ? b : a);
function Brand({ gu }: { gu: boolean }) {
  return (
    <div className="brand">
      <img src="/logo.svg" alt="" />
      <div>
        {gu ? "કૃણાલ સેલ્સ એજન્સી" : "Krunal Sales Agency"}
        <small>{gu ? "પશુદાણ વેચાણ કેન્દ્ર" : "CATTLE FEED • RETAIL"}</small>
      </div>
    </div>
  );
}
type TextSize = "sm" | "md" | "lg" | "xl";
const TEXT_SIZES: readonly TextSize[] = ["sm", "md", "lg", "xl"];
function readTextSize(): TextSize {
  const v = localStorage.getItem("textSize") as TextSize | null;
  return v && TEXT_SIZES.includes(v) ? v : "md";
}
const TEXT_SCALE_MAP: Record<TextSize, string> = {
  sm: "0.88",
  md: "1",
  lg: "1.12",
  xl: "1.24",
};
function applyTextSize(size: TextSize) {
  document.documentElement.dataset.textSize = size;
  document.documentElement.style.setProperty("--text-scale", TEXT_SCALE_MAP[size]);
  localStorage.setItem("textSize", size);
}
function SettingsPage({
  t,
  gu,
  toggle,
  owner,
  textSize,
  setTextSize,
  allowBackdated,
  setAllowBackdated,
  update,
  onCheckUpdate,
  checkingUpdate,
}: {
  t: (a: string, b: string) => string;
  gu: boolean;
  toggle: () => void;
  owner: boolean;
  textSize: TextSize;
  setTextSize: (s: TextSize) => void;
  allowBackdated: boolean;
  setAllowBackdated: (v: boolean) => void;
  update: UpdateInfo | null;
  onCheckUpdate: () => void;
  checkingUpdate: boolean;
}) {
  const options: { key: TextSize; label: string; pct: string }[] = [
    { key: "sm", label: t("Small", "નાના"), pct: "88%" },
    { key: "md", label: t("Normal", "સામાન્ય"), pct: "100%" },
    { key: "lg", label: t("Large", "મોટા"), pct: "112%" },
    { key: "xl", label: t("Extra Large", "ખૂબ મોટા"), pct: "124%" },
  ];
  return (
    <div className="stack">
      <header className="heading">
        <div className="grow">
          <div className="eyebrow">{t("Preferences", "પસંદગીઓ")}</div>
          <h1>{t("Settings", "સેટિંગ")}</h1>
        </div>
      </header>
      <div className="panel stack">
        <div>
          <h2>{t("Text size", "અક્ષરનું કદ")}</h2>
          <small>
            {t(
              "Changes text size across the entire app.",
              "આખી એપના અક્ષરનું કદ બદલો.",
            )}
          </small>
        </div>
        <div className="tabs size-tabs" role="radiogroup" aria-label={t("Text size", "અક્ષરનું કદ")}>
          {options.map((o) => (
            <button
              type="button"
              key={o.key}
              role="radio"
              aria-checked={textSize === o.key}
              aria-pressed={textSize === o.key}
              onClick={() => setTextSize(o.key)}
            >
              <span>{o.label}</span>
              <small style={{ color: "inherit", opacity: 0.78 }}>{o.pct}</small>
            </button>
          ))}
        </div>
        {textSize !== "md" && (
          <button type="button" onClick={() => setTextSize("md")}>
            {t("Reset to Normal (100%)", "સામાન્ય (100%) કરો")}
          </button>
        )}
      </div>
      {owner && (
        <div className="panel row between">
          <div>
            <h3>{t("App language", "એપની ભાષા")}</h3>
            <small>{gu ? "ગુજરાતી" : "English"}</small>
          </div>
          <button type="button" className="small" onClick={toggle}>
            {gu ? "English" : "ગુજરાતી"}
          </button>
        </div>
      )}
      {owner && (
        <div className="panel row between">
          <div className="grow">
            <h3>{t("Allow previous-day bills", "પાછલા દિવસનું બિલ બનાવો")}</h3>
            <small>
              {t(
                "Shows a Bill date picker on Payment. Turn OFF after entering missed bills.",
                "ચુકવણી સમયે બિલની તારીખ પસંદ કરવાનો વિકલ્પ દેખાશે. કામ પૂરું થાય એટલે બંધ કરો.",
              )}
            </small>
          </div>
          <label className="check" style={{ margin: 0, flexShrink: 0 }}>
            <input
              type="checkbox"
              checked={allowBackdated}
              onChange={(e) => setAllowBackdated(e.target.checked)}
            />
            {allowBackdated ? t("ON", "ચાલુ") : t("OFF", "બંધ")}
          </label>
        </div>
      )}
      <div className="panel stack">
        <div className="row between">
          <div>
            <h3>{t("App updates", "એપ અપડેટ")}</h3>
            <small>
              {t("Current version", "હાલનું વર્ઝન")}: v{APP_VERSION}
            </small>
          </div>
          {native ? (
            <button
              type="button"
              className="small"
              disabled={checkingUpdate}
              onClick={onCheckUpdate}
            >
              <RotateCw size={15} />
              {checkingUpdate
                ? t("Checking…", "તપાસી રહ્યા છીએ…")
                : t("Check updates", "અપડેટ તપાસો")}
            </button>
          ) : !isIOS ? (
            <a className="button small" href="/KrunalPOS.apk" download>
              <Download size={15} />
              {t("Download APK", "APK ડાઉનલોડ")}
            </a>
          ) : null}
        </div>
        {update && (
          <div className="info row between wrap" style={{ margin: 0 }}>
            <div>
              <b>
                {t("Update available", "નવું અપડેટ ઉપલબ્ધ છે")}: v
                {update.version}
              </b>
              {update.notes && <small style={{ color: "inherit" }}>{update.notes}</small>}
            </div>
            <a
              className="button primary small"
              href={update.apkUrl}
              download="KrunalPOS.apk"
            >
              <Download size={15} />
              {t("Download & Update", "અપડેટ ડાઉનલોડ કરો")}
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
function App() {
  const [user, set] = useState<User>(),
    [ready, loaded] = useState(false),
    [setup, first] = useState(false),
    [err, error] = useState(""),
    [working, busy] = useState(false),
    [gu, lang] = useState(localStorage.language === "gu"),
    [textSize, setTextSizeState] = useState<TextSize>(readTextSize),
    [update, setUpdate] = useState<UpdateInfo | null>(null),
    [checkingUpdate, setCheckingUpdate] = useState(false);
  useEffect(() => {
    applyTextSize(textSize);
  }, [textSize]);
  useEffect(() => {
    if (!native) return;
    checkAppUpdate().then((info) => {
      if (info) setUpdate(info);
    });
  }, []);
  const setTextSize = (s: TextSize) => {
    setTextSizeState(s);
    applyTextSize(s);
  };
  async function init() {
    try {
      error("");
      loaded(false);
      const v = await api("status");
      first(v.setup);
      set(v.user || undefined);
    } catch (e) {
      if ((e as Error).message !== "SESSION") error(errorText(e, tr(gu)));
    } finally {
      loaded(true);
    }
  }
  useEffect(() => {
    void init();
    const expire = () => {
      session("");
      set(undefined);
    };
    window.addEventListener("expired", expire);
    return () => window.removeEventListener("expired", expire);
  }, []);
  async function sign(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (working) return;
    const data = Object.fromEntries(new FormData(e.currentTarget));
    busy(true);
    error("");
    try {
      if (setup) {
        await api("setup", { ...data, demo: data.demo === "on" });
        first(false);
      }
      const v = await api("login", {
        mobile: data.mobile,
        password: data.password,
      });
      session(v.token);
      set(v.user);
    } catch (e) {
      error(errorText(e, tr(gu)));
    } finally {
      busy(false);
    }
  }
  const toggle = () => {
    localStorage.language = gu ? "en" : "gu";
    lang(!gu);
  };
  const t = tr(gu);
  if (!ready)
    return (
      <div className="splash-boot" role="status" aria-live="polite">
        <img src="/logo.svg" alt="Krunal Sales Agency" className="boot-logo" />
        <h1>
          {gu ? "કૃણાલ સેલ્સ એજન્સી" : "Krunal Sales Agency"}
        </h1>
        <small>
          {gu ? "પશુદાણ વેચાણ કેન્દ્ર" : "CATTLE FEED • RETAIL"}
        </small>
        <span className="boot-spinner" />
        <p>{t("Starting server…", "સર્વર શરૂ થઈ રહ્યું છે…")}</p>
      </div>
    );
  if (user)
    return (
      <Shop
        user={user}
        gu={user.role === "cashier" || gu}
        toggle={toggle}
        textSize={textSize}
        setTextSize={setTextSize}
        update={update}
        setUpdate={setUpdate}
        checkingUpdate={checkingUpdate}
        setCheckingUpdate={setCheckingUpdate}
        leave={() => {
          session("");
          set(undefined);
        }}
      />
    );
  return (
    <div className="auth">
      <section className="splash">
        <Brand gu={gu} />
        <div>
          <div className="eyebrow">
            {t("Krunal Sales Agency", "કૃણાલ સેલ્સ એજન્સી")}
          </div>
          <h1>{t("Sales counter", "વેચાણ કેન્દ્ર")}</h1>
          <div className="dashline" />
        </div>
        <img src="/fields.svg" alt="" />
      </section>
      <div className="authform">
        <div className="row between">
          <Brand gu={gu} />
          <button onClick={toggle}>{gu ? "English" : "ગુજરાતી"}</button>
        </div>
        {!ready ? (
          <p>{t("Connecting…", "જોડાઈ રહ્યું છે…")}</p>
        ) : (
          <form onSubmit={sign} className="stack">
            <div>
              <h1>
                {setup
                  ? t("Create owner account", "માલિકનું ખાતું બનાવો")
                  : t("Sign in", "લૉગિન કરો")}
              </h1>
              <p>
                {setup
                  ? t(
                      "Set up your first counter on this computer.",
                      "આ કમ્પ્યુટર પર પ્રથમ કાઉન્ટર સેટ કરો.",
                    )
                  : t(
                      "Use your mobile number and password.",
                      "તમારા મોબાઇલ નંબર અને પાસવર્ડથી લૉગિન કરો.",
                    )}
              </p>
            </div>
            {setup && (
              <Field
                title={t("Owner name", "માલિકનું નામ")}
                name="name"
                placeholder={t("Enter owner name", "માલિકનું નામ લખો")}
                required
              />
            )}
            <Field
              title={t("Mobile number", "મોબાઇલ નંબર")}
              name="mobile"
              type="tel"
              inputMode="numeric"
              required
              pattern="(\+?91[ \-]?)?[0-9]{5}[ \-]?[0-9]{5}"
              autoComplete="tel"
              placeholder={t("10-digit mobile number", "10 અંકનો મોબાઇલ નંબર")}
            />
            <Field
              title={t("Password", "પાસવર્ડ")}
              type="password"
              name="password"
              minLength={setup ? 8 : undefined}
              required
              placeholder={
                setup
                  ? t("At least 8 characters", "ઓછામાં ઓછા 8 અક્ષર")
                  : t("Enter your password", "પાસવર્ડ લખો")
              }
              autoComplete={setup ? "new-password" : "current-password"}
            />
            {setup && (
              <label className="check">
                <input name="demo" type="checkbox" />
                {t(
                  "Include 12 sample products with example rates",
                  "નમૂનાની 12 વસ્તુઓ અને ભાવ ઉમેરો",
                )}
              </label>
            )}
            <button className="primary" disabled={working}>
              {working && <span className="spinner" />}
              {working
                ? t("Signing in…", "રાહ જુઓ…")
                : setup
                  ? t("Create account", "ખાતું બનાવો")
                  : t("Sign in", "લૉગિન કરો")}
              {!working && <ArrowRight size={18} />}
            </button>
            {err && (
              <div role="alert" className="error row between">
                <span>{err}</span>
                {err.includes("Connection") || err.includes("કનેક્શન") ? (
                  <button type="button" onClick={init}>
                    <RotateCw size={16} />
                  </button>
                ) : null}
              </div>
            )}
            {!native && !isIOS && (
              <a
                className="button full"
                href="/KrunalPOS.apk"
                download
              >
                <Download size={16} />
                {t("Download Android App (APK)", "એન્ડ્રોઇડ એપ ડાઉનલોડ (APK)")}
              </a>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
function Shop({
  user,
  gu,
  toggle,
  textSize,
  setTextSize,
  update,
  setUpdate,
  checkingUpdate,
  setCheckingUpdate,
  leave,
}: {
  user: User;
  gu: boolean;
  toggle: () => void;
  textSize: TextSize;
  setTextSize: (s: TextSize) => void;
  update: UpdateInfo | null;
  setUpdate: (u: UpdateInfo | null) => void;
  checkingUpdate: boolean;
  setCheckingUpdate: (v: boolean) => void;
  leave: () => void;
}) {
  const owner = user.role === "owner",
    t = tr(gu);
  const initial: Screen = owner ? "home" : "pos";
  const [screen, setScreen] = useState<Screen>(initial),
    [previous, prev] = useState<Screen>("pos"),
    [bill, saved] = useState<Bill>(),
    [editingBill, setEditingBill] = useState<Bill>(),
    [products, rows] = useState<Product[]>([]),
    [toast, setToast] = useState<{ msg: string; kind: ToastKind; id: number } | null>(null),
    [offline, down] = useState(false),
    [leaving, ask] = useState(false),
    [menuOpen, setMenuOpen] = useState(false),
    [allowBackdated, setAllowBackdatedState] = useState(
      () => localStorage.getItem("allowBackdated") === "true",
    );
  const setAllowBackdated = (v: boolean) => {
    setAllowBackdatedState(v);
    localStorage.setItem("allowBackdated", String(v));
  };
  const seq = useRef(0);
  const toastTimer = useRef<number | undefined>(undefined);
  function notice(v: string, kind?: ToastKind) {
    window.clearTimeout(toastTimer.current);
    if (!v) {
      setToast(null);
      return;
    }
    const inferred: ToastKind =
      kind ||
      (/saved|added|updated|સાચવ|ઉમેર/i.test(v)
        ? "success"
        : /error|fail|check|denied|lost|invalid|limit|wait|તપાસો|પરવાનગી|તૂટી|સમસ્યા/i.test(v)
          ? "error"
          : "info");
    setToast({ msg: v, kind: inferred, id: Date.now() });
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  async function refresh() {
    const i = ++seq.current;
    try {
      const p = await api<Product[]>("products");
      if (i === seq.current) {
        rows(p);
        down(false);
      }
      return p;
    } catch (e) {
      if (i === seq.current) down(true);
      throw e;
    }
  }
  useEffect(() => {
    const tick = () => {
      if (!document.hidden) refresh().catch(() => {});
    };
    tick();
    const task = setInterval(tick, 30000);
    window.addEventListener("focus", tick);
    let socket = io(origin || window.location.origin, {
      transports: ["websocket", "polling"],
    });
    const bindSocket = (s: typeof socket) => {
      s.on("ksa:change", (payload: { type?: string }) => {
        if (payload?.type === "products") refresh().catch(() => {});
        if (payload?.type)
          window.dispatchEvent(
            new CustomEvent("ksa-realtime", { detail: payload.type }),
          );
      });
    };
    bindSocket(socket);
    const onOrigin = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      if (!next) return;
      socket.disconnect();
      socket = io(next, { transports: ["websocket", "polling"] });
      bindSocket(socket);
    };
    window.addEventListener("ksa-origin", onOrigin);
    return () => {
      clearInterval(task);
      window.removeEventListener("focus", tick);
      window.removeEventListener("ksa-origin", onOrigin);
      socket.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!leaving && !menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        ask(false);
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [leaving, menuOpen]);
  useEffect(() => {
    document.documentElement.lang = gu ? "gu" : "en";
  }, [gu]);
  useEffect(() => {
    const isInput = (el: EventTarget | null): el is HTMLElement =>
      el instanceof HTMLInputElement
        ? !["checkbox", "radio", "button", "submit"].includes(el.type)
        : el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
    let scrollTimer: number | undefined;
    const onFocusIn = (e: FocusEvent) => {
      if (isInput(e.target)) {
        document.body.classList.add("kbd-open");
        const target = e.target;
        window.clearTimeout(scrollTimer);
        scrollTimer = window.setTimeout(() => {
          target.scrollIntoView({ block: "center", behavior: "smooth" });
        }, 220);
      }
    };
    const onFocusOut = () => {
      window.setTimeout(() => {
        if (!isInput(document.activeElement)) {
          document.body.classList.remove("kbd-open");
        }
      }, 60);
    };
    window.addEventListener("focusin", onFocusIn);
    window.addEventListener("focusout", onFocusOut);
    return () => {
      window.clearTimeout(scrollTimer);
      document.body.classList.remove("kbd-open");
      window.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("focusout", onFocusOut);
    };
  }, []);
  useEffect(() => {
    window.history.replaceState({ screen: initial }, "");
    const onPop = (e: PopStateEvent) => {
      const next = e.state?.screen as Screen | undefined;
      if (next) {
        setScreen(next);
        ask(false);
        setMenuOpen(false);
        document.querySelector("main")?.scrollTo(0, 0);
        window.scrollTo(0, 0);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [initial]);
  function go(v: Screen) {
    if (v !== screen) {
      setScreen(v);
      window.history.pushState({ screen: v }, "");
    }
    ask(false);
    setMenuOpen(false);
    document.querySelector("main")?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }
  function show(b: Bill) {
    prev(screen);
    saved(b);
    go("receipt");
  }
  function editBill(b: Bill) {
    setEditingBill(b);
    go("pos");
  }
  const clearEditingBill = () => setEditingBill(undefined);
  const nav = (
    owner
      ? [
          ["home", t("Overview", "સારાંશ"), LayoutDashboard],
          ["pos", t("Billing", "બિલિંગ"), ShoppingBag],
          ["products", t("Products", "વસ્તુઓ"), Package],
          ["reports", t("Reports", "અહેવાલ"), ReceiptText],
          ["team", t("Team", "સ્ટાફ"), Users],
          ["printer", t("Printer", "પ્રિન્ટર"), Printer],
          ["settings", t("Settings", "સેટિંગ"), Settings],
        ]
      : [
          ["pos", "બિલિંગ", ShoppingBag],
          ["recent", "તાજેતરનાં બિલ", ReceiptText],
          ["printer", "પ્રિન્ટર", Printer],
          ["settings", "સેટિંગ", Settings],
        ]
  ) as [Screen, string, typeof Users][];
  const mobileBottomNav = (
    owner
      ? [
          ["home", t("Overview", "સારાંશ"), LayoutDashboard],
          ["pos", t("Billing", "બિલિંગ"), ShoppingBag],
          ["products", t("Products", "વસ્તુઓ"), Package],
          ["reports", t("Reports", "અહેવાલ"), ReceiptText],
        ]
      : [
          ["pos", "બિલિંગ", ShoppingBag],
          ["recent", "બિલ", ReceiptText],
          ["printer", "પ્રિન્ટર", Printer],
        ]
  ) as [Screen, string, typeof Users][];
  const mobileKeys = new Set(mobileBottomNav.map(([s]) => s));
  const loginOut = async () => {
    try {
      await api("logout", {});
      leave();
    } catch (e) {
      notice(errorText(e, t));
    }
  };
  return (
    <Context.Provider
      value={{
        user,
        t,
        gu,
        products,
        editingBill,
        editBill,
        clearEditingBill,
        allowBackdated,
        setAllowBackdated,
        refresh,
        go,
        show,
        notice,
      }}
    >
      <div className="shell">
        <aside>
          <Brand gu={gu} />
          <nav>
            {nav.map(([s, name, I]) => (
              <button
                key={s}
                className={
                  (screen === s ? "selected" : "") +
                  (mobileKeys.has(s) ? "" : " desk-nav")
                }
                onClick={() => go(s)}
              >
                <I size={20} />
                {name}
              </button>
            ))}
          </nav>
          <div className="profile">
            <div className="avatar">{user.name[0]}</div>
            <div className="grow">
              {user.name}
              <small>{owner ? t("Owner", "માલિક") : "કેશિયર"}</small>
            </div>
            <button
              aria-label={t("Sign out", "બહાર નીકળો")}
              className="plain"
              onClick={() => ask(true)}
            >
              <LogOut size={19} />
            </button>
          </div>
        </aside>
        <main>
          <div className="bar">
            <Brand gu={gu} />
            <div className="grow desk">
              {offline ? (
                <span className="bad">
                  <WifiOff size={16} /> {t("Connection lost", "કનેક્શન તૂટી ગયું")}
                </span>
              ) : (
                <span className="sync">
                  <i />
                  {t("Counter", "કાઉન્ટર")} · {user.name}
                </span>
              )}
            </div>
            {owner && (
              <button className="small desk" onClick={toggle}>
                {gu ? "English" : "ગુજરાતી"}
              </button>
            )}
            <button
              className="plain mobile"
              aria-label={t("Menu", "મેનૂ")}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <Menu size={22} />
            </button>
          </div>
          <div
            className={
              screen === "products" || screen === "pos" || screen === "recent"
                ? "content content-locked"
                : "content"
            }
          >
            {offline && (
              <div className="error">
                {t(
                  "Shop server unavailable. Reconnect before billing.",
                  "સર્વર સાથે ફરી જોડાયા પછી બિલ બનાવો.",
                )}{" "}
                <button onClick={() => refresh().catch(() => {})}>
                  <RotateCw size={16} />
                </button>
              </div>
            )}
            {update && screen !== "settings" && (
              <div className="info row between wrap" role="status" style={{ margin: 0 }}>
                <small style={{ color: "inherit", fontWeight: 600 }}>
                  {t("Update available", "નવું અપડેટ ઉપલબ્ધ છે")}: v
                  {update.version}
                </small>
                <a
                  className="button primary small"
                  href={update.apkUrl}
                  download="KrunalPOS.apk"
                >
                  <Download size={14} />
                  {t("Update", "અપડેટ")}
                </a>
              </div>
            )}
            <div
              className={screen === "pos" ? "pos-host" : undefined}
              hidden={screen !== "pos"}
            >
              <POS visible={screen === "pos"} />
            </div>
            {!owner && screen === "recent" && <MyBills />}
            {owner && screen === "home" && <Owner key="home" dashboard />}
            {owner && screen === "reports" && <Owner key="reports" />}
            {owner && screen === "products" && <Products />}
            {owner && screen === "team" && <Team />}
            {screen === "printer" && <PrinterPage />}
            {screen === "settings" && (
              <SettingsPage
                t={t}
                gu={gu}
                toggle={toggle}
                owner={owner}
                textSize={textSize}
                setTextSize={setTextSize}
                allowBackdated={allowBackdated}
                setAllowBackdated={setAllowBackdated}
                update={update}
                checkingUpdate={checkingUpdate}
                onCheckUpdate={async () => {
                  setCheckingUpdate(true);
                  const info = await checkAppUpdate();
                  setCheckingUpdate(false);
                  setUpdate(info);
                  if (!info)
                    notice(
                      t("You are on the latest version.", "તમારી એપ અપડેટ છે."),
                      "success",
                    );
                }}
              />
            )}
            {screen === "receipt" && bill && (
              <Receipt bill={bill} back={() => go(previous)} />
            )}
          </div>
        </main>
      </div>
      {menuOpen && (
        <div
          className="drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMenuOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("Menu", "મેનૂ")}
            className="drawer"
          >
            <div className="row between drawer-head">
              <Brand gu={gu} />
              <button
                className="plain"
                aria-label={t("Close", "બંધ કરો")}
                onClick={() => setMenuOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="drawer-profile">
              <div className="avatar">{user.name[0]}</div>
              <div className="grow">
                <b>{user.name}</b>
                <small>
                  {user.mobile} · {owner ? t("Owner", "માલિક") : "કેશિયર"}
                </small>
              </div>
            </div>
            <div className="drawer-nav">
              {nav.map(([s, name, I]) => (
                <button
                  key={s}
                  className={screen === s ? "selected" : ""}
                  onClick={() => go(s)}
                >
                  <I size={19} />
                  <span>{name}</span>
                </button>
              ))}
            </div>
            <div className="drawer-foot">
              {owner && (
                <button
                  className="full"
                  onClick={() => {
                    toggle();
                    setMenuOpen(false);
                  }}
                >
                  {gu ? "English" : "ગુજરાતી"}
                </button>
              )}
              <button
                className="full danger-outline"
                onClick={() => {
                  setMenuOpen(false);
                  ask(true);
                }}
              >
                <LogOut size={18} />
                {t("Sign out", "બહાર નીકળો")}
              </button>
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div
          key={toast.id}
          role="alert"
          className={`toast toast-${toast.kind}`}
        >
          <span className="grow">{toast.msg}</span>
          <button
            type="button"
            className="plain"
            aria-label={t("Close", "બંધ કરો")}
            onClick={() => notice("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {leaving && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) ask(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="signout-title"
            className="panel stack modal"
          >
            <h2 id="signout-title">{t("Sign out?", "બહાર નીકળવું છે?")}</h2>
            <p>
              {t("Unsaved edits will close.", "ન સાચવેલા ફેરફારો બંધ થશે.")}
            </p>
            <div className="row between">
              <button onClick={() => ask(false)}>
                {t("Stay", "રદ કરો")}
              </button>
              <button className="primary" onClick={loginOut}>
                {t("Sign out", "બહાર નીકળો")}
              </button>
            </div>
          </div>
        </div>
      )}
    </Context.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
