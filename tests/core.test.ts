import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type AddressInfo } from "node:net";
import { connect } from "../server/db";
import { appFor } from "../server/api";
import { send } from "../server/bridge";
import { esc, privateHost } from "../src/esc";
import { day, parseDecimal } from "../src/model";
test("money, raster bands and trusted destinations", () => {
  assert.equal(parseDecimal("૦.૦૩"), 3);
  assert.ok(isNaN(parseDecimal("1.001")));
  assert.equal(privateHost("192.168.1.5"), true);
  assert.equal(privateHost("example.com"), false);
  for (const w of [384, 512, 576]) {
    const bits = new Uint8Array((w / 8) * 101).fill(42),
      buf = esc(bits, w, true);
    assert.deepEqual(
      [...buf.slice(0, 10)],
      [27, 64, 29, 118, 48, 0, w / 8, 0, 96, 0],
    );
    assert.deepEqual([...buf.slice(-6)], [27, 100, 5, 29, 86, 1]);
    assert.equal(buf.length, bits.length + 24);
  }
  assert.throws(() => esc(new Uint8Array(11), 576, true));
});
test("loopback printer probe, byte delivery and offline state", async () => {
  const chunks: Buffer[] = [];
  const server = createServer({ allowHalfOpen: true }, (s) => {
    s.on("data", (d) => chunks.push(d));
    s.on("end", () => setTimeout(() => s.end(), 350));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  try {
    assert.equal(await send("127.0.0.1", port), "CONNECTED");
    const bytes = esc(new Uint8Array(576 * 80), 576, true);
    assert.equal(await send("127.0.0.1", port, bytes), "SENT");
    assert.deepEqual(Buffer.concat(chunks), Buffer.from(bytes));
  } finally {
    server.close();
  }
  assert.equal(await send("127.0.0.1", port), "UNREACHABLE");
});
test("owner and cashier boundaries, immutable pricing, exact tender, duplicate retries, exports", async (t) => {
  const db = await connect("", "memory://");
  const app = appFor(db).listen(0, "127.0.0.1");
  await new Promise<void>((r) => app.once("listening", r));
  t.after(async () => {
    app.close();
    await db.close();
  });
  const base =
    "http://127.0.0.1:" + (app.address() as AddressInfo).port + "/api/";
  async function req(
    path: string,
    data?: any,
    key = "",
    status = 200,
    method = data ? "POST" : "GET",
  ) {
    const r = await fetch(base + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-KSA": "native",
        Authorization: "Bearer " + key,
      },
      body: JSON.stringify(data),
    });
    if (r.status !== status)
      assert.fail(path + " " + r.status + " " + (await r.text()));
    return r.headers.get("content-type")?.includes("json")
      ? r.json()
      : r.arrayBuffer();
  }
  const acct = {
    name: "Owner",
    mobile: "9876543210",
    password: "some-test-password",
    demo: true,
  };
  assert.equal((await req("status")).setup, true);
  await req("setup", acct);
  assert.equal((await req("status")).setup, false);
  await req("setup", acct, "", 403);
  const a = (await req("login", acct)).token;
  assert.equal((await req("me", undefined, a)).role, "owner");
  const who = { ...acct, mobile: "+91 98765 43211", name: "કેશિયર", role: "cashier" };
  const user = await req("users", who, a);
  assert.match(user.id, /^usr_\d+$/);
  assert.equal(user.mobile, "9876543211");
  assert.equal(user.role, "cashier");
  const coOwner = await req(
    "users",
    { ...acct, mobile: "9876543212", name: "Co-Owner", role: "owner" },
    a,
  );
  assert.equal(coOwner.role, "owner");
  const k = (await req("login", { mobile: "9876543211", password: acct.password })).token;
  await req("users", { ...acct, mobile: "9876543213", role: "cashier" }, k, 403);
  await req("printer/configure", { host: "192.168.1.55", check: true }, k, 403);
  await req("printer/configure", { host: "127.0.0.1", check: true }, a, 400);
  await req("printer/configure", { host: "", check: false }, a);
  assert.equal(
    (await req("printer/", { width: 576, cut: false }, k)).status,
    "UNCONFIGURED",
  );
  await req("printer/configure", { host: "192.168.1.55", check: true }, a);
  assert.equal((await req("printer", undefined, k)).host, "192.168.1.55");
  await req("users", undefined, k, 403);
  assert.equal((await req("users", undefined, a)).length, 3);
  await req("sales", undefined, k, 403);
  await req("products", {}, k, 403);
  const [p] = await req("products", undefined, a);
  assert.match(p.id, /^prd_\d+$/);
  const lines = [
    { id: p.id, qty: 1250, unit: "kg", standard: p.kg, rate: 3002 },
  ];
  const order = {
    op: "op_test000001",
    cash: 2000,
    online: 1753,
    name: "રમેશ",
    lines,
  };
  assert.equal((await req("quote", { lines }, k)).total, 3753);
  await req("bills", { ...order, cash: 1 }, k, 400);
  await req("bills", { ...order, name: "Ramesh" }, k, 400);
  await req(
    "bills",
    { ...order, lines: [{ ...lines[0], unit: "bag", standard: p.bag }] },
    k,
    400,
  );
  const [b, b2] = await Promise.all([
    req("bills", order, k),
    req("bills", order, k),
  ]);
  assert.equal(b.no, b2.no);
  assert.equal(b.items[0].standard, p.kg);
  await req("bills", { ...order, name: "જય" }, k, 409);
  await req("products", { ...p, kg: 4500 }, a);
  const autoProduct = await req(
    "products",
    { gu: "અમૂલ દાણ ગોલ્ડ", bag: 150000, kg: 3200, active: true },
    a,
  );
  assert.equal(autoProduct.code, "013");
  const bagOnly = await req(
    "products",
    { gu: "ફક્ત થેલી", bag: 120000, kg: 0, active: true },
    a,
  );
  await req(
    "quote",
    { lines: [{ id: bagOnly.id, qty: 1000, unit: "kg", standard: 0, rate: 3000 }] },
    k,
    400,
  );
  await req("prices", [{ ...autoProduct, kg: 3500 }], k, 403);
  await req("prices", [{ ...autoProduct, kg: 3500 }], a);
  const afterPrices = await req("products", undefined, a);
  assert.equal(afterPrices.find((x: any) => x.id === autoProduct.id).kg, 3500);
  await req("bills", { ...order, op: "op_test000002" }, k, 409);
  assert.equal((await req("bills", order, k)).items[0].standard, p.kg);
  assert.equal((await req("last", undefined, k)).no, b.no);
  assert.equal(await req("last", undefined, a), null);
  const range = "sales?from=" + day() + "&to=" + day();
  assert.equal((await req(range, undefined, a)).length, 1);
  for (const format of ["xlsx", "csv"])
    assert.ok(
      (await req(range + "&format=" + format, undefined, a)).byteLength > 50,
    );
  await req("users/" + coOwner.id, { ...coOwner, active: false }, a, 200, "PATCH");
  await req("users/usr_1", { name: "Owner", active: false, role: "owner" }, a, 400, "PATCH");
  await req("users/" + user.id, { ...user, active: false }, a, 200, "PATCH");
  await req("products", undefined, k, 401);
  const a2 = (await req("login", acct)).token;
  assert.equal((await req("me", undefined, a2)).role, "owner");
  assert.equal((await req("logout", {}, a2)).ok, true);
  await req("me", undefined, a2, 401);
});
test("opt-in status check blocks paper-out, open cover and errors before any receipt bytes", async () => {
  for (const [byte, expected] of [
    [0x32, "PAPER"],
    [0x16, "COVER"],
    [0x52, "FAULT"],
    [0, "NO_STATUS"],
    [0x12, "SENT"],
  ] as const) {
    let sent = false;
    const server = createServer((s) =>
      s.on("data", (buf) => {
        if (buf[0] === 16) {
          s.write(Buffer.from([buf[2] === 2 ? byte : 0x12]));
        } else sent = true;
      }),
    );
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      const port = (server.address() as AddressInfo).port;
      assert.equal(
        await send("127.0.0.1", port, new Uint8Array([27, 64]), 3000, true),
        expected,
      );
      assert.equal(sent, expected === "SENT");
    } finally {
      server.close();
    }
  }
});
test("dropped socket after write is never automatically retried", async () => {
  let opens = 0;
  const server = createServer((s) => {
    opens++;
    s.on("data", () => s.destroy());
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    assert.equal(
      await send(
        "127.0.0.1",
        (server.address() as AddressInfo).port,
        new Uint8Array(500),
      ),
      "UNCERTAIN",
    );
    assert.equal(opens, 1);
  } finally {
    server.close();
  }
});
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
test("local database reopens with saved receipt intact", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ksa-reopen-"));
  let db = await connect("", dir);
  try {
    const [{ id: tenantId }] = await db.query<{ id: string }>(
      "select id from pos.tenants where slug='krunal-sales'",
    );
    const [{ id: branchId }] = await db.query<{ id: string }>(
      "select id from pos.branches where tenant_id=$1 and code='MAIN'",
      [tenantId],
    );
    const [{ id: uid }] = await db.query<{ id: string }>(
      "insert into pos.users(mobile,name,password_hash) values('9876543299','Tester','test') returning id",
    );
    const op = "op_reopen0001";
    await db.query(
      "insert into pos.sales_bills(tenant_id,branch_id,idempotency_key,doc_type,financial_year,bill_no,bill_date,created_by,total_p,paid_p,due_p) values($1,$2,$3,'standard','2026-27',1,'2026-12-31',$4,200,200,0)",
      [tenantId, branchId, op, uid],
    );
    await db.close();
    db = await connect("", dir);
    const [bill] = await db.query(
      "select bill_no,total_p from pos.sales_bills where tenant_id=$1 and idempotency_key=$2",
      [tenantId, op],
    );
    assert.equal(Number(bill.bill_no), 1);
    assert.equal(Number(bill.total_p), 200);
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
