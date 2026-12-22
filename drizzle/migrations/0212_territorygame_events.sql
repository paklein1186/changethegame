-- Mesure d'audience du jeu découverte /territorygame (demande de PA, 2026-12-21).
-- Anonyme : ni cookie ni donnée personnelle. Chaque onglet de jeu tire un identifiant de session aléatoire ; seuls
-- des noms d'étapes et d'événements sont enregistrés. Seul « platform_member » (un joueur arrivé du jeu et connecté
-- sur la plateforme) garde l'identifiant du compte, pour compter les inscriptions venues du jeu.
-- Écriture : territorygame_track (anon et connectés). Lecture : territorygame_funnel, réservée aux admins.

CREATE TABLE IF NOT EXISTS public.territorygame_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id uuid NOT NULL,
  event text NOT NULL CHECK (event IN ('visit','start','quick_start','step','irl_open','real_click','project_done',
                                       'end','share','lb_submit','platform_arrival','platform_member')),
  territory text CHECK (territory IS NULL OR territory ~ '^[a-f]2?$'),
  step text CHECK (step IS NULL OR step ~ '^[a-z0-9_]{1,24}$'),
  lang text CHECK (lang IS NULL OR lang IN ('fr','en')),
  level smallint CHECK (level IS NULL OR level BETWEEN 1 AND 3),
  value text CHECK (value IS NULL OR value ~ '^[a-z0-9_./-]{1,40}$'),
  user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.territorygame_events IS
  'Mesure anonyme du jeu /territorygame : sessions, étapes atteintes, clics vers le réel, arrivées et inscriptions sur la plateforme.';
CREATE INDEX IF NOT EXISTS territorygame_events_time_idx ON public.territorygame_events (created_at);
CREATE INDEX IF NOT EXISTS territorygame_events_session_idx ON public.territorygame_events (session_id);
ALTER TABLE public.territorygame_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.territorygame_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.territorygame_events TO service_role;

-- Enregistrer un événement. Renvoie false sans erreur quand il est ignoré (valeur hors liste, plus de 300 événements
-- pour la session, plus de 50 000 dans l'heure) : la mesure ne doit jamais gêner le jeu.
CREATE OR REPLACE FUNCTION public.territorygame_track(
  p_session uuid, p_event text, p_territory text DEFAULT NULL, p_step text DEFAULT NULL,
  p_lang text DEFAULT NULL, p_level integer DEFAULT NULL, p_value text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_session IS NULL
     OR p_event IS NULL OR p_event NOT IN ('visit','start','quick_start','step','irl_open','real_click','project_done',
                                           'end','share','lb_submit','platform_arrival','platform_member')
     OR (p_territory IS NOT NULL AND p_territory !~ '^[a-f]2?$')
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

-- Entonnoir sur les p_days derniers jours, pour les admins de la plateforme : nombre de sessions distinctes par
-- événement (« step » détaillé par étape, « real_click » et « end » par valeur).
CREATE OR REPLACE FUNCTION public.territorygame_funnel(p_days integer DEFAULT 30)
RETURNS TABLE (event text, detail text, sessions bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT e.event, CASE WHEN e.event = 'step' THEN e.step WHEN e.event IN ('real_click','end') THEN e.value END,
           count(DISTINCT e.session_id)
    FROM public.territorygame_events e
    WHERE e.created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365))
    GROUP BY 1, 2
    ORDER BY 3 DESC;
END $$;

REVOKE ALL ON FUNCTION public.territorygame_track(uuid, text, text, text, text, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.territorygame_funnel(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.territorygame_track(uuid, text, text, text, text, integer, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.territorygame_funnel(integer) TO authenticated;
NOTIFY pgrst, 'reload schema';
