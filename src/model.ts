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
  en: string;
  gu: string;
  brand: string;
  category: string;
  miracle: string;
  hsn: string;
  weight: number;
  bag: number;
  kg: number;
  active: boolean;
  version: number;
};
export type Line = {
  id: string;
  unit: "bag" | "kg";
  qty: number;
  rate: number;
  version: number;
};
export type Item = Line & {
  code: string;
  en: string;
  gu: string;
  weight: number;
  standard: number;
  amount: number;
  miracle: string;
  hsn: string;
};
export type Payment = { cash: number; online: number; name: string };
export type RequestBill = Payment & { op: string; lines: Line[] };
export type Bill = Payment & {
  op: string;
  no: number;
  date: string;
  staff: string;
  staffId: string;
  total: number;
  items: Item[];
};
export type Change = { date: string; staff: string; bag: number; kg: number };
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
  return Number((BigInt(l.rate) * BigInt(l.qty) + 500n) / 1000n);
}
export const validName = (s: string) =>
  /[\u0a85-\u0ab9]/.test(s) &&
  /^[\u0a80-\u0aff .’'-]+$/u.test(s) &&
  s.length <= 90;
export const sample = [
  ["Amul Dan", "અમૂલ દાણ", 1450, 30],
  ["Kapasiya Khol Cotton", "કપાસિયા ખોળ", 1800, 38],
  ["Ghau Bhusu Wheat bran", "ઘઉંનું ભૂસું", 1000, 25],
  ["Makai Maize", "મકાઈ", 1250, 27],
  ["Amul Dan Premium", "અમૂલ દાણ પ્રીમિયમ", 1600, 34],
  ["Amul Dan Gold", "અમૂલ દાણ ગોલ્ડ", 1700, 36],
  ["Magfali Khol", "મગફળી ખોળ", 1900, 40],
  ["Soyabean Khol", "સોયાબીન ખોળ", 2000, 42],
  ["Makai Bhuko", "મકાઈ ભૂકો", 1300, 28],
  ["Chana Churi", "ચણા ચૂરી", 1350, 29],
  ["Bajri", "બાજરી", 1400, 30],
  ["Kapasiya Bij", "કપાસિયા બીજ", 1500, 32],
] as const;
