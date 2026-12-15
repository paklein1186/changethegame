-- Annule 20270118100000_methodology_translations.sql : les méthodologies reviennent à une seule langue de texte.
-- Les colonnes title, summary et description gardent le texte de repli (langue d'origine, sinon l'autre) ; les
-- traductions (title_i18n…), la langue d'origine et les signaux « traduction à revoir » sont perdus, dans les fiches
-- comme dans leurs versions.

DROP FUNCTION IF EXISTS public.import_methodology_card(uuid, text, jsonb, jsonb, jsonb, uuid, text, text, text[], uuid[], jsonb, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.create_methodology(text, text, text, text, text, uuid[], jsonb, text[], uuid, uuid, uuid[], text, text);
DROP FUNCTION IF EXISTS public.update_methodology(uuid, integer, text, text, text, text, text, uuid[], jsonb, text[], text, text);
DROP FUNCTION IF EXISTS public.create_variant(uuid, text, text, text);

-- ─── Fonctions telles que 20270117230000_methodologies.sql les a créées ───────────────────────────────────────────
-- Écrit le contenu de la fiche et ajoute une version (jamais de réécriture). Appelée par les fonctions ci-dessous seulement.
-- Erreurs (message) : methodology_title_invalid, methodology_text_too_long, methodology_cover_invalid,
-- methodology_license_invalid, methodology_audiences_invalid, methodology_unknown_topic, methodology_unknown_facet.
CREATE OR REPLACE FUNCTION public.methodology_apply_card(
  p_id uuid, p_user uuid, p_title text, p_summary text, p_description text, p_cover_image_url text, p_license text,
  p_audiences text[], p_topic_ids uuid[], p_facets jsonb, p_note text)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_title text := btrim(coalesce(p_title, ''));
  v_summary text := nullif(btrim(coalesce(p_summary, '')), '');
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_cover text := nullif(btrim(coalesce(p_cover_image_url, '')), '');
  v_license text := coalesce(nullif(btrim(coalesce(p_license, '')), ''), 'CC BY-SA 4.0');
  v_audiences text[];
  v_topics uuid[];
  v_facets jsonb;
  v_version integer;
BEGIN
  IF length(v_title) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'methodology_title_invalid'; END IF;
  IF length(coalesce(v_summary, '')) > 600 OR length(coalesce(v_description, '')) > 20000 THEN
    RAISE EXCEPTION 'methodology_text_too_long';
  END IF;
  -- Une vraie image seulement (AGENTS.md) : jamais d'avatar généré.
  IF v_cover IS NOT NULL AND (v_cover !~* '^https?://' OR v_cover ~* 'dicebear') THEN
    RAISE EXCEPTION 'methodology_cover_invalid';
  END IF;
  IF length(v_license) > 80 THEN RAISE EXCEPTION 'methodology_license_invalid'; END IF;

  SELECT coalesce(array_agg(a ORDER BY o), '{}') INTO v_audiences FROM (
    SELECT DISTINCT ON (lower(a)) a, o FROM (
      SELECT btrim(x) AS a, o FROM unnest(coalesce(p_audiences, '{}')) WITH ORDINALITY AS u(x, o)) s
    WHERE a <> '' ORDER BY lower(a), o) d;
  IF cardinality(v_audiences) > 12 OR EXISTS (SELECT 1 FROM unnest(v_audiences) a WHERE length(a) > 60) THEN
    RAISE EXCEPTION 'methodology_audiences_invalid';
  END IF;

  SELECT coalesce(array_agg(DISTINCT t), '{}') INTO v_topics FROM unnest(coalesce(p_topic_ids, '{}')) t WHERE t IS NOT NULL;
  IF cardinality(v_topics) > 8 OR EXISTS (SELECT 1 FROM unnest(v_topics) t
       WHERE NOT EXISTS (SELECT 1 FROM public.topics tp WHERE tp.id = t AND NOT tp.is_deleted)) THEN
    RAISE EXCEPTION 'methodology_unknown_topic';
  END IF;

  IF p_facets IS NOT NULL AND jsonb_typeof(p_facets) <> 'array' THEN RAISE EXCEPTION 'methodology_unknown_facet'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'code', code) ORDER BY kind, code), '[]'::jsonb) INTO v_facets
  FROM (SELECT DISTINCT e->>'kind' AS kind, e->>'code' AS code FROM jsonb_array_elements(coalesce(p_facets, '[]'::jsonb)) e) f;
  IF jsonb_array_length(v_facets) > 30 OR EXISTS (
       SELECT 1 FROM jsonb_array_elements(v_facets) e
       WHERE NOT EXISTS (SELECT 1 FROM public.methodology_facets mf WHERE mf.kind = e->>'kind' AND mf.code = e->>'code')) THEN
    RAISE EXCEPTION 'methodology_unknown_facet';
  END IF;

  UPDATE public.methodologies SET
    title = v_title, summary = v_summary, description = v_description, cover_image_url = v_cover, license = v_license,
    audiences = v_audiences, current_version = current_version + 1, updated_at = now()
  WHERE id = p_id
  RETURNING current_version INTO v_version;
  IF v_version IS NULL THEN RAISE EXCEPTION 'methodology_not_found'; END IF;

  DELETE FROM public.methodology_topics WHERE methodology_id = p_id AND topic_id <> ALL (v_topics);
  INSERT INTO public.methodology_topics (methodology_id, topic_id) SELECT p_id, t FROM unnest(v_topics) t ON CONFLICT DO NOTHING;
  DELETE FROM public.methodology_facet_values fv WHERE fv.methodology_id = p_id
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_facets) e WHERE e->>'kind' = fv.kind AND e->>'code' = fv.code);
  INSERT INTO public.methodology_facet_values (methodology_id, kind, code)
    SELECT p_id, e->>'kind', e->>'code' FROM jsonb_array_elements(v_facets) e ON CONFLICT DO NOTHING;

  INSERT INTO public.methodology_versions (methodology_id, version, title, summary, description, cover_image_url, license,
    audiences, topic_ids, facets, note, edited_by)
  VALUES (p_id, v_version, v_title, v_summary, v_description, v_cover, v_license, v_audiences, v_topics, v_facets,
    nullif(left(btrim(coalesce(p_note, '')), 300), ''), p_user);
  RETURN v_version;
END $$;
REVOKE ALL ON FUNCTION public.methodology_apply_card(uuid, uuid, text, text, text, text, text, text[], uuid[], jsonb, text)
  FROM PUBLIC, anon, authenticated;
-- Seule porte de création (l'import du lot 3 la réutilise, avec les droits de la personne qui valide le dossier).
-- La personne devient gardien·ne ; p_steward_ids nomme d'autres gardien·nes, membres de la structure éditrice
-- (ou n'importe qui pour un admin de la plateforme). Publier au nom d'une guilde ou d'une organisation : ses admins.
-- Sans structure éditrice, dix créations par jour au plus. Rend {id, slug}.
-- Erreurs en plus de methodology_apply_card : not_authenticated, methodology_publisher_forbidden,
-- methodology_one_publisher, methodology_steward_not_member, methodology_rate_limited.
CREATE OR REPLACE FUNCTION public.create_methodology(
  p_title text, p_summary text DEFAULT NULL, p_description text DEFAULT NULL, p_cover_image_url text DEFAULT NULL,
  p_license text DEFAULT 'CC BY-SA 4.0', p_topic_ids uuid[] DEFAULT '{}', p_facets jsonb DEFAULT '[]'::jsonb,
  p_audiences text[] DEFAULT '{}', p_publisher_guild_id uuid DEFAULT NULL, p_publisher_company_id uuid DEFAULT NULL,
  p_steward_ids uuid[] DEFAULT '{}', p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_admin boolean;
  v_id uuid;
  v_slug text;
  v_steward uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF length(btrim(coalesce(p_title, ''))) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'methodology_title_invalid'; END IF;
  v_admin := public.methodology_is_platform_admin(v_uid);
  IF p_publisher_guild_id IS NOT NULL AND p_publisher_company_id IS NOT NULL THEN RAISE EXCEPTION 'methodology_one_publisher'; END IF;
  IF (p_publisher_guild_id IS NOT NULL AND NOT (v_admin OR public.is_guild_admin(p_publisher_guild_id, v_uid)))
     OR (p_publisher_company_id IS NOT NULL AND NOT (v_admin OR public.is_company_admin(p_publisher_company_id, v_uid))) THEN
    RAISE EXCEPTION 'methodology_publisher_forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_publisher_guild_id IS NULL AND p_publisher_company_id IS NULL AND NOT v_admin
     AND (SELECT count(*) FROM public.methodologies WHERE created_by = v_uid AND created_at > now() - interval '1 day') >= 10 THEN
    RAISE EXCEPTION 'methodology_rate_limited';
  END IF;
  IF NOT v_admin AND EXISTS (
    SELECT 1 FROM unnest(coalesce(p_steward_ids, '{}')) s
    WHERE s IS NOT NULL AND s <> v_uid AND NOT (
      (p_publisher_guild_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.guild_members gm
         WHERE gm.guild_id = p_publisher_guild_id AND gm.user_id = s))
      OR (p_publisher_company_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.company_members cm
         WHERE cm.company_id = p_publisher_company_id AND cm.user_id = s)))) THEN
    RAISE EXCEPTION 'methodology_steward_not_member' USING ERRCODE = '42501';
  END IF;

  v_slug := public.methodology_unique_slug(p_title);
  INSERT INTO public.methodologies (slug, title, publisher_guild_id, publisher_company_id, created_by)
  VALUES (v_slug, btrim(p_title), p_publisher_guild_id, p_publisher_company_id, v_uid)
  RETURNING id INTO v_id;
  PERFORM public.methodology_apply_card(v_id, v_uid, p_title, p_summary, p_description, p_cover_image_url, p_license,
    p_audiences, p_topic_ids, p_facets, p_note);

  PERFORM public.methodology_add_steward(v_id, v_uid, v_uid);
  FOR v_steward IN SELECT DISTINCT s FROM unnest(coalesce(p_steward_ids, '{}')) s
                   WHERE s IS NOT NULL AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = s) LOOP
    PERFORM public.methodology_add_steward(v_id, v_steward, v_uid);
  END LOOP;
  RETURN jsonb_build_object('id', v_id, 'slug', v_slug);
END $$;
REVOKE ALL ON FUNCTION public.create_methodology(text, text, text, text, text, uuid[], jsonb, text[], uuid, uuid, uuid[], text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_methodology(text, text, text, text, text, uuid[], jsonb, text[], uuid, uuid, uuid[], text)
  TO authenticated;

-- Chaque modification ajoute une version. p_expected_version : la version lue à l'écran (conflit si quelqu'un est passé
-- avant). Une variante, attachée ou détachée, garde sa licence (CC BY-SA : partage dans les mêmes conditions).
-- Rend le nouveau numéro de version. Erreurs : methodology_forbidden, methodology_version_conflict, methodology_license_locked.
CREATE OR REPLACE FUNCTION public.update_methodology(
  p_methodology_id uuid, p_expected_version integer, p_title text, p_summary text DEFAULT NULL,
  p_description text DEFAULT NULL, p_cover_image_url text DEFAULT NULL, p_license text DEFAULT NULL,
  p_topic_ids uuid[] DEFAULT '{}', p_facets jsonb DEFAULT '[]'::jsonb, p_audiences text[] DEFAULT '{}',
  p_note text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  m record;
  v_license text;
BEGIN
  IF NOT public.can_edit_methodology(p_methodology_id, v_uid) THEN
    RAISE EXCEPTION 'methodology_forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO m FROM public.methodologies WHERE id = p_methodology_id FOR UPDATE;
  IF p_expected_version IS NOT NULL AND p_expected_version <> m.current_version THEN
    RAISE EXCEPTION 'methodology_version_conflict';
  END IF;
  v_license := coalesce(nullif(btrim(coalesce(p_license, '')), ''), m.license);
  IF (m.parent_id IS NOT NULL OR m.detached_from_id IS NOT NULL) AND v_license <> m.license THEN
    RAISE EXCEPTION 'methodology_license_locked';
  END IF;
  RETURN public.methodology_apply_card(p_methodology_id, v_uid, p_title, p_summary, p_description, p_cover_image_url,
    v_license, p_audiences, p_topic_ids, p_facets, p_note);
END $$;
REVOKE ALL ON FUNCTION public.update_methodology(uuid, integer, text, text, text, text, text, uuid[], jsonb, text[], text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_methodology(uuid, integer, text, text, text, text, text, uuid[], jsonb, text[], text)
  TO authenticated;

-- Variante : fille de l'original, qui reprend sa fiche courante (titre propre, résumé facultatif) et commence sa propre
-- histoire de versions ; sa créatrice ou son créateur en devient gardien·ne. Rend {id, slug}.
CREATE OR REPLACE FUNCTION public.create_variant(p_parent_id uuid, p_title text, p_summary text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  p record;
  v_id uuid;
  v_slug text;
  v_topics uuid[];
  v_facets jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.methodologies WHERE id = p_parent_id AND NOT is_deleted;
  IF p.id IS NULL THEN RAISE EXCEPTION 'methodology_not_found'; END IF;
  IF length(btrim(coalesce(p_title, ''))) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'methodology_title_invalid'; END IF;
  IF NOT public.methodology_is_platform_admin(v_uid)
     AND (SELECT count(*) FROM public.methodologies WHERE created_by = v_uid AND created_at > now() - interval '1 day') >= 10 THEN
    RAISE EXCEPTION 'methodology_rate_limited';
  END IF;
  SELECT coalesce(array_agg(topic_id), '{}') INTO v_topics FROM public.methodology_topics WHERE methodology_id = p.id;
  SELECT coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'code', code)), '[]'::jsonb) INTO v_facets
  FROM public.methodology_facet_values WHERE methodology_id = p.id;

  v_slug := public.methodology_unique_slug(p_title);
  INSERT INTO public.methodologies (slug, title, parent_id, created_by)
  VALUES (v_slug, btrim(p_title), p.id, v_uid)
  RETURNING id INTO v_id;
  PERFORM public.methodology_apply_card(v_id, v_uid, p_title, coalesce(nullif(btrim(coalesce(p_summary, '')), ''), p.summary),
    p.description, p.cover_image_url, p.license, p.audiences, v_topics, v_facets,
    'Variante de « ' || left(p.title, 200) || ' » (version ' || p.current_version || ')');
  PERFORM public.methodology_add_steward(v_id, v_uid, v_uid);
  RETURN jsonb_build_object('id', v_id, 'slug', v_slug);
END $$;
REVOKE ALL ON FUNCTION public.create_variant(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_variant(uuid, text, text) TO authenticated;

DROP FUNCTION IF EXISTS public.methodology_apply_card_i18n(uuid, uuid, text[], jsonb, jsonb, jsonb, text, text, text[], uuid[], jsonb, text);

ALTER TABLE public.methodology_versions
  DROP COLUMN IF EXISTS language,
  DROP COLUMN IF EXISTS source_language,
  DROP COLUMN IF EXISTS title_i18n,
  DROP COLUMN IF EXISTS summary_i18n,
  DROP COLUMN IF EXISTS description_i18n,
  DROP COLUMN IF EXISTS translation_review;
ALTER TABLE public.methodologies
  DROP CONSTRAINT IF EXISTS methodology_source_language_check,
  DROP CONSTRAINT IF EXISTS methodology_i18n_languages,
  DROP CONSTRAINT IF EXISTS methodology_translation_review_languages,
  DROP COLUMN IF EXISTS source_language,
  DROP COLUMN IF EXISTS title_i18n,
  DROP COLUMN IF EXISTS summary_i18n,
  DROP COLUMN IF EXISTS description_i18n,
  DROP COLUMN IF EXISTS translation_review;

NOTIFY pgrst, 'reload schema';
