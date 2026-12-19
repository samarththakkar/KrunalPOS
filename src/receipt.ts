import { type Bill, money } from "./model";
export type Row = {
  l: string;
  r?: string;
  style?: "center" | "bold" | "rule" | "title";
};
export function receiptRows(b?: Bill): Row[] {
  const rule: Row = { l: "", style: "rule" };
  const header: Row[] = [
    { l: "કૃણાલ સેલ્સ એજન્સી", style: "title" },
    rule,
  ];
  if (!b)
    return [
      ...header,
      { l: "પ્રિન્ટર પરીક્ષણ", style: "title" },
      { l: "કપાસિયા ખોળ · ઘઉંનું ભૂસું" },
      { l: "૧૨૩૪૫૬૭૮૯૦", r: "₹1,234.50" },
      { l: "રમેશભાઈ પટેલ" },
      rule,
      { l: "TEST • વેચાણ નથી", style: "center" },
    ];
  const date = new Date(b.date).toLocaleString("en-GB", {
    timeZone: "Asia/Kolkata",
    dateStyle: "short",
    timeStyle: "short",
  });
  const rows: Row[] = [
    ...header,
    { l: "બિલ #" + b.no, r: date },
  ];
  if (b.online && b.name) rows.push({ l: "નામ · " + b.name, style: "bold" });
  rows.push(rule);
  for (const i of b.items) {
    const wt =
      i.unit === "bag" && i.weight ? ` (${i.weight / 1000} કિલો)` : "";
    rows.push(
      { l: i.gu + wt, style: "bold" },
      {
        l:
          i.qty / 1000 +
          " " +
          (i.unit === "bag" ? "થેલી" : "કિલો") +
          " × " +
          money(i.rate),
        r: money(i.amount),
      },
    );
  }
  const bags =
    b.items.filter((i) => i.unit === "bag").reduce((n, i) => n + i.qty, 0) /
    1000;
  const kgs =
    b.items.filter((i) => i.unit === "kg").reduce((n, i) => n + i.qty, 0) /
    1000;
  const qtyParts = [
    bags > 0 ? `${bags} થેલી` : "",
    kgs > 0 ? `${kgs} કિલો` : "",
  ].filter(Boolean);
  rows.push(
    rule,
    ...(qtyParts.length
      ? [{ l: `કુલ વસ્તુ (${b.items.length})`, r: qtyParts.join(" · ") }]
      : []),
    { l: "કુલ રકમ", r: money(b.total), style: "bold" },
  );
  if (b.cash > 0 && b.online > 0)
    rows.push(
      rule,
      { l: "રોકડ", r: money(b.cash) },
      { l: "ઓનલાઇન", r: money(b.online) },
    );
  return [
    ...rows,
    rule,
    { l: "આભાર", style: "center" },
  ];
}
export async function raster(b: Bill | undefined, width: number) {
  const font = '"KSA Gujarati", "Inter", sans-serif';
  await Promise.all(
    [400, 700].map((n) =>
      document.fonts.load(n + ' 24px "KSA Gujarati"', "કૃણાલ").then((f) => {
        if (!f.length) throw Error("FONT");
      }),
    ),
  );
  await document.fonts.ready;
  const c = document.createElement("canvas");
  c.width = width;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw Error("FONT");
  const tasks: ((y: number) => void)[] = [],
    positions: number[] = [];
  const base = width === 384 ? 21 : 25;
  let height = 12;
  function push(size: number, fn: (y: number) => void) {
    positions.push(height);
    tasks.push(fn);
    height += size;
  }
  const segmenter =
    typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter("gu", { granularity: "grapheme" })
      : null;
  for (const { l, r, style } of receiptRows(b)) {
    if (style === "rule") {
      push(20, (y) => ctx.fillRect(10, y + 9, width - 20, 2));
      continue;
    }
    const h = base + (style === "title" ? 6 : 0);
    const face =
      (style === "title" || style === "bold" ? "700 " : "400 ") +
      h +
      "px " +
      font;
    ctx.font = face;
    const available = width - 24;
    const center = style === "center" || style === "title";
    const chunks: string[] = [];
    let s = "";
    for (const ch of segmenter
      ? [...segmenter.segment(l)].map((v) => v.segment)
      : Array.from(l)) {
      if (ctx.measureText(s + ch).width > available && s) {
        chunks.push(s);
        s = "";
      }
      s += ch;
    }
    chunks.push(s);
    if (
      r &&
      ctx.measureText(s).width + ctx.measureText(r).width + 16 > available
    )
      chunks.push("");
    chunks.forEach((text, i) =>
      push(Math.ceil(h * 1.6), (y) => {
        ctx.font = face;
        ctx.textAlign = center ? "center" : "left";
        ctx.fillText(text, center ? width / 2 : 12, y + h * 1.13, available);
        if (r && i === chunks.length - 1) {
          ctx.textAlign = "right";
          ctx.fillText(r, width - 12, y + h * 1.13, available);
        }
      }),
    );
  }
  if (height > 15000) throw Error("SIZE");
  c.height = height;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "black";
  tasks.forEach((f, i) => f(positions[i]));
  const image = ctx.getImageData(0, 0, width, height).data,
    bits = new Uint8Array((width * height) / 8);
  for (let i = 0; i < width * height; i++)
    if (image[i * 4] < 164) bits[i >> 3] |= 128 >> (i % 8);
  return bits;
}
export function base64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
