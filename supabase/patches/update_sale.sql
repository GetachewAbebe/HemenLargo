-- Patch: sale editing (update_sale)
-- Run this whole file in Supabase -> SQL Editor if sync shows
-- "Could not find the function public.update_sale(p_sale) in the schema cache".
-- It is safe to run more than once and does not change existing data.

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


REVOKE ALL ON FUNCTION write_audit_log(UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION update_sale(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION update_sale(JSONB) TO authenticated;

-- Make the API see the new function right away.
NOTIFY pgrst, 'reload schema';

-- Should return one row: update_sale
SELECT proname FROM pg_proc WHERE proname = 'update_sale';
