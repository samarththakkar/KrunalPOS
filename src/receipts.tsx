import { useState, useEffect, type FormEvent } from "react";
import {
  Banknote,
  Building2,
  Check,
  MessageCircle,
  Plus,
  RefreshCw,
  Smartphone,
} from "lucide-react";
import { api, errorText, opId } from "./api";
import { Modal } from "./components";
import {
  day,
  money,
  parseDecimal,
  type DebtReceipt,
} from "./model";
import { Blank, Field, GujaratiInput, Head, useData, useShop } from "./ui";

export function ReceiptsPage() {
  const { t, notice, business } = useShop();
  const { data: receipts, wait, reload } = useData<DebtReceipt[]>("receipts");
  const [adding, setAdding] = useState(false);
  const [mobile, setMobile] = useState("");
  const [name, setName] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [method, setMethod] = useState<"cash" | "paytm" | "hdfc">("cash");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(day());
  const [busy, setBusy] = useState(false);
  const [lookupHit, setLookupHit] = useState<string | null>(null);

  useEffect(() => {
    const clean = mobile.replace(/\D/g, "");
    if (clean.length !== 10) {
      setLookupHit(null);
      return;
    }
    let active = true;
    api<{ name: string; mobile: string } | null>("customers?mobile=" + clean)
      .then((c) => {
        if (!active) return;
        if (c?.name) {
          setName(c.name);
          setLookupHit(c.name);
        } else {
          setLookupHit(null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mobile]);

  function resetForm() {
    setMobile("");
    setName("");
    setAmountStr("");
    setMethod("cash");
    setNote("");
    setDate(day());
    setLookupHit(null);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const paise = parseDecimal(amountStr);
    if (!Number.isFinite(paise) || paise <= 0) {
      notice(t("Enter a valid amount.", "સાચી રકમ લખો."), "error");
      return;
    }
    if (!name.trim()) {
      notice(t("Enter customer name.", "ગ્રાહકનું નામ લખો."), "error");
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ fy: string; no: number; amount: number }>(
        "receipts",
        {
          op: opId(),
          customerMobile: mobile.trim() || undefined,
          customerName: name.trim(),
          method,
          amount: paise,
          note: note.trim(),
          date,
        },
      );
      notice(
        t(
          `Receipt RCP-${res.fy}/${String(res.no).padStart(4, "0")} saved (${money(res.amount)})`,
          `રસીદ RCP-${res.no} સાચવી (${money(res.amount)})`,
        ),
        "success",
      );
      resetForm();
      setAdding(false);
      reload();
    } catch (err) {
      notice(errorText(err, t), "error");
    } finally {
      setBusy(false);
    }
  }

  function sendWhatsApp(r: DebtReceipt) {
    const cleanMob = (r.customerMobile || "").replace(/\D/g, "");
    const shop = business.name || "Krunal Sales Agency";
    const text = [
      `*${shop}*`,
      `Payment Receipt: RCP-${r.fy}/${String(r.no).padStart(4, "0")}`,
      `Date: ${r.date}`,
      `Customer: ${r.customerName}`,
      `Amount Received: ${money(r.amount)} (${r.methodName})`,
      r.note ? `Note: ${r.note}` : "",
      `Thank you!`,
    ]
      .filter(Boolean)
      .join("\n");
    const target = cleanMob.length === 10 ? `91${cleanMob}` : "";
    window.open(
      `https://wa.me/${target}?text=${encodeURIComponent(text)}`,
      "_blank",
    );
  }

  const totalCollected = (receipts || []).reduce((s, r) => s + r.amount, 0);

  return (
    <div className="stack">
      <Head
        title={t("Receipts", "રસીદ")}
        action={
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="primary small"
              onClick={() => setAdding(true)}
            >
              <Plus size={15} />
              {t("Add receipt", "રસીદ ઉમેરો")}
            </button>
            <button
              type="button"
              className="icon"
              aria-label={t("Refresh", "ફરી લોડ")}
              onClick={reload}
            >
              <RefreshCw size={16} />
            </button>
          </div>
        }
      />

      <Modal
        open={adding}
        title={t("New receipt", "નવી રસીદ")}
        onClose={() => {
          resetForm();
          setAdding(false);
        }}
      >
        <form className="stack" onSubmit={save}>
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
              <label htmlFor="rec-cust-name">
                {t("Customer name", "ગ્રાહકનું નામ")}
              </label>
              <GujaratiInput
                id="rec-cust-name"
                required
                placeholder={t("Name", "નામ")}
                value={name}
                onValue={(v) => setName(v)}
              />
            </div>
          </div>
          {lookupHit && (
            <small className="highlight">
              {t("Auto-filled:", "મળ્યું:")} <b>{lookupHit}</b>
            </small>
          )}
          <div className="grid2">
            <Field
              title={t("Amount (₹)", "રકમ (₹)")}
              required
              autoFocus
              inputMode="decimal"
              placeholder="0"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
            />
            <Field
              title={t("Date", "તારીખ")}
              type="date"
              max={day()}
              value={date}
              onChange={(e) => setDate(e.target.value || day())}
            />
          </div>
          <div className="field">
            <label>{t("Method", "રીત")}</label>
            <div className="tabs">
              {(
                [
                  ["cash", t("Cash", "રોકડ"), Banknote],
                  ["paytm", "Paytm", Smartphone],
                  ["hdfc", t("HDFC Bank", "HDFC બેંક"), Building2],
                ] as const
              ).map(([code, label, Icon]) => (
                <button
                  type="button"
                  key={code}
                  aria-pressed={method === code}
                  onClick={() => setMethod(code)}
                >
                  <Icon size={15} /> {label}
                </button>
              ))}
            </div>
          </div>
          <Field
            title={t("Note", "નોંધ")}
            placeholder={t("Note", "નોંધ")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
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
              {busy ? t("Saving…", "સાચવી રહ્યા…") : t("Save receipt", "સાચવો")}
            </button>
          </div>
        </form>
      </Modal>

      <div className="panel stack">
        <div className="row between">
          <h2>
            {t("Receipts", "રસીદ")} ({receipts?.length || 0})
          </h2>
          <b className="num">{money(totalCollected)}</b>
        </div>
        {wait ? (
          <small>{t("Loading…", "લોડ…")}</small>
        ) : !receipts?.length ? (
          <Blank>
            <Banknote size={30} />
            <b>{t("No receipts yet", "હજી કોઈ રસીદ નથી")}</b>
            <button
              type="button"
              className="primary small"
              onClick={() => setAdding(true)}
            >
              <Plus size={15} />
              {t("Add receipt", "રસીદ ઉમેરો")}
            </button>
          </Blank>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t("Date", "તારીખ")}</th>
                  <th>{t("Receipt #", "રસીદ #")}</th>
                  <th>{t("Customer", "ગ્રાહક")}</th>
                  <th>{t("Method", "રીત")}</th>
                  <th>{t("Note", "નોંધ")}</th>
                  <th>{t("By", "દ્વારા")}</th>
                  <th className="num">{t("Amount", "રકમ")}</th>
                  <th style={{ width: 44 }} />
                </tr>
              </thead>
              <tbody>
                {receipts.map((r) => (
                  <tr key={r.id}>
                    <td>{r.date}</td>
                    <td>
                      <b>RCP-{r.no}</b>
                    </td>
                    <td>
                      <b>{r.customerName}</b>
                      {r.customerMobile && (
                        <div>
                          <small>{r.customerMobile}</small>
                        </div>
                      )}
                    </td>
                    <td>{r.methodName}</td>
                    <td>
                      <small>{r.note || "—"}</small>
                    </td>
                    <td>
                      <small>{r.receivedBy}</small>
                    </td>
                    <td className="num">
                      <b>{money(r.amount)}</b>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="small"
                        title="WhatsApp"
                        aria-label="Send on WhatsApp"
                        onClick={() => sendWhatsApp(r)}
                      >
                        <MessageCircle size={15} />
                      </button>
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
