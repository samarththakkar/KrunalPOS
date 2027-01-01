import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export type Query = <T = any>(sql: string, args?: any[]) => Promise<T[]>;
export type DB = {
  query: Query;
  tx: <T>(fn: (q: Query) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
};

const schema = readFileSync(resolve(process.cwd(), "server/schema-v2.sql"), "utf8");

export const DEFAULT_TENANT_SLUG = "krunal-sales";
export const DEFAULT_BRANCH_CODE = "MAIN";

export function currentFinancialYear(isoDate?: string) {
  const d =
    isoDate ||
    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const [y, m] = d.split("-").map(Number);
  return m >= 4
    ? `${y}-${String((y + 1) % 100).padStart(2, "0")}`
    : `${y - 1}-${String(y % 100).padStart(2, "0")}`;
}

async function seedDefaults(query: Query) {
  await query(`
    INSERT INTO pos.plans (code, name, price_monthly_p, price_yearly_p, features, limits)
    VALUES
      ('free', 'Free', 0, 0, '{"debt_receipts":false,"purchases":false,"expenses":false,"whatsapp":false}'::jsonb, '{"max_branches":1,"max_users":2}'::jsonb),
      ('basic', 'Basic', 29900, 299900, '{"debt_receipts":true,"purchases":false,"expenses":true,"whatsapp":true}'::jsonb, '{"max_branches":1,"max_users":5}'::jsonb),
      ('pro', 'Pro', 59900, 599900, '{"debt_receipts":true,"purchases":true,"expenses":true,"whatsapp":true,"stock":true}'::jsonb, '{"max_branches":5,"max_users":25}'::jsonb)
    ON CONFLICT (code) DO NOTHING
  `);

  const [tenant] = await query<{ id: string }>(
    `INSERT INTO pos.tenants (slug, name, timezone, currency)
     VALUES ($1, 'Krunal Sales Agency', 'Asia/Kolkata', 'INR')
     ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [DEFAULT_TENANT_SLUG],
  );
  const tenantId = tenant.id;

  const existingSub = await query(
    `SELECT id FROM pos.subscriptions WHERE tenant_id = $1 LIMIT 1`,
    [tenantId],
  );
  if (!existingSub.length) {
    const [plan] = await query<{ id: string }>(
      `SELECT id FROM pos.plans WHERE code = 'pro'`,
    );
    await query(
      `INSERT INTO pos.subscriptions (tenant_id, plan_id, status) VALUES ($1, $2, 'active')`,
      [tenantId, plan.id],
    );
  }

  const [branch] = await query<{ id: string }>(
    `INSERT INTO pos.branches (tenant_id, code, name)
     VALUES ($1, $2, 'Main Counter')
     ON CONFLICT (tenant_id, code) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [tenantId, DEFAULT_BRANCH_CODE],
  );
  const branchId = branch.id;

  for (const [k, v] of [
    ["receipt_width_mm", 76],
    ["bill_number_format", "fy"],
    ["allow_backdated_bills", false],
    ["separate_loose_billing", true],
  ] as const) {
    await query(
      `INSERT INTO pos.tenant_settings (tenant_id, setting_key, setting_value)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (tenant_id, setting_key) DO NOTHING`,
      [tenantId, k, JSON.stringify(v)],
    );
  }

  for (const [code, en, gu, scale] of [
    ["bag", "Bag", "થેલી", 0],
    ["kg", "kg", "કિલો", 3],
  ] as const) {
    await query(
      `INSERT INTO pos.units (tenant_id, code, label_en, label_local, precision_scale)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (tenant_id, code) DO NOTHING`,
      [tenantId, code, en, gu, scale],
    );
  }

  for (const [code, name, type, isDefault, isActive] of [
    ["cash", "Cash", "cash", true, true],
    ["paytm", "Paytm", "upi", false, true],
    ["hdfc", "HDFC Bank", "bank", false, true],
    ["online_legacy", "Online (Legacy)", "upi", false, false],
  ] as const) {
    await query(
      `INSERT INTO pos.payment_methods (tenant_id, code, name, method_type, is_default, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (tenant_id, code) DO NOTHING`,
      [tenantId, code, name, type, isDefault, isActive],
    );
  }

  for (const name of [
    "Hamali",
    "Transport",
    "Electricity",
    "Staff / Tea",
    "Rent",
    "Salary",
    "Other",
  ]) {
    await query(
      `INSERT INTO pos.expense_categories (tenant_id, name)
       VALUES ($1, $2)
       ON CONFLICT (tenant_id, name) DO NOTHING`,
      [tenantId, name],
    );
  }

  const fy = currentFinancialYear();
  for (const [docType, prefix] of [
    ["standard", ""],
    ["loose", "L-"],
    ["return", "RET-"],
    ["receipt", "RCP-"],
    ["purchase", "PUR-"],
    ["expense", "EXP-"],
  ] as const) {
    await query(
      `INSERT INTO pos.number_series (tenant_id, branch_id, doc_type, financial_year, prefix, last_no)
       VALUES ($1, $2, $3, $4, $5, 0)
       ON CONFLICT (tenant_id, branch_id, doc_type, financial_year) DO NOTHING`,
      [tenantId, branchId, docType, fy, prefix],
    );
  }
}

export async function connect(
  url = process.env.DATABASE_URL,
  folder = process.env.DATA_DIR || "data",
  unpooledUrl = url && url === process.env.DATABASE_URL
    ? process.env.DATABASE_URL_UNPOOLED
    : undefined,
): Promise<DB> {
  if (url) {
    if (unpooledUrl) {
      const client = new pg.Client({
        connectionString: unpooledUrl,
        connectionTimeoutMillis: 30000,
      });
      await client.connect();
      try {
        await client.query(schema);
        await seedDefaults(async (s, a) => (await client.query(s, a)).rows);
      } finally {
        await client.end();
      }
    }
    const pool = new pg.Pool({
      connectionString: url,
      max: 8,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 30000,
    });
    pool.on("error", (err) => {
      console.error("Postgres pool error", err.message);
    });
    if (!unpooledUrl) {
      await pool.query(schema);
      await seedDefaults(async (s, a) => (await pool.query(s, a)).rows);
    }
    return {
      query: async (sql, args) => (await pool.query(sql, args)).rows,
      close: () => pool.end(),
      tx: async (fn) => {
        const c = await pool.connect();
        let broken = false;
        try {
          await c.query("begin");
          const result = await fn(async (s, a) => (await c.query(s, a)).rows);
          await c.query("commit");
          return result;
        } catch (e) {
          await c.query("rollback").catch(() => {
            broken = true;
          });
          throw e;
        } finally {
          c.release(broken);
        }
      },
    };
  }
  if (folder !== "memory://")
    mkdirSync(resolve(folder), { recursive: true, mode: 0o700 });
  const db = new PGlite(folder);
  await db.exec(schema);
  await seedDefaults(async <T>(s: string, a?: any[]) => (await db.query<T>(s, a)).rows);
  return {
    query: async <T>(s: string, a?: any[]) => (await db.query<T>(s, a)).rows,
    tx: (fn) =>
      db.transaction((t) =>
        fn(async <T>(s: string, a?: any[]) => (await t.query<T>(s, a)).rows),
      ),
    close: () => db.close(),
  };
}
