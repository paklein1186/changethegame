-- Méthodologies en deux langues (décision de PA, 2026-12-14) : une fiche se lit dans la langue de l'interface de la
-- personne (fr/en), comme les compétences (`label_i18n` / `description_i18n`, src/lib/capabilityText.ts). Affichage :
-- src/lib/methodologyText.ts (langue de l'interface, puis langue d'origine, puis l'autre langue).
--
-- - `source_language` : langue d'origine de la fiche ; `title_i18n`, `summary_i18n`, `description_i18n` : {fr, en}.
-- - `title`, `summary`, `description` restent le texte de repli, champ par champ : la langue d'origine, sinon l'autre.
--   La recherche, les notifications et les lecteurs qui ne connaissent pas les traductions continuent de les lire.
-- - Chaque version garde les deux langues telles qu'elles étaient (l'historique garde ce qui a été traduit), la langue
--   écrite (`language` : fr, en ou both) et les langues à revoir.
--
-- Règle de l'autre langue (`translation_review`) : écrire une langue la confirme (son signal disparaît). Quand on modifie
-- le texte d'une langue qui existait déjà, l'autre langue, si elle a du texte, reste affichée mais est signalée
-- « traduction à revoir », jusqu'à ce qu'on l'enregistre à son tour. Écrire une langue pour la première fois ne signale
-- rien : une première traduction ne rend pas l'original périmé.
--
-- L'import (≈ 125 fiches écrites en anglais et traduites en français) écrit les deux langues d'un coup par
-- `import_methodology_card`, réservée au postgres de Lovable et à la clé service, avec un `p_user` explicite.
-- Retour arrière : supabase/rollbacks/20270118100000_methodology_translations.sql

-- ─── 1. Colonnes ───────────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.methodologies
  ADD COLUMN IF NOT EXISTS source_language text NOT NULL DEFAULT 'fr',
  ADD COLUMN IF NOT EXISTS title_i18n jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS summary_i18n jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS description_i18n jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS translation_review text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.methodologies DROP CONSTRAINT IF EXISTS methodology_source_language_check;
ALTER TABLE public.methodologies ADD CONSTRAINT methodology_source_language_check CHECK (source_language IN ('fr', 'en'));
ALTER TABLE public.methodologies DROP CONSTRAINT IF EXISTS methodology_i18n_languages;
ALTER TABLE public.methodologies ADD CONSTRAINT methodology_i18n_languages CHECK (
  jsonb_typeof(title_i18n) = 'object' AND jsonb_typeof(summary_i18n) = 'object' AND jsonb_typeof(description_i18n) = 'object'
  AND (title_i18n - 'fr' - 'en') = '{}'::jsonb AND (summary_i18n - 'fr' - 'en') = '{}'::jsonb
  AND (description_i18n - 'fr' - 'en') = '{}'::jsonb);
ALTER TABLE public.methodologies DROP CONSTRAINT IF EXISTS methodology_translation_review_languages;
ALTER TABLE public.methodologies ADD CONSTRAINT methodology_translation_review_languages
  CHECK (translation_review <@ ARRAY['fr', 'en']::text[]);

-- Les fiches existantes ont été écrites en français (lot 1, quêtes « Méthodologie » converties).
UPDATE public.methodologies SET
  title_i18n = jsonb_build_object(source_language, title),
  summary_i18n = CASE WHEN summary IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(source_language, summary) END,
  description_i18n = CASE WHEN description IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(source_language, description) END
WHERE title_i18n = '{}'::jsonb;

-- Les versions déjà écrites gardent leurs colonnes de texte (en français) : ajouter des colonnes avec une valeur par
-- défaut ne réécrit aucune ligne (le déclencheur d'ajout seul ne se déclenche pas).
ALTER TABLE public.methodology_versions
  ADD COLUMN IF NOT EXISTS language text CHECK (language IS NULL OR language IN ('fr', 'en', 'both')),
  ADD COLUMN IF NOT EXISTS source_language text NOT NULL DEFAULT 'fr' CHECK (source_language IN ('fr', 'en')),
  ADD COLUMN IF NOT EXISTS title_i18n jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS summary_i18n jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS description_i18n jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS translation_review text[] NOT NULL DEFAULT '{}';

-- ─── 2. Écriture des textes et de la version (interne) ─────────────────────────────────────────────────────────────
-- p_languages : les langues écrites (fr, en, les deux, ou aucune : seuls les champs sans langue changent). Pour chacune,
-- le titre est obligatoire ; un résumé ou une description vide retire celui de cette langue. Les autres langues ne
-- changent pas, sauf leur signal « traduction à revoir » (règle en tête du fichier).
-- Erreurs en plus de celles de methodology_apply_card : methodology_language_invalid.
CREATE OR REPLACE FUNCTION public.methodology_apply_card_i18n(
  p_id uuid, p_user uuid, p_languages text[], p_title_i18n jsonb, p_summary_i18n jsonb, p_description_i18n jsonb,
  p_cover_image_url text, p_license text, p_audiences text[], p_topic_ids uuid[], p_facets jsonb, p_note text)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  m record;
  v_langs text[];
  v_lang text;
  v_other text;
  v_t text;
  v_s text;
  v_d text;
  v_title jsonb;
  v_summary jsonb;
  v_description jsonb;
  v_review text[];
  v_changed boolean := false;
  v_base_title text;
  v_cover text := nullif(btrim(coalesce(p_cover_image_url, '')), '');
  v_license text := coalesce(nullif(btrim(coalesce(p_license, '')), ''), 'CC BY-SA 4.0');
  v_audiences text[];
  v_topics uuid[];
  v_facets jsonb;
  v_version integer;
BEGIN
  SELECT * INTO m FROM public.methodologies WHERE id = p_id FOR UPDATE;
  IF m.id IS NULL THEN RAISE EXCEPTION 'methodology_not_found'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(coalesce(p_languages, '{}')) l WHERE l IS NULL OR l NOT IN ('fr', 'en')) THEN
    RAISE EXCEPTION 'methodology_language_invalid';
  END IF;
  SELECT coalesce(array_agg(DISTINCT l ORDER BY l), '{}') INTO v_langs FROM unnest(coalesce(p_languages, '{}')) l;

  v_title := m.title_i18n;
  v_summary := m.summary_i18n;
  v_description := m.description_i18n;
  v_review := m.translation_review;
  FOREACH v_lang IN ARRAY v_langs LOOP
    v_t := btrim(coalesce(p_title_i18n->>v_lang, ''));
    v_s := nullif(btrim(coalesce(p_summary_i18n->>v_lang, '')), '');
    v_d := nullif(btrim(coalesce(p_description_i18n->>v_lang, '')), '');
    IF length(v_t) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'methodology_title_invalid'; END IF;
    IF length(coalesce(v_s, '')) > 600 OR length(coalesce(v_d, '')) > 20000 THEN
      RAISE EXCEPTION 'methodology_text_too_long';
    END IF;
    -- Modifier une langue qui existait déjà : l'autre sera à revoir. Une première écriture ne signale rien.
    IF v_title ? v_lang AND (v_t IS DISTINCT FROM v_title->>v_lang OR v_s IS DISTINCT FROM v_summary->>v_lang
                             OR v_d IS DISTINCT FROM v_description->>v_lang) THEN
      v_changed := true;
    END IF;
    v_title := v_title || jsonb_build_object(v_lang, v_t);
    v_summary := CASE WHEN v_s IS NULL THEN v_summary - v_lang ELSE v_summary || jsonb_build_object(v_lang, v_s) END;
    v_description := CASE WHEN v_d IS NULL THEN v_description - v_lang ELSE v_description || jsonb_build_object(v_lang, v_d) END;
    v_review := array_remove(v_review, v_lang);
  END LOOP;
  IF v_changed THEN
    FOREACH v_other IN ARRAY ARRAY['fr', 'en'] LOOP
      IF v_other <> ALL (v_langs) AND NOT v_other = ANY (v_review)
         AND (v_title ? v_other OR v_summary ? v_other OR v_description ? v_other) THEN
        v_review := v_review || v_other;
      END IF;
    END LOOP;
  END IF;

  -- Texte de repli, champ par champ : la langue d'origine, sinon l'autre.
  v_other := CASE m.source_language WHEN 'fr' THEN 'en' ELSE 'fr' END;
  v_base_title := coalesce(v_title->>m.source_language, v_title->>v_other);
  IF length(coalesce(v_base_title, '')) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'methodology_title_invalid'; END IF;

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
    title = v_base_title,
    summary = coalesce(v_summary->>m.source_language, v_summary->>v_other),
    description = coalesce(v_description->>m.source_language, v_description->>v_other),
    title_i18n = v_title, summary_i18n = v_summary, description_i18n = v_description, translation_review = v_review,
    cover_image_url = v_cover, license = v_license, audiences = v_audiences,
    current_version = current_version + 1, updated_at = now()
  WHERE id = p_id
  RETURNING current_version INTO v_version;

  DELETE FROM public.methodology_topics WHERE methodology_id = p_id AND topic_id <> ALL (v_topics);
  INSERT INTO public.methodology_topics (methodology_id, topic_id) SELECT p_id, t FROM unnest(v_topics) t ON CONFLICT DO NOTHING;
  DELETE FROM public.methodology_facet_values fv WHERE fv.methodology_id = p_id
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_facets) e WHERE e->>'kind' = fv.kind AND e->>'code' = fv.code);
  INSERT INTO public.methodology_facet_values (methodology_id, kind, code)
    SELECT p_id, e->>'kind', e->>'code' FROM jsonb_array_elements(v_facets) e ON CONFLICT DO NOTHING;

  INSERT INTO public.methodology_versions (methodology_id, version, title, summary, description, cover_image_url, license,
    audiences, topic_ids, facets, note, edited_by, language, source_language, title_i18n, summary_i18n, description_i18n,
    translation_review)
  SELECT p_id, v_version, mm.title, mm.summary, mm.description, v_cover, v_license, v_audiences, v_topics, v_facets,
    nullif(left(btrim(coalesce(p_note, '')), 300), ''), p_user,
    CASE cardinality(v_langs) WHEN 2 THEN 'both' WHEN 1 THEN v_langs[1] END,
    mm.source_language, v_title, v_summary, v_description, v_review
  FROM public.methodologies mm WHERE mm.id = p_id;
  RETURN v_version;
END $$;
REVOKE ALL ON FUNCTION public.methodology_apply_card_i18n(uuid, uuid, text[], jsonb, jsonb, jsonb, text, text, text[], uuid[], jsonb, text)
  FROM PUBLIC, anon, authenticated;

-- L'ancienne porte interne (une seule langue de texte) écrit désormais dans la langue d'origine de la fiche :
-- convert_methodology_quests l'appelle encore, inchangée.
CREATE OR REPLACE FUNCTION public.methodology_apply_card(
  p_id uuid, p_user uuid, p_title text, p_summary text, p_description text, p_cover_image_url text, p_license text,
  p_audiences text[], p_topic_ids uuid[], p_facets jsonb, p_note text)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_lang text;
BEGIN
  SELECT source_language INTO v_lang FROM public.methodologies WHERE id = p_id;
  IF v_lang IS NULL THEN RAISE EXCEPTION 'methodology_not_found'; END IF;
  RETURN public.methodology_apply_card_i18n(p_id, p_user, ARRAY[v_lang], jsonb_build_object(v_lang, p_title),
    jsonb_build_object(v_lang, p_summary), jsonb_build_object(v_lang, p_description), p_cover_image_url, p_license,
    p_audiences, p_topic_ids, p_facets, p_note);
END $$;
REVOKE ALL ON FUNCTION public.methodology_apply_card(uuid, uuid, text, text, text, text, text, text[], uuid[], jsonb, text)
  FROM PUBLIC, anon, authenticated;

-- ─── 3. Créer, modifier, décliner : dans la langue de l'interface ──────────────────────────────────────────────────
-- Les signatures changent (p_language en plus) : les anciennes sont retirées, sinon PostgREST ne saurait laquelle appeler.
DROP FUNCTION IF EXISTS public.create_methodology(text, text, text, text, text, uuid[], jsonb, text[], uuid, uuid, uuid[], text);
DROP FUNCTION IF EXISTS public.update_methodology(uuid, integer, text, text, text, text, text, uuid[], jsonb, text[], text);
DROP FUNCTION IF EXISTS public.create_variant(uuid, text, text);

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

-- Comme avant ; le texte s'écrit dans p_language (la langue de l'interface ; défaut : la langue d'origine de la fiche).
-- Une langue que la fiche n'a pas encore, laissée vide (titre, résumé et description), n'est pas écrite : on peut changer
-- les facettes ou l'image sans traduire. Rend le nouveau numéro de version.
CREATE OR REPLACE FUNCTION public.update_methodology(
  p_methodology_id uuid, p_expected_version integer, p_title text, p_summary text DEFAULT NULL,
  p_description text DEFAULT NULL, p_cover_image_url text DEFAULT NULL, p_license text DEFAULT NULL,
  p_topic_ids uuid[] DEFAULT '{}', p_facets jsonb DEFAULT '[]'::jsonb, p_audiences text[] DEFAULT '{}',
  p_note text DEFAULT NULL, p_language text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  m record;
  v_license text;
  v_lang text;
  v_langs text[];
BEGIN
  IF NOT public.can_edit_methodology(p_methodology_id, v_uid) THEN
    RAISE EXCEPTION 'methodology_forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO m FROM public.methodologies WHERE id = p_methodology_id FOR UPDATE;
  IF p_expected_version IS NOT NULL AND p_expected_version <> m.current_version THEN
    RAISE EXCEPTION 'methodology_version_conflict';
  END IF;
  v_lang := coalesce(p_language, m.source_language);
  IF v_lang NOT IN ('fr', 'en') THEN RAISE EXCEPTION 'methodology_language_invalid'; END IF;
  v_license := coalesce(nullif(btrim(coalesce(p_license, '')), ''), m.license);
  IF (m.parent_id IS NOT NULL OR m.detached_from_id IS NOT NULL) AND v_license <> m.license THEN
    RAISE EXCEPTION 'methodology_license_locked';
  END IF;
  v_langs := CASE
    WHEN NOT (m.title_i18n ? v_lang) AND btrim(coalesce(p_title, '')) = '' AND btrim(coalesce(p_summary, '')) = ''
         AND btrim(coalesce(p_description, '')) = '' THEN '{}'::text[]
    ELSE ARRAY[v_lang] END;
  RETURN public.methodology_apply_card_i18n(p_methodology_id, v_uid, v_langs, jsonb_build_object(v_lang, p_title),
    jsonb_build_object(v_lang, p_summary), jsonb_build_object(v_lang, p_description), p_cover_image_url,
    v_license, p_audiences, p_topic_ids, p_facets, p_note);
END $$;
REVOKE ALL ON FUNCTION public.update_methodology(uuid, integer, text, text, text, text, text, uuid[], jsonb, text[], text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_methodology(uuid, integer, text, text, text, text, text, uuid[], jsonb, text[], text, text)
  TO authenticated;

-- Variante : reprend les textes de l'original dans ses deux langues et sa langue d'origine ; son titre (et son résumé
-- s'il est donné) s'écrit dans p_language (défaut : la langue d'origine de l'original), et remplace celui de l'autre
-- langue, qui était le titre de l'original. Rend {id, slug}.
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

-- ─── 4. Import des fiches en deux langues (postgres de Lovable ou clé service seulement) ──────────────────────────
-- Sur le modèle de methodology_apply_card : aucun droit lu ici, c'est l'appelant (serveur) qui décide ; p_user est la
-- personne au nom de qui la fiche est écrite (edited_by, created_by, et gardien·ne à la création ; sans notification).
-- p_title_i18n porte les langues écrites ({"en": …, "fr": …}, la langue d'origine au moins) ; un résumé ou une
-- description ne s'écrit que dans une langue qui a un titre. Les deux langues écrites ensemble ne sont à revoir ni
-- l'une ni l'autre ; une langue omise lors d'une mise à jour suit la règle de l'autre langue.
-- p_methodology_id vide : création (adresse tirée du titre d'origine, éditrice facultative) ; sinon nouvelle version de
-- cette fiche (l'éditrice ne change pas ; la licence d'une variante non plus). Rend {id, slug, version, created}.
-- Erreurs : methodology_unknown_user, methodology_language_invalid, methodology_not_found, methodology_one_publisher,
-- methodology_license_locked, et celles de methodology_apply_card.
CREATE OR REPLACE FUNCTION public.import_methodology_card(
  p_user uuid, p_source_language text, p_title_i18n jsonb, p_summary_i18n jsonb DEFAULT '{}'::jsonb,
  p_description_i18n jsonb DEFAULT '{}'::jsonb, p_methodology_id uuid DEFAULT NULL, p_cover_image_url text DEFAULT NULL,
  p_license text DEFAULT 'CC BY-SA 4.0', p_audiences text[] DEFAULT '{}', p_topic_ids uuid[] DEFAULT '{}',
  p_facets jsonb DEFAULT '[]'::jsonb, p_publisher_guild_id uuid DEFAULT NULL, p_publisher_company_id uuid DEFAULT NULL,
  p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_langs text[];
  v_id uuid := p_methodology_id;
  v_slug text;
  v_version integer;
  m record;
BEGIN
  IF p_user IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user) THEN
    RAISE EXCEPTION 'methodology_unknown_user';
  END IF;
  IF p_source_language IS NULL OR p_source_language NOT IN ('fr', 'en')
     OR jsonb_typeof(coalesce(p_title_i18n, 'null'::jsonb)) <> 'object'
     OR jsonb_typeof(coalesce(p_summary_i18n, '{}'::jsonb)) <> 'object'
     OR jsonb_typeof(coalesce(p_description_i18n, '{}'::jsonb)) <> 'object' THEN
    RAISE EXCEPTION 'methodology_language_invalid';
  END IF;
  SELECT coalesce(array_agg(k ORDER BY k), '{}') INTO v_langs
  FROM jsonb_object_keys(p_title_i18n) k WHERE btrim(coalesce(p_title_i18n->>k, '')) <> '';
  IF NOT p_source_language = ANY (v_langs) OR NOT v_langs <@ ARRAY['fr', 'en']
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(coalesce(p_summary_i18n, '{}'::jsonb)) k
                WHERE NOT k = ANY (v_langs) AND btrim(coalesce(p_summary_i18n->>k, '')) <> '')
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(coalesce(p_description_i18n, '{}'::jsonb)) k
                WHERE NOT k = ANY (v_langs) AND btrim(coalesce(p_description_i18n->>k, '')) <> '') THEN
    RAISE EXCEPTION 'methodology_language_invalid';
  END IF;

  IF v_id IS NULL THEN
    IF p_publisher_guild_id IS NOT NULL AND p_publisher_company_id IS NOT NULL THEN
      RAISE EXCEPTION 'methodology_one_publisher';
    END IF;
    IF length(btrim(p_title_i18n->>p_source_language)) NOT BETWEEN 2 AND 200 THEN
      RAISE EXCEPTION 'methodology_title_invalid';
    END IF;
    v_slug := public.methodology_unique_slug(p_title_i18n->>p_source_language);
    INSERT INTO public.methodologies (slug, title, source_language, publisher_guild_id, publisher_company_id, created_by)
    VALUES (v_slug, btrim(p_title_i18n->>p_source_language), p_source_language, p_publisher_guild_id,
      p_publisher_company_id, p_user)
    RETURNING id INTO v_id;
  ELSE
    SELECT * INTO m FROM public.methodologies WHERE id = v_id AND NOT is_deleted FOR UPDATE;
    IF m.id IS NULL THEN RAISE EXCEPTION 'methodology_not_found'; END IF;
    IF (m.parent_id IS NOT NULL OR m.detached_from_id IS NOT NULL)
       AND coalesce(nullif(btrim(coalesce(p_license, '')), ''), m.license) <> m.license THEN
      RAISE EXCEPTION 'methodology_license_locked';
    END IF;
    v_slug := m.slug;
    UPDATE public.methodologies SET source_language = p_source_language WHERE id = v_id;
  END IF;

  v_version := public.methodology_apply_card_i18n(v_id, p_user, v_langs, p_title_i18n, coalesce(p_summary_i18n, '{}'::jsonb),
    coalesce(p_description_i18n, '{}'::jsonb), p_cover_image_url, p_license, p_audiences, p_topic_ids, p_facets, p_note);
  IF p_methodology_id IS NULL THEN
    PERFORM public.methodology_add_steward(v_id, p_user, p_user);
  END IF;
  RETURN jsonb_build_object('id', v_id, 'slug', v_slug, 'version', v_version, 'created', p_methodology_id IS NULL);
END $$;
REVOKE ALL ON FUNCTION public.import_methodology_card(uuid, text, jsonb, jsonb, jsonb, uuid, text, text, text[], uuid[], jsonb, uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_methodology_card(uuid, text, jsonb, jsonb, jsonb, uuid, text, text, text[], uuid[], jsonb, uuid, uuid, text)
  TO service_role;

NOTIFY pgrst, 'reload schema';
