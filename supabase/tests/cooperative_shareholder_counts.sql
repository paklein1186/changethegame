-- Nombre de sociétaires par classe (20270119110000_cooperative_shareholder_counts.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/cooperative_shareholder_counts.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
--
-- Personnes 1 à 4, organisation O (admin : 3).
--   1 : deux parts B (deux achats)            → B compte 1 personne, pas 2 ;
--   2 : une part B et une part A, non agréée  → compte en A et en B ;
--   3 : achète une part C pour O              → C compte l'organisation, pas la personne 3 ;
--   4 : une part B remboursée                 → ne compte pas.
-- Les chiffres sont comparés à ceux d'avant le test, pour tourner sur une base qui a déjà des sociétaires.
BEGIN;
INSERT INTO auth.users (id, email, aud, role)
SELECT ('fe110000-0000-4000-8000-00000000000' || n)::uuid, 's' || n || '@societaires.test', 'authenticated', 'authenticated'
FROM generate_series(1, 4) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@societaires.test' ON CONFLICT DO NOTHING;
INSERT INTO public.companies (id, name) VALUES ('fe110000-0000-4000-8000-0000000000c1', 'Organisation de test sociétaires');

CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
CREATE FUNCTION pg_temp.holders(p_class text) RETURNS integer LANGUAGE sql AS $$
  SELECT holders FROM public.cooperative_shareholder_counts() WHERE share_class = p_class
$$;

-- ─── Forme du résultat : deux colonnes, aucun identifiant, montant ni date ────────────────────────────────────
SELECT pg_temp.expect('colonnes renvoyées',
  (SELECT string_agg(a.name || ':' || format_type(a.type, NULL), ',' ORDER BY a.ord)
   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace,
        unnest(p.proargnames, p.proallargtypes, p.proargmodes) WITH ORDINALITY AS a(name, type, mode, ord)
   WHERE n.nspname = 'public' AND p.proname = 'cooperative_shareholder_counts' AND a.mode = 't'),
  'share_class:text,holders:integer');
SELECT pg_temp.expect('SECURITY DEFINER, STABLE, search_path fixé',
  (SELECT p.prosecdef::text || ',' || p.provolatile::text || ',' || coalesce(array_to_string(p.proconfig, ';'), '')
   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'cooperative_shareholder_counts'),
  'true,s,search_path=public');
SELECT pg_temp.expect('trois classes, toujours',
  (SELECT string_agg(share_class, ',' ORDER BY share_class) FROM public.cooperative_shareholder_counts()), 'A,B,C');

-- ─── Droits : visiteur et compte connecté lisent la fonction, jamais la table ─────────────────────────────────
SELECT pg_temp.expect(r || ' exécute la fonction',
  has_function_privilege(r, 'public.cooperative_shareholder_counts()', 'EXECUTE')::text, 'true')
FROM unnest(ARRAY['anon', 'authenticated']) r;
SELECT pg_temp.expect('PUBLIC n''exécute pas la fonction',
  (SELECT bool_or(acl.grantee = 0)::text
   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace, aclexplode(p.proacl) acl
   WHERE n.nspname = 'public' AND p.proname = 'cooperative_shareholder_counts'), 'false');

CREATE TEMP TABLE before_counts ON COMMIT DROP AS SELECT * FROM public.cooperative_shareholder_counts();

-- Parts écrites comme le serveur (sans compte appelant), comme stripe-webhook ou un admin plateforme.
INSERT INTO public.shareholdings (user_id, share_class, number_of_shares, purchase_price_per_share, total_paid) VALUES
  ('fe110000-0000-4000-8000-000000000001', 'B', 1, 10, 10),
  ('fe110000-0000-4000-8000-000000000001', 'B', 3, 10, 30),
  ('fe110000-0000-4000-8000-000000000002', 'B', 1, 10, 10),
  ('fe110000-0000-4000-8000-000000000002', 'A', 1, 25000, 25000);
INSERT INTO public.shareholdings (user_id, company_id, share_class, number_of_shares, purchase_price_per_share, total_paid) VALUES
  ('fe110000-0000-4000-8000-000000000003', 'fe110000-0000-4000-8000-0000000000c1', 'C', 2, 3000, 6000);
INSERT INTO public.shareholdings (user_id, share_class, number_of_shares, purchase_price_per_share, total_paid, refunded_at) VALUES
  ('fe110000-0000-4000-8000-000000000004', 'B', 1, 10, 10, now());

SELECT pg_temp.expect('A : une personne de plus (part non agréée comprise)',
  (pg_temp.holders('A') - (SELECT holders FROM before_counts WHERE share_class = 'A'))::text, '1');
SELECT pg_temp.expect('B : deux personnes de plus (deux achats comptent une fois, part remboursée exclue)',
  (pg_temp.holders('B') - (SELECT holders FROM before_counts WHERE share_class = 'B'))::text, '2');
SELECT pg_temp.expect('C : une organisation de plus, pas la personne qui a payé',
  (pg_temp.holders('C') - (SELECT holders FROM before_counts WHERE share_class = 'C'))::text, '1');

-- ─── Visiteur : la fonction répond, la table reste fermée ─────────────────────────────────────────────────────
-- Sous le rôle anon, rien d'autre que la fonction et la table : les résultats passent par des réglages locaux.
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;
SELECT set_config('test.anon_b', (SELECT holders::text FROM public.cooperative_shareholder_counts() WHERE share_class = 'B'), true);
DO $$
DECLARE v_rows integer;
BEGIN
  BEGIN
    SELECT count(*) INTO v_rows FROM public.shareholdings;
  EXCEPTION WHEN insufficient_privilege THEN v_rows := 0;
  END;
  PERFORM set_config('test.anon_rows', v_rows::text, true);
END $$;
RESET ROLE;
SELECT pg_temp.expect('visiteur : le nombre de sociétaires B se lit',
  current_setting('test.anon_b'), pg_temp.holders('B')::text);
SELECT pg_temp.expect('visiteur : shareholdings reste fermée', current_setting('test.anon_rows'), '0');

-- Un compte connecté sans part ne lit pas non plus les parts des autres.
SELECT set_config('request.jwt.claims', '{"sub":"fe110000-0000-4000-8000-000000000004","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT set_config('test.others_rows',
  (SELECT count(*)::text FROM public.shareholdings WHERE user_id <> 'fe110000-0000-4000-8000-000000000004'), true);
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.expect('compte connecté : aucune part d''une autre personne', current_setting('test.others_rows'), '0');

ROLLBACK;
