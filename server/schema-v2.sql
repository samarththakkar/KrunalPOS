-- KrunalPOS SaaS v2 Normalized PostgreSQL Schema (1NF -> BCNF)
-- Schema: pos (keeps legacy public.* tables completely untouched until cutover)
-- Money: BIGINT integer paise (1 INR = 100 paise)
-- Quantity / Weight: BIGINT integer milli-units (1 bag = 1000, 1 kg = 1000 g)

CREATE SCHEMA IF NOT EXISTS pos;

-- =========================================================
-- 1. SAAS & SHOP SETUP
-- =========================================================
CREATE TABLE IF NOT EXISTS pos.plans (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price_monthly_p BIGINT NOT NULL DEFAULT 0 CHECK (price_monthly_p >= 0),
  price_yearly_p BIGINT NOT NULL DEFAULT 0 CHECK (price_yearly_p >= 0),
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  limits JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pos.tenants (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  currency TEXT NOT NULL DEFAULT 'INR',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pos.subscriptions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES pos.tenants(id) ON DELETE RESTRICT,
  plan_id BIGINT NOT NULL REFERENCES pos.plans(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('trialing', 'active', 'past_due', 'suspended', 'cancelled')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  trial_ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_subscriptions_tenant ON pos.subscriptions(tenant_id, status);

CREATE TABLE IF NOT EXISTS pos.branches (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES pos.tenants(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT,
  mobile TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code),
  UNIQUE (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS pos.tenant_settings (
  tenant_id BIGINT NOT NULL REFERENCES pos.tenants(id) ON DELETE RESTRICT,
  setting_key TEXT NOT NULL,
  setting_value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, setting_key)
);

CREATE TABLE IF NOT EXISTS pos.number_series (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  branch_id BIGINT NOT NULL,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('standard', 'loose', 'return', 'receipt', 'purchase', 'expense')),
  financial_year TEXT NOT NULL,
  prefix TEXT NOT NULL DEFAULT '',
  last_no BIGINT NOT NULL DEFAULT 0 CHECK (last_no >= 0),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES pos.branches(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, branch_id, doc_type, financial_year)
);

-- =========================================================
-- 2. USERS & ACCESS
-- =========================================================
CREATE TABLE IF NOT EXISTS pos.users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  mobile TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pos.user_branches (
  user_id BIGINT NOT NULL REFERENCES pos.users(id) ON DELETE RESTRICT,
  tenant_id BIGINT NOT NULL,
  branch_id BIGINT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'cashier')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY (user_id, branch_id),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES pos.branches(tenant_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS pos.user_sessions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES pos.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device_name TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_user_sessions_user ON pos.user_sessions(user_id) WHERE revoked_at IS NULL;

-- =========================================================
-- 3. CUSTOMERS & SUPPLIERS
-- =========================================================
CREATE TABLE IF NOT EXISTS pos.customers (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES pos.tenants(id) ON DELETE RESTRICT,
  mobile TEXT,
  name TEXT NOT NULL,
  address TEXT,
  credit_limit_p BIGINT CHECK (credit_limit_p IS NULL OR credit_limit_p >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_customers_mobile
  ON pos.customers(tenant_id, mobile) WHERE mobile IS NOT NULL;

CREATE TABLE IF NOT EXISTS pos.suppliers (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES pos.tenants(id) ON DELETE RESTRICT,
  mobile TEXT,
  name TEXT NOT NULL,
  company_name TEXT,
  address TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_suppliers_mobile
  ON pos.suppliers(tenant_id, mobile) WHERE mobile IS NOT NULL;

-- =========================================================
-- 4. PRODUCTS & PRICING
-- =========================================================
CREATE TABLE IF NOT EXISTS pos.units (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES pos.tenants(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  label_en TEXT NOT NULL,
  label_local TEXT NOT NULL,
  precision_scale SMALLINT NOT NULL DEFAULT 0 CHECK (precision_scale BETWEEN 0 AND 3),
  UNIQUE (tenant_id, code),
  UNIQUE (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS pos.products (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES pos.tenants(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  name_en TEXT,
  name_local TEXT NOT NULL,
  pack_weight_milli INT CHECK (pack_weight_milli IS NULL OR pack_weight_milli > 0),
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code),
  UNIQUE (tenant_id, id)
);
ALTER TABLE pos.products ADD COLUMN IF NOT EXISTS image_url TEXT;

CREATE TABLE IF NOT EXISTS pos.product_prices (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  product_id BIGINT NOT NULL,
  unit_id BIGINT NOT NULL,
  price_p BIGINT NOT NULL CHECK (price_p >= 0),
  effective_from TIMESTAMPTZ NOT NULL DEFAULT now(),
  effective_to TIMESTAMPTZ,
  FOREIGN KEY (tenant_id, product_id) REFERENCES pos.products(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, unit_id) REFERENCES pos.units(tenant_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_pos_product_prices_lookup
  ON pos.product_prices(tenant_id, product_id, unit_id, effective_from DESC);

-- =========================================================
-- 5. SALES & DEBT RECEIPTS
-- =========================================================
CREATE TABLE IF NOT EXISTS pos.sales_bills (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  branch_id BIGINT NOT NULL,
  idempotency_key TEXT NOT NULL,
  doc_type TEXT NOT NULL DEFAULT 'standard' CHECK (doc_type IN ('standard', 'loose', 'return')),
  financial_year TEXT NOT NULL,
  bill_no BIGINT NOT NULL CHECK (bill_no > 0),
  bill_date DATE NOT NULL,
  customer_id BIGINT,
  created_by BIGINT NOT NULL REFERENCES pos.users(id) ON DELETE RESTRICT,
  total_p BIGINT NOT NULL CHECK (total_p > 0),
  paid_p BIGINT NOT NULL DEFAULT 0 CHECK (paid_p >= 0),
  due_p BIGINT NOT NULL DEFAULT 0 CHECK (due_p >= 0),
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'cancelled')),
  note TEXT,
  cancelled_by BIGINT REFERENCES pos.users(id) ON DELETE RESTRICT,
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (due_p = total_p - paid_p),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES pos.branches(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, customer_id) REFERENCES pos.customers(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, idempotency_key),
  UNIQUE (tenant_id, branch_id, doc_type, financial_year, bill_no)
);
CREATE INDEX IF NOT EXISTS idx_pos_sales_bills_date
  ON pos.sales_bills(tenant_id, branch_id, bill_date, bill_no) WHERE status = 'posted';
CREATE INDEX IF NOT EXISTS idx_pos_sales_bills_customer
  ON pos.sales_bills(tenant_id, customer_id, bill_date DESC) WHERE customer_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS pos.sales_bill_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  bill_id BIGINT NOT NULL,
  line_no INT NOT NULL CHECK (line_no > 0),
  product_id BIGINT NOT NULL,
  unit_id BIGINT NOT NULL,
  qty_milli BIGINT NOT NULL CHECK (qty_milli > 0),
  pack_weight_milli INT CHECK (pack_weight_milli IS NULL OR pack_weight_milli > 0),
  standard_rate_p BIGINT NOT NULL CHECK (standard_rate_p >= 0),
  applied_rate_p BIGINT NOT NULL CHECK (applied_rate_p > 0),
  line_total_p BIGINT NOT NULL CHECK (line_total_p > 0),
  is_exact_amount BOOLEAN NOT NULL DEFAULT false,
  FOREIGN KEY (tenant_id, bill_id) REFERENCES pos.sales_bills(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, product_id) REFERENCES pos.products(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, unit_id) REFERENCES pos.units(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (bill_id, line_no)
);
CREATE INDEX IF NOT EXISTS idx_pos_sales_bill_items_product
  ON pos.sales_bill_items(tenant_id, product_id, bill_id);

CREATE TABLE IF NOT EXISTS pos.debt_receipts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  branch_id BIGINT NOT NULL,
  idempotency_key TEXT NOT NULL,
  financial_year TEXT NOT NULL,
  receipt_no BIGINT NOT NULL CHECK (receipt_no > 0),
  receipt_date DATE NOT NULL,
  customer_id BIGINT NOT NULL,
  received_by BIGINT NOT NULL REFERENCES pos.users(id) ON DELETE RESTRICT,
  total_amount_p BIGINT NOT NULL CHECK (total_amount_p > 0),
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'cancelled')),
  note TEXT,
  cancelled_by BIGINT REFERENCES pos.users(id) ON DELETE RESTRICT,
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES pos.branches(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, customer_id) REFERENCES pos.customers(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, idempotency_key),
  UNIQUE (tenant_id, branch_id, financial_year, receipt_no)
);
CREATE INDEX IF NOT EXISTS idx_pos_debt_receipts_customer
  ON pos.debt_receipts(tenant_id, customer_id, receipt_date DESC) WHERE status = 'posted';

-- =========================================================
-- 6. PURCHASES & INVENTORY
-- =========================================================
CREATE TABLE IF NOT EXISTS pos.purchase_bills (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  branch_id BIGINT NOT NULL,
  supplier_id BIGINT NOT NULL,
  supplier_bill_no TEXT NOT NULL,
  bill_date DATE NOT NULL,
  created_by BIGINT NOT NULL REFERENCES pos.users(id) ON DELETE RESTRICT,
  subtotal_p BIGINT NOT NULL CHECK (subtotal_p >= 0),
  transport_p BIGINT NOT NULL DEFAULT 0 CHECK (transport_p >= 0),
  hamali_p BIGINT NOT NULL DEFAULT 0 CHECK (hamali_p >= 0),
  total_p BIGINT NOT NULL CHECK (total_p > 0),
  paid_p BIGINT NOT NULL DEFAULT 0 CHECK (paid_p >= 0),
  due_p BIGINT NOT NULL DEFAULT 0 CHECK (due_p >= 0),
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'cancelled')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (due_p = total_p - paid_p),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES pos.branches(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, supplier_id) REFERENCES pos.suppliers(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, supplier_id, supplier_bill_no)
);

CREATE TABLE IF NOT EXISTS pos.purchase_bill_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  purchase_bill_id BIGINT NOT NULL,
  line_no INT NOT NULL CHECK (line_no > 0),
  product_id BIGINT NOT NULL,
  unit_id BIGINT NOT NULL,
  qty_milli BIGINT NOT NULL CHECK (qty_milli > 0),
  cost_rate_p BIGINT NOT NULL CHECK (cost_rate_p >= 0),
  line_total_p BIGINT NOT NULL CHECK (line_total_p >= 0),
  FOREIGN KEY (tenant_id, purchase_bill_id) REFERENCES pos.purchase_bills(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, product_id) REFERENCES pos.products(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, unit_id) REFERENCES pos.units(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (purchase_bill_id, line_no)
);

CREATE TABLE IF NOT EXISTS pos.stock_movements (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  branch_id BIGINT NOT NULL,
  product_id BIGINT NOT NULL,
  unit_id BIGINT NOT NULL,
  qty_milli BIGINT NOT NULL CHECK (qty_milli <> 0),
  movement_type TEXT NOT NULL CHECK (movement_type IN ('purchase', 'sale', 'sale_cancel', 'bag_to_loose', 'adjustment', 'return')),
  ref_type TEXT NOT NULL,
  ref_id BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES pos.branches(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, product_id) REFERENCES pos.products(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, unit_id) REFERENCES pos.units(tenant_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_pos_stock_movements_product
  ON pos.stock_movements(tenant_id, branch_id, product_id, created_at DESC);

-- =========================================================
-- 7. MONEY, EXPENSES & AUDIT
-- =========================================================
CREATE TABLE IF NOT EXISTS pos.payment_methods (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES pos.tenants(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  method_type TEXT NOT NULL CHECK (method_type IN ('cash', 'upi', 'bank')),
  is_default BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (tenant_id, code),
  UNIQUE (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS pos.expense_categories (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES pos.tenants(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (tenant_id, name),
  UNIQUE (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS pos.expenses (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  branch_id BIGINT NOT NULL,
  category_id BIGINT NOT NULL,
  created_by BIGINT NOT NULL REFERENCES pos.users(id) ON DELETE RESTRICT,
  expense_date DATE NOT NULL,
  amount_p BIGINT NOT NULL CHECK (amount_p > 0),
  note TEXT,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES pos.branches(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, category_id) REFERENCES pos.expense_categories(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_pos_expenses_date
  ON pos.expenses(tenant_id, branch_id, expense_date) WHERE status = 'posted';

CREATE TABLE IF NOT EXISTS pos.payments (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  branch_id BIGINT NOT NULL,
  payment_method_id BIGINT NOT NULL,
  sales_bill_id BIGINT,
  debt_receipt_id BIGINT,
  purchase_bill_id BIGINT,
  expense_id BIGINT,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  amount_p BIGINT NOT NULL CHECK (amount_p > 0),
  payer_name TEXT,
  reference_no TEXT,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(sales_bill_id, debt_receipt_id, purchase_bill_id, expense_id) = 1),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES pos.branches(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, payment_method_id) REFERENCES pos.payment_methods(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, sales_bill_id) REFERENCES pos.sales_bills(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, debt_receipt_id) REFERENCES pos.debt_receipts(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, purchase_bill_id) REFERENCES pos.purchase_bills(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, expense_id) REFERENCES pos.expenses(tenant_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_pos_payments_method_date
  ON pos.payments(tenant_id, branch_id, payment_method_id, paid_at);
CREATE INDEX IF NOT EXISTS idx_pos_payments_bill
  ON pos.payments(sales_bill_id) WHERE sales_bill_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pos_payments_receipt
  ON pos.payments(debt_receipt_id) WHERE debt_receipt_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS pos.daily_closings (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  branch_id BIGINT NOT NULL,
  closing_date DATE NOT NULL,
  opening_cash_p BIGINT NOT NULL DEFAULT 0,
  cash_in_p BIGINT NOT NULL DEFAULT 0,
  cash_out_p BIGINT NOT NULL DEFAULT 0,
  expected_cash_p BIGINT NOT NULL DEFAULT 0,
  actual_cash_p BIGINT NOT NULL DEFAULT 0,
  diff_p BIGINT NOT NULL DEFAULT 0,
  closed_by BIGINT NOT NULL REFERENCES pos.users(id) ON DELETE RESTRICT,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES pos.branches(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, branch_id, closing_date)
);

CREATE TABLE IF NOT EXISTS pos.audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES pos.tenants(id) ON DELETE RESTRICT,
  entity_type TEXT NOT NULL,
  entity_id BIGINT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'cancel', 'delete')),
  actor_user_id BIGINT NOT NULL REFERENCES pos.users(id) ON DELETE RESTRICT,
  reason TEXT,
  changes JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_audit_logs_entity
  ON pos.audit_logs(tenant_id, entity_type, entity_id, created_at DESC);
