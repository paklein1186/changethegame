-- Une voix par personne (20270118160000_one_vote_per_member.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/one_vote_per_member.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 sans part · 2 part B puis C puis A · 3 part B, désigné par l'organisation · 4 admin de l'organisation · 5 cinq parts B
-- 6 part C seule · 7 part B remboursée
INSERT INTO auth.users (id, email, aud, role)
SELECT ('fd100000-0000-4000-8000-00000000000' || n)::uuid, 'v' || n || '@one-vote.test', 'authenticated', 'authenticated'
FROM generate_series(1, 7) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@one-vote.test' ON CONFLICT DO NOTHING;

INSERT INTO public.companies (id, name) VALUES ('fd100000-0000-4000-8000-0000000000c1', 'Organisation de test une voix');
-- L'arrivée d'un membre donne des XP, ce qui demande une personne connectée.
SELECT set_config('request.jwt.claims', '{"sub":"fd100000-0000-4000-8000-000000000004","role":"service_role"}', true);
INSERT INTO public.company_members (company_id, user_id, role) VALUES
  ('fd100000-0000-4000-8000-0000000000c1', 'fd100000-0000-4000-8000-000000000004', 'ADMIN'),
  ('fd100000-0000-4000-8000-0000000000c1', 'fd100000-0000-4000-8000-000000000003', 'MEMBER');
SELECT set_config('request.jwt.claims', '', true);

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"fd100000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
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
-- Poids stocké sur le profil, en entier (la colonne est numeric(10,4)).
CREATE FUNCTION pg_temp.weight(n int) RETURNS text LANGUAGE sql AS $$
  SELECT governance_weight::int::text FROM public.profiles WHERE user_id = ('fd100000-0000-4000-8000-00000000000' || n)::uuid
$$;
-- Qualité de sociétaire et totaux A/B : « membre:a:b ».
CREATE FUNCTION pg_temp.member(n int) RETURNS text LANGUAGE sql AS $$
  SELECT is_cooperative_member::text || ':' || total_shares_a || ':' || total_shares_b
  FROM public.profiles WHERE user_id = ('fd100000-0000-4000-8000-00000000000' || n)::uuid
$$;

-- Droits d'exécution : le calcul et le recalcul restent internes
SELECT pg_temp.expect(f || ' : compte connecté', pg_temp.can('authenticated', f), 'non'),
       pg_temp.expect(f || ' : visiteur', pg_temp.can('anon', f), 'non')
FROM unnest(ARRAY['governance_weight_of', 'refresh_governance_weight']) f;
SELECT pg_temp.expect('cooperative_vote_weight : compte connecté', pg_temp.can('authenticated', 'cooperative_vote_weight'), 'oui');

-- Plus de formule logarithmique dans les réglages
SELECT pg_temp.expect('formules logarithmiques retirées',
  (SELECT count(*)::text FROM public.cooperative_settings WHERE key IN ('weight_formula_a', 'weight_formula_b')), '0');

-- Sans part : pas de voix
SELECT pg_temp.expect('sans part, 0', pg_temp.weight(1), '0');

-- Une part B achetée mais pas encore agréée : pas de voix ; elle compte déjà parmi les parts du ou de la sociétaire
INSERT INTO public.shareholdings (id, user_id, share_class, number_of_shares, purchase_price_per_share, total_paid)
VALUES ('fd100000-0000-4000-8000-0000000000b1', 'fd100000-0000-4000-8000-000000000002', 'B', 1, 10, 10);
SELECT pg_temp.expect('part B non agréée, 0', pg_temp.weight(2), '0');
SELECT pg_temp.expect('part non agréée : déjà sociétaire, total B compté', pg_temp.member(2), 'true:0:1');

-- Agréée : 1 voix
UPDATE public.shareholdings SET admitted_at = now() WHERE id = 'fd100000-0000-4000-8000-0000000000b1';
SELECT pg_temp.expect('part B agréée, 1', pg_temp.weight(2), '1');

-- Part C agréée en plus : 2, pas 1 + 2
INSERT INTO public.shareholdings (id, user_id, share_class, number_of_shares, purchase_price_per_share, total_paid, admitted_at)
VALUES ('fd100000-0000-4000-8000-0000000000b2', 'fd100000-0000-4000-8000-000000000002', 'C', 1, 3000, 3000, now());
SELECT pg_temp.expect('B + C, la plus haute : 2', pg_temp.weight(2), '2');

-- Deux parts A agréées en plus : 3, ni une somme ni un logarithme
INSERT INTO public.shareholdings (id, user_id, share_class, number_of_shares, purchase_price_per_share, total_paid, admitted_at)
VALUES ('fd100000-0000-4000-8000-0000000000b3', 'fd100000-0000-4000-8000-000000000002', 'A', 2, 25000, 50000, now());
SELECT pg_temp.expect('B + C + 2 A, la plus haute : 3', pg_temp.weight(2), '3');
SELECT pg_temp.expect('même valeur que cooperative_vote_weight',
  pg_temp.ask(2, $q$SELECT public.cooperative_vote_weight('fd100000-0000-4000-8000-000000000002')::text$q$), '3');

-- Part A remboursée : retour à C
UPDATE public.shareholdings SET refunded_at = now() WHERE id = 'fd100000-0000-4000-8000-0000000000b3';
SELECT pg_temp.expect('A remboursée, reste C : 2', pg_temp.weight(2), '2');

-- Agrément de la part C retiré : reste B
UPDATE public.shareholdings SET admitted_at = NULL WHERE id = 'fd100000-0000-4000-8000-0000000000b2';
SELECT pg_temp.expect('C non agréée, reste B : 1', pg_temp.weight(2), '1');

-- Part B supprimée : plus aucune part agréée
DELETE FROM public.shareholdings WHERE id = 'fd100000-0000-4000-8000-0000000000b1';
SELECT pg_temp.expect('part B supprimée, 0', pg_temp.weight(2), '0');

-- Cinq parts B agréées : toujours 1 voix
INSERT INTO public.shareholdings (id, user_id, share_class, number_of_shares, purchase_price_per_share, total_paid, admitted_at)
VALUES ('fd100000-0000-4000-8000-0000000000b5', 'fd100000-0000-4000-8000-000000000005', 'B', 5, 10, 50, now());
SELECT pg_temp.expect('cinq parts B, 1', pg_temp.weight(5), '1');

-- Organisation : une part C agréée, puis désignation de la personne 3 (qui a une part B)
INSERT INTO public.shareholdings (id, user_id, share_class, number_of_shares, purchase_price_per_share, total_paid)
VALUES ('fd100000-0000-4000-8000-0000000000b6', 'fd100000-0000-4000-8000-000000000003', 'B', 1, 10, 10);
UPDATE public.shareholdings SET admitted_at = now() WHERE id = 'fd100000-0000-4000-8000-0000000000b6';
INSERT INTO public.shareholdings (id, user_id, company_id, share_class, number_of_shares, purchase_price_per_share, total_paid, admitted_at)
VALUES ('fd100000-0000-4000-8000-0000000000b7', 'fd100000-0000-4000-8000-000000000004', 'fd100000-0000-4000-8000-0000000000c1',
        'C', 1, 3000, 3000, now());
SELECT pg_temp.expect('part de l''organisation : rien pour qui l''a payée', pg_temp.weight(4), '0');
SELECT pg_temp.expect('part B propre : 1', pg_temp.weight(3), '1');
SELECT pg_temp.expect('désignation par l''admin',
  pg_temp.ask(4, $q$SELECT public.designate_college_member('fd100000-0000-4000-8000-0000000000c1', 'fd100000-0000-4000-8000-000000000003')::text$q$),
  '');
SELECT pg_temp.expect('désignée par une organisation C : 2', pg_temp.weight(3), '2');

-- L'admin se désigne lui-même : son propre profil est recalculé malgré la garde du profil
SELECT pg_temp.expect('l''admin se désigne',
  pg_temp.ask(4, $q$SELECT public.designate_college_member('fd100000-0000-4000-8000-0000000000c1', 'fd100000-0000-4000-8000-000000000004')::text$q$),
  '');
SELECT pg_temp.expect('admin désigné : 2', pg_temp.weight(4), '2');
SELECT pg_temp.expect('personne 3 plus désignée, reste B : 1', pg_temp.weight(3), '1');

-- La part de l'organisation est remboursée : la personne désignée perd la voix qu'elle portait
UPDATE public.shareholdings SET refunded_at = now() WHERE id = 'fd100000-0000-4000-8000-0000000000b7';
SELECT pg_temp.expect('part de l''organisation remboursée : 0', pg_temp.weight(4), '0');

-- Sociétaires : une part C seule suffit (agréée ou non) ; une part remboursée ne compte plus
SELECT pg_temp.expect('sans part, pas sociétaire', pg_temp.member(1), 'false:0:0');
INSERT INTO public.shareholdings (id, user_id, share_class, number_of_shares, purchase_price_per_share, total_paid)
VALUES ('fd100000-0000-4000-8000-0000000000b8', 'fd100000-0000-4000-8000-000000000006', 'C', 1, 3000, 3000);
SELECT pg_temp.expect('part C seule non agréée : sociétaire, sans voix', pg_temp.member(6) || '/' || pg_temp.weight(6), 'true:0:0/0');
UPDATE public.shareholdings SET admitted_at = now() WHERE id = 'fd100000-0000-4000-8000-0000000000b8';
SELECT pg_temp.expect('part C seule agréée : sociétaire, 2 voix', pg_temp.member(6) || '/' || pg_temp.weight(6), 'true:0:0/2');
SELECT pg_temp.expect('part C seule dans la liste publique',
  pg_temp.ask(1, $q$SELECT count(*)::text FROM public.profiles WHERE is_cooperative_member AND user_id = 'fd100000-0000-4000-8000-000000000006'$q$), '1');

INSERT INTO public.shareholdings (id, user_id, share_class, number_of_shares, purchase_price_per_share, total_paid, admitted_at)
VALUES ('fd100000-0000-4000-8000-0000000000b9', 'fd100000-0000-4000-8000-000000000007', 'B', 2, 10, 20, now());
SELECT pg_temp.expect('part B agréée : sociétaire', pg_temp.member(7) || '/' || pg_temp.weight(7), 'true:0:2/1');
UPDATE public.shareholdings SET refunded_at = now() WHERE id = 'fd100000-0000-4000-8000-0000000000b9';
SELECT pg_temp.expect('toutes ses parts remboursées : plus sociétaire', pg_temp.member(7) || '/' || pg_temp.weight(7), 'false:0:0/0');

-- Personne 2 : la part A remboursée n'est plus comptée, la part C non agréée l'est encore
SELECT pg_temp.expect('remboursée hors total, non agréée comptée', pg_temp.member(2), 'true:0:0');

-- La garde du profil tient toujours : personne ne se donne de voix
SELECT pg_temp.expect('se donner 99 voix',
  pg_temp.ask(5, $q$UPDATE public.profiles SET governance_weight = 99 WHERE user_id = 'fd100000-0000-4000-8000-000000000005' RETURNING governance_weight::int::text$q$),
  '1');
SELECT pg_temp.expect('se dire sociétaire sans part',
  pg_temp.ask(1, $q$UPDATE public.profiles SET is_cooperative_member = true WHERE user_id = 'fd100000-0000-4000-8000-000000000001' RETURNING is_cooperative_member::text$q$),
  'false');
SELECT pg_temp.expect('le réglage de recalcul est retombé',
  coalesce(current_setting('ctg.governance_weight_sync', true), ''), 'off');

SELECT 'Tous les contrôles d''une voix par personne sont passés' AS resultat;
ROLLBACK;
