-- Assertion-based checks for stock handling, roles, the audit log and shop isolation.
-- Run with: npm run test:db  (requires Docker)
\set ON_ERROR_STOP 1

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
INSERT INTO auth.users VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001'),
  ('aaaaaaaa-0000-0000-0000-000000000002'),
  ('bbbbbbbb-0000-0000-0000-000000000003');

CREATE FUNCTION pg_temp.expect(p_ok BOOLEAN, p_what TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', p_what; END IF;
  RAISE NOTICE 'ok - %', p_what;
END;
$$;

CREATE FUNCTION pg_temp.expect_error(p_sql TEXT, p_pattern TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RAISE EXCEPTION 'FAILED: expected error "%" from: %', p_pattern, p_sql;
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM LIKE 'FAILED:%' THEN RAISE; END IF;
  IF SQLERRM NOT ILIKE '%' || p_pattern || '%' THEN
    RAISE EXCEPTION 'FAILED: expected error "%" but got "%"', p_pattern, SQLERRM;
  END IF;
  RAISE NOTICE 'ok - rejected: %', p_pattern;
END;
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;

-- Owner creates a shop; a cashier is added to it.
SET ROLE authenticated;
SELECT set_config('request.uid', 'aaaaaaaa-0000-0000-0000-000000000001', false);
SELECT ensure_user_shop('Owner Shop') AS owner_shop \gset
RESET ROLE;
INSERT INTO shop_members (user_id, shop_id, role)
VALUES ('aaaaaaaa-0000-0000-0000-000000000002', :'owner_shop', 'cashier');
SET ROLE authenticated;

-- Stock: editing a product never overwrites stock; restocks are deltas and idempotent.
SELECT upsert_product('{"id":"p1","name":"Largo","price_per_liter":110,"cost_per_liter":60,"stock_liters":50}');
SELECT upsert_product('{"id":"p1","name":"Largo","price_per_liter":120,"cost_per_liter":60,"stock_liters":999}');
SELECT pg_temp.expect((SELECT stock_liters = 50 AND price_per_liter = 120 FROM products WHERE id = 'p1'),
  'product edit with stale stock keeps server stock');
SELECT restock_product('r1', 'p1', 10, 90);
SELECT restock_product('r1', 'p1', 10, 90);
-- 50 L @ 60 + 10 L @ 90 = 60 L @ 65 (weighted average)
SELECT pg_temp.expect((SELECT stock_liters = 60 AND cost_per_liter = 65 FROM products WHERE id = 'p1'),
  'restock adds liters once even when retried, blending cost per liter');

-- One of each product, whatever name it is written with.
SELECT pg_temp.expect_error($$SELECT upsert_product('{"id":"p1b","name":"ፈሳሽ ሳሙና","price_per_liter":1}')$$,
  'products_one_of_each_idx');

-- Stock corrections can lower a tank, count once when retried, and are audited.
SELECT correct_product_stock('c1', 'p1', -10);
SELECT correct_product_stock('c1', 'p1', -10);
SELECT pg_temp.expect((SELECT stock_liters = 50 FROM products WHERE id = 'p1'), 'stock correction applies once');
SELECT pg_temp.expect((SELECT (details ->> 'before')::NUMERIC = 60 AND (details ->> 'after')::NUMERIC = 50
  FROM audit_log WHERE action = 'correct_stock'), 'stock correction is audited');
SELECT pg_temp.expect_error($$SELECT correct_product_stock('c2', 'p1', -51)$$, 'Stock cannot be negative');
SELECT correct_product_stock('c3', 'p1', 10);

-- Cashier: can sell, take credit, record payments, add debts and expenses.
SELECT set_config('request.uid', 'aaaaaaaa-0000-0000-0000-000000000002', false);
SELECT record_sale('{"id":"REC-1","total":240,"payment_method":"Cash","items":[{"productId":"p1","liters":2}]}');
SELECT record_sale('{"id":"REC-2","total":100,"payment_method":"Credit","customer_name":"Abebe","items":[{"productId":"p1","liters":1}]}');
SELECT pg_temp.expect((SELECT stock_liters = 57 FROM products WHERE id = 'p1'), 'cashier sales deduct stock');
SELECT record_debt_payment('{"id":"pay1","debt_id":"debt-2","amount":40}');
SELECT pg_temp.expect((SELECT remaining_balance = 60 FROM debts WHERE id = 'debt-2'), 'cashier repayment updates balance');
SELECT create_manual_debt('{"id":"d9","customer_name":"Kebede","total_amount":300,"paid_amount":300,"remaining_balance":0}');
SELECT pg_temp.expect((SELECT paid_amount = 0 AND remaining_balance = 300 FROM debts WHERE id = 'd9'),
  'manual debt ignores client-supplied balances');
INSERT INTO expenses (id, title, amount) VALUES ('e1', 'Bottles', 50);
SELECT pg_temp.expect_error($$SELECT record_sale('{"id":"REC-3","total":1,"items":[{"productId":"p1","liters":1000}]}')$$,
  'Insufficient or missing stock');

-- Cashier: blocked from owner-only actions.
SELECT pg_temp.expect_error($$SELECT void_sale('REC-1')$$, 'Only the shop owner can void sales');
SELECT pg_temp.expect_error($$SELECT clear_shop_sales()$$, 'Only the shop owner can clear sales');
SELECT pg_temp.expect_error($$SELECT upsert_product('{"id":"p1","name":"X","price_per_liter":1}')$$, 'Only the shop owner can change products');
SELECT pg_temp.expect_error($$SELECT restock_product('r2','p1',5)$$, 'Only the shop owner can restock products');
SELECT pg_temp.expect_error($$SELECT correct_product_stock('c4','p1',5)$$, 'Only the shop owner can correct stock');
SELECT pg_temp.expect_error($$SELECT update_restock('r1',5,NULL)$$, 'Only the shop owner can edit refills');
SELECT pg_temp.expect_error($$SELECT delete_restock('r1')$$, 'Only the shop owner can delete refills');
SELECT pg_temp.expect_error($$SELECT update_sale('{"id":"REC-1","total":1,"items":[{"productId":"p1","liters":1}]}')$$,
  'Only the shop owner can edit sales');
DELETE FROM products;
UPDATE debts SET remaining_balance = 0;
DELETE FROM expenses;
UPDATE products SET stock_liters = 0;
SELECT pg_temp.expect((SELECT count(*) = 1 FROM products), 'cashier cannot delete products');
SELECT pg_temp.expect((SELECT stock_liters = 57 FROM products WHERE id = 'p1'), 'cashier cannot edit stock directly');
SELECT pg_temp.expect((SELECT sum(remaining_balance) = 360 FROM debts), 'cashier cannot edit debt balances');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM expenses), 'cashier cannot delete expenses');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM audit_log), 'cashier cannot read the audit log');

-- Owner: editing a sale moves only the net liters, and a retry changes nothing.
SELECT set_config('request.uid', 'aaaaaaaa-0000-0000-0000-000000000001', false);
SELECT update_sale('{"id":"REC-1","total":600,"payment_method":"Telebirr","customer_name":"Sara","items":[{"productId":"p1","liters":5}]}');
SELECT update_sale('{"id":"REC-1","total":600,"payment_method":"Telebirr","customer_name":"Sara","items":[{"productId":"p1","liters":5}]}');
SELECT pg_temp.expect((SELECT stock_liters = 54 FROM products WHERE id = 'p1'), 'sale edit takes only the extra 3 L, once');
SELECT pg_temp.expect((SELECT total_amount = 600 AND customer_name = 'Sara' AND payment_method = 'Telebirr'
  FROM sales WHERE id = 'REC-1'), 'sale edit updates the record');
SELECT update_sale('{"id":"REC-1","total":240,"payment_method":"Cash","items":[{"productId":"p1","liters":2}]}');
SELECT pg_temp.expect((SELECT stock_liters = 57 FROM products WHERE id = 'p1'), 'shrinking a sale returns liters');
SELECT pg_temp.expect((SELECT count(*) = 3 FROM audit_log WHERE action = 'edit_sale'), 'sale edits are audited');
SELECT pg_temp.expect_error($$SELECT update_sale('{"id":"REC-1","total":1,"items":[{"productId":"p1","liters":1000}]}')$$,
  'Insufficient or missing stock');
SELECT pg_temp.expect_error($$SELECT update_sale('{"id":"REC-2","total":1,"items":[{"productId":"p1","liters":1}]}')$$,
  'Credit sales cannot be edited');
UPDATE expenses SET amount = 75 WHERE id = 'e1';
SELECT pg_temp.expect((SELECT amount = 75 FROM expenses WHERE id = 'e1'), 'owner can edit an expense');

-- Owner: void and delete are allowed and audited.
SELECT void_sale('REC-1');
DELETE FROM expenses WHERE id = 'e1';
SELECT pg_temp.expect((SELECT stock_liters = 59 FROM products WHERE id = 'p1'), 'void restores stock');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM audit_log WHERE action = 'void_sale' AND record_id = 'REC-1'), 'void is audited');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM audit_log WHERE action = 'delete' AND table_name = 'expenses'), 'delete keeps a copy in the audit log');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM audit_log WHERE action = 'restock'), 'restock is audited');

-- Refill history: r1 is listed; edits and deletes move the tank once, never below zero.
SELECT pg_temp.expect((SELECT count(*) = 1 AND bool_and(id = 'r1' AND liters = 10 AND product_name IS NOT NULL) FROM restocks), 'refill is listed once');
SELECT update_restock('r1', 4, '2026-01-02T10:00:00Z');
SELECT update_restock('r1', 4, '2026-01-02T10:00:00Z');
SELECT pg_temp.expect((SELECT stock_liters = 53 FROM products WHERE id = 'p1')
  AND (SELECT liters = 4 AND date = '2026-01-02T10:00:00Z' FROM restocks WHERE id = 'r1'), 'refill edit moves the tank by the difference, once');
SELECT pg_temp.expect_error($$SELECT update_restock('r1', 0, NULL)$$, 'greater than zero');
SELECT pg_temp.expect_error($$SELECT update_restock('nope', 5, NULL)$$, 'Refill not found');
SELECT restock_product('r9', 'p1', 40, NULL, '2026-01-03T10:00:00Z');
SELECT correct_product_stock('c9', 'p1', -88);
SELECT pg_temp.expect_error($$SELECT delete_restock('r9')$$, 'Not enough liters left');
SELECT pg_temp.expect_error($$SELECT update_restock('r9', 1, NULL)$$, 'Not enough liters left');
SELECT pg_temp.expect((SELECT stock_liters = 5 FROM products WHERE id = 'p1')
  AND (SELECT liters = 40 AND date = '2026-01-03T10:00:00Z' FROM restocks WHERE id = 'r9'), 'a refused refill change leaves everything as it was');
SELECT correct_product_stock('c10', 'p1', 88);
SELECT delete_restock('r9');
SELECT delete_restock('r9');
SELECT restock_product('r9', 'p1', 40);
SELECT pg_temp.expect((SELECT stock_liters = 53 FROM products WHERE id = 'p1')
  AND NOT EXISTS (SELECT 1 FROM restocks WHERE id = 'r9'), 'deleting a refill takes its liters out once and a late retry does not bring it back');
UPDATE restocks SET liters = 1;
DELETE FROM restocks;
SELECT pg_temp.expect((SELECT liters = 4 FROM restocks WHERE id = 'r1'), 'refills cannot be changed directly, only through the functions');
SELECT update_restock('r1', 10, NULL);

-- Another shop sees nothing and cannot act on this shop's data.
SELECT set_config('request.uid', 'bbbbbbbb-0000-0000-0000-000000000003', false);
SELECT ensure_user_shop('Other Shop');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM products) AND (SELECT count(*) = 0 FROM sales)
  AND (SELECT count(*) = 0 FROM debts) AND (SELECT count(*) = 0 FROM audit_log)
  AND (SELECT count(*) = 0 FROM restocks), 'other shop sees no rows');
SELECT pg_temp.expect_error($$SELECT delete_restock('r1')$$, 'Refill not found');
SELECT pg_temp.expect_error($$SELECT void_sale('REC-2')$$, 'Sale not found');
SELECT pg_temp.expect_error($$SELECT restock_product('r3','p1',5)$$, 'was not found');

-- Voiding a sale whose debt ID also exists in another shop only touches the caller's debt.
SELECT upsert_product('{"id":"p1","name":"Largo","price_per_liter":100,"cost_per_liter":60,"stock_liters":50}');
SELECT record_sale('{"id":"REC-B","total":100,"payment_method":"Credit","debt_id":"debt-2","items":[{"productId":"p1","liters":1}]}');
SELECT void_sale('REC-B');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM debts), 'void removes the debt of the voided sale');
SELECT set_config('request.uid', 'aaaaaaaa-0000-0000-0000-000000000001', false);
SELECT pg_temp.expect((SELECT remaining_balance = 60 FROM debts WHERE id = 'debt-2')
  AND (SELECT count(*) = 1 FROM debt_payments WHERE debt_id = 'debt-2'),
  'void never deletes a debt or payment of another shop');

-- Re-sending the payment that settles a debt is accepted once and changes nothing after that.
SELECT record_debt_payment('{"id":"pay2","debt_id":"debt-2","amount":60}');
SELECT record_debt_payment('{"id":"pay2","debt_id":"debt-2","amount":60}');
SELECT pg_temp.expect((SELECT paid_amount = 100 AND remaining_balance = 0 AND status = 'Settled' FROM debts WHERE id = 'debt-2')
  AND (SELECT count(*) = 2 FROM debt_payments WHERE debt_id = 'debt-2'), 'retrying the final payment counts it once');
SELECT pg_temp.expect_error($$SELECT record_debt_payment('{"id":"pay2","debt_id":"debt-2","amount":10}')$$,
  'Payment ID has already been used');
SELECT pg_temp.expect_error($$SELECT record_debt_payment('{"id":"pay3","debt_id":"debt-2","amount":1}')$$,
  'Payment exceeds remaining balance');

-- Internal helpers cannot be called directly through the API.
SELECT pg_temp.expect_error(
  format($$SELECT write_audit_log(%L, 'fake', 'sales', 'x', '{}')$$, :'owner_shop'),
  'permission denied');
SELECT pg_temp.expect((SELECT NOT has_function_privilege('anon', 'record_sale(jsonb)', 'EXECUTE')),
  'anonymous visitors cannot call shop functions');

\echo 'All database checks passed.'
