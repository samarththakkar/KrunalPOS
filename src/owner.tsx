import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Plus,
  Printer,
  Package,
  ChevronRight,
  Download,
  UserRound,
  Banknote,
  Smartphone,
  Save,
  ReceiptText,
  Scale,
  Layers,
  RefreshCw,
} from "lucide-react";
import {
  Head,
  Field,
  Blank,
  SearchBox,
  Pager,
  useData,
  useShop,
  find,
} from "./ui";
import { api, errorText, native, dayLabel } from "./api";
import { transliterate } from "./names";
import {
  type Product,
  type User,
  type Bill,
  stamp,
  day,
  money,
  parseDecimal,
} from "./model";
export function Owner({ dashboard = false }: { dashboard?: boolean }) {
  const { user, t, gu, go, show, notice } = useShop();
  const [from, start] = useState(day()),
    [to, end] = useState(day()),
    [q, query] = useState(""),
    [tab, select] = useState(0),
    [page, pg] = useState(0);
  const url = "sales?from=" + from + "&to=" + to;
  const { data, wait, reload } = useData<Bill[]>(url);
  const rows = (data || []).filter((b) =>
    [
      String(b.no),
      b.name,
      b.staff,
      ...b.items.flatMap((i) => [i.gu, i.code]),
    ]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().replace(/^#/, "").toLowerCase()),
  );
  const cash = rows.reduce((a, b) => a + b.cash, 0),
    online = rows.reduce((a, b) => a + b.online, 0),
    total = cash + online;
  const items = rows.flatMap((b) => b.items.map((i) => ({ ...i, b })));
  const overrides = items.filter((i) => i.rate !== i.standard);
  const unit = (s: string) =>
    s === "bag" ? t("bags", "થેલી") : t("kg", "કિલો");
  function group<T>(arr: T[], id: (x: T) => string) {
    const m = new Map<string, T[]>();
    arr.forEach((x) => {
      const k = id(x);
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(x);
    });
    return [...m.values()];
  }
  const products = group(items, (i) => i.id + i.unit),
    staff = group(rows, (b) => b.staffId);
  const paid = (b: Bill) =>
    b.online
      ? b.cash
        ? t("Mixed", "મિશ્ર")
        : t("Online", "ઓનલાઇન")
      : t("Cash", "રોકડ");
  const bills = rows
    .filter((b) => tab !== 1 || b.online)
    .map((b) => (
      <button className="flat list" key={b.no} onClick={() => show(b)}>
        <span className="badge">
          {b.online ? <Smartphone /> : <Banknote />}
        </span>
        <div className="grow">
          <b>
            #{b.no} · {b.staff}
          </b>
          <small>
            {dashboard ? stamp(b.date).slice(-5) : stamp(b.date)} · {paid(b)}{" "}
            {b.name}
          </small>
        </div>
        <div className="right">
          <b>{money(tab === 1 ? b.online : b.total)}</b>
          {!dashboard && b.cash > 0 && b.online > 0 && tab === 0 && (
            <small>
              {money(b.cash)} + {money(b.online)}
            </small>
          )}
        </div>
        <ChevronRight size={16} />
      </button>
    ));
  const groups = [
    bills,
    bills,
    overrides.map((i) => (
      <button
        onClick={() => show(i.b)}
        className="flat list"
        key={i.id + i.unit + i.b.no}
      >
        <div className="grow">
          <b>
            #{i.b.no} · {i.gu}
          </b>
          <small>
            {i.b.staff} · {i.qty / 1000} {unit(i.unit)}
          </small>
        </div>
        {money(i.standard)} → {money(i.rate)}
      </button>
    )),
    products.map((g) => (
      <div key={g[0].id + g[0].unit} className="list row">
        <div className="grow">
          <b>{g[0].gu}</b>
          <small>
            {g.reduce((a, v) => a + v.qty, 0) / 1000} {unit(g[0].unit)}
          </small>
        </div>
        <b>{money(g.reduce((a, v) => a + v.amount, 0))}</b>
      </div>
    )),
    staff.map((g) => (
      <div key={g[0].staffId} className="list row">
        <div className="grow">
          <b>
            {g[0].staff} · {g.length} {t("bills", "બિલ")}
          </b>
          <small>
            {t("Cash", "રોકડ")} {money(g.reduce((a, v) => a + v.cash, 0))} ·{" "}
            {t("Online", "ઓનલાઇન")} {money(g.reduce((a, v) => a + v.online, 0))}
          </small>
        </div>
        <b>{money(g.reduce((a, v) => a + v.total, 0))}</b>
      </div>
    )),
  ];
  async function download(format: string) {
    try {
      const blob = await api<Blob>(url + "&format=" + format);
      const filename = "Krunal-" + from + "-" + to + "." + format;
      if (native) {
        const files = [new File([blob], filename, { type: blob.type })];
        if (navigator.canShare?.({ files })) await navigator.share({ files });
        else
          notice(
            t(
              "Open reports in a browser to download on this device.",
              "ડાઉનલોડ કરવા માટે બ્રાઉઝરમાં અહેવાલ ખોલો.",
            ),
          );
        return;
      }
      const a = document.createElement("a");
      a.download = filename;
      a.href = URL.createObjectURL(blob);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 15000);
    } catch (e) {
      notice(errorText(e, t));
    }
  }
  return (
    <>
      <Head
        title={
          dashboard
            ? t("Sales overview", "વેચાણ સારાંશ")
            : t("Sales reports", "વેચાણ અહેવાલ")
        }
        sub={dashboard ? dayLabel(day()) : t("Owner", "માલિક")}
        action={
          dashboard ? (
            <button className="accent" onClick={() => go("pos")}>
              <Plus size={18} />
              {t("New bill", "નવું બિલ")}
            </button>
          ) : (
            <button onClick={reload} className="icon">
              <RefreshCw size={18} />
            </button>
          )
        }
      />
      {!dashboard && (
        <div className="panel stack">
          <div className="grid2">
            <Field
              title={t("From", "શરૂઆત")}
              type="date"
              value={from}
              onChange={(e) => {
                start(e.target.value);
                pg(0);
              }}
            />
            <Field
              title={t("To", "અંત")}
              type="date"
              value={to}
              onChange={(e) => {
                end(e.target.value);
                pg(0);
              }}
            />
          </div>
          <div className="row wrap">
            <small className="grow">
              {t("Export full date range", "પસંદ કરેલી બધી તારીખોની નિકાસ")}
            </small>
            {["xlsx", "csv"].map((x) => (
              <button key={x} disabled={!data} onClick={() => download(x)}>
                <Download size={16} />
                {x.toUpperCase()}
              </button>
            ))}
          </div>
          <SearchBox
            value={q}
            onChange={(v) => {
              query(v);
              pg(0);
            }}
            placeholder={t(
              "Bill, payer, product or cashier",
              "બિલ, નામ, વસ્તુ કે કેશિયર",
            )}
          />
        </div>
      )}
      {wait || (
        <>
          <div className="overview">
            <div className={dashboard ? "hero" : "hero report-hero"}>
              <img src="/fields.svg" alt="" />
              <div className="row between">
                <span>
                  {dashboard
                    ? t("Today’s sales", "આજનું વેચાણ")
                    : t("Total sales", "કુલ વેચાણ")}
                </span>
                {dashboard && (
                  <button
                    aria-label={t("Refresh", "ફરી લોડ કરો")}
                    className="plain"
                    onClick={reload}
                  >
                    <RefreshCw size={16} />
                  </button>
                )}
              </div>
              <strong>{money(total)}</strong>
              <div className="breakdown">
                <div>
                  <span>
                    <Banknote size={16} />
                    {t("Cash", "રોકડ")}
                  </span>
                  <b>{money(cash)}</b>
                </div>
                <div>
                  <span>
                    <Smartphone size={15} />
                    {t("Online", "ઓનલાઇન")}
                  </span>
                  <b>{money(online)}</b>
                </div>
              </div>
            </div>
            <div className="panel stats">
              {[
                [ReceiptText, t("Bills", "બિલ"), rows.length],
                [
                  Layers,
                  t("Bags sold", "થેલી વેચાણ"),
                  items
                    .filter((i) => i.unit === "bag")
                    .reduce((a, i) => a + i.qty, 0) / 1000,
                ],
                [
                  Scale,
                  t("Loose kg", "છૂટક કિલો"),
                  items
                    .filter((i) => i.unit === "kg")
                    .reduce((a, i) => a + i.qty, 0) / 1000,
                ],
                [PencilIcon, t("Rate changes", "બદલેલા ભાવ"), overrides.length],
              ].map(([Icon, title, n]: any) => (
                <div key={title}>
                  <Icon size={17} />
                  <small>{title}</small>
                  <b>{n}</b>
                </div>
              ))}
            </div>
          </div>
          <div className="panel">
            {dashboard ? (
              <div className="row between">
                <h2>{t("Recent bills", "તાજેતરનાં બિલ")}</h2>
                <button className="link" onClick={() => go("reports")}>
                  {t("View all", "બધાં જુઓ")} <ArrowRight size={15} />
                </button>
              </div>
            ) : (
              <div className="row wrap">
                {[
                  t("Bills", "બિલ"),
                  t("Online", "ઓનલાઇન"),
                  t("Overrides", "ભાવ ફેરફાર"),
                  t("Products", "વસ્તુઓ"),
                  t("Staff", "સ્ટાફ"),
                ].map((v, i) => (
                  <button
                    className="small"
                    key={i}
                    aria-pressed={tab === i}
                    onClick={() => {
                      select(i);
                      pg(0);
                    }}
                  >
                    {v}
                  </button>
                ))}
              </div>
            )}
            {groups[tab].length ? (
              groups[tab].slice(page * 15, page * 15 + (dashboard ? 5 : 15))
            ) : (
              <Blank>
                <ReceiptText size={30} />
                {t("No matching sales", "વેચાણ મળ્યું નથી")}
              </Blank>
            )}
            {!dashboard && (
              <Pager
                n={Math.ceil(groups[tab].length / 15)}
                page={page}
                set={pg}
              />
            )}
          </div>
          {dashboard && (
            <div className="grid2">
              <button onClick={() => go("products")}>
                <Package size={17} />
                {t("Update rates", "ભાવ બદલો")}
              </button>
              <button onClick={() => go("printer")}>
                <Printer size={17} />
                {t("Printer setup", "પ્રિન્ટર સેટિંગ")}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
import { Pencil as PencilIcon } from "lucide-react";
export function Products() {
  const { t, gu, products, refresh, notice } = useShop();
  const [q, query] = useState(""),
    [pg, page] = useState(0),
    [editing, edit] = useState<Product | null>(),
    [bulk, mode] = useState(false),
    [rates, update] = useState<Record<string, string>>({}),
    [busy, wait] = useState(false),
    [snapshot, freeze] = useState<Product[]>([]);
  const all = find(bulk ? snapshot : products, q);
  const get = (p: Product, k: "bag" | "kg") =>
    rates[p.id + k] ?? (k === "kg" && p.kg === 0 ? "" : String(p[k] / 100));
  async function save() {
    const changed = snapshot
      .filter((v) => rates[v.id + "bag"] != null || rates[v.id + "kg"] != null)
      .map((p) => {
        const kgText = get(p, "kg").trim();
        return {
          ...p,
          bag: parseDecimal(get(p, "bag")),
          kg: kgText ? parseDecimal(kgText) : 0,
        };
      });
    if (!changed.length) return;
    wait(true);
    try {
      await api("prices", changed);
      await refresh();
      mode(false);
      update({});
      notice(t("Prices saved.", "ભાવ સાચવ્યા."));
    } catch (e) {
      notice(errorText(e, t));
    } finally {
      wait(false);
    }
  }
  if (editing !== undefined)
    return <ProductForm p={editing} close={() => edit(undefined)} />;
  return (
    <>
      <Head
        title={bulk ? t("Daily rates", "દૈનિક ભાવ") : t("Products", "વસ્તુઓ")}
        sub={String(products.length) + " " + t("products", "વસ્તુઓ")}
        action={
          bulk ? (
            <button
              onClick={() => {
                mode(false);
                update({});
              }}
            >
              {t("Cancel", "રદ કરો")}
            </button>
          ) : (
            <button className="accent" onClick={() => edit(null)}>
              <Plus size={16} />
              {t("Add product", "વસ્તુ ઉમેરો")}
            </button>
          )
        }
      />
      <div className="panel stack">
        <div className="row wrap">
          <SearchBox
            placeholder={t("Product name or code", "નામ કે કોડ")}
            value={q}
            onChange={(v) => {
              query(v);
              page(0);
            }}
          />
          {bulk ? (
            <button
              className="primary"
              disabled={busy || !Object.keys(rates).length}
              onClick={save}
            >
              {t("Save rates", "ભાવ સાચવો")}
            </button>
          ) : (
            <button
              onClick={() => {
                mode(true);
                freeze(products);
              }}
            >
              {t("Bulk prices", "સામૂહિક ભાવ")}
            </button>
          )}
        </div>
        <div>
          {all.slice(pg * 12, pg * 12 + 12).map((p) =>
            bulk ? (
              <div key={p.id} className="list rategrid">
                <b>
                  {p.gu}
                  <small>{p.code}</small>
                </b>
                {(["bag", "kg"] as const).map((k) => (
                  <Field
                    key={k}
                    title={
                      k === "bag" ? t("Bag ₹", "થેલી ₹") : t("kg ₹", "કિલો ₹")
                    }
                    inputMode="decimal"
                    value={get(p, k)}
                    onChange={(e) =>
                      update({ ...rates, [p.id + k]: e.target.value })
                    }
                  />
                ))}
              </div>
            ) : (
              <button className="flat list" key={p.id} onClick={() => edit(p)}>
                <div className="grow">
                  <b>{p.gu}</b>
                  <small>
                    {p.code} · {p.weight / 1000} {t("kg", "કિલો")}{" "}
                    {!p.active && t("• Inactive", "• બંધ")}
                  </small>
                </div>
                <div className="right">
                  {money(p.bag)}
                  <small>
                    {p.kg > 0
                      ? `${money(p.kg)} / ${t("kg", "કિલો")}`
                      : t("Bag only", "ફક્ત થેલી")}
                  </small>
                </div>
                <ChevronRight size={17} />
              </button>
            ),
          )}
          {!all.length && (
            <Blank>{t("No products found", "વસ્તુ મળી નથી")}</Blank>
          )}
        </div>
        <Pager n={Math.ceil(all.length / 12)} page={pg} set={page} />
      </div>
    </>
  );
}
function ProductForm({ p, close }: { p: Product | null; close: () => void }) {
  const { t, products, refresh, notice } = useShop();
  const [busy, wait] = useState(false);
  const [guName, setGuName] = useState(p?.gu || "");
  const nextCode = String(
    products.reduce(
      (m, x) => (/^\d+$/.test(x.code) ? Math.max(m, Number(x.code)) : m),
      0,
    ) + 1,
  ).padStart(3, "0");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const guValue = transliterate(guName);
    setGuName(guValue);
    wait(true);
    const kgText = String(data.kg || "").trim();
    const kgVal = kgText ? parseDecimal(kgText) : 0;
    try {
      await api("products", {
        id: p?.id,
        code: p ? p.code : "",
        gu: guValue,
        weight: parseDecimal(String(data.weight), 3),
        active: !!data.active,
        bag: parseDecimal(String(data.bag)),
        kg: kgVal,
      });
      await refresh();
      close();
      notice(t("Product saved.", "વસ્તુ સાચવી."));
    } catch (e) {
      notice(errorText(e, t));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <Head title={t("Product details", "વસ્તુની વિગતો")} back={close} />
      <form className="panel stack" onSubmit={save}>
        <div className="grid2">
          <Field
            title={t("Code (auto)", "કોડ (ઓટો)")}
            name="code"
            value={p ? p.code : nextCode}
            readOnly
          />
          <Field
            title={t("Bag weight (kg)", "થેલીનું વજન (કિલો)")}
            name="weight"
            inputMode="decimal"
            maxLength={12}
            required
            placeholder="50"
            defaultValue={p ? String(p.weight / 1000) : "50"}
          />
          <label className="span2">
            {t("Product name (Gujarati)", "વસ્તુનું નામ (ગુજરાતી)")}
            <input
              name="gu"
              maxLength={80}
              required
              autoFocus={!p}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="done"
              placeholder={t("e.g. Amul Dan", "દા.ત. Amul Dan")}
              value={guName}
              onChange={(e) => setGuName(e.target.value)}
              onBlur={() => setGuName(transliterate(guName))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing)
                  e.currentTarget.blur();
              }}
            />
            <small>
              {t(
                "Type in English and tap outside. Check the Gujarati spelling.",
                "અંગ્રેજીમાં લખીને બહાર ટૅપ કરો. ગુજરાતી જોડણી તપાસો.",
              )}
            </small>
          </label>
          <Field
            title={t("Bag rate ₹", "થેલી ભાવ ₹")}
            name="bag"
            inputMode="decimal"
            maxLength={80}
            required
            defaultValue={p ? String(p.bag / 100) : ""}
          />
          <Field
            title={t(
              "Loose kg rate ₹ (optional)",
              "છૂટક કિલો ભાવ ₹ (વૈકલ્પિક)",
            )}
            name="kg"
            inputMode="decimal"
            maxLength={80}
            placeholder={t("Leave empty if bag only", "ફક્ત થેલી હોય તો ખાલી રાખો")}
            defaultValue={p && p.kg > 0 ? String(p.kg / 100) : ""}
          />
        </div>
        <label className="check">
          <input
            type="checkbox"
            defaultChecked={p?.active ?? true}
            name="active"
          />
          {t("Available for sale", "વેચાણ માટે ચાલુ")}
        </label>
        <button className="primary" disabled={busy}>
          <Save size={17} />
          {t("Save product", "વસ્તુ સાચવો")}
        </button>
      </form>
    </>
  );
}
export function Team() {
  const { user, t, notice } = useShop(),
    { data, wait, reload } = useData<User[]>("users");
  const [p, edit] = useState<User | null>(),
    [busy, lock] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget));
    lock(true);
    try {
      await api(
        p ? "users/" + p.id : "users",
        {
          ...d,
          role: d.role || p?.role || "cashier",
          active: p ? (p.id === user.id ? true : !!d.active) : true,
          password: d.password || undefined,
        },
        p ? "PATCH" : "POST",
      );
      reload();
      edit(undefined);
      notice(t("Account saved.", "ખાતું સાચવ્યું."));
    } catch (e) {
      notice(errorText(e, t));
    } finally {
      lock(false);
    }
  }
  return p !== undefined ? (
    <>
      <Head
        title={p ? p.mobile : t("New user", "નવો વપરાશકર્તા")}
        back={() => edit(undefined)}
      />
      <form onSubmit={submit} className="panel stack">
        <Field
          name="name"
          title={t("Display name", "નામ")}
          defaultValue={p?.name}
          required
        />
        <Field
          title={t("Mobile number", "મોબાઇલ નંબર")}
          name="mobile"
          type="tel"
          inputMode="numeric"
          defaultValue={p?.mobile}
          required
          pattern="(\+?91[ -]?)?[0-9]{5}[ -]?[0-9]{5}"
          placeholder="9876543210"
        />
        <label>
          {t("Role", "ભૂમિકા")}
          <select
            name="role"
            defaultValue={p?.role || "cashier"}
            disabled={p?.id === user.id}
          >
            <option value="cashier">{t("Cashier", "કેશિયર")}</option>
            <option value="owner">{t("Owner", "માલિક")}</option>
          </select>
        </label>
        <Field
          type="password"
          title={
            p
              ? t("New password (optional)", "નવો પાસવર્ડ (વૈકલ્પિક)")
              : t("Password", "પાસવર્ડ")
          }
          name="password"
          autoComplete="new-password"
          minLength={8}
          required={!p}
          placeholder={t("At least 8 characters", "ઓછામાં ઓછા 8 અક્ષર")}
        />
        {p && p.id !== user.id && (
          <label className="check">
            <input name="active" type="checkbox" defaultChecked={p.active} />
            {t("Allow login", "લૉગિનની પરવાનગી")}
          </label>
        )}
        <button disabled={busy} className="primary">
          {t("Save", "સાચવો")}
        </button>
      </form>
    </>
  ) : (
    <>
      <Head
        title={t("Team", "સ્ટાફ")}
        action={
          <button className="accent" onClick={() => edit(null)}>
            <Plus size={17} />
            {t("Add user", "વપરાશકર્તા ઉમેરો")}
          </button>
        }
      />
      <div className="panel">
        {wait ||
          data?.map((a) => (
            <button
              key={a.id}
              className="flat list"
              onClick={() => edit(a)}
            >
              <UserRound />
              <div className="grow">
                <b>{a.name}</b>
                <small>{a.mobile}</small>
              </div>
              {a.active
                ? a.role === "owner"
                  ? t("Owner", "માલિક")
                  : t("Cashier", "કેશિયર")
                : t("Disabled", "બંધ")}
              <ChevronRight size={16} />
            </button>
          ))}
      </div>
    </>
  );
}
