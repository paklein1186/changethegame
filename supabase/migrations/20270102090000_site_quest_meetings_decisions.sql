-- Réunions et décisions de quête créées depuis le site Trois-Tiers, au nom de la personne (feu vert de PA, 9/12).
--
-- guild-quest-sync (actions meeting et decision) appelle ces fonctions avec le jeton de la personne : auth.uid() est
-- la personne, qui doit être responsable de la quête (référent, lead) ou de sa coordination, et pouvoir y écrire
-- (quest_accepts_writes : lecture seule, quête close). La réunion ou la décision a donc un vrai auteur.
-- Un identifiant du site (external_source, external_ref) rend l'appel rejouable sans doublon : le même ref renvoie
-- l'objet déjà créé (« deja_creee »).
-- Réunion : un rituel de quête ponctuel (fréquence CUSTOM, sans planification) et sa seule occurrence. Décision : un
-- vote de quête ouvert, lisible et votable selon les règles des décisions de quête (decision_poll_allows).
-- Retour en arrière : supabase/rollbacks/20270102090000_site_quest_meetings_decisions.sql.

ALTER TABLE public.rituals
  ADD COLUMN IF NOT EXISTS external_source text,
  ADD COLUMN IF NOT EXISTS external_ref text;
CREATE UNIQUE INDEX IF NOT EXISTS uq_rituals_quest_external ON public.rituals (quest_id, external_source, external_ref)
  WHERE external_ref IS NOT NULL;

ALTER TABLE public.decision_polls
  ADD COLUMN IF NOT EXISTS external_source text,
  ADD COLUMN IF NOT EXISTS external_ref text;
CREATE UNIQUE INDEX IF NOT EXISTS uq_decision_polls_external ON public.decision_polls (entity_type, entity_id, external_source, external_ref)
  WHERE external_ref IS NOT NULL;

-- Contrôles communs : connecté, quête vivante, responsable de la quête (ou de la plateforme), écriture permise.
CREATE OR REPLACE FUNCTION public.site_quest_write_check(p_quest_id uuid, p_source text, p_ref text)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '28000';
  END IF;
  IF p_source IS NULL OR p_source !~ '^[a-z0-9_-]{2,40}$' OR p_ref IS NULL OR p_ref !~ '^[0-9A-Za-z_.:-]{1,120}$' THEN
    RAISE EXCEPTION 'Identifiant du site attendu (ref)' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM quests WHERE id = p_quest_id AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF NOT (public.is_quest_admin(p_quest_id, v_uid) OR public.is_platform_superadmin(v_uid)) THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête et la coordination créent une réunion ou une décision depuis le site'
      USING ERRCODE = '42501';
  END IF;
  IF NOT public.quest_accepts_writes(p_quest_id, v_uid) THEN
    RAISE EXCEPTION 'Quête en lecture seule pour cette personne' USING ERRCODE = '42501';
  END IF;
  RETURN v_uid;
END $$;

CREATE OR REPLACE FUNCTION public.site_quest_meeting(
  p_quest_id uuid, p_source text, p_ref text, p_title text, p_description text,
  p_starts_at timestamptz, p_duration_minutes integer DEFAULT 60, p_visio_link text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := public.site_quest_write_check(p_quest_id, p_source, p_ref);
  v_ritual uuid;
  v_occ uuid;
BEGIN
  IF length(btrim(coalesce(p_title, ''))) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Titre de 1 à 200 caractères' USING ERRCODE = '22023';
  END IF;
  IF length(coalesce(p_description, '')) > 5000 THEN
    RAISE EXCEPTION 'Description de 5000 caractères au plus' USING ERRCODE = '22023';
  END IF;
  IF p_starts_at IS NULL OR p_starts_at < now() - interval '1 day' OR p_starts_at > now() + interval '2 years' THEN
    RAISE EXCEPTION 'Date de début attendue (à venir, dans les deux ans)' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_duration_minutes, 60) NOT BETWEEN 15 AND 720 THEN
    RAISE EXCEPTION 'Durée de 15 à 720 minutes' USING ERRCODE = '22023';
  END IF;
  IF p_visio_link IS NOT NULL AND (p_visio_link !~ '^https://[^[:space:]]+$' OR length(p_visio_link) > 500) THEN
    RAISE EXCEPTION 'Lien de visio en https attendu' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('site_meeting:' || p_quest_id::text || ':' || p_source || ':' || p_ref));
  SELECT id INTO v_ritual FROM rituals WHERE quest_id = p_quest_id AND external_source = p_source AND external_ref = p_ref;
  IF v_ritual IS NOT NULL THEN
    SELECT id INTO v_occ FROM ritual_occurrences WHERE ritual_id = v_ritual ORDER BY scheduled_at LIMIT 1;
    RETURN jsonb_build_object('etat', 'deja_creee', 'reunion_id', v_ritual, 'occurrence_id', v_occ);
  END IF;

  INSERT INTO rituals (title, description, session_type, frequency, duration_minutes, access_type, quest_id,
                       created_by_user_id, default_visio_link, next_occurrence, external_source, external_ref)
  VALUES (btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''), 'SPRINT_ALIGNMENT', 'CUSTOM',
          coalesce(p_duration_minutes, 60), 'MEMBERS', p_quest_id, v_uid, p_visio_link, p_starts_at, p_source, p_ref)
  RETURNING id INTO v_ritual;
  INSERT INTO ritual_occurrences (ritual_id, scheduled_at, visio_link, status)
  VALUES (v_ritual, p_starts_at, p_visio_link, 'scheduled')
  RETURNING id INTO v_occ;
  RETURN jsonb_build_object('etat', 'creee', 'reunion_id', v_ritual, 'occurrence_id', v_occ);
END $$;

CREATE OR REPLACE FUNCTION public.site_quest_decision(
  p_quest_id uuid, p_source text, p_ref text, p_title text, p_description text,
  p_options text[] DEFAULT NULL, p_closes_at timestamptz DEFAULT NULL, p_multi_select boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := public.site_quest_write_check(p_quest_id, p_source, p_ref);
  v_poll uuid;
  v_options jsonb;
BEGIN
  IF length(btrim(coalesce(p_title, ''))) NOT BETWEEN 1 AND 300 THEN
    RAISE EXCEPTION 'Titre de 1 à 300 caractères' USING ERRCODE = '22023';
  END IF;
  IF length(coalesce(p_description, '')) > 5000 THEN
    RAISE EXCEPTION 'Description de 5000 caractères au plus' USING ERRCODE = '22023';
  END IF;
  IF p_closes_at IS NOT NULL AND (p_closes_at <= now() OR p_closes_at > now() + interval '2 years') THEN
    RAISE EXCEPTION 'Échéance à venir, dans les deux ans' USING ERRCODE = '22023';
  END IF;
  IF p_options IS NOT NULL AND cardinality(p_options) > 0 THEN
    IF cardinality(p_options) NOT BETWEEN 2 AND 10
       OR EXISTS (SELECT 1 FROM unnest(p_options) o WHERE o IS NULL OR length(btrim(o)) NOT BETWEEN 1 AND 200) THEN
      RAISE EXCEPTION 'De 2 à 10 options de 1 à 200 caractères' USING ERRCODE = '22023';
    END IF;
    SELECT jsonb_agg(jsonb_build_object('id', i - 1, 'label', btrim(o)) ORDER BY i) INTO v_options
      FROM unnest(p_options) WITH ORDINALITY AS t(o, i);
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('site_decision:' || p_quest_id::text || ':' || p_source || ':' || p_ref));
  SELECT id INTO v_poll FROM decision_polls
    WHERE entity_type = 'QUEST' AND entity_id = p_quest_id AND external_source = p_source AND external_ref = p_ref;
  IF v_poll IS NOT NULL THEN
    RETURN jsonb_build_object('etat', 'deja_creee', 'decision_id', v_poll);
  END IF;

  INSERT INTO decision_polls (entity_type, entity_id, created_by, question, description, decision_type, options,
                              status, closes_at, multi_select, external_source, external_ref)
  VALUES ('QUEST', p_quest_id, v_uid, btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''),
          CASE WHEN v_options IS NULL THEN 'VOTE_SIMPLE' ELSE 'POLL' END,
          coalesce(v_options, '[{"id":0,"label":"Pour"},{"id":1,"label":"Contre"},{"id":2,"label":"Abstention"}]'::jsonb),
          'OPEN', p_closes_at, v_options IS NOT NULL AND coalesce(p_multi_select, false), p_source, p_ref)
  RETURNING id INTO v_poll;
  RETURN jsonb_build_object('etat', 'creee', 'decision_id', v_poll);
END $$;

REVOKE ALL ON FUNCTION public.site_quest_write_check(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.site_quest_meeting(uuid, text, text, text, text, timestamptz, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.site_quest_decision(uuid, text, text, text, text, text[], timestamptz, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.site_quest_meeting(uuid, text, text, text, text, timestamptz, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.site_quest_decision(uuid, text, text, text, text, text[], timestamptz, boolean) TO authenticated;
