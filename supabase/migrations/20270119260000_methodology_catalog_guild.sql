-- Guilde qui référence une méthodologie dans son catalogue (demande de PA, 2026-12-15) : AGORA 2030 centralise les
-- fiches importées le 14/12 sans en être l'éditrice. L'éditrice (`publisher_guild_id` / `publisher_company_id`) reste
-- la source de chaque fiche (des pages à revendiquer) et n'est jamais réécrite ; `catalog_guild_id` dit seulement quelle
-- guilde rassemble la fiche dans son catalogue (onglet « Méthodologies » de la guilde, groupe « Catalogue », et mention
-- « Référencée par … » sur la fiche).
--
-- - La colonne se lit comme le reste de la fiche, sans compte (règle de lecture de `methodologies`, inchangée).
-- - Elle ne s'écrit que par `set_methodology_catalog` (SECURITY DEFINER, lit auth.uid()) ou, à la création, par
--   `create_methodology(p_catalog_guild_id => …)`, avec les mêmes contrôles. Aucune écriture directe : `methodologies`
--   n'a aucune règle d'écriture et INSERT, UPDATE, DELETE y sont retirés à anon et authenticated (20270117230000) ;
--   rien ici ne les rend.
-- - Ce n'est pas une modification du contenu : ni version (`methodology_versions`), ni `current_version`, ni
--   `updated_at` ne changent (le classement « plus récemment mise à jour » des guildes ne bouge pas pour un rattachement).
--
-- Règles de `set_methodology_catalog(p_methodology_id, p_guild_id)` :
-- - Rattacher à une guilde (p_guild_id donné) : un admin de la plateforme ; ou un admin de cette guilde qui peut modifier
--   la fiche (`can_edit_methodology` : gardien·ne, créatrice d'une variante). La guilde doit exister et ne pas être
--   supprimée.
-- - Passer d'une guilde à une autre retire la fiche du premier catalogue : hors admin de la plateforme, il faut aussi
--   être admin de la guilde qui la référence déjà (sinon methodology_catalog_taken).
-- - Retirer (p_guild_id NULL) : un admin de la plateforme, ou un admin de la guilde qui la référence (une guilde peut
--   toujours retirer une fiche de son propre catalogue, sans droit sur la fiche).
-- - Même valeur qu'avant : rien n'est écrit, la fonction rend false.
-- Erreurs : not_authenticated, methodology_not_found, methodology_catalog_guild_invalid, methodology_catalog_forbidden,
-- methodology_catalog_taken.
--
-- Le rattachement des ≈ 125 fiches AGORA existantes n'est pas ici (données ponctuelles) : SQL à part, passé par Lovable.
-- Retour arrière : supabase/rollbacks/20270119260000_methodology_catalog_guild.sql

-- ─── 1. Colonne ────────────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.methodologies
  ADD COLUMN IF NOT EXISTS catalog_guild_id uuid REFERENCES public.guilds(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS methodologies_catalog_guild_idx ON public.methodologies (catalog_guild_id)
  WHERE catalog_guild_id IS NOT NULL;
COMMENT ON COLUMN public.methodologies.catalog_guild_id IS
  'Guilde qui référence la fiche dans son catalogue (AGORA 2030), distincte de l''éditrice. Écrite par set_methodology_catalog ou create_methodology seulement.';

-- ─── 2. Contrôle commun (interne) ──────────────────────────────────────────────────────────────────────────────────
-- Peut-on faire passer la fiche du catalogue p_from au catalogue p_to (NULL : aucun) ? Lève l'erreur sinon.
CREATE OR REPLACE FUNCTION public.methodology_check_catalog(p_methodology_id uuid, p_user uuid, p_from uuid, p_to uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_user IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF p_to IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.guilds g WHERE g.id = p_to AND NOT coalesce(g.is_deleted, false)) THEN
    RAISE EXCEPTION 'methodology_catalog_guild_invalid';
  END IF;
  IF public.methodology_is_platform_admin(p_user) THEN RETURN; END IF;
  IF p_to IS NOT NULL AND NOT (public.is_guild_admin(p_to, p_user)
                               AND public.can_edit_methodology(p_methodology_id, p_user)) THEN
    RAISE EXCEPTION 'methodology_catalog_forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NOT NULL AND NOT public.is_guild_admin(p_from, p_user) THEN
    IF p_to IS NULL THEN RAISE EXCEPTION 'methodology_catalog_forbidden' USING ERRCODE = '42501'; END IF;
    RAISE EXCEPTION 'methodology_catalog_taken' USING ERRCODE = '42501';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.methodology_check_catalog(uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ─── 3. Rattacher, changer ou retirer ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_methodology_catalog(p_methodology_id uuid, p_guild_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  m record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT id, catalog_guild_id INTO m FROM public.methodologies
  WHERE id = p_methodology_id AND NOT is_deleted FOR UPDATE;
  IF m.id IS NULL THEN RAISE EXCEPTION 'methodology_not_found'; END IF;
  IF m.catalog_guild_id IS NOT DISTINCT FROM p_guild_id THEN RETURN false; END IF;
  PERFORM public.methodology_check_catalog(m.id, v_uid, m.catalog_guild_id, p_guild_id);
  -- Ni version, ni current_version, ni updated_at : le contenu de la fiche ne change pas.
  UPDATE public.methodologies SET catalog_guild_id = p_guild_id WHERE id = m.id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.set_methodology_catalog(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_methodology_catalog(uuid, uuid) TO authenticated;

-- ─── 4. create_methodology : p_catalog_guild_id ────────────────────────────────────────────────────────────────────
-- Repris de sa dernière version (20270118100000_methodology_translations.sql), tous paramètres et contrôles gardés ;
-- p_catalog_guild_id en plus, vérifié avant toute écriture par les règles de set_methodology_catalog (la personne qui
-- crée devient gardienne, donc peut modifier la fiche : il reste à être admin de la guilde, ou de la plateforme).
-- La signature change : l'ancienne est retirée, sinon PostgREST ne saurait laquelle appeler.
DROP FUNCTION IF EXISTS public.create_methodology(text, text, text, text, text, uuid[], jsonb, text[], uuid, uuid, uuid[], text, text);
CREATE OR REPLACE FUNCTION public.create_methodology(
  p_title text, p_summary text DEFAULT NULL, p_description text DEFAULT NULL, p_cover_image_url text DEFAULT NULL,
  p_license text DEFAULT 'CC BY-SA 4.0', p_topic_ids uuid[] DEFAULT '{}', p_facets jsonb DEFAULT '[]'::jsonb,
  p_audiences text[] DEFAULT '{}', p_publisher_guild_id uuid DEFAULT NULL, p_publisher_company_id uuid DEFAULT NULL,
  p_steward_ids uuid[] DEFAULT '{}', p_note text DEFAULT NULL, p_language text DEFAULT NULL,
  p_catalog_guild_id uuid DEFAULT NULL)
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
  -- Catalogue : la fiche n'existe pas encore et la personne en sera gardienne ; seul le droit sur la guilde compte.
  IF p_catalog_guild_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = p_catalog_guild_id AND NOT coalesce(g.is_deleted, false)) THEN
      RAISE EXCEPTION 'methodology_catalog_guild_invalid';
    END IF;
    IF NOT (v_admin OR public.is_guild_admin(p_catalog_guild_id, v_uid)) THEN
      RAISE EXCEPTION 'methodology_catalog_forbidden' USING ERRCODE = '42501';
    END IF;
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
  INSERT INTO public.methodologies (slug, title, source_language, publisher_guild_id, publisher_company_id,
    catalog_guild_id, created_by)
  VALUES (v_slug, btrim(p_title), v_lang, p_publisher_guild_id, p_publisher_company_id, p_catalog_guild_id, v_uid)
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
REVOKE ALL ON FUNCTION public.create_methodology(text, text, text, text, text, uuid[], jsonb, text[], uuid, uuid, uuid[], text, text, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_methodology(text, text, text, text, text, uuid[], jsonb, text[], uuid, uuid, uuid[], text, text, uuid)
  TO authenticated;

-- create_variant n'est pas touchée : une variante est l'adaptation de quelqu'un, elle n'entre pas d'office dans le
-- catalogue de l'original ; une guilde l'y ajoute ensuite par set_methodology_catalog si elle le veut.

NOTIFY pgrst, 'reload schema';
