import { useState } from "react";
import {
  UserRound,
  ChevronRight,
  Phone,
  Package,
  ReceiptText,
  Banknote,
  RefreshCw,
} from "lucide-react";
import { api } from "./api";
import { money, stamp, type Bill } from "./model";
import { Blank, Head, SearchBox, useData, useShop } from "./ui";

type CustomerRow = {
  id: string;
  mobile: string | null;
  name: string;
  address: string | null;
  billCount: number;
  totalSpent: number;
  balance: number;
};

type CustomerDetail = {
  customer: { id: string; mobile: string | null; name: string; address: string | null };
  bills: Bill[];
  receipts: {
    id: string;
    fy: string;
    no: number;
    date: string;
    amount: number;
    note: string | null;
    methodName: string;
  }[];
  productSummary: {
    code: string;
    gu: string;
    unit: "bag" | "kg";
    qty: number;
    total: number;
    bills: number;
  }[];
};

export function CustomersPage() {
  const { t, show } = useShop();
  const { data: list, wait, reload } = useData<CustomerRow[]>("customers");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<CustomerDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const filtered = (list || []).filter((c) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return (
      c.name.toLowerCase().includes(s) ||
      (c.mobile || "").includes(s)
    );
  });

  async function openCustomer(id: string) {
    setLoadingDetail(true);
    try {
      const detail = await api<CustomerDetail>(`customers/${id}/history`);
      setSelected(detail);
    } finally {
      setLoadingDetail(false);
    }
  }

  if (selected) {
    const totalBills = selected.bills.length;
    const totalSpent = selected.bills.reduce((s, b) => s + b.total, 0);
    const totalPaidReceipts = selected.receipts.reduce((s, r) => s + r.amount, 0);
    return (
      <div className="stack">
        <Head
          title={selected.customer.name}
          sub={selected.customer.mobile || t("Walk-in customer", "ગ્રાહક")}
          back={() => setSelected(null)}
        />
        <div className="kpi-strip">
          <div className="mini-kpi">
            <small>{t("Total bills", "કુલ બિલ")}</small>
            <b className="num">{totalBills}</b>
          </div>
          <div className="mini-kpi">
            <small>{t("Total purchased", "કુલ ખરીદી")}</small>
            <b className="num">{money(totalSpent)}</b>
          </div>
          <div className="mini-kpi">
            <small>{t("Receipts paid", "જમા રસીદ")}</small>
            <b className="num">{money(totalPaidReceipts)}</b>
          </div>
        </div>

        <div className="split-wide">
          <div className="panel stack">
            <div className="row between">
              <h3>
                <Package size={16} /> {t("Products purchased", "ખરીદેલી વસ્તુઓ")}
              </h3>
            </div>
            {!selected.productSummary.length ? (
              <small>{t("No product history yet.", "હજી કોઈ ખરીદી નથી.")}</small>
            ) : (
              <div className="stack" style={{ gap: 6 }}>
                {selected.productSummary.map((p) => (
                  <div className="list row" key={p.code + p.unit}>
                    <div className="grow">
                      <b>{p.gu}</b>
                      <small>
                        {p.code} · {p.qty / 1000}{" "}
                        {p.unit === "bag" ? t("bags", "થેલી") : t("kg", "કિલો")} ·{" "}
                        {p.bills} {t("bills", "બિલ")}
                      </small>
                    </div>
                    <b className="num">{money(p.total)}</b>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="stack">
            <div className="panel stack">
              <h3>
                <ReceiptText size={16} /> {t("Bill history", "બિલ ઇતિહાસ")} ({selected.bills.length})
              </h3>
              {!selected.bills.length ? (
                <small>{t("No bills yet.", "હજી કોઈ બિલ નથી.")}</small>
              ) : (
                selected.bills.map((b) => (
                  <button
                    className="flat list"
                    key={b.no}
                    onClick={() => show(b)}
                  >
                    <div className="grow">
                      <b>#{b.no}</b>
                      <small>{stamp(b.date)} · {b.staff}</small>
                    </div>
                    <b className="num">{money(b.total)}</b>
                    <ChevronRight size={16} />
                  </button>
                ))
              )}
            </div>

            {selected.receipts.length > 0 && (
              <div className="panel stack">
                <h3>
                  <Banknote size={16} /> {t("Debt receipts", "જમા રસીદો")} ({selected.receipts.length})
                </h3>
                {selected.receipts.map((r) => (
                  <div className="list row" key={r.id}>
                    <div className="grow">
                      <b>RCP-{r.no}</b>
                      <small>
                        {r.date} · {r.methodName}
                        {r.note ? ` · ${r.note}` : ""}
                      </small>
                    </div>
                    <b className="num">{money(r.amount)}</b>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <Head
        title={t("Customers", "ગ્રાહકો")}
        action={
          <button type="button" className="small" onClick={reload}>
            <RefreshCw size={15} />
            {t("Refresh", "ફરી લોડ")}
          </button>
        }
      />
      <div className="panel stack">
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder={t("Search by name or mobile…", "નામ અથવા મોબાઇલથી શોધો…")}
        />
        {wait || loadingDetail ? (
          <small>{t("Loading…", "લોડ થઈ રહ્યું છે…")}</small>
        ) : !filtered.length ? (
          <Blank>
            <UserRound size={30} />
            <b>{t("No customers found", "ગ્રાહક મળ્યા નથી")}</b>
            <small>
              {t(
                "Add customer mobile/name during billing to build your directory automatically.",
                "બિલ બનાવતી વખતે મોબાઇલ/નામ ઉમેરતા ગ્રાહક અહીં આપમેળે ઉમેરાશે.",
              )}
            </small>
          </Blank>
        ) : (
          <div className="stack" style={{ gap: 6 }}>
            {filtered.map((c) => (
              <button
                className="flat list"
                key={c.id}
                onClick={() => openCustomer(c.id)}
              >
                <span className="badge">
                  <UserRound size={18} />
                </span>
                <div className="grow">
                  <b>{c.name}</b>
                  <small>
                    {c.mobile ? (
                      <>
                        <Phone size={11} style={{ verticalAlign: -1 }} /> {c.mobile} ·{" "}
                      </>
                    ) : null}
                    {c.billCount} {t("bills", "બિલ")}
                  </small>
                </div>
                <div className="right">
                  <b className="num">{money(c.totalSpent)}</b>
                  {c.balance !== 0 && (
                    <small className="highlight">
                      {c.balance > 0
                        ? `${t("Due", "બાકી")} ${money(c.balance)}`
                        : `${t("Advance", "જમા")} ${money(Math.abs(c.balance))}`}
                    </small>
                  )}
                </div>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
