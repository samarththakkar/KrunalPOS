export type User = {
  id: string;
  name: string;
  mobile: string;
  role: "owner" | "cashier";
  active: boolean;
};
export type Product = {
  id: string;
  code: string;
  gu: string;
  weight: number;
  bag: number;
  kg: number;
  imageUrl?: string;
  active: boolean;
};
export type Line = {
  id: string;
  unit: "bag" | "kg";
  qty: number;
  rate: number;
  standard: number;
  exact?: number;
};
export type Item = Line & {
  code: string;
  gu: string;
  weight?: number;
  amount: number;
};
export type Payment = {
  cash: number;
  online: number;
  onlineMethod?: "paytm" | "hdfc";
  name: string;
};
export type RequestBill = Payment & {
  op: string;
  lines: Line[];
  date?: string;
  docType?: "standard" | "loose";
  customerMobile?: string;
  customerName?: string;
};
export type Bill = Payment & {
  op: string;
  no: number;
  date: string;
  staff: string;
  staffId: string;
  total: number;
  items: Item[];
  customerMobile?: string;
  customerName?: string;
  status?: "posted" | "cancelled";
};
export type DebtReceipt = {
  id: string;
  fy: string;
  no: number;
  date: string;
  amount: number;
  note: string | null;
  status: string;
  customerName: string;
  customerMobile: string | null;
  receivedBy: string;
  method: "cash" | "paytm" | "hdfc";
  methodName: string;
};
export type BusinessProfile = {
  name: string;
  nameGu: string;
  tagline: string;
  taglineGu: string;
  phone: string;
  marginPct: number;
  logoUrl?: string;
};
export const money = (p: number) =>
  "₹" + (p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const day = (date = new Date()) =>
  new Date(date.getTime() + 19800000).toISOString().slice(0, 10);
export const stamp = (date: string) =>
  new Date(date).toLocaleString("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export function parseDecimal(value: string, digits = 2) {
  const clean = value
    .trim()
    .replace(/[૦-૯]/g, (c) => String(c.charCodeAt(0) - 0xae6));
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(clean)) return NaN;
  const [whole, part = ""] = clean.split(".");
  if (part.length > digits) return NaN;
  const n = Number(whole + part.padEnd(digits, "0"));
  return Number.isSafeInteger(n) ? n : NaN;
}
// Each quantity uses thousandths of a unit. Rates and totals use paise.
export function amount(l: Line) {
  if (l.unit === "kg" && l.exact !== undefined) return l.exact;
  return Number((BigInt(l.rate) * BigInt(l.qty) + 500n) / 1000n);
}
export const validName = (s: string) =>
  /[\u0a85-\u0ab9]/.test(s) &&
  /^[\u0a80-\u0aff .’'-]+$/u.test(s) &&
  s.length <= 90;
export type ProductSummaryRow = {
  key: string;
  id: string;
  code: string;
  gu: string;
  weight?: number;
  unit: "bag" | "kg";
  rate: number;
  qty: number;
  total: number;
  bills: number;
};
export type BillEdit = {
  id: number;
  billNo: number;
  editedBy: string;
  editedAt: string;
  oldTotal: number;
  newTotal: number;
  oldItems: Item[];
  newItems: Item[];
  oldCash: number;
  newCash: number;
  oldOnline: number;
  newOnline: number;
  oldName: string;
  newName: string;
};
export type ReportType = "bills" | "summary" | "online" | "cash" | "loose";
export type SalesPage = {
  rows: Bill[];
  totalCount: number;
  totalBills: number;
  totalCash: number;
  totalOnline: number;
  totalAmount: number;
  totalBags: number;
  totalKg: number;
  summaryRows: ProductSummaryRow[];
  onlineCount: number;
  onlineTotal: number;
  cashCount: number;
  cashTotal: number;
  looseCount: number;
  looseTotal: number;
};
export function summarizeProducts(bills: Bill[]): ProductSummaryRow[] {
  const map = new Map<string, ProductSummaryRow & { billSet: Set<number> }>();
  for (const b of bills) {
    for (const i of b.items) {
      if (i.unit !== "bag") continue;
      const key = `${i.id}|${i.unit}|${i.rate}`;
      let row = map.get(key);
      if (!row) {
        row = {
          key,
          id: i.id,
          code: i.code,
          gu: i.gu,
          weight: i.weight,
          unit: i.unit,
          rate: i.rate,
          qty: 0,
          total: 0,
          bills: 0,
          billSet: new Set<number>(),
        };
        map.set(key, row);
      }
      row.qty += i.qty;
      row.total += i.amount;
      row.billSet.add(b.no);
    }
  }
  return [...map.values()]
    .map(({ billSet, ...r }) => ({ ...r, bills: billSet.size }))
    .sort(
      (a, b) =>
        a.code.localeCompare(b.code) ||
        a.unit.localeCompare(b.unit) ||
        b.rate - a.rate,
    );
}
export const sample = [
  ["અમૂલ દાણ", 1450, 30],
  ["કપાસિયા ખોળ", 1800, 38],
  ["ઘઉંનું ભૂસું", 1000, 25],
  ["મકાઈ", 1250, 27],
  ["અમૂલ દાણ પ્રીમિયમ", 1600, 34],
  ["અમૂલ દાણ ગોલ્ડ", 1700, 36],
  ["મગફળી ખોળ", 1900, 40],
  ["સોયાબીન ખોળ", 2000, 42],
  ["મકાઈ ભૂકો", 1300, 28],
  ["ચણા ચૂરી", 1350, 29],
  ["બાજરી", 1400, 30],
  ["કપાસિયા બીજ", 1500, 32],
] as const;
