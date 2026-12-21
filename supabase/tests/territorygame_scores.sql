-- Palmarès du jeu /territorygame (20270119420000_territorygame_scores.sql).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/territorygame_scores.sql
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
  pg_temp.anon($q$SELECT count(*)::text FROM public.territorygame_scores$q$), 'permission denied for table territorygame_scores');
SELECT pg_temp.expect('premier score inscrit, premier rang',
  pg_temp.anon($q$SELECT public.territorygame_submit('7a6e0000-0000-4000-8000-000000000001','secret-secret-secret-1','Margaux','a',520,'maya','tri')::text$q$), '1');
UPDATE public.territorygame_scores SET updated_at = now() - interval '1 minute' WHERE player_id = '7a6e0000-0000-4000-8000-000000000001';
SELECT pg_temp.expect('un autre secret ne réécrit pas la ligne',
  pg_temp.anon($q$SELECT public.territorygame_submit('7a6e0000-0000-4000-8000-000000000001','autre-secret-autre-2','Pirate','a',1000,'maya','tri')::text$q$), 'not_owner');
SELECT pg_temp.expect('score hors bornes refusé',
  pg_temp.anon($q$SELECT public.territorygame_submit('7a6e0000-0000-4000-8000-000000000002','secret-secret-secret-2','Triche','b',99999,'iris','tri')::text$q$), 'invalid_argument');
SELECT pg_temp.expect('deuxième territoire ajouté au total',
  pg_temp.anon($q$SELECT public.territorygame_submit('7a6e0000-0000-4000-8000-000000000001','secret-secret-secret-1','Margaux','b2',300,'emma','fra')::text$q$), '1');
SELECT pg_temp.expect('inscription trop rapprochée refusée',
  pg_temp.anon($q$SELECT public.territorygame_submit('7a6e0000-0000-4000-8000-000000000001','secret-secret-secret-1','Margaux','c',100,'nina','fec')::text$q$), 'rate_limited');
SELECT pg_temp.expect('le palmarès montre le total sans identifiant',
  pg_temp.anon($q$SELECT pseudo || ':' || total || ':' || territories || ':' || me FROM public.territorygame_top(50,'7a6e0000-0000-4000-8000-000000000001') LIMIT 1$q$), 'Margaux:820:1:true');
ROLLBACK;
