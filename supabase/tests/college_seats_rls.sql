-- Collèges de la coopérative (20270117200000_college_seats.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/college_seats_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 admin plateforme · 2 sociétaire (part C) · 3 sociétaire B (sans siège) · 4 admin de l'organisation · 5 et 6 membres de l'organisation
INSERT INTO auth.users (id, email, aud, role)
SELECT ('fc100000-0000-4000-8000-00000000000' || n)::uuid, 'c' || n || '@colleges.test', 'authenticated', 'authenticated'
FROM generate_series(1, 6) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@colleges.test' ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES ('fc100000-0000-4000-8000-000000000001', 'admin');

INSERT INTO public.topics (id, name, slug) VALUES
  ('fc100000-0000-4000-8000-0000000000a1', 'Maison test 1', 'maison-test-college-1'),
  ('fc100000-0000-4000-8000-0000000000a2', 'Maison test 2', 'maison-test-college-2'),
  ('fc100000-0000-4000-8000-0000000000a3', 'Maison test 3', 'maison-test-college-3'),
  ('fc100000-0000-4000-8000-0000000000a4', 'Maison test 4', 'maison-test-college-4');
INSERT INTO public.topics (id, name, slug, is_deleted) VALUES
  ('fc100000-0000-4000-8000-0000000000a9', 'Maison supprimée', 'maison-test-college-9', true);

INSERT INTO public.companies (id, name) VALUES ('fc100000-0000-4000-8000-0000000000c1', 'Coopérative de test collèges');
INSERT INTO public.company_members (company_id, user_id, role) VALUES
  ('fc100000-0000-4000-8000-0000000000c1', 'fc100000-0000-4000-8000-000000000004', 'ADMIN'),
  ('fc100000-0000-4000-8000-0000000000c1', 'fc100000-0000-4000-8000-000000000005', 'MEMBER'),
  ('fc100000-0000-4000-8000-0000000000c1', 'fc100000-0000-4000-8000-000000000006', 'MEMBER');

-- Part C du sociétaire 2, pas encore agréée (la classe C est acceptée). Part B agréée du sociétaire 3.
-- Steward déjà nommé sur la maison 1.
INSERT INTO public.shareholdings (id, user_id, share_class, number_of_shares, purchase_price_per_share, total_paid)
VALUES ('fc100000-0000-4000-8000-0000000000b1', 'fc100000-0000-4000-8000-000000000002', 'C', 1, 3000, 3000);
INSERT INTO public.shareholdings (id, user_id, share_class, number_of_shares, purchase_price_per_share, total_paid, admitted_at)
VALUES ('fc100000-0000-4000-8000-0000000000b5', 'fc100000-0000-4000-8000-000000000003', 'B', 1, 10, 10, now());
INSERT INTO public.topic_stewards (topic_id, user_id) VALUES
  ('fc100000-0000-4000-8000-0000000000a1', 'fc100000-0000-4000-8000-000000000002');

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"fc100000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := CASE WHEN SQLSTATE = 'P0001' THEN SQLERRM ELSE SQLSTATE END;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
CREATE FUNCTION pg_temp.can(p_role text, p_name text) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN bool_or(has_function_privilege(p_role, p.oid, 'EXECUTE')) THEN 'oui' ELSE 'non' END
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = p_name
$$;
CREATE FUNCTION pg_temp.stewards(p_topic text, p_user int) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(source, ',' ORDER BY source), 'aucun') FROM public.topic_stewards
  WHERE topic_id = p_topic::uuid AND user_id = ('fc100000-0000-4000-8000-00000000000' || p_user)::uuid
$$;

-- Droits d'exécution
SELECT pg_temp.expect(f || ' : visiteur', pg_temp.can('anon', f), 'non'),
       pg_temp.expect(f || ' : compte connecté', pg_temp.can('authenticated', f), 'oui')
FROM unnest(ARRAY['choose_colleges', 'designate_college_member', 'my_college_seats', 'cooperative_vote_weight']) f;
SELECT pg_temp.expect(f || ' : interne', pg_temp.can('authenticated', f), 'non')
FROM unnest(ARRAY['college_holder_shares', 'college_holder_votes', 'college_next_change_at', 'college_sync_steward']) f;

-- Sans part A ou C agréée, pas de siège : une part B n'en porte pas
SELECT pg_temp.expect('part B sans siège',
  pg_temp.ask(3, $q$SELECT public.choose_colleges(ARRAY['fc100000-0000-4000-8000-0000000000a1']::uuid[])::text$q$),
  'college_no_share');
SELECT pg_temp.expect('sociétaire B absent de Mes collèges',
  pg_temp.ask(3, $q$SELECT public.my_college_seats()::text$q$), '[]');
SELECT pg_temp.expect('part non agréée',
  pg_temp.ask(2, $q$SELECT public.choose_colleges(ARRAY['fc100000-0000-4000-8000-0000000000a1']::uuid[])::text$q$),
  'college_no_share');

UPDATE public.shareholdings SET admitted_at = now() WHERE id = 'fc100000-0000-4000-8000-0000000000b1';

SELECT pg_temp.expect('quatre maisons refusées',
  pg_temp.ask(2, $q$SELECT public.choose_colleges(ARRAY['fc100000-0000-4000-8000-0000000000a1', 'fc100000-0000-4000-8000-0000000000a2',
    'fc100000-0000-4000-8000-0000000000a3', 'fc100000-0000-4000-8000-0000000000a4']::uuid[])::text$q$),
  'college_too_many');
SELECT pg_temp.expect('maison supprimée refusée',
  pg_temp.ask(2, $q$SELECT public.choose_colleges(ARRAY['fc100000-0000-4000-8000-0000000000a9']::uuid[])::text$q$),
  'college_unknown_house');

-- Premier choix libre, puis une place libre se remplit sans attendre
SELECT pg_temp.expect('premier choix',
  pg_temp.ask(2, $q$SELECT jsonb_array_length(public.choose_colleges(ARRAY['fc100000-0000-4000-8000-0000000000a1',
    'fc100000-0000-4000-8000-0000000000a2']::uuid[])->'added')::text$q$),
  '2');
SELECT pg_temp.expect('troisième place remplie',
  pg_temp.ask(2, $q$SELECT jsonb_array_length(public.choose_colleges(ARRAY['fc100000-0000-4000-8000-0000000000a1',
    'fc100000-0000-4000-8000-0000000000a2', 'fc100000-0000-4000-8000-0000000000a3']::uuid[])->'added')::text$q$),
  '1');
SELECT pg_temp.expect('trois sièges actifs',
  (SELECT count(*)::text FROM public.college_seats WHERE holder_user_id = 'fc100000-0000-4000-8000-000000000002' AND ended_at IS NULL), '3');

-- Miroir : la nomination n'est pas écrasée, les autres maisons ont une ligne 'part'
SELECT pg_temp.expect('nomination gardée', pg_temp.stewards('fc100000-0000-4000-8000-0000000000a1', 2), 'nomination');
SELECT pg_temp.expect('siège de part en maison 2', pg_temp.stewards('fc100000-0000-4000-8000-0000000000a2', 2), 'part');

-- Un changement par an
SELECT pg_temp.expect('changement trop tôt',
  pg_temp.ask(2, $q$SELECT public.choose_colleges(ARRAY['fc100000-0000-4000-8000-0000000000a1', 'fc100000-0000-4000-8000-0000000000a2',
    'fc100000-0000-4000-8000-0000000000a4']::uuid[])::text$q$),
  'college_too_soon');
UPDATE public.college_seats SET chosen_at = now() - interval '366 days'
WHERE holder_user_id = 'fc100000-0000-4000-8000-000000000002';
SELECT pg_temp.expect('changement après un an',
  pg_temp.ask(2, $q$SELECT (public.choose_colleges(ARRAY['fc100000-0000-4000-8000-0000000000a1', 'fc100000-0000-4000-8000-0000000000a2',
    'fc100000-0000-4000-8000-0000000000a4']::uuid[])->'removed'->>0)$q$),
  'fc100000-0000-4000-8000-0000000000a3');
SELECT pg_temp.expect('ligne part retirée de la maison quittée', pg_temp.stewards('fc100000-0000-4000-8000-0000000000a3', 2), 'aucun');
SELECT pg_temp.expect('second changement dans l''année',
  pg_temp.ask(2, $q$SELECT public.choose_colleges(ARRAY['fc100000-0000-4000-8000-0000000000a1', 'fc100000-0000-4000-8000-0000000000a2',
    'fc100000-0000-4000-8000-0000000000a3']::uuid[])::text$q$),
  'college_too_soon');

-- Lecture : les sièges ne sont lus que par les intéressés ; le miroir reste public comme les stewards
SELECT pg_temp.expect('un autre membre ne lit pas les sièges',
  pg_temp.ask(3, $q$SELECT count(*)::text FROM public.college_seats$q$), '0');
SELECT pg_temp.expect('le sociétaire lit ses sièges',
  pg_temp.ask(2, $q$SELECT count(*)::text FROM public.college_seats WHERE ended_at IS NULL$q$), '3');
SELECT pg_temp.expect('le miroir reste lisible',
  pg_temp.ask(3, $q$SELECT count(*)::text FROM public.topic_stewards WHERE user_id = 'fc100000-0000-4000-8000-000000000002'$q$), '3');

-- Personne n'écrit les sièges ni les lignes 'part' à la main
SELECT pg_temp.expect('pas d''écriture directe des sièges',
  pg_temp.ask(2, $q$INSERT INTO public.college_seats (holder_user_id, seat_user_id, topic_id)
    VALUES ('fc100000-0000-4000-8000-000000000002', 'fc100000-0000-4000-8000-000000000002', 'fc100000-0000-4000-8000-0000000000a3') RETURNING 'écrit'$q$),
  '42501');
SELECT pg_temp.expect('un admin n''écrit pas de ligne part',
  pg_temp.ask(1, $q$INSERT INTO public.topic_stewards (topic_id, user_id, source)
    VALUES ('fc100000-0000-4000-8000-0000000000a3', 'fc100000-0000-4000-8000-000000000003', 'part') RETURNING 'écrit'$q$),
  '42501');
SELECT pg_temp.expect('un admin ne retire pas une ligne part',
  pg_temp.ask(1, $q$DELETE FROM public.topic_stewards WHERE user_id = 'fc100000-0000-4000-8000-000000000002' AND source = 'part' RETURNING 'retiré'$q$),
  '42501');

-- Organisation : seuls ses admins désignent, parmi ses membres
SELECT pg_temp.expect('un membre ne désigne pas',
  pg_temp.ask(5, $q$SELECT public.designate_college_member('fc100000-0000-4000-8000-0000000000c1', 'fc100000-0000-4000-8000-000000000005')::text$q$),
  '42501');
SELECT pg_temp.expect('désigner hors de l''organisation',
  pg_temp.ask(4, $q$SELECT public.designate_college_member('fc100000-0000-4000-8000-0000000000c1', 'fc100000-0000-4000-8000-000000000003')::text$q$),
  'college_not_member');
SELECT pg_temp.expect('désignation par l''admin',
  pg_temp.ask(4, $q$SELECT public.designate_college_member('fc100000-0000-4000-8000-0000000000c1', 'fc100000-0000-4000-8000-000000000005')::text$q$),
  '');
SELECT pg_temp.expect('organisation sans part agréée',
  pg_temp.ask(4, $q$SELECT public.choose_colleges(ARRAY['fc100000-0000-4000-8000-0000000000a2']::uuid[], 'fc100000-0000-4000-8000-0000000000c1')::text$q$),
  'college_no_share');
INSERT INTO public.shareholdings (id, user_id, company_id, share_class, number_of_shares, purchase_price_per_share, total_paid, admitted_at)
VALUES ('fc100000-0000-4000-8000-0000000000b2', 'fc100000-0000-4000-8000-000000000004', 'fc100000-0000-4000-8000-0000000000c1', 'A', 1, 25000, 25000, now()),
       ('fc100000-0000-4000-8000-0000000000b3', 'fc100000-0000-4000-8000-000000000004', 'fc100000-0000-4000-8000-0000000000c1', 'C', 1, 3000, 3000, now() + interval '1 second');
SELECT pg_temp.expect('un membre ne choisit pas pour l''organisation',
  pg_temp.ask(6, $q$SELECT public.choose_colleges(ARRAY['fc100000-0000-4000-8000-0000000000a2']::uuid[], 'fc100000-0000-4000-8000-0000000000c1')::text$q$),
  '42501');
SELECT pg_temp.expect('choix de l''organisation',
  pg_temp.ask(4, $q$SELECT jsonb_array_length(public.choose_colleges(ARRAY['fc100000-0000-4000-8000-0000000000a2']::uuid[], 'fc100000-0000-4000-8000-0000000000c1')->'added')::text$q$),
  '1');
SELECT pg_temp.expect('la personne désignée siège', pg_temp.stewards('fc100000-0000-4000-8000-0000000000a2', 5), 'part');
SELECT pg_temp.expect('l''admin ne siège pas', pg_temp.stewards('fc100000-0000-4000-8000-0000000000a2', 4), 'aucun');
SELECT pg_temp.expect('une personne à la fois',
  pg_temp.ask(4, $q$SELECT public.designate_college_member('fc100000-0000-4000-8000-0000000000c1', 'fc100000-0000-4000-8000-000000000006')::text$q$),
  '');
SELECT pg_temp.expect('l''ancienne personne ne siège plus', pg_temp.stewards('fc100000-0000-4000-8000-0000000000a2', 5), 'aucun');
SELECT pg_temp.expect('la nouvelle personne siège', pg_temp.stewards('fc100000-0000-4000-8000-0000000000a2', 6), 'part');
SELECT pg_temp.expect('désignations notifiées par l''admin (5 puis 6)',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'COLLEGE_DESIGNATED'
     AND sender_user_id = 'fc100000-0000-4000-8000-000000000004'
     AND user_id IN ('fc100000-0000-4000-8000-000000000005', 'fc100000-0000-4000-8000-000000000006')
     AND data->'i18n'->>'key' = 'collegeDesignated'), '2');
SELECT pg_temp.expect('la personne désignée voit le siège sans le gérer',
  pg_temp.ask(6, $q$SELECT (public.my_college_seats()->0->>'can_manage')$q$), 'false');
SELECT pg_temp.expect('l''admin gère le siège',
  pg_temp.ask(4, $q$SELECT (public.my_college_seats()->0->>'can_manage')$q$), 'true');

-- Voix par personne, classe la plus haute (A 3, C 2, B 1), jamais une somme ; seulement pour soi
INSERT INTO public.shareholdings (id, user_id, share_class, number_of_shares, purchase_price_per_share, total_paid, admitted_at)
VALUES ('fc100000-0000-4000-8000-0000000000b4', 'fc100000-0000-4000-8000-000000000002', 'B', 3, 10, 30, now());
SELECT pg_temp.expect('voix du sociétaire C (+ trois parts B) : pas une somme',
  pg_temp.ask(2, $q$SELECT public.cooperative_vote_weight('fc100000-0000-4000-8000-000000000002')::text$q$), '2');
SELECT pg_temp.expect('voix du sociétaire B',
  pg_temp.ask(3, $q$SELECT public.cooperative_vote_weight('fc100000-0000-4000-8000-000000000003')::text$q$), '1');
SELECT pg_temp.expect('voix de la personne désignée (A et C : la plus haute)',
  pg_temp.ask(6, $q$SELECT public.cooperative_vote_weight('fc100000-0000-4000-8000-000000000006')::text$q$), '3');
SELECT pg_temp.expect('voix de l''ancienne personne désignée',
  pg_temp.ask(5, $q$SELECT public.cooperative_vote_weight('fc100000-0000-4000-8000-000000000005')::text$q$), '0');
SELECT pg_temp.expect('voix d''un autre',
  pg_temp.ask(3, $q$SELECT public.cooperative_vote_weight('fc100000-0000-4000-8000-000000000002')::text$q$), '42501');

-- Le siège suit la part : une autre part A ou C agréée le reprend, sinon il tombe (une part B ne le garde pas)
UPDATE public.shareholdings SET refunded_at = now() WHERE id = 'fc100000-0000-4000-8000-0000000000b2';
SELECT pg_temp.expect('siège repris par la part C',
  (SELECT holding_id::text FROM public.college_seats WHERE holder_company_id = 'fc100000-0000-4000-8000-0000000000c1' AND ended_at IS NULL),
  'fc100000-0000-4000-8000-0000000000b3');
SELECT pg_temp.expect('voix de la personne désignée après remboursement de la part A',
  public.cooperative_vote_weight('fc100000-0000-4000-8000-000000000006')::text, '2');
SELECT pg_temp.expect('siège repris, aucune fin notifiée',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'COLLEGE_SEATS_ENDED'), '0');
-- Remboursement par l'admin plateforme : la personne qui siégeait est avertie.
SELECT set_config('request.jwt.claims', '{"sub":"fc100000-0000-4000-8000-000000000001","role":"authenticated"}', true);
UPDATE public.shareholdings SET refunded_at = now() WHERE id = 'fc100000-0000-4000-8000-0000000000b1';
SELECT set_config('request.jwt.claims', '', true);
SELECT pg_temp.expect('fin des sièges notifiée une fois',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'COLLEGE_SEATS_ENDED'
     AND user_id = 'fc100000-0000-4000-8000-000000000002' AND sender_user_id = 'fc100000-0000-4000-8000-000000000001'
     AND data->'i18n'->>'key' = 'collegeSeatsEnded'), '1');
SELECT pg_temp.expect('sièges tombés avec la part C malgré les parts B',
  (SELECT count(*)::text FROM public.college_seats WHERE holder_user_id = 'fc100000-0000-4000-8000-000000000002' AND ended_at IS NULL), '0');
SELECT pg_temp.expect('fin pour cause de part (maisons 1, 2 et 4)',
  (SELECT count(*)::text FROM public.college_seats
   WHERE holder_user_id = 'fc100000-0000-4000-8000-000000000002' AND end_reason = 'part'), '3');
SELECT pg_temp.expect('la nomination reste après la part', pg_temp.stewards('fc100000-0000-4000-8000-0000000000a1', 2), 'nomination');
SELECT pg_temp.expect('ligne part retirée', pg_temp.stewards('fc100000-0000-4000-8000-0000000000a2', 2), 'aucun');
SELECT pg_temp.expect('reste la voix de la part B', public.cooperative_vote_weight('fc100000-0000-4000-8000-000000000002')::text, '1');

SELECT 'Tous les contrôles des collèges sont passés' AS resultat;
ROLLBACK;
