-- Jeu /territorygame : le chapitre jovinien (territoire réel, identifiant « j ») compte au palmarès et dans la mesure.
-- Seule la forme des identifiants de territoire change : a…f devient a…f ou j (plus « 2 » pour un chapitre 2).
ALTER TABLE public.territorygame_events DROP CONSTRAINT IF EXISTS territorygame_events_territory_check;
ALTER TABLE public.territorygame_events ADD CONSTRAINT territorygame_events_territory_check
  CHECK (territory IS NULL OR territory ~ '^[a-fj]2?$');

CREATE OR REPLACE FUNCTION public.territorygame_submit(
  p_player uuid, p_secret text, p_pseudo text, p_territory text, p_score integer, p_role text, p_end text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_hash text;
  v_pseudo text := btrim(regexp_replace(coalesce(p_pseudo, ''), '[[:cntrl:]<>]', '', 'g'));
  v_row public.territorygame_scores%ROWTYPE;
  v_best jsonb;
  v_total integer;
  v_rank integer;
BEGIN
  IF p_player IS NULL OR p_secret IS NULL OR char_length(p_secret) NOT BETWEEN 16 AND 128
     OR char_length(v_pseudo) NOT BETWEEN 1 AND 24
     OR p_territory IS NULL OR p_territory !~ '^[a-fj]2?$'
     OR p_score IS NULL OR p_score NOT BETWEEN 0 AND 1200
     OR coalesce(p_role, '') !~ '^[a-z]{0,20}$'
     OR coalesce(p_end, '') NOT IN ('tri', 'fra', 'fec', 'ouv') THEN
    RAISE EXCEPTION 'invalid_argument' USING ERRCODE = '22023';
  END IF;
  v_hash := encode(sha256(convert_to(p_secret, 'UTF8')), 'hex');
  SELECT * INTO v_row FROM public.territorygame_scores WHERE player_id = p_player FOR UPDATE;
  IF FOUND THEN
    IF v_row.secret_hash <> v_hash THEN RAISE EXCEPTION 'not_owner' USING ERRCODE = '42501'; END IF;
    IF v_row.updated_at > now() - interval '10 seconds' THEN RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000'; END IF;
    v_best := v_row.best;
  ELSE
    IF (SELECT count(*) FROM public.territorygame_scores WHERE created_at > now() - interval '1 hour') >= 600 THEN
      RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
    END IF;
    v_best := '{}'::jsonb;
  END IF;
  IF coalesce((v_best -> p_territory ->> 's')::integer, -1) < p_score THEN
    v_best := v_best || jsonb_build_object(p_territory, jsonb_build_object('s', p_score, 'role', p_role, 'end', p_end));
  END IF;
  SELECT coalesce(sum((value ->> 's')::integer), 0) INTO v_total FROM jsonb_each(v_best);
  INSERT INTO public.territorygame_scores AS t (player_id, secret_hash, pseudo, best, total, plays)
  VALUES (p_player, v_hash, v_pseudo, v_best, v_total, 1)
  ON CONFLICT (player_id) DO UPDATE
    SET pseudo = EXCLUDED.pseudo, best = EXCLUDED.best, total = EXCLUDED.total, plays = t.plays + 1, updated_at = now();
  SELECT count(*) + 1 INTO v_rank FROM public.territorygame_scores WHERE total > v_total;
  RETURN v_rank;
END $$;

CREATE OR REPLACE FUNCTION public.territorygame_top(p_limit integer DEFAULT 50, p_player uuid DEFAULT NULL)
RETURNS TABLE (rank integer, pseudo text, total integer, territories integer, me boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (row_number() OVER (ORDER BY s.total DESC, s.updated_at))::integer, s.pseudo, s.total,
         (SELECT count(*) FROM jsonb_object_keys(s.best) k WHERE k ~ '^[a-fj]$')::integer,
         (p_player IS NOT NULL AND s.player_id = p_player)
  FROM public.territorygame_scores s
  ORDER BY s.total DESC, s.updated_at
  LIMIT least(greatest(coalesce(p_limit, 50), 1), 100)
$$;

CREATE OR REPLACE FUNCTION public.territorygame_track(
  p_session uuid, p_event text, p_territory text DEFAULT NULL, p_step text DEFAULT NULL,
  p_lang text DEFAULT NULL, p_level integer DEFAULT NULL, p_value text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_session IS NULL
     OR p_event IS NULL OR p_event NOT IN ('visit','start','quick_start','step','irl_open','real_click','project_done',
                                           'end','share','lb_submit','platform_arrival','platform_member')
     OR (p_territory IS NOT NULL AND p_territory !~ '^[a-fj]2?$')
     OR (p_step IS NOT NULL AND p_step !~ '^[a-z0-9_]{1,24}$')
     OR (p_lang IS NOT NULL AND p_lang NOT IN ('fr','en'))
     OR (p_level IS NOT NULL AND p_level NOT BETWEEN 1 AND 3)
     OR (p_value IS NOT NULL AND p_value !~ '^[a-z0-9_./-]{1,40}$') THEN
    RETURN false;
  END IF;
  IF (SELECT count(*) FROM public.territorygame_events WHERE session_id = p_session) >= 300
     OR (SELECT count(*) FROM public.territorygame_events WHERE created_at > now() - interval '1 hour') >= 50000 THEN
    RETURN false;
  END IF;
  -- Un compte ne compte qu'une fois comme inscrit venu du jeu.
  IF p_event = 'platform_member' AND (auth.uid() IS NULL OR EXISTS (
       SELECT 1 FROM public.territorygame_events WHERE event = 'platform_member' AND user_id = auth.uid())) THEN
    RETURN false;
  END IF;
  INSERT INTO public.territorygame_events (session_id, event, territory, step, lang, level, value, user_id)
  VALUES (p_session, p_event, p_territory, p_step, p_lang, p_level::smallint, p_value,
          CASE WHEN p_event = 'platform_member' THEN auth.uid() END);
  RETURN true;
END $$;

NOTIFY pgrst, 'reload schema';
