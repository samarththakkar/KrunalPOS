import { useState, useRef, useEffect } from "react";
import {
  ArrowRight,
  ArrowLeft,
  Plus,
  ShoppingBag,
  Trash2,
  Clock3,
  Pencil,
  Printer,
  Check,
  Search,
  X,
  RefreshCw,
  Banknote,
  Smartphone,
  ChevronRight,
  ReceiptText,
} from "lucide-react";
import { api, errorText, opId } from "./api";
import {
  amount,
  day,
  money,
  stamp,
  parseDecimal,
  validName,
  type Bill,
  type Product,
  type Line,
  type RequestBill,
} from "./model";
import { Head, Field, SearchBox, Pager, useShop, useData, find, Blank, GujaratiInput, convertWithCache } from "./ui";
import { transliterate } from "./names";
type Entry = Line & { p: Product };
export function POS({
  visible,
  saleMode = "bag",
}: {
  visible: boolean;
  saleMode?: "bag" | "loose";
}) {
  const {
    user,
    products,
    t,
    gu,
    go,
    show,
    refresh,
    notice,
    editingBill,
    clearEditingBill,
    allowBackdated,
  } = useShop();
  const key = "ksa-pending-" + user.id;
  const queueKey = "ksa-queue-" + user.id;
  const [pending, hold] = useState<RequestBill | undefined>(() =>
    JSON.parse(localStorage.getItem(key) || "null"),
  );
  const [queue, setQueue] = useState<RequestBill[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(queueKey) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [syncingQueue, setSyncingQueue] = useState(false);
  const syncingRef = useRef(false);
  function saveQueue(next: RequestBill[]) {
    setQueue(next);
    if (next.length) localStorage.setItem(queueKey, JSON.stringify(next));
    else localStorage.removeItem(queueKey);
  }
  async function flushQueue(manual = false) {
    if (syncingRef.current) return;
    let items: RequestBill[] = [];
    try {
      items = JSON.parse(localStorage.getItem(queueKey) || "[]");
    } catch {
      items = [];
    }
    if (!items.length) return;
    syncingRef.current = true;
    setSyncingQueue(true);
    let synced = 0;
    const remaining: RequestBill[] = [];
    let failedErr: unknown = null;
    for (let i = 0; i < items.length; i++) {
      const b = items[i];
      try {
        const savedBill = await api<Bill>("bills", b);
        latest(savedBill);
        synced++;
      } catch (e) {
        if (
          e instanceof Error &&
          ["STALE", "INVALID", "PAYMENT", "AMOUNT", "QUANTITY", "REUSED"].includes(
            e.message,
          )
        ) {
          failedErr = e;
          continue;
        }
        remaining.push(...items.slice(i));
        failedErr = e;
        break;
      }
    }
    saveQueue(remaining);
    syncingRef.current = false;
    setSyncingQueue(false);
    if (synced > 0) {
      notice(
        t(
          `Synced ${synced} offline bill${synced > 1 ? "s" : ""}.`,
          `${synced} ઓફલાઇન બિલ સિંક થયા.`,
        ),
        "success",
      );
      refresh().catch(() => {});
    } else if (manual && failedErr) {
      notice(errorText(failedErr, t), "error");
    }
  }
  useEffect(() => {
    const onOnline = () => void flushQueue(false);
    window.addEventListener("online", onOnline);
    const id = window.setInterval(() => {
      if (!document.hidden && navigator.onLine) void flushQueue(false);
    }, 15000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.clearInterval(id);
    };
  }, []);
  const [q, search] = useState(""),
    [pg, page] = useState(0),
    [browse, list] = useState(false),
    [cart, set] = useState<Entry[]>([]),
    [p, choose] = useState<Product>(),
    [unit, select] = useState<Line["unit"]>("bag"),
    [qty, num] = useState("1"),
    [price, rate] = useState(""),
    [kgAmount, setKgAmount] = useState(""),
    [kgExact, setKgExact] = useState(false),
    [step, checkout] = useState(false),
    [mode, pay] = useState(0),
    [onlineMethod, setOnlineMethod] = useState<"paytm" | "hdfc">("paytm"),
    [custMobile, setCustMobile] = useState(""),
    [custName, setCustName] = useState(""),
    [custFound, setCustFound] = useState(false),
    [cash, inCash] = useState(""),
    [online, inOnline] = useState(""),
    [cashGiven, setCashGiven] = useState(""),
    [confirmClear, setConfirmClear] = useState(false),
    [name, payer] = useState(""),
    [billDate, setBillDate] = useState(() => {
      const today = day();
      if (!allowBackdated) return today;
      const saved = localStorage.getItem("billDate");
      return saved && /^\d{4}-\d{2}-\d{2}$/.test(saved) && saved <= today
        ? saved
        : today;
    }),
    [msg, err] = useState(""),
    [busy, wait] = useState(false),
    [last, latest] = useState<Bill | null>(null);
  const lock = useRef(false),
    nameInput = useRef<HTMLInputElement>(null);
  const active = products.filter((x) => x.active),
    results = find(active, q);
  const total = cart.reduce((n, i) => n + amount(i), 0);
  const label = (v: Product) => v.gu;
  const unitName = (u: string) =>
    u === "bag" ? t("Bag", "થેલી") : t("kg", "કિલો");
  const tender = mode === 0 ? total : mode === 1 ? 0 : parseDecimal(cash);
  const onlineAmt =
    mode === 0 ? 0 : mode === 1 ? total : parseDecimal(online);
  const paid =
    Number.isFinite(tender) &&
    Number.isFinite(onlineAmt) &&
    tender >= 0 &&
    onlineAmt >= 0 &&
    tender + onlineAmt === total &&
    (mode !== 2 || (tender > 0 && onlineAmt > 0));
  function setCashSplit(v: string) {
    inCash(v);
    if (!v.trim()) {
      inOnline("");
      return;
    }
    const c = parseDecimal(v);
    inOnline(
      Number.isFinite(c) && c > 0 && c < total ? String((total - c) / 100) : "",
    );
  }
  function setOnlineSplit(v: string) {
    inOnline(v);
    if (!v.trim()) {
      inCash("");
      return;
    }
    const o = parseDecimal(v);
    inCash(
      Number.isFinite(o) && o > 0 && o < total ? String((total - o) / 100) : "",
    );
  }
  const bagTotal =
    cart.filter((l) => l.unit === "bag").reduce((n, l) => n + l.qty, 0) / 1000;
  const kgTotal =
    cart.filter((l) => l.unit === "kg").reduce((n, l) => n + l.qty, 0) / 1000;
  const givenPaise = cashGiven.trim() ? parseDecimal(cashGiven) : total;
  const cashChange =
    Number.isFinite(givenPaise) ? givenPaise - total : NaN;
  const quickCash = [
    total,
    Math.ceil(total / 10000) * 10000,
    Math.ceil(total / 50000) * 50000,
    Math.ceil(total / 200000) * 200000,
  ].filter((v, i, a) => v >= total && a.indexOf(v) === i);
  const changed = cart.some(
    (l) => !active.some((v) => v.id === l.id && v[l.unit] === l.standard),
  );
  const lines = cart.map(({ p, ...l }) => l);
  const exactPaise = unit === "kg" && kgExact ? parseDecimal(kgAmount) : NaN;
  const proposed: Line = {
    id: p?.id || "",
    unit,
    qty: parseDecimal(qty, 3),
    rate: parseDecimal(price),
    standard: p ? p[unit] : 0,
    ...(Number.isFinite(exactPaise) && exactPaise > 0
      ? { exact: exactPaise }
      : {}),
  };
  const valid =
    proposed.qty > 0 &&
    proposed.qty <= 1e8 &&
    proposed.rate > 0 &&
    proposed.rate <= 1e8 &&
    (unit !== "bag" || proposed.qty % 1000 === 0) &&
    amount(proposed) > 0;
  const index = cart.findIndex((l) => l.id === p?.id && l.unit === unit);
  useEffect(() => {
    const clean = custMobile.replace(/\D/g, "");
    if (clean.length !== 10) {
      setCustFound(false);
      return;
    }
    let alive = true;
    api<{ name: string } | null>("customers?mobile=" + clean)
      .then((c) => {
        if (!alive) return;
        if (c?.name) {
          setCustName(c.name);
          setCustFound(true);
        } else setCustFound(false);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [custMobile]);
  function quickAddBag(v: Product) {
    const idx = cart.findIndex((l) => l.id === v.id && l.unit === "bag");
    if (idx < 0) {
      const l: Entry = {
        id: v.id,
        unit: "bag",
        qty: 1000,
        rate: v.bag,
        standard: v.bag,
        p: v,
      };
      set([...cart, l]);
    } else {
      set(
        cart.map((l, i) => (i === idx ? { ...l, qty: l.qty + 1000 } : l)),
      );
    }
    notice(t(`+1 bag ${label(v)}`, `+1 થેલી ${label(v)}`), "success");
    err("");
  }
  useEffect(() => {
    if (!allowBackdated) {
      setBillDate(day());
      localStorage.removeItem("billDate");
    }
  }, [allowBackdated]);
  function updateBillDate(next: string) {
    const today = day();
    const clean = next && next <= today ? next : today;
    setBillDate(clean);
    if (allowBackdated) localStorage.setItem("billDate", clean);
    else localStorage.removeItem("billDate");
  }
  useEffect(() => {
    inCash("");
    inOnline("");
    setCashGiven("");
    setConfirmClear(false);
  }, [total]);
  useEffect(() => {
    if (!editingBill) return;
    const loaded: Entry[] = editingBill.items.map((item) => {
      const live = products.find((v) => v.id === item.id);
      const fallback: Product = {
        id: item.id,
        code: item.code,
        gu: item.gu,
        weight: item.weight ?? 50000,
        bag: item.unit === "bag" ? item.standard : 0,
        kg: item.unit === "kg" ? item.standard : 0,
        active: true,
      };
      return {
        id: item.id,
        unit: item.unit,
        qty: item.qty,
        rate: item.rate,
        standard: item.standard,
        ...(item.exact !== undefined ? { exact: item.exact } : {}),
        p: live || fallback,
      };
    });
    set(loaded);
    choose(undefined);
    checkout(false);
    pay(
      editingBill.online > 0
        ? editingBill.cash > 0
          ? 2
          : 1
        : 0,
    );
    payer(editingBill.name || "");
    inCash(editingBill.cash > 0 ? String(editingBill.cash / 100) : "");
    inOnline(editingBill.online > 0 ? String(editingBill.online / 100) : "");
    setCashGiven("");
    setConfirmClear(false);
    err("");
  }, [editingBill]);
  function cancelEdit() {
    clearEditingBill();
    set([]);
    choose(undefined);
    checkout(false);
    pay(0);
    payer("");
    inCash("");
    inOnline("");
    setCashGiven("");
    setConfirmClear(false);
    err("");
  }
  useEffect(() => {
    if (visible)
      api<Bill | null>("last")
        .then(latest)
        .catch(() => {});
  }, [visible]);
  function edit(v: Product, u: Line["unit"] = "bag") {
    const safeUnit = u === "kg" && v.kg <= 0 ? "bag" : u;
    const line = cart.find((l) => l.id === v.id && l.unit === safeUnit);
    const nextRate = line?.rate ?? v[safeUnit];
    const nextQty = line ? line.qty : 1000;
    choose(v);
    select(safeUnit);
    rate(String(nextRate / 100));
    num(String(nextQty / 1000));
    setKgExact(safeUnit === "kg" && line?.exact !== undefined);
    setKgAmount(
      safeUnit === "kg"
        ? String(
            amount({
              id: v.id,
              unit: "kg",
              qty: nextQty,
              rate: nextRate,
              standard: v.kg,
              ...(line?.exact !== undefined ? { exact: line.exact } : {}),
            }) / 100,
          )
        : "",
    );
    err("");
  }
  function onKgQtyChange(val: string) {
    num(val);
    setKgExact(false);
    const q = parseDecimal(val, 3);
    const r = parseDecimal(price);
    if (Number.isFinite(q) && q > 0 && Number.isFinite(r) && r > 0) {
      setKgAmount(
        String(
          amount({ id: p?.id || "", unit: "kg", qty: q, rate: r, standard: r }) /
            100,
        ),
      );
    } else setKgAmount("");
  }
  function onKgAmountChange(val: string) {
    setKgAmount(val);
    const amt = parseDecimal(val);
    const r = parseDecimal(price);
    if (Number.isFinite(amt) && amt > 0 && Number.isFinite(r) && r > 0) {
      setKgExact(true);
      const grams = Math.round((amt * 1000) / r);
      num(grams > 0 ? String(grams / 1000) : "");
    } else {
      setKgExact(false);
      num("");
    }
  }
  function onRateChange(val: string) {
    rate(val);
    if (unit === "kg") {
      const r = parseDecimal(val);
      if (kgExact) {
        const amt = parseDecimal(kgAmount);
        if (Number.isFinite(amt) && amt > 0 && Number.isFinite(r) && r > 0) {
          const grams = Math.round((amt * 1000) / r);
          num(grams > 0 ? String(grams / 1000) : "");
        } else num("");
      } else {
        const q = parseDecimal(qty, 3);
        if (Number.isFinite(q) && q > 0 && Number.isFinite(r) && r > 0) {
          setKgAmount(
            String(
              amount({
                id: p?.id || "",
                unit: "kg",
                qty: q,
                rate: r,
                standard: r,
              }) / 100,
            ),
          );
        } else setKgAmount("");
      }
    }
  }
  function resetSearch() {
    choose(undefined);
    search("");
    page(0);
    list(false);
  }
  function add() {
    if (!p || !valid) return;
    const l = { ...proposed, p };
    const next =
      index < 0 ? [...cart, l] : cart.map((v, i) => (i === index ? l : v));
    set(next);
    notice(
      index < 0
        ? t(
            `Added ${l.qty / 1000} ${unitName(l.unit)} ${label(p)}`,
            `${label(p)} · ${l.qty / 1000} ${unitName(l.unit)} ઉમેર્યા`,
          )
        : t(
            `Updated ${label(p)}`,
            `${label(p)} માં ફેરફાર સાચવ્યો`,
          ),
      "success",
    );
    resetSearch();
    err("");
  }
  async function review() {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    err("");
    try {
      const result = await api("quote", { lines });
      if (result.total !== total) throw Error("STALE");
      checkout(true);
      document.querySelector("main")?.scrollTo(0, 0);
      window.scrollTo(0, 0);
    } catch (e) {
      err(errorText(e, t));
      refresh().catch(() => {});
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  async function sync() {
    try {
      const all = await refresh();
      set(
        cart.map((l) => {
          const v = all.find((x) => x.active && l.id === x.id);
          return !v || v[l.unit] === l.standard
            ? l
            : { ...l, p: v, standard: v[l.unit], rate: v[l.unit] };
        }),
      );
      checkout(false);
      err(
        t(
          "Updated changed lines to standard rates. Remove unavailable items and review.",
          "બદલાયેલી વસ્તુઓના નવા ભાવ તપાસો. બંધ વસ્તુઓ કાઢો.",
        ),
      );
    } catch (e) {
      err(errorText(e, t));
    }
  }
  async function save() {
    if (lock.current) return;
    if (!pending) {
      if (!paid || changed || !cart.length) return;
      if (mode && name.trim() && convertWithCache(name) !== name) {
        payer(convertWithCache(name));
        return;
      }
      if (mode && name.trim() && !validName(name)) {
        err(t("Check the Gujarati name.", "ગુજરાતીમાં નામ તપાસો."));
        return;
      }
    }
    if (editingBill) {
      lock.current = true;
      wait(true);
      err("");
      try {
        const bill = await api<Bill>(
          "bills/" + editingBill.no,
          {
            lines,
            name: mode ? name.trim() : "",
            onlineMethod: mode ? onlineMethod : "paytm",
            cash: tender,
            online: total - tender,
          },
          "PATCH",
        );
        clearEditingBill();
        set([]);
        checkout(false);
        pay(0);
        payer("");
        inCash("");
        inOnline("");
        setCashGiven("");
        setConfirmClear(false);
        if (last?.no === bill.no) latest(bill);
        notice(
          t(
            `Bill #${bill.no} updated (${money(bill.total)})`,
            `બિલ #${bill.no} અપડેટ થયું (${money(bill.total)})`,
          ),
          "success",
        );
        show(bill);
      } catch (e) {
        if (
          e instanceof Error &&
          ["STALE", "INVALID", "PAYMENT", "AMOUNT", "QUANTITY"].includes(
            e.message,
          )
        ) {
          checkout(false);
          refresh().catch(() => {});
        }
        err(errorText(e, t));
      } finally {
        lock.current = false;
        wait(false);
      }
      return;
    }
    lock.current = true;
    wait(true);
    err("");
    const body = pending || {
      lines,
      op: opId(),
      name: mode ? name.trim() : "",
      onlineMethod: mode ? onlineMethod : "paytm",
      cash: tender,
      online: total - tender,
      docType: saleMode === "loose" ? "loose" : "standard",
      ...(custMobile.trim() ? { customerMobile: custMobile.trim() } : {}),
      ...(custName.trim() ? { customerName: custName.trim() } : {}),
      ...(user.role === "owner" && allowBackdated && billDate !== day()
        ? { date: billDate }
        : {}),
    };
    try {
      const other = localStorage.getItem(key);
      if (other && JSON.parse(other).op !== body.op) {
        hold(JSON.parse(other));
        return;
      }
      localStorage.setItem(key, JSON.stringify(body));
      hold(body);
      const bill = await api<Bill>("bills", body);
      localStorage.removeItem(key);
      hold(undefined);
      set([]);
      checkout(false);
      pay(0);
      payer("");
      inCash("");
      inOnline("");
      setCustMobile("");
      setCustName("");
      setCustFound(false);
      setCashGiven("");
      setConfirmClear(false);
      latest(bill);
      notice(
        t(
          `Bill #${bill.no} saved (${money(bill.total)})`,
          `બિલ #${bill.no} સાચવ્યું (${money(bill.total)})`,
        ),
        "success",
      );
      show(bill);
    } catch (e) {
      if (
        e instanceof Error &&
        ["STALE", "INVALID", "PAYMENT", "AMOUNT", "QUANTITY"].includes(
          e.message,
        )
      ) {
        localStorage.removeItem(key);
        hold(undefined);
        checkout(false);
        refresh().catch(() => {});
      }
      err(errorText(e, t));
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  const warning = msg && (
    <div className="error" role="alert">
      {msg}
    </div>
  );
  if (pending)
    return (
      <div className="panel stack">
        <h2>{t("Confirm saved bill", "બિલ સાચવાયું છે કે નહીં તે તપાસો")}</h2>
        <b>
          {money(pending.cash + pending.online)} · {pending.op.slice(0, 8)}
        </b>
        <p>
          {t(
            "Retry this exact bill before making another sale.",
            "નવું બિલ બનાવતાં પહેલાં આ જ બિલ ફરી તપાસો.",
          )}
        </p>
        {warning}
        <div className="row wrap">
          <button className="primary grow" disabled={busy} onClick={save}>
            <RefreshCw size={18} />
            {busy
              ? t("Saving…", "સાચવી રહ્યા છીએ…")
              : t("Retry safely", "ફરી પ્રયાસ કરો")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const next = [...queue, pending];
              saveQueue(next);
              localStorage.removeItem(key);
              hold(undefined);
              set([]);
              checkout(false);
              pay(0);
              payer("");
              inCash("");
              inOnline("");
              setCashGiven("");
              setConfirmClear(false);
              err("");
              notice(
                t(
                  "Queued offline. Will sync automatically when online.",
                  "ઓફલાઇન કતારમાં ઉમેર્યું. ઇન્ટરનેટ આવતાં આપમેળે સિંક થશે.",
                ),
                "info",
              );
            }}
          >
            {t("Queue & new bill", "પછી સિંક કરો")}
          </button>
        </div>
      </div>
    );
  const stale = changed && (
    <div className="error">
      {t("Prices changed. Review before saving.", "ભાવ બદલાયા છે. ફરી તપાસો.")}{" "}
      <button onClick={sync}>{t("Load latest rates", "નવા ભાવ લાવો")}</button>
    </div>
  );
  const summary = (
    <div className="panel cart">
      <div className="row between">
        <h2>{t("Current bill", "ચાલુ બિલ")}</h2>
        {step ? (
          <button
            type="button"
            className="link"
            onClick={() => {
              checkout(false);
              err("");
            }}
          >
            <Pencil size={14} />
            {t("Edit bill", "બિલ બદલો")}
          </button>
        ) : (
          <span className="pill">
            {cart.length} {t("items", "વસ્તુઓ")}
            {bagTotal > 0 ? ` · ${bagTotal} ${unitName("bag")}` : ""}
            {kgTotal > 0 ? ` · ${kgTotal} ${unitName("kg")}` : ""}
          </span>
        )}
      </div>
      {!cart.length ? (
        <Blank>
          <ShoppingBag size={32} />
          <b>{t("Start a new bill", "નવું બિલ શરૂ કરો")}</b>
          <small>
            {t(
              "Search for a product or use a shortcut.",
              "વસ્તુ શોધો અથવા ઝડપી પસંદગી કરો.",
            )}
          </small>
        </Blank>
      ) : (
        cart.map((l) => (
          <div className="entry" key={l.id + l.unit}>
            <button
              className="flat grow"
              onClick={() => {
                checkout(false);
                edit(l.p, l.unit);
                document.querySelector("main")?.scrollTo(0, 0);
                window.scrollTo(0, 0);
              }}
            >
              <div className="grow">
                <b>
                  {label(l.p)}
                  {l.unit === "bag" && l.p.weight
                    ? ` · ${l.p.weight / 1000} ${unitName("kg")}`
                    : ""}{" "}
                  <Pencil size={13} />
                </b>
                <small>
                  {l.qty / 1000} {unitName(l.unit)} × {money(l.rate)}
                </small>
                {l.rate !== l.p[l.unit] && (
                  <small className="highlight">
                    {t("Standard", "મૂળ ભાવ")} {money(l.p[l.unit])}
                  </small>
                )}
              </div>
              <b>{money(amount(l))}</b>
            </button>
            <button
              className="plain"
              aria-label={t("Remove", "કાઢો")}
              onClick={() => {
                const next = cart.filter((i) => i !== l);
                set(next);
                if (!next.length) checkout(false);
              }}
            >
              <Trash2 size={17} />
            </button>
          </div>
        ))
      )}
      <div className="row between total">
        {t("Total", "કુલ રકમ")}
        <strong>{money(total)}</strong>
      </div>
      {!step && cart.length > 0 && (
        confirmClear ? (
          <div className="row between wrap" style={{ marginBottom: 10 }}>
            <small>{t("Clear all items from this bill?", "આ બિલની બધી વસ્તુઓ કાઢી નાખવી છે?")}</small>
            <div className="row">
              <button className="small" onClick={() => setConfirmClear(false)}>
                {t("Cancel", "રદ કરો")}
              </button>
              <button
                className="small danger-outline"
                onClick={() => {
                  set([]);
                  setConfirmClear(false);
                  err("");
                }}
              >
                {t("Clear bill", "બિલ સાફ કરો")}
              </button>
            </div>
          </div>
        ) : (
          <div className="row" style={{ justifyContent: "flex-end", marginBottom: 8 }}>
            <button
              className="link"
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 size={15} />
              {t("Clear bill", "બિલ સાફ કરો")}
            </button>
          </div>
        )
      )}
      {!step && (
        <button
          className="primary full"
          disabled={!cart.length || busy || changed || !!p}
          onClick={review}
        >
          {t("Checkout", "ચુકવણી કરો")}
          <ArrowRight size={18} />
        </button>
      )}
    </div>
  );
  if (step)
    return (
      <div className="pos-scroll-view">
        <Head
          title={t("Payment", "ચુકવણી")}
          back={() => {
            checkout(false);
            err("");
          }}
        />
        <div className="split">
          <div className="panel stack">
            <h2>{t("Payment method", "ચુકવણીની રીત")}</h2>
            <div className="tabs">
              {[
                t("Cash", "રોકડ"),
                t("Online", "ઓનલાઇન"),
                t("Mixed", "મિશ્ર"),
              ].map((v, i) => (
                <button
                  key={v}
                  aria-pressed={mode === i}
                  onClick={() => {
                    pay(i);
                    err("");
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
            {mode === 0 && (
              <div className="stack">
                <Field
                  title={t("Cash given (₹)", "ગ્રાહકે આપેલી રોકડ (₹)")}
                  inputMode="decimal"
                  placeholder={String(total / 100)}
                  value={cashGiven}
                  onChange={(e) => setCashGiven(e.target.value)}
                />
                <div className="row wrap">
                  {quickCash.map((amt) => (
                    <button
                      type="button"
                      key={amt}
                      className="small chip"
                      onClick={() =>
                        setCashGiven(amt === total ? "" : String(amt / 100))
                      }
                    >
                      {amt === total ? t("Exact", "પૂરેપૂરી") : money(amt)}
                    </button>
                  ))}
                </div>
                {cashGiven.trim() && Number.isFinite(cashChange) && (
                  <div className={cashChange < 0 ? "change-box short" : "change-box"}>
                    <span>
                      {cashChange < 0
                        ? t("Short by", "ઓછી રકમ")
                        : t("Change to return", "પાછા આપવાની રકમ")}
                    </span>
                    <b>{money(Math.abs(cashChange))}</b>
                  </div>
                )}
              </div>
            )}
            {mode === 2 && (
              <div className="stack">
                <div className="mixed-grid">
                  <Field
                    title={t("Cash (₹)", "રોકડ (₹)")}
                    inputMode="decimal"
                    placeholder="0"
                    value={cash}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setCashSplit(e.target.value)}
                  />
                  <Field
                    title={t("Online (₹)", "ઓનલાઇન (₹)")}
                    inputMode="decimal"
                    placeholder="0"
                    value={online}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setOnlineSplit(e.target.value)}
                  />
                </div>
                <div
                  className={
                    paid
                      ? "split-summary ok"
                      : cash.trim() || online.trim()
                        ? "split-summary bad"
                        : "split-summary"
                  }
                >
                  <span>
                    {t("Bill total", "બિલની કુલ રકમ")}: <b>{money(total)}</b>
                  </span>
                  <b>
                    {paid
                      ? `${money(tender)} + ${money(onlineAmt)}`
                      : Number.isFinite(tender) && Number.isFinite(onlineAmt) && (cash.trim() || online.trim())
                        ? t("Check split", "રકમ તપાસો")
                        : t("Enter either amount", "એક રકમ લખો")}
                  </b>
                </div>
              </div>
            )}
            {mode !== 0 && (
              <>
                {mode === 1 && (
                  <div className="row between">
                    <b>{t("Online amount", "ઓનલાઇન રકમ")}</b>
                    <h2>{money(total)}</h2>
                  </div>
                )}
                <div className="field">
                  <label>{t("Receive in", "નાણાં ક્યાં આવ્યા?")}</label>
                  <div className="tabs">
                    <button
                      type="button"
                      aria-pressed={onlineMethod === "paytm"}
                      onClick={() => setOnlineMethod("paytm")}
                    >
                      <Smartphone size={15} /> Paytm
                    </button>
                    <button
                      type="button"
                      aria-pressed={onlineMethod === "hdfc"}
                      onClick={() => setOnlineMethod("hdfc")}
                    >
                      HDFC Bank
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="online-payer-name">
                    {t("Online payer name (optional)", "ચૂકવનારનું નામ (મરજિયાત)")}
                  </label>
                  <GujaratiInput
                    id="online-payer-name"
                    inputRef={nameInput}
                    maxLength={90}
                    placeholder={t("Optional · Type in English", "મરજિયાત · અંગ્રેજીમાં લખો")}
                    value={name}
                    onValue={(next) => {
                      payer(next);
                      err("");
                    }}
                  />
                </div>
              </>
            )}
            <div className="grid2">
              <Field
                title={t("Customer mobile (optional)", "ગ્રાહક મોબાઇલ (મરજિયાત)")}
                type="tel"
                inputMode="numeric"
                maxLength={10}
                placeholder={t("Auto-fills name", "નામ આપમેળે આવશે")}
                value={custMobile}
                onChange={(e) => setCustMobile(e.target.value)}
              />
              <div className="field">
                <label htmlFor="pos-cust-name">
                  {t("Customer name (optional)", "ગ્રાહકનું નામ (મરજિયાત)")}
                </label>
                <GujaratiInput
                  id="pos-cust-name"
                  placeholder={t("Saved for future", "ભવિષ્ય માટે સાચવાશે")}
                  value={custName}
                  onValue={(v) => setCustName(v)}
                />
              </div>
            </div>
            {custFound && (
              <small className="highlight">
                {t("Existing customer auto-filled.", "જૂના ગ્રાહકનું નામ આપમેળે ભરાયું.")}
              </small>
            )}
            {!editingBill && user.role === "owner" && allowBackdated && (
              <div className="field">
                <Field
                  title={t("Bill date", "બિલની તારીખ")}
                  type="date"
                  max={day()}
                  value={billDate}
                  onChange={(e) => updateBillDate(e.target.value)}
                />
                {billDate !== day() && (
                  <small className="highlight">
                    {t(
                      "This bill will be saved under the selected previous date.",
                      "આ બિલ પસંદ કરેલી પાછલી તારીખે સાચવવામાં આવશે.",
                    )}
                  </small>
                )}
              </div>
            )}
            {!paid && (
              <small>
                {t(
                  "Enter cash or online amount (both must be greater than zero).",
                  "રોકડ કે ઓનલાઇન રકમ લખો (બંને શૂન્ય કરતાં વધુ હોવી જોઈએ).",
                )}
              </small>
            )}
            {warning}
            {stale}
            <button
              className="primary full"
              disabled={
                busy ||
                changed ||
                !paid ||
                (mode === 0 &&
                  !!cashGiven.trim() &&
                  (!Number.isFinite(cashChange) || cashChange < 0)) ||
                (!!mode && !!name.trim() && !validName(convertWithCache(name)))
              }
              onClick={save}
            >
              <Check size={18} />
              {editingBill
                ? `${t("Update bill", "બિલ અપડેટ કરો")} #${editingBill.no}`
                : t("Save bill", "બિલ સાચવો")}{" "}
              · {money(total)}
            </button>
          </div>
          {summary}
        </div>
      </div>
    );
  return (
    <div className="pos-page">
      <Head
        title={
          editingBill
            ? `${t("Edit bill", "બિલ બદલો")} #${editingBill.no}`
            : saleMode === "loose"
              ? t("Loose kg bill", "છૂટક કિલો બિલ")
              : t("New bill", "નવું બિલ")
        }
        sub={
          editingBill
            ? t("Changes keep this bill number", "આ જ બિલ નંબર રહેશે")
            : undefined
        }
        action={
          editingBill ? (
            <button onClick={cancelEdit}>
              <X size={17} />
              {t("Cancel", "રદ કરો")}
            </button>
          ) : last ? (
            <button onClick={() => show(last)}>
              <Clock3 size={17} />
              {t("Last bill", "છેલ્લું બિલ")} #{last.no}
            </button>
          ) : (
            <button onClick={() => go("printer")}>
              <Printer size={17} />
              {t("Printer", "પ્રિન્ટર")}
            </button>
          )
        }
      />
      {queue.length > 0 && (
        <div className="info row between" role="status" style={{ margin: 0 }}>
          <small style={{ color: "inherit", fontWeight: 600 }}>
            {t(
              `${queue.length} offline bill${queue.length > 1 ? "s" : ""} waiting to sync`,
              `${queue.length} ઓફલાઇન બિલ સિંક બાકી`,
            )}
          </small>
          <button
            type="button"
            className="small"
            disabled={syncingQueue}
            onClick={() => void flushQueue(true)}
          >
            <RefreshCw size={14} />
            {syncingQueue
              ? t("Syncing…", "સિંક…")
              : t("Sync now", "સિંક કરો")}
          </button>
        </div>
      )}
      {warning}
      {stale}
      <div className="pos-body">
        <div className={p ? "panel stack pos-edit" : "panel stack pos-card"}>
          {p ? (
            <>
              <div className="row between">
                <div>
                  <small>
                    {p.code} · {p.weight / 1000}{" "}
                    {t("kg per bag", "કિલો પ્રતિ થેલી")}
                  </small>
                  <h2>{label(p)}</h2>
                </div>
                <button className="plain" onClick={resetSearch}>
                  <X />
                </button>
              </div>
              {p.kg > 0 && (
                <div className="tabs">
                  {(["bag", "kg"] as const).map((u) => (
                    <button
                      key={u}
                      aria-pressed={unit === u}
                      onClick={() => edit(p, u)}
                    >
                      {unitName(u)} · {money(p[u])}
                    </button>
                  ))}
                </div>
              )}
              <div className="grid2">
                <Field
                  title={
                    unit === "kg"
                      ? t("Quantity (kg)", "જથ્થો (કિલો)")
                      : t("Quantity", "જથ્થો")
                  }
                  inputMode="decimal"
                  placeholder={unit === "kg" ? "e.g. 2.5" : "1"}
                  value={qty}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    unit === "kg"
                      ? onKgQtyChange(e.target.value)
                      : num(e.target.value)
                  }
                />
                <Field
                  title={
                    unit === "kg"
                      ? t("Rate / kg (₹)", "કિલો ભાવ (₹)")
                      : t("Selling rate (₹)", "વેચાણ ભાવ (₹)")
                  }
                  inputMode="decimal"
                  placeholder={t("Rate ₹", "ભાવ ₹")}
                  value={price}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => onRateChange(e.target.value)}
                />
              </div>
              {unit === "kg" && (
                <Field
                  title={t(
                    "Or enter customer amount (₹)",
                    "અથવા ગ્રાહકની રકમ લખો (₹)",
                  )}
                  inputMode="decimal"
                  placeholder={t("e.g. 500", "દા.ત. 500")}
                  value={kgAmount}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => onKgAmountChange(e.target.value)}
                />
              )}
              <small>
                {t("Standard rate", "મૂળ ભાવ")} {money(p[unit])} ·{" "}
                {t("Changes apply to this bill only", "ફેરફાર ફક્ત આ બિલ માટે છે")}
              </small>
              <div className="row wrap">
                <button className="accent grow" disabled={!valid} onClick={add}>
                  {index < 0 ? <Plus size={18} /> : <Check size={18} />}
                  {index < 0
                    ? t("Add to bill", "બિલમાં ઉમેરો")
                    : t("Update item", "ફેરફાર સાચવો")}{" "}
                  {valid && money(amount(proposed))}
                </button>
                {index >= 0 && (
                  <button
                    type="button"
                    className="danger-outline"
                    onClick={() => {
                      const next = cart.filter((_, i) => i !== index);
                      set(next);
                      notice(
                        t(
                          `Removed ${label(p)}`,
                          `${label(p)} બિલમાંથી કાઢી નાખી`,
                        ),
                        "info",
                      );
                      resetSearch();
                      err("");
                    }}
                  >
                    <Trash2 size={17} />
                    {t("Remove", "કાઢો")}
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="row between wrap" style={{ gap: 8 }}>
                <h3>
                  {saleMode === "bag"
                    ? t("Products", "વસ્તુઓ")
                    : t("Loose kg products", "છૂટક કિલો વસ્તુઓ")}{" "}
                  ({(saleMode === "loose" ? active.filter((x) => x.kg > 0) : active).length})
                </h3>
              </div>
              {active.length > 0 && (
                <div className="quick-grid">
                  {(saleMode === "loose" ? active.filter((x) => x.kg > 0) : active).map((v) => {
                    const inCart = cart.filter((l) => l.id === v.id);
                    let thumb = v.imageUrl || "";
                    if (!thumb) {
                      try {
                        const m = JSON.parse(localStorage.getItem("productImages") || "{}");
                        thumb = m[v.code] || "";
                      } catch {}
                    }
                    return (
                      <div className="quick-card-wrap" key={v.id}>
                        <button
                          className={
                            inCart.length ? "quick-card in-cart" : "quick-card"
                          }
                          onClick={() =>
                            saleMode === "bag"
                              ? quickAddBag(v)
                              : edit(v, "kg")
                          }
                        >
                          <div className="quick-card-main">
                            {thumb && (
                              <img src={thumb} alt={label(v)} className="quick-thumb" />
                            )}
                            <div className="quick-card-info">
                              <b>{label(v)}</b>
                              <small>
                                {v.code} · {v.weight / 1000} {unitName("kg")}
                              </small>
                            </div>
                          </div>
                          <div className="row between quick-price">
                            <span>
                              {saleMode === "loose"
                                ? `${money(v.kg)} / kg`
                                : money(v.bag)}
                            </span>
                          </div>
                          {inCart.length > 0 && (
                            <span className="pill mini-pill">
                              {inCart
                                .map((l) => `${l.qty / 1000} ${unitName(l.unit)}`)
                                .join(" + ")}
                            </span>
                          )}
                        </button>
                        {saleMode === "bag" && (
                          <button
                            type="button"
                            className="quick-edit"
                            aria-label={t(
                              `Edit ${label(v)}`,
                              `${label(v)} ભાવ/જથ્થો બદલો`,
                            )}
                            onClick={() => edit(v, "bag")}
                          >
                            <Pencil size={13} />
                          </button>
                        )}
                        {inCart.length > 0 && (
                          <button
                            type="button"
                            className="quick-remove"
                            aria-label={t(
                              `Remove ${label(v)}`,
                              `${label(v)} કાઢો`,
                            )}
                            onClick={() => {
                              set(cart.filter((l) => l.id !== v.id));
                              notice(
                                t(
                                  `Removed ${label(v)}`,
                                  `${label(v)} બિલમાંથી કાઢી નાખી`,
                                ),
                                "info",
                              );
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {!active.length && (
                <Blank>
                  {t("No matching products", "વસ્તુ મળી નથી")}
                  {!active.length && user.role === "owner" && (
                    <button onClick={() => go("products")}>
                      {t("Add products", "વસ્તુઓ ઉમેરો")}
                    </button>
                  )}
                </Blank>
              )}
            </>
          )}
        </div>
        {!p && cart.length > 0 && (
          <button
            type="button"
            className="fab-checkout"
            disabled={busy || changed}
            onClick={review}
          >
            <span>{money(total)}</span>
            <span>· {t("Checkout", "ચુકવણી કરો")}</span>
            <ArrowRight size={17} />
          </button>
        )}
      </div>
    </div>
  );
}
export function MyBills() {
  const { t, show } = useShop();
  const { data, wait, reload } = useData<Bill[]>("my-bills");
  const rows = data || [];
  const paid = (b: Bill) =>
    b.online
      ? b.cash
        ? t("Mixed", "મિશ્ર")
        : t("Online", "ઓનલાઇન")
      : t("Cash", "રોકડ");
  return (
    <div className="products-page">
      <Head
        title={t("Recent bills", "તાજેતરનાં બિલ")}
        sub={t("Tap a bill to view, reprint, or edit", "જોવા, ફરી પ્રિન્ટ કરવા કે બદલવા બિલ પર ટૅપ કરો")}
        action={
          <button onClick={reload} className="icon" aria-label={t("Refresh", "ફરી લોડ કરો")}>
            <RefreshCw size={18} />
          </button>
        }
      />
      {wait || (
        <div className="panel products-card">
          <div className="row between" style={{ marginBottom: 8 }}>
            <h2>
              {t("Bills", "બિલ")} ({rows.length})
            </h2>
            <b>{money(rows.reduce((s, b) => s + b.total, 0))}</b>
          </div>
          <div className="scroll-panel products-scroll">
            {rows.length ? (
              rows.map((b) => (
                <button className="flat list" key={b.no} onClick={() => show(b)}>
                  <span className="badge">
                    {b.online ? <Smartphone /> : <Banknote />}
                  </span>
                  <div className="grow">
                    <b>
                      #{b.no} · {paid(b)} {b.name}
                    </b>
                    <small>{stamp(b.date)}</small>
                    <small className="item-summary">
                      {b.items
                        .map(
                          (i) =>
                            `${i.gu}${i.weight ? ` (${i.weight / 1000} kg)` : ""} · ${i.qty / 1000} ${i.unit === "bag" ? t("bag", "થેલી") : t("kg", "કિલો")} × ${money(i.rate)}`,
                        )
                        .join(", ")}
                    </small>
                  </div>
                  <div className="right">
                    <b>{money(b.total)}</b>
                  </div>
                  <ChevronRight size={16} />
                </button>
              ))
            ) : (
              <Blank>
                <ReceiptText size={30} />
                {t("No bills yet", "હજુ સુધી કોઈ બિલ નથી")}
              </Blank>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
