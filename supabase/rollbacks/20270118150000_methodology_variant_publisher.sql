-- Retour arrière de supabase/migrations/20270118150000_methodology_variant_publisher.sql : create_variant reprend sa
-- version de 20270118100000_methodology_translations.sql, sans structure éditrice. Les variantes déjà publiées au nom
-- d'une structure la gardent. À lancer avant le retour arrière de 20270118140000.
DROP FUNCTION IF EXISTS public.create_variant(uuid, text, text, text, uuid, uuid);
CREATE OR REPLACE FUNCTION public.create_variant(p_parent_id uuid, p_title text, p_summary text DEFAULT NULL,
  p_language text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  p record;
  v_lang text;
  v_summary text := nullif(btrim(coalesce(p_summary, '')), '');
  v_id uuid;
  v_slug text;
  v_topics uuid[];
  v_facets jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.methodologies WHERE id = p_parent_id AND NOT is_deleted;
  IF p.id IS NULL THEN RAISE EXCEPTION 'methodology_not_found'; END IF;
  v_lang := coalesce(p_language, p.source_language);
  IF v_lang NOT IN ('fr', 'en') THEN RAISE EXCEPTION 'methodology_language_invalid'; END IF;
  IF length(btrim(coalesce(p_title, ''))) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'methodology_title_invalid'; END IF;
  IF length(coalesce(v_summary, '')) > 600 THEN RAISE EXCEPTION 'methodology_text_too_long'; END IF;
  IF NOT public.methodology_is_platform_admin(v_uid)
     AND (SELECT count(*) FROM public.methodologies WHERE created_by = v_uid AND created_at > now() - interval '1 day') >= 10 THEN
    RAISE EXCEPTION 'methodology_rate_limited';
  END IF;
  SELECT coalesce(array_agg(topic_id), '{}') INTO v_topics FROM public.methodology_topics WHERE methodology_id = p.id;
  SELECT coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'code', code)), '[]'::jsonb) INTO v_facets
  FROM public.methodology_facet_values WHERE methodology_id = p.id;

  v_slug := public.methodology_unique_slug(p_title);
  INSERT INTO public.methodologies (slug, title, source_language, title_i18n, summary_i18n, description_i18n, parent_id, created_by)
  VALUES (v_slug, btrim(p_title), p.source_language, jsonb_build_object(v_lang, btrim(p_title)),
    CASE WHEN v_summary IS NULL THEN p.summary_i18n ELSE jsonb_build_object(v_lang, v_summary) END,
    p.description_i18n, p.id, v_uid)
  RETURNING id INTO v_id;
  -- Aucune langue écrite ici : les textes viennent d'être posés, la version 1 les recopie avec le texte de repli.
  PERFORM public.methodology_apply_card_i18n(v_id, v_uid, '{}', '{}'::jsonb, '{}'::jsonb, '{}'::jsonb,
    p.cover_image_url, p.license, p.audiences, v_topics, v_facets,
    'Variante de « ' || left(p.title, 200) || ' » (version ' || p.current_version || ')');
  PERFORM public.methodology_add_steward(v_id, v_uid, v_uid);
  RETURN jsonb_build_object('id', v_id, 'slug', v_slug);
END $$;
REVOKE ALL ON FUNCTION public.create_variant(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_variant(uuid, text, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
