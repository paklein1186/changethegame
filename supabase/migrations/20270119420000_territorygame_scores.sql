-- Palmarès du jeu découverte « La péninsule des territoires » (public/territorygame ; demande de PA, 2026-12-21).
-- Les joueurs n'ont pas de compte : chaque navigateur tire un identifiant et un secret qu'il garde, et ne peut
-- réécrire que sa propre ligne. Aucune lecture ni écriture directe de la table : tout passe par deux fonctions.

CREATE TABLE IF NOT EXISTS public.territorygame_scores (
  player_id uuid PRIMARY KEY,
  secret_hash text NOT NULL,
  pseudo text NOT NULL CHECK (char_length(pseudo) BETWEEN 1 AND 24),
  best jsonb NOT NULL DEFAULT '{}'::jsonb,
  total integer NOT NULL DEFAULT 0 CHECK (total >= 0),
  plays integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.territorygame_scores IS
  'Palmarès du jeu /territorygame : meilleur score par territoire et chapitre pour chaque navigateur joueur (sans compte).';
CREATE INDEX IF NOT EXISTS territorygame_scores_total_idx ON public.territorygame_scores (total DESC, updated_at);
ALTER TABLE public.territorygame_scores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.territorygame_scores FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.territorygame_scores TO service_role;

-- Inscrire ou améliorer un score. p_territory : a…f (chapitre 1) ou a2…f2 (chapitre 2). Renvoie le rang du joueur.
-- Refus : invalid_argument (valeurs hors bornes), not_owner (secret différent), rate_limited (moins de 10 s après
-- la dernière inscription, ou plus de 600 nouveaux joueurs dans l'heure).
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
     OR p_territory IS NULL OR p_territory !~ '^[a-f]2?$'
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

-- Les 50 premiers (au plus 100) : pseudo, total, nombre de territoires joués ; « me » marque la ligne du joueur.
-- Jamais l'identifiant ni le secret.
CREATE OR REPLACE FUNCTION public.territorygame_top(p_limit integer DEFAULT 50, p_player uuid DEFAULT NULL)
RETURNS TABLE (rank integer, pseudo text, total integer, territories integer, me boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (row_number() OVER (ORDER BY s.total DESC, s.updated_at))::integer, s.pseudo, s.total,
         (SELECT count(*) FROM jsonb_object_keys(s.best) k WHERE k ~ '^[a-f]$')::integer,
         (p_player IS NOT NULL AND s.player_id = p_player)
  FROM public.territorygame_scores s
  ORDER BY s.total DESC, s.updated_at
  LIMIT least(greatest(coalesce(p_limit, 50), 1), 100)
$$;

REVOKE ALL ON FUNCTION public.territorygame_submit(uuid, text, text, text, integer, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.territorygame_top(integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.territorygame_submit(uuid, text, text, text, integer, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.territorygame_top(integer, uuid) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
