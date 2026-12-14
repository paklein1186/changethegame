-- Pings des correspondances (20270117090000_opportunity_match_pings.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/opportunity_match_pings.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 responsable de la quête · 2 qui peut aider · 3 qui a écarté la piste · 4 qui a coupé le thème
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9300000-0000-4000-8000-00000000000' || n)::uuid, 'o' || n || '@pistes.test', 'authenticated', 'authenticated' FROM generate_series(1, 4) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, 'Personne ' || right(u.id::text, 1) FROM auth.users u WHERE u.email LIKE '%@pistes.test' ON CONFLICT DO NOTHING;
INSERT INTO public.notification_preferences (user_id, notify_opportunity_matches) VALUES ('f9300000-0000-4000-8000-000000000004', false)
ON CONFLICT (user_id) DO UPDATE SET notify_opportunity_matches = false;
-- Rien de ce qui existait avant la migration n'est annoncé : on fait comme si elle datait d'hier.
UPDATE public.opportunity_ping_state SET since = now() - interval '1 day';

INSERT INTO public.quests (id, title, created_by_user_id, access_mode, entry_mode)
VALUES ('f9300000-0000-4000-8000-0000000000a1', 'Quête pistes', 'f9300000-0000-4000-8000-000000000001', 'public', 'ouvert');
INSERT INTO public.opportunity_needs (id, source, source_id, quest_id, label, content_hash)
VALUES ('f9300000-0000-4000-8000-0000000000b1', 'quest_need', gen_random_uuid(), 'f9300000-0000-4000-8000-0000000000a1', 'Animer un atelier', 'h1');
INSERT INTO public.capabilities (id, owner_type, owner_id, label, category, status, source, confidence)
SELECT ('f9300000-0000-4000-8000-0000000000c' || n)::uuid, 'profile', ('f9300000-0000-4000-8000-00000000000' || n)::uuid,
  'Facilitation', 'SKILLS', 'confirmed', 'manual', 1 FROM generate_series(2, 4) n;
INSERT INTO public.opportunity_matches (id, need_id, capability_id, quest_id, score, similarity)
SELECT ('f9300000-0000-4000-8000-0000000000d' || n)::uuid, 'f9300000-0000-4000-8000-0000000000b1',
  ('f9300000-0000-4000-8000-0000000000c' || n)::uuid, 'f9300000-0000-4000-8000-0000000000a1', 0.8, 0.8 FROM generate_series(2, 4) n;
INSERT INTO public.opportunity_feedback (match_id, user_id, verdict)
VALUES ('f9300000-0000-4000-8000-0000000000d3', 'f9300000-0000-4000-8000-000000000003', 'not_relevant');

CREATE FUNCTION pg_temp.check(p_label text, p_got bigint, p_want bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'ok : %', p_label;
END $$;

SET LOCAL ROLE service_role;
SELECT pg_temp.check('deux notifications : la responsable et la personne qui peut aider', public.notify_opportunity_matches(), 2);
RESET ROLE;
SELECT pg_temp.check('la responsable apprend les trois pistes de sa quête, regroupées',
  (SELECT (data->>'count')::bigint FROM public.notifications WHERE user_id = 'f9300000-0000-4000-8000-000000000001' AND type = 'OPPORTUNITY_MATCHES'), 3);
SELECT pg_temp.check('la personne qui peut aider est prévenue',
  (SELECT count(*) FROM public.notifications WHERE user_id = 'f9300000-0000-4000-8000-000000000002' AND type = 'OPPORTUNITY_MATCHES'
     AND data->'i18n'->>'key' = 'opportunityHelper'), 1);
SELECT pg_temp.check('pas celle qui a écarté la piste',
  (SELECT count(*) FROM public.notifications WHERE user_id = 'f9300000-0000-4000-8000-000000000003' AND type = 'OPPORTUNITY_MATCHES'), 0);
SELECT pg_temp.check('pas celle qui a coupé le thème',
  (SELECT count(*) FROM public.notifications WHERE user_id = 'f9300000-0000-4000-8000-000000000004' AND type = 'OPPORTUNITY_MATCHES'), 0);
SELECT pg_temp.check('le texte français de secours est écrit',
  (SELECT count(*) FROM public.notifications WHERE user_id = 'f9300000-0000-4000-8000-000000000001' AND type = 'OPPORTUNITY_MATCHES'
     AND title = 'Quelqu''un pourrait aider « Quête pistes »'), 1);

-- Une nouvelle piste le même jour attend demain ; une piste déjà annoncée ne l'est plus jamais.
INSERT INTO public.capabilities (id, owner_type, owner_id, label, category, status, source, confidence)
VALUES ('f9300000-0000-4000-8000-0000000000c5', 'profile', 'f9300000-0000-4000-8000-000000000002', 'Médiation', 'SKILLS', 'confirmed', 'manual', 1);
INSERT INTO public.opportunity_matches (id, need_id, capability_id, quest_id, score, similarity)
VALUES ('f9300000-0000-4000-8000-0000000000d5', 'f9300000-0000-4000-8000-0000000000b1', 'f9300000-0000-4000-8000-0000000000c5',
  'f9300000-0000-4000-8000-0000000000a1', 0.7, 0.7);
SET LOCAL ROLE service_role;
SELECT pg_temp.check('au plus une notification par jour', public.notify_opportunity_matches(), 0);
RESET ROLE;
UPDATE public.notifications SET created_at = now() - interval '1 day' WHERE type = 'OPPORTUNITY_MATCHES'
  AND user_id IN ('f9300000-0000-4000-8000-000000000001', 'f9300000-0000-4000-8000-000000000002');
SET LOCAL ROLE service_role;
SELECT pg_temp.check('le lendemain, seule la nouvelle piste est annoncée, à chacun', public.notify_opportunity_matches(), 2);
RESET ROLE;
SELECT pg_temp.check('la responsable n''est prévenue que de la nouvelle',
  (SELECT (data->>'count')::bigint FROM public.notifications WHERE user_id = 'f9300000-0000-4000-8000-000000000001'
     AND type = 'OPPORTUNITY_MATCHES' ORDER BY created_at DESC LIMIT 1), 1);

-- Les personnes connectées ne peuvent ni lancer l'envoi ni lire les pings des autres.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub": "f9300000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
DO $$ BEGIN
  PERFORM public.notify_opportunity_matches();
  RAISE EXCEPTION 'ÉCHEC : une personne connectée a lancé l''envoi';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok : envoi réservé au moteur';
END $$;
SELECT pg_temp.check('chacun ne lit que ses pings',
  (SELECT count(*) FROM public.opportunity_match_pings WHERE user_id <> 'f9300000-0000-4000-8000-000000000002'), 0);
RESET ROLE;
ROLLBACK;
