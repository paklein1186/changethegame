-- Besoins remontés par les entretiens d'un lieu (décision de PA, 2026-12-14). troistiers.space (Space2) mène des
-- entretiens avec les personnes d'un lieu ; quand un entretien révèle de nouveaux besoins d'accompagnement, Space2
-- appelle propose_lieu_needs avec le jeton changethegame de la personne elle-même (jamais la clé de service).
-- changethegame est la source des besoins : un besoin vit dans une quête (le chantier), jamais seul. Ils arrivent
-- donc comme propositions de l'assistant, au niveau de la guilde du lieu, avec une quête suggérée ; la personne
-- choisit la quête (ou en crée une) dans « Mon espace › Mon assistant » et publie. Rien n'est publié par Space2.
-- Contrat : docs/besoins-lieux-space2.md.

-- Une nouvelle provenance pour les propositions.
ALTER TABLE public.assistant_proposals DROP CONSTRAINT IF EXISTS assistant_proposals_origin_check;
ALTER TABLE public.assistant_proposals ADD CONSTRAINT assistant_proposals_origin_check
  CHECK (origin IN ('conversation', 'veille', 'space2'));

-- Les quêtes d'une guilde où la personne connectée peut ajouter un besoin (ses responsables, comme à la création
-- manuelle et pour assistant_can_propose), ouvertes et non supprimées, classées par proximité avec un texte (mots
-- partagés) puis par activité récente. Sert à la suggestion et au choix de la quête à l'écran.
CREATE OR REPLACE FUNCTION public.lieu_need_quests(p_guild_id uuid, p_text text DEFAULT NULL)
RETURNS TABLE (id uuid, title text, score integer, last_activity timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  words AS (
    SELECT DISTINCT w FROM regexp_split_to_table(public.norm_entity_name(p_text), ' ') w
    WHERE length(w) >= 4 AND w NOT IN ('pour', 'avec', 'dans', 'plus', 'sont', 'nous', 'vous', 'leur', 'leurs', 'cette',
      'comme', 'faire', 'etre', 'avoir', 'besoin', 'besoins', 'entre', 'sans', 'sous', 'aussi', 'tout', 'tous', 'toutes')
  ),
  candidates AS (
    SELECT q.id, q.title, q.description, greatest(q.updated_at, q.created_at) AS last_activity
    FROM quests q, me
    WHERE me.uid IS NOT NULL
      AND NOT coalesce(q.is_deleted, false) AND q.closed_at IS NULL
      AND q.status::text NOT IN ('COMPLETED', 'CANCELLED')
      AND (q.guild_id = p_guild_id
           OR EXISTS (SELECT 1 FROM quest_hosts h WHERE h.quest_id = q.id AND upper(h.entity_type) = 'GUILD' AND h.entity_id = p_guild_id))
      AND public.is_quest_admin(q.id, me.uid)
  )
  SELECT c.id, c.title,
    (SELECT count(*) FROM words
     WHERE EXISTS (SELECT 1 FROM regexp_split_to_table(public.norm_entity_name(c.title || ' ' || coalesce(c.description, '')), ' ') qw
                   WHERE qw = words.w OR qw = words.w || 's' OR qw || 's' = words.w))::integer,
    c.last_activity
  FROM candidates c
  ORDER BY 3 DESC, c.last_activity DESC
  LIMIT 50
$$;

-- Reçoit les besoins d'un entretien et les range comme propositions de la personne connectée (auth.uid(), jamais un
-- identifiant passé en paramètre). Rend { received, created, skipped, skipped_items: [{ title, reason }] }.
CREATE OR REPLACE FUNCTION public.propose_lieu_needs(p_guild_id uuid, p_items jsonb, p_origin text DEFAULT 'space2')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_title text;
  v_norm text;
  v_desc text;
  v_cat text;
  v_source text;
  v_vis text;
  v_suggested uuid;
  v_today integer;
  v_received integer;
  v_created integer := 0;
  v_skipped jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  IF coalesce(p_origin, '') NOT IN ('space2') THEN RAISE EXCEPTION 'Origine inconnue' USING ERRCODE = '22023'; END IF;
  IF p_guild_id IS NULL OR NOT EXISTS (SELECT 1 FROM guilds WHERE id = p_guild_id AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'Lieu introuvable : cette guilde n''existe pas ou a été supprimée' USING ERRCODE = '42501';
  END IF;
  IF public.guild_member_level(p_guild_id, v_uid) < 2 THEN
    RAISE EXCEPTION 'Seuls les membres du lieu remontent ses besoins' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'Entre 1 et 20 besoins' USING ERRCODE = '22023';
  END IF;
  v_received := jsonb_array_length(p_items);

  DELETE FROM assistant_proposals WHERE user_id = v_uid AND expires_at <= now() AND status = 'pending';
  IF (SELECT count(*) FROM assistant_proposals WHERE user_id = v_uid AND status = 'pending' AND expires_at > now()) >= 200 THEN
    RAISE EXCEPTION '200 propositions attendent déjà : publiez ou écartez-en d''abord' USING ERRCODE = '54000';
  END IF;
  -- 60 besoins de lieu créés par personne et par 24 heures, toutes provenances confondues.
  SELECT count(*) INTO v_today FROM assistant_proposals
  WHERE user_id = v_uid AND kind = 'besoin' AND quest_id IS NULL AND guild_id IS NOT NULL AND created_at > now() - interval '1 day';
  IF v_today >= 60 THEN
    RAISE EXCEPTION '60 besoins par jour au plus : réessayez demain' USING ERRCODE = '54000';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_title := btrim(coalesce(CASE WHEN jsonb_typeof(v_item) = 'object' THEN v_item->>'title' END, ''));
    v_norm := public.norm_entity_name(v_title);
    v_desc := nullif(btrim(coalesce(v_item->>'description', '')), '');
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' OR coalesce(v_item->>'kind', '') <> 'besoin' THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'seul le type « besoin » est accepté'); CONTINUE;
    END IF;
    IF length(v_title) NOT BETWEEN 1 AND 200 OR v_norm = '' THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'titre de 1 à 200 caractères'); CONTINUE;
    END IF;
    IF length(coalesce(v_desc, '')) > 2000 THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'description de 2000 caractères au plus'); CONTINUE;
    END IF;
    -- Déjà proposé et en attente chez la personne pour ce lieu, ou déjà ouvert dans une quête du lieu qu'elle voit.
    IF EXISTS (SELECT 1 FROM assistant_proposals
               WHERE user_id = v_uid AND guild_id = p_guild_id AND kind = 'besoin' AND status = 'pending' AND expires_at > now()
                 AND public.norm_entity_name(payload->>'title') = v_norm) THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'déjà proposé'); CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM quest_needs n JOIN quests q ON q.id = n.quest_id
               WHERE NOT coalesce(q.is_deleted, false)
                 AND (q.guild_id = p_guild_id
                      OR EXISTS (SELECT 1 FROM quest_hosts h WHERE h.quest_id = q.id AND upper(h.entity_type) = 'GUILD' AND h.entity_id = p_guild_id))
                 AND upper(coalesce(n.status, 'OPEN')) IN ('OPEN', 'ACTIVE', 'IN_PROGRESS')
                 AND public.norm_entity_name(n.title) = v_norm
                 AND (public.can_access_quest(q.id) OR (n.is_public AND public.can_view_quest(q.id)))) THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'déjà ouvert dans une quête du lieu'); CONTINUE;
    END IF;
    IF v_today + v_created >= 60 THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', '60 besoins par jour au plus'); CONTINUE;
    END IF;

    v_cat := upper(coalesce(v_item->>'category', ''));
    IF v_cat NOT IN ('FUNDING', 'SKILLS', 'VISIBILITY', 'PARTNERSHIPS', 'VOLUNTEER', 'TOOLS', 'MENTORSHIP', 'GENERAL') THEN v_cat := 'GENERAL'; END IF;
    v_source := left(nullif(btrim(coalesce(v_item->>'source', '')), ''), 500);
    -- Un entretien est une source interne, sauf si Space2 dit explicitement le contraire.
    v_vis := CASE WHEN v_item->>'source_visibility' = 'public' THEN 'public' ELSE 'interne' END;
    SELECT lq.id INTO v_suggested FROM public.lieu_need_quests(p_guild_id, v_title || ' ' || coalesce(v_desc, '')) lq LIMIT 1;

    INSERT INTO assistant_proposals (user_id, quest_id, guild_id, kind, payload, source, assistant, origin, source_visibility)
    VALUES (v_uid, NULL, p_guild_id, 'besoin',
            jsonb_strip_nulls(jsonb_build_object('title', v_title, 'description', v_desc, 'category', v_cat, 'suggested_quest_id', v_suggested)),
            v_source, 'troistiers.space', p_origin, v_vis);
    v_created := v_created + 1;
  END LOOP;

  RETURN jsonb_build_object('received', v_received, 'created', v_created,
    'skipped', jsonb_array_length(v_skipped), 'skipped_items', v_skipped);
END $$;

REVOKE ALL ON FUNCTION public.lieu_need_quests(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.propose_lieu_needs(uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lieu_need_quests(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.propose_lieu_needs(uuid, jsonb, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
