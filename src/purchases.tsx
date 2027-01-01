import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Check,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Trash2,
  Truck,
} from "lucide-react";
import { api, errorText } from "./api";
import { Modal } from "./components";
import { day, money, parseDecimal } from "./model";
import { Blank, Field, GujaratiInput, Head, useData, useShop } from "./ui";

type Supplier = {
  id: string;
  name: string;
  companyName: string | null;
  mobile: string | null;
  address: string | null;
  billCount: number;
  totalPurchased: number;
};

type PurchaseRow = {
  id: string;
  billNo: string;
  date: string;
  supplierName: string;
  companyName: string | null;
  subtotal: number;
  transport: number;
  hamali: number;
  total: number;
  paid: number;
  due: number;
  note: string | null;
  createdBy: string;
  items: { gu: string; qty: number; unit: string; rate: number; total: number }[];
};

export function SuppliersPage() {
  const { t, notice } = useShop();
  const { data: suppliers, wait, reload } = useData<Supplier[]>("suppliers");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [mobile, setMobile] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);

  function resetForm() {
    setName("");
    setCompanyName("");
    setMobile("");
    setAddress("");
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await api("suppliers", {
        name: name.trim(),
        companyName: companyName.trim(),
        mobile: mobile.trim(),
        address: address.trim(),
      });
      resetForm();
      setAdding(false);
      reload();
      notice(t("Supplier added.", "વેપારી ઉમેરાયા."), "success");
    } catch (err) {
      notice(errorText(err, t), "error");
    } finally {
      setBusy(false);
    }
  }

  const totalPurchased = (suppliers || []).reduce((s, x) => s + x.totalPurchased, 0);

  return (
    <div className="stack">
      <Head
        title={t("Suppliers", "વેપારીઓ")}
        action={
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="primary small"
              onClick={() => setAdding(true)}
            >
              <Plus size={15} />
              {t("Add supplier", "વેપારી ઉમેરો")}
            </button>
            <button
              type="button"
              className="icon"
              onClick={reload}
              aria-label={t("Refresh", "ફરી લોડ")}
            >
              <RefreshCw size={16} />
            </button>
          </div>
        }
      />

      <Modal
        open={adding}
        title={t("New supplier", "નવા વેપારી")}
        onClose={() => {
          resetForm();
          setAdding(false);
        }}
      >
        <form className="stack" onSubmit={save}>
          <div className="grid2">
            <div className="field">
              <label htmlFor="sup-name">{t("Name", "નામ")}</label>
              <GujaratiInput
                id="sup-name"
                required
                autoFocus
                placeholder={t("Name", "નામ")}
                value={name}
                onValue={(v) => setName(v)}
              />
            </div>
            <div className="field">
              <label htmlFor="sup-company">{t("Company", "કંપની")}</label>
              <GujaratiInput
                id="sup-company"
                placeholder={t("Company", "કંપની")}
                value={companyName}
                onValue={(v) => setCompanyName(v)}
              />
            </div>
          </div>
          <div className="grid2">
            <Field
              title={t("Mobile", "મોબાઇલ")}
              type="tel"
              inputMode="numeric"
              maxLength={10}
              placeholder="9876543210"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
            />
            <div className="field">
              <label htmlFor="sup-address">{t("City / Address", "શહેર / સરનામું")}</label>
              <GujaratiInput
                id="sup-address"
                placeholder={t("City", "શહેર")}
                value={address}
                onValue={(v) => setAddress(v)}
              />
            </div>
          </div>
          <div className="row end" style={{ gap: 10, paddingTop: 6 }}>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setAdding(false);
              }}
            >
              {t("Cancel", "રદ")}
            </button>
            <button className="primary" disabled={busy}>
              <Check size={16} />
              {busy ? t("Saving…", "સાચવી રહ્યા…") : t("Save supplier", "સાચવો")}
            </button>
          </div>
        </form>
      </Modal>

      <div className="panel stack">
        <div className="row between">
          <h2>
            {t("Suppliers", "વેપારીઓ")} ({suppliers?.length || 0})
          </h2>
          <b className="num">{money(totalPurchased)}</b>
        </div>
        {wait ? (
          <small>{t("Loading…", "લોડ…")}</small>
        ) : !suppliers?.length ? (
          <Blank>
            <Truck size={30} />
            <b>{t("No suppliers yet", "હજી કોઈ વેપારી નથી")}</b>
            <button type="button" className="primary small" onClick={() => setAdding(true)}>
              <Plus size={15} />
              {t("Add supplier", "વેપારી ઉમેરો")}
            </button>
          </Blank>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t("Supplier", "વેપારી")}</th>
                  <th>{t("Mobile", "મોબાઇલ")}</th>
                  <th>{t("City / Address", "શહેર / સરનામું")}</th>
                  <th className="num">{t("Bills", "બિલ")}</th>
                  <th className="num">{t("Purchased", "કુલ ખરીદી")}</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <b>{s.name}</b>
                      {s.companyName && (
                        <div>
                          <small>{s.companyName}</small>
                        </div>
                      )}
                    </td>
                    <td>
                      {s.mobile ? (
                        <a
                          href={`tel:${s.mobile}`}
                          style={{ color: "inherit", textDecoration: "none" }}
                        >
                          <Phone size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                          {s.mobile}
                        </a>
                      ) : (
                        <small>—</small>
                      )}
                    </td>
                    <td>
                      {s.address ? (
                        <>
                          <MapPin size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                          {s.address}
                        </>
                      ) : (
                        <small>—</small>
                      )}
                    </td>
                    <td className="num">{s.billCount}</td>
                    <td className="num">
                      <b>{money(s.totalPurchased)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function PurchasesPage() {
  const { t, products, go, notice } = useShop();
  const { data: suppliers, reload: reloadSup } = useData<Supplier[]>("suppliers");
  const { data: purchases, wait, reload: reloadPur } = useData<PurchaseRow[]>("purchases");

  const [adding, setAdding] = useState(false);
  const [supplierId, setSupplierId] = useState("");
  const [billNo, setBillNo] = useState("");
  const [date, setDate] = useState(day());
  const [transport, setTransport] = useState("");
  const [hamali, setHamali] = useState("");
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState<"cash" | "paytm" | "hdfc">("cash");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<
    { productId: string; unit: "bag" | "kg"; qty: string; rate: string }[]
  >([{ productId: products[0]?.id || "", unit: "bag", qty: "10", rate: "" }]);
  const [busy, setBusy] = useState(false);

  function resetForm() {
    setSupplierId("");
    setBillNo("");
    setDate(day());
    setTransport("");
    setHamali("");
    setPaid("");
    setMethod("cash");
    setNote("");
    setLines([{ productId: products[0]?.id || "", unit: "bag", qty: "10", rate: "" }]);
  }

  async function savePurchase(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const validItems = lines
      .map((l) => ({
        productId: l.productId || products[0]?.id || "",
        unit: l.unit,
        qty: parseDecimal(l.qty, 3),
        rate: parseDecimal(l.rate),
      }))
      .filter(
        (l) =>
          l.productId &&
          Number.isFinite(l.qty) &&
          l.qty > 0 &&
          Number.isFinite(l.rate) &&
          l.rate > 0,
      );
    if (!supplierId) {
      notice(t("Select a supplier.", "વેપારી પસંદ કરો."), "error");
      return;
    }
    if (!billNo.trim() || !validItems.length) {
      notice(t("Enter bill number and items.", "બિલ નંબર અને વસ્તુઓ લખો."), "error");
      return;
    }
    setBusy(true);
    try {
      await api("purchases", {
        supplierId: Number(supplierId),
        billNo: billNo.trim(),
        date,
        transport: transport.trim() ? parseDecimal(transport) || 0 : 0,
        hamali: hamali.trim() ? parseDecimal(hamali) || 0 : 0,
        paid: paid.trim() ? parseDecimal(paid) || 0 : 0,
        method,
        note: note.trim(),
        items: validItems,
      });
      resetForm();
      setAdding(false);
      reloadPur();
      reloadSup();
      notice(t("Purchase bill saved.", "ખરીદી બિલ સાચવ્યું."), "success");
    } catch (err) {
      notice(errorText(err, t), "error");
    } finally {
      setBusy(false);
    }
  }

  // Live totals for the new purchase bill form
  const itemsSubtotal = lines.reduce((sum, l) => {
    const q = parseDecimal(l.qty, 3);
    const r = parseDecimal(l.rate);
    if (!Number.isFinite(q) || !Number.isFinite(r) || q <= 0 || r <= 0) return sum;
    return sum + Math.round((q * r) / 1000);
  }, 0);
  const transportPaise = transport.trim() ? parseDecimal(transport) || 0 : 0;
  const hamaliPaise = hamali.trim() ? parseDecimal(hamali) || 0 : 0;
  const grandTotal = itemsSubtotal + transportPaise + hamaliPaise;
  const paidPaise = paid.trim() ? parseDecimal(paid) || 0 : 0;
  const duePaise = Math.max(0, grandTotal - paidPaise);

  if (adding) {
    return (
      <div className="stack">
        <Head
          title={t("New purchase bill", "નવું ખરીદી બિલ")}
          action={
            <button
              type="button"
              className="small"
              onClick={() => {
                resetForm();
                setAdding(false);
              }}
            >
              <ArrowLeft size={15} />
              {t("Back", "પાછા")}
            </button>
          }
        />

        <form className="stack" onSubmit={savePurchase}>
          <div className="panel stack">
            <h2>{t("Bill details", "બિલ વિગત")}</h2>
            <div className="grid3">
              <label className="field">
                <span>{t("Supplier", "વેપારી")}</span>
                <select
                  required
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                >
                  <option value="">{t("Select supplier…", "વેપારી પસંદ કરો…")}</option>
                  {(suppliers || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.companyName ? ` (${s.companyName})` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                title={t("Supplier bill no.", "બિલ નંબર")}
                required
                placeholder="e.g. 1042"
                value={billNo}
                onChange={(e) => setBillNo(e.target.value)}
              />
              <Field
                title={t("Date", "તારીખ")}
                type="date"
                max={day()}
                value={date}
                onChange={(e) => setDate(e.target.value || day())}
              />
            </div>
          </div>

          <div className="panel stack">
            <div className="row between">
              <h2>{t("Items", "વસ્તુઓ")}</h2>
              <button
                type="button"
                className="small"
                onClick={() =>
                  setLines([
                    ...lines,
                    { productId: products[0]?.id || "", unit: "bag", qty: "1", rate: "" },
                  ])
                }
              >
                <Plus size={14} /> {t("Add item", "વસ્તુ ઉમેરો")}
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th style={{ minWidth: 220 }}>{t("Product", "વસ્તુ")}</th>
                    <th style={{ width: 120 }}>{t("Qty", "જથ્થો")}</th>
                    <th style={{ width: 140 }}>{t("Rate (₹)", "ભાવ (₹)")}</th>
                    <th className="num" style={{ width: 120 }}>{t("Amount", "રકમ")}</th>
                    <th style={{ width: 44 }} />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, idx) => {
                    const q = parseDecimal(l.qty, 3);
                    const r = parseDecimal(l.rate);
                    const lineAmt =
                      Number.isFinite(q) && Number.isFinite(r) && q > 0 && r > 0
                        ? Math.round((q * r) / 1000)
                        : 0;
                    return (
                      <tr key={idx}>
                        <td>
                          <select
                            value={l.productId}
                            onChange={(e) =>
                              setLines(
                                lines.map((x, i) =>
                                  i === idx ? { ...x, productId: e.target.value } : x,
                                ),
                              )
                            }
                          >
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.gu}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            inputMode="decimal"
                            placeholder="0"
                            value={l.qty}
                            onChange={(e) =>
                              setLines(
                                lines.map((x, i) =>
                                  i === idx ? { ...x, qty: e.target.value } : x,
                                ),
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            inputMode="decimal"
                            placeholder="0"
                            value={l.rate}
                            onChange={(e) =>
                              setLines(
                                lines.map((x, i) =>
                                  i === idx ? { ...x, rate: e.target.value } : x,
                                ),
                              )
                            }
                          />
                        </td>
                        <td className="num">
                          <b>{money(lineAmt)}</b>
                        </td>
                        <td>
                          {lines.length > 1 && (
                            <button
                              type="button"
                              className="plain"
                              aria-label={t("Remove", "કાઢો")}
                              onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel stack">
            <h2>{t("Charges & payment", "ભાડું અને ચૂકવણી")}</h2>
            <div className="grid4">
              <Field
                title={t("Transport (₹)", "ભાડું (₹)")}
                inputMode="decimal"
                placeholder="0"
                value={transport}
                onChange={(e) => setTransport(e.target.value)}
              />
              <Field
                title={t("Hamali (₹)", "હમાલી (₹)")}
                inputMode="decimal"
                placeholder="0"
                value={hamali}
                onChange={(e) => setHamali(e.target.value)}
              />
              <Field
                title={t("Paid now (₹)", "ચૂકવેલ રકમ (₹)")}
                inputMode="decimal"
                placeholder="0"
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
              />
              <label className="field">
                <span>{t("Method", "રીત")}</span>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as "cash" | "paytm" | "hdfc")}
                >
                  <option value="cash">{t("Cash", "રોકડ")}</option>
                  <option value="paytm">Paytm</option>
                  <option value="hdfc">{t("HDFC Bank", "HDFC બેંક")}</option>
                </select>
              </label>
            </div>
            <Field
              title={t("Note (optional)", "નોંધ (મરજિયાત)")}
              placeholder={t("Note", "નોંધ")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div
              className="row between"
              style={{
                paddingTop: 12,
                borderTop: "1px solid var(--border)",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <div className="row" style={{ gap: 20, flexWrap: "wrap" }}>
                <div>
                  <small>{t("Subtotal", "કુલ")}</small>
                  <div>
                    <b className="num">{money(itemsSubtotal)}</b>
                  </div>
                </div>
                <div>
                  <small>{t("Charges", "ખર્ચ")}</small>
                  <div>
                    <b className="num">{money(transportPaise + hamaliPaise)}</b>
                  </div>
                </div>
                <div>
                  <small>{t("Grand total", "કુલ બિલ")}</small>
                  <div>
                    <b className="num" style={{ fontSize: 18 }}>
                      {money(grandTotal)}
                    </b>
                  </div>
                </div>
                <div>
                  <small>{t("Due", "બાકી")}</small>
                  <div>
                    <b
                      className="num"
                      style={{ color: duePaise > 0 ? "var(--warn-ink, #c2410c)" : undefined }}
                    >
                      {money(duePaise)}
                    </b>
                  </div>
                </div>
              </div>
              <div className="row" style={{ gap: 10 }}>
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setAdding(false);
                  }}
                >
                  {t("Cancel", "રદ")}
                </button>
                <button className="primary" disabled={busy}>
                  <Check size={16} />
                  {busy ? t("Saving…", "સાચવી રહ્યા…") : t("Save purchase bill", "ખરીદી બિલ સાચવો")}
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    );
  }

  const totalAmount = (purchases || []).reduce((s, p) => s + p.total, 0);
  const totalDue = (purchases || []).reduce((s, p) => s + p.due, 0);

  return (
    <div className="stack">
      <Head
        title={t("Purchases", "ખરીદી")}
        action={
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="small" onClick={() => go("suppliers")}>
              <Truck size={15} /> {t("Suppliers", "વેપારીઓ")}
            </button>
            <button
              type="button"
              className="primary small"
              onClick={() => setAdding(true)}
            >
              <Plus size={15} />
              {t("Add purchase", "ખરીદી ઉમેરો")}
            </button>
            <button
              type="button"
              className="icon"
              aria-label={t("Refresh", "ફરી લોડ")}
              onClick={() => {
                reloadSup();
                reloadPur();
              }}
            >
              <RefreshCw size={16} />
            </button>
          </div>
        }
      />

      <div className="panel stack">
        <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
          <h2>
            {t("Purchase bills", "ખરીદી બિલ")} ({purchases?.length || 0})
          </h2>
          <div className="row" style={{ gap: 16 }}>
            <small>
              {t("Total", "કુલ")}: <b className="num">{money(totalAmount)}</b>
            </small>
            {totalDue > 0 && (
              <small className="highlight">
                {t("Due", "બાકી")}: <b className="num">{money(totalDue)}</b>
              </small>
            )}
          </div>
        </div>
        {wait ? (
          <small>{t("Loading…", "લોડ…")}</small>
        ) : !purchases?.length ? (
          <Blank>
            <Truck size={30} />
            <b>{t("No purchase bills yet", "હજી કોઈ ખરીદી બિલ નથી")}</b>
            <button type="button" className="primary small" onClick={() => setAdding(true)}>
              <Plus size={15} />
              {t("Add purchase", "ખરીદી ઉમેરો")}
            </button>
          </Blank>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t("Date", "તારીખ")}</th>
                  <th>{t("Bill #", "બિલ #")}</th>
                  <th>{t("Supplier", "વેપારી")}</th>
                  <th>{t("Items", "વસ્તુઓ")}</th>
                  <th className="num">{t("Total", "કુલ")}</th>
                  <th className="num">{t("Paid", "ચૂકવેલ")}</th>
                  <th className="num">{t("Due", "બાકી")}</th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((pb) => (
                  <tr key={pb.id}>
                    <td>{pb.date}</td>
                    <td>
                      <b>#{pb.billNo}</b>
                    </td>
                    <td>
                      {pb.supplierName}
                      {pb.companyName && (
                        <div>
                          <small>{pb.companyName}</small>
                        </div>
                      )}
                    </td>
                    <td>
                      <small>{pb.items.map((i) => `${i.gu} ${i.qty / 1000}`).join(", ")}</small>
                    </td>
                    <td className="num">
                      <b>{money(pb.total)}</b>
                    </td>
                    <td className="num">{money(pb.paid)}</td>
                    <td className="num">
                      {pb.due > 0 ? (
                        <b className="highlight">{money(pb.due)}</b>
                      ) : (
                        <small>{money(0)}</small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
