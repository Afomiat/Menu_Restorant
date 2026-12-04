-- Sample data for the LOCAL development database only (make seed). Never run against Supabase.
-- One restaurant per plan, with staff, tables, categories and dishes.
-- Every staff account uses the password: password123

BEGIN;

DELETE FROM users WHERE email LIKE '%@azai.local';
DELETE FROM tenants WHERE slug IN ('demo-basic', 'demo-plus', 'demo-pro');

INSERT INTO tenants (id, slug, name, plan, theme_config) VALUES
  ('00000000-0000-0000-0000-00000000000b', 'demo-basic', 'Demo Basic Cafe', 'basic',
   '{"template": "classic", "welcomeMessage": "Menu only (Basic plan)"}'),
  ('00000000-0000-0000-0000-00000000000c', 'demo-plus', 'Demo Plus Bistro', 'plus',
   '{"template": "modern", "welcomeMessage": "QR ordering and kitchen screen (Plus plan)"}'),
  ('00000000-0000-0000-0000-00000000000d', 'demo-pro', 'Demo Pro Restaurant', 'pro',
   '{"template": "modern", "welcomeMessage": "Everything in Plus, plus staff tools (Pro plan)"}');

-- Staff sign in with their phone at /<restaurant>/admin, or with their email.
-- bcrypt hash of "password123"
INSERT INTO users (tenant_id, full_name, phone, email, password_hash, role) VALUES
  (NULL, 'Azai Team', NULL, 'superadmin@azai.local', '$2a$10$h1FfJxEZkCmxiqHhuwDuZeeCOu7KHmGYSrgfCTVFrBj3x3VruwkQ6', 'super_admin'),

  ('00000000-0000-0000-0000-00000000000b', 'Meron Tadesse', '+251911300001', 'manager@basic.azai.local', '$2a$10$h1FfJxEZkCmxiqHhuwDuZeeCOu7KHmGYSrgfCTVFrBj3x3VruwkQ6', 'manager'),

  ('00000000-0000-0000-0000-00000000000c', 'Dawit Bekele', '+251911100001', 'manager@plus.azai.local', '$2a$10$h1FfJxEZkCmxiqHhuwDuZeeCOu7KHmGYSrgfCTVFrBj3x3VruwkQ6', 'manager'),
  ('00000000-0000-0000-0000-00000000000c', 'Selam Girma', '+251911100002', 'chef@plus.azai.local', '$2a$10$h1FfJxEZkCmxiqHhuwDuZeeCOu7KHmGYSrgfCTVFrBj3x3VruwkQ6', 'chef'),
  ('00000000-0000-0000-0000-00000000000c', 'Yonas Haile', '+251911100003', 'waiter@plus.azai.local', '$2a$10$h1FfJxEZkCmxiqHhuwDuZeeCOu7KHmGYSrgfCTVFrBj3x3VruwkQ6', 'waiter'),

  ('00000000-0000-0000-0000-00000000000d', 'Hana Alemu', '+251911200001', 'manager@pro.azai.local', '$2a$10$h1FfJxEZkCmxiqHhuwDuZeeCOu7KHmGYSrgfCTVFrBj3x3VruwkQ6', 'manager'),
  ('00000000-0000-0000-0000-00000000000d', 'Liya Mekonnen', '+251911200002', 'cashier@pro.azai.local', '$2a$10$h1FfJxEZkCmxiqHhuwDuZeeCOu7KHmGYSrgfCTVFrBj3x3VruwkQ6', 'cashier'),
  ('00000000-0000-0000-0000-00000000000d', 'Abebe Kebede', '+251911200003', 'waiter@pro.azai.local', '$2a$10$h1FfJxEZkCmxiqHhuwDuZeeCOu7KHmGYSrgfCTVFrBj3x3VruwkQ6', 'waiter'),
  ('00000000-0000-0000-0000-00000000000d', 'Tigist Worku', '+251911200004', 'chef@pro.azai.local', '$2a$10$h1FfJxEZkCmxiqHhuwDuZeeCOu7KHmGYSrgfCTVFrBj3x3VruwkQ6', 'chef'),
  ('00000000-0000-0000-0000-00000000000d', 'Bereket Assefa', '+251911200005', 'waiter2@pro.azai.local', '$2a$10$h1FfJxEZkCmxiqHhuwDuZeeCOu7KHmGYSrgfCTVFrBj3x3VruwkQ6', 'waiter'),
  ('00000000-0000-0000-0000-00000000000d', 'Kidus Yohannes', '+251911200006', 'finance@pro.azai.local', '$2a$10$h1FfJxEZkCmxiqHhuwDuZeeCOu7KHmGYSrgfCTVFrBj3x3VruwkQ6', 'finance');

-- Tables 1 to 6 in every restaurant
INSERT INTO restaurant_tables (tenant_id, table_number, qr_secret)
SELECT t.id, n::text, 'local'
FROM tenants t, generate_series(1, 6) AS n
WHERE t.slug IN ('demo-basic', 'demo-plus', 'demo-pro');

-- The same Ethiopian menu in every restaurant
WITH cats AS (
  INSERT INTO categories (tenant_id, name, sort_order)
  SELECT t.id, c.name, c.sort_order
  FROM tenants t,
       (VALUES ('Mains', 1), ('Breakfast', 2), ('Drinks', 3)) AS c(name, sort_order)
  WHERE t.slug IN ('demo-basic', 'demo-plus', 'demo-pro')
  RETURNING id, tenant_id, name
)
INSERT INTO menu_items (tenant_id, category_id, name, description, price, image_url, tags, prep_minutes)
SELECT cats.tenant_id, cats.id, d.name, d.description, d.price, d.image_url, d.tags, d.prep_minutes
FROM cats
JOIN (VALUES
  ('Mains', 'Tibs', 'Sauteed beef with onion, rosemary and green pepper', 450.00, '/images/ribeye_steak.webp', ARRAY['spicy'], 15),
  ('Mains', 'Shiro', 'Chickpea stew served with injera', 220.00, '/images/cat_food.jpg', ARRAY['vegan'], 12),
  ('Mains', 'Doro Wat', 'Chicken stew with boiled egg and berbere', 520.00, '/images/pasta_taco_soup.webp', ARRAY['spicy'], 25),
  ('Breakfast', 'Firfir', 'Shredded injera with spiced butter', 180.00, '/images/spaghetti_beef_ragu.webp', ARRAY[]::text[], 10),
  ('Breakfast', 'Chechebsa', 'Flatbread with butter and berbere', 200.00, '/images/truffle_garlic_bread.webp', ARRAY[]::text[], 10),
  ('Drinks', 'Buna', 'Ethiopian coffee', 60.00, '/images/artisanal_coffee.webp', ARRAY[]::text[], 5),
  ('Drinks', 'Fresh Juice', 'Avocado, mango and papaya layers', 150.00, '/images/fresh_juice.webp', ARRAY['vegan'], 5)
) AS d(category, name, description, price, image_url, tags, prep_minutes) ON d.category = cats.name;

-- Assign waiters to tables in demo-pro (Tables 1-3 -> Abebe, Tables 4-6 -> Bereket)
UPDATE restaurant_tables rt
SET assigned_waiter_id = u.id
FROM users u
WHERE rt.tenant_id = '00000000-0000-0000-0000-00000000000d'
  AND u.tenant_id = rt.tenant_id
  AND (
    (rt.table_number IN ('1', '2', '3') AND u.email = 'waiter@pro.azai.local') OR
    (rt.table_number IN ('4', '5', '6') AND u.email = 'waiter2@pro.azai.local')
  );

-- Active kitchen orders for demo-plus (Plus kitchen board preview)
DO $$
DECLARE
  plus_id uuid := '00000000-0000-0000-0000-00000000000c';
  t1 uuid; t2 uuid; t3 uuid;
  m_tibs uuid; m_shiro uuid; m_buna uuid; m_chechebsa uuid;
  o1 uuid; o2 uuid; o3 uuid;
BEGIN
  SELECT id INTO t1 FROM restaurant_tables WHERE tenant_id = plus_id AND table_number = '1';
  SELECT id INTO t2 FROM restaurant_tables WHERE tenant_id = plus_id AND table_number = '2';
  SELECT id INTO t3 FROM restaurant_tables WHERE tenant_id = plus_id AND table_number = '3';
  SELECT id INTO m_tibs FROM menu_items WHERE tenant_id = plus_id AND name = 'Tibs';
  SELECT id INTO m_shiro FROM menu_items WHERE tenant_id = plus_id AND name = 'Shiro';
  SELECT id INTO m_buna FROM menu_items WHERE tenant_id = plus_id AND name = 'Buna';
  SELECT id INTO m_chechebsa FROM menu_items WHERE tenant_id = plus_id AND name = 'Chechebsa';

  INSERT INTO orders (tenant_id, table_id, table_number, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, created_at)
  VALUES (plus_id, t1, '1', 'seed_plus_1', 'not_started', 'unpaid', 960.00, NOW() - interval '1 minute', 15, NOW() - interval '3 minutes')
  RETURNING id INTO o1;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o1, m_tibs, 'Tibs', 450.00, 2, 'Extra rosemary'),
    (o1, m_buna, 'Buna', 60.00, 1, '');

  INSERT INTO orders (tenant_id, table_id, table_number, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, created_at)
  VALUES (plus_id, t2, '2', 'seed_plus_2', 'preparing', 'unpaid', 420.00, NOW() - interval '8 minutes', 12, NOW() - interval '6 minutes', NOW() - interval '9 minutes')
  RETURNING id INTO o2;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o2, m_shiro, 'Shiro', 220.00, 1, ''),
    (o2, m_chechebsa, 'Chechebsa', 200.00, 1, 'Less spicy');

  INSERT INTO orders (tenant_id, table_id, table_number, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, ready_at, created_at)
  VALUES (plus_id, t3, '3', 'seed_plus_3', 'ready', 'unpaid', 450.00, NOW() - interval '15 minutes', 15, NOW() - interval '14 minutes', NOW() - interval '1 minute', NOW() - interval '16 minutes')
  RETURNING id INTO o3;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o3, m_tibs, 'Tibs', 450.00, 1, '');
END $$;

-- Rich operational seed for demo-pro:
-- Kitchen board (new, cooking, late, ready, remake), Bills (open, requested, collected, confirmed, walkout),
-- Alerts (dish problems, walkout, late dish, unpaid bills), Reports & Finance (today + earlier days this month).
DO $$
DECLARE
  pro_id uuid := '00000000-0000-0000-0000-00000000000d';
  mgr_id uuid;
  cashier_id uuid;
  chef_id uuid;
  w1_id uuid;
  w2_id uuid;

  t1 uuid; t2 uuid; t3 uuid; t4 uuid; t5 uuid; t6 uuid;

  m_tibs uuid; m_shiro uuid; m_doro uuid; m_firfir uuid; m_chechebsa uuid; m_buna uuid; m_juice uuid;

  b_t1 uuid; b_t2 uuid; b_t3 uuid; b_t4 uuid; b_t4_open uuid; b_t5 uuid; b_t6 uuid;
  b_walkout uuid;
  b_hist uuid;

  o_id uuid;
  o_t1_orig uuid;
  o_t2_orig uuid;
  o_t6_orig uuid;
  o_problem_orig uuid;
  oi_problem uuid;
  o_hist_prob uuid;
  oi_hist_prob uuid;

  month_start timestamptz;
  d_ts timestamptz;
BEGIN
  SELECT id INTO mgr_id FROM users WHERE email = 'manager@pro.azai.local';
  SELECT id INTO cashier_id FROM users WHERE email = 'cashier@pro.azai.local';
  SELECT id INTO chef_id FROM users WHERE email = 'chef@pro.azai.local';
  SELECT id INTO w1_id FROM users WHERE email = 'waiter@pro.azai.local';
  SELECT id INTO w2_id FROM users WHERE email = 'waiter2@pro.azai.local';

  SELECT id INTO t1 FROM restaurant_tables WHERE tenant_id = pro_id AND table_number = '1';
  SELECT id INTO t2 FROM restaurant_tables WHERE tenant_id = pro_id AND table_number = '2';
  SELECT id INTO t3 FROM restaurant_tables WHERE tenant_id = pro_id AND table_number = '3';
  SELECT id INTO t4 FROM restaurant_tables WHERE tenant_id = pro_id AND table_number = '4';
  SELECT id INTO t5 FROM restaurant_tables WHERE tenant_id = pro_id AND table_number = '5';
  SELECT id INTO t6 FROM restaurant_tables WHERE tenant_id = pro_id AND table_number = '6';

  SELECT id INTO m_tibs FROM menu_items WHERE tenant_id = pro_id AND name = 'Tibs';
  SELECT id INTO m_shiro FROM menu_items WHERE tenant_id = pro_id AND name = 'Shiro';
  SELECT id INTO m_doro FROM menu_items WHERE tenant_id = pro_id AND name = 'Doro Wat';
  SELECT id INTO m_firfir FROM menu_items WHERE tenant_id = pro_id AND name = 'Firfir';
  SELECT id INTO m_chechebsa FROM menu_items WHERE tenant_id = pro_id AND name = 'Chechebsa';
  SELECT id INTO m_buna FROM menu_items WHERE tenant_id = pro_id AND name = 'Buna';
  SELECT id INTO m_juice FROM menu_items WHERE tenant_id = pro_id AND name = 'Fresh Juice';

  -- Start active shifts for Abebe, Bereket, and Liya
  INSERT INTO staff_shifts (tenant_id, user_id, started_at) VALUES
    (pro_id, w1_id, NOW() - interval '5 hours'),
    (pro_id, w2_id, NOW() - interval '5 hours'),
    (pro_id, cashier_id, NOW() - interval '5 hours');

  -- 1. Table 1 (Open bill, Abebe): 1 new ticket + 1 ready ticket
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, created_at)
  VALUES (pro_id, t1, '1', w1_id, 'open', NOW() - interval '20 minutes')
  RETURNING id INTO b_t1;

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, created_at)
  VALUES (pro_id, t1, '1', b_t1, 'seed_t1_a', 'not_started', 'unpaid', 1020.00, NOW() - interval '1 minute', 15, NOW() - interval '2 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_tibs, 'Tibs', 450.00, 2, 'Well done, extra green pepper'),
    (o_id, m_buna, 'Buna', 60.00, 2, 'With rue');

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, started_by, ready_at, ready_by, created_at)
  VALUES (pro_id, t1, '1', b_t1, 'seed_t1_b', 'ready', 'unpaid', 220.00, NOW() - interval '15 minutes', 12, NOW() - interval '14 minutes', chef_id, NOW() - interval '1 minute', chef_id, NOW() - interval '16 minutes')
  RETURNING id INTO o_t1_orig;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_t1_orig, m_shiro, 'Shiro', 220.00, 1, '');

  -- 2. Table 2 (Open bill, Abebe): 1 on-time cooking + 1 late cooking (triggers Alerts late-dish warning)
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, created_at)
  VALUES (pro_id, t2, '2', w1_id, 'open', NOW() - interval '35 minutes')
  RETURNING id INTO b_t2;

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, started_by, created_at)
  VALUES (pro_id, t2, '2', b_t2, 'seed_t2_a', 'preparing', 'unpaid', 700.00, NOW() - interval '5 minutes', 15, NOW() - interval '4 minutes', chef_id, NOW() - interval '6 minutes')
  RETURNING id INTO o_t2_orig;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_t2_orig, m_chechebsa, 'Chechebsa', 200.00, 2, 'Honey on the side'),
    (o_t2_orig, m_juice, 'Fresh Juice', 150.00, 2, '');

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, started_by, created_at)
  VALUES (pro_id, t2, '2', b_t2, 'seed_t2_b', 'preparing', 'unpaid', 520.00, NOW() - interval '33 minutes', 15, NOW() - interval '32 minutes', chef_id, NOW() - interval '34 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_doro, 'Doro Wat', 520.00, 1, 'Extra ayib');

  -- 3. Table 3 (Bill requested 25 mins ago, Abebe -> shows in Bills + Alerts unpaid bill escalation)
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, requested_at, created_at)
  VALUES (pro_id, t3, '3', w1_id, 'bill_requested', NOW() - interval '25 minutes', NOW() - interval '1 hour')
  RETURNING id INTO b_t3;

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, started_by, ready_at, ready_by, served_at, served_by, created_at)
  VALUES (pro_id, t3, '3', b_t3, 'seed_t3', 'delivered', 'unpaid', 750.00, NOW() - interval '55 minutes', 15, NOW() - interval '54 minutes', chef_id, NOW() - interval '41 minutes', chef_id, NOW() - interval '39 minutes', w1_id, NOW() - interval '56 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_tibs, 'Tibs', 450.00, 1, ''),
    (o_id, m_firfir, 'Firfir', 180.00, 1, ''),
    (o_id, m_buna, 'Buna', 60.00, 2, '');

  -- 4. Table 4 (Collected 18 mins ago by Bereket, waiting Cashier confirmation -> Bills To Confirm + Alerts)
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, requested_at, collected_by, collected_at, created_at)
  VALUES (pro_id, t4, '4', w2_id, 'collected', NOW() - interval '22 minutes', w2_id, NOW() - interval '18 minutes', NOW() - interval '1 hour 15 minutes')
  RETURNING id INTO b_t4;

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, started_by, ready_at, ready_by, served_at, served_by, created_at)
  VALUES (pro_id, t4, '4', b_t4, 'seed_t4', 'delivered', 'paid', 1340.00, NOW() - interval '70 minutes', 25, NOW() - interval '69 minutes', chef_id, NOW() - interval '46 minutes', chef_id, NOW() - interval '44 minutes', w2_id, NOW() - interval '72 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_doro, 'Doro Wat', 520.00, 2, ''),
    (o_id, m_juice, 'Fresh Juice', 150.00, 2, '');

  INSERT INTO bill_payments (bill_id, tenant_id, amount, method, reference, collected_by, collected_at)
  VALUES (b_t4, pro_id, 1340.00, 'telebirr', 'TXN-884120', w2_id, NOW() - interval '18 minutes');

  -- 5. Table 5 (Open bill, Bereket): delivered order with open Dish Problem + a Remake ticket in kitchen
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, created_at)
  VALUES (pro_id, t5, '5', w2_id, 'open', NOW() - interval '40 minutes')
  RETURNING id INTO b_t5;

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, started_by, ready_at, ready_by, served_at, served_by, created_at)
  VALUES (pro_id, t5, '5', b_t5, 'seed_t5_orig', 'delivered', 'unpaid', 510.00, NOW() - interval '35 minutes', 15, NOW() - interval '34 minutes', chef_id, NOW() - interval '18 minutes', chef_id, NOW() - interval '16 minutes', w2_id, NOW() - interval '36 minutes')
  RETURNING id INTO o_problem_orig;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes)
  VALUES (o_problem_orig, m_tibs, 'Tibs', 450.00, 1, 'Sizzling plate')
  RETURNING id INTO oi_problem;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes)
  VALUES (o_problem_orig, m_buna, 'Buna', 60.00, 1, '');

  INSERT INTO order_problems (tenant_id, order_id, order_item_id, reason, note, reported_by, reported_at)
  VALUES (pro_id, o_problem_orig, oi_problem, 'cold', 'Guest reports the Tibs arrived lukewarm', w2_id, NOW() - interval '7 minutes');

  -- Remake ticket waiting in kitchen for Table 5
  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, remake_of, created_at)
  VALUES (pro_id, t5, '5', b_t5, 'seed_t5_remake', 'not_started', 'unpaid', 0.00, NOW() - interval '1 minute', 12, o_problem_orig, NOW() - interval '1 minute')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_shiro, 'Shiro', 0.00, 1, 'Remake hot');

  -- Extra 4 test kitchen orders across different tables (including 2 on Table 4)
  -- New order #1 on Table 3
  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, created_at)
  VALUES (pro_id, t3, '3', b_t3, 'seed_t3_extra', 'not_started', 'unpaid', 570.00, NOW() - interval '1 minute', 15, NOW() - interval '2 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_tibs, 'Tibs', 450.00, 1, 'Medium rare'),
    (o_id, m_buna, 'Buna', 60.00, 2, '');

  -- Open bill on Table 4 with 2 orders on the same table (#2 & #3)
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, created_at)
  VALUES (pro_id, t4, '4', w2_id, 'open', NOW() - interval '10 minutes')
  RETURNING id INTO b_t4_open;

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, created_at)
  VALUES (pro_id, t4, '4', b_t4_open, 'seed_t4_open_1', 'not_started', 'unpaid', 520.00, NOW() - interval '1 minute', 10, NOW() - interval '2 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_chechebsa, 'Chechebsa', 200.00, 2, ''),
    (o_id, m_buna, 'Buna', 60.00, 2, 'No sugar');

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, started_by, created_at)
  VALUES (pro_id, t4, '4', b_t4_open, 'seed_t4_open_2', 'preparing', 'unpaid', 820.00, NOW() - interval '5 minutes', 25, NOW() - interval '3 minutes', chef_id, NOW() - interval '6 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_doro, 'Doro Wat', 520.00, 1, ''),
    (o_id, m_juice, 'Fresh Juice', 150.00, 2, '');

  -- New order #4 on Table 6
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, created_at)
  VALUES (pro_id, t6, '6', w2_id, 'open', NOW() - interval '4 minutes')
  RETURNING id INTO b_t6;

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, created_at)
  VALUES (pro_id, t6, '6', b_t6, 'seed_t6_1', 'not_started', 'unpaid', 730.00, NOW() - interval '1 minute', 12, NOW() - interval '2 minutes')
  RETURNING id INTO o_t6_orig;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_t6_orig, m_firfir, 'Firfir', 180.00, 2, ''),
    (o_t6_orig, m_shiro, 'Shiro', 220.00, 1, 'Spicy'),
    (o_t6_orig, m_juice, 'Fresh Juice', 150.00, 1, '');

  -- 3 extra Remake orders across Tables 1, 2, and 6
  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, remake_of, created_at)
  VALUES (pro_id, t1, '1', b_t1, 'seed_t1_remake', 'not_started', 'unpaid', 0.00, NOW() - interval '1 minute', 15, o_t1_orig, NOW() - interval '1 minute')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_tibs, 'Tibs', 0.00, 1, 'Remake hot off the grill');

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, started_by, remake_of, created_at)
  VALUES (pro_id, t2, '2', b_t2, 'seed_t2_remake', 'preparing', 'unpaid', 0.00, NOW() - interval '4 minutes', 20, NOW() - interval '3 minutes', chef_id, o_t2_orig, NOW() - interval '5 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_doro, 'Doro Wat', 0.00, 1, 'Remake mild berbere');

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, remake_of, created_at)
  VALUES (pro_id, t6, '6', b_t6, 'seed_t6_remake', 'not_started', 'unpaid', 0.00, NOW() - interval '1 minute', 12, o_t6_orig, NOW() - interval '1 minute')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_firfir, 'Firfir', 0.00, 1, 'Remake fresh');

  -- 6. Open Walkout from earlier today (Table 2, Abebe -> Alerts walkout decision + Bills)
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, walkout_marked_by, walkout_at, walkout_amount, walkout_note, created_at, closed_at)
  VALUES (pro_id, t2, '2', w1_id, 'walkout', w1_id, NOW() - interval '50 minutes', 390.00, 'Guests stepped outside and did not return', NOW() - interval '2 hours', NOW() - interval '50 minutes')
  RETURNING id INTO b_walkout;

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, started_by, ready_at, ready_by, served_at, served_by, created_at)
  VALUES (pro_id, t2, '2', b_walkout, 'seed_walkout', 'delivered', 'unpaid', 590.00, NOW() - interval '115 minutes', 12, NOW() - interval '114 minutes', chef_id, NOW() - interval '100 minutes', chef_id, NOW() - interval '98 minutes', w1_id, NOW() - interval '116 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_shiro, 'Shiro', 220.00, 2, ''),
    (o_id, m_juice, 'Fresh Juice', 150.00, 1, '');

  INSERT INTO bill_payments (bill_id, tenant_id, amount, method, reference, collected_by, collected_at)
  VALUES (b_walkout, pro_id, 200.00, 'cash', '', w1_id, NOW() - interval '55 minutes');

  -- 7. Confirmed bills today (populates Daily Report + Today KPIs + Bills Confirmed Today + Finance)
  -- Confirmed #1 (Cash, Abebe) + 1 resolved dish removal so removed_loss shows in Finance/Reports
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, requested_at, collected_by, collected_at, confirmed_by, confirmed_at, created_at, closed_at)
  VALUES (pro_id, t1, '1', w1_id, 'confirmed', NOW() - interval '3 hours 20 minutes', w1_id, NOW() - interval '3 hours 10 minutes', cashier_id, NOW() - interval '3 hours', NOW() - interval '4 hours', NOW() - interval '3 hours')
  RETURNING id INTO b_hist;

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, started_by, ready_at, ready_by, served_at, served_by, created_at)
  VALUES (pro_id, t1, '1', b_hist, 'seed_today_1', 'delivered', 'paid', 1120.00, NOW() - interval '235 minutes', 15, NOW() - interval '234 minutes', chef_id, NOW() - interval '218 minutes', chef_id, NOW() - interval '215 minutes', w1_id, NOW() - interval '236 minutes')
  RETURNING id INTO o_hist_prob;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_hist_prob, m_tibs, 'Tibs', 450.00, 2, ''),
    (o_hist_prob, m_shiro, 'Shiro', 220.00, 1, '');

  -- Second item removed from bill as a resolved problem (220 ETB)
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes, removed_at)
  VALUES (o_hist_prob, m_shiro, 'Shiro', 220.00, 1, 'Too slow', NOW() - interval '3 hours 15 minutes')
  RETURNING id INTO oi_hist_prob;
  INSERT INTO order_problems (tenant_id, order_id, order_item_id, reason, note, reported_by, reported_at, decision, fault, decided_by, decided_at, removed_amount)
  VALUES (pro_id, o_hist_prob, oi_hist_prob, 'too_slow', 'Guest cancelled extra Shiro after delay', w1_id, NOW() - interval '3 hours 20 minutes', 'remove_from_bill', 'kitchen', mgr_id, NOW() - interval '3 hours 15 minutes', 220.00);

  INSERT INTO bill_payments (bill_id, tenant_id, amount, method, reference, collected_by, collected_at)
  VALUES (b_hist, pro_id, 1120.00, 'cash', '', w1_id, NOW() - interval '3 hours 10 minutes');

  -- Confirmed #2 (CBE Birr Bank, Bereket)
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, requested_at, collected_by, collected_at, confirmed_by, confirmed_at, created_at, closed_at)
  VALUES (pro_id, t4, '4', w2_id, 'confirmed', NOW() - interval '2 hours 20 minutes', w2_id, NOW() - interval '2 hours 10 minutes', cashier_id, NOW() - interval '2 hours', NOW() - interval '3 hours', NOW() - interval '2 hours')
  RETURNING id INTO b_hist;

  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, started_by, ready_at, ready_by, served_at, served_by, created_at)
  VALUES (pro_id, t4, '4', b_hist, 'seed_today_2', 'delivered', 'paid', 1430.00, NOW() - interval '175 minutes', 25, NOW() - interval '174 minutes', chef_id, NOW() - interval '152 minutes', chef_id, NOW() - interval '150 minutes', w2_id, NOW() - interval '176 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_doro, 'Doro Wat', 520.00, 2, ''),
    (o_id, m_chechebsa, 'Chechebsa', 200.00, 1, ''),
    (o_id, m_buna, 'Buna', 60.00, 2, ''),
    (o_id, m_juice, 'Fresh Juice', 150.00, 1, '');
  -- Note: 520*2 + 200 + 60*2 + 150 = 1510 (adjusted below to match order total)
  UPDATE orders SET total_amount = 1510.00 WHERE id = o_id;

  INSERT INTO bill_payments (bill_id, tenant_id, amount, method, reference, collected_by, collected_at)
  VALUES (b_hist, pro_id, 1510.00, 'cbe_birr_bank', 'CBE-992041', w2_id, NOW() - interval '2 hours 10 minutes');

  -- 8. Earlier days this month (for Finance trend chart, payment pie, top dishes & staff table)
  month_start := (date_trunc('month', NOW() AT TIME ZONE 'Africa/Addis_Ababa') AT TIME ZONE 'Africa/Addis_Ababa') + interval '10 hours';

  -- Day -1 (or clamped inside current month)
  d_ts := GREATEST(month_start, NOW() - interval '1 day');
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, requested_at, collected_by, collected_at, confirmed_by, confirmed_at, created_at, closed_at)
  VALUES (pro_id, t1, '1', w1_id, 'confirmed', d_ts, w1_id, d_ts + interval '5 minutes', cashier_id, d_ts + interval '15 minutes', d_ts - interval '45 minutes', d_ts + interval '15 minutes')
  RETURNING id INTO b_hist;
  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, ready_at, served_at, created_at)
  VALUES (pro_id, t1, '1', b_hist, 'seed_m_1', 'delivered', 'paid', 1640.00, d_ts - interval '40 minutes', 15, d_ts - interval '39 minutes', d_ts - interval '25 minutes', d_ts - interval '23 minutes', d_ts - interval '42 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_tibs, 'Tibs', 450.00, 2, ''),
    (o_id, m_doro, 'Doro Wat', 520.00, 1, ''),
    (o_id, m_shiro, 'Shiro', 220.00, 1, '');
  INSERT INTO bill_payments (bill_id, tenant_id, amount, method, reference, collected_by, collected_at)
  VALUES
    (b_hist, pro_id, 1000.00, 'telebirr', 'TXN-771001', w1_id, d_ts + interval '5 minutes'),
    (b_hist, pro_id, 640.00, 'cash', '', w1_id, d_ts + interval '5 minutes');

  -- Day -3
  d_ts := GREATEST(month_start + interval '1 day', NOW() - interval '3 days');
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, requested_at, collected_by, collected_at, confirmed_by, confirmed_at, created_at, closed_at)
  VALUES (pro_id, t4, '4', w2_id, 'confirmed', d_ts, w2_id, d_ts + interval '5 minutes', cashier_id, d_ts + interval '10 minutes', d_ts - interval '40 minutes', d_ts + interval '10 minutes')
  RETURNING id INTO b_hist;
  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, ready_at, served_at, created_at)
  VALUES (pro_id, t4, '4', b_hist, 'seed_m_2', 'delivered', 'paid', 1240.00, d_ts - interval '35 minutes', 12, d_ts - interval '34 minutes', d_ts - interval '22 minutes', d_ts - interval '20 minutes', d_ts - interval '37 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_firfir, 'Firfir', 180.00, 3, ''),
    (o_id, m_chechebsa, 'Chechebsa', 200.00, 2, ''),
    (o_id, m_juice, 'Fresh Juice', 150.00, 2, '');
  INSERT INTO bill_payments (bill_id, tenant_id, amount, method, reference, collected_by, collected_at)
  VALUES (b_hist, pro_id, 1240.00, 'cbe_birr_bank', 'CBE-770302', w2_id, d_ts + interval '5 minutes');

  -- Day -6
  d_ts := GREATEST(month_start + interval '2 days', NOW() - interval '6 days');
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, requested_at, collected_by, collected_at, confirmed_by, confirmed_at, created_at, closed_at)
  VALUES (pro_id, t3, '3', w1_id, 'confirmed', d_ts, w1_id, d_ts + interval '5 minutes', cashier_id, d_ts + interval '12 minutes', d_ts - interval '50 minutes', d_ts + interval '12 minutes')
  RETURNING id INTO b_hist;
  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, ready_at, served_at, created_at)
  VALUES (pro_id, t3, '3', b_hist, 'seed_m_3', 'delivered', 'paid', 2050.00, d_ts - interval '45 minutes', 20, d_ts - interval '44 minutes', d_ts - interval '26 minutes', d_ts - interval '24 minutes', d_ts - interval '47 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_tibs, 'Tibs', 450.00, 3, ''),
    (o_id, m_doro, 'Doro Wat', 520.00, 1, ''),
    (o_id, m_buna, 'Buna', 60.00, 3, '');
  INSERT INTO bill_payments (bill_id, tenant_id, amount, method, reference, collected_by, collected_at)
  VALUES (b_hist, pro_id, 2050.00, 'telebirr', 'TXN-665410', w1_id, d_ts + interval '5 minutes');

  -- Day -10
  d_ts := GREATEST(month_start + interval '3 days', NOW() - interval '10 days');
  INSERT INTO bills (tenant_id, table_id, table_number, waiter_id, status, requested_at, collected_by, collected_at, confirmed_by, confirmed_at, created_at, closed_at)
  VALUES (pro_id, t5, '5', w2_id, 'confirmed', d_ts, w2_id, d_ts + interval '4 minutes', cashier_id, d_ts + interval '10 minutes', d_ts - interval '40 minutes', d_ts + interval '10 minutes')
  RETURNING id INTO b_hist;
  INSERT INTO orders (tenant_id, table_id, table_number, bill_id, customer_session_token, status, payment_status, total_amount, grace_period_ends_at, target_minutes, started_at, ready_at, served_at, created_at)
  VALUES (pro_id, t5, '5', b_hist, 'seed_m_4', 'delivered', 'paid', 1360.00, d_ts - interval '35 minutes', 15, d_ts - interval '34 minutes', d_ts - interval '20 minutes', d_ts - interval '18 minutes', d_ts - interval '37 minutes')
  RETURNING id INTO o_id;
  INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, notes) VALUES
    (o_id, m_shiro, 'Shiro', 220.00, 3, ''),
    (o_id, m_chechebsa, 'Chechebsa', 200.00, 2, ''),
    (o_id, m_juice, 'Fresh Juice', 150.00, 2, '');
  INSERT INTO bill_payments (bill_id, tenant_id, amount, method, reference, collected_by, collected_at)
  VALUES (b_hist, pro_id, 1360.00, 'cash', '', w2_id, d_ts + interval '4 minutes');
END $$;

COMMIT;
