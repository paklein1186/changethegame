-- Lot du 2026-12-15 : LECTURE SEULE. Chaque ligne doit afficher present = true une fois les migrations appliquées.
SELECT f AS fonction, to_regprocedure(f) IS NOT NULL AS present
FROM (VALUES
  ('public.distribute_quest_escrow(uuid,text,text,jsonb,uuid)'),
  ('public.fil_uuid(text)'),
  ('public.account_deletion_blockers(uuid)'),
  ('public.claim_xp_reward(text,uuid)'),
  ('public.request_coin_withdrawal(numeric)'),
  ('public.join_entity(text,uuid,jsonb,text)'),
  ('public.request_territory_stewardship(uuid,text)')
) AS v(f);

-- Versions de migration du lot présentes dans le journal de Supabase.
SELECT v AS version, EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations m WHERE m.version = v) AS appliquee
FROM (VALUES ('20270114150000'), ('20270118260000'), ('20270119120000'), ('20270119130000'),
             ('20270119140000'), ('20270119150000'), ('20270119160000')) AS t(v);
