import { useState, useRef, useEffect, type FormEvent } from "react";
import {
  ArrowRight,
  Plus,
  Printer,
  Package,
  ChevronRight,
  ChevronDown,
  Download,
  X,
  UserRound,
  Banknote,
  Smartphone,
  Save,
  ReceiptText,
  Scale,
  Layers,
  RefreshCw,
} from "lucide-react";
import { HorizontalBars } from "./charts";
import { uploadImage } from "./upload";
import {
  Head,
  Field,
  Blank,
  SearchBox,
  Pager,
  useData,
  useShop,
  find,
  GujaratiInput,
  convertWithCache,
} from "./ui";
import { api, errorText, native, dayLabel } from "./api";
import { transliterate } from "./names";
import {
  type Product,
  type User,
  type Bill,
  type ReportType,
  type SalesPage,
  stamp,
  day,
  money,
  parseDecimal,
  summarizeProducts,
} from "./model";
export function Owner({ dashboard = false }: { dashboard?: boolean }) {
  const { products: allProducts, dashWidgets, t, gu, go, show, notice } = useShop();
  const [from, start] = useState(day()),
    [to, end] = useState(day()),
    [selectedProducts, setSelectedProducts] = useState<string[]>([]),
    [dropdownOpen, setDropdownOpen] = useState(false),
    [exporting, setExporting] = useState(false),
    [pdfOpen, setPdfOpen] = useState(false),
    [pdfBills, setPdfBills] = useState<Bill[] | null>(null),
    [pdfLoading, setPdfLoading] = useState(false),
    [reportType, setReportType] = useState<ReportType>("bills"),
    [summaryPay, setSummaryPay] = useState<"all" | "cash" | "online">("all"),
    [tab, select] = useState(0),
    [page, pg] = useState(0);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const billsScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!dropdownOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      )
        setDropdownOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDropdownOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [dropdownOpen]);
  const url =
    "sales?from=" +
    from +
    "&to=" +
    to +
    (selectedProducts.length
      ? "&product=" + encodeURIComponent(selectedProducts.join(","))
      : "") +
    (!dashboard && reportType === "summary" && summaryPay !== "all"
      ? "&pay=" + summaryPay
      : "");
  function toggleProduct(id: string) {
    setSelectedProducts((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
    pg(0);
  }
  const pageSize = 50;
  const pageUrl = dashboard
    ? url
    : `${url}&summary=1&report=${reportType}&limit=${pageSize}&offset=${page * pageSize}`;
  const { data: rawData, wait, reload } = useData<Bill[] | SalesPage>(pageUrl);
  const paged =
    !dashboard && rawData && !Array.isArray(rawData)
      ? (rawData as SalesPage)
      : undefined;
  const data = paged ? paged.rows : (rawData as Bill[] | undefined);
  useEffect(() => {
    if (dashboard) return;
    const el = billsScrollRef.current;
    if (!el) return;
    const scroller = el.closest("main");
    if (!scroller) return;
    let lastY = 0;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) lastY = e.touches[0].clientY;
    };
    const chain = (dy: number) => {
      if (scroller && scroller.scrollHeight > scroller.clientHeight) {
        scroller.scrollTop += dy;
      } else {
        window.scrollBy(0, dy);
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      const dy = lastY - y;
      lastY = y;
      const atTop = el.scrollTop <= 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      if ((dy < 0 && atTop) || (dy > 0 && atBottom)) {
        if (e.cancelable) e.preventDefault();
        chain(dy);
      }
    };
    const onWheel = (e: WheelEvent) => {
      const dy = e.deltaY;
      const atTop = el.scrollTop <= 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      if ((dy < 0 && atTop) || (dy > 0 && atBottom)) {
        e.preventDefault();
        chain(dy);
      }
    };
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("wheel", onWheel);
    };
  }, [dashboard, !!data]);
  const rows = dashboard ? [...(data || [])].reverse() : data || [];
  const cash = paged ? paged.totalCash : rows.reduce((a, b) => a + b.cash, 0),
    online = paged ? paged.totalOnline : rows.reduce((a, b) => a + b.online, 0),
    total = paged ? paged.totalAmount : cash + online;
  const summaryRows = paged ? paged.summaryRows : summarizeProducts(rows);
  const totalBags = paged
    ? paged.totalBags
    : rows
        .flatMap((b) => b.items)
        .filter((i) => i.unit === "bag")
        .reduce((a, i) => a + i.qty, 0) / 1000;
  const totalKg = paged
    ? paged.totalKg
    : rows
        .flatMap((b) => b.items)
        .filter((i) => i.unit === "kg")
        .reduce((a, i) => a + i.qty, 0) / 1000;
  const totalBills = paged
    ? reportType === "summary" && summaryPay === "cash"
      ? paged.cashCount
      : reportType === "summary" && summaryPay === "online"
        ? paged.onlineCount
        : paged.totalBills
    : rows.length;
  const onlineRows = paged
    ? reportType === "online"
      ? paged.rows
      : []
    : rows
        .filter((b) => b.online > 0)
        .sort((a, b) => a.date.localeCompare(b.date) || a.no - b.no);
  const onlineTotal = paged
    ? paged.onlineTotal
    : onlineRows.reduce((a, b) => a + b.online, 0);
  const cashRows = paged
    ? reportType === "cash"
      ? paged.rows
      : []
    : rows
        .filter((b) => b.cash > 0 && b.online === 0)
        .sort((a, b) => a.date.localeCompare(b.date) || a.no - b.no);
  const cashTotal = paged
    ? paged.cashTotal
    : cashRows.reduce((a, b) => a + b.cash, 0);
  const looseRows = paged
    ? reportType === "loose"
      ? paged.rows
      : []
    : rows
        .filter((b) => b.items.some((i) => i.unit === "kg"))
        .sort((a, b) => a.date.localeCompare(b.date) || a.no - b.no);
  const looseTotal = paged
    ? paged.looseTotal
    : looseRows
        .flatMap((b) => b.items.filter((i) => i.unit === "kg"))
        .reduce((a, i) => a + i.amount, 0);
  const totalCount = paged ? paged.totalCount : rows.length;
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
  const dateHeading = (iso: string) =>
    new Date(iso).toLocaleDateString("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  function groupByDate(list: Bill[]) {
    const map = new Map<string, { key: string; label: string; bills: Bill[] }>();
    for (const b of list) {
      const k = day(new Date(b.date));
      let g = map.get(k);
      if (!g) {
        g = { key: k, label: dateHeading(b.date), bills: [] };
        map.set(k, g);
      }
      g.bills.push(b);
    }
    return [...map.values()];
  }
  const renderBillRow = (b: Bill) => (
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
        {!dashboard && (
          <small className="item-summary">
            {b.items
              .map(
                (i) =>
                  `${i.gu}${i.weight ? ` (${i.weight / 1000} kg)` : ""} · ${i.qty / 1000} ${i.unit === "bag" ? t("bag", "થેલી") : t("kg", "કિલો")} × ${money(i.rate)}`,
              )
              .join(", ")}
          </small>
        )}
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
  );
  const bills = rows
    .filter((b) => tab !== 1 || b.online)
    .map(renderBillRow);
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
    if (exporting) return;
    setExporting(true);
    try {
      const blob = await api<Blob>(
        url + "&format=" + format + "&report=" + reportType,
      );
      const prefix =
        reportType === "summary"
          ? "Krunal-product-summary-"
          : reportType === "online"
            ? "Krunal-online-payments-"
            : reportType === "cash"
              ? "Krunal-cash-payments-"
              : reportType === "loose"
                ? "Krunal-loose-kg-"
                : "Krunal-";
      const filename = prefix + from + "-" + to + "." + format;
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
      notice(t("Excel report downloaded.", "Excel અહેવાલ ડાઉનલોડ થયો."), "success");
    } catch (e) {
      notice(errorText(e, t), "error");
    } finally {
      setExporting(false);
    }
  }
  const pdfAllBills = pdfBills ?? rows;
  const pdfOnlineRows = pdfAllBills.filter((b) => b.online > 0);
  const pdfCashRows = pdfAllBills.filter((b) => b.cash > 0 && b.online === 0);
  const pdfLooseRows = pdfAllBills.filter((b) =>
    b.items.some((i) => i.unit === "kg"),
  );
  const pdfTotal = pdfAllBills.reduce((s, b) => s + b.total, 0);
  const pdfOnlineTotal = pdfOnlineRows.reduce((s, b) => s + b.online, 0);
  const pdfCashTotal = pdfCashRows.reduce((s, b) => s + b.cash, 0);
  const pdfLooseTotal = pdfLooseRows
    .flatMap((b) => b.items.filter((i) => i.unit === "kg"))
    .reduce((s, i) => s + i.amount, 0);
  const pdfTotalKg =
    pdfLooseRows
      .flatMap((b) => b.items.filter((i) => i.unit === "kg"))
      .reduce((s, i) => s + i.qty, 0) / 1000;
  function buildPdfHtml() {
    const chosen = allProducts.filter((p) => selectedProducts.includes(p.id));
    const escHtml = (s: string) =>
      s
        .normalize("NFC")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    const chosenLabel = chosen.length
      ? " · " + chosen.map((p) => `${p.gu} (${p.weight / 1000} kg)`).join(", ")
      : "";
    let tableHtml = "";
    let subtitle = `${escHtml(from)} to ${escHtml(to)}${escHtml(chosenLabel)}`;
    if (reportType === "summary") {
      const payLabel =
        summaryPay === "cash"
          ? "Cash · "
          : summaryPay === "online"
            ? "Online · "
            : "";
      subtitle = `Product Summary (Bags) · ${payLabel}${subtitle}`;
      const bodyRows = summaryRows
        .map(
          (r) => `<tr>
            <td>${escHtml(r.code)}</td>
            <td>${escHtml(r.gu)}</td>
            <td>${r.weight ? `${r.weight / 1000} kg` : "—"}</td>
            <td style="text-align:right">${r.qty / 1000}</td>
            <td style="text-align:right">${escHtml(money(r.rate))}</td>
            <td style="text-align:right">${r.bills}</td>
            <td style="text-align:right">${escHtml(money(r.total))}</td>
          </tr>`,
        )
        .join("");
      const grand = summaryRows.reduce((s, r) => s + r.total, 0);
      tableHtml = `<thead><tr><th>Code</th><th>Product Name</th><th>Weight (kg)</th><th style="text-align:right">Qty (Bags)</th><th style="text-align:right">Rate</th><th style="text-align:right">Bills</th><th style="text-align:right">Total</th></tr></thead>
        <tbody>${bodyRows}</tbody>
        <tfoot><tr><td colspan="6" style="text-align:right">Grand Total (${totalBills} bills · ${totalBags} bags)</td><td style="text-align:right">${escHtml(money(grand))}</td></tr></tfoot>`;
    } else if (reportType === "cash") {
      subtitle = `Cash Payments · ${subtitle}`;
      const bodyRows = pdfCashRows
        .map((b) => {
          const bBags =
            b.items
              .filter((i) => i.unit === "bag")
              .reduce((s, i) => s + i.qty, 0) / 1000;
          const bKg =
            b.items
              .filter((i) => i.unit === "kg")
              .reduce((s, i) => s + i.qty, 0) / 1000;
          return `<tr>
            <td>#${b.no}</td>
            <td>${escHtml(stamp(b.date))}</td>
            <td>${escHtml(b.staff)}</td>
            <td>${escHtml(
              b.items
                .map((i) =>
                  i.unit === "bag"
                    ? `${i.gu}${i.weight ? ` (${i.weight / 1000} kg)` : ""} ${i.qty / 1000} bag × ${money(i.rate)}`
                    : `${i.gu} ${i.qty / 1000} kg × ${money(i.rate)}`,
                )
                .join(", "),
            )}</td>
            <td style="text-align:right">${bBags ? bBags : "—"}</td>
            <td style="text-align:right">${bKg ? `${bKg} kg` : "—"}</td>
            <td style="text-align:right">${escHtml(money(b.cash))}</td>
            <td style="text-align:right">${escHtml(money(b.online))}</td>
            <td style="text-align:right">${escHtml(money(b.total))}</td>
          </tr>`;
        })
        .join("");
      const totalOnlineSplit = pdfCashRows.reduce((s, b) => s + b.online, 0);
      const totalAll = pdfCashRows.reduce((s, b) => s + b.total, 0);
      const tBags =
        pdfCashRows
          .flatMap((b) => b.items)
          .filter((i) => i.unit === "bag")
          .reduce((s, i) => s + i.qty, 0) / 1000;
      const tKg =
        pdfCashRows
          .flatMap((b) => b.items)
          .filter((i) => i.unit === "kg")
          .reduce((s, i) => s + i.qty, 0) / 1000;
      tableHtml = `<thead><tr><th>Bill</th><th>Date</th><th>Staff</th><th>Products</th><th style="text-align:right">Qty (Bags)</th><th style="text-align:right">Weight (kg)</th><th style="text-align:right">Cash</th><th style="text-align:right">Online</th><th style="text-align:right">Total</th></tr></thead>
        <tbody>${bodyRows}</tbody>
        <tfoot><tr><td colspan="4" style="text-align:right">Grand Total</td><td style="text-align:right">${tBags}</td><td style="text-align:right">${tKg ? `${tKg} kg` : "—"}</td><td style="text-align:right">${escHtml(money(pdfCashTotal))}</td><td style="text-align:right">${escHtml(money(totalOnlineSplit))}</td><td style="text-align:right">${escHtml(money(totalAll))}</td></tr></tfoot>`;
    } else if (reportType === "loose") {
      subtitle = `Loose kg Sales · ${subtitle}`;
      const bodyRows = pdfLooseRows
        .flatMap((b) =>
          b.items
            .filter((i) => i.unit === "kg")
            .map(
              (i) => `<tr>
                <td>#${b.no}</td>
                <td>${escHtml(stamp(b.date))}</td>
                <td>${escHtml(b.staff)}</td>
                <td>${escHtml(i.gu)}</td>
                <td style="text-align:right">${i.qty / 1000} kg</td>
                <td style="text-align:right">${escHtml(money(i.rate))}</td>
                <td style="text-align:right">${escHtml(money(i.amount))}</td>
              </tr>`,
            ),
        )
        .join("");
      tableHtml = `<thead><tr><th>Bill</th><th>Date</th><th>Staff</th><th>Product</th><th style="text-align:right">Weight (kg)</th><th style="text-align:right">Rate / kg</th><th style="text-align:right">Total</th></tr></thead>
        <tbody>${bodyRows}</tbody>
        <tfoot><tr><td colspan="4" style="text-align:right">Grand Total</td><td style="text-align:right">${pdfTotalKg} kg</td><td></td><td style="text-align:right">${escHtml(money(pdfLooseTotal))}</td></tr></tfoot>`;
    } else if (reportType === "online") {
      subtitle = `Online Payments · ${subtitle}`;
      const bodyRows = pdfOnlineRows
        .map((b) => {
          const bBags =
            b.items
              .filter((i) => i.unit === "bag")
              .reduce((s, i) => s + i.qty, 0) / 1000;
          const bKg =
            b.items
              .filter((i) => i.unit === "kg")
              .reduce((s, i) => s + i.qty, 0) / 1000;
          return `<tr>
            <td>#${b.no}</td>
            <td>${escHtml(stamp(b.date))}</td>
            <td>${escHtml(b.name)}</td>
            <td>${escHtml(b.staff)}</td>
            <td>${escHtml(
              b.items
                .map((i) =>
                  i.unit === "bag"
                    ? `${i.gu}${i.weight ? ` (${i.weight / 1000} kg)` : ""} ${i.qty / 1000} bag × ${money(i.rate)}`
                    : `${i.gu} ${i.qty / 1000} kg × ${money(i.rate)}`,
                )
                .join(", "),
            )}</td>
            <td style="text-align:right">${bBags ? bBags : "—"}</td>
            <td style="text-align:right">${bKg ? `${bKg} kg` : "—"}</td>
            <td style="text-align:right">${escHtml(money(b.online))}</td>
            <td style="text-align:right">${escHtml(money(b.cash))}</td>
            <td style="text-align:right">${escHtml(money(b.total))}</td>
          </tr>`;
        })
        .join("");
      const totalCash = pdfOnlineRows.reduce((s, b) => s + b.cash, 0);
      const totalAll = pdfOnlineRows.reduce((s, b) => s + b.total, 0);
      const tBags =
        pdfOnlineRows
          .flatMap((b) => b.items)
          .filter((i) => i.unit === "bag")
          .reduce((s, i) => s + i.qty, 0) / 1000;
      const tKg =
        pdfOnlineRows
          .flatMap((b) => b.items)
          .filter((i) => i.unit === "kg")
          .reduce((s, i) => s + i.qty, 0) / 1000;
      tableHtml = `<thead><tr><th>Bill</th><th>Date</th><th>Payer</th><th>Staff</th><th>Products</th><th style="text-align:right">Qty (Bags)</th><th style="text-align:right">Weight (kg)</th><th style="text-align:right">Online</th><th style="text-align:right">Cash</th><th style="text-align:right">Total</th></tr></thead>
        <tbody>${bodyRows}</tbody>
        <tfoot><tr><td colspan="5" style="text-align:right">Grand Total</td><td style="text-align:right">${tBags}</td><td style="text-align:right">${tKg ? `${tKg} kg` : "—"}</td><td style="text-align:right">${escHtml(money(pdfOnlineTotal))}</td><td style="text-align:right">${escHtml(money(totalCash))}</td><td style="text-align:right">${escHtml(money(totalAll))}</td></tr></tfoot>`;
    } else {
      const bodyRows = pdfAllBills
        .flatMap((b) =>
          b.items.map(
            (i) => `<tr>
              <td>#${b.no}</td>
              <td>${escHtml(stamp(b.date))}</td>
              <td>${escHtml(b.name || b.staff)}</td>
              <td>${escHtml(i.gu)}</td>
              <td style="text-align:right">${i.unit === "bag" ? i.qty / 1000 : "—"}</td>
              <td style="text-align:right">${i.unit === "kg" ? `${i.qty / 1000} kg` : i.weight ? `${i.weight / 1000} kg` : "—"}</td>
              <td style="text-align:right">${escHtml(money(i.rate))}</td>
              <td style="text-align:right">${escHtml(money(i.amount))}</td>
            </tr>`,
          ),
        )
        .join("");
      tableHtml = `<thead><tr><th>Bill</th><th>Date</th><th>Customer / Staff</th><th>Product Name</th><th style="text-align:right">Qty (Bags)</th><th style="text-align:right">Weight (kg)</th><th style="text-align:right">Rate</th><th style="text-align:right">Total</th></tr></thead>
        <tbody>${bodyRows}</tbody>
        <tfoot><tr><td colspan="7" style="text-align:right">Grand Total</td><td style="text-align:right">${escHtml(money(pdfTotal))}</td></tr></tfoot>`;
    }
    return `<!doctype html><html lang="gu"><head><meta charset="utf-8"/><title>Krunal Sales Report</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  body { font-family: "Noto Sans Gujarati", "Kohinoor Gujarati", "Gujarati Sangam MN", Inter, sans-serif; color: #152747; margin: 0; }
  h1 { text-align: center; margin: 0 0 4px; font-size: 20px; }
  p { text-align: center; margin: 0 0 12px; color: #586885; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #d5dce7; padding: 6px 8px; text-align: left; }
  th { background: #14284b; color: #fff; }
  tfoot td { font-weight: 700; background: #f3f6fb; }
</style></head><body>
  <h1>કૃણાલ સેલ્સ એજન્સી</h1>
  <p>${subtitle}</p>
  <table>${tableHtml}</table>
</body></html>`;
  }
  async function exportPdf() {
    const hasRows =
      reportType === "online"
        ? (paged ? paged.onlineCount : onlineRows.length) > 0
        : reportType === "cash"
          ? (paged ? paged.cashCount : cashRows.length) > 0
          : reportType === "loose"
            ? (paged ? paged.looseCount : looseRows.length) > 0
            : reportType === "summary"
              ? summaryRows.length > 0
              : totalCount > 0;
    if (!hasRows) {
      notice(t("No sales to export.", "નિકાસ માટે વેચાણ નથી."), "info");
      return;
    }
    if (paged && reportType !== "summary" && totalCount > rows.length) {
      setPdfLoading(true);
      try {
        const all = await api<Bill[]>(url);
        setPdfBills(all);
        setPdfOpen(true);
      } catch (e) {
        notice(errorText(e, t), "error");
      } finally {
        setPdfLoading(false);
      }
      return;
    }
    setPdfBills(null);
    setPdfOpen(true);
  }
  function printPdfReport() {
    const html = buildPdfHtml();
    const frame = document.createElement("iframe");
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "0";
    frame.style.height = "0";
    frame.style.border = "0";
    document.body.appendChild(frame);
    const doc = frame.contentDocument || frame.contentWindow?.document;
    if (!doc || !frame.contentWindow) {
      frame.remove();
      notice(t("Could not open print dialog.", "પ્રિન્ટ વિન્ડો ખૂલી નથી."), "error");
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        notice(t("Use browser print to save PDF.", "PDF સાચવવા બ્રાઉઝર પ્રિન્ટ વાપરો."), "info");
      } finally {
        setTimeout(() => frame.remove(), 2000);
      }
    }, 250);
  }
  return (
    <>
      {dashboard ? (
        <div className="dash-datebar">
          <div className="dash-daterow">
            <input
              type="date"
              aria-label={t("From date", "શરૂઆત")}
              value={from}
              max={to}
              onChange={(e) => e.target.value && start(e.target.value)}
            />
            <span style={{ color: "#64748b", fontSize: 13 }}>→</span>
            <input
              type="date"
              aria-label={t("To date", "અંત")}
              value={to}
              min={from}
              max={day()}
              onChange={(e) => e.target.value && end(e.target.value)}
            />
          </div>
          <button type="button" className="icon" onClick={reload} aria-label={t("Refresh", "ફરી લોડ")}>
            <RefreshCw size={16} />
          </button>
        </div>
      ) : (
        <div className="report-head-row">
          <h1>{t("Sales reports", "વેચાણ અહેવાલ")}</h1>
          <button onClick={reload} className="icon" aria-label={t("Refresh", "ફરી લોડ")}>
            <RefreshCw size={17} />
          </button>
        </div>
      )}
      {!dashboard && (
        <div className="panel stack">
          <div className="report-dates-compact">
            <input
              type="date"
              aria-label={t("From", "શરૂઆત")}
              value={from}
              max={to}
              onChange={(e) => {
                start(e.target.value);
                pg(0);
              }}
            />
            <span style={{ color: "#64748b", fontSize: 13 }}>→</span>
            <input
              type="date"
              aria-label={t("To", "અંત")}
              value={to}
              min={from}
              max={day()}
              onChange={(e) => {
                end(e.target.value);
                pg(0);
              }}
            />
          </div>
          <div className="field multi-select" ref={dropdownRef}>
              <span>{t("Product filter", "વસ્તુ પસંદ કરો")}</span>
              <button
                type="button"
                className="multi-trigger"
                aria-expanded={dropdownOpen}
                aria-haspopup="listbox"
                onClick={() => setDropdownOpen((o) => !o)}
              >
                <span className="grow truncate">
                  {selectedProducts.length === 0
                    ? t("All products", "બધી વસ્તુઓ")
                    : selectedProducts.length === 1
                      ? (() => {
                          const p = allProducts.find(
                            (x) => x.id === selectedProducts[0],
                          );
                          return p
                            ? `${p.gu} · ${p.weight / 1000} ${t("kg", "કિલો")}`
                            : t("1 product selected", "1 વસ્તુ પસંદ");
                        })()
                      : `${selectedProducts.length} ${t("products selected", "વસ્તુઓ પસંદ")}`}
                </span>
                <ChevronDown
                  size={17}
                  className={dropdownOpen ? "rot180" : ""}
                />
              </button>
              {dropdownOpen && (
                <div
                  className="multi-menu"
                  role="listbox"
                  aria-multiselectable="true"
                >
                  <label className="multi-option multi-all">
                    <input
                      type="checkbox"
                      checked={selectedProducts.length === 0}
                      onChange={() => {
                        setSelectedProducts([]);
                        pg(0);
                      }}
                    />
                    <span className="grow">
                      {t("All products", "બધી વસ્તુઓ")}
                    </span>
                    {selectedProducts.length > 0 && (
                      <small>{t("Clear", "સાફ કરો")}</small>
                    )}
                  </label>
                  {allProducts.map((p) => {
                    const checked = selectedProducts.includes(p.id);
                    return (
                      <label className="multi-option" key={p.id}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleProduct(p.id)}
                        />
                        <span className="grow">{p.gu}</span>
                        <small>
                          {p.weight / 1000} {t("kg", "કિલો")}
                        </small>
                      </label>
                    );
                  })}
                </div>
              )}
          </div>
          <div className="tabs report-tabs" role="tablist" aria-label={t("Report type", "અહેવાલનો પ્રકાર")}>
            {(
              [
                ["bills", t("Bills", "બિલ")],
                ["summary", t("Product summary", "વસ્તુ સારાંશ")],
                ["online", t("Online", "ઓનલાઇન")],
                ["cash", t("Cash", "રોકડ")],
                ["loose", t("Loose kg", "છૂટક કિલો")],
              ] as const
            ).map(([k, label]) => (
              <button
                type="button"
                key={k}
                role="tab"
                aria-selected={reportType === k}
                aria-pressed={reportType === k}
                onClick={() => {
                  setReportType(k);
                  pg(0);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="grid2">
            <button
              disabled={!data || exporting}
              onClick={() => download("xlsx")}
            >
              {exporting ? (
                <span className="spinner dark" />
              ) : (
                <Download size={16} />
              )}
              {exporting ? t("Exporting…", "બની રહ્યું છે…") : t("Excel", "Excel")}
            </button>
            <button
              className="primary"
              disabled={!data || pdfLoading}
              onClick={exportPdf}
            >
              <Download size={16} />
              {pdfLoading ? t("Loading…", "લોડ…") : t("PDF", "PDF")}
            </button>
          </div>
        </div>
      )}
      {wait || (
        <>
          {dashboard && dashWidgets.kpi && (
          <div className="overview">
            <div className="hero">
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
              ].map(([Icon, title, n]: any) => (
                <div key={title}>
                  <Icon size={17} />
                  <small>{title}</small>
                  <b>{n}</b>
                </div>
              ))}
            </div>
          </div>
          )}
          {dashboard && dashWidgets.top && (
            <div className="panel stack">
              <h3>{t("Top products", "ટોચની વસ્તુઓ")}</h3>
              {summaryRows.length ? (
                <HorizontalBars
                  rows={summaryRows
                    .slice()
                    .sort((a, b) => b.total - a.total)
                    .slice(0, 5)
                    .map((r) => ({
                      label: r.gu,
                      sub: `${r.qty / 1000} bags`,
                      value: r.total,
                      color: "#14284b",
                    }))}
                  formatVal={money}
                />
              ) : (
                <small>{t("No sales yet.", "હજી વેચાણ નથી.")}</small>
              )}
            </div>
          )}
          {(!dashboard || dashWidgets.recent) && (
          <div className="panel">
            {dashboard ? (
              <div className="row between">
                <h2>{t("Recent bills", "તાજેતરનાં બિલ")}</h2>
                <button className="link" onClick={() => go("reports")}>
                  {t("View all", "બધાં જુઓ")} <ArrowRight size={15} />
                </button>
              </div>
            ) : (
              <div className="stack" style={{ gap: 8, marginBottom: 6 }}>
                <div className="row between">
                  <h2>
                    {reportType === "summary"
                      ? `${t("Product summary", "વસ્તુ સારાંશ")} (${totalBills} ${t("bills", "બિલ")})`
                      : reportType === "online"
                        ? `${t("Online payments", "ઓનલાઇન ચુકવણી")} (${paged ? paged.onlineCount : onlineRows.length})`
                        : reportType === "cash"
                          ? `${t("Cash payments", "રોકડ ચુકવણી")} (${paged ? paged.cashCount : cashRows.length})`
                          : reportType === "loose"
                            ? `${t("Loose kg sales", "છૂટક કિલો વેચાણ")} (${paged ? paged.looseCount : looseRows.length})`
                            : `${t("Bills", "બિલ")} (${totalCount})`}
                  </h2>
                  <b>
                    {money(
                      reportType === "online"
                        ? onlineTotal
                        : reportType === "cash"
                          ? cashTotal
                          : reportType === "loose"
                            ? looseTotal
                            : reportType === "summary"
                              ? summaryRows.reduce((s, r) => s + r.total, 0)
                              : total,
                    )}
                  </b>
                </div>
                {reportType === "summary" && (
                  <>
                    <div className="row wrap" style={{ gap: 8 }}>
                      <select
                        aria-label={t("Payment filter", "ચુકવણી પ્રકાર")}
                        value={summaryPay}
                        onChange={(e) =>
                          setSummaryPay(
                            e.target.value as "all" | "cash" | "online",
                          )
                        }
                        style={{ flex: 1, minWidth: 160 }}
                      >
                        <option value="all">
                          {t("All (Cash + Online)", "બધાં (રોકડ + ઓનલાઇન)")}
                        </option>
                        <option value="cash">
                          {t("Cash sales", "રોકડ વેચાણ")}
                        </option>
                        <option value="online">
                          {t("Online sales", "ઓનલાઇન વેચાણ")}
                        </option>
                      </select>
                    </div>
                    <div className="pill row between" style={{ fontSize: 12.5 }}>
                      <span>
                        {t("Bills", "બિલ")}: <b>{totalBills}</b>
                      </span>
                      <span>
                        {t("Bags", "થેલી")}: <b>{totalBags}</b>
                      </span>
                    </div>
                  </>
                )}
              </div>
            )}
            <div
              ref={dashboard ? undefined : billsScrollRef}
              className={dashboard ? "" : "scroll-panel"}
            >
              {!dashboard && reportType === "summary" ? (
                summaryRows.length ? (
                  summaryRows.map((r) => (
                    <div key={r.key} className="list row">
                      <div className="grow">
                        <b>
                          {r.gu}
                          {r.weight ? ` · ${r.weight / 1000} ${t("kg", "કિલો")}` : ""}
                        </b>
                        <small>
                          {r.code} · {r.qty / 1000}{" "}
                          {r.unit === "bag" ? t("bags", "થેલી") : t("kg", "કિલો")} ×{" "}
                          {money(r.rate)} · {r.bills} {t("bills", "બિલ")}
                        </small>
                      </div>
                      <b>{money(r.total)}</b>
                    </div>
                  ))
                ) : (
                  <Blank>
                    <Package size={30} />
                    {t("No matching sales", "વેચાણ મળ્યું નથી")}
                  </Blank>
                )
              ) : !dashboard && reportType === "online" ? (
                onlineRows.length ? (
                  groupByDate(onlineRows).map((g) => (
                    <div key={g.key}>
                      <div className="date-divider">
                        <span>{g.label}</span>
                        <span>
                          {g.bills.length} {t("bills", "બિલ")} ·{" "}
                          {money(g.bills.reduce((s, b) => s + b.online, 0))}
                        </span>
                      </div>
                      {g.bills.map((b) => (
                        <button className="flat list" key={b.no} onClick={() => show(b)}>
                          <span className="badge">
                            <Smartphone />
                          </span>
                          <div className="grow">
                            <b>
                              #{b.no} · {b.name}
                            </b>
                            <small>
                              {stamp(b.date)} · {b.staff}
                              {b.cash > 0 ? ` · ${t("Mixed", "મિશ્ર")}` : ""}
                            </small>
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
                            <b>{money(b.online)}</b>
                            {b.cash > 0 && (
                              <small>
                                {t("Bill", "બિલ")} {money(b.total)}
                              </small>
                            )}
                          </div>
                          <ChevronRight size={16} />
                        </button>
                      ))}
                    </div>
                  ))
                ) : (
                  <Blank>
                    <Smartphone size={30} />
                    {t("No online payments", "ઓનલાઇન ચુકવણી મળી નથી")}
                  </Blank>
                )
              ) : !dashboard && reportType === "cash" ? (
                cashRows.length ? (
                  groupByDate(cashRows).map((g) => (
                    <div key={g.key}>
                      <div className="date-divider">
                        <span>{g.label}</span>
                        <span>
                          {g.bills.length} {t("bills", "બિલ")} ·{" "}
                          {money(g.bills.reduce((s, b) => s + b.cash, 0))}
                        </span>
                      </div>
                      {g.bills.map((b) => (
                        <button className="flat list" key={b.no} onClick={() => show(b)}>
                          <span className="badge">
                            <Banknote />
                          </span>
                          <div className="grow">
                            <b>
                              #{b.no} · {b.staff}
                            </b>
                            <small>
                              {stamp(b.date)}
                              {b.online > 0 ? ` · ${t("Mixed", "મિશ્ર")}` : ""}
                            </small>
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
                            <b>{money(b.cash)}</b>
                            {b.online > 0 && (
                              <small>
                                {t("Bill", "બિલ")} {money(b.total)}
                              </small>
                            )}
                          </div>
                          <ChevronRight size={16} />
                        </button>
                      ))}
                    </div>
                  ))
                ) : (
                  <Blank>
                    <Banknote size={30} />
                    {t("No cash payments", "રોકડ ચુકવણી મળી નથી")}
                  </Blank>
                )
              ) : !dashboard && reportType === "loose" ? (
                looseRows.length ? (
                  groupByDate(looseRows).map((g) => {
                    const dayKgItems = g.bills.flatMap((b) =>
                      b.items
                        .filter((i) => i.unit === "kg")
                        .map((i, idx) => ({ b, i, idx })),
                    );
                    return (
                      <div key={g.key}>
                        <div className="date-divider">
                          <span>{g.label}</span>
                          <span>
                            {dayKgItems.reduce((s, x) => s + x.i.qty, 0) / 1000}{" "}
                            {t("kg", "કિલો")} ·{" "}
                            {money(dayKgItems.reduce((s, x) => s + x.i.amount, 0))}
                          </span>
                        </div>
                        {dayKgItems.map(({ b, i, idx }) => (
                          <button
                            className="flat list"
                            key={`${b.no}-${i.id}-${idx}`}
                            onClick={() => show(b)}
                          >
                            <span className="badge">
                              <Scale />
                            </span>
                            <div className="grow">
                              <b>
                                #{b.no} · {i.gu}
                              </b>
                              <small>
                                {stamp(b.date)} · {b.staff} · {i.qty / 1000}{" "}
                                {t("kg", "કિલો")} × {money(i.rate)}
                              </small>
                            </div>
                            <div className="right">
                              <b>{money(i.amount)}</b>
                            </div>
                            <ChevronRight size={16} />
                          </button>
                        ))}
                      </div>
                    );
                  })
                ) : (
                  <Blank>
                    <Scale size={30} />
                    {t("No loose kg sales", "છૂટક કિલો વેચાણ મળ્યું નથી")}
                  </Blank>
                )
              ) : groups[dashboard ? tab : 0].length ? (
                dashboard
                  ? groups[tab].slice(0, 5)
                  : groupByDate(paged ? rows : rows.slice(page * 15, page * 15 + 15)).map(
                      (g) => (
                        <div key={g.key}>
                          <div className="date-divider">
                            <span>{g.label}</span>
                            <span>
                              {g.bills.length} {t("bills", "બિલ")} ·{" "}
                              {money(g.bills.reduce((s, b) => s + b.total, 0))}
                            </span>
                          </div>
                          {g.bills.map(renderBillRow)}
                        </div>
                      ),
                    )
              ) : (
                <Blank>
                  <ReceiptText size={30} />
                  {t("No matching sales", "વેચાણ મળ્યું નથી")}
                </Blank>
              )}
            </div>
            {!dashboard && reportType !== "summary" && (
              <Pager
                n={Math.ceil(totalCount / pageSize)}
                page={page}
                set={pg}
              />
            )}
          </div>
          )}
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
      {pdfOpen && (
        <div
          className="pdf-modal"
          role="dialog"
          aria-modal="true"
          aria-label={t("PDF Report Preview", "PDF અહેવાલ")}
        >
          <div className="pdf-bar">
            <button
              type="button"
              className="small"
              onClick={() => {
                setPdfOpen(false);
                setPdfBills(null);
              }}
            >
              <X size={16} />
              {t("Close", "બંધ કરો")}
            </button>
            <div className="row">
              <button
                type="button"
                className="small"
                disabled={exporting}
                onClick={() => download("xlsx")}
              >
                <Download size={15} />
                {t("Excel", "Excel")}
              </button>
              <button
                type="button"
                className="primary small"
                onClick={printPdfReport}
              >
                <Printer size={15} />
                {t("Save / Print PDF", "PDF સાચવો / પ્રિન્ટ")}
              </button>
            </div>
          </div>
          <div className="pdf-body">
            <div className="pdf-sheet">
              <h1>કૃણાલ સેલ્સ એજન્સી</h1>
              <p>
                {from} to {to}
                {selectedProducts.length > 0
                  ? " · " +
                    allProducts
                      .filter((p) => selectedProducts.includes(p.id))
                      .map((p) => `${p.gu} (${p.weight / 1000} kg)`)
                      .join(", ")
                  : ""}
              </p>
              <div className="pdf-table-wrap">
                {reportType === "summary" ? (
                  <table className="pdf-table pdf-fit">
                    <thead>
                      <tr>
                        <th>{t("Product", "વસ્તુ")}</th>
                        <th className="right">{t("Weight", "વજન")}</th>
                        <th className="right">{t("Bags", "થેલી")}</th>
                        <th className="right">{t("Rate", "ભાવ")}</th>
                        <th className="right">{t("Total", "કુલ")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summaryRows.map((r) => (
                        <tr key={r.key}>
                          <td>
                            <b>{r.gu}</b>
                            <small>
                              {r.code} · {r.bills} {t("bills", "બિલ")}
                            </small>
                          </td>
                          <td className="right">{r.weight ? `${r.weight / 1000} kg` : "—"}</td>
                          <td className="right">{r.qty / 1000}</td>
                          <td className="right">{money(r.rate)}</td>
                          <td className="right">
                            <b>{money(r.total)}</b>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={4} className="right">
                          {t("Grand Total", "કુલ રકમ")} ({totalBills} {t("bills", "બિલ")} · {totalBags} {t("bags", "થેલી")})
                        </td>
                        <td className="right">{money(summaryRows.reduce((s, r) => s + r.total, 0))}</td>
                      </tr>
                    </tfoot>
                  </table>
                ) : reportType === "cash" ? (
                  <table className="pdf-table pdf-fit">
                    <thead>
                      <tr>
                        <th>{t("Bill & Staff", "બિલ / સ્ટાફ")}</th>
                        <th className="right">{t("Cash", "રોકડ")}</th>
                        <th className="right">{t("Online", "ઓનલાઇન")}</th>
                        <th className="right">{t("Total", "કુલ")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pdfCashRows.map((b) => (
                        <tr key={b.no}>
                          <td>
                            <b>
                              #{b.no} · {b.staff}
                            </b>
                            <small>{stamp(b.date)}</small>
                            <small>
                              {b.items
                                .map(
                                  (i) =>
                                    `${i.gu}${i.weight ? ` (${i.weight / 1000} kg)` : ""} ${i.qty / 1000} ${i.unit === "bag" ? "થેલી" : "કિલો"} × ${money(i.rate)}`,
                                )
                                .join(", ")}
                            </small>
                          </td>
                          <td className="right">
                            <b>{money(b.cash)}</b>
                          </td>
                          <td className="right">{money(b.online)}</td>
                          <td className="right">{money(b.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td className="right">{t("Grand Total", "કુલ રકમ")}</td>
                        <td className="right">{money(pdfCashTotal)}</td>
                        <td className="right">
                          {money(pdfCashRows.reduce((s, b) => s + b.online, 0))}
                        </td>
                        <td className="right">
                          {money(pdfCashRows.reduce((s, b) => s + b.total, 0))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                ) : reportType === "loose" ? (
                  <table className="pdf-table pdf-fit">
                    <thead>
                      <tr>
                        <th>{t("Bill / Product", "બિલ / વસ્તુ")}</th>
                        <th className="right">{t("Weight (kg)", "વજન (કિલો)")}</th>
                        <th className="right">{t("Rate", "ભાવ")}</th>
                        <th className="right">{t("Total", "કુલ")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pdfLooseRows.flatMap((b) =>
                        b.items
                          .filter((i) => i.unit === "kg")
                          .map((i, idx) => (
                            <tr key={`${b.no}-${i.id}-${idx}`}>
                              <td>
                                <b>
                                  #{b.no} · {i.gu}
                                </b>
                                <small>
                                  {stamp(b.date)} · {b.staff}
                                </small>
                              </td>
                              <td className="right">{i.qty / 1000} kg</td>
                              <td className="right">{money(i.rate)}</td>
                              <td className="right">
                                <b>{money(i.amount)}</b>
                              </td>
                            </tr>
                          )),
                      )}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={2} className="right">
                          {pdfTotalKg} kg
                        </td>
                        <td className="right">{t("Total", "કુલ")}</td>
                        <td className="right">{money(pdfLooseTotal)}</td>
                      </tr>
                    </tfoot>
                  </table>
                ) : reportType === "online" ? (
                  <table className="pdf-table pdf-fit">
                    <thead>
                      <tr>
                        <th>{t("Bill & Payer", "બિલ / ચૂકવનાર")}</th>
                        <th className="right">{t("Online", "ઓનલાઇન")}</th>
                        <th className="right">{t("Cash", "રોકડ")}</th>
                        <th className="right">{t("Total", "કુલ")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pdfOnlineRows.map((b) => (
                        <tr key={b.no}>
                          <td>
                            <b>
                              #{b.no} · {b.name}
                            </b>
                            <small>
                              {stamp(b.date)} · {b.staff}
                            </small>
                            <small>
                              {b.items
                                .map(
                                  (i) =>
                                    `${i.gu}${i.weight ? ` (${i.weight / 1000} kg)` : ""} ${i.qty / 1000} ${i.unit === "bag" ? "થેલી" : "કિલો"} × ${money(i.rate)}`,
                                )
                                .join(", ")}
                            </small>
                          </td>
                          <td className="right">
                            <b>{money(b.online)}</b>
                          </td>
                          <td className="right">{money(b.cash)}</td>
                          <td className="right">{money(b.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td className="right">
                          {t("Grand Total", "કુલ રકમ")}
                        </td>
                        <td className="right">{money(pdfOnlineTotal)}</td>
                        <td className="right">
                          {money(pdfOnlineRows.reduce((s, b) => s + b.cash, 0))}
                        </td>
                        <td className="right">
                          {money(pdfOnlineRows.reduce((s, b) => s + b.total, 0))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                ) : (
                  <table className="pdf-table pdf-fit">
                    <thead>
                      <tr>
                        <th>{t("Bill / Product", "બિલ / વસ્તુ")}</th>
                        <th className="right">{t("Qty (Bags)", "થેલી")}</th>
                        <th className="right">{t("Weight (kg)", "વજન (કિલો)")}</th>
                        <th className="right">{t("Rate", "ભાવ")}</th>
                        <th className="right">{t("Total", "કુલ")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pdfAllBills.flatMap((b) =>
                        b.items.map((i, idx) => (
                          <tr key={`${b.no}-${i.id}-${i.unit}-${idx}`}>
                            <td>
                              <b>
                                #{b.no} · {i.gu}
                              </b>
                              <small>
                                {stamp(b.date)} · {b.name || b.staff}
                              </small>
                            </td>
                            <td className="right">
                              {i.unit === "bag" ? i.qty / 1000 : "—"}
                            </td>
                            <td className="right">
                              {i.unit === "kg"
                                ? `${i.qty / 1000} kg`
                                : i.weight
                                  ? `${i.weight / 1000} kg`
                                  : "—"}
                            </td>
                            <td className="right">{money(i.rate)}</td>
                            <td className="right">
                              <b>{money(i.amount)}</b>
                            </td>
                          </tr>
                        )),
                      )}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={4} className="right">
                          {t("Grand Total", "કુલ રકમ")}
                        </td>
                        <td className="right">{money(pdfTotal)}</td>
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
import { Pencil as PencilIcon } from "lucide-react";
export function Products() {
  const { t, gu, products, refresh, notice } = useShop();
  const [q, query] = useState(""),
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
    <div className="products-page">
      <Head
        title={bulk ? t("Daily rates", "દૈનિક ભાવ") : t("Products", "વસ્તુઓ")}
        sub={String(products.length) + " " + t("products", "વસ્તુઓ")}
        action={
          bulk ? (
            <div className="row head-actions">
              <button
                className="small"
                onClick={() => {
                  mode(false);
                  update({});
                }}
              >
                {t("Cancel", "રદ કરો")}
              </button>
              <button
                className="primary small"
                disabled={busy || !Object.keys(rates).length}
                onClick={save}
              >
                {t("Save rates", "ભાવ સાચવો")}
              </button>
            </div>
          ) : (
            <div className="row head-actions">
              <button
                className="small"
                onClick={() => {
                  mode(true);
                  freeze(products);
                }}
              >
                {t("Bulk prices", "સામૂહિક ભાવ")}
              </button>
              <button className="accent small" onClick={() => edit(null)}>
                <Plus size={16} />
                {t("Add product", "વસ્તુ ઉમેરો")}
              </button>
            </div>
          )
        }
      />
      <div className="panel stack products-card">
        <div className="row wrap">
          <SearchBox
            placeholder={t("Search product or code", "નામ અથવા કોડ શોધો")}
            value={q}
            onChange={(v) => {
              query(v);
            }}
          />
        </div>
        <div className="products-scroll">
          {all.map((p) =>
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
      </div>
    </div>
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
  const imgKey = p ? p.code : nextCode;
  const [imgUrl, setImgUrl] = useState<string>(() => {
    if (p?.imageUrl) return p.imageUrl;
    try {
      const m = JSON.parse(localStorage.getItem("productImages") || "{}");
      return m[imgKey] || "";
    } catch {
      return "";
    }
  });
  const [uploadingImg, setUploadingImg] = useState(false);
  function saveLocalImg(url: string) {
    setImgUrl(url);
    try {
      const m = JSON.parse(localStorage.getItem("productImages") || "{}");
      if (url) m[imgKey] = url;
      else delete m[imgKey];
      localStorage.setItem("productImages", JSON.stringify(m));
    } catch {}
  }
  async function savePhoto(url: string) {
    saveLocalImg(url);
    if (!p) return;
    try {
      await api("products", {
        id: p.id,
        code: p.code,
        gu: p.gu,
        weight: p.weight,
        active: p.active,
        bag: p.bag,
        kg: p.kg,
        imageUrl: url,
      });
      await refresh();
      notice(
        url
          ? t("Photo saved to all devices.", "ફોટો બધા ડિવાઇસમાં સેવ થયો.")
          : t("Photo removed.", "ફોટો કાઢ્યો."),
        "success",
      );
    } catch (err) {
      notice(errorText(err, t), "error");
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const guValue = convertWithCache(guName);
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
        imageUrl: imgUrl,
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
    <div className="pos-scroll-view">
      <Head title={t("Product details", "વસ્તુની વિગતો")} back={close} />
      <form className="panel stack" onSubmit={save}>
        <div className="grid2">
          <Field
            title={t("Code (auto)", "કોડ (ઓટો)")}
            name="code"
            value={p ? p.code : nextCode}
            disabled
            readOnly
          />
          <Field
            title={t("Weight (kg)", "વજન (કિલો)")}
            name="weight"
            inputMode="decimal"
            maxLength={12}
            required
            placeholder="50"
            defaultValue={p ? String(p.weight / 1000) : "50"}
          />
          <div className="span2 row" style={{ gap: 12, alignItems: "center" }}>
            {imgUrl ? (
              <img
                src={imgUrl}
                alt={guName || "Product"}
                style={{ width: 56, height: 56, borderRadius: 10, objectFit: "cover", border: "1px solid var(--border)" }}
              />
            ) : (
              <div style={{ width: 56, height: 56, borderRadius: 10, border: "1px dashed var(--border)", display: "grid", placeItems: "center", color: "var(--muted)" }}>
                <Package size={22} />
              </div>
            )}
            <label className="button small" style={{ cursor: uploadingImg ? "wait" : "pointer" }}>
              {uploadingImg ? t("Uploading…", "અપલોડ…") : t("Upload photo", "ફોટો અપલોડ")}
              <input
                type="file"
                accept="image/*"
                hidden
                disabled={uploadingImg}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setUploadingImg(true);
                  try {
                    const url = await uploadImage(file);
                    await savePhoto(url);
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : t("Image upload failed.", "ફોટો અપલોડ થયો નથી.");
                    notice(msg, "error");
                  } finally {
                    setUploadingImg(false);
                  }
                }}
              />
            </label>
            {imgUrl && (
              <button type="button" className="small" disabled={uploadingImg} onClick={() => savePhoto("")}>
                {t("Remove", "કાઢો")}
              </button>
            )}
          </div>
          <div className="span2 field">
            <label htmlFor="product-gu-name">
              {t("Product name (Gujarati)", "વસ્તુનું નામ (ગુજરાતી)")}
            </label>
            <GujaratiInput
              id="product-gu-name"
              name="gu"
              maxLength={80}
              required
              autoFocus={!p}
              placeholder={t("Type in English (e.g. Amul Dan)", "અંગ્રેજીમાં લખો (દા.ત. Amul Dan)")}
              value={guName}
              onValue={setGuName}
            />
            <small>
              {t(
                "Type in English and tap a Gujarati suggestion or tap outside.",
                "અંગ્રેજીમાં લખો અને ગુજરાતી સૂચન પસંદ કરો અથવા બહાર ટૅપ કરો.",
              )}
            </small>
          </div>
          <Field
            title={t("Bag rate ₹", "થેલી ભાવ ₹")}
            name="bag"
            inputMode="decimal"
            maxLength={80}
            required
            placeholder={t("e.g. 1800", "દા.ત. 1800")}
            defaultValue={p ? String(p.bag / 100) : ""}
          />
          <Field
            title={t("Loose kg rate ₹", "છૂટક કિલો ભાવ ₹")}
            name="kg"
            inputMode="decimal"
            maxLength={80}
            placeholder={t("Optional (bag only)", "વૈકલ્પિક (ફક્ત થેલી)")}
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
    </div>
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
          placeholder={t("Enter full name", "પૂરું નામ લખો")}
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
          pattern="(\+?91[ \-]?)?[0-9]{5}[ \-]?[0-9]{5}"
          placeholder={t("10-digit mobile number", "10 અંકનો મોબાઇલ નંબર")}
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
