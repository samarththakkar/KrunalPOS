import ExcelJS from "exceljs";
import type { Response } from "express";
import { type Bill, stamp } from "../src/model";
export async function exportSales(
  bills: Bill[],
  res: Response,
  format: string,
) {
  const wb = new ExcelJS.Workbook();
  function sheet(name: string, headers: string[]) {
    const s = wb.addWorksheet(name, {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    s.columns = headers.map((h) => ({
      header: h,
      width: Math.max(16, h.length + 4),
    }));
    s.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    s.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF182749" },
    };
    return s;
  }
  const sales = sheet("Sales", [
    "Bill",
    "Time IST",
    "Cashier",
    "Products (Qty × Price)",
    "Cash INR",
    "Online INR",
    "Online payer",
    "Total INR",
  ]);
  const items = sheet("Items", [
    "Bill",
    "Code",
    "Product",
    "Bag weight kg",
    "Unit",
    "Quantity",
    "Standard INR",
    "Sold INR",
    "Change INR",
    "Amount INR",
  ]);
  const pay = sheet("Payments", [
    "Bill",
    "Time IST",
    "Cashier",
    "Method",
    "Amount INR",
    "Payer",
  ]);
  const safe = (s: string) => (/^\s*[=\-+@\t\r]/.test(s) ? "'" + s : s);
  for (const b of bills) {
    const a = [b.no, stamp(b.date), safe(b.staff)];
    const summary = b.items
      .map(
        (i) =>
          `${i.gu} (${i.qty / 1000} ${i.unit} × ₹${(i.rate / 100).toFixed(2)} = ₹${(i.amount / 100).toFixed(2)})`,
      )
      .join("; ");
    sales.addRow([
      ...a,
      safe(summary),
      b.cash / 100,
      b.online / 100,
      safe(b.name),
      b.total / 100,
    ]);
    for (const i of b.items)
      items.addRow([
        b.no,
        safe(i.code),
        safe(i.gu),
        (i.weight || 0) / 1000,
        i.unit,
        i.qty / 1000,
        i.standard / 100,
        i.rate / 100,
        (i.rate - i.standard) / 100,
        i.amount / 100,
      ]);
    if (b.cash) pay.addRow([...a, "Cash", b.cash / 100, ""]);
    if (b.online) pay.addRow([...a, "Online", b.online / 100, safe(b.name)]);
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
