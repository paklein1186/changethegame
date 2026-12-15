-- Journaux de gains écrits par la base et le serveur seulement (20270119300000_reward_journals_server_only.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/reward_journals_server_only.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9900000-0000-4000-8000-000000000001', 'j1@journaux.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES ('f9900000-0000-4000-8000-000000000001', 'j1') ON CONFLICT DO NOTHING;

CREATE FUNCTION pg_temp.ask(q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', 'f9900000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q;
    v_out := 'ok';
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

SELECT pg_temp.expect('compte : pas de gain de crédits inscrit soi-même',
  pg_temp.ask($q$INSERT INTO public.credit_transactions (user_id, type, amount, source)
               VALUES ('f9900000-0000-4000-8000-000000000001', 'EARNED_ACTION', 50, 'test')$q$), '42501');
SELECT pg_temp.expect('compte : pas d''XP inscrite soi-même',
  pg_temp.ask($q$INSERT INTO public.xp_events (user_id, event_type, xp_amount)
               VALUES ('f9900000-0000-4000-8000-000000000001', 'MILESTONE_REWARD', 50)$q$), '42501');
SELECT pg_temp.expect('compte : pas de $CTG inscrits soi-même',
  pg_temp.ask($q$INSERT INTO public.ctg_transactions (user_id, amount, type)
               VALUES ('f9900000-0000-4000-8000-000000000001', 50, 'EARNED_QUEST')$q$), '42501');
SELECT pg_temp.expect('compte : portefeuilles de guilde non modifiables',
  pg_temp.ask($q$UPDATE public.guild_wallets SET coins_balance = coins_balance + 1$q$), '42501');
SELECT pg_temp.expect('compte : partage de quête non inscrit depuis le navigateur',
  pg_temp.ask($q$DELETE FROM public.quest_value_pie_log WHERE false$q$), '42501');
SELECT pg_temp.expect('compte : la lecture de son historique reste permise',
  pg_temp.ask($q$SELECT count(*) FROM public.credit_transactions$q$), 'ok');

SELECT 'Tous les contrôles des journaux de gains sont passés' AS resultat;
ROLLBACK;
