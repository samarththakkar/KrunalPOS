import ExcelJS from "exceljs";
import type { Response } from "express";
import { type Bill, stamp } from "../src/model";
export async function exportSales(
  bills: Bill[],
  res: Response,
  format: string,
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
  const safe = (s: string) => {
    const norm = (s || "").normalize("NFC");
    return /^\s*[=\-+@\t\r]/.test(norm) ? "'" + norm : norm;
  };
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
