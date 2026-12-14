-- Méthodologies proposées par l'assistant (PA, 2026-12-14 : « Permettre également de créer de nouvelles méthodologies et
-- ajouter ça au MCP »). Règle d'AGENTS.md (« Network integration by AI ») : un assistant ne crée jamais une entité lui-même.
-- Il dépose une proposition dans « Mon espace › Mon assistant » (assistant_proposals, type « methodologie ») ; la
-- personne la relit, la corrige et la valide d'un clic, ce qui appelle create_methodology (ou create_variant) avec ses
-- propres droits : structure éditrice, limite de dix créations par jour et contrôles de la fiche restent ceux de la base.
-- Une méthodologie ne vise ni une quête ni une guilde : la proposition n'a donc ni quest_id ni guild_id.
-- Retour arrière : supabase/rollbacks/20270118140000_methodology_proposals.sql

ALTER TABLE public.assistant_proposals DROP CONSTRAINT IF EXISTS assistant_proposals_kind_check;
ALTER TABLE public.assistant_proposals ADD CONSTRAINT assistant_proposals_kind_check
  CHECK (kind IN ('besoin', 'ressource', 'nouvelle', 'tache', 'projet', 'acteur', 'methodologie'));
ALTER TABLE public.assistant_proposals DROP CONSTRAINT IF EXISTS assistant_proposals_target_check;
ALTER TABLE public.assistant_proposals ADD CONSTRAINT assistant_proposals_target_check
  CHECK (CASE WHEN kind = 'methodologie' THEN quest_id IS NULL AND guild_id IS NULL
              ELSE (quest_id IS NOT NULL) <> (guild_id IS NOT NULL) END);

-- Repris de 20270117235000_guild_network.sql : une méthodologie, comme un projet ou un acteur, attend toujours la personne.
-- (assistant_settings.auto_kinds ne peut déjà pas la contenir ; la règle est écrite ici pour qu'elle ne dépende pas de ce réglage.)
CREATE OR REPLACE FUNCTION public.guard_assistant_proposal()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_settings record;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'pending' AND NEW.status IN ('applied', 'auto_applied', 'dismissed', 'a_inviter'))
    OR (OLD.status = 'a_inviter' AND NEW.status IN ('applied', 'dismissed'))
    OR (OLD.status = 'applied' AND NEW.status = 'dismissed' AND OLD.kind = 'acteur' AND OLD.applied_id IS NULL)) THEN
    RAISE EXCEPTION 'Proposition déjà traitée' USING ERRCODE = '22023';
  END IF;
  IF NEW.status = 'pending' AND (NEW.applied_id IS NOT NULL OR NEW.decided_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Une proposition à traiter n''a pas de décision' USING ERRCODE = '22023';
  END IF;
  IF NEW.status = 'auto_applied' AND OLD.status = 'pending' THEN
    SELECT auto_kinds, auto_internal INTO v_settings FROM assistant_settings WHERE user_id = NEW.user_id;
    IF NEW.kind IN ('projet', 'acteur', 'methodologie') OR v_settings IS NULL OR NOT (NEW.kind = ANY(v_settings.auto_kinds))
       OR (NEW.source_visibility = 'interne' AND NOT v_settings.auto_internal) THEN
      RAISE EXCEPTION 'Cette proposition attend l''accord de la personne' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NEW.status NOT IN ('pending', 'a_inviter') AND NEW.decided_at IS NULL THEN NEW.decided_at := now(); END IF;
  RETURN NEW;
END $$;

-- Dépose des méthodologies proposées (1 à 10). Chaque élément :
--   { title, summary?, description?, license?, topic_ids?: uuid[], facets?: [{kind, code}], audiences?: text[],
--     publisher_type?: 'GUILD' | 'COMPANY', publisher_id?: uuid, variant_of?: uuid, really_different?: boolean,
--     language?: 'fr' | 'en', source?, source_visibility?: 'public' | 'interne' }
-- Vérifie ce que create_methodology vérifiera (longueurs, maisons, facettes, structure éditrice que la personne administre),
-- pour que la validation ne bute pas plus tard ; la création reste jugée par create_methodology au moment du clic.
-- Doublons : une méthodologie au nom identique (aux accents, à la casse et à la ponctuation près) n'est pas reproposée :
-- elle revient dans « existing », pour que l'assistant propose une variante (variant_of) ou un ajout ; really_different
-- passe outre quand la personne dit que c'en est une autre. Une même proposition faite depuis 90 jours est ignorée.
-- Au plus 20 méthodologies proposées par jour et par personne, 200 propositions en attente en tout (comme les autres).
-- Rend { saved: [{id, title}], existing: [{title, methodology_id, slug, existing_title}], skipped: [{title, reason}] }.
CREATE OR REPLACE FUNCTION public.propose_methodologies(p_items jsonb, p_origin text DEFAULT 'conversation', p_assistant text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_admin boolean;
  v_item jsonb;
  v_title text; v_summary text; v_description text; v_license text;
  v_topics uuid[]; v_facets jsonb; v_audiences text[];
  v_pub_type text; v_pub_id uuid; v_pub_name text;
  v_variant_id uuid; v_variant_slug text; v_variant_title text;
  v_same record;
  v_vis text;
  v_today integer;
  v_id uuid;
  v_saved jsonb := '[]'::jsonb;
  v_existing jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF coalesce(p_origin, '') NOT IN ('conversation', 'veille') THEN RAISE EXCEPTION 'Origine inconnue' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'Entre 1 et 10 méthodologies' USING ERRCODE = '22023';
  END IF;
  DELETE FROM assistant_proposals WHERE user_id = v_uid AND expires_at <= now() AND status = 'pending';
  IF (SELECT count(*) FROM assistant_proposals WHERE user_id = v_uid AND status = 'pending' AND expires_at > now()) >= 200 THEN
    RAISE EXCEPTION '200 propositions attendent déjà : publiez ou écartez-en d''abord' USING ERRCODE = '54000';
  END IF;
  v_admin := public.methodology_is_platform_admin(v_uid);
  SELECT count(*) INTO v_today FROM assistant_proposals
  WHERE user_id = v_uid AND kind = 'methodologie' AND created_at > now() - interval '1 day';

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
      v_skipped := v_skipped || jsonb_build_object('title', NULL, 'reason', 'invalid'); CONTINUE;
    END IF;
    v_title := btrim(coalesce(v_item->>'title', ''));
    v_summary := nullif(btrim(coalesce(v_item->>'summary', '')), '');
    v_description := nullif(btrim(coalesce(v_item->>'description', '')), '');
    v_license := coalesce(nullif(btrim(coalesce(v_item->>'license', '')), ''), 'CC BY-SA 4.0');
    IF length(v_title) NOT BETWEEN 2 AND 200 THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'title_invalid'); CONTINUE;
    END IF;
    IF length(coalesce(v_summary, '')) > 600 OR length(coalesce(v_description, '')) > 20000 OR length(v_license) > 80 THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'text_too_long'); CONTINUE;
    END IF;

    -- Maisons (thèmes du site) : 8 au plus, existantes.
    BEGIN
      SELECT coalesce(array_agg(DISTINCT x::uuid), '{}') INTO v_topics
      FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(v_item->'topic_ids') = 'array' THEN v_item->'topic_ids' ELSE '[]'::jsonb END) x;
    EXCEPTION WHEN invalid_text_representation THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'unknown_topic'); CONTINUE;
    END;
    IF cardinality(v_topics) > 8 OR EXISTS (SELECT 1 FROM unnest(v_topics) t
         WHERE NOT EXISTS (SELECT 1 FROM topics tp WHERE tp.id = t AND NOT tp.is_deleted)) THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'unknown_topic'); CONTINUE;
    END IF;

    -- Facettes : connues de methodology_facets, 30 au plus.
    SELECT coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'code', code) ORDER BY kind, code), '[]'::jsonb) INTO v_facets
    FROM (SELECT DISTINCT e->>'kind' AS kind, e->>'code' AS code
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_item->'facets') = 'array' THEN v_item->'facets' ELSE '[]'::jsonb END) e) f;
    IF jsonb_array_length(v_facets) > 30 OR EXISTS (
         SELECT 1 FROM jsonb_array_elements(v_facets) e
         WHERE NOT EXISTS (SELECT 1 FROM methodology_facets mf WHERE mf.kind = e->>'kind' AND mf.code = e->>'code')) THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'unknown_facet'); CONTINUE;
    END IF;

    -- Publics visés : 12 au plus, 60 caractères chacun, sans doublon.
    SELECT coalesce(array_agg(a ORDER BY o), '{}') INTO v_audiences FROM (
      SELECT DISTINCT ON (lower(a)) a, o FROM (
        SELECT btrim(x) AS a, o FROM jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(v_item->'audiences') = 'array' THEN v_item->'audiences' ELSE '[]'::jsonb END) WITH ORDINALITY AS u(x, o)) s
      WHERE a <> '' ORDER BY lower(a), o) d;
    IF cardinality(v_audiences) > 12 OR EXISTS (SELECT 1 FROM unnest(v_audiences) a WHERE length(a) > 60) THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'audiences_invalid'); CONTINUE;
    END IF;

    -- Variante d'une méthodologie existante.
    v_variant_id := NULL; v_variant_slug := NULL; v_variant_title := NULL;
    IF nullif(v_item->>'variant_of', '') IS NOT NULL THEN
      BEGIN
        SELECT id, slug, title INTO v_variant_id, v_variant_slug, v_variant_title
        FROM methodologies WHERE id = (v_item->>'variant_of')::uuid AND NOT is_deleted;
      EXCEPTION WHEN invalid_text_representation THEN v_variant_id := NULL;
      END;
      IF v_variant_id IS NULL THEN
        v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'variant_parent_not_found'); CONTINUE;
      END IF;
    END IF;

    -- Structure éditrice : une guilde ou une organisation que la personne administre (règle de create_methodology).
    v_pub_type := nullif(upper(btrim(coalesce(v_item->>'publisher_type', ''))), '');
    v_pub_id := NULL; v_pub_name := NULL;
    IF v_pub_type IS NOT NULL OR nullif(v_item->>'publisher_id', '') IS NOT NULL THEN
      -- Une variante peut aussi avoir une structure éditrice (PA, 2026-12-14 ; create_variant, 20270118150000).
      BEGIN v_pub_id := (v_item->>'publisher_id')::uuid;
      EXCEPTION WHEN invalid_text_representation THEN v_pub_id := NULL;
      END;
      IF v_pub_type = 'GUILD' AND v_pub_id IS NOT NULL AND (v_admin OR public.is_guild_admin(v_pub_id, v_uid)) THEN
        SELECT name INTO v_pub_name FROM guilds WHERE id = v_pub_id AND NOT coalesce(is_deleted, false);
      ELSIF v_pub_type = 'COMPANY' AND v_pub_id IS NOT NULL AND (v_admin OR public.is_company_admin(v_pub_id, v_uid)) THEN
        SELECT name INTO v_pub_name FROM companies WHERE id = v_pub_id AND NOT coalesce(is_deleted, false);
      END IF;
      IF v_pub_name IS NULL THEN
        v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'publisher_forbidden'); CONTINUE;
      END IF;
    END IF;

    -- Déjà sur changethegame sous ce nom : pas de doublon.
    IF v_variant_id IS NULL AND v_item->'really_different' IS DISTINCT FROM 'true'::jsonb THEN
      SELECT id, slug, title INTO v_same FROM methodologies
      -- Le nom de repli ou l'une de ses traductions (title_i18n, 20270118100000).
      WHERE NOT is_deleted AND public.methodology_slugify(v_title) IN (public.methodology_slugify(title),
        CASE WHEN title_i18n ? 'fr' THEN public.methodology_slugify(title_i18n->>'fr') END,
        CASE WHEN title_i18n ? 'en' THEN public.methodology_slugify(title_i18n->>'en') END)
      ORDER BY created_at LIMIT 1;
      IF FOUND THEN
        v_existing := v_existing || jsonb_build_object('title', left(v_title, 80), 'methodology_id', v_same.id,
          'slug', v_same.slug, 'existing_title', v_same.title);
        CONTINUE;
      END IF;
    END IF;

    IF EXISTS (SELECT 1 FROM assistant_proposals WHERE user_id = v_uid AND kind = 'methodologie'
                 AND public.methodology_slugify(payload->>'title') = public.methodology_slugify(v_title)
                 AND status <> 'dismissed' AND created_at > now() - interval '90 days') THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'already_proposed'); CONTINUE;
    END IF;
    IF v_today >= 20 AND NOT v_admin THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'too_many_today'); CONTINUE;
    END IF;

    v_vis := CASE WHEN v_item->>'source_visibility' = 'interne' THEN 'interne' ELSE 'public' END;
    INSERT INTO assistant_proposals (user_id, quest_id, guild_id, kind, payload, source, assistant, origin, source_visibility)
    VALUES (v_uid, NULL, NULL, 'methodologie', jsonb_strip_nulls(jsonb_build_object(
        'title', v_title, 'summary', v_summary, 'description', v_description, 'license', v_license,
        'topic_ids', to_jsonb(v_topics), 'facets', v_facets, 'audiences', to_jsonb(v_audiences),
        'publisher_type', CASE WHEN v_pub_name IS NOT NULL THEN v_pub_type END,
        'publisher_id', CASE WHEN v_pub_name IS NOT NULL THEN v_pub_id END,
        'publisher_name', v_pub_name,
        'variant_of', v_variant_id, 'variant_of_slug', v_variant_slug, 'variant_of_title', v_variant_title,
        -- Langue des textes proposés (fr ou en), passée à create_methodology / create_variant à la validation.
        'language', CASE WHEN v_item->>'language' IN ('fr', 'en') THEN v_item->>'language' END)),
      left(nullif(btrim(coalesce(v_item->>'source', '')), ''), 500), left(p_assistant, 60), p_origin, v_vis)
    RETURNING id INTO v_id;
    v_today := v_today + 1;
    v_saved := v_saved || jsonb_build_object('id', v_id, 'title', v_title);
  END LOOP;

  RETURN jsonb_build_object('saved', v_saved, 'existing', v_existing, 'skipped', v_skipped);
END $$;
REVOKE ALL ON FUNCTION public.propose_methodologies(jsonb, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.propose_methodologies(jsonb, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
