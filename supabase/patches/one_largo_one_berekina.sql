-- Leaves exactly one ላርጎ and one በረኪና in the shop, and stops duplicates from coming back.
-- Paste this whole file into Supabase -> SQL Editor and press Run.
--
-- For each product it keeps the record your sales belong to and deletes the other one.
-- No sale is deleted. A copy of each deleted product stays in audit_log.
-- If anything fails, nothing is changed. Running it again does nothing.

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

DO $$
DECLARE
  -- Liters really in each tank now. Change these two numbers if they are different.
  v_largo_liters    NUMERIC := 90;
  v_berekina_liters NUMERIC := 45;

  v_shop UUID;
  v_shops INTEGER;
  v_kind TEXT;
  v_keep TEXT;
  v_extra TEXT[];
BEGIN
  SELECT COUNT(DISTINCT shop_id) INTO v_shops FROM (
    SELECT shop_id FROM public.products
    WHERE public.product_kind(name, local_name, id) IS NOT NULL
    GROUP BY shop_id, public.product_kind(name, local_name, id) HAVING COUNT(*) > 1
  ) AS duplicated;
  IF v_shops > 1 THEN
    RAISE EXCEPTION 'More than one shop has duplicate products. Nothing was changed.';
  END IF;

  FOR v_shop, v_kind IN
    SELECT shop_id, public.product_kind(name, local_name, id) FROM public.products
    WHERE public.product_kind(name, local_name, id) IS NOT NULL
    GROUP BY 1, 2 HAVING COUNT(*) > 1
  LOOP
    SELECT id INTO v_keep FROM public.products
    WHERE shop_id = v_shop AND public.product_kind(name, local_name, id) = v_kind
    ORDER BY COALESCE(sold_liters, 0) DESC, created_at, id LIMIT 1;

    SELECT array_agg(id) INTO v_extra FROM public.products
    WHERE shop_id = v_shop AND public.product_kind(name, local_name, id) = v_kind AND id <> v_keep;

    -- Any sale of a deleted record now belongs to the one that is kept.
    UPDATE public.sales SET items = (
      SELECT jsonb_agg(CASE WHEN item ->> 'productId' = ANY (v_extra)
        THEN jsonb_set(item, '{productId}', to_jsonb(v_keep)) ELSE item END ORDER BY position)
      FROM jsonb_array_elements(items) WITH ORDINALITY AS line(item, position)
    )
    WHERE shop_id = v_shop AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(items) AS item WHERE item ->> 'productId' = ANY (v_extra)
    );

    DELETE FROM public.products WHERE shop_id = v_shop AND id = ANY (v_extra);

    UPDATE public.products SET
      name = v_kind, local_name = v_kind, category = v_kind, scent = '',
      stock_liters = CASE v_kind WHEN 'ላርጎ' THEN v_largo_liters ELSE v_berekina_liters END,
      -- Counted from real sales, without the example liters the app started with.
      sold_liters = COALESCE((
        SELECT SUM((item ->> 'liters')::NUMERIC)
        FROM public.sales AS s, jsonb_array_elements(s.items) AS item
        WHERE s.shop_id = v_shop AND s.status IS DISTINCT FROM 'Voided' AND item ->> 'productId' = v_keep
      ), 0)
    WHERE shop_id = v_shop AND id = v_keep;
  END LOOP;

  -- From now on the database itself refuses a second ላርጎ or በረኪና.
  CREATE UNIQUE INDEX IF NOT EXISTS products_one_of_each_idx
    ON public.products (shop_id, public.product_kind(name, local_name, id));
END;
$$;

-- What you have now:
SELECT name, stock_liters, sold_liters, price_per_liter, price_per_half_liter, cost_per_liter
FROM public.products ORDER BY shop_id, name;
