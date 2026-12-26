import ExcelJS from "exceljs";
import type { Response } from "express";
import { type Bill, type ReportType, stamp, summarizeProducts } from "../src/model";
export async function exportSales(
  bills: Bill[],
  res: Response,
  format: string,
  report: ReportType = "bills",
) {
  const wb = new ExcelJS.Workbook();
  const guFont = { name: "Noto Sans Gujarati", size: 11 };
  function sheet(name: string, cols: [string, number][]) {
    const s = wb.addWorksheet(name, {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    s.columns = cols.map(([header, width]) => ({ header, width }));
    const headerRow = s.getRow(1);
    headerRow.font = { ...guFont, bold: true, color: { argb: "FFFFFFFF" } };
    headerRow.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF182749" },
    };
    headerRow.height = 24;
    return s;
  }
  const safe = (s: string) => {
    const norm = (s || "").normalize("NFC");
    return /^\s*[=\-+@\t\r]/.test(norm) ? "'" + norm : norm;
  };
  if (report === "summary") {
    const s = sheet("Product Summary", [
      ["Code", 10],
      ["Product Name", 30],
      ["Bag Weight (kg)", 16],
      ["Unit", 10],
      ["Selling Rate INR", 16],
      ["Total Qty", 14],
      ["Bills", 10],
      ["Total INR", 16],
    ]);
    const rows = summarizeProducts(bills);
    for (const r of rows) {
      const row = s.addRow([
        r.code,
        safe(r.gu),
        r.weight ? r.weight / 1000 : "",
        r.unit === "bag" ? "Bag" : "kg",
        r.rate / 100,
        r.qty / 1000,
        r.bills,
        r.total / 100,
      ]);
      row.font = guFont;
      row.height = 21;
    }
    const grand = rows.reduce((sum, r) => sum + r.total, 0);
    const totalBags = rows.filter((r) => r.unit === "bag").reduce((sum, r) => sum + r.qty, 0) / 1000;
    const totalKg = rows.filter((r) => r.unit === "kg").reduce((sum, r) => sum + r.qty, 0) / 1000;
    const uniqueBills = new Set(bills.map((b) => b.no)).size;
    const totalRow = s.addRow([
      "",
      `Grand Total (${totalBags} bags, ${totalKg} kg)`,
      "",
      "",
      "",
      "",
      uniqueBills,
      grand / 100,
    ]);
    totalRow.font = { ...guFont, bold: true };
    totalRow.height = 23;
    res.attachment("Krunal-product-summary." + format);
    if (format === "csv") {
      res
        .type("text/csv")
        .send(
          "\uFEFF" +
            (await wb.csv.writeBuffer({ sheetName: "Product Summary" })).toString(),
        );
    } else res.send(Buffer.from(await wb.xlsx.writeBuffer()));
    return;
  }
  if (report === "online") {
    const s = sheet("Online Payments", [
      ["Bill", 10],
      ["Time IST", 20],
      ["Online Payer", 26],
      ["Cashier", 20],
      ["Products", 38],
      ["Online INR", 15],
      ["Cash INR", 14],
      ["Bill Total INR", 15],
    ]);
    const onlineBills = bills.filter((b) => b.online > 0);
    for (const b of onlineBills) {
      const summary = b.items
        .map(
          (i) =>
            `${safe(i.gu)}${i.weight ? ` (${i.weight / 1000} kg)` : ""} ${i.qty / 1000} ${i.unit === "bag" ? "bag" : "kg"} × ${i.rate / 100}`,
        )
        .join(", ");
      const row = s.addRow([
        b.no,
        stamp(b.date),
        safe(b.name),
        safe(b.staff),
        summary,
        b.online / 100,
        b.cash / 100,
        b.total / 100,
      ]);
      row.font = guFont;
      row.height = 21;
    }
    const totalOnline = onlineBills.reduce((sum, b) => sum + b.online, 0);
    const totalCash = onlineBills.reduce((sum, b) => sum + b.cash, 0);
    const totalAll = onlineBills.reduce((sum, b) => sum + b.total, 0);
    const totalRow = s.addRow([
      "",
      "",
      "Grand Total",
      "",
      "",
      totalOnline / 100,
      totalCash / 100,
      totalAll / 100,
    ]);
    totalRow.font = { ...guFont, bold: true };
    totalRow.height = 23;
    res.attachment("Krunal-online-payments." + format);
    if (format === "csv") {
      res
        .type("text/csv")
        .send(
          "\uFEFF" +
            (await wb.csv.writeBuffer({ sheetName: "Online Payments" })).toString(),
        );
    } else res.send(Buffer.from(await wb.xlsx.writeBuffer()));
    return;
  }
  if (report === "cash") {
    const s = sheet("Cash Payments", [
      ["Bill", 10],
      ["Time IST", 20],
      ["Cashier", 20],
      ["Products", 38],
      ["Cash INR", 15],
      ["Online INR", 14],
      ["Bill Total INR", 15],
    ]);
    const cashBills = bills.filter((b) => b.cash > 0);
    for (const b of cashBills) {
      const summary = b.items
        .map(
          (i) =>
            `${safe(i.gu)}${i.weight ? ` (${i.weight / 1000} kg)` : ""} ${i.qty / 1000} ${i.unit === "bag" ? "bag" : "kg"} × ${i.rate / 100}`,
        )
        .join(", ");
      const row = s.addRow([
        b.no,
        stamp(b.date),
        safe(b.staff),
        summary,
        b.cash / 100,
        b.online / 100,
        b.total / 100,
      ]);
      row.font = guFont;
      row.height = 21;
    }
    const totalRow = s.addRow([
      "",
      "",
      "Grand Total",
      "",
      cashBills.reduce((sum, b) => sum + b.cash, 0) / 100,
      cashBills.reduce((sum, b) => sum + b.online, 0) / 100,
      cashBills.reduce((sum, b) => sum + b.total, 0) / 100,
    ]);
    totalRow.font = { ...guFont, bold: true };
    totalRow.height = 23;
    res.attachment("Krunal-cash-payments." + format);
    if (format === "csv") {
      res
        .type("text/csv")
        .send(
          "\uFEFF" +
            (await wb.csv.writeBuffer({ sheetName: "Cash Payments" })).toString(),
        );
    } else res.send(Buffer.from(await wb.xlsx.writeBuffer()));
    return;
  }
  if (report === "loose") {
    const s = sheet("Loose kg Sales", [
      ["Bill", 10],
      ["Time IST", 20],
      ["Cashier", 20],
      ["Product Name", 28],
      ["Qty (kg)", 12],
      ["Rate / kg INR", 14],
      ["Total INR", 15],
      ["Payment", 12],
    ]);
    let totalKg = 0;
    let totalAmt = 0;
    for (const b of bills) {
      const looseItems = b.items.filter((i) => i.unit === "kg");
      for (const i of looseItems) {
        totalKg += i.qty;
        totalAmt += i.amount;
        const row = s.addRow([
          b.no,
          stamp(b.date),
          safe(b.staff),
          safe(i.gu),
          i.qty / 1000,
          i.rate / 100,
          i.amount / 100,
          b.online ? (b.cash ? "Mixed" : "Online") : "Cash",
        ]);
        row.font = guFont;
        row.height = 21;
      }
    }
    const totalRow = s.addRow([
      "",
      "",
      "Grand Total",
      "",
      totalKg / 1000,
      "",
      totalAmt / 100,
      "",
    ]);
    totalRow.font = { ...guFont, bold: true };
    totalRow.height = 23;
    res.attachment("Krunal-loose-kg." + format);
    if (format === "csv") {
      res
        .type("text/csv")
        .send(
          "\uFEFF" +
            (await wb.csv.writeBuffer({ sheetName: "Loose kg Sales" })).toString(),
        );
    } else res.send(Buffer.from(await wb.xlsx.writeBuffer()));
    return;
  }
  const sales = sheet("Sales", [
    ["Bill", 10],
    ["Time IST", 20],
    ["Cashier", 20],
    ["Product Name", 28],
    ["Bag Weight (kg)", 15],
    ["Unit", 10],
    ["Quantity", 12],
    ["Price INR", 14],
    ["Item Total INR", 16],
    ["Cash INR", 14],
    ["Online INR", 14],
    ["Online Payer", 22],
    ["Bill Total INR", 16],
  ]);
  const pay = sheet("Payments", [
    ["Bill", 10],
    ["Time IST", 20],
    ["Cashier", 20],
    ["Method", 12],
    ["Amount INR", 15],
    ["Payer", 22],
  ]);
  for (const b of bills) {
    const a = [b.no, stamp(b.date), safe(b.staff)];
    b.items.forEach((i, idx) => {
      const row = sales.addRow([
        ...a,
        safe(i.gu),
        i.weight ? i.weight / 1000 : "",
        i.unit === "bag" ? "Bag" : "kg",
        i.qty / 1000,
        i.rate / 100,
        i.amount / 100,
        idx === 0 ? b.cash / 100 : "",
        idx === 0 ? b.online / 100 : "",
        idx === 0 ? safe(b.name) : "",
        idx === 0 ? b.total / 100 : "",
      ]);
      row.font = guFont;
      row.height = 21;
    });
    if (b.cash) {
      const r = pay.addRow([...a, "Cash", b.cash / 100, ""]);
      r.font = guFont;
    }
    if (b.online) {
      const r = pay.addRow([...a, "Online", b.online / 100, safe(b.name)]);
      r.font = guFont;
    }
  }
  res.attachment("Krunal-sales." + format);
  if (format === "csv") {
    res
      .type("text/csv")
      .send(
        "\uFEFF" +
          (await wb.csv.writeBuffer({ sheetName: "Sales" })).toString(),
      );
  } else res.send(Buffer.from(await wb.xlsx.writeBuffer()));
}
