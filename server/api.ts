import express, { type ErrorRequestHandler, type Request } from "express";
import { rateLimit } from "express-rate-limit";
import {
  randomBytes,
  createHmac,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import type { DB, Query } from "./db";
import {
  type User,
  type Product,
  type Bill,
  type RequestBill,
  sample,
  amount,
  validName,
  summarizeProducts,
} from "../src/model";
import { bridge } from "./bridge";
import { exportSales } from "./export";
const derive = promisify(scrypt);
const sessionSecret = process.env.SESSION_SECRET
  ? Buffer.from(process.env.SESSION_SECRET)
  : randomBytes(32);
function signSession(uid: string, sid: string) {
  const exp = Date.now() + 12 * 3600 * 1000;
  const payload = `${uid}.${sid}.${exp}`;
  const sig = createHmac("sha256", sessionSecret).update(payload).digest("hex");
  return `${payload}.${sig}`;
}
function verifySession(raw: string) {
  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  const [uid, sid, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!uid || !sid || !Number.isFinite(exp) || exp <= Date.now()) return null;
  const expected = createHmac("sha256", sessionSecret)
    .update(`${uid}.${sid}.${expStr}`)
    .digest("hex");
  if (
    sig.length !== expected.length ||
    !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  )
    return null;
  return { uid, sid };
}
async function hash(p: string, salt = randomBytes(16).toString("hex")) {
  return salt + ":" + ((await derive(p, salt, 64)) as Buffer).toString("hex");
}
export class Fail extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const str = z.string().trim().min(1).max(90),
  optional = z.string().trim().max(80).default("");
const mobile = z
  .string()
  .trim()
  .transform((s) =>
    s.replace(/[\s-]+/g, "").replace(/^(?:\+91|91)(?=\d{10}$)/, ""),
  )
  .refine((s) => /^\d{10}$/.test(s), "MOBILE");
const role = z.enum(["owner", "cashier"]);
const credentials = z.object({
  mobile,
  password: z.string().min(8).max(120),
});
const account = credentials.extend({ name: str });
const positive = z.number().int().positive().max(100000000);
const product = z.object({
  code: z
    .string()
    .trim()
    .max(90)
    .transform((s) => s.toUpperCase())
    .optional()
    .default(""),
  gu: str,
  weight: positive.optional().default(50000),
  bag: positive,
  kg: z.number().int().nonnegative().max(100000000),
  active: z.boolean(),
});
const userId = z.string().regex(/^usr_[a-z0-9]+$/);
const productId = z.string().regex(/^prd_[a-z0-9]+$/);
const opId = z.string().regex(/^op_[a-z0-9]{6,32}$/);
const line = z.object({
  id: productId,
  qty: positive,
  unit: z.enum(["bag", "kg"]),
  rate: positive,
  standard: positive,
  exact: positive.optional(),
});
const lines = z.array(line).min(1).max(80);
const value = z.number().int().nonnegative().max(100000000000);
const order = z.object({
  op: opId,
  lines,
  cash: value,
  online: value,
  name: z.string().trim().max(90),
  date: z.iso.date().optional(),
});
const fields = "id,mobile,name,role,active";
const cols =
  'no,op,uid as "staffId",staff,date,items,total::float8,cash::float8,online::float8,name';
const token = (req: Request) =>
  req.get("authorization")?.replace(/^Bearer /, "") ||
  req.headers.cookie?.match(/(?:^|; )ksa=([^;]+)/)?.[1] ||
  "";
async function write(
  q: Query,
  id: string | undefined,
  p: z.infer<typeof product>,
) {
  let code = p.code;
  if (!id && !code) {
    const [{ n }] = await q<{ n: number }>(
      "select coalesce(max(code::int), 0) + 1 as n from products where code ~ '^[0-9]+$'",
    );
    code = String(n).padStart(3, "0");
  }
  const vals = [code, p.gu, p.weight, p.bag, p.kg, p.active];
  const [row] = await q<Product>(
    id
      ? "update products set code=coalesce(nullif($2,''),code),gu=$3,weight=$4,bag=$5,kg=$6,active=$7 where id=$1 returning *"
      : "insert into products(code,gu,weight,bag,kg,active) values($1,$2,$3,$4,$5,$6) returning *",
    id ? [id, ...vals] : vals,
  );
  if (!row) throw new Fail(404, "MISSING");
  return row;
}
async function quote(q: Query, ls: RequestBill["lines"]) {
  const rows = await q<Product>(
    "select * from products where id=any($1::text[]) and active order by id for share",
    [ls.map((l) => l.id)],
  );
  const seen = new Set<string>();
  const items = ls.map((l) => {
    const p = rows.find((p) => p.id === l.id);
    if (!p || (l.standard !== undefined && p[l.unit] !== l.standard))
      throw new Fail(409, "STALE");
    if (
      seen.has(l.id + l.unit) ||
      (l.unit === "bag" && l.qty % 1000) ||
      (l.unit === "kg" && p.kg < 1)
    )
      throw new Fail(400, "QUANTITY");
    seen.add(l.id + l.unit);
    const { code, gu, weight } = p;
    if (l.exact !== undefined) {
      if (l.unit !== "kg") throw new Fail(400, "AMOUNT");
      const raw = Number((BigInt(l.rate) * BigInt(l.qty) + 500n) / 1000n);
      const tol = Math.max(5, Math.ceil(l.rate / 1000) + 2);
      if (Math.abs(l.exact - raw) > tol) throw new Fail(400, "AMOUNT");
    }
    const lineAmount = amount(l);
    if (lineAmount < 1) throw new Fail(400, "AMOUNT");
    return {
      ...l,
      code,
      gu,
      weight,
      standard: p[l.unit],
      amount: lineAmount,
    };
  });
  const total = items.reduce((n, i) => n + i.amount, 0);
  if (total > 100000000000) throw new Fail(400, "AMOUNT");
  return { items, total };
}
export function appFor(db: DB, onChange?: (event: string) => void) {
  const notify = (event: string) => {
    try {
      onChange?.(event);
    } catch {}
  };
  const app = express(),
    api = express.Router();
  app.disable("x-powered-by");
  if (process.env.SECURE_COOKIE === "true" || process.env.RENDER === "true")
    app.set("trust proxy", 1);
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy":
        "default-src 'self'; connect-src 'self' ws: wss: https:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    });
    next();
  });
  app.get("/health", (_, res) => res.status(200).json({ ok: true }));
  app.use("/api", api);
  api.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    const origin = req.get("origin");
    if (
      origin &&
      ["capacitor://localhost", "https://localhost"].includes(origin)
    ) {
      res.set({
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "Content-Type,Authorization,X-KSA",
        "Access-Control-Allow-Methods": "POST,GET,PATCH,OPTIONS",
        Vary: "Origin",
      });
      if (req.method === "OPTIONS") return res.sendStatus(204);
    }
    if (!req.get("X-KSA")) return res.status(403).json({ error: "FORBIDDEN" });
    next();
  });
  api.use(express.json({ limit: "2mb" }));
  const limit = rateLimit({
    windowMs: 60000,
    limit: 20,
    message: { error: "LIMIT" },
  });
  const local = (r: Request) =>
    ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
      r.socket.remoteAddress || "",
    ) && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(r.get("host") || "");
  api.get("/status", async (req, res) => {
    const setup =
      local(req) && !(await db.query("select id from users limit 1")).length;
    let user: User | null = null;
    if (!setup) {
      const parsed = verifySession(token(req));
      const [row] = parsed
        ? await db.query(
            "select " + fields + ",session_id from users where id=$1 and active",
            [parsed.uid],
          )
        : [];
      if (row && row.session_id && row.session_id === parsed?.sid) {
        delete row.session_id;
        user = row as User;
      }
    }
    res.json({ setup, user });
  });
  api.post("/setup", limit, async (req, res) => {
    if (!local(req) || (await db.query("select id from users limit 1")).length)
      throw new Fail(403, "FORBIDDEN");
    const p = account.extend({ demo: z.boolean() }).parse(req.body);
    const password = await hash(p.password);
    await db.tx(async (q) => {
      await q(
        "insert into users(name,mobile,password,role) values($1,$2,$3,'owner')",
        [p.name, p.mobile, password],
      );
      if (p.demo)
        for (const [i, [gu, b, k]] of sample.entries())
          await write(
            q,
            undefined,
            product.parse({
              code: String(i + 1).padStart(3, "0"),
              gu,
              weight: i === 2 ? 40000 : 50000,
              bag: b * 100,
              kg: k * 100,
              active: true,
            }),
          );
    });
    res.json({ ok: true });
  });
  api.post("/login", limit, async (req, res) => {
    const { mobile: num, password } = z
      .object({ mobile, password: z.string().min(1).max(120) })
      .parse(req.body);
    const [row] = await db.query(
      "select " + fields + ",password from users where mobile=$1 and active",
      [num],
    );
    const key = await hash(password, row?.password.split(":")[0]);
    if (!row || !timingSafeEqual(Buffer.from(row.password), Buffer.from(key)))
      throw new Fail(401, "LOGIN");
    const sid = randomBytes(12).toString("hex");
    await db.query("update users set session_id=$2 where id=$1", [row.id, sid]);
    const secret = signSession(row.id, sid);
    delete row.password;
    if (req.get("X-KSA") === "native") res.json({ user: row, token: secret });
    else {
      res.cookie("ksa", secret, {
        httpOnly: true,
        secure: process.env.SECURE_COOKIE === "true" || req.secure,
        sameSite: "strict",
        maxAge: 43200000,
      });
      res.json({ user: row });
    }
  });
  api.use(async (req, res, next) => {
    const parsed = verifySession(token(req));
    const [row] = parsed
      ? await db.query(
          "select " + fields + ",session_id from users where id=$1 and active",
          [parsed.uid],
        )
      : [];
    if (!row || !row.session_id || row.session_id !== parsed?.sid)
      throw new Fail(401, "SESSION");
    delete row.session_id;
    res.locals.user = row;
    res.locals.local = local(req);
    next();
  });
  api.get("/me", (_, r) => r.json(r.locals.user));
  const guCache = new Map<string, string[]>();
  api.get("/transliterate", async (req, res) => {
    const raw = String(req.query.text || "").trim().slice(0, 60);
    if (!raw || !/[a-z]/i.test(raw)) return res.json({ suggestions: [] });
    const key = raw.toLowerCase();
    const hit = guCache.get(key);
    if (hit) return res.json({ suggestions: hit });
    try {
      const url =
        "https://inputtools.google.com/request?text=" +
        encodeURIComponent(raw) +
        "&itc=gu-t-i0-und&num=5&cp=0&cs=1&ie=utf-8&oe=utf-8&app=demopage";
      const r = await fetch(url, { signal: AbortSignal.timeout(2500) });
      if (!r.ok) return res.json({ suggestions: [] });
      const data = (await r.json()) as any;
      const list: string[] =
        data?.[0] === "SUCCESS" && Array.isArray(data?.[1]?.[0]?.[1])
          ? data[1][0][1].filter((x: unknown): x is string => typeof x === "string")
          : [];
      if (list.length) {
        if (guCache.size >= 500) {
          const oldest = guCache.keys().next().value;
          if (oldest) guCache.delete(oldest);
        }
        guCache.set(key, list);
      }
      res.json({ suggestions: list });
    } catch {
      res.json({ suggestions: [] });
    }
  });
  api.post("/logout", async (_req, res) => {
    await db.query("update users set session_id=null where id=$1", [
      res.locals.user.id,
    ]);
    res.clearCookie("ksa").json({ ok: true });
  });
  api.get("/products", async (_, r) =>
    r.json(
      await db.query(
        r.locals.user.role === "owner"
          ? "select * from products order by code"
          : "select * from products where active order by code",
      ),
    ),
  );
  api.post("/quote", async (req, res) =>
    res.json(await db.tx((q) => quote(q, lines.parse(req.body.lines)))),
  );
  api.post("/bills", async (req, res) => {
    const b = order.parse(req.body),
      u: User = res.locals.user;
    const saved = await db.tx(async (q) => {
      // Serialize check and insert for concurrent retries, including after a lost HTTP response.
      await q("select id from users where id=$1 and active for update", [u.id]);
      const [prev] = await q<Bill>(
        "select " + cols + " from bills where op=$1",
        [b.op],
      );
      if (prev) {
        if (
          prev.staffId !== u.id ||
          prev.cash !== b.cash ||
          prev.online !== b.online ||
          prev.name !== b.name ||
          prev.items.length !== b.lines.length ||
          b.lines.some((l, i) =>
            Object.entries(l).some(
              ([k, v]) => prev.items[i][k as keyof typeof l] !== v,
            ),
          )
        )
          throw new Fail(409, "REUSED");
        return prev;
      }
      const { items, total } = await quote(q, b.lines);
      if (
        b.cash + b.online !== total ||
        (b.online ? !validName(b.name) : !!b.name)
      )
        throw new Fail(400, "PAYMENT");
      let billTimestamp: string | null = null;
      if (b.date) {
        if (u.role !== "owner") throw new Fail(403, "FORBIDDEN");
        const today = new Date().toLocaleDateString("en-CA", {
          timeZone: "Asia/Kolkata",
        });
        if (b.date > today) throw new Fail(400, "INVALID");
        if (b.date < today) billTimestamp = `${b.date}T12:00:00+05:30`;
      }
      const [bill] = await q(
        "insert into bills(op,uid,staff,items,total,cash,online,name,date) values($1,$2,$3,$4,$5,$6,$7,$8,coalesce($9::timestamptz,now())) returning " +
          cols,
        [
          b.op,
          u.id,
          u.name,
          JSON.stringify(items),
          total,
          b.cash,
          b.online,
          b.name,
          billTimestamp,
        ],
      );
      return bill;
    });
    notify("bills");
    res.json(saved);
  });
  api.patch("/bills/:no", async (req, res) => {
    const billNo = z.coerce.number().int().positive().parse(req.params.no);
    const b = z
      .object({
        lines,
        cash: value,
        online: value,
        name: z.string().trim().max(90),
      })
      .parse(req.body);
    const u: User = res.locals.user;
    const updated = await db.tx(async (q) => {
      const [existing] = await q<Bill>(
        "select " + cols + " from bills where no=$1 for update",
        [billNo],
      );
      if (!existing) throw new Fail(404, "MISSING");
      if (u.role !== "owner" && existing.staffId !== u.id)
        throw new Fail(403, "FORBIDDEN");
      const { items, total } = await quote(q, b.lines);
      if (
        b.cash + b.online !== total ||
        (b.online ? !validName(b.name) : !!b.name)
      )
        throw new Fail(400, "PAYMENT");
      const [row] = await q<Bill>(
        "update bills set items=$2,total=$3,cash=$4,online=$5,name=$6 where no=$1 returning " +
          cols,
        [billNo, JSON.stringify(items), total, b.cash, b.online, b.name],
      );
      await q(
        `insert into bill_edits(
          bill_no, edited_by, old_total, new_total, old_items, new_items,
          old_cash, new_cash, old_online, new_online, old_name, new_name
        ) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          billNo,
          u.name,
          existing.total,
          total,
          JSON.stringify(existing.items),
          JSON.stringify(items),
          existing.cash,
          b.cash,
          existing.online,
          b.online,
          existing.name,
          b.name,
        ],
      );
      return row;
    });
    notify("bills");
    res.json(updated);
  });
  api.get("/bills/:no/history", async (req, res) => {
    const billNo = z.coerce.number().int().positive().parse(req.params.no);
    const u: User = res.locals.user;
    const [existing] = await db.query<{ staffId: string }>(
      'select uid as "staffId" from bills where no=$1',
      [billNo],
    );
    if (!existing) throw new Fail(404, "MISSING");
    if (u.role !== "owner" && existing.staffId !== u.id)
      throw new Fail(403, "FORBIDDEN");
    const history = await db.query(
      `select id, bill_no as "billNo", edited_by as "editedBy", edited_at as "editedAt",
        old_total::float8 as "oldTotal", new_total::float8 as "newTotal",
        old_items as "oldItems", new_items as "newItems",
        old_cash::float8 as "oldCash", new_cash::float8 as "newCash",
        old_online::float8 as "oldOnline", new_online::float8 as "newOnline",
        old_name as "oldName", new_name as "newName"
      from bill_edits where bill_no=$1 order by edited_at desc, id desc`,
      [billNo],
    );
    res.json(history);
  });
  api.get("/last", async (_, r) => {
    r.json(
      (
        await db.query(
          "select " +
            cols +
            " from bills where uid=$1 order by no desc limit 1",
          [r.locals.user.id],
        )
      )[0] || null,
    );
  });
  api.get("/my-bills", async (_, r) => {
    r.json(
      await db.query(
        "select " +
          cols +
          " from bills where uid=$1 order by date desc, no desc limit 50",
        [r.locals.user.id],
      ),
    );
  });
  api.use("/printer", bridge());
  api.use((_, res, next) => {
    if (res.locals.user.role !== "owner") throw new Fail(403, "FORBIDDEN");
    next();
  });
  api.get("/users", async (_, r) =>
    r.json(await db.query("select " + fields + " from users order by name")),
  );
  api.post("/users", async (req, res) => {
    const a = account.extend({ role: role.default("cashier") }).parse(req.body);
    const created = (
      await db.query(
        "insert into users(name,mobile,password,role) values($1,$2,$3,$4) returning " +
          fields,
        [a.name, a.mobile, await hash(a.password), a.role],
      )
    )[0];
    notify("users");
    res.json(created);
  });
  api.patch("/users/:id", async (req, res) => {
    const id = userId.parse(req.params.id);
    const data = z
      .object({
        active: z.boolean(),
        name: str,
        mobile: mobile.optional(),
        role: role.optional(),
        password: credentials.shape.password.optional(),
      })
      .parse(req.body);
    const pw = data.password ? await hash(data.password) : null;
    await db.tx(async (q) => {
      const [existing] = await q<{ role: "owner" | "cashier"; active: boolean }>(
        "select role,active from users where id=$1 for update",
        [id],
      );
      if (!existing) throw new Fail(404, "MISSING");
      const nextRole = data.role ?? existing.role;
      if (
        id === res.locals.user.id &&
        (!data.active || nextRole !== "owner")
      )
        throw new Fail(400, "INVALID");
      if (
        existing.role === "owner" &&
        existing.active &&
        (!data.active || nextRole !== "owner")
      ) {
        const [{ c }] = await q<{ c: number }>(
          "select count(*)::int as c from users where role='owner' and active and id<>$1",
          [id],
        );
        if (!c) throw new Fail(400, "INVALID");
      }
      await q(
        "update users set active=$2,name=$3,mobile=coalesce($4,mobile),role=$5,password=coalesce($6,password) where id=$1",
        [id, data.active, data.name, data.mobile ?? null, nextRole, pw],
      );
    });
    notify("users");
    res.json({ ok: true });
  });
  api.post("/products", async (req, res) => {
    const p = product.extend({ id: productId.optional() }).parse(req.body);
    const saved = await db.tx((q) => write(q, p.id, p));
    notify("products");
    res.json(saved);
  });
  api.post("/prices", async (req, res) => {
    const rows = z
      .array(product.extend({ id: productId }))
      .min(1)
      .max(500)
      .parse(req.body);
    await db.tx(async (q) => {
      for (const p of rows.sort((a, b) => a.id.localeCompare(b.id)))
        await write(q, p.id, p);
    });
    notify("products");
    res.json({ ok: true });
  });
  api.get("/sales", async (req, res) => {
    const {
      from,
      to,
      format,
      product: productFilter,
      report,
      pay: payFilter,
      limit: limitParam,
      offset: offsetParam,
      summary,
    } = z
      .object({
        from: z.iso.date(),
        to: z.iso.date(),
        format: z.enum(["xlsx", "csv"]).optional(),
        report: z
          .enum(["bills", "summary", "online", "cash", "loose"])
          .optional()
          .default("bills"),
        pay: z.enum(["all", "cash", "online"]).optional().default("all"),
        product: z.string().trim().max(2000).optional(),
        limit: z.coerce.number().int().min(1).max(200).optional(),
        offset: z.coerce.number().int().min(0).optional(),
        summary: z.enum(["1", "true"]).optional(),
      })
      .parse(req.query);
    if (from > to) throw new Fail(400, "INVALID");
    const selectedIds = productFilter
      ? productFilter
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    for (const id of selectedIds) productId.parse(id);
    const idSet = new Set(selectedIds);
    const startTs = from + "T00:00:00+05:30";
    const endTs = to + "T00:00:00+05:30";

    if (summary && !format && idSet.size === 0) {
      const pageLimit = limitParam ?? 50;
      const pageOffset = offsetParam ?? 0;
      const whereClause =
        report === "online"
          ? "where date >= $1 and date < $2::timestamptz + interval '24 hours' and online > 0"
          : report === "cash"
            ? "where date >= $1 and date < $2::timestamptz + interval '24 hours' and cash > 0 and online = 0"
            : report === "loose"
              ? `where date >= $1 and date < $2::timestamptz + interval '24 hours' and exists (select 1 from jsonb_array_elements(items) it where it->>'unit' = 'kg')`
              : "where date >= $1 and date < $2::timestamptz + interval '24 hours'";
      const [agg] = await db.query<{
        totalCount: number;
        totalCash: number;
        totalOnline: number;
        totalAmount: number;
        onlineCount: number;
        onlineTotal: number;
        cashCount: number;
        cashTotal: number;
      }>(
        `select
          count(*)::int as "totalCount",
          coalesce(sum(cash), 0)::float8 as "totalCash",
          coalesce(sum(online), 0)::float8 as "totalOnline",
          coalesce(sum(total), 0)::float8 as "totalAmount",
          count(*) filter (where online > 0)::int as "onlineCount",
          coalesce(sum(online) filter (where online > 0), 0)::float8 as "onlineTotal",
          count(*) filter (where cash > 0 and online = 0)::int as "cashCount",
          coalesce(sum(cash) filter (where cash > 0 and online = 0), 0)::float8 as "cashTotal"
        from bills where date >= $1 and date < $2::timestamptz + interval '24 hours'`,
        [startTs, endTs],
      );
      const summaryPaySql =
        report === "summary" && payFilter === "cash"
          ? " and b.cash > 0 and b.online = 0"
          : report === "summary" && payFilter === "online"
            ? " and b.online > 0"
            : "";
      const summaryRows = await db.query<{
        id: string;
        code: string;
        gu: string;
        weight: number | null;
        unit: "bag" | "kg";
        rate: number;
        qty: number;
        total: number;
        bills: number;
      }>(
        `select
          (item->>'id') as id,
          (item->>'code') as code,
          (item->>'gu') as gu,
          nullif(item->>'weight', '')::int as weight,
          (item->>'unit') as unit,
          (item->>'rate')::float8 as rate,
          sum((item->>'qty')::bigint)::float8 as qty,
          sum((item->>'amount')::bigint)::float8 as total,
          count(distinct b.no)::int as bills
        from bills b, jsonb_array_elements(b.items) as item
        where b.date >= $1 and b.date < $2::timestamptz + interval '24 hours' and item->>'unit' = 'bag'${summaryPaySql}
        group by item->>'id', item->>'code', item->>'gu', nullif(item->>'weight', '')::int, item->>'unit', (item->>'rate')::float8
        order by (item->>'code') asc, (item->>'unit') asc, (item->>'rate')::float8 desc`,
        [startTs, endTs],
      );
      const totalBags =
        summaryRows.reduce((s, r) => s + r.qty, 0) / 1000;
      const [looseAgg] = await db.query<{
        looseCount: number;
        totalKg: number;
        looseTotal: number;
      }>(
        `select
          count(distinct b.no)::int as "looseCount",
          coalesce(sum((it->>'qty')::bigint), 0)::float8 / 1000 as "totalKg",
          coalesce(sum((it->>'amount')::bigint), 0)::float8 as "looseTotal"
         from bills b, jsonb_array_elements(b.items) as it
         where b.date >= $1 and b.date < $2::timestamptz + interval '24 hours' and it->>'unit' = 'kg'`,
        [startTs, endTs],
      );
      const { looseCount, totalKg, looseTotal } = looseAgg;
      const rows =
        report === "summary"
          ? []
          : await db.query<Bill>(
              `select ${cols} from bills ${whereClause} order by date asc, no asc limit $3 offset $4`,
              [startTs, endTs, pageLimit, pageOffset],
            );
      const totalCount =
        report === "online"
          ? agg.onlineCount
          : report === "cash"
            ? agg.cashCount
            : report === "loose"
              ? looseCount
              : agg.totalCount;
      return res.json({
        rows,
        totalCount,
        totalBills: agg.totalCount,
        totalCash: agg.totalCash,
        totalOnline: agg.totalOnline,
        totalAmount: agg.totalAmount,
        totalBags,
        totalKg,
        onlineCount: agg.onlineCount,
        onlineTotal: agg.onlineTotal,
        cashCount: agg.cashCount,
        cashTotal: agg.cashTotal,
        looseCount,
        looseTotal,
        summaryRows: summaryRows.map((r) => ({
          ...r,
          weight: r.weight ?? undefined,
          key: `${r.id}|${r.unit}|${r.rate}`,
        })),
      });
    }

    const rawBills = await db.query<Bill>(
      "select " +
        cols +
        " from bills where date >= $1 and date < $2::timestamptz + interval '24 hours' order by date asc, no asc",
      [startTs, endTs],
    );
    const payFilteredBills =
      payFilter === "cash"
        ? rawBills.filter((b) => b.cash > 0 && b.online === 0)
        : payFilter === "online"
          ? rawBills.filter((b) => b.online > 0)
          : rawBills;
    const bills = idSet.size
      ? payFilteredBills
          .map((b) => {
            const items = b.items.filter((i) => idSet.has(i.id));
            return items.length
              ? {
                  ...b,
                  items,
                  total: items.reduce((s, i) => s + i.amount, 0),
                }
              : null;
          })
          .filter((b): b is Bill => Boolean(b))
      : payFilteredBills;
    if (format) {
      await exportSales(bills, res, format, report);
      return;
    }
    if (summary) {
      const pageLimit = limitParam ?? 50;
      const pageOffset = offsetParam ?? 0;
      const totalCash = bills.reduce((s, b) => s + b.cash, 0);
      const totalOnline = bills.reduce((s, b) => s + b.online, 0);
      const totalAmount = bills.reduce((s, b) => s + b.total, 0);
      const allItems = bills.flatMap((b) => b.items);
      const totalBags =
        allItems.filter((i) => i.unit === "bag").reduce((s, i) => s + i.qty, 0) /
        1000;
      const looseItems = allItems.filter((i) => i.unit === "kg");
      const totalKg = looseItems.reduce((s, i) => s + i.qty, 0) / 1000;
      const looseTotal = looseItems.reduce((s, i) => s + i.amount, 0);
      const onlineBills = bills.filter((b) => b.online > 0);
      const cashBills = bills.filter((b) => b.cash > 0);
      const looseBills = bills.filter((b) => b.items.some((i) => i.unit === "kg"));
      const filteredRows =
        report === "online"
          ? onlineBills
          : report === "cash"
            ? cashBills
            : report === "loose"
              ? looseBills
              : bills;
      return res.json({
        rows:
          report === "summary"
            ? []
            : filteredRows.slice(pageOffset, pageOffset + pageLimit),
        totalCount: filteredRows.length,
        totalBills: bills.length,
        totalCash,
        totalOnline,
        totalAmount,
        totalBags,
        totalKg,
        onlineCount: onlineBills.length,
        onlineTotal: onlineBills.reduce((s, b) => s + b.online, 0),
        cashCount: cashBills.length,
        cashTotal: cashBills.reduce((s, b) => s + b.cash, 0),
        looseCount: looseBills.length,
        looseTotal,
        summaryRows: summarizeProducts(bills),
      });
    }
    res.json(bills);
  });
  api.use((_, res) => res.status(404).json({ error: "MISSING" }));
  app.use((req, res, next) => {
    if (req.path === "/version.json") {
      const origin = req.get("origin");
      if (origin && ["capacitor://localhost", "https://localhost"].includes(origin)) {
        res.set({
          "Access-Control-Allow-Origin": origin,
          "Cache-Control": "no-store",
          Vary: "Origin",
        });
      }
    } else if (req.path === "/KrunalPOS.apk") {
      res.set({
        "Content-Type": "application/vnd.android.package-archive",
        "Content-Disposition": 'attachment; filename="KrunalPOS.apk"',
        "Cache-Control": "no-store",
      });
    }
    next();
  });
  app.use(express.static("dist"));
  const errors: ErrorRequestHandler = (e, _, res, _next) => {
    if (e instanceof Fail) res.status(e.status).json({ error: e.message });
    else if (e instanceof z.ZodError || e.type === "entity.parse.failed")
      res.status(400).json({ error: "INVALID" });
    else if (e.code === "23505") res.status(409).json({ error: "DUPLICATE" });
    else {
      console.error("Server error", e.code || e.name);
      res.status(500).json({ error: "SERVER" });
    }
  };
  app.use(errors);
  return app;
}
