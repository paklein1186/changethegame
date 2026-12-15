-- Retour arrière de supabase/migrations/20270119260000_methodology_catalog_guild.sql : retire set_methodology_catalog,
-- son contrôle interne et la colonne catalog_guild_id (les rattachements au catalogue, dont celui des fiches AGORA, sont
-- perdus ; l'éditrice de chaque fiche n'a jamais été touchée), et rend à create_methodology sa version de
-- 20270118100000_methodology_translations.sql, sans p_catalog_guild_id.
DROP FUNCTION IF EXISTS public.set_methodology_catalog(uuid, uuid);
DROP FUNCTION IF EXISTS public.methodology_check_catalog(uuid, uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public.create_methodology(text, text, text, text, text, uuid[], jsonb, text[], uuid, uuid, uuid[], text, text, uuid);

-- Comme avant (20270117230000) ; p_language (fr ou en, défaut fr) devient la langue d'origine de la fiche.
CREATE OR REPLACE FUNCTION public.create_methodology(
  p_title text, p_summary text DEFAULT NULL, p_description text DEFAULT NULL, p_cover_image_url text DEFAULT NULL,
  p_license text DEFAULT 'CC BY-SA 4.0', p_topic_ids uuid[] DEFAULT '{}', p_facets jsonb DEFAULT '[]'::jsonb,
  p_audiences text[] DEFAULT '{}', p_publisher_guild_id uuid DEFAULT NULL, p_publisher_company_id uuid DEFAULT NULL,
  p_steward_ids uuid[] DEFAULT '{}', p_note text DEFAULT NULL, p_language text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_lang text := coalesce(p_language, 'fr');
  v_admin boolean;
  v_id uuid;
  v_slug text;
  v_steward uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF v_lang NOT IN ('fr', 'en') THEN RAISE EXCEPTION 'methodology_language_invalid'; END IF;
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
  INSERT INTO public.methodologies (slug, title, source_language, publisher_guild_id, publisher_company_id, created_by)
  VALUES (v_slug, btrim(p_title), v_lang, p_publisher_guild_id, p_publisher_company_id, v_uid)
  RETURNING id INTO v_id;
  PERFORM public.methodology_apply_card_i18n(v_id, v_uid, ARRAY[v_lang], jsonb_build_object(v_lang, p_title),
    jsonb_build_object(v_lang, p_summary), jsonb_build_object(v_lang, p_description), p_cover_image_url, p_license,
    p_audiences, p_topic_ids, p_facets, p_note);

  PERFORM public.methodology_add_steward(v_id, v_uid, v_uid);
  FOR v_steward IN SELECT DISTINCT s FROM unnest(coalesce(p_steward_ids, '{}')) s
                   WHERE s IS NOT NULL AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = s) LOOP
    PERFORM public.methodology_add_steward(v_id, v_steward, v_uid);
  END LOOP;
  RETURN jsonb_build_object('id', v_id, 'slug', v_slug);
END $$;
REVOKE ALL ON FUNCTION public.create_methodology(text, text, text, text, text, uuid[], jsonb, text[], uuid, uuid, uuid[], text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_methodology(text, text, text, text, text, uuid[], jsonb, text[], uuid, uuid, uuid[], text, text)
  TO authenticated;

DROP INDEX IF EXISTS public.methodologies_catalog_guild_idx;
ALTER TABLE public.methodologies DROP COLUMN IF EXISTS catalog_guild_id;

NOTIFY pgrst, 'reload schema';
