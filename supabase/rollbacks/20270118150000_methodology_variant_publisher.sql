-- Retour arrière de supabase/migrations/20270118150000_methodology_variant_publisher.sql : create_variant reprend sa
-- version de 20270117230000_methodologies.sql, sans structure éditrice. Les variantes déjà publiées au nom d'une
-- structure la gardent. À lancer avant le retour arrière de 20270118140000, qui propose de nouveau sans éditrice.
DROP FUNCTION IF EXISTS public.create_variant(uuid, text, text, uuid, uuid);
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

NOTIFY pgrst, 'reload schema';
