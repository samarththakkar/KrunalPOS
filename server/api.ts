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
import {
  type Ctx,
  getCtx,
  hashToken,
  listProducts,
  logAudit,
  mapUsers,
  nextDocNo,
  pidIn,
  saveProduct,
  selectBills,
  uidIn,
  uidOut,
} from "./repo";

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

const str = z.string().trim().min(1).max(90);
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
  imageUrl: z.string().trim().max(200000).optional(),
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
  onlineMethod: z.enum(["paytm", "hdfc"]).optional().default("paytm"),
  name: z.string().trim().max(90).optional().default(""),
  date: z.iso.date().optional(),
  docType: z.enum(["standard", "loose"]).optional().default("standard"),
  customerMobile: z.string().trim().max(20).optional(),
  customerName: z.string().trim().max(90).optional(),
});

const token = (req: Request) =>
  req.get("authorization")?.replace(/^Bearer /, "") ||
  req.headers.cookie?.match(/(?:^|; )ksa=([^;]+)/)?.[1] ||
  "";

async function quote(q: Query, ctx: Ctx, ls: RequestBill["lines"]) {
  const dbIds = ls.map((l) => pidIn(l.id));
  const rows = await listProducts(q, ctx, true);
  const byId = new Map(rows.filter((r) => dbIds.includes(pidIn(r.id))).map((r) => [r.id, r]));
  const seen = new Set<string>();
  const items = ls.map((l) => {
    const p = byId.get(l.id);
    if (!p || (l.standard !== undefined && p[l.unit] !== l.standard))
      throw new Fail(409, "STALE");
    if (
      seen.has(l.id + l.unit) ||
      (l.unit === "bag" && l.qty % 1000) ||
      (l.unit === "kg" && p.kg < 1)
    )
      throw new Fail(400, "QUANTITY");
    seen.add(l.id + l.unit);
    if (l.exact !== undefined) {
      if (l.unit !== "kg") throw new Fail(400, "AMOUNT");
      const raw = Number((BigInt(l.rate) * BigInt(l.qty) + 500n) / 1000n);
      const tol = Math.max(5, Math.ceil(l.rate / 1000) + 2);
      if (Math.abs(l.exact - raw) > tol) throw new Fail(400, "AMOUNT");
    }
    const lineAmount = amount(l);
    if (lineAmount < 1) throw new Fail(400, "AMOUNT");
    const { code, gu, weight } = p;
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

async function resolveSessionUser(
  q: Query,
  ctx: Ctx,
  rawToken: string,
): Promise<User | null> {
  const parsed = verifySession(rawToken);
  if (!parsed) return null;
  const dbUid = uidIn(parsed.uid);
  if (!/^\d+$/.test(dbUid)) return null;
  const sHash = hashToken(parsed.sid);
  const [row] = await q<{
    id: string;
    mobile: string;
    name: string;
    role: "owner" | "cashier";
  }>(
    `SELECT u.id, u.mobile, u.name,
            CASE WHEN ub.role = 'owner' THEN 'owner' ELSE 'cashier' END as role
     FROM pos.user_sessions s
     JOIN pos.users u ON u.id = s.user_id AND u.is_active
     JOIN pos.user_branches ub ON ub.user_id = u.id AND ub.tenant_id = $2 AND ub.branch_id = $3 AND ub.is_active
     WHERE s.token_hash = $1 AND s.user_id = $4 AND s.revoked_at IS NULL AND s.expires_at > now()`,
    [sHash, ctx.tenantId, ctx.branchId, dbUid],
  );
  if (!row) return null;
  return {
    id: uidOut(row.id),
    mobile: row.mobile,
    name: row.name,
    role: row.role,
    active: true,
  };
}

async function upsertCustomer(
  q: Query,
  ctx: Ctx,
  rawMobile?: string,
  rawName?: string,
): Promise<string | null> {
  const cleanMob = rawMobile
    ? rawMobile.replace(/[\s-]+/g, "").replace(/^(?:\+91|91)(?=\d{10}$)/, "")
    : "";
  const cleanName = (rawName || "").trim();
  if (!cleanMob && !cleanName) return null;
  if (cleanMob && /^\d{10}$/.test(cleanMob)) {
    const [existing] = await q<{ id: string }>(
      `SELECT id FROM pos.customers WHERE tenant_id = $1 AND mobile = $2`,
      [ctx.tenantId, cleanMob],
    );
    if (existing) return existing.id;
    const [created] = await q<{ id: string }>(
      `INSERT INTO pos.customers (tenant_id, mobile, name)
       VALUES ($1, $2, $3) RETURNING id`,
      [ctx.tenantId, cleanMob, cleanName || cleanMob],
    );
    return created.id;
  }
  const [created] = await q<{ id: string }>(
    `INSERT INTO pos.customers (tenant_id, name) VALUES ($1, $2) RETURNING id`,
    [ctx.tenantId, cleanName],
  );
  return created.id;
}

export function appFor(db: DB, onChange?: (event: string) => void) {
  const notify = (event: string) => {
    try {
      onChange?.(event);
    } catch {}
  };
  const app = express();
  const api = express.Router();
  app.disable("x-powered-by");
  if (process.env.SECURE_COOKIE === "true" || process.env.RENDER === "true")
    app.set("trust proxy", 1);
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy":
        "default-src 'self'; connect-src 'self' ws: wss: https:; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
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
    const ctx = await getCtx(db.query);
    const hasUsers = (await db.query("SELECT id FROM pos.users LIMIT 1")).length > 0;
    const setup = local(req) && !hasUsers;
    const user = setup ? null : await resolveSessionUser(db.query, ctx, token(req));
    res.json({ setup, user });
  });

  api.post("/setup", limit, async (req, res) => {
    if (
      !local(req) ||
      (await db.query("SELECT id FROM pos.users LIMIT 1")).length > 0
    )
      throw new Fail(403, "FORBIDDEN");
    const p = account.extend({ demo: z.boolean() }).parse(req.body);
    const pw = await hash(p.password);
    await db.tx(async (q) => {
      const ctx = await getCtx(q);
      const [u] = await q<{ id: string }>(
        `INSERT INTO pos.users (name, mobile, password_hash, is_active)
         VALUES ($1, $2, $3, true) RETURNING id`,
        [p.name, p.mobile, pw],
      );
      await q(
        `INSERT INTO pos.user_branches (user_id, tenant_id, branch_id, role, is_active)
         VALUES ($1, $2, $3, 'owner', true)`,
        [u.id, ctx.tenantId, ctx.branchId],
      );
      if (p.demo) {
        for (const [i, [gu, b, k]] of sample.entries()) {
          await saveProduct(
            q,
            ctx,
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
        }
      }
    });
    res.json({ ok: true });
  });

  api.post("/login", limit, async (req, res) => {
    const { mobile: num, password } = z
      .object({ mobile, password: z.string().min(1).max(120) })
      .parse(req.body);
    const ctx = await getCtx(db.query);
    const [row] = await db.query<{
      id: string;
      mobile: string;
      name: string;
      role: "owner" | "cashier";
      password_hash: string;
    }>(
      `SELECT u.id, u.mobile, u.name, u.password_hash,
              CASE WHEN ub.role = 'owner' THEN 'owner' ELSE 'cashier' END as role
       FROM pos.users u
       JOIN pos.user_branches ub ON ub.user_id = u.id AND ub.tenant_id = $2 AND ub.branch_id = $3 AND ub.is_active
       WHERE u.mobile = $1 AND u.is_active`,
      [num, ctx.tenantId, ctx.branchId],
    );
    const key = await hash(password, row?.password_hash.split(":")[0]);
    if (
      !row ||
      !timingSafeEqual(Buffer.from(row.password_hash), Buffer.from(key))
    )
      throw new Fail(401, "LOGIN");

    const sid = randomBytes(12).toString("hex");
    await db.tx(async (q) => {
      await q(
        `UPDATE pos.user_sessions SET revoked_at = now()
         WHERE user_id = $1 AND revoked_at IS NULL`,
        [row.id],
      );
      await q(
        `INSERT INTO pos.user_sessions (user_id, token_hash, device_name, expires_at)
         VALUES ($1, $2, $3, now() + interval '12 hours')`,
        [row.id, hashToken(sid), req.get("X-KSA") || "web"],
      );
    });
    const user: User = {
      id: uidOut(row.id),
      mobile: row.mobile,
      name: row.name,
      role: row.role,
      active: true,
    };
    const secret = signSession(user.id, sid);
    if (req.get("X-KSA") === "native") res.json({ user, token: secret });
    else {
      res.cookie("ksa", secret, {
        httpOnly: true,
        secure: process.env.SECURE_COOKIE === "true" || req.secure,
        sameSite: "strict",
        maxAge: 43200000,
      });
      res.json({ user });
    }
  });

  api.use(async (req, res, next) => {
    const ctx = await getCtx(db.query);
    const user = await resolveSessionUser(db.query, ctx, token(req));
    if (!user) throw new Fail(401, "SESSION");
    res.locals.ctx = ctx;
    res.locals.user = user;
    res.locals.local = local(req);
    next();
  });

  api.get("/me", (_, r) => r.json(r.locals.user));

  api.get("/payment-methods", async (_, res) => {
    const ctx: Ctx = res.locals.ctx;
    res.json(
      await db.query(
        `SELECT id, code, name, method_type as "type", is_default as "isDefault"
         FROM pos.payment_methods
         WHERE tenant_id = $1 AND is_active
         ORDER BY is_default DESC, id ASC`,
        [ctx.tenantId],
      ),
    );
  });

  api.get("/customers", async (req, res) => {
    const ctx: Ctx = res.locals.ctx;
    const rawMob = String(req.query.mobile || "")
      .replace(/[\s-]+/g, "")
      .replace(/^(?:\+91|91)(?=\d{10}$)/, "");
    if (rawMob) {
      const [c] = await db.query(
        `SELECT id, mobile, name, address FROM pos.customers
         WHERE tenant_id = $1 AND mobile = $2 AND is_active`,
        [ctx.tenantId, rawMob],
      );
      return res.json(c || null);
    }
    const list = await db.query(
      `SELECT c.id, c.mobile, c.name, c.address,
              coalesce((SELECT count(*)::int FROM pos.sales_bills b WHERE b.tenant_id = c.tenant_id AND b.customer_id = c.id AND b.status = 'posted'), 0) as "billCount",
              coalesce((SELECT sum(b.total_p) FROM pos.sales_bills b WHERE b.tenant_id = c.tenant_id AND b.customer_id = c.id AND b.status = 'posted'), 0)::float8 as "totalSpent",
              coalesce((SELECT sum(b.due_p) FROM pos.sales_bills b WHERE b.tenant_id = c.tenant_id AND b.customer_id = c.id AND b.status = 'posted'), 0)::float8
              - coalesce((SELECT sum(r.total_amount_p) FROM pos.debt_receipts r WHERE r.tenant_id = c.tenant_id AND r.customer_id = c.id AND r.status = 'posted'), 0)::float8 as "balance"
       FROM pos.customers c
       WHERE c.tenant_id = $1 AND c.is_active
       ORDER BY "totalSpent" DESC, c.name ASC
       LIMIT 300`,
      [ctx.tenantId],
    );
    res.json(list);
  });

  api.get("/customers/:id/history", async (req, res) => {
    const ctx: Ctx = res.locals.ctx;
    const cid = z.coerce.number().int().positive().parse(req.params.id);
    const [customer] = await db.query(
      `SELECT id, mobile, name, address FROM pos.customers WHERE tenant_id = $1 AND id = $2`,
      [ctx.tenantId, cid],
    );
    if (!customer) throw new Fail(404, "MISSING");
    const bills = await selectBills(
      db.query,
      ctx,
      `AND b.customer_id = $3 AND b.status = 'posted'`,
      [cid],
      `ORDER BY b.bill_date DESC, b.bill_no DESC`,
      `LIMIT 100`,
    );
    const receipts = await db.query(
      `SELECT r.id, r.financial_year as "fy", r.receipt_no as "no", r.receipt_date as "date",
              r.total_amount_p::float8 as "amount", r.note, pm.name as "methodName"
       FROM pos.debt_receipts r
       LEFT JOIN pos.payments p ON p.tenant_id = r.tenant_id AND p.debt_receipt_id = r.id
       LEFT JOIN pos.payment_methods pm ON pm.tenant_id = p.tenant_id AND pm.id = p.payment_method_id
       WHERE r.tenant_id = $1 AND r.customer_id = $2 AND r.status = 'posted'
       ORDER BY r.receipt_date DESC, r.receipt_no DESC`,
      [ctx.tenantId, cid],
    );
    const productSummary = await db.query(
      `SELECT p.code, p.name_local as "gu", u.code as "unit",
              sum(bi.qty_milli)::float8 as "qty",
              sum(bi.line_total_p)::float8 as "total",
              count(distinct b.id)::int as "bills"
       FROM pos.sales_bills b
       JOIN pos.sales_bill_items bi ON bi.tenant_id = b.tenant_id AND bi.bill_id = b.id
       JOIN pos.products p ON p.tenant_id = bi.tenant_id AND p.id = bi.product_id
       JOIN pos.units u ON u.tenant_id = bi.tenant_id AND u.id = bi.unit_id
       WHERE b.tenant_id = $1 AND b.customer_id = $2 AND b.status = 'posted'
       GROUP BY p.code, p.name_local, u.code
       ORDER BY sum(bi.line_total_p) DESC`,
      [ctx.tenantId, cid],
    );
    res.json({ customer, bills, receipts, productSummary });
  });

  api.get("/suppliers", async (_, res) => {
    const ctx: Ctx = res.locals.ctx;
    res.json(
      await db.query(
        `SELECT s.id, s.mobile, s.name, s.company_name as "companyName", s.address,
                coalesce((SELECT count(*)::int FROM pos.purchase_bills pb WHERE pb.tenant_id = s.tenant_id AND pb.supplier_id = s.id AND pb.status = 'posted'), 0) as "billCount",
                coalesce((SELECT sum(pb.total_p) FROM pos.purchase_bills pb WHERE pb.tenant_id = s.tenant_id AND pb.supplier_id = s.id AND pb.status = 'posted'), 0)::float8 as "totalPurchased"
         FROM pos.suppliers s
         WHERE s.tenant_id = $1 AND s.is_active
         ORDER BY s.name ASC`,
        [ctx.tenantId],
      ),
    );
  });

  api.post("/suppliers", async (req, res) => {
    const ctx: Ctx = res.locals.ctx;
    const b = z
      .object({
        name: str,
        companyName: z.string().trim().max(90).optional().default(""),
        mobile: z.string().trim().max(20).optional().default(""),
        address: z.string().trim().max(200).optional().default(""),
      })
      .parse(req.body);
    const cleanMob = b.mobile
      .replace(/[\s-]+/g, "")
      .replace(/^(?:\+91|91)(?=\d{10}$)/, "");
    const [row] = await db.query(
      `INSERT INTO pos.suppliers (tenant_id, name, company_name, mobile, address)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, company_name as "companyName", mobile, address`,
      [
        ctx.tenantId,
        b.name,
        b.companyName || null,
        cleanMob && /^\d{10}$/.test(cleanMob) ? cleanMob : null,
        b.address || null,
      ],
    );
    res.json(row);
  });

  api.get("/purchases", async (_, res) => {
    const ctx: Ctx = res.locals.ctx;
    res.json(
      await db.query(
        `SELECT pb.id, pb.supplier_bill_no as "billNo", pb.bill_date as "date",
                s.name as "supplierName", s.company_name as "companyName",
                pb.subtotal_p::float8 as "subtotal", pb.transport_p::float8 as "transport",
                pb.hamali_p::float8 as "hamali", pb.total_p::float8 as "total",
                pb.paid_p::float8 as "paid", pb.due_p::float8 as "due", pb.note,
                u.name as "createdBy",
                coalesce((SELECT json_agg(json_build_object(
                  'gu', p.name_local, 'qty', pi.qty_milli, 'unit', un.code,
                  'rate', pi.cost_rate_p::float8, 'total', pi.line_total_p::float8
                ) ORDER BY pi.line_no)
                FROM pos.purchase_bill_items pi
                JOIN pos.products p ON p.tenant_id = pi.tenant_id AND p.id = pi.product_id
                JOIN pos.units un ON un.tenant_id = pi.tenant_id AND un.id = pi.unit_id
                WHERE pi.tenant_id = pb.tenant_id AND pi.purchase_bill_id = pb.id), '[]'::json) as items
         FROM pos.purchase_bills pb
         JOIN pos.suppliers s ON s.tenant_id = pb.tenant_id AND s.id = pb.supplier_id
         JOIN pos.users u ON u.id = pb.created_by
         WHERE pb.tenant_id = $1 AND pb.branch_id = $2 AND pb.status = 'posted'
         ORDER BY pb.bill_date DESC, pb.id DESC
         LIMIT 100`,
        [ctx.tenantId, ctx.branchId],
      ),
    );
  });

  api.post("/purchases", async (req, res) => {
    const ctx: Ctx = res.locals.ctx;
    const u: User = res.locals.user;
    const dbUid = uidIn(u.id);
    const b = z
      .object({
        supplierId: z.coerce.number().int().positive(),
        billNo: str,
        date: z.iso.date(),
        transport: value.optional().default(0),
        hamali: value.optional().default(0),
        paid: value.optional().default(0),
        method: z.enum(["cash", "paytm", "hdfc"]).optional().default("cash"),
        note: z.string().trim().max(200).optional().default(""),
        items: z
          .array(
            z.object({
              productId,
              unit: z.enum(["bag", "kg"]),
              qty: positive,
              rate: positive,
            }),
          )
          .min(1)
          .max(80),
      })
      .parse(req.body);
    const saved = await db.tx(async (q) => {
      const subtotal = b.items.reduce(
        (s, it) => s + Number((BigInt(it.rate) * BigInt(it.qty) + 500n) / 1000n),
        0,
      );
      const total = subtotal + b.transport + b.hamali;
      const paid = Math.min(b.paid, total);
      const due = total - paid;
      const [pb] = await q<{ id: string }>(
        `INSERT INTO pos.purchase_bills
           (tenant_id, branch_id, supplier_id, supplier_bill_no, bill_date, created_by,
            subtotal_p, transport_p, hamali_p, total_p, paid_p, due_p, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         RETURNING id`,
        [
          ctx.tenantId,
          ctx.branchId,
          b.supplierId,
          b.billNo,
          b.date,
          dbUid,
          subtotal,
          b.transport,
          b.hamali,
          total,
          paid,
          due,
          b.note || null,
        ],
      );
      for (let i = 0; i < b.items.length; i++) {
        const it = b.items[i];
        const lineTotal = Number((BigInt(it.rate) * BigInt(it.qty) + 500n) / 1000n);
        await q(
          `INSERT INTO pos.purchase_bill_items
             (tenant_id, purchase_bill_id, line_no, product_id, unit_id, qty_milli, cost_rate_p, line_total_p)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            ctx.tenantId,
            pb.id,
            i + 1,
            pidIn(it.productId),
            it.unit === "kg" ? ctx.kgUnitId : ctx.bagUnitId,
            it.qty,
            it.rate,
            lineTotal,
          ],
        );
      }
      if (paid > 0) {
        await q(
          `INSERT INTO pos.payments
             (tenant_id, branch_id, payment_method_id, purchase_bill_id, direction, amount_p)
           VALUES ($1,$2,$3,$4,'out',$5)`,
          [ctx.tenantId, ctx.branchId, ctx.methods.get(b.method), pb.id, paid],
        );
      }
      return { id: pb.id, total, due };
    });
    res.json(saved);
  });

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

  api.post("/logout", async (req, res) => {
    const parsed = verifySession(token(req));
    if (parsed) {
      await db.query(
        `UPDATE pos.user_sessions SET revoked_at = now() WHERE token_hash = $1`,
        [hashToken(parsed.sid)],
      );
    }
    res.clearCookie("ksa").json({ ok: true });
  });

  api.get("/products", async (_, r) => {
    const ctx: Ctx = r.locals.ctx;
    r.json(await listProducts(db.query, ctx, r.locals.user.role !== "owner"));
  });

  api.post("/quote", async (req, res) => {
    const ctx: Ctx = res.locals.ctx;
    res.json(await db.tx((q) => quote(q, ctx, lines.parse(req.body.lines))));
  });

  api.post("/bills", async (req, res) => {
    const b = order.parse(req.body);
    const u: User = res.locals.user;
    const ctx: Ctx = res.locals.ctx;
    const dbUid = uidIn(u.id);

    const saved = await db.tx(async (q) => {
      await q(
        `SELECT id FROM pos.users WHERE id = $1 AND is_active FOR UPDATE`,
        [dbUid],
      );
      const [prevRow] = await selectBills(
        q,
        ctx,
        `AND b.idempotency_key = $3`,
        [b.op],
      );
      if (prevRow) {
        if (
          prevRow.staffId !== u.id ||
          prevRow.cash !== b.cash ||
          prevRow.online !== b.online ||
          prevRow.name !== (b.name || "") ||
          prevRow.items.length !== b.lines.length ||
          b.lines.some((l, i) =>
            Object.entries(l).some(
              ([k, v]) => prevRow.items[i][k as keyof typeof l] !== v,
            ),
          )
        )
          throw new Fail(409, "REUSED");
        return prevRow;
      }

      const { items, total } = await quote(q, ctx, b.lines);
      if (
        b.cash + b.online !== total ||
        (b.online && b.name && !validName(b.name)) ||
        (!b.online && !!b.name)
      )
        throw new Fail(400, "PAYMENT");

      const today = new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Kolkata",
      });
      let billDate = today;
      let createdAtSql: string | null = null;
      if (b.date) {
        if (u.role !== "owner") throw new Fail(403, "FORBIDDEN");
        if (b.date > today) throw new Fail(400, "INVALID");
        billDate = b.date;
        if (b.date < today) createdAtSql = `${b.date}T12:00:00+05:30`;
      }

      const customerId = await upsertCustomer(
        q,
        ctx,
        b.customerMobile,
        b.customerName,
      );
      const { fy, no } = await nextDocNo(q, ctx, b.docType, billDate);

      const [billRow] = await q<{ id: string }>(
        `INSERT INTO pos.sales_bills
           (tenant_id, branch_id, idempotency_key, doc_type, financial_year, bill_no, bill_date, customer_id, created_by, total_p, paid_p, due_p, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, 0, 'posted', coalesce($11::timestamptz, now()))
         RETURNING id`,
        [
          ctx.tenantId,
          ctx.branchId,
          b.op,
          b.docType,
          fy,
          no,
          billDate,
          customerId,
          dbUid,
          total,
          createdAtSql,
        ],
      );

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        await q(
          `INSERT INTO pos.sales_bill_items
             (tenant_id, bill_id, line_no, product_id, unit_id, qty_milli, pack_weight_milli, standard_rate_p, applied_rate_p, line_total_p, is_exact_amount)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            ctx.tenantId,
            billRow.id,
            i + 1,
            pidIn(it.id),
            it.unit === "kg" ? ctx.kgUnitId : ctx.bagUnitId,
            it.qty,
            it.weight && it.weight > 0 ? it.weight : null,
            it.standard,
            it.rate,
            it.amount,
            it.exact !== undefined,
          ],
        );
      }

      if (b.cash > 0) {
        await q(
          `INSERT INTO pos.payments
             (tenant_id, branch_id, payment_method_id, sales_bill_id, direction, amount_p, paid_at)
           VALUES ($1, $2, $3, $4, 'in', $5, coalesce($6::timestamptz, now()))`,
          [ctx.tenantId, ctx.branchId, ctx.methods.get("cash"), billRow.id, b.cash, createdAtSql],
        );
      }
      if (b.online > 0) {
        const methodId =
          ctx.methods.get(b.onlineMethod) || ctx.methods.get("paytm");
        await q(
          `INSERT INTO pos.payments
             (tenant_id, branch_id, payment_method_id, sales_bill_id, direction, amount_p, payer_name, paid_at)
           VALUES ($1, $2, $3, $4, 'in', $5, $6, coalesce($7::timestamptz, now()))`,
          [
            ctx.tenantId,
            ctx.branchId,
            methodId,
            billRow.id,
            b.online,
            b.name || null,
            createdAtSql,
          ],
        );
      }

      const [hydrated] = await selectBills(q, ctx, `AND b.id = $3`, [billRow.id]);
      return hydrated;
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
        onlineMethod: z.enum(["paytm", "hdfc"]).optional().default("paytm"),
        name: z.string().trim().max(90).optional().default(""),
      })
      .parse(req.body);
    const u: User = res.locals.user;
    const ctx: Ctx = res.locals.ctx;
    const dbUid = uidIn(u.id);

    const updated = await db.tx(async (q) => {
      const [meta] = await q<{ id: string; created_by: string; status: string }>(
        `SELECT id, created_by, status FROM pos.sales_bills
         WHERE tenant_id = $1 AND branch_id = $2 AND bill_no = $3 AND doc_type = 'standard'
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [ctx.tenantId, ctx.branchId, billNo],
      );
      if (!meta) throw new Fail(404, "MISSING");
      if (meta.status === "cancelled") throw new Fail(400, "INVALID");
      if (u.role !== "owner" && uidOut(meta.created_by) !== u.id)
        throw new Fail(403, "FORBIDDEN");

      const [existing] = await selectBills(q, ctx, `AND b.id = $3`, [meta.id]);
      const { items, total } = await quote(q, ctx, b.lines);
      if (
        b.cash + b.online !== total ||
        (b.online && b.name && !validName(b.name)) ||
        (!b.online && !!b.name)
      )
        throw new Fail(400, "PAYMENT");

      await q(
        `UPDATE pos.sales_bills SET total_p = $2, paid_p = $2, due_p = 0 WHERE id = $1`,
        [meta.id, total],
      );
      await q(`DELETE FROM pos.sales_bill_items WHERE bill_id = $1`, [meta.id]);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        await q(
          `INSERT INTO pos.sales_bill_items
             (tenant_id, bill_id, line_no, product_id, unit_id, qty_milli, pack_weight_milli, standard_rate_p, applied_rate_p, line_total_p, is_exact_amount)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            ctx.tenantId,
            meta.id,
            i + 1,
            pidIn(it.id),
            it.unit === "kg" ? ctx.kgUnitId : ctx.bagUnitId,
            it.qty,
            it.weight && it.weight > 0 ? it.weight : null,
            it.standard,
            it.rate,
            it.amount,
            it.exact !== undefined,
          ],
        );
      }

      await q(`DELETE FROM pos.payments WHERE sales_bill_id = $1`, [meta.id]);
      if (b.cash > 0) {
        await q(
          `INSERT INTO pos.payments (tenant_id, branch_id, payment_method_id, sales_bill_id, direction, amount_p)
           VALUES ($1, $2, $3, $4, 'in', $5)`,
          [ctx.tenantId, ctx.branchId, ctx.methods.get("cash"), meta.id, b.cash],
        );
      }
      if (b.online > 0) {
        const methodId =
          ctx.methods.get(b.onlineMethod) || ctx.methods.get("paytm");
        await q(
          `INSERT INTO pos.payments (tenant_id, branch_id, payment_method_id, sales_bill_id, direction, amount_p, payer_name)
           VALUES ($1, $2, $3, $4, 'in', $5, $6)`,
          [ctx.tenantId, ctx.branchId, methodId, meta.id, b.online, b.name || null],
        );
      }

      await logAudit(q, ctx, "sales_bill", meta.id, "update", dbUid, {
        billNo,
        oldTotal: existing.total,
        newTotal: total,
        oldItems: existing.items,
        newItems: items,
        oldCash: existing.cash,
        newCash: b.cash,
        oldOnline: existing.online,
        newOnline: b.online,
        oldName: existing.name,
        newName: b.name || "",
      });

      const [hydrated] = await selectBills(q, ctx, `AND b.id = $3`, [meta.id]);
      return hydrated;
    });
    notify("bills");
    res.json(updated);
  });

  api.post("/bills/:no/cancel", async (req, res) => {
    const u: User = res.locals.user;
    if (u.role !== "owner") throw new Fail(403, "FORBIDDEN");
    const billNo = z.coerce.number().int().positive().parse(req.params.no);
    const { reason } = z
      .object({ reason: z.string().trim().max(200).optional().default("") })
      .parse(req.body || {});
    const ctx: Ctx = res.locals.ctx;
    const dbUid = uidIn(u.id);

    await db.tx(async (q) => {
      const [meta] = await q<{ id: string; status: string; total_p: string }>(
        `SELECT id, status, total_p FROM pos.sales_bills
         WHERE tenant_id = $1 AND branch_id = $2 AND bill_no = $3 AND doc_type = 'standard'
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [ctx.tenantId, ctx.branchId, billNo],
      );
      if (!meta) throw new Fail(404, "MISSING");
      if (meta.status === "cancelled") return;
      await q(
        `UPDATE pos.sales_bills
         SET status = 'cancelled', cancelled_by = $2, cancelled_at = now(), cancel_reason = $3
         WHERE id = $1`,
        [meta.id, dbUid, reason || null],
      );
      await logAudit(
        q,
        ctx,
        "sales_bill",
        meta.id,
        "cancel",
        dbUid,
        { billNo, total: Number(meta.total_p) },
        reason || "Cancelled by owner",
      );
    });
    notify("bills");
    res.json({ ok: true });
  });

  api.get("/bills/:no/history", async (req, res) => {
    const billNo = z.coerce.number().int().positive().parse(req.params.no);
    const u: User = res.locals.user;
    const ctx: Ctx = res.locals.ctx;
    const [existing] = await db.query<{ id: string; created_by: string }>(
      `SELECT id, created_by FROM pos.sales_bills
       WHERE tenant_id = $1 AND branch_id = $2 AND bill_no = $3 AND doc_type = 'standard'
       ORDER BY created_at DESC LIMIT 1`,
      [ctx.tenantId, ctx.branchId, billNo],
    );
    if (!existing) throw new Fail(404, "MISSING");
    if (u.role !== "owner" && uidOut(existing.created_by) !== u.id)
      throw new Fail(403, "FORBIDDEN");
    const rows = await db.query<{
      id: string;
      edited_by: string;
      edited_at: string;
      changes: any;
    }>(
      `SELECT a.id, u.name as edited_by, a.created_at as edited_at, a.changes
       FROM pos.audit_logs a
       JOIN pos.users u ON u.id = a.actor_user_id
       WHERE a.tenant_id = $1 AND a.entity_type = 'sales_bill' AND a.entity_id = $2
       ORDER BY a.created_at DESC, a.id DESC`,
      [ctx.tenantId, existing.id],
    );
    res.json(
      rows
        .filter((r) => r.changes && typeof r.changes.oldTotal === "number")
        .map((r) => ({
          id: Number(r.id),
          billNo,
          editedBy: r.edited_by,
          editedAt: r.edited_at,
          oldTotal: r.changes.oldTotal,
          newTotal: r.changes.newTotal,
          oldItems: r.changes.oldItems || [],
          newItems: r.changes.newItems || [],
          oldCash: r.changes.oldCash || 0,
          newCash: r.changes.newCash || 0,
          oldOnline: r.changes.oldOnline || 0,
          newOnline: r.changes.newOnline || 0,
          oldName: r.changes.oldName || "",
          newName: r.changes.newName || "",
        })),
    );
  });

  api.get("/receipts", async (_, res) => {
    const ctx: Ctx = res.locals.ctx;
    res.json(
      await db.query(
        `SELECT r.id, r.financial_year as "fy", r.receipt_no as "no",
                r.receipt_date as "date", r.total_amount_p::float8 as "amount",
                r.note, r.status, c.name as "customerName", c.mobile as "customerMobile",
                u.name as "receivedBy", pm.code as "method", pm.name as "methodName"
         FROM pos.debt_receipts r
         JOIN pos.customers c ON c.tenant_id = r.tenant_id AND c.id = r.customer_id
         JOIN pos.users u ON u.id = r.received_by
         LEFT JOIN pos.payments p ON p.tenant_id = r.tenant_id AND p.debt_receipt_id = r.id
         LEFT JOIN pos.payment_methods pm ON pm.tenant_id = p.tenant_id AND pm.id = p.payment_method_id
         WHERE r.tenant_id = $1 AND r.branch_id = $2
         ORDER BY r.receipt_date DESC, r.receipt_no DESC
         LIMIT 100`,
        [ctx.tenantId, ctx.branchId],
      ),
    );
  });

  api.post("/receipts", async (req, res) => {
    const b = z
      .object({
        op: opId,
        customerMobile: z.string().trim().max(20).optional(),
        customerName: str,
        method: z.enum(["cash", "paytm", "hdfc"]).default("cash"),
        amount: positive,
        note: z.string().trim().max(200).optional().default(""),
        date: z.iso.date().optional(),
      })
      .parse(req.body);
    const u: User = res.locals.user;
    const ctx: Ctx = res.locals.ctx;
    const dbUid = uidIn(u.id);
    const today = new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Kolkata",
    });
    const receiptDate = b.date && b.date <= today ? b.date : today;

    const saved = await db.tx(async (q) => {
      const customerId = await upsertCustomer(
        q,
        ctx,
        b.customerMobile,
        b.customerName,
      );
      if (!customerId) throw new Fail(400, "INVALID");
      const { fy, no } = await nextDocNo(q, ctx, "receipt", receiptDate);
      const [rec] = await q<{ id: string }>(
        `INSERT INTO pos.debt_receipts
           (tenant_id, branch_id, idempotency_key, financial_year, receipt_no, receipt_date, customer_id, received_by, total_amount_p, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        [
          ctx.tenantId,
          ctx.branchId,
          b.op,
          fy,
          no,
          receiptDate,
          customerId,
          dbUid,
          b.amount,
          b.note || null,
        ],
      );
      await q(
        `INSERT INTO pos.payments
           (tenant_id, branch_id, payment_method_id, debt_receipt_id, direction, amount_p)
         VALUES ($1, $2, $3, $4, 'in', $5)`,
        [
          ctx.tenantId,
          ctx.branchId,
          ctx.methods.get(b.method),
          rec.id,
          b.amount,
        ],
      );
      return { id: rec.id, fy, no, receiptDate, amount: b.amount };
    });
    notify("bills");
    res.json(saved);
  });

  api.get("/last", async (_, r) => {
    const ctx: Ctx = r.locals.ctx;
    const rows = await selectBills(
      db.query,
      ctx,
      `AND b.created_by = $3 AND b.status = 'posted'`,
      [uidIn(r.locals.user.id)],
      `ORDER BY b.bill_no DESC`,
      `LIMIT 1`,
    );
    r.json(rows[0] || null);
  });

  api.get("/my-bills", async (_, r) => {
    const ctx: Ctx = r.locals.ctx;
    r.json(
      await selectBills(
        db.query,
        ctx,
        `AND b.created_by = $3 AND b.status = 'posted'`,
        [uidIn(r.locals.user.id)],
        `ORDER BY b.bill_date DESC, b.bill_no DESC`,
        `LIMIT 50`,
      ),
    );
  });

  api.get("/expense-categories", async (_, res) => {
    const ctx: Ctx = res.locals.ctx;
    res.json(
      await db.query(
        `SELECT id, name FROM pos.expense_categories
         WHERE tenant_id = $1 AND is_active ORDER BY id ASC`,
        [ctx.tenantId],
      ),
    );
  });

  api.get("/expenses", async (_, res) => {
    const ctx: Ctx = res.locals.ctx;
    res.json(
      await db.query(
        `SELECT e.id, e.expense_date as "date", e.amount_p::float8 as "amount",
                e.note, ec.name as "categoryName", pm.name as "methodName",
                u.name as "createdBy"
         FROM pos.expenses e
         JOIN pos.expense_categories ec ON ec.tenant_id = e.tenant_id AND ec.id = e.category_id
         JOIN pos.users u ON u.id = e.created_by
         LEFT JOIN pos.payments p ON p.tenant_id = e.tenant_id AND p.expense_id = e.id
         LEFT JOIN pos.payment_methods pm ON pm.tenant_id = p.tenant_id AND pm.id = p.payment_method_id
         WHERE e.tenant_id = $1 AND e.branch_id = $2 AND e.status = 'posted'
         ORDER BY e.expense_date DESC, e.id DESC
         LIMIT 200`,
        [ctx.tenantId, ctx.branchId],
      ),
    );
  });

  api.post("/expenses", async (req, res) => {
    const ctx: Ctx = res.locals.ctx;
    const u: User = res.locals.user;
    const dbUid = uidIn(u.id);
    const b = z
      .object({
        categoryId: z.coerce.number().int().positive(),
        amount: positive,
        date: z.iso.date(),
        method: z.enum(["cash", "paytm", "hdfc"]).optional().default("cash"),
        note: z.string().trim().max(200).optional().default(""),
      })
      .parse(req.body);
    const saved = await db.tx(async (q) => {
      const [row] = await q<{ id: string }>(
        `INSERT INTO pos.expenses (tenant_id, branch_id, category_id, created_by, expense_date, amount_p, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [ctx.tenantId, ctx.branchId, b.categoryId, dbUid, b.date, b.amount, b.note || null],
      );
      await q(
        `INSERT INTO pos.payments (tenant_id, branch_id, payment_method_id, expense_id, direction, amount_p)
         VALUES ($1, $2, $3, $4, 'out', $5)`,
        [ctx.tenantId, ctx.branchId, ctx.methods.get(b.method), row.id, b.amount],
      );
      return { id: row.id };
    });
    res.json(saved);
  });

  api.use("/printer", bridge());
  api.use((_, res, next) => {
    if (res.locals.user.role !== "owner") throw new Fail(403, "FORBIDDEN");
    next();
  });

  api.get("/users", async (_, r) => {
    r.json(await mapUsers(db.query, r.locals.ctx));
  });

  api.post("/users", async (req, res) => {
    const ctx: Ctx = res.locals.ctx;
    const a = account.extend({ role: role.default("cashier") }).parse(req.body);
    const pw = await hash(a.password);
    const created = await db.tx(async (q) => {
      const [u] = await q<{ id: string }>(
        `INSERT INTO pos.users (name, mobile, password_hash, is_active)
         VALUES ($1, $2, $3, true) RETURNING id`,
        [a.name, a.mobile, pw],
      );
      await q(
        `INSERT INTO pos.user_branches (user_id, tenant_id, branch_id, role, is_active)
         VALUES ($1, $2, $3, $4, true)`,
        [u.id, ctx.tenantId, ctx.branchId, a.role],
      );
      return (await mapUsers(q, ctx, `AND u.id = $3`, [u.id]))[0];
    });
    notify("users");
    res.json(created);
  });

  api.patch("/users/:id", async (req, res) => {
    const ctx: Ctx = res.locals.ctx;
    const rawId = userId.parse(req.params.id);
    const dbUid = uidIn(rawId);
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
        `SELECT ub.role, (u.is_active AND ub.is_active) as active
         FROM pos.users u
         JOIN pos.user_branches ub ON ub.user_id = u.id AND ub.tenant_id = $2 AND ub.branch_id = $3
         WHERE u.id = $1 FOR UPDATE`,
        [dbUid, ctx.tenantId, ctx.branchId],
      );
      if (!existing) throw new Fail(404, "MISSING");
      const nextRole = data.role ?? existing.role;
      if (rawId === res.locals.user.id && (!data.active || nextRole !== "owner"))
        throw new Fail(400, "INVALID");
      if (
        existing.role === "owner" &&
        existing.active &&
        (!data.active || nextRole !== "owner")
      ) {
        const [{ c }] = await q<{ c: number }>(
          `SELECT count(*)::int as c
           FROM pos.user_branches ub
           JOIN pos.users u ON u.id = ub.user_id
           WHERE ub.tenant_id = $1 AND ub.branch_id = $2 AND ub.role = 'owner'
             AND ub.is_active AND u.is_active AND u.id <> $3`,
          [ctx.tenantId, ctx.branchId, dbUid],
        );
        if (!c) throw new Fail(400, "INVALID");
      }
      await q(
        `UPDATE pos.users
         SET name = $2, mobile = coalesce($3, mobile),
             password_hash = coalesce($4, password_hash), is_active = $5
         WHERE id = $1`,
        [dbUid, data.name, data.mobile ?? null, pw, data.active],
      );
      await q(
        `UPDATE pos.user_branches SET role = $4, is_active = $5
         WHERE user_id = $1 AND tenant_id = $2 AND branch_id = $3`,
        [dbUid, ctx.tenantId, ctx.branchId, nextRole, data.active],
      );
    });
    notify("users");
    res.json({ ok: true });
  });

  api.post("/products", async (req, res) => {
    const ctx: Ctx = res.locals.ctx;
    const p = product.extend({ id: productId.optional() }).parse(req.body);
    try {
      const saved = await db.tx((q) => saveProduct(q, ctx, p.id, p));
      notify("products");
      res.json(saved);
    } catch (e) {
      if (e instanceof Error && e.message === "MISSING")
        throw new Fail(404, "MISSING");
      throw e;
    }
  });

  api.post("/prices", async (req, res) => {
    const ctx: Ctx = res.locals.ctx;
    const rows = z
      .array(product.extend({ id: productId }))
      .min(1)
      .max(500)
      .parse(req.body);
    await db.tx(async (q) => {
      for (const p of rows.sort((a, b) => a.id.localeCompare(b.id)))
        await saveProduct(q, ctx, p.id, p);
    });
    notify("products");
    res.json({ ok: true });
  });

  api.get("/sales", async (req, res) => {
    const ctx: Ctx = res.locals.ctx;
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

    const rawBills = await selectBills(
      db.query,
      ctx,
      `AND b.status = 'posted' AND b.bill_date >= $3 AND b.bill_date <= $4`,
      [from, to],
      `ORDER BY b.bill_date ASC, b.bill_no ASC`,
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
      const cashBills = bills.filter((b) => b.cash > 0 && b.online === 0);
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
      if (
        origin &&
        ["capacitor://localhost", "https://localhost"].includes(origin)
      ) {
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
      console.error("Server error", e.code || e.name, e.message);
      res.status(500).json({ error: "SERVER" });
    }
  };
  app.use(errors);
  return app;
}
