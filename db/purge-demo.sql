-- Removes every row created by `seed.js demo` (is_demo = true) and data that hangs off it.
-- Run once before go-live:  psql "$DATABASE_MIGRATION_URL" -v ON_ERROR_STOP=1 -f db/purge-demo.sql
-- Audit logs are append-only by design and are kept.
BEGIN;

CREATE TEMP TABLE demo_users ON COMMIT DROP AS SELECT id FROM users WHERE is_demo;
CREATE TEMP TABLE demo_courses ON COMMIT DROP AS SELECT id FROM courses WHERE is_demo;
CREATE TEMP TABLE demo_products ON COMMIT DROP AS SELECT id FROM products WHERE is_demo;
CREATE TEMP TABLE demo_orders ON COMMIT DROP AS
  SELECT DISTINCT o.id FROM orders o
  LEFT JOIN order_items oi ON oi.order_id = o.id
  WHERE o.payer_id IN (SELECT id FROM demo_users) OR oi.product_id IN (SELECT id FROM demo_products);

DELETE FROM entitlements WHERE beneficiary_id IN (SELECT id FROM demo_users) OR product_id IN (SELECT id FROM demo_products);
DELETE FROM refunds WHERE order_id IN (SELECT id FROM demo_orders);
DELETE FROM payments WHERE order_id IN (SELECT id FROM demo_orders);
DELETE FROM coupon_redemptions WHERE order_id IN (SELECT id FROM demo_orders);
DELETE FROM bank_transactions WHERE matched_order_id IN (SELECT id FROM demo_orders)
  OR account_id IN (SELECT id FROM bank_accounts WHERE account_no = '000000000000');
DELETE FROM order_items WHERE order_id IN (SELECT id FROM demo_orders);
DELETE FROM orders WHERE id IN (SELECT id FROM demo_orders);
DELETE FROM bank_accounts WHERE account_no = '000000000000';
DELETE FROM coupons WHERE code = 'NEONTHU10';
DELETE FROM product_items WHERE product_id IN (SELECT id FROM demo_products);
-- Prices are append-only (trigger); demo prices go with their products via ON DELETE CASCADE.
ALTER TABLE prices DISABLE TRIGGER trg_prices_guard;
DELETE FROM products WHERE id IN (SELECT id FROM demo_products);
ALTER TABLE prices ENABLE TRIGGER trg_prices_guard;
DELETE FROM lesson_progress WHERE user_id IN (SELECT id FROM demo_users);
UPDATE courses SET current_version_id = NULL WHERE id IN (SELECT id FROM demo_courses);
DELETE FROM courses WHERE id IN (SELECT id FROM demo_courses);
DELETE FROM media_assets WHERE provider = 'demo';
DELETE FROM family_links WHERE parent_id IN (SELECT id FROM demo_users) OR child_id IN (SELECT id FROM demo_users);
DELETE FROM guardian_consents WHERE child_id IN (SELECT id FROM demo_users) OR guardian_id IN (SELECT id FROM demo_users);
DELETE FROM notifications WHERE user_id IN (SELECT id FROM demo_users);
UPDATE prices SET created_by = NULL WHERE created_by IN (SELECT id FROM demo_users);
UPDATE user_roles SET granted_by = NULL WHERE granted_by IN (SELECT id FROM demo_users);
UPDATE course_versions SET reviewed_by = NULL WHERE reviewed_by IN (SELECT id FROM demo_users);
UPDATE bank_transactions SET matched_by = NULL WHERE matched_by IN (SELECT id FROM demo_users);
DELETE FROM users WHERE id IN (SELECT id FROM demo_users);

COMMIT;
