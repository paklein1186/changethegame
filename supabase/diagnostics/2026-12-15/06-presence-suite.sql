-- Suite du lot du 2026-12-15 (PR #273 à #281) : LECTURE SEULE. Chaque ligne doit afficher true.
SELECT f AS fonction, EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                              WHERE n.nspname = 'public' AND p.proname = f) AS present
FROM (VALUES
  ('admin_coin_withdrawals'),          -- 20270119170000
  ('fund_quest_credits'),              -- 20270119180000
  ('guard_company_member_removal'),    -- 20270119190000
  ('need_response_detail'),            -- 20270119200000
  ('platform_commission'),             -- 20270119210000
  ('territory_needs'),                 -- 20270119220000
  ('settle_quest_escrow_remainders'),  -- 20270119230000
  ('my_plan_usage')                    -- 20270119240000
) AS v(f);

SELECT v AS version, EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations m WHERE m.version = v) AS appliquee
FROM (VALUES ('20270119170000'), ('20270119180000'), ('20270119190000'), ('20270119200000'),
             ('20270119210000'), ('20270119220000'), ('20270119230000'), ('20270119240000')) AS t(v);
