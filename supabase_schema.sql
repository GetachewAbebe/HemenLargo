-- Sukie POS Supabase schema and security migration.
-- Safe to run on the previous single-shop schema; existing rows are assigned
-- to the legacy shop UUID below and require an explicit owner membership.

CREATE TABLE IF NOT EXISTS shops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shop_members (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'cashier')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION current_shop_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT shop_id
  FROM public.shop_members
  WHERE user_id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION current_shop_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT role
  FROM public.shop_members
  WHERE user_id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION is_shop_owner()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(public.current_shop_role() = 'owner', FALSE)
$$;

CREATE OR REPLACE FUNCTION ensure_user_shop(p_shop_name TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_shop_id UUID;
  v_shop_name TEXT := COALESCE(NULLIF(BTRIM(p_shop_name), ''), 'Sukie Liquid Soap');
  v_full_name TEXT := COALESCE(auth.jwt() -> 'user_metadata' ->> 'full_name', '');
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_user_id::TEXT, 0));

  SELECT shop_id INTO v_shop_id
  FROM public.shop_members
  WHERE user_id = v_user_id;

  IF v_shop_id IS NULL THEN
    INSERT INTO public.shops (name) VALUES (v_shop_name) RETURNING id INTO v_shop_id;
    INSERT INTO public.shop_members (user_id, shop_id, role)
    VALUES (v_user_id, v_shop_id, 'owner');
    INSERT INTO public.shop_config (id, shop_id, shop_name, store_name, owner_name)
    VALUES (v_shop_id::TEXT, v_shop_id, v_shop_name, v_shop_name, v_full_name)
    ON CONFLICT (shop_id, id) DO NOTHING;
  END IF;

  RETURN v_shop_id;
END;
$$;

CREATE TABLE IF NOT EXISTS products (
  id TEXT NOT NULL,
  shop_id UUID NOT NULL DEFAULT public.current_shop_id() REFERENCES shops(id),
  name TEXT NOT NULL,
  local_name TEXT,
  category TEXT DEFAULT 'General Cleanser',
  scent TEXT,
  color TEXT DEFAULT '#0d9488',
  icon_emoji TEXT DEFAULT '🧴',
  price_per_liter NUMERIC NOT NULL DEFAULT 60,
  price_per_half_liter NUMERIC,
  cost_per_liter NUMERIC NOT NULL DEFAULT 35,
  stock_liters NUMERIC NOT NULL DEFAULT 100,
  min_stock_alert NUMERIC DEFAULT 40,
  sold_liters NUMERIC DEFAULT 0,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (shop_id, id)
);

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS price_per_half_liter NUMERIC;

CREATE TABLE IF NOT EXISTS sales (
  id TEXT NOT NULL,
  shop_id UUID NOT NULL DEFAULT public.current_shop_id() REFERENCES shops(id),
  invoice_number TEXT,
  date TIMESTAMPTZ DEFAULT NOW(),
  customer_name TEXT DEFAULT 'Walk-in Customer',
  customer_phone TEXT DEFAULT 'N/A',
  payment_method TEXT DEFAULT 'Cash',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC NOT NULL DEFAULT 0,
  discount NUMERIC DEFAULT 0,
  total NUMERIC NOT NULL DEFAULT 0,
  total_amount NUMERIC NOT NULL DEFAULT 0,
  total_cost NUMERIC DEFAULT 0,
  profit NUMERIC DEFAULT 0,
  total_liters NUMERIC NOT NULL DEFAULT 0,
  cash_tendered NUMERIC,
  change_due NUMERIC,
  note TEXT,
  notes TEXT,
  credit_due_date TEXT,
  payment_status TEXT DEFAULT 'paid',
  pricing_tier TEXT DEFAULT 'retail',
  status TEXT DEFAULT 'Completed',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (shop_id, id)
);

CREATE TABLE IF NOT EXISTS debts (
  id TEXT NOT NULL,
  shop_id UUID NOT NULL DEFAULT public.current_shop_id() REFERENCES shops(id),
  customer_name TEXT NOT NULL,
  customer_phone TEXT DEFAULT 'N/A',
  sale_id TEXT,
  date TIMESTAMPTZ DEFAULT NOW(),
  total_amount NUMERIC NOT NULL DEFAULT 0,
  paid_amount NUMERIC DEFAULT 0,
  remaining_balance NUMERIC NOT NULL DEFAULT 0,
  due_date TEXT,
  status TEXT DEFAULT 'Unpaid',
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (shop_id, id)
);

CREATE TABLE IF NOT EXISTS debt_payments (
  id TEXT NOT NULL,
  shop_id UUID NOT NULL DEFAULT public.current_shop_id() REFERENCES shops(id),
  debt_id TEXT NOT NULL,
  amount NUMERIC NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL DEFAULT 'Cash',
  note TEXT NOT NULL DEFAULT '',
  date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (shop_id, id)
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT NOT NULL,
  shop_id UUID NOT NULL DEFAULT public.current_shop_id() REFERENCES shops(id),
  title TEXT NOT NULL,
  category TEXT DEFAULT 'Supplies',
  amount NUMERIC NOT NULL DEFAULT 0,
  payment_method TEXT DEFAULT 'Cash',
  date TEXT,
  note TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (shop_id, id)
);

CREATE TABLE IF NOT EXISTS shop_config (
  id TEXT NOT NULL DEFAULT 'default_config',
  shop_id UUID NOT NULL DEFAULT public.current_shop_id() REFERENCES shops(id),
  shop_name TEXT DEFAULT 'Sukie Liquid Soap',
  store_name TEXT DEFAULT 'Sukie Liquid Soap',
  tagline TEXT DEFAULT 'Bulk Refill & Quality Cleansers',
  owner_name TEXT DEFAULT 'Getachew',
  phone TEXT DEFAULT '+251 91 100 0000',
  address TEXT DEFAULT 'Addis Ababa, Ethiopia',
  location TEXT DEFAULT 'Addis Ababa, Ethiopia',
  currency TEXT DEFAULT 'ETB',
  calendar_system TEXT DEFAULT 'ethiopian',
  calendar_style TEXT DEFAULT 'amharic',
  receipt_footer TEXT DEFAULT 'Thank you for shopping with us! አመሰግናለሁ!',
  tax_rate NUMERIC DEFAULT 0,
  vat_percent NUMERIC DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (shop_id, id)
);

-- Tables created by an older version of the app are skipped by CREATE TABLE IF NOT EXISTS,
-- so add any column the app now uses. Without this, saves fail with errors such as
-- 'column "local_name" of relation "products" does not exist'.
ALTER TABLE products ADD COLUMN IF NOT EXISTS id TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS local_name TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'General Cleanser';
ALTER TABLE products ADD COLUMN IF NOT EXISTS scent TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS color TEXT DEFAULT '#0d9488';
ALTER TABLE products ADD COLUMN IF NOT EXISTS icon_emoji TEXT DEFAULT '🧴';
ALTER TABLE products ADD COLUMN IF NOT EXISTS price_per_liter NUMERIC NOT NULL DEFAULT 60;
ALTER TABLE products ADD COLUMN IF NOT EXISTS price_per_half_liter NUMERIC;
ALTER TABLE products ADD COLUMN IF NOT EXISTS cost_per_liter NUMERIC NOT NULL DEFAULT 35;
ALTER TABLE products ADD COLUMN IF NOT EXISTS stock_liters NUMERIC NOT NULL DEFAULT 100;
ALTER TABLE products ADD COLUMN IF NOT EXISTS min_stock_alert NUMERIC DEFAULT 40;
ALTER TABLE products ADD COLUMN IF NOT EXISTS sold_liters NUMERIC DEFAULT 0;
ALTER TABLE products ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE sales ADD COLUMN IF NOT EXISTS id TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS invoice_number TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS date TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_name TEXT DEFAULT 'Walk-in Customer';
ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_phone TEXT DEFAULT 'N/A';
ALTER TABLE sales ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'Cash';
ALTER TABLE sales ADD COLUMN IF NOT EXISTS items JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS subtotal NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS discount NUMERIC DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS total NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS total_amount NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS total_cost NUMERIC DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS profit NUMERIC DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS total_liters NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS cash_tendered NUMERIC;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS change_due NUMERIC;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS note TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS credit_due_date TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'paid';
ALTER TABLE sales ADD COLUMN IF NOT EXISTS pricing_tier TEXT DEFAULT 'retail';
ALTER TABLE sales ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Completed';
ALTER TABLE sales ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE debts ADD COLUMN IF NOT EXISTS id TEXT;
ALTER TABLE debts ADD COLUMN IF NOT EXISTS customer_name TEXT;
ALTER TABLE debts ADD COLUMN IF NOT EXISTS customer_phone TEXT DEFAULT 'N/A';
ALTER TABLE debts ADD COLUMN IF NOT EXISTS sale_id TEXT;
ALTER TABLE debts ADD COLUMN IF NOT EXISTS date TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE debts ADD COLUMN IF NOT EXISTS total_amount NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE debts ADD COLUMN IF NOT EXISTS paid_amount NUMERIC DEFAULT 0;
ALTER TABLE debts ADD COLUMN IF NOT EXISTS remaining_balance NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE debts ADD COLUMN IF NOT EXISTS due_date TEXT;
ALTER TABLE debts ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Unpaid';
ALTER TABLE debts ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE debts ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE debt_payments ADD COLUMN IF NOT EXISTS id TEXT;
ALTER TABLE debt_payments ADD COLUMN IF NOT EXISTS debt_id TEXT;
ALTER TABLE debt_payments ADD COLUMN IF NOT EXISTS amount NUMERIC CHECK (amount > 0);
ALTER TABLE debt_payments ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'Cash';
ALTER TABLE debt_payments ADD COLUMN IF NOT EXISTS note TEXT NOT NULL DEFAULT '';
ALTER TABLE debt_payments ADD COLUMN IF NOT EXISTS date TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE debt_payments ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE expenses ADD COLUMN IF NOT EXISTS id TEXT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'Supplies';
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS amount NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'Cash';
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS date TEXT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS note TEXT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS id TEXT NOT NULL DEFAULT 'default_config';
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS shop_name TEXT DEFAULT 'Sukie Liquid Soap';
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS store_name TEXT DEFAULT 'Sukie Liquid Soap';
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS tagline TEXT DEFAULT 'Bulk Refill & Quality Cleansers';
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS owner_name TEXT DEFAULT 'Getachew';
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT '+251 91 100 0000';
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS address TEXT DEFAULT 'Addis Ababa, Ethiopia';
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS location TEXT DEFAULT 'Addis Ababa, Ethiopia';
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'ETB';
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS calendar_system TEXT DEFAULT 'ethiopian';
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS calendar_style TEXT DEFAULT 'amharic';
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS receipt_footer TEXT DEFAULT 'Thank you for shopping with us! አመሰግናለሁ!';
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS tax_rate NUMERIC DEFAULT 0;
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS vat_percent NUMERIC DEFAULT 0;
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE shop_config ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Older tables can also have required columns this app never fills (for example an old
-- product_name). Let them be empty so they cannot block saves; their data is kept.
DO $$
DECLARE
  v_spec RECORD;
  v_column RECORD;
BEGIN
  FOR v_spec IN
    SELECT * FROM (VALUES
      ('products', ARRAY['id', 'shop_id', 'name', 'local_name', 'category', 'scent', 'color', 'icon_emoji', 'price_per_liter', 'price_per_half_liter', 'cost_per_liter', 'stock_liters', 'min_stock_alert', 'sold_liters', 'description', 'created_at']),
      ('sales', ARRAY['id', 'shop_id', 'invoice_number', 'date', 'customer_name', 'customer_phone', 'payment_method', 'items', 'subtotal', 'discount', 'total', 'total_amount', 'total_cost', 'profit', 'total_liters', 'cash_tendered', 'change_due', 'note', 'notes', 'credit_due_date', 'payment_status', 'pricing_tier', 'status', 'created_at']),
      ('debts', ARRAY['id', 'shop_id', 'customer_name', 'customer_phone', 'sale_id', 'date', 'total_amount', 'paid_amount', 'remaining_balance', 'due_date', 'status', 'notes', 'created_at']),
      ('debt_payments', ARRAY['id', 'shop_id', 'debt_id', 'amount', 'payment_method', 'note', 'date', 'created_at']),
      ('expenses', ARRAY['id', 'shop_id', 'title', 'category', 'amount', 'payment_method', 'date', 'note', 'notes', 'created_at']),
      ('shop_config', ARRAY['id', 'shop_id', 'shop_name', 'store_name', 'tagline', 'owner_name', 'phone', 'address', 'location', 'currency', 'calendar_system', 'calendar_style', 'receipt_footer', 'tax_rate', 'vat_percent', 'created_at', 'updated_at'])
    ) AS spec(table_name, columns)
  LOOP
    FOR v_column IN
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = v_spec.table_name
        AND is_nullable = 'NO'
        AND column_default IS NULL
        AND is_identity = 'NO'
        AND NOT (column_name::TEXT = ANY (v_spec.columns::TEXT[]))
    LOOP
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I DROP NOT NULL', v_spec.table_name, v_column.column_name);
    END LOOP;
  END LOOP;
END;
$$;

-- Backfill pre-tenant deployments into a fixed legacy shop, preserving every row.
-- Drop the debt_payments -> debts FK first so the primary keys below can be rebuilt on re-runs.
DO $$
BEGIN
  IF to_regclass('public.debt_payments') IS NOT NULL THEN
    ALTER TABLE public.debt_payments DROP CONSTRAINT IF EXISTS debt_payments_debt_shop_fkey;
  END IF;
END;
$$;

INSERT INTO shops (id, name)
VALUES ('11111111-1111-4111-8111-111111111111', 'Legacy Sukie Shop')
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['products', 'sales', 'debts', 'expenses', 'shop_config', 'debt_payments']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS shop_id UUID', v_table);
    EXECUTE format(
      'UPDATE public.%I SET shop_id = %L::UUID WHERE shop_id IS NULL',
      v_table,
      '11111111-1111-4111-8111-111111111111'
    );
    EXECUTE format(
      'ALTER TABLE public.%I ALTER COLUMN shop_id SET DEFAULT public.current_shop_id()',
      v_table
    );
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN shop_id SET NOT NULL', v_table);
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', v_table, v_table || '_pkey');
    EXECUTE format(
      'ALTER TABLE public.%I ADD CONSTRAINT %I PRIMARY KEY (shop_id, id)',
      v_table,
      v_table || '_pkey'
    );
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint
      WHERE conrelid = format('public.%I', v_table)::REGCLASS
        AND conname = v_table || '_shop_id_fkey'
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (shop_id) REFERENCES public.shops(id)',
        v_table,
        v_table || '_shop_id_fkey'
      );
    END IF;
  END LOOP;
END;
$$;

ALTER TABLE debt_payments DROP CONSTRAINT IF EXISTS debt_payments_debt_shop_fkey;
ALTER TABLE debt_payments DROP CONSTRAINT IF EXISTS debt_payments_debt_id_fkey;
ALTER TABLE debt_payments
  ADD CONSTRAINT debt_payments_debt_shop_fkey
  FOREIGN KEY (shop_id, debt_id) REFERENCES debts(shop_id, id) ON DELETE CASCADE;

-- Append-only audit trail. Rows are written only by SECURITY DEFINER code;
-- owners can read their shop's history, nobody can edit or delete it via the API.
CREATE TABLE IF NOT EXISTS audit_log (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  user_id UUID DEFAULT auth.uid(),
  action TEXT NOT NULL,
  table_name TEXT,
  record_id TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS audit_log_shop_created_idx ON audit_log (shop_id, created_at DESC);

-- The app loads each shop's history newest first; these keep that fast as data grows.
-- Primary keys already start with shop_id, so plain shop filtering is covered.
CREATE INDEX IF NOT EXISTS sales_shop_created_idx ON sales (shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS expenses_shop_created_idx ON expenses (shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS debts_shop_created_idx ON debts (shop_id, created_at DESC);
-- Used by the debt_payments -> debts foreign key (cascade on debt delete) and payment lookups.
CREATE INDEX IF NOT EXISTS debt_payments_shop_debt_idx ON debt_payments (shop_id, debt_id);

-- Which of the shop's two products a row is, however its name was written; NULL for others.
CREATE OR REPLACE FUNCTION product_kind(p_name TEXT, p_local_name TEXT, p_id TEXT)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_name ~* 'bere?kina|bari?kina|በረኪና' THEN 'በረኪና'
    WHEN p_name ~* 'largo|ላርጎ|ፈሳሽ ሳሙና' THEN 'ላርጎ'
    WHEN p_local_name ~* 'bere?kina|bari?kina|በረኪና' THEN 'በረኪና'
    WHEN p_local_name ~* 'largo|ላርጎ|ፈሳሽ ሳሙና' THEN 'ላርጎ'
    WHEN p_id = 'prod-berekina' THEN 'በረኪና'
    WHEN p_id = 'prod-largo' THEN 'ላርጎ'
  END
$$;

-- A shop has one ላርጎ and one በረኪና. Skipped while duplicates exist; remove them first with
-- supabase/patches/one_largo_one_berekina.sql.
DO $$
BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS products_one_of_each_idx
    ON public.products (shop_id, public.product_kind(name, local_name, id));
EXCEPTION WHEN unique_violation THEN
  RAISE WARNING 'Duplicate products found: run supabase/patches/one_largo_one_berekina.sql';
END;
$$;

CREATE OR REPLACE FUNCTION write_audit_log(p_shop_id UUID, p_action TEXT, p_table TEXT, p_record_id TEXT, p_details JSONB)
RETURNS VOID
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  INSERT INTO public.audit_log (shop_id, user_id, action, table_name, record_id, details)
  VALUES (p_shop_id, auth.uid(), p_action, p_table, p_record_id, p_details)
$$;

-- Keeps a full copy of every deleted row so mistakes and deletions can be traced and recovered.
CREATE OR REPLACE FUNCTION audit_row_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.write_audit_log(OLD.shop_id, 'delete', TG_TABLE_NAME, OLD.id, to_jsonb(OLD));
  RETURN OLD;
END;
$$;

DO $$
DECLARE
  v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['products', 'sales', 'debts', 'debt_payments', 'expenses']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', v_table || '_audit_delete', v_table);
    EXECUTE format(
      'CREATE TRIGGER %I AFTER DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_row_delete()',
      v_table || '_audit_delete',
      v_table
    );
  END LOOP;
END;
$$;

-- Edits product details without touching stock_liters/sold_liters, so a device with
-- stale stock numbers can never overwrite sales or restocks made elsewhere.
-- New products are inserted with their opening stock.
CREATE OR REPLACE FUNCTION upsert_product(p_product JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_shop_id UUID := public.current_shop_id();
BEGIN
  IF v_shop_id IS NULL THEN RAISE EXCEPTION 'No shop is assigned to this user'; END IF;
  IF NOT public.is_shop_owner() THEN RAISE EXCEPTION 'Only the shop owner can change products'; END IF;
  IF NULLIF(p_product ->> 'id', '') IS NULL THEN RAISE EXCEPTION 'Product ID is required'; END IF;
  IF NULLIF(BTRIM(p_product ->> 'name'), '') IS NULL THEN RAISE EXCEPTION 'Product name is required'; END IF;
  IF COALESCE((p_product ->> 'price_per_liter')::NUMERIC, 0) <= 0 THEN
    RAISE EXCEPTION 'Price per liter must be greater than zero';
  END IF;
  IF COALESCE((p_product ->> 'stock_liters')::NUMERIC, 0) < 0 THEN
    RAISE EXCEPTION 'Stock cannot be negative';
  END IF;

  INSERT INTO public.products (
    id, shop_id, name, local_name, category, scent, color, icon_emoji,
    price_per_liter, price_per_half_liter, cost_per_liter, stock_liters,
    min_stock_alert, sold_liters, description
  ) VALUES (
    p_product ->> 'id', v_shop_id, BTRIM(p_product ->> 'name'),
    COALESCE(p_product ->> 'local_name', ''),
    p_product ->> 'category', p_product ->> 'scent',
    COALESCE(p_product ->> 'color', '#0d9488'),
    COALESCE(p_product ->> 'icon_emoji', ''),
    (p_product ->> 'price_per_liter')::NUMERIC,
    NULLIF(p_product ->> 'price_per_half_liter', '')::NUMERIC,
    COALESCE((p_product ->> 'cost_per_liter')::NUMERIC, 0),
    COALESCE((p_product ->> 'stock_liters')::NUMERIC, 0),
    COALESCE((p_product ->> 'min_stock_alert')::NUMERIC, 20),
    COALESCE((p_product ->> 'sold_liters')::NUMERIC, 0),
    COALESCE(p_product ->> 'description', '')
  )
  ON CONFLICT (shop_id, id) DO UPDATE SET
    name = EXCLUDED.name,
    local_name = EXCLUDED.local_name,
    category = EXCLUDED.category,
    scent = EXCLUDED.scent,
    color = EXCLUDED.color,
    icon_emoji = EXCLUDED.icon_emoji,
    price_per_liter = EXCLUDED.price_per_liter,
    price_per_half_liter = EXCLUDED.price_per_half_liter,
    cost_per_liter = EXCLUDED.cost_per_liter,
    min_stock_alert = EXCLUDED.min_stock_alert,
    description = EXCLUDED.description;
END;
$$;

-- Corrects a tank to what was measured. Sent as a change in liters, like every other stock
-- movement, and kept in the audit log. p_correction_id makes retries idempotent.
CREATE OR REPLACE FUNCTION correct_product_stock(p_correction_id TEXT, p_product_id TEXT, p_change NUMERIC)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_shop_id UUID := public.current_shop_id();
  v_stock NUMERIC;
BEGIN
  IF v_shop_id IS NULL THEN RAISE EXCEPTION 'No shop is assigned to this user'; END IF;
  IF NOT public.is_shop_owner() THEN RAISE EXCEPTION 'Only the shop owner can correct stock'; END IF;
  IF NULLIF(p_correction_id, '') IS NULL THEN RAISE EXCEPTION 'Correction ID is required'; END IF;
  IF p_change IS NULL OR p_change = 0 THEN RAISE EXCEPTION 'Stock change is required'; END IF;

  SELECT stock_liters INTO v_stock FROM public.products
  WHERE id = p_product_id AND shop_id = v_shop_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product % was not found', p_product_id; END IF;

  IF EXISTS (
    SELECT 1 FROM public.audit_log
    WHERE shop_id = v_shop_id AND action = 'correct_stock' AND record_id = p_correction_id
  ) THEN
    RETURN;
  END IF;
  IF v_stock + p_change < 0 THEN RAISE EXCEPTION 'Stock cannot be negative'; END IF;

  UPDATE public.products SET stock_liters = v_stock + p_change
  WHERE id = p_product_id AND shop_id = v_shop_id;

  PERFORM public.write_audit_log(
    v_shop_id, 'correct_stock', 'products', p_correction_id,
    jsonb_build_object('product_id', p_product_id, 'before', v_stock, 'after', v_stock + p_change)
  );
END;
$$;

-- Creates a debt with zero payments. Balances can only change through record_debt_payment.
CREATE OR REPLACE FUNCTION create_manual_debt(p_debt JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_shop_id UUID := public.current_shop_id();
  v_total NUMERIC := (p_debt ->> 'total_amount')::NUMERIC;
BEGIN
  IF v_shop_id IS NULL THEN RAISE EXCEPTION 'No shop is assigned to this user'; END IF;
  IF NULLIF(p_debt ->> 'id', '') IS NULL THEN RAISE EXCEPTION 'Debt ID is required'; END IF;
  IF NULLIF(BTRIM(p_debt ->> 'customer_name'), '') IS NULL THEN RAISE EXCEPTION 'Customer name is required'; END IF;
  IF v_total IS NULL OR v_total <= 0 THEN RAISE EXCEPTION 'Debt amount must be greater than zero'; END IF;

  INSERT INTO public.debts (
    id, shop_id, customer_name, customer_phone, sale_id, date, total_amount,
    paid_amount, remaining_balance, due_date, status, notes
  ) VALUES (
    p_debt ->> 'id', v_shop_id, BTRIM(p_debt ->> 'customer_name'),
    COALESCE(NULLIF(p_debt ->> 'customer_phone', ''), 'N/A'),
    NULLIF(p_debt ->> 'sale_id', ''),
    COALESCE((p_debt ->> 'date')::TIMESTAMPTZ, NOW()),
    v_total, 0, v_total, NULLIF(p_debt ->> 'due_date', ''),
    'Unpaid', COALESCE(p_debt ->> 'notes', '')
  ) ON CONFLICT (shop_id, id) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION record_sale(p_sale JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_shop_id UUID := public.current_shop_id();
  v_sale_id TEXT := p_sale ->> 'id';
  v_item JSONB;
  v_affected INTEGER;
  v_total NUMERIC := COALESCE((p_sale ->> 'total')::NUMERIC, 0);
BEGIN
  IF v_shop_id IS NULL THEN RAISE EXCEPTION 'No shop is assigned to this user'; END IF;
  IF v_sale_id IS NULL THEN RAISE EXCEPTION 'Sale ID is required'; END IF;
  IF jsonb_typeof(p_sale -> 'items') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Sale items must be an array';
  END IF;
  IF jsonb_array_length(p_sale -> 'items') = 0 THEN RAISE EXCEPTION 'Sale must contain an item'; END IF;

  INSERT INTO public.sales (
    id, shop_id, invoice_number, date, customer_name, customer_phone, payment_method,
    items, subtotal, discount, total, total_amount, total_cost, profit, total_liters,
    cash_tendered, change_due, note, notes, credit_due_date, payment_status, status
  ) VALUES (
    v_sale_id, v_shop_id, COALESCE(p_sale ->> 'invoice_number', v_sale_id),
    COALESCE((p_sale ->> 'date')::TIMESTAMPTZ, NOW()),
    COALESCE(p_sale ->> 'customer_name', 'Walk-in Customer'),
    COALESCE(p_sale ->> 'customer_phone', 'N/A'),
    COALESCE(p_sale ->> 'payment_method', 'Cash'),
    COALESCE(p_sale -> 'items', '[]'::JSONB),
    COALESCE((p_sale ->> 'subtotal')::NUMERIC, v_total),
    COALESCE((p_sale ->> 'discount')::NUMERIC, 0),
    v_total, v_total,
    COALESCE((p_sale ->> 'total_cost')::NUMERIC, 0),
    COALESCE((p_sale ->> 'profit')::NUMERIC, 0),
    COALESCE((p_sale ->> 'total_liters')::NUMERIC, 0),
    NULLIF(p_sale ->> 'cash_tendered', '')::NUMERIC,
    NULLIF(p_sale ->> 'change_due', '')::NUMERIC,
    COALESCE(p_sale ->> 'note', ''),
    COALESCE(p_sale ->> 'note', ''),
    NULLIF(p_sale ->> 'credit_due_date', ''),
    CASE WHEN p_sale ->> 'payment_method' = 'Credit' THEN 'pending' ELSE 'paid' END,
    COALESCE(p_sale ->> 'status', 'Completed')
  ) ON CONFLICT (shop_id, id) DO NOTHING;

  GET DIAGNOSTICS v_affected = ROW_COUNT;
  IF v_affected = 0 THEN
    IF EXISTS (
      SELECT 1 FROM public.sales
      WHERE id = v_sale_id AND shop_id = v_shop_id AND status = 'Voided'
    ) THEN
      RAISE EXCEPTION 'A voided sale cannot be recorded again';
    END IF;
    RETURN;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(COALESCE(p_sale -> 'items', '[]'::JSONB))
  LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Sale item must be an object'; END IF;
    IF NULLIF(v_item ->> 'liters', '') IS NULL THEN RAISE EXCEPTION 'Sale item quantity is required'; END IF;
    IF (v_item ->> 'liters')::NUMERIC <= 0 THEN RAISE EXCEPTION 'Sale item quantity must be positive'; END IF;
    IF NULLIF(v_item ->> 'productId', '') IS NULL THEN RAISE EXCEPTION 'Sale item product is required'; END IF;

    UPDATE public.products
    SET stock_liters = stock_liters - (v_item ->> 'liters')::NUMERIC,
        sold_liters = COALESCE(sold_liters, 0) + (v_item ->> 'liters')::NUMERIC
    WHERE id = v_item ->> 'productId'
      AND shop_id = v_shop_id
      AND stock_liters >= (v_item ->> 'liters')::NUMERIC;

    GET DIAGNOSTICS v_affected = ROW_COUNT;
    IF v_affected = 0 THEN
      RAISE EXCEPTION 'Insufficient or missing stock for product %', v_item ->> 'productId';
    END IF;
  END LOOP;

  IF p_sale ->> 'payment_method' = 'Credit' THEN
    INSERT INTO public.debts (
      id, shop_id, customer_name, customer_phone, sale_id, date, total_amount,
      paid_amount, remaining_balance, due_date, status, notes
    ) VALUES (
      COALESCE(p_sale ->> 'debt_id', 'debt-' || regexp_replace(v_sale_id, '^REC-', '')),
      v_shop_id,
      COALESCE(p_sale ->> 'customer_name', 'Walk-in Customer'),
      COALESCE(p_sale ->> 'customer_phone', 'N/A'),
      v_sale_id,
      COALESCE((p_sale ->> 'date')::TIMESTAMPTZ, NOW()),
      v_total, 0, v_total, NULLIF(p_sale ->> 'credit_due_date', ''),
      'Unpaid', COALESCE(p_sale ->> 'note', 'Sale on credit')
    ) ON CONFLICT (shop_id, id) DO NOTHING;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION void_sale(p_sale_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sale public.sales%ROWTYPE;
  v_item JSONB;
  v_debt public.debts%ROWTYPE;
BEGIN
  SELECT * INTO v_sale FROM public.sales
  WHERE id = p_sale_id AND shop_id = public.current_shop_id()
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found'; END IF;
  IF v_sale.status = 'Voided' THEN RETURN; END IF;
  IF NOT public.is_shop_owner() THEN RAISE EXCEPTION 'Only the shop owner can void sales'; END IF;

  SELECT * INTO v_debt FROM public.debts WHERE sale_id = p_sale_id AND shop_id = v_sale.shop_id FOR UPDATE;
  IF FOUND AND v_debt.paid_amount > 0 THEN
    RAISE EXCEPTION 'A credit sale with repayments cannot be voided';
  END IF;
  IF FOUND THEN DELETE FROM public.debts WHERE id = v_debt.id AND shop_id = v_sale.shop_id; END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_sale.items)
  LOOP
    UPDATE public.products
    SET stock_liters = stock_liters + (v_item ->> 'liters')::NUMERIC,
        sold_liters = GREATEST(0, COALESCE(sold_liters, 0) - (v_item ->> 'liters')::NUMERIC)
    WHERE id = v_item ->> 'productId' AND shop_id = v_sale.shop_id;
  END LOOP;

  UPDATE public.sales SET status = 'Voided', payment_status = 'voided'
  WHERE id = p_sale_id AND shop_id = v_sale.shop_id;

  PERFORM public.write_audit_log(v_sale.shop_id, 'void_sale', 'sales', p_sale_id, to_jsonb(v_sale));
END;
$$;

-- Edits a recorded sale. Stock changes only by the net difference per product, so
-- unchanged lines (even for products deleted since) leave the tanks alone, and a retry
-- of the same edit changes nothing. The previous version is kept in the audit log.
CREATE OR REPLACE FUNCTION update_sale(p_sale JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_shop_id UUID := public.current_shop_id();
  v_sale_id TEXT := p_sale ->> 'id';
  v_old public.sales%ROWTYPE;
  v_item JSONB;
  v_change RECORD;
  v_affected INTEGER;
  v_total NUMERIC := COALESCE((p_sale ->> 'total')::NUMERIC, 0);
BEGIN
  IF v_shop_id IS NULL THEN RAISE EXCEPTION 'No shop is assigned to this user'; END IF;
  IF NOT public.is_shop_owner() THEN RAISE EXCEPTION 'Only the shop owner can edit sales'; END IF;
  IF NULLIF(v_sale_id, '') IS NULL THEN RAISE EXCEPTION 'Sale ID is required'; END IF;
  IF jsonb_typeof(p_sale -> 'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p_sale -> 'items') = 0 THEN
    RAISE EXCEPTION 'Sale must contain an item';
  END IF;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_sale -> 'items')
  LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object'
      OR NULLIF(v_item ->> 'productId', '') IS NULL
      OR COALESCE(NULLIF(v_item ->> 'liters', '')::NUMERIC, 0) <= 0 THEN
      RAISE EXCEPTION 'Each sale item needs a product and a positive quantity';
    END IF;
  END LOOP;

  SELECT * INTO v_old FROM public.sales
  WHERE id = v_sale_id AND shop_id = v_shop_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found'; END IF;
  IF v_old.status = 'Voided' THEN RAISE EXCEPTION 'A voided sale cannot be edited'; END IF;
  IF v_old.payment_method = 'Credit' OR p_sale ->> 'payment_method' = 'Credit' THEN
    RAISE EXCEPTION 'Credit sales cannot be edited';
  END IF;

  -- Positive: more liters leave the tank. Negative: liters go back into it.
  FOR v_change IN
    SELECT product_id, SUM(liters) AS liters
    FROM (
      SELECT value ->> 'productId' AS product_id, (value ->> 'liters')::NUMERIC AS liters
      FROM jsonb_array_elements(p_sale -> 'items')
      UNION ALL
      SELECT value ->> 'productId', -COALESCE(NULLIF(value ->> 'liters', '')::NUMERIC, 0)
      FROM jsonb_array_elements(COALESCE(v_old.items, '[]'::JSONB))
    ) AS changes
    GROUP BY product_id
    HAVING SUM(liters) <> 0
  LOOP
    UPDATE public.products
    SET stock_liters = stock_liters - v_change.liters,
        sold_liters = GREATEST(0, COALESCE(sold_liters, 0) + v_change.liters)
    WHERE id = v_change.product_id
      AND shop_id = v_shop_id
      AND (v_change.liters < 0 OR stock_liters >= v_change.liters);
    GET DIAGNOSTICS v_affected = ROW_COUNT;
    IF v_affected = 0 AND v_change.liters > 0 THEN
      RAISE EXCEPTION 'Insufficient or missing stock for product %', v_change.product_id;
    END IF;
  END LOOP;

  UPDATE public.sales SET
    date = COALESCE(NULLIF(p_sale ->> 'date', '')::TIMESTAMPTZ, v_old.date),
    customer_name = COALESCE(NULLIF(BTRIM(p_sale ->> 'customer_name'), ''), 'Walk-in Customer'),
    customer_phone = COALESCE(NULLIF(BTRIM(p_sale ->> 'customer_phone'), ''), 'N/A'),
    payment_method = COALESCE(NULLIF(p_sale ->> 'payment_method', ''), v_old.payment_method),
    items = p_sale -> 'items',
    subtotal = COALESCE((p_sale ->> 'subtotal')::NUMERIC, v_total),
    discount = COALESCE((p_sale ->> 'discount')::NUMERIC, 0),
    total = v_total,
    total_amount = v_total,
    total_cost = COALESCE((p_sale ->> 'total_cost')::NUMERIC, 0),
    profit = COALESCE((p_sale ->> 'profit')::NUMERIC, 0),
    total_liters = COALESCE((p_sale ->> 'total_liters')::NUMERIC, 0),
    cash_tendered = NULLIF(p_sale ->> 'cash_tendered', '')::NUMERIC,
    change_due = NULLIF(p_sale ->> 'change_due', '')::NUMERIC,
    note = COALESCE(p_sale ->> 'note', ''),
    notes = COALESCE(p_sale ->> 'note', '')
  WHERE id = v_sale_id AND shop_id = v_shop_id;

  PERFORM public.write_audit_log(v_shop_id, 'edit_sale', 'sales', v_sale_id,
    jsonb_build_object('before', to_jsonb(v_old), 'after', p_sale));
END;
$$;

CREATE OR REPLACE FUNCTION clear_shop_sales()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.current_shop_id() IS NULL THEN RAISE EXCEPTION 'No shop is assigned to this user'; END IF;
  IF NOT public.is_shop_owner() THEN RAISE EXCEPTION 'Only the shop owner can clear sales'; END IF;
  DELETE FROM public.sales WHERE shop_id = public.current_shop_id();
END;
$$;

CREATE OR REPLACE FUNCTION record_debt_payment(p_payment JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_shop_id UUID := public.current_shop_id();
  v_debt public.debts%ROWTYPE;
  v_amount NUMERIC := (p_payment ->> 'amount')::NUMERIC;
BEGIN
  IF v_amount IS NULL OR v_amount <= 0 THEN RAISE EXCEPTION 'Payment must be greater than zero'; END IF;
  IF NULLIF(p_payment ->> 'id', '') IS NULL THEN RAISE EXCEPTION 'Payment ID is required'; END IF;

  SELECT * INTO v_debt FROM public.debts
  WHERE id = p_payment ->> 'debt_id' AND shop_id = v_shop_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Debt not found'; END IF;

  -- Check for a retry before the balance: a payment that settled the debt leaves nothing
  -- owed, so re-sending it would otherwise be rejected as an overpayment.
  IF EXISTS (SELECT 1 FROM public.debt_payments WHERE shop_id = v_shop_id AND id = p_payment ->> 'id') THEN
    IF EXISTS (
      SELECT 1 FROM public.debt_payments
      WHERE shop_id = v_shop_id AND id = p_payment ->> 'id'
        AND debt_id = v_debt.id AND amount = v_amount
    ) THEN
      RETURN;
    END IF;
    RAISE EXCEPTION 'Payment ID has already been used';
  END IF;

  IF v_amount > v_debt.remaining_balance THEN RAISE EXCEPTION 'Payment exceeds remaining balance'; END IF;

  INSERT INTO public.debt_payments (id, shop_id, debt_id, amount, payment_method, note, date)
  VALUES (
    p_payment ->> 'id', v_shop_id, v_debt.id, v_amount,
    COALESCE(p_payment ->> 'payment_method', 'Cash'),
    COALESCE(p_payment ->> 'note', ''),
    COALESCE((p_payment ->> 'date')::TIMESTAMPTZ, NOW())
  );

  UPDATE public.debts
  SET paid_amount = paid_amount + v_amount,
      remaining_balance = remaining_balance - v_amount,
      status = CASE WHEN remaining_balance - v_amount <= 0 THEN 'Settled' ELSE 'Partially Paid' END
  WHERE id = v_debt.id AND shop_id = v_shop_id;
END;
$$;

ALTER TABLE shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE shop_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE debt_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE shop_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_policy RECORD;
BEGIN
  FOR v_policy IN
    SELECT schemaname, tablename, policyname FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('shops', 'shop_members', 'products', 'sales', 'debts', 'debt_payments', 'expenses', 'shop_config', 'audit_log')
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', v_policy.policyname, v_policy.schemaname, v_policy.tablename);
  END LOOP;
END;
$$;

CREATE POLICY shop_members_read_self ON shop_members
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY shops_read_member ON shops
  FOR SELECT TO authenticated USING (id = public.current_shop_id());

DO $$
DECLARE
  v_table TEXT;
BEGIN
  -- Every member can read their own shop's rows.
  -- Direct writes are owner-only; cashiers record sales, payments and debts
  -- through the SECURITY DEFINER functions above, which enforce their own rules.
  FOREACH v_table IN ARRAY ARRAY['products', 'sales', 'debts', 'debt_payments', 'expenses', 'shop_config']
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (shop_id = public.current_shop_id())',
      v_table || '_member_read',
      v_table
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (shop_id = public.current_shop_id() AND public.is_shop_owner()) WITH CHECK (shop_id = public.current_shop_id() AND public.is_shop_owner())',
      v_table || '_owner_write',
      v_table
    );
  END LOOP;
END;
$$;

-- Cashiers may add expenses (e.g. paying for supplies) but not edit or delete them.
CREATE POLICY expenses_member_insert ON expenses
  FOR INSERT TO authenticated WITH CHECK (shop_id = public.current_shop_id());

CREATE POLICY audit_log_owner_read ON audit_log
  FOR SELECT TO authenticated USING (shop_id = public.current_shop_id() AND public.is_shop_owner());

-- Supabase grants EXECUTE on public functions to anon and authenticated by default,
-- so each function is revoked from those roles explicitly, then granted where intended.
REVOKE ALL ON FUNCTION ensure_user_shop(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION ensure_user_shop(TEXT) TO authenticated;
REVOKE ALL ON FUNCTION current_shop_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION current_shop_id() TO authenticated;
REVOKE ALL ON FUNCTION current_shop_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION current_shop_role() TO authenticated;
REVOKE ALL ON FUNCTION is_shop_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION is_shop_owner() TO authenticated;
REVOKE ALL ON FUNCTION write_audit_log(UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION audit_row_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION upsert_product(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION upsert_product(JSONB) TO authenticated;
REVOKE ALL ON FUNCTION correct_product_stock(TEXT, TEXT, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION correct_product_stock(TEXT, TEXT, NUMERIC) TO authenticated;
REVOKE ALL ON FUNCTION create_manual_debt(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION create_manual_debt(JSONB) TO authenticated;
REVOKE ALL ON FUNCTION record_sale(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION record_sale(JSONB) TO authenticated;
REVOKE ALL ON FUNCTION void_sale(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION void_sale(TEXT) TO authenticated;
REVOKE ALL ON FUNCTION update_sale(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION update_sale(JSONB) TO authenticated;
REVOKE ALL ON FUNCTION clear_shop_sales() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION clear_shop_sales() TO authenticated;
REVOKE ALL ON FUNCTION record_debt_payment(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION record_debt_payment(JSONB) TO authenticated;

DO $$
DECLARE
  v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['products', 'sales', 'debts', 'debt_payments', 'expenses', 'shop_config']
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_table
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    END IF;
  END LOOP;
END;
$$;

-- ---------- Refill history ----------
-- One row per tank refill, so the owner can see, correct or delete it. Rows change only
-- through the functions below, which move the tank by the same number of liters.
CREATE TABLE IF NOT EXISTS restocks (
  id TEXT NOT NULL,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  product_name TEXT,
  liters NUMERIC NOT NULL CHECK (liters > 0),
  date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (shop_id, id)
);

ALTER TABLE restocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON restocks FROM anon, authenticated;
GRANT SELECT ON restocks TO authenticated;
DROP POLICY IF EXISTS restocks_member_read ON restocks;
CREATE POLICY restocks_member_read ON restocks
  FOR SELECT TO authenticated USING (shop_id = public.current_shop_id());

-- Earlier refills come from the audit log. Refills deleted since are not brought back.
INSERT INTO restocks (id, shop_id, product_id, product_name, liters, date, created_at)
SELECT
  refill.id, refill.shop_id, refill.product_id,
  COALESCE(
    (SELECT p.name FROM public.products AS p WHERE p.shop_id = refill.shop_id AND p.id = refill.product_id),
    (SELECT gone.details ->> 'name' FROM public.audit_log AS gone
     WHERE gone.shop_id = refill.shop_id AND gone.action = 'delete' AND gone.table_name = 'products'
       AND gone.record_id = refill.product_id
     ORDER BY gone.created_at DESC LIMIT 1)
  ),
  refill.liters, refill.created_at, refill.created_at
FROM (
  SELECT
    a.shop_id, a.created_at,
    CASE WHEN a.record_id IS NULL OR a.record_id = a.details ->> 'product_id' THEN 'log-' || a.id ELSE a.record_id END AS id,
    a.details ->> 'product_id' AS product_id,
    (a.details ->> 'liters')::NUMERIC AS liters
  FROM public.audit_log AS a
  WHERE a.action = 'restock'
) AS refill
WHERE refill.product_id IS NOT NULL AND refill.liters > 0
  AND NOT EXISTS (
    SELECT 1 FROM public.audit_log AS removed
    WHERE removed.shop_id = refill.shop_id AND removed.action = 'delete_restock' AND removed.record_id = refill.id
  )
ON CONFLICT (shop_id, id) DO NOTHING;

-- Adds liters to a tank as a delta (never an absolute value), optionally updating cost per liter.
-- p_restock_id makes retries from the offline queue idempotent; p_date is when it was poured in.
DROP FUNCTION IF EXISTS restock_product(TEXT, TEXT, NUMERIC, NUMERIC);
CREATE OR REPLACE FUNCTION restock_product(
  p_restock_id TEXT, p_product_id TEXT, p_liters NUMERIC,
  p_cost_per_liter NUMERIC DEFAULT NULL, p_date TIMESTAMPTZ DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_shop_id UUID := public.current_shop_id();
  v_id TEXT := COALESCE(NULLIF(p_restock_id, ''), 'restock-' || gen_random_uuid());
  v_name TEXT;
BEGIN
  IF v_shop_id IS NULL THEN RAISE EXCEPTION 'No shop is assigned to this user'; END IF;
  IF NOT public.is_shop_owner() THEN RAISE EXCEPTION 'Only the shop owner can restock products'; END IF;
  IF p_liters IS NULL OR p_liters <= 0 THEN RAISE EXCEPTION 'Restock liters must be greater than zero'; END IF;
  IF p_cost_per_liter IS NOT NULL AND p_cost_per_liter < 0 THEN RAISE EXCEPTION 'Cost cannot be negative'; END IF;

  -- The log also remembers refills deleted since, so a late retry can't add them again.
  IF EXISTS (
    SELECT 1 FROM public.audit_log
    WHERE shop_id = v_shop_id AND action = 'restock' AND record_id = v_id
  ) THEN
    RETURN;
  END IF;

  -- Weighted-average cost: existing liters keep their cost, the new batch adds its own.
  UPDATE public.products
  SET stock_liters = stock_liters + p_liters,
      cost_per_liter = CASE
        WHEN p_cost_per_liter IS NULL THEN cost_per_liter
        WHEN GREATEST(stock_liters, 0) + p_liters <= 0 THEN p_cost_per_liter
        ELSE ROUND(
          (GREATEST(stock_liters, 0) * COALESCE(cost_per_liter, 0) + p_liters * p_cost_per_liter)
          / (GREATEST(stock_liters, 0) + p_liters), 2)
      END
  WHERE id = p_product_id AND shop_id = v_shop_id
  RETURNING name INTO v_name;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product % was not found', p_product_id; END IF;

  INSERT INTO public.restocks (id, shop_id, product_id, product_name, liters, date)
  VALUES (v_id, v_shop_id, p_product_id, v_name, p_liters, COALESCE(p_date, NOW()));

  PERFORM public.write_audit_log(
    v_shop_id, 'restock', 'products', v_id,
    jsonb_build_object('product_id', p_product_id, 'liters', p_liters, 'cost_per_liter', p_cost_per_liter)
  );
END;
$$;

-- Corrects a refill. The tank moves by the difference, so a retry changes nothing more.
CREATE OR REPLACE FUNCTION update_restock(p_restock_id TEXT, p_liters NUMERIC, p_date TIMESTAMPTZ)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_shop_id UUID := public.current_shop_id();
  v_old public.restocks%ROWTYPE;
  v_stock NUMERIC;
BEGIN
  IF v_shop_id IS NULL THEN RAISE EXCEPTION 'No shop is assigned to this user'; END IF;
  IF NOT public.is_shop_owner() THEN RAISE EXCEPTION 'Only the shop owner can edit refills'; END IF;
  IF p_liters IS NULL OR p_liters <= 0 THEN RAISE EXCEPTION 'Refill liters must be greater than zero'; END IF;

  SELECT * INTO v_old FROM public.restocks WHERE id = p_restock_id AND shop_id = v_shop_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Refill not found'; END IF;

  -- Also runs when only the date changed: the product event tells other devices to refresh.
  UPDATE public.products SET stock_liters = stock_liters + p_liters - v_old.liters
  WHERE id = v_old.product_id AND shop_id = v_shop_id
  RETURNING stock_liters INTO v_stock;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product % was not found', v_old.product_id; END IF;
  IF p_liters < v_old.liters AND v_stock < 0 THEN
    RAISE EXCEPTION 'Not enough liters left in the tank to correct this refill';
  END IF;

  UPDATE public.restocks SET liters = p_liters, date = COALESCE(p_date, v_old.date)
  WHERE id = p_restock_id AND shop_id = v_shop_id;

  PERFORM public.write_audit_log(v_shop_id, 'edit_restock', 'restocks', p_restock_id,
    jsonb_build_object('before', to_jsonb(v_old), 'liters', p_liters, 'date', p_date));
END;
$$;

-- Deletes a refill entered by mistake and takes its liters back out of the tank.
CREATE OR REPLACE FUNCTION delete_restock(p_restock_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_shop_id UUID := public.current_shop_id();
  v_old public.restocks%ROWTYPE;
  v_stock NUMERIC;
BEGIN
  IF v_shop_id IS NULL THEN RAISE EXCEPTION 'No shop is assigned to this user'; END IF;
  IF NOT public.is_shop_owner() THEN RAISE EXCEPTION 'Only the shop owner can delete refills'; END IF;

  SELECT * INTO v_old FROM public.restocks WHERE id = p_restock_id AND shop_id = v_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    IF EXISTS (
      SELECT 1 FROM public.audit_log
      WHERE shop_id = v_shop_id AND action = 'delete_restock' AND record_id = p_restock_id
    ) THEN
      RETURN;
    END IF;
    RAISE EXCEPTION 'Refill not found';
  END IF;

  UPDATE public.products SET stock_liters = stock_liters - v_old.liters
  WHERE id = v_old.product_id AND shop_id = v_shop_id
  RETURNING stock_liters INTO v_stock;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product % was not found', v_old.product_id; END IF;
  IF v_stock < 0 THEN RAISE EXCEPTION 'Not enough liters left in the tank to delete this refill'; END IF;

  DELETE FROM public.restocks WHERE id = p_restock_id AND shop_id = v_shop_id;
  PERFORM public.write_audit_log(v_shop_id, 'delete_restock', 'restocks', p_restock_id, to_jsonb(v_old));
END;
$$;

REVOKE ALL ON FUNCTION restock_product(TEXT, TEXT, NUMERIC, NUMERIC, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION restock_product(TEXT, TEXT, NUMERIC, NUMERIC, TIMESTAMPTZ) TO authenticated;
REVOKE ALL ON FUNCTION update_restock(TEXT, NUMERIC, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION update_restock(TEXT, NUMERIC, TIMESTAMPTZ) TO authenticated;
REVOKE ALL ON FUNCTION delete_restock(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION delete_restock(TEXT) TO authenticated;

-- Make the API see new or changed functions right away (avoids "not in the schema cache").
NOTIFY pgrst, 'reload schema';
