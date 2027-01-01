import { useState, type FormEvent } from "react";
import { Check, Plus, RefreshCw, Wallet } from "lucide-react";
import { api, errorText } from "./api";
import { Modal } from "./components";
import { day, money, parseDecimal } from "./model";
import { Blank, Field, Head, useData, useShop } from "./ui";

type Category = { id: string; name: string };
type ExpenseRow = {
  id: string;
  date: string;
  amount: number;
  note: string | null;
  categoryName: string;
  methodName: string | null;
  createdBy: string;
};

export function ExpensesPage() {
  const { t, notice } = useShop();
  const { data: categories } = useData<Category[]>("expense-categories");
  const { data: expenses, wait, reload } = useData<ExpenseRow[]>("expenses");
  const [adding, setAdding] = useState(false);
  const [categoryId, setCategoryId] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [method, setMethod] = useState<"cash" | "paytm" | "hdfc">("cash");
  const [date, setDate] = useState(day());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  function resetForm() {
    setCategoryId("");
    setAmountStr("");
    setMethod("cash");
    setDate(day());
    setNote("");
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const paise = parseDecimal(amountStr);
    const catId = categoryId || categories?.[0]?.id || "";
    if (!catId || !Number.isFinite(paise) || paise <= 0) {
      notice(t("Enter a valid amount.", "સાચી રકમ લખો."), "error");
      return;
    }
    setBusy(true);
    try {
      await api("expenses", {
        categoryId: Number(catId),
        amount: paise,
        method,
        date,
        note: note.trim(),
      });
      resetForm();
      setAdding(false);
      reload();
      notice(t("Expense saved.", "ખર્ચ સાચવ્યો."), "success");
    } catch (err) {
      notice(errorText(err, t), "error");
    } finally {
      setBusy(false);
    }
  }

  const total = (expenses || []).reduce((s, x) => s + x.amount, 0);

  return (
    <div className="stack">
      <Head
        title={t("Expenses", "ખર્ચ")}
        action={
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="primary small"
              onClick={() => setAdding(true)}
            >
              <Plus size={15} />
              {t("Add expense", "ખર્ચ ઉમેરો")}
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
        title={t("New expense", "નવો ખર્ચ")}
        onClose={() => {
          resetForm();
          setAdding(false);
        }}
      >
        <form className="stack" onSubmit={save}>
          <div className="grid2">
            <label className="field">
              <span>{t("Category", "પ્રકાર")}</span>
              <select
                value={categoryId || categories?.[0]?.id || ""}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {(categories || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <Field
              title={t("Amount (₹)", "રકમ (₹)")}
              required
              autoFocus
              inputMode="decimal"
              placeholder="0"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
            />
          </div>
          <div className="grid2">
            <Field
              title={t("Date", "તારીખ")}
              type="date"
              max={day()}
              value={date}
              onChange={(e) => setDate(e.target.value || day())}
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
              {busy ? t("Saving…", "સાચવી રહ્યા…") : t("Save expense", "સાચવો")}
            </button>
          </div>
        </form>
      </Modal>

      <div className="panel stack">
        <div className="row between">
          <h2>
            {t("Expenses", "ખર્ચ")} ({expenses?.length || 0})
          </h2>
          <b className="num">{money(total)}</b>
        </div>
        {wait ? (
          <small>{t("Loading…", "લોડ…")}</small>
        ) : !expenses?.length ? (
          <Blank>
            <Wallet size={30} />
            <b>{t("No expenses yet", "હજી કોઈ ખર્ચ નથી")}</b>
            <button type="button" className="primary small" onClick={() => setAdding(true)}>
              <Plus size={15} />
              {t("Add expense", "ખર્ચ ઉમેરો")}
            </button>
          </Blank>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t("Date", "તારીખ")}</th>
                  <th>{t("Category", "પ્રકાર")}</th>
                  <th>{t("Method", "રીત")}</th>
                  <th>{t("Note", "નોંધ")}</th>
                  <th>{t("By", "દ્વારા")}</th>
                  <th className="num">{t("Amount", "રકમ")}</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td>{ex.date}</td>
                    <td>
                      <b>{ex.categoryName}</b>
                    </td>
                    <td>{ex.methodName || "—"}</td>
                    <td>
                      <small>{ex.note || "—"}</small>
                    </td>
                    <td>
                      <small>{ex.createdBy}</small>
                    </td>
                    <td className="num">
                      <b>{money(ex.amount)}</b>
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
