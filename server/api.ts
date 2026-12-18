import express, { type ErrorRequestHandler, type Request } from "express";
import { rateLimit } from "express-rate-limit";
import {
  randomBytes,
  createHash,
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
} from "../src/model";
import { bridge } from "./bridge";
import { exportSales } from "./export";
const derive = promisify(scrypt);
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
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
  code: str.transform((s) => s.toUpperCase()),
  gu: str,
  en: str,
  brand: optional,
  category: optional,
  weight: positive,
  hsn: optional,
  miracle: optional,
  bag: positive,
  kg: positive,
  active: z.boolean(),
  version: z.number().int().nonnegative(),
});
const userId = z.string().regex(/^usr_[a-z0-9]+$/);
const productId = z.string().regex(/^prd_[a-z0-9]+$/);
const opId = z.string().regex(/^op_[a-z0-9]{6,32}$/);
const line = z.object({
  id: productId,
  version: positive,
  qty: positive,
  unit: z.enum(["bag", "kg"]),
  rate: positive,
});
const lines = z.array(line).min(1).max(80);
const value = z.number().int().nonnegative().max(100000000000);
const order = z.object({
  op: opId,
  lines,
  cash: value,
  online: value,
  name: z.string().trim().max(90),
});
const fields = "id,mobile,name,role,active";
const cols =
  'no,op,uid as "staffId",staff,date,items,total::float8,cash::float8,online::float8,name';
const token = (req: Request) =>
  digest(
    req.get("authorization")?.replace(/^Bearer /, "") ||
      req.headers.cookie?.match(/(?:^|; )ksa=([a-f0-9]+)/)?.[1] ||
      "",
  );
async function write(
  q: Query,
  id: string | undefined,
  p: z.infer<typeof product>,
  staff: string,
) {
  const vals = [
    p.code,
    p.en,
    p.gu,
    p.brand,
    p.category,
    p.miracle,
    p.hsn,
    p.weight,
    p.bag,
    p.kg,
    p.active,
  ];
  const [row] = await q<Product>(
    p.version
      ? "update products set code=$2,en=$3,gu=$4,brand=$5,category=$6,miracle=$7,hsn=$8,weight=$9,bag=$10,kg=$11,active=$12,version=version+1 where id=$1 and version=$13 returning *"
      : "insert into products(code,en,gu,brand,category,miracle,hsn,weight,bag,kg,active,version) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,1) returning *",
    p.version ? [id, ...vals, p.version] : vals,
  );
  if (!row) throw new Fail(409, "STALE");
  await q(
    "insert into revisions(pid,version,staff,bag,kg) values($1,$2,$3,$4,$5)",
    [row.id, row.version, staff, p.bag, p.kg],
  );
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
    if (!p || p.version !== l.version) throw new Fail(409, "STALE");
    if (seen.has(l.id + l.unit) || (l.unit === "bag" && l.qty % 1000))
      throw new Fail(400, "QUANTITY");
    seen.add(l.id + l.unit);
    const { code, en, gu, weight, miracle, hsn } = p;
    if (amount(l) < 1) throw new Fail(400, "AMOUNT");
    return {
      ...l,
      code,
      en,
      gu,
      weight,
      miracle,
      hsn,
      standard: p[l.unit],
      amount: amount(l),
    };
  });
  const total = items.reduce((n, i) => n + i.amount, 0);
  if (total > 100000000000) throw new Fail(400, "AMOUNT");
  return { items, total };
}
export function appFor(db: DB) {
  const app = express(),
    api = express.Router();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy":
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    });
    next();
  });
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
    res.json({
      setup:
        local(req) && !(await db.query("select id from users limit 1")).length,
    });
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
        for (const [i, [en, gu, b, k]] of sample.entries())
          await write(
            q,
            undefined,
            product.parse({
              code: String(i + 1).padStart(3, "0"),
              en,
              gu,
              bag: b * 100,
              kg: k * 100,
              active: true,
              version: 0,
              weight: i === 2 ? 40000 : 50000,
            }),
            p.name,
          );
    });
    res.json({ ok: true });
  });
  api.post("/login", limit, async (req, res) => {
    const { mobile: num, password } = credentials.parse(req.body);
    const [row] = await db.query(
      "select " + fields + ",password from users where mobile=$1 and active",
      [num],
    );
    const key = await hash(password, row?.password.split(":")[0]);
    if (!row || !timingSafeEqual(Buffer.from(row.password), Buffer.from(key)))
      throw new Fail(401, "LOGIN");
    const secret = randomBytes(32).toString("hex");
    await db.query("delete from sessions where expires<now()");
    await db.query(
      "insert into sessions values($1,$2,now()+interval '12 hours')",
      [digest(secret), row.id],
    );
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
    const [user] = await db.query(
      "select " +
        fields +
        " from users join sessions on uid=id where token=$1 and expires>now() and active",
      [token(req)],
    );
    if (!user) throw new Fail(401, "SESSION");
    res.locals.user = user;
    res.locals.local = local(req);
    next();
  });
  api.get("/me", (_, r) => r.json(r.locals.user));
  api.post("/logout", async (req, res) => {
    await db.query("delete from sessions where token=$1", [token(req)]);
    res.clearCookie("ksa").json({ ok: true });
  });
  api.get("/products", async (_, r) =>
    r.json(
      await db.query(
        r.locals.user.role === "owner"
          ? "select * from products order by code"
          : "select id,code,en,gu,brand,category,weight,bag,kg,version,active from products where active order by code",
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
      const [bill] = await q(
        "insert into bills(op,uid,staff,items,total,cash,online,name) values($1,$2,$3,$4,$5,$6,$7,$8) returning " +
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
        ],
      );
      return bill;
    });
    res.json(saved);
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
  api.use("/printer", bridge(db));
  api.use((_, res, next) => {
    if (res.locals.user.role !== "owner") throw new Fail(403, "FORBIDDEN");
    next();
  });
  api.get("/users", async (_, r) =>
    r.json(await db.query("select " + fields + " from users order by name")),
  );
  api.post("/users", async (req, res) => {
    const a = account.extend({ role: role.default("cashier") }).parse(req.body);
    res.json(
      (
        await db.query(
          "insert into users(name,mobile,password,role) values($1,$2,$3,$4) returning " +
            fields,
          [a.name, a.mobile, await hash(a.password), a.role],
        )
      )[0],
    );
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
      if (!data.active || pw || nextRole !== existing.role)
        await q("delete from sessions where uid=$1", [id]);
    });
    res.json({ ok: true });
  });
  api.post("/products", async (req, res) => {
    const p = product.extend({ id: productId.optional() }).parse(req.body);
    if (!!p.version !== !!p.id) throw new Fail(400, "INVALID");
    res.json(
      await db.tx((q) =>
        write(q, p.id, p, res.locals.user.name),
      ),
    );
  });
  api.post("/prices", async (req, res) => {
    const rows = z
      .array(product.extend({ id: productId, version: positive }))
      .min(1)
      .max(500)
      .parse(req.body);
    await db.tx(async (q) => {
      for (const p of rows.sort((a, b) => a.id.localeCompare(b.id)))
        await write(q, p.id, p, res.locals.user.name);
    });
    res.json({ ok: true });
  });
  api.get("/history/:id", async (req, res) =>
    res.json(
      await db.query(
        "select date,staff,bag,kg from revisions where pid=$1 order by version desc",
        [productId.parse(req.params.id)],
      ),
    ),
  );
  api.get("/sales", async (req, res) => {
    const { from, to, format } = z
      .object({
        from: z.iso.date(),
        to: z.iso.date(),
        format: z.enum(["xlsx", "csv"]).optional(),
      })
      .parse(req.query);
    if (from > to) throw new Fail(400, "INVALID");
    const bills = await db.query<Bill>(
      "select " +
        cols +
        " from bills where date >= $1 and date < $2::timestamptz + interval '24 hours' order by no desc",
      [from + "T00:00:00+05:30", to + "T00:00:00+05:30"],
    );
    if (format) await exportSales(bills, res, format);
    else res.json(bills);
  });
  api.use((_, res) => res.status(404).json({ error: "MISSING" }));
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
