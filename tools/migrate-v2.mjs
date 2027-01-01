import fs from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import pg from "pg";

config({ path: ".env.local", quiet: true });

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL_UNPOOLED or DATABASE_URL is required");

const sql = fs.readFileSync(path.join(process.cwd(), "server/schema-v2.sql"), "utf8");

function getFinancialYear(isoDate) {
  const [y, m] = isoDate.split("-").map(Number);
  return m >= 4
    ? `${y}-${String((y + 1) % 100).padStart(2, "0")}`
    : `${y - 1}-${String(y % 100).padStart(2, "0")}`;
}

function istDate(dateVal) {
  return new Date(dateVal).toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
  });
}

const client = new pg.Client({
  connectionString: url,
  connectionTimeoutMillis: 30000,
});

await client.connect();
try {
  await client.query("BEGIN");

  // 1. Create all 26 normalized tables inside schema `pos`
  await client.query(sql);

  // 2. Seed plans
  await client.query(`
    INSERT INTO pos.plans (code, name, price_monthly_p, price_yearly_p, features, limits)
    VALUES
      ('free', 'Free', 0, 0, '{"debt_receipts":false,"purchases":false,"expenses":false,"whatsapp":false}'::jsonb, '{"max_branches":1,"max_users":2}'::jsonb),
      ('basic', 'Basic', 29900, 299900, '{"debt_receipts":true,"purchases":false,"expenses":true,"whatsapp":true}'::jsonb, '{"max_branches":1,"max_users":5}'::jsonb),
      ('pro', 'Pro', 59900, 599900, '{"debt_receipts":true,"purchases":true,"expenses":true,"whatsapp":true,"stock":true}'::jsonb, '{"max_branches":5,"max_users":25}'::jsonb)
    ON CONFLICT (code) DO NOTHING
  `);

  // 3. Seed tenant: Krunal Sales Agency
  const tenantRes = await client.query(`
    INSERT INTO pos.tenants (slug, name, timezone, currency)
    VALUES ('krunal-sales', 'Krunal Sales Agency', 'Asia/Kolkata', 'INR')
    ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
    RETURNING id
  `);
  const tenantId = tenantRes.rows[0].id;

  // 4. Seed subscription (Pro)
  const existingSub = await client.query(
    `SELECT id FROM pos.subscriptions WHERE tenant_id = $1 LIMIT 1`,
    [tenantId],
  );
  if (existingSub.rowCount === 0) {
    const planRes = await client.query(`SELECT id FROM pos.plans WHERE code = 'pro'`);
    await client.query(
      `INSERT INTO pos.subscriptions (tenant_id, plan_id, status) VALUES ($1, $2, 'active')`,
      [tenantId, planRes.rows[0].id],
    );
  }

  // 5. Seed main branch
  const branchRes = await client.query(
    `INSERT INTO pos.branches (tenant_id, code, name)
     VALUES ($1, 'MAIN', 'Main Counter')
     ON CONFLICT (tenant_id, code) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [tenantId],
  );
  const branchId = branchRes.rows[0].id;

  // 6. Seed tenant settings
  const defaultSettings = [
    ["receipt_width_mm", 76],
    ["bill_number_format", "fy"],
    ["allow_backdated_bills", false],
    ["separate_loose_billing", true],
  ];
  for (const [k, v] of defaultSettings) {
    await client.query(
      `INSERT INTO pos.tenant_settings (tenant_id, setting_key, setting_value)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (tenant_id, setting_key) DO NOTHING`,
      [tenantId, k, JSON.stringify(v)],
    );
  }

  // 7. Seed units
  const unitMap = new Map();
  for (const [code, en, gu, scale] of [
    ["bag", "Bag", "થેલી", 0],
    ["kg", "kg", "કિલો", 3],
  ]) {
    const r = await client.query(
      `INSERT INTO pos.units (tenant_id, code, label_en, label_local, precision_scale)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (tenant_id, code) DO UPDATE SET label_local = EXCLUDED.label_local
       RETURNING id`,
      [tenantId, code, en, gu, scale],
    );
    unitMap.set(code, r.rows[0].id);
  }

  // 8. Seed payment methods (Cash, Paytm, HDFC Bank + inactive legacy Online)
  const methodMap = new Map();
  for (const [code, name, type, isDefault, isActive] of [
    ["cash", "Cash", "cash", true, true],
    ["paytm", "Paytm", "upi", false, true],
    ["hdfc", "HDFC Bank", "bank", false, true],
    ["online_legacy", "Online (Legacy)", "upi", false, false],
  ]) {
    const r = await client.query(
      `INSERT INTO pos.payment_methods (tenant_id, code, name, method_type, is_default, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (tenant_id, code) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [tenantId, code, name, type, isDefault, isActive],
    );
    methodMap.set(code, r.rows[0].id);
  }

  // 9. Seed expense categories
  for (const name of [
    "Hamali",
    "Transport",
    "Electricity",
    "Staff / Tea",
    "Rent",
    "Salary",
    "Other",
  ]) {
    await client.query(
      `INSERT INTO pos.expense_categories (tenant_id, name)
       VALUES ($1, $2)
       ON CONFLICT (tenant_id, name) DO NOTHING`,
      [tenantId, name],
    );
  }

  // 10. Migrate public.users -> pos.users + pos.user_branches
  const oldUsers = await client.query(
    `SELECT id, mobile, name, role, active, password FROM public.users ORDER BY id`,
  );
  const userMap = new Map();
  for (const u of oldUsers.rows) {
    const r = await client.query(
      `INSERT INTO pos.users (mobile, name, password_hash, is_active)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (mobile) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, is_active = EXCLUDED.is_active
       RETURNING id`,
      [u.mobile, u.name, u.password, u.active],
    );
    const newUid = r.rows[0].id;
    userMap.set(u.id, newUid);
    await client.query(
      `INSERT INTO pos.user_branches (user_id, tenant_id, branch_id, role, is_active)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, branch_id) DO UPDATE SET role = EXCLUDED.role, is_active = EXCLUDED.is_active`,
      [newUid, tenantId, branchId, u.role, u.active],
    );
  }

  // 11. Migrate public.products -> pos.products + pos.product_prices
  const oldProducts = await client.query(
    `SELECT id, code, gu, weight, bag, kg, active FROM public.products ORDER BY code`,
  );
  const productMap = new Map();
  for (const p of oldProducts.rows) {
    const r = await client.query(
      `INSERT INTO pos.products (tenant_id, code, name_local, pack_weight_milli, is_active)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (tenant_id, code) DO UPDATE SET name_local = EXCLUDED.name_local, pack_weight_milli = EXCLUDED.pack_weight_milli, is_active = EXCLUDED.is_active
       RETURNING id`,
      [tenantId, p.code, p.gu, p.weight > 0 ? p.weight : null, p.active],
    );
    const newPid = r.rows[0].id;
    productMap.set(p.id, newPid);

    // Seed current prices only if none exist yet for this product
    const existingPrice = await client.query(
      `SELECT id FROM pos.product_prices WHERE tenant_id = $1 AND product_id = $2 LIMIT 1`,
      [tenantId, newPid],
    );
    if (existingPrice.rowCount === 0) {
      await client.query(
        `INSERT INTO pos.product_prices (tenant_id, product_id, unit_id, price_p)
         VALUES ($1, $2, $3, $4)`,
        [tenantId, newPid, unitMap.get("bag"), p.bag],
      );
      if (p.kg > 0) {
        await client.query(
          `INSERT INTO pos.product_prices (tenant_id, product_id, unit_id, price_p)
           VALUES ($1, $2, $3, $4)`,
          [tenantId, newPid, unitMap.get("kg"), p.kg],
        );
      }
    }
  }

  // 12. Migrate public.bills -> pos.sales_bills + pos.sales_bill_items + pos.payments
  const oldBills = await client.query(
    `SELECT no, op, uid, staff, date, items, total, cash, online, name FROM public.bills ORDER BY no ASC`,
  );
  const fyMaxBill = new Map();
  let migratedBills = 0;

  for (const b of oldBills.rows) {
    const bDate = istDate(b.date);
    const fy = getFinancialYear(bDate);
    const createdBy = userMap.get(b.uid);
    if (!createdBy) throw new Error(`Missing migrated user for bill #${b.no} uid=${b.uid}`);

    const billRes = await client.query(
      `INSERT INTO pos.sales_bills
         (tenant_id, branch_id, idempotency_key, doc_type, financial_year, bill_no, bill_date, created_by, total_p, paid_p, due_p, status, created_at)
       VALUES ($1, $2, $3, 'standard', $4, $5, $6, $7, $8, $8, 0, 'posted', $9)
       ON CONFLICT (tenant_id, idempotency_key) DO NOTHING
       RETURNING id`,
      [tenantId, branchId, b.op, fy, b.no, bDate, createdBy, b.total, b.date],
    );
    const curMax = fyMaxBill.get(fy) || 0;
    if (Number(b.no) > curMax) fyMaxBill.set(fy, Number(b.no));

    if (billRes.rowCount === 0) continue; // already migrated
    const billId = billRes.rows[0].id;
    migratedBills++;

    const items = Array.isArray(b.items) ? b.items : [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const pid = productMap.get(it.id);
      if (!pid) throw new Error(`Missing migrated product ${it.id} on bill #${b.no}`);
      await client.query(
        `INSERT INTO pos.sales_bill_items
           (tenant_id, bill_id, line_no, product_id, unit_id, qty_milli, pack_weight_milli, standard_rate_p, applied_rate_p, line_total_p, is_exact_amount)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          tenantId,
          billId,
          i + 1,
          pid,
          unitMap.get(it.unit === "kg" ? "kg" : "bag"),
          it.qty,
          it.weight > 0 ? it.weight : null,
          it.standard ?? it.rate,
          it.rate,
          it.amount,
          it.exact !== undefined,
        ],
      );
    }

    if (Number(b.cash) > 0) {
      await client.query(
        `INSERT INTO pos.payments
           (tenant_id, branch_id, payment_method_id, sales_bill_id, direction, amount_p, paid_at)
         VALUES ($1, $2, $3, $4, 'in', $5, $6)`,
        [tenantId, branchId, methodMap.get("cash"), billId, b.cash, b.date],
      );
    }
    if (Number(b.online) > 0) {
      await client.query(
        `INSERT INTO pos.payments
           (tenant_id, branch_id, payment_method_id, sales_bill_id, direction, amount_p, payer_name, paid_at)
         VALUES ($1, $2, $3, $4, 'in', $5, $6, $7)`,
        [
          tenantId,
          branchId,
          methodMap.get("online_legacy"),
          billId,
          b.online,
          b.name || null,
          b.date,
        ],
      );
    }
  }

  // 13. Seed number_series for FY 2026-27 (and any migrated FY)
  const allFys = new Set(["2026-27", ...fyMaxBill.keys()]);
  for (const fy of allFys) {
    for (const [docType, prefix, lastNo] of [
      ["standard", "", fyMaxBill.get(fy) || 0],
      ["loose", "L-", 0],
      ["return", "RET-", 0],
      ["receipt", "RCP-", 0],
      ["purchase", "PUR-", 0],
      ["expense", "EXP-", 0],
    ]) {
      await client.query(
        `INSERT INTO pos.number_series (tenant_id, branch_id, doc_type, financial_year, prefix, last_no)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (tenant_id, branch_id, doc_type, financial_year)
         DO UPDATE SET last_no = GREATEST(pos.number_series.last_no, EXCLUDED.last_no)`,
        [tenantId, branchId, docType, fy, prefix, lastNo],
      );
    }
  }

  // 14. Reconcile exact paise totals
  const oldSum = await client.query(
    `SELECT count(*)::int as cnt, coalesce(sum(total), 0)::bigint as total, coalesce(sum(cash), 0)::bigint as cash, coalesce(sum(online), 0)::bigint as online FROM public.bills`,
  );
  const newSum = await client.query(
    `SELECT count(*)::int as cnt, coalesce(sum(total_p), 0)::bigint as total FROM pos.sales_bills WHERE tenant_id = $1`,
    [tenantId],
  );
  const paySum = await client.query(
    `SELECT coalesce(sum(amount_p), 0)::bigint as total FROM pos.payments WHERE tenant_id = $1 AND sales_bill_id IS NOT NULL`,
    [tenantId],
  );
  const tablesRes = await client.query(
    `SELECT count(*)::int as n FROM pg_tables WHERE schemaname = 'pos'`,
  );

  await client.query("COMMIT");

  console.log("=== NEON V2 SCHEMA & MIGRATION COMPLETE ===");
  console.log(`Schema 'pos' tables created: ${tablesRes.rows[0].n}`);
  console.log(`Users migrated: ${oldUsers.rowCount}`);
  console.log(`Products migrated: ${oldProducts.rowCount}`);
  console.log(`Bills newly migrated: ${migratedBills}`);
  console.log("Reconciliation (exact paise):");
  console.log(`  public.bills:    count=${oldSum.rows[0].cnt}, total=${oldSum.rows[0].total}`);
  console.log(`  pos.sales_bills: count=${newSum.rows[0].cnt}, total=${newSum.rows[0].total}`);
  console.log(`  pos.payments:    total=${paySum.rows[0].total}`);
  if (
    oldSum.rows[0].total !== newSum.rows[0].total ||
    oldSum.rows[0].total !== paySum.rows[0].total
  ) {
    throw new Error("TOTAL MISMATCH DETECTED!");
  }
  console.log("EXACT MATCH VERIFIED!");
} catch (e) {
  await client.query("ROLLBACK").catch(() => {});
  console.error("Migration failed (rolled back):", e);
  process.exit(1);
} finally {
  await client.end();
}
