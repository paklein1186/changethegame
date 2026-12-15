-- Retrait d'un membre d'organisation et candidatures sans notification en double
-- (20270119190000_company_member_removal.sql) :
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/company_member_removal_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 et 2 propriétaires · 3 admin · 4 et 8 membres · 5 personne de contact (membre) · 6 hors de l'organisation · 7 admin de
-- la plateforme. La guilde g1 (sur candidature) a 1 pour admin.
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f2000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@retrait-orga.test', 'authenticated', 'authenticated' FROM generate_series(1, 8) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@retrait-orga.test' ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES ('f2000000-0000-4000-8000-000000000007', 'admin');
INSERT INTO public.companies (id, name, contact_user_id, org_type)
VALUES ('f2000000-0000-4000-8000-0000000000c1', 'Organisation (retrait de membre)', 'f2000000-0000-4000-8000-000000000005', 'other');
INSERT INTO public.company_members (company_id, user_id, role) VALUES
  ('f2000000-0000-4000-8000-0000000000c1', 'f2000000-0000-4000-8000-000000000001', 'OWNER'),
  ('f2000000-0000-4000-8000-0000000000c1', 'f2000000-0000-4000-8000-000000000002', 'OWNER'),
  ('f2000000-0000-4000-8000-0000000000c1', 'f2000000-0000-4000-8000-000000000003', 'ADMIN'),
  ('f2000000-0000-4000-8000-0000000000c1', 'f2000000-0000-4000-8000-000000000004', 'MEMBER'),
  ('f2000000-0000-4000-8000-0000000000c1', 'f2000000-0000-4000-8000-000000000005', 'MEMBER'),
  ('f2000000-0000-4000-8000-0000000000c1', 'f2000000-0000-4000-8000-000000000008', 'MEMBER');
INSERT INTO public.guilds (id, name, created_by_user_id, join_policy, is_deleted, euro_membership_enabled, requires_application_before_payment)
VALUES ('f2000000-0000-4000-8000-0000000000a1', 'Guilde sur candidature (retrait de membre)', 'f2000000-0000-4000-8000-000000000001',
        'APPROVAL_REQUIRED', false, false, false);
INSERT INTO public.guild_members (guild_id, user_id, role)
VALUES ('f2000000-0000-4000-8000-0000000000a1', 'f2000000-0000-4000-8000-000000000001', 'ADMIN') ON CONFLICT DO NOTHING;

-- Résultat d'une requête d'une seule valeur, lancée par la personne n. En cas de refus : le code de la garde
-- (contact_person, owner_only, last_owner) quand il y en a un, sinon le SQLSTATE.
CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f2000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := CASE WHEN SQLERRM ~ '^[a-z_]+$' THEN SQLERRM ELSE SQLSTATE END;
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
-- Ce que la personne n retire : le nombre de lignes effacées (0 sans droit), ou le code du refus.
CREATE FUNCTION pg_temp.remove(n int, target int) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(n, format($q$WITH d AS (DELETE FROM public.company_members
    WHERE company_id = 'f2000000-0000-4000-8000-0000000000c1' AND user_id = 'f2000000-0000-4000-8000-00000000000%s' RETURNING 1)
    SELECT count(*)::text FROM d$q$, target))
$$;
CREATE FUNCTION pg_temp.is_member(target int) RETURNS text LANGUAGE sql AS $$
  SELECT EXISTS (SELECT 1 FROM public.company_members WHERE company_id = 'f2000000-0000-4000-8000-0000000000c1'
    AND user_id = ('f2000000-0000-4000-8000-00000000000' || target)::uuid)::text
$$;

-- ── 1. Retrait d'un membre ───────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('quelqu''un hors de l''organisation ne retire personne', pg_temp.remove(6, 4), '0');
SELECT pg_temp.expect('un simple membre ne retire pas un autre membre', pg_temp.remove(8, 4), '0');
SELECT pg_temp.expect('… qui reste membre', pg_temp.is_member(4), 'true');
SELECT pg_temp.expect('un admin de l''organisation retire un membre', pg_temp.remove(3, 4), '1');
SELECT pg_temp.expect('… qui n''est plus membre', pg_temp.is_member(4), 'false');
SELECT pg_temp.expect('un admin ne retire pas la personne de contact', pg_temp.remove(3, 5), 'contact_person');
SELECT pg_temp.expect('un propriétaire non plus', pg_temp.remove(1, 5), 'contact_person');
SELECT pg_temp.expect('… qui reste membre', pg_temp.is_member(5), 'true');
SELECT pg_temp.expect('un admin ne retire pas un propriétaire', pg_temp.remove(3, 2), 'owner_only');
SELECT pg_temp.expect('un propriétaire retire un autre propriétaire', pg_temp.remove(1, 2), '1');
SELECT pg_temp.expect('le dernier propriétaire reste, même pour un admin', pg_temp.remove(3, 1), 'owner_only');
SELECT pg_temp.expect('… qui reste membre', pg_temp.is_member(1), 'true');
SELECT pg_temp.expect('la personne de contact peut toujours partir d''elle-même', pg_temp.remove(5, 5), '1');
SELECT pg_temp.expect('un admin de la plateforme retire encore qui il faut', pg_temp.remove(7, 8), '1');
SELECT pg_temp.expect('la garde n''est pas appelable directement',
  has_function_privilege('authenticated', 'public.guard_company_member_removal()', 'EXECUTE')::text, 'false');

-- ── 2. Une candidature, une seule notification par admin ─────────────────────────────────────────────────────
SELECT pg_temp.expect('les anciens déclencheurs de candidature sont retirés',
  (SELECT count(*)::text FROM pg_trigger WHERE NOT tgisinternal
     AND tgname IN ('trg_notify_guild_application', 'trg_notify_company_application', 'trg_notify_pod_application')), '0');
SELECT pg_temp.expect('6 candidate à la guilde',
  pg_temp.ask(6, $q$SELECT join_entity('guild', 'f2000000-0000-4000-8000-0000000000a1') ->> 'status'$q$), 'applied');
SELECT pg_temp.expect('l''admin de la guilde est prévenu une fois, par notify_join_request',
  (SELECT string_agg(type::text, ',' ORDER BY type::text) FROM public.notifications
   WHERE user_id = 'f2000000-0000-4000-8000-000000000001' AND related_entity_id = 'f2000000-0000-4000-8000-0000000000a1'),
  'UNIT_NEW_GUILD_JOIN_REQUEST');
SELECT pg_temp.expect('6 candidate à l''organisation',
  pg_temp.ask(6, $q$SELECT join_entity('company', 'f2000000-0000-4000-8000-0000000000c1') ->> 'status'$q$), 'applied');
SELECT pg_temp.expect('le propriétaire de l''organisation est prévenu une fois',
  (SELECT string_agg(type::text, ',' ORDER BY type::text) FROM public.notifications
   WHERE user_id = 'f2000000-0000-4000-8000-000000000001' AND related_entity_id = 'f2000000-0000-4000-8000-0000000000c1'),
  'UNIT_NEW_GUILD_JOIN_REQUEST');
SELECT pg_temp.expect('plus aucune notification ENTITY_JOIN_REQUEST',
  (SELECT count(*)::text FROM public.notifications WHERE type::text = 'ENTITY_JOIN_REQUEST'
     AND user_id IN (SELECT id FROM auth.users WHERE email LIKE '%@retrait-orga.test')), '0');

ROLLBACK;
