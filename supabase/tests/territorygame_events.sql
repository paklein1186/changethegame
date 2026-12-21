-- Mesure du jeu /territorygame (20270119430000_territorygame_events.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/territorygame_events.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
CREATE FUNCTION pg_temp.anon(q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  SET LOCAL ROLE anon;
  BEGIN EXECUTE q INTO v_out; EXCEPTION WHEN OTHERS THEN v_out := SQLERRM; END;
  RESET ROLE;
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
SELECT pg_temp.expect('un visiteur ne lit pas la table',
  pg_temp.anon($q$SELECT count(*)::text FROM public.territorygame_events$q$), 'permission denied for table territorygame_events');
SELECT pg_temp.expect('un visiteur enregistre une étape',
  pg_temp.anon($q$SELECT public.territorygame_track('7a6e0000-0000-4000-8000-0000000000e1','step','a','a1','fr',2,NULL)::text$q$), 'true');
SELECT pg_temp.expect('un événement inconnu est ignoré sans erreur',
  pg_temp.anon($q$SELECT public.territorygame_track('7a6e0000-0000-4000-8000-0000000000e1','hack','a',NULL,'fr',2,NULL)::text$q$), 'false');
SELECT pg_temp.expect('une valeur libre suspecte est ignorée',
  pg_temp.anon($q$SELECT public.territorygame_track('7a6e0000-0000-4000-8000-0000000000e1','real_click','a',NULL,'fr',2,'<script>')::text$q$), 'false');
SELECT pg_temp.expect('« inscrit venu du jeu » refusé sans compte',
  pg_temp.anon($q$SELECT public.territorygame_track('7a6e0000-0000-4000-8000-0000000000e1','platform_member',NULL,NULL,'fr',NULL,NULL)::text$q$), 'false');
SELECT pg_temp.expect('l''entonnoir est réservé aux admins',
  pg_temp.anon($q$SELECT count(*)::text FROM public.territorygame_funnel(30)$q$), 'permission denied for function territorygame_funnel');
SELECT pg_temp.expect('une seule ligne écrite, sans compte associé',
  (SELECT count(*)::text || ':' || coalesce(max(user_id::text),'none') FROM public.territorygame_events WHERE session_id = '7a6e0000-0000-4000-8000-0000000000e1'), '1:none');
ROLLBACK;
