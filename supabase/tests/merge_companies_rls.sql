-- Fusion des organisations en double (20270117210000_merge_companies.sql) : réservée aux admins de la plateforme,
-- références déplacées et dédoublonnées, liens de guilde (« holder » repris par la fiche gardée), refus quand il y a
-- de l'argent, redirection de la fiche fusionnée.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/merge_companies_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 admin de la plateforme · 2 personne ordinaire (abonnée aux deux fiches) · 3 membre des deux fiches
INSERT INTO auth.users (id, email, aud, role)
SELECT ('fa000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@fusion.test', 'authenticated', 'authenticated' FROM generate_series(1, 3) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@fusion.test' ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES ('fa000000-0000-4000-8000-000000000001', 'admin');

-- c1 gardée (plus ancienne, sans description), c2 et c3 doublons ; c3 a un solde : la fusion qui l'inclut est refusée.
INSERT INTO public.companies (id, name, description, logo_url, website_url, created_at) VALUES
  ('fa000000-0000-4000-8000-0000000000c1', 'makesense', NULL, NULL, 'https://makesense.org', now() - interval '18 seconds'),
  ('fa000000-0000-4000-8000-0000000000c2', 'Makesense', 'Une description réelle', 'https://makesense.org/logo.png', 'https://makesense.org', now() - interval '9 seconds'),
  ('fa000000-0000-4000-8000-0000000000c3', 'MAKESENSE.', NULL, NULL, NULL, now());
UPDATE public.companies SET coins_balance = 5 WHERE id = 'fa000000-0000-4000-8000-0000000000c3';

INSERT INTO public.topics (id, name, slug) VALUES
  ('fa000000-0000-4000-8000-0000000000d1', 'Fusion thème 1', 'fusion-theme-1'),
  ('fa000000-0000-4000-8000-0000000000d2', 'Fusion thème 2', 'fusion-theme-2');
INSERT INTO public.company_topics (company_id, topic_id) VALUES
  ('fa000000-0000-4000-8000-0000000000c1', 'fa000000-0000-4000-8000-0000000000d1'),
  ('fa000000-0000-4000-8000-0000000000c2', 'fa000000-0000-4000-8000-0000000000d1'),
  ('fa000000-0000-4000-8000-0000000000c2', 'fa000000-0000-4000-8000-0000000000d2');
INSERT INTO public.company_members (company_id, user_id, role) VALUES
  ('fa000000-0000-4000-8000-0000000000c1', 'fa000000-0000-4000-8000-000000000003', 'member'),
  ('fa000000-0000-4000-8000-0000000000c2', 'fa000000-0000-4000-8000-000000000003', 'ADMIN');
INSERT INTO public.follows (follower_id, target_type, target_id) VALUES
  ('fa000000-0000-4000-8000-000000000002', 'COMPANY', 'fa000000-0000-4000-8000-0000000000c1'),
  ('fa000000-0000-4000-8000-000000000002', 'COMPANY', 'fa000000-0000-4000-8000-0000000000c2');

-- Guilde a1 : un lien « member » validé vers chaque fiche, puis celui de c2 devient « holder » (cas makesense) ;
-- guilde a2 : seule c2 y est liée, le lien passe à c1 ; guilde a3 : c2 seule structure porteuse, c1 le devient.
INSERT INTO public.guilds (id, name, created_by_user_id) VALUES
  ('fa000000-0000-4000-8000-0000000000a1', 'Guilde fusion', 'fa000000-0000-4000-8000-000000000001'),
  ('fa000000-0000-4000-8000-0000000000a2', 'Guilde fusion 2', 'fa000000-0000-4000-8000-000000000001'),
  ('fa000000-0000-4000-8000-0000000000a3', 'Guilde fusion 3', 'fa000000-0000-4000-8000-000000000001');
INSERT INTO public.guild_entity_links (guild_id, entity_type, entity_id, link_type, status) VALUES
  ('fa000000-0000-4000-8000-0000000000a1', 'COMPANY', 'fa000000-0000-4000-8000-0000000000c1', 'member', 'validated'),
  ('fa000000-0000-4000-8000-0000000000a1', 'COMPANY', 'fa000000-0000-4000-8000-0000000000c2', 'holder', 'validated'),
  ('fa000000-0000-4000-8000-0000000000a1', 'COMPANY', 'fa000000-0000-4000-8000-0000000000c3', 'member', 'validated'),
  ('fa000000-0000-4000-8000-0000000000a2', 'COMPANY', 'fa000000-0000-4000-8000-0000000000c2', 'member', 'validated'),
  ('fa000000-0000-4000-8000-0000000000a3', 'COMPANY', 'fa000000-0000-4000-8000-0000000000c2', 'holder', 'validated');

-- Résultat d'une requête d'une seule valeur, lancée par la personne n ; message ou code d'erreur en cas de refus.
CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"fa000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  PERFORM set_config('app.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := CASE WHEN SQLSTATE = '22023' THEN SQLERRM ELSE SQLSTATE END;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('app.role', '', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
CREATE FUNCTION pg_temp.expect_like(p_label text, p_got text, p_pattern text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS NULL OR p_got NOT LIKE p_pattern THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_pattern, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

-- 1. Réservé aux admins de la plateforme, appel comme liste.
SELECT pg_temp.expect('une personne ordinaire ne fusionne pas',
  pg_temp.ask(2, $q$SELECT public.admin_merge_companies('fa000000-0000-4000-8000-0000000000c1', ARRAY['fa000000-0000-4000-8000-0000000000c2']::uuid[])::text$q$), '42501');
SELECT pg_temp.expect('une personne ordinaire ne voit pas les doublons',
  pg_temp.ask(2, 'SELECT count(*)::text FROM public.admin_company_duplicates()'), '42501');
SELECT pg_temp.expect('anon ne fusionne pas', (SELECT has_function_privilege('anon', 'public.admin_merge_companies(uuid, uuid[])', 'EXECUTE')::text), 'false');
SELECT pg_temp.expect('les fonctions internes sont fermées',
  (SELECT has_function_privilege('authenticated', 'public.merge_company_move_refs(text, text, text, uuid, uuid, text[], text)', 'EXECUTE')::text), 'false');

-- 2. Doublons : les trois fiches dans un groupe (même nom normalisé), c3 marquée « argent ».
SELECT pg_temp.expect('les trois fiches au même nom forment un groupe',
  pg_temp.ask(1, $q$SELECT count(*)::text FROM public.admin_company_duplicates() WHERE group_key = 'name:makesense'$q$), '3');
SELECT pg_temp.expect('c3 a de l''argent',
  pg_temp.ask(1, $q$SELECT money_ref FROM public.admin_company_duplicates() WHERE id = 'fa000000-0000-4000-8000-0000000000c3'$q$), 'companies.coins_balance');

-- 3. Refus.
SELECT pg_temp.expect_like('la fiche gardée ne peut pas être fusionnée',
  pg_temp.ask(1, $q$SELECT public.admin_merge_companies('fa000000-0000-4000-8000-0000000000c1', ARRAY['fa000000-0000-4000-8000-0000000000c1']::uuid[])::text$q$), '%ne peut pas être aussi fusionnée%');
SELECT pg_temp.expect_like('rien à fusionner',
  pg_temp.ask(1, $q$SELECT public.admin_merge_companies('fa000000-0000-4000-8000-0000000000c1', ARRAY[]::uuid[])::text$q$), 'Choisissez%');
SELECT pg_temp.expect_like('argent : tout est refusé',
  pg_temp.ask(1, $q$SELECT public.admin_merge_companies('fa000000-0000-4000-8000-0000000000c1', ARRAY['fa000000-0000-4000-8000-0000000000c2', 'fa000000-0000-4000-8000-0000000000c3']::uuid[])::text$q$),
  '%MAKESENSE.%companies.coins_balance%');
SELECT pg_temp.expect('après le refus, c2 n''a pas bougé',
  (SELECT count(*)::text FROM public.company_topics WHERE company_id = 'fa000000-0000-4000-8000-0000000000c2'), '2');

-- 4. Fusion de c2 dans c1.
SELECT pg_temp.expect_like('la fusion passe',
  pg_temp.ask(1, $q$SELECT public.admin_merge_companies('fa000000-0000-4000-8000-0000000000c1', ARRAY['fa000000-0000-4000-8000-0000000000c2']::uuid[])::text$q$), '%"kept": "fa000000-0000-4000-8000-0000000000c1"%');
SELECT pg_temp.expect('thèmes : le doublon retiré, le nouveau déplacé',
  (SELECT string_agg(topic_id::text, ',' ORDER BY topic_id) FROM public.company_topics WHERE company_id = 'fa000000-0000-4000-8000-0000000000c1'),
  'fa000000-0000-4000-8000-0000000000d1,fa000000-0000-4000-8000-0000000000d2');
SELECT pg_temp.expect('plus aucun thème sur c2',
  (SELECT count(*)::text FROM public.company_topics WHERE company_id = 'fa000000-0000-4000-8000-0000000000c2'), '0');
SELECT pg_temp.expect('membre des deux : une ligne, le rôle le plus haut',
  (SELECT string_agg(upper(role::text), ',') FROM public.company_members WHERE user_id = 'fa000000-0000-4000-8000-000000000003'
     AND company_id IN ('fa000000-0000-4000-8000-0000000000c1', 'fa000000-0000-4000-8000-0000000000c2')), 'ADMIN');
SELECT pg_temp.expect('abonnée aux deux : un seul abonnement, à c1',
  (SELECT string_agg(target_id::text, ',') FROM public.follows WHERE follower_id = 'fa000000-0000-4000-8000-000000000002'
     AND upper(target_type::text) = 'COMPANY'), 'fa000000-0000-4000-8000-0000000000c1');
SELECT pg_temp.expect('guilde a1 : le lien de c2 retiré, c1 devient structure porteuse',
  (SELECT string_agg(entity_id::text || ':' || link_type, ',' ORDER BY entity_id) FROM public.guild_entity_links
     WHERE guild_id = 'fa000000-0000-4000-8000-0000000000a1'),
  'fa000000-0000-4000-8000-0000000000c1:holder,fa000000-0000-4000-8000-0000000000c3:member');
SELECT pg_temp.expect('guilde a2 : le lien passe à c1',
  (SELECT string_agg(entity_id::text || ':' || link_type || ':' || status, ',') FROM public.guild_entity_links
     WHERE guild_id = 'fa000000-0000-4000-8000-0000000000a2'), 'fa000000-0000-4000-8000-0000000000c1:member:validated');
SELECT pg_temp.expect('guilde a3 : la structure porteuse passe à c1, sans être effacée',
  (SELECT string_agg(entity_id::text || ':' || link_type || ':' || status, ',') FROM public.guild_entity_links
     WHERE guild_id = 'fa000000-0000-4000-8000-0000000000a3'), 'fa000000-0000-4000-8000-0000000000c1:holder:validated');
SELECT pg_temp.expect('champs vides complétés, jamais écrasés',
  (SELECT concat_ws('|', description, logo_url, website_url) FROM public.companies WHERE id = 'fa000000-0000-4000-8000-0000000000c1'),
  'Une description réelle|https://makesense.org/logo.png|https://makesense.org');
SELECT pg_temp.expect('c2 supprimée et fusionnée dans c1',
  (SELECT is_deleted::text || ':' || merged_into_id::text FROM public.companies WHERE id = 'fa000000-0000-4000-8000-0000000000c2'),
  'true:fa000000-0000-4000-8000-0000000000c1');
SELECT pg_temp.expect('trace de la fusion',
  (SELECT count(*)::text FROM public.company_merges WHERE dropped_company_id = 'fa000000-0000-4000-8000-0000000000c2'
     AND kept_company_id = 'fa000000-0000-4000-8000-0000000000c1' AND merged_by = 'fa000000-0000-4000-8000-000000000001'), '1');
SELECT pg_temp.expect('la trace n''est pas lisible par une personne ordinaire',
  pg_temp.ask(2, 'SELECT count(*)::text FROM public.company_merges'), '0');

-- 5. Redirection et nouvelle fusion refusée.
SELECT pg_temp.expect('la page de c2 mène à c1, même sans compte',
  (SELECT public.company_merged_into('fa000000-0000-4000-8000-0000000000c2')::text), 'fa000000-0000-4000-8000-0000000000c1');
SELECT pg_temp.expect('une fiche non fusionnée ne mène nulle part',
  (SELECT coalesce(public.company_merged_into('fa000000-0000-4000-8000-0000000000c1')::text, 'null')), 'null');
SELECT pg_temp.expect('anon peut suivre la redirection',
  (SELECT has_function_privilege('anon', 'public.company_merged_into(uuid)', 'EXECUTE')::text), 'true');
SELECT pg_temp.expect_like('une fiche déjà fusionnée ne l''est pas deux fois',
  pg_temp.ask(1, $q$SELECT public.admin_merge_companies('fa000000-0000-4000-8000-0000000000c3', ARRAY['fa000000-0000-4000-8000-0000000000c2']::uuid[])::text$q$), '%déjà fusionnée%');
SELECT pg_temp.expect('c2 sort des doublons, c1 et c3 y restent',
  pg_temp.ask(1, $q$SELECT string_agg(id::text, ',' ORDER BY id) FROM public.admin_company_duplicates() WHERE group_key = 'name:makesense'$q$),
  'fa000000-0000-4000-8000-0000000000c1,fa000000-0000-4000-8000-0000000000c3');

ROLLBACK;
