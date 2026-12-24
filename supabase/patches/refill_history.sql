-- Patch: refill history (see, edit and delete tank refills)
-- Paste this whole file into Supabase -> SQL Editor and press Run, once.
-- It does not change your tanks, sales or prices, and is safe to run again.

BEGIN;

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

CREATE OR REPLACE FUNCTION write_audit_log(p_shop_id UUID, p_action TEXT, p_table TEXT, p_record_id TEXT, p_details JSONB)
RETURNS VOID
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  INSERT INTO public.audit_log (shop_id, user_id, action, table_name, record_id, details)
  VALUES (p_shop_id, auth.uid(), p_action, p_table, p_record_id, p_details)
$$;

REVOKE ALL ON FUNCTION write_audit_log(UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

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

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Your refills so far:
SELECT product_name, liters, date FROM restocks ORDER BY date DESC;
