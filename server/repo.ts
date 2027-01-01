import { createHash } from "node:crypto";
import type { Query } from "./db";
import {
  DEFAULT_BRANCH_CODE,
  DEFAULT_TENANT_SLUG,
  currentFinancialYear,
} from "./db";
import type { Bill, Item, Product, User } from "../src/model";

export type Ctx = {
  tenantId: string;
  branchId: string;
  bagUnitId: string;
  kgUnitId: string;
  methods: Map<string, string>;
};

export const uidOut = (id: string | number) => `usr_${id}`;
export const uidIn = (raw: string) => raw.replace(/^usr_/, "");
export const pidOut = (id: string | number) => `prd_${id}`;
export const pidIn = (raw: string) => raw.replace(/^prd_/, "");
export const hashToken = (s: string) =>
  createHash("sha256").update(s).digest("hex");

export async function getCtx(q: Query): Promise<Ctx> {
  const [tenant] = await q<{ id: string }>(
    `SELECT id FROM pos.tenants WHERE slug = $1`,
    [DEFAULT_TENANT_SLUG],
  );
  const [branch] = await q<{ id: string }>(
    `SELECT id FROM pos.branches WHERE tenant_id = $1 AND code = $2`,
    [tenant.id, DEFAULT_BRANCH_CODE],
  );
  const units = await q<{ id: string; code: string }>(
    `SELECT id, code FROM pos.units WHERE tenant_id = $1`,
    [tenant.id],
  );
  const methodsRows = await q<{ id: string; code: string }>(
    `SELECT id, code FROM pos.payment_methods WHERE tenant_id = $1`,
    [tenant.id],
  );
  const unitMap = new Map(units.map((u) => [u.code, u.id]));
  return {
    tenantId: tenant.id,
    branchId: branch.id,
    bagUnitId: unitMap.get("bag")!,
    kgUnitId: unitMap.get("kg")!,
    methods: new Map(methodsRows.map((m) => [m.code, m.id])),
  };
}

export async function nextDocNo(
  q: Query,
  ctx: Ctx,
  docType: "standard" | "loose" | "return" | "receipt" | "purchase" | "expense",
  isoDate?: string,
) {
  const fy = currentFinancialYear(isoDate);
  const [row] = await q<{ last_no: string; prefix: string }>(
    `INSERT INTO pos.number_series (tenant_id, branch_id, doc_type, financial_year, prefix, last_no)
     VALUES ($1, $2, $3, $4, $5, 1)
     ON CONFLICT (tenant_id, branch_id, doc_type, financial_year)
     DO UPDATE SET last_no = pos.number_series.last_no + 1
     RETURNING last_no, prefix`,
    [
      ctx.tenantId,
      ctx.branchId,
      docType,
      fy,
      docType === "loose"
        ? "L-"
        : docType === "receipt"
          ? "RCP-"
          : docType === "purchase"
            ? "PUR-"
            : docType === "expense"
              ? "EXP-"
              : docType === "return"
                ? "RET-"
                : "",
    ],
  );
  return { fy, no: Number(row.last_no), prefix: row.prefix };
}

export async function mapUsers(q: Query, ctx: Ctx, where = "", args: any[] = []) {
  const rows = await q<{
    id: string;
    mobile: string;
    name: string;
    role: "owner" | "cashier";
    is_active: boolean;
  }>(
    `SELECT u.id, u.mobile, u.name,
            CASE WHEN ub.role = 'owner' THEN 'owner' ELSE 'cashier' END as role,
            (u.is_active AND ub.is_active) as is_active
     FROM pos.users u
     JOIN pos.user_branches ub ON ub.user_id = u.id AND ub.tenant_id = $1 AND ub.branch_id = $2
     ${where}
     ORDER BY u.name`,
    [ctx.tenantId, ctx.branchId, ...args],
  );
  return rows.map(
    (r): User => ({
      id: uidOut(r.id),
      mobile: r.mobile,
      name: r.name,
      role: r.role,
      active: r.is_active,
    }),
  );
}

export async function listProducts(
  q: Query,
  ctx: Ctx,
  activeOnly = false,
): Promise<Product[]> {
  const rows = await q<{
    id: string;
    code: string;
    name_local: string;
    pack_weight_milli: number | null;
    image_url: string | null;
    bag_price: string | null;
    kg_price: string | null;
    is_active: boolean;
  }>(
    `SELECT p.id, p.code, p.name_local, p.pack_weight_milli, p.image_url, p.is_active,
       (SELECT pp.price_p FROM pos.product_prices pp
        WHERE pp.tenant_id = p.tenant_id AND pp.product_id = p.id AND pp.unit_id = $2 AND pp.effective_to IS NULL
        ORDER BY pp.effective_from DESC, pp.id DESC LIMIT 1) as bag_price,
       (SELECT pp.price_p FROM pos.product_prices pp
        WHERE pp.tenant_id = p.tenant_id AND pp.product_id = p.id AND pp.unit_id = $3 AND pp.effective_to IS NULL
        ORDER BY pp.effective_from DESC, pp.id DESC LIMIT 1) as kg_price
     FROM pos.products p
     WHERE p.tenant_id = $1 ${activeOnly ? "AND p.is_active" : ""}
     ORDER BY p.code`,
    [ctx.tenantId, ctx.bagUnitId, ctx.kgUnitId],
  );
  return rows.map((r) => ({
    id: pidOut(r.id),
    code: r.code,
    gu: r.name_local,
    weight: r.pack_weight_milli ?? 50000,
    bag: Number(r.bag_price ?? 0),
    kg: Number(r.kg_price ?? 0),
    imageUrl: r.image_url || undefined,
    active: r.is_active,
  }));
}

export async function saveProduct(
  q: Query,
  ctx: Ctx,
  rawId: string | undefined,
  p: {
    code: string;
    gu: string;
    weight: number;
    bag: number;
    kg: number;
    imageUrl?: string;
    active: boolean;
  },
): Promise<Product> {
  let code = p.code;
  if (!rawId && !code) {
    const [{ n }] = await q<{ n: number }>(
      `SELECT coalesce(max(code::int), 0) + 1 as n
       FROM pos.products WHERE tenant_id = $1 AND code ~ '^[0-9]+$'`,
      [ctx.tenantId],
    );
    code = String(n).padStart(3, "0");
  }
  const dbId = rawId ? pidIn(rawId) : undefined;
  const imgVal = p.imageUrl === undefined ? undefined : p.imageUrl.trim() || null;
  const [row] = dbId
    ? await q<{ id: string }>(
        imgVal === undefined
          ? `UPDATE pos.products
             SET code = coalesce(nullif($3, ''), code),
                 name_local = $4,
                 pack_weight_milli = $5,
                 is_active = $6
             WHERE tenant_id = $1 AND id = $2
             RETURNING id`
          : `UPDATE pos.products
             SET code = coalesce(nullif($3, ''), code),
                 name_local = $4,
                 pack_weight_milli = $5,
                 is_active = $6,
                 image_url = $7
             WHERE tenant_id = $1 AND id = $2
             RETURNING id`,
        imgVal === undefined
          ? [ctx.tenantId, dbId, code, p.gu, p.weight, p.active]
          : [ctx.tenantId, dbId, code, p.gu, p.weight, p.active, imgVal],
      )
    : await q<{ id: string }>(
        `INSERT INTO pos.products (tenant_id, code, name_local, pack_weight_milli, is_active, image_url)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [ctx.tenantId, code, p.gu, p.weight, p.active, imgVal ?? null],
      );
  if (!row) throw new Error("MISSING");

  const upsertPrice = async (unitId: string, price: number) => {
    const [cur] = await q<{ id: string; price_p: string }>(
      `SELECT id, price_p FROM pos.product_prices
       WHERE tenant_id = $1 AND product_id = $2 AND unit_id = $3 AND effective_to IS NULL
       ORDER BY effective_from DESC, id DESC LIMIT 1`,
      [ctx.tenantId, row.id, unitId],
    );
    if (cur && Number(cur.price_p) === price) return;
    if (cur) {
      await q(
        `UPDATE pos.product_prices SET effective_to = now() WHERE id = $1`,
        [cur.id],
      );
    }
    await q(
      `INSERT INTO pos.product_prices (tenant_id, product_id, unit_id, price_p)
       VALUES ($1, $2, $3, $4)`,
      [ctx.tenantId, row.id, unitId, price],
    );
  };
  await upsertPrice(ctx.bagUnitId, p.bag);
  await upsertPrice(ctx.kgUnitId, p.kg);

  const [saved] = await listProducts(q, ctx, false).then((all) =>
    all.filter((x) => x.id === pidOut(row.id)),
  );
  return saved;
}

export async function hydrateBills(
  q: Query,
  ctx: Ctx,
  billRows: Array<{
    id: string;
    idempotency_key: string;
    bill_no: string;
    bill_date: string | Date;
    created_at: string | Date;
    created_by: string;
    staff: string;
    total_p: string;
  }>,
): Promise<Bill[]> {
  if (!billRows.length) return [];
  const ids = billRows.map((b) => b.id);

  const itemRows = await q<{
    bill_id: string;
    product_id: string;
    code: string;
    name_local: string;
    unit_code: "bag" | "kg";
    qty_milli: string;
    pack_weight_milli: number | null;
    standard_rate_p: string;
    applied_rate_p: string;
    line_total_p: string;
    is_exact_amount: boolean;
  }>(
    `SELECT bi.bill_id, bi.product_id, p.code, p.name_local, u.code as unit_code,
            bi.qty_milli, bi.pack_weight_milli, bi.standard_rate_p, bi.applied_rate_p,
            bi.line_total_p, bi.is_exact_amount
     FROM pos.sales_bill_items bi
     JOIN pos.products p ON p.tenant_id = bi.tenant_id AND p.id = bi.product_id
     JOIN pos.units u ON u.tenant_id = bi.tenant_id AND u.id = bi.unit_id
     WHERE bi.tenant_id = $1 AND bi.bill_id = ANY($2::bigint[])
     ORDER BY bi.bill_id, bi.line_no`,
    [ctx.tenantId, ids],
  );

  const payRows = await q<{
    sales_bill_id: string;
    method_type: "cash" | "upi" | "bank";
    amount_p: string;
    payer_name: string | null;
  }>(
    `SELECT py.sales_bill_id, pm.method_type, py.amount_p, py.payer_name
     FROM pos.payments py
     JOIN pos.payment_methods pm ON pm.tenant_id = py.tenant_id AND pm.id = py.payment_method_id
     WHERE py.tenant_id = $1 AND py.sales_bill_id = ANY($2::bigint[])`,
    [ctx.tenantId, ids],
  );

  const itemsByBill = new Map<string, Item[]>();
  for (const r of itemRows) {
    const arr = itemsByBill.get(r.bill_id) || [];
    const item: Item = {
      id: pidOut(r.product_id),
      code: r.code,
      gu: r.name_local,
      unit: r.unit_code,
      qty: Number(r.qty_milli),
      rate: Number(r.applied_rate_p),
      standard: Number(r.standard_rate_p),
      amount: Number(r.line_total_p),
      ...(r.pack_weight_milli ? { weight: r.pack_weight_milli } : {}),
      ...(r.is_exact_amount ? { exact: Number(r.line_total_p) } : {}),
    };
    arr.push(item);
    itemsByBill.set(r.bill_id, arr);
  }

  const payByBill = new Map<string, { cash: number; online: number; name: string }>();
  for (const p of payRows) {
    const cur = payByBill.get(p.sales_bill_id) || { cash: 0, online: 0, name: "" };
    if (p.method_type === "cash") cur.cash += Number(p.amount_p);
    else {
      cur.online += Number(p.amount_p);
      if (p.payer_name && !cur.name) cur.name = p.payer_name;
    }
    payByBill.set(p.sales_bill_id, cur);
  }

  return billRows.map((b) => {
    const pay = payByBill.get(b.id) || { cash: 0, online: 0, name: "" };
    return {
      op: b.idempotency_key,
      no: Number(b.bill_no),
      date: new Date(b.created_at).toISOString(),
      staff: b.staff,
      staffId: uidOut(b.created_by),
      total: Number(b.total_p),
      cash: pay.cash,
      online: pay.online,
      name: pay.name,
      items: itemsByBill.get(b.id) || [],
    };
  });
}

export async function selectBills(
  q: Query,
  ctx: Ctx,
  whereSql: string,
  args: any[],
  orderSql = "ORDER BY b.bill_date ASC, b.bill_no ASC",
  limitSql = "",
) {
  const rows = await q<{
    id: string;
    idempotency_key: string;
    bill_no: string;
    bill_date: string | Date;
    created_at: string | Date;
    created_by: string;
    staff: string;
    total_p: string;
  }>(
    `SELECT b.id, b.idempotency_key, b.bill_no, b.bill_date, b.created_at,
            b.created_by, u.name as staff, b.total_p
     FROM pos.sales_bills b
     JOIN pos.users u ON u.id = b.created_by
     WHERE b.tenant_id = $1 AND b.branch_id = $2 ${whereSql}
     ${orderSql}
     ${limitSql}`,
    [ctx.tenantId, ctx.branchId, ...args],
  );
  return hydrateBills(q, ctx, rows);
}

export async function logAudit(
  q: Query,
  ctx: Ctx,
  entityType: string,
  entityId: string | number,
  action: "create" | "update" | "cancel" | "delete",
  actorUserId: string,
  changes: Record<string, any> = {},
  reason?: string,
) {
  await q(
    `INSERT INTO pos.audit_logs (tenant_id, entity_type, entity_id, action, actor_user_id, reason, changes)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [ctx.tenantId, entityType, entityId, action, actorUserId, reason || null, JSON.stringify(changes)],
  );
}
