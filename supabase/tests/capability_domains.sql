-- Domaines de compétences (20270116150000_capability_domains.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/capability_domains.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 la personne · 2 une autre personne
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f3000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@domaines.test', 'authenticated', 'authenticated' FROM generate_series(1, 2) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@domaines.test' ON CONFLICT DO NOTHING;
INSERT INTO public.capabilities (id, owner_type, owner_id, label, category, status, source, confidence)
VALUES ('f3000000-0000-4000-8000-0000000000a1', 'profile', 'f3000000-0000-4000-8000-000000000001', 'Territorial strategy', 'SKILLS', 'confirmed', 'manual', 1),
       ('f3000000-0000-4000-8000-0000000000a2', 'profile', 'f3000000-0000-4000-8000-000000000001', 'Regenerative strategy', 'SKILLS', 'confirmed', 'manual', 1),
       ('f3000000-0000-4000-8000-0000000000a3', 'profile', 'f3000000-0000-4000-8000-000000000001', 'AI strategy for territories', 'SKILLS', 'inferred', 'assistant', 0.6),
       ('f3000000-0000-4000-8000-0000000000b1', 'profile', 'f3000000-0000-4000-8000-000000000002', 'Accounting', 'SKILLS', 'confirmed', 'manual', 1);

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f3000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE;
  END;
  RESET ROLE;
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

SELECT pg_temp.expect('une autre personne ne range pas mes compétences',
  pg_temp.ask(2, 'SELECT group_capabilities(ARRAY[''f3000000-0000-4000-8000-0000000000a1'', ''f3000000-0000-4000-8000-0000000000a2'']::uuid[], ''Stratégie'')'), '42501');
SELECT pg_temp.expect('on ne mélange pas les compétences de deux personnes',
  pg_temp.ask(1, 'SELECT group_capabilities(ARRAY[''f3000000-0000-4000-8000-0000000000a1'', ''f3000000-0000-4000-8000-0000000000b1'']::uuid[], ''Stratégie'')'), '42501');
SELECT pg_temp.expect('un domaine se nomme',
  pg_temp.ask(1, 'SELECT group_capabilities(ARRAY[''f3000000-0000-4000-8000-0000000000a1'', ''f3000000-0000-4000-8000-0000000000a2'']::uuid[], '' '')'), '22023');

DO $$
DECLARE d text;
BEGIN
  d := pg_temp.ask(1, 'SELECT group_capabilities(ARRAY[''f3000000-0000-4000-8000-0000000000a1'', ''f3000000-0000-4000-8000-0000000000a2'']::uuid[], ''Stratégie territoriale'', ''fr'')');
  PERFORM pg_temp.expect('le domaine est créé, confirmé, en français',
    (SELECT (is_domain AND status = 'confirmed' AND label_i18n->>'fr' = 'Stratégie territoriale')::text FROM capabilities WHERE id = d::uuid), 'true');
  PERFORM pg_temp.expect('ses compétences y sont rangées, sans service à part',
    (SELECT count(*)::text FROM capabilities WHERE domain_id = d::uuid AND status = 'confirmed' AND NOT own_service), '2');
  PERFORM pg_temp.expect('elles se réservent par le domaine (échange découverte, sujet = domaine)',
    (SELECT bool_and(EXISTS (SELECT 1 FROM jsonb_array_elements(evidence) e WHERE e->>'kind' = 'service' AND e->>'url' LIKE '%sujet=' || d))::text
       FROM capabilities WHERE domain_id = d::uuid), 'true');
  PERFORM pg_temp.expect('une compétence ne se range pas dans le domaine d''une autre personne',
    pg_temp.ask(2, format('UPDATE capabilities SET domain_id = %L WHERE id = %L RETURNING 1::text', d, 'f3000000-0000-4000-8000-0000000000b1')), '22023');
  PERFORM pg_temp.expect('on ajoute une compétence à un domaine existant (elle se confirme)',
    pg_temp.ask(1, format('SELECT group_capabilities(ARRAY[%L]::uuid[], NULL, ''fr'', %L)', 'f3000000-0000-4000-8000-0000000000a3', d)), d);
  PERFORM pg_temp.ask(1, format('SELECT ungroup_capability(%L)::text', 'f3000000-0000-4000-8000-0000000000a3'));
  PERFORM pg_temp.expect('sortie du domaine, elle reste confirmée',
    (SELECT (domain_id IS NULL AND status = 'confirmed')::text FROM capabilities WHERE id = 'f3000000-0000-4000-8000-0000000000a3'), 'true');
  PERFORM pg_temp.ask(1, format('SELECT ungroup_capability(%L)::text', d));
  PERFORM pg_temp.expect('défaire le domaine libère ses compétences et le supprime',
    (SELECT (count(*) FILTER (WHERE domain_id IS NOT NULL) = 0 AND NOT EXISTS (SELECT 1 FROM capabilities WHERE id = d::uuid))::text
       FROM capabilities WHERE owner_id = 'f3000000-0000-4000-8000-000000000001'), 'true');
END $$;

-- Proposition de l'assistant : à confirmer, rien n'est rangé avant.
DO $$
DECLARE r text; d uuid;
BEGIN
  r := pg_temp.ask(1, 'SELECT propose_skill_domain(''Stratégie territoriale'', ''Territorial strategy'', ARRAY[''f3000000-0000-4000-8000-0000000000a1'', ''f3000000-0000-4000-8000-0000000000a2'']::uuid[])::text');
  d := (r::jsonb->>'id')::uuid;
  PERFORM pg_temp.expect('le domaine proposé attend, ses compétences ne bougent pas',
    (SELECT (status = 'inferred' AND cardinality(proposed_members) = 2
             AND NOT EXISTS (SELECT 1 FROM capabilities WHERE domain_id = d))::text FROM capabilities WHERE id = d), 'true');
  PERFORM pg_temp.expect('l''assistant ne propose pas les compétences d''une autre personne',
    pg_temp.ask(1, 'SELECT propose_skill_domain(''Compta'', ''Accounting'', ARRAY[''f3000000-0000-4000-8000-0000000000b1'', ''f3000000-0000-4000-8000-0000000000a1'']::uuid[])::text'), '22023');
  PERFORM pg_temp.ask(1, format('SELECT group_capabilities(%L::uuid[], NULL, ''fr'', %L)', (SELECT proposed_members FROM capabilities WHERE id = d), d));
  PERFORM pg_temp.expect('confirmer range les compétences proposées',
    (SELECT (status = 'confirmed' AND proposed_members IS NULL)::text FROM capabilities WHERE id = d)
      || (SELECT count(*)::text FROM capabilities WHERE domain_id = d), 'true2');
END $$;
ROLLBACK;
