-- Écrire une contribution ne doit jamais échouer sur le libellé de récompense (20270116180000).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/contribution_trigger_text.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur une erreur.
BEGIN;
INSERT INTO auth.users (id, email, aud, role)
VALUES ('f6000000-0000-4000-8000-000000000001', 'p1@contributions.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES ('f6000000-0000-4000-8000-000000000001', 'p1') ON CONFLICT DO NOTHING;
INSERT INTO public.quests (id, title, created_by_user_id)
VALUES ('f6000000-0000-4000-8000-0000000000a1', 'Quête contributions test', 'f6000000-0000-4000-8000-000000000001');

-- Comme close_quest : une contribution TIME écrite pendant la requête d'une personne connectée.
SELECT set_config('request.jwt.claims', '{"sub":"f6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
INSERT INTO public.contribution_logs (user_id, quest_id, contribution_type, title, task_type, half_days, base_units, weight_factor, weighted_units, ip_licence)
VALUES ('f6000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-0000000000a1', 'TIME', '✓ tâche', 'general', 1, 1, 1, 1, 'CC-BY-SA');

DO $$
BEGIN
  IF pg_get_functiondef('public.emit_ctg_on_contribution()'::regprocedure) ~ 'NEW\.contribution_type (IN|=) ''' THEN
    RAISE EXCEPTION 'ÉCHEC : emit_ctg_on_contribution compare encore la colonne enum à un libellé de récompense';
  END IF;
  RAISE NOTICE 'OK : une contribution s''écrit, le déclencheur compare du texte';
END $$;
ROLLBACK;
