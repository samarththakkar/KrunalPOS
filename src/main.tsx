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
  Banknote,
  Scale,
  UserRound,
  Truck,
  Wallet,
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
import { Context, Field, useShop, type DashWidgets, type Screen, type ToastKind } from "./ui";
import { type User, type Product, type Bill, type BusinessProfile } from "./model";
import { Owner, Products, Team } from "./owner";
import { POS, MyBills } from "./pos";
import { ReceiptsPage } from "./receipts";
import { CustomersPage } from "./customers";
import { PurchasesPage, SuppliersPage } from "./purchases";
import { ExpensesPage } from "./expenses";
import { uploadImage } from "./upload";
import { PrinterPage, Receipt } from "./printer";
import { AppShell, type NavItem } from "./components";
import "./style.css";
import "./styles/tokens.css";
import "./styles/foundation.css";
const tr = (g: boolean) => (a: string, b: string) => (g ? b : a);
const DEFAULT_BUSINESS: BusinessProfile = {
  name: "Krunal Sales Agency",
  nameGu: "કૃણાલ સેલ્સ એજન્સી",
  tagline: "CATTLE FEED • RETAIL",
  taglineGu: "પશુદાણ વેચાણ કેન્દ્ર",
  phone: "",
  marginPct: 0,
};
const DEFAULT_WIDGETS: DashWidgets = {
  kpi: true,
  charts: true,
  top: true,
  recent: true,
};
function readWidgets(): DashWidgets {
  try {
    const raw = JSON.parse(localStorage.getItem("dashWidgets") || "null");
    if (raw && typeof raw.kpi === "boolean") return { ...DEFAULT_WIDGETS, ...raw };
  } catch {}
  return DEFAULT_WIDGETS;
}
function readBusiness(): BusinessProfile {
  try {
    const raw = JSON.parse(localStorage.getItem("businessProfile") || "null");
    if (raw && typeof raw.name === "string") {
      return { ...DEFAULT_BUSINESS, ...raw };
    }
  } catch {}
  return DEFAULT_BUSINESS;
}
function Brand({ gu, business }: { gu: boolean; business?: BusinessProfile }) {
  const title = business
    ? gu
      ? business.nameGu || business.name
      : business.name
    : "Dukan";
  const sub = business
    ? gu
      ? business.taglineGu || business.tagline
      : business.tagline
    : gu
      ? "સ્માર્ટ રિટેલ POS"
      : "RETAIL POS";
  return (
    <div className="brand">
      <img src="/dukan-icon.png" alt="Dukan" />
      <div>
        {title}
        <small>{sub}</small>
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
  business,
  setBusiness,
  dashWidgets,
  setDashWidgets,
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
  business: BusinessProfile;
  setBusiness: (b: BusinessProfile) => void;
  dashWidgets: DashWidgets;
  setDashWidgets: (w: DashWidgets) => void;
  update: UpdateInfo | null;
  onCheckUpdate: () => void;
  checkingUpdate: boolean;
}) {
  type Cat = "profile" | "business" | "display" | "dashboard" | "billing" | "printer" | "updates";
  const [cat, setCat] = useState<Cat | null>(null);
  const { user, go, notice } = useShop();
  const categories = (
    owner
      ? [
          ["profile", t("Profile", "પ્રોફાઇલ"), `${user.name} · ${user.mobile}`],
          ["business", t("Business", "વેપાર"), t("Name & phone", "નામ અને ફોન")],
          ["display", t("Display", "દેખાવ"), t("Text size & language", "કદ અને ભાષા")],
          ["dashboard", t("Dashboard", "ડેશબોર્ડ"), t("Visible sections", "સારાંશ વિભાગો")],
          ["billing", t("Billing", "બિલિંગ"), t("Backdated bills", "પાછલા દિવસનું બિલ")],
          ["printer", t("Printer", "પ્રિન્ટર"), t("Thermal setup", "પ્રિન્ટર સેટિંગ")],
          ["updates", t("Updates", "અપડેટ"), `v${APP_VERSION}`],
        ]
      : [
          ["profile", t("Profile", "પ્રોફાઇલ"), `${user.name} · ${user.mobile}`],
          ["display", t("Display", "દેખાવ"), t("Text size & language", "કદ અને ભાષા")],
          ["printer", t("Printer", "પ્રિન્ટર"), t("Thermal setup", "પ્રિન્ટર સેટિંગ")],
          ["updates", t("Updates", "અપડેટ"), `v${APP_VERSION}`],
        ]
  ) as [Cat, string, string][];
  const options: { key: TextSize; label: string; pct: string }[] = [
    { key: "sm", label: t("Small", "નાના"), pct: "88%" },
    { key: "md", label: t("Normal", "સામાન્ય"), pct: "100%" },
    { key: "lg", label: t("Large", "મોટા"), pct: "112%" },
    { key: "xl", label: t("Extra Large", "ખૂબ મોટા"), pct: "124%" },
  ];

  if (!cat) {
    return (
      <div className="stack">
        <header className="heading">
          <div className="grow">
            <div className="eyebrow">{t("Preferences", "પસંદગીઓ")}</div>
            <h1>{t("Settings", "સેટિંગ")}</h1>
          </div>
        </header>
        <div className="panel stack" style={{ gap: 6 }}>
          {categories.map(([k, title, sub]) => (
            <button
              type="button"
              key={k}
              className="flat list"
              onClick={() => setCat(k)}
            >
              <div className="grow">
                <b>{title}</b>
                <small>{sub}</small>
              </div>
              <ArrowRight size={17} style={{ color: "var(--muted)" }} />
            </button>
          ))}
        </div>
      </div>
    );
  }

  const currentTitle = categories.find(([k]) => k === cat)?.[1] || t("Settings", "સેટિંગ");
  return (
    <div className="stack">
      <header className="heading">
        <button
          type="button"
          className="small"
          onClick={() => setCat(null)}
        >
          ← {t("Settings", "સેટિંગ")}
        </button>
        <div className="grow">
          <h1>{currentTitle}</h1>
        </div>
      </header>

      <div className="stack">
        {cat === "profile" && (
          <div className="panel stack">
            <div className="row" style={{ gap: 12 }}>
              <div className="avatar" style={{ width: 46, height: 46, fontSize: 18 }}>
                {user.name[0]}
              </div>
              <div>
                <h2 style={{ margin: 0 }}>{user.name}</h2>
                <small>{user.role === "owner" ? t("Owner", "માલિક") : t("Cashier", "કેશિયર")}</small>
              </div>
            </div>
            <div className="list row between">
              <small>{t("Mobile", "મોબાઇલ")}</small>
              <b>{user.mobile}</b>
            </div>
            <div className="list row between">
              <small>{t("Role", "હોદ્દો")}</small>
              <b>{user.role === "owner" ? t("Owner", "માલિક") : t("Cashier", "કેશિયર")}</b>
            </div>
          </div>
        )}
        {cat === "printer" && (
          <div className="panel stack">
            <p>{t("Configure your 3-inch thermal printer.", "3-ઇંચ થર્મલ પ્રિન્ટર સેટ કરો.")}</p>
            <button type="button" className="primary" onClick={() => go("printer")}>
              <Printer size={16} />
              {t("Open printer setup", "પ્રિન્ટર સેટિંગ ખોલો")}
            </button>
          </div>
        )}
        {cat === "business" && owner && (
          <div className="panel stack">
            <div>
              <h2>{t("Business profile", "વેપારની વિગત")}</h2>
              <small>
                {t(
                  "Personalize your shop logo, name, tagline, and phone.",
                  "તમારી દુકાનનો લોગો, નામ, ટેગલાઇન અને ફોન બદલો.",
                )}
              </small>
            </div>
            <div className="row" style={{ gap: 14, alignItems: "center" }}>
              <img
                src={business.logoUrl || "/shop-logo.svg"}
                alt={business.name}
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 12,
                  objectFit: "cover",
                  border: "1px solid var(--border)",
                }}
              />
              <label className="button small" style={{ cursor: "pointer" }}>
                {t("Upload logo", "લોગો અપલોડ કરો")}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const url = await uploadImage(file);
                      setBusiness({ ...business, logoUrl: url });
                    } catch (err) {
                      const msg = err instanceof Error ? err.message : t("Upload failed.", "અપલોડ થયું નથી.");
                      notice(msg, "error");
                    }
                  }}
                />
              </label>
              {business.logoUrl && (
                <button
                  type="button"
                  className="small"
                  onClick={() => setBusiness({ ...business, logoUrl: undefined })}
                >
                  {t("Reset", "રીસેટ")}
                </button>
              )}
            </div>
            <div className="grid2">
              <Field
                title={t("Shop name (English)", "દુકાનનું નામ (English)")}
                value={business.name}
                onChange={(e) => setBusiness({ ...business, name: e.target.value })}
              />
              <Field
                title={t("Shop name (Gujarati)", "દુકાનનું નામ (ગુજરાતી)")}
                value={business.nameGu}
                onChange={(e) => setBusiness({ ...business, nameGu: e.target.value })}
              />
            </div>
            <div className="grid2">
              <Field
                title={t("Tagline (English)", "ટેગલાઇન (English)")}
                value={business.tagline}
                onChange={(e) => setBusiness({ ...business, tagline: e.target.value })}
              />
              <Field
                title={t("Shop phone (optional)", "દુકાન ફોન (મરજિયાત)")}
                type="tel"
                value={business.phone}
                onChange={(e) => setBusiness({ ...business, phone: e.target.value })}
              />
            </div>
          </div>
        )}

        {cat === "display" && (
          <div className="stack">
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
            <div className="panel row between">
              <div>
                <h3>{t("App language", "એપની ભાષા")}</h3>
                <small>{gu ? "ગુજરાતી" : "English"}</small>
              </div>
              <button type="button" className="small" onClick={toggle}>
                {gu ? "English" : "ગુજરાતી"}
              </button>
            </div>
          </div>
        )}

        {cat === "dashboard" && owner && (
          <div className="panel stack">
            <div>
              <h2>{t("Customize dashboard", "ડેશબોર્ડ ગોઠવો")}</h2>
              <small>
                {t(
                  "Choose which sections appear on your Overview screen.",
                  "તમારા સારાંશ (ડેશબોર્ડ) પર કયા વિભાગો દેખાય તે પસંદ કરો.",
                )}
              </small>
            </div>
            {(
              [
                ["kpi", t("Sales & summary KPIs", "વેચાણ અને સારાંશ KPI")],
                ["top", t("Top selling products", "ટોચની વેચાતી વસ્તુઓ")],
                ["recent", t("Recent bills list", "તાજેતરનાં બિલ")],
              ] as const
            ).map(([k, lbl]) => (
              <label className="list row between" key={k} style={{ cursor: "pointer" }}>
                <span>{lbl}</span>
                <input
                  type="checkbox"
                  checked={dashWidgets[k]}
                  onChange={(e) =>
                    setDashWidgets({ ...dashWidgets, [k]: e.target.checked })
                  }
                />
              </label>
            ))}
          </div>
        )}

        {cat === "billing" && owner && (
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

        {cat === "updates" && (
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
        <img src="/dukan-icon.png" alt="Dukan" className="boot-logo" />
        <h1>Dukan</h1>
        <small>
          {gu ? "સ્માર્ટ રિટેલ POS" : "SMART RETAIL POS"}
        </small>
        <span className="boot-spinner" />
        <p>{t("Starting server…", "સર્વર શરૂ થઈ રહ્યું છે…")}</p>
      </div>
    );
  if (user)
    return (
      <Shop
        user={user}
        gu={gu}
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
          <div className="eyebrow">Dukan</div>
          <h1>{t("Smart Retail POS", "સ્માર્ટ રિટેલ POS")}</h1>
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
    ),
    [business, setBusinessState] = useState<BusinessProfile>(readBusiness),
    [dashWidgets, setDashWidgetsState] = useState<DashWidgets>(readWidgets);
  const setBusiness = (b: BusinessProfile) => {
    setBusinessState(b);
    localStorage.setItem("businessProfile", JSON.stringify(b));
  };
  const setDashWidgets = (w: DashWidgets) => {
    setDashWidgetsState(w);
    localStorage.setItem("dashWidgets", JSON.stringify(w));
  };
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
          ["loose", t("Loose kg", "છૂટક કિલો"), Scale],
          ["receipts", t("Receipts", "રસીદ"), Banknote],
          ["customers", t("Customers", "ગ્રાહકો"), UserRound],
          ["purchases", t("Purchases", "ખરીદી"), Truck],
          ["suppliers", t("Suppliers", "વેપારીઓ"), Users],
          ["expenses", t("Expenses", "ખર્ચ"), Wallet],
          ["products", t("Products", "વસ્તુઓ"), Package],
          ["reports", t("Reports", "અહેવાલ"), ReceiptText],
          ["team", t("Team", "સ્ટાફ"), Users],
          ["settings", t("Settings", "સેટિંગ"), Settings],
        ]
      : [
          ["pos", t("Billing", "બિલિંગ"), ShoppingBag],
          ["loose", t("Loose kg", "છૂટક કિલો"), Scale],
          ["receipts", t("Receipts", "રસીદ"), Banknote],
          ["customers", t("Customers", "ગ્રાહકો"), UserRound],
          ["recent", t("Recent bills", "તાજેતરનાં બિલ"), ReceiptText],
          ["settings", t("Settings", "સેટિંગ"), Settings],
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
          ["pos", t("Billing", "બિલિંગ"), ShoppingBag],
          ["loose", t("Loose kg", "છૂટક કિલો"), Scale],
          ["recent", t("Bills", "બિલ"), ReceiptText],
          ["printer", t("Printer", "પ્રિન્ટર"), Printer],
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
        business,
        setBusiness,
        dashWidgets,
        setDashWidgets,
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
      <AppShell
        shopName={gu ? business.nameGu || business.name : business.name}
        shopTagline={gu ? business.taglineGu || business.tagline : business.tagline}
        shopLogo={business.logoUrl}
        userName={user.name}
        userRole={owner ? t("Owner", "માલિક") : t("Cashier", "કેશિયર")}
        offline={offline}
        offlineLabel={t("Connection lost", "કનેક્શન તૂટી ગયું")}
        navItems={nav.map(([id, label, icon]): NavItem => ({ id, label, icon }))}
        mobilePrimaryItems={mobileBottomNav.map(([id, label, icon]): NavItem => ({ id, label, icon }))}
        mobileMoreItems={nav
          .filter(([id]) => !mobileKeys.has(id))
          .map(([id, label, icon]): NavItem => ({ id, label, icon }))}
        activeId={screen}
        onSelect={(id) => go(id as Screen)}
        onSignOut={() => ask(true)}
        moreLabel={t("Menu", "મેનૂ")}
        signOutLabel={t("Sign out", "બહાર નીકળો")}
      >
        <div
          className={
            screen === "products" || screen === "pos" || screen === "recent"
              ? "content-locked"
              : undefined
          }
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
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
              <POS visible={screen === "pos"} saleMode="bag" />
            </div>
            {screen === "loose" && (
              <div className="pos-host">
                <POS visible saleMode="loose" />
              </div>
            )}
            {!owner && screen === "recent" && <MyBills />}
            {screen === "receipts" && <ReceiptsPage />}
            {screen === "customers" && <CustomersPage />}
            {owner && screen === "purchases" && <PurchasesPage />}
            {owner && screen === "suppliers" && <SuppliersPage />}
            {owner && screen === "expenses" && <ExpensesPage />}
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
                business={business}
                setBusiness={setBusiness}
                dashWidgets={dashWidgets}
                setDashWidgets={setDashWidgets}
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
        {screen !== "pos" && screen !== "loose" && screen !== "receipt" && (
          <button
            type="button"
            className="fab-newbill"
            aria-label={t("New bill", "નવું બિલ")}
            title={t("New bill", "નવું બિલ")}
            onClick={() => go("pos")}
          >
            <Plus size={24} />
          </button>
        )}
      </AppShell>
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
