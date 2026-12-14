-- Méthodologies, lot 1 (décisions de PA, 2026-12-14) : une entité à part entière, avec sa fiche versionnée, ses documents
-- (publics, CC BY-SA), ses variantes, ses gardien·nes (stewards), ses praticien·nes (« pratique » déclarée par la personne,
-- « reconnu·e » attesté·e par un·e gardien·ne) et les structures qui déclarent l'utiliser.
-- Tout se lit sans compte (méthodologie non supprimée) ; rien ne s'écrit directement : chaque écriture passe par une
-- fonction SECURITY DEFINER qui lit auth.uid(). Les forums (Animateurs, Questions) et les séances payantes viennent au lot 2,
-- l'import d'agora2030 au lot 3 (dossier relu, puis create_methodology).
-- Retour arrière : supabase/rollbacks/20270117230000_methodologies.sql

-- ─── 1. Taxonomie climat (remplaçable par la grille de PA) ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.methodology_facets (
  kind text NOT NULL CHECK (kind IN ('hazard', 'scale', 'duration')),
  code text NOT NULL CHECK (code ~ '^[a-z0-9_]{1,40}$'),
  label_i18n jsonb NOT NULL CHECK (jsonb_typeof(label_i18n) = 'object' AND label_i18n ? 'fr'),
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (kind, code)
);
ALTER TABLE public.methodology_facets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Methodology facets are readable" ON public.methodology_facets;
CREATE POLICY "Methodology facets are readable" ON public.methodology_facets FOR SELECT USING (true);

INSERT INTO public.methodology_facets (kind, code, label_i18n, sort_order) VALUES
  ('hazard', 'inondation', '{"fr": "Inondation", "en": "Flooding"}', 10),
  ('hazard', 'secheresse', '{"fr": "Sécheresse", "en": "Drought"}', 20),
  ('hazard', 'canicule', '{"fr": "Canicule", "en": "Heatwave"}', 30),
  ('hazard', 'feux', '{"fr": "Feux de forêt", "en": "Wildfires"}', 40),
  ('hazard', 'tempetes', '{"fr": "Tempêtes", "en": "Storms"}', 50),
  ('hazard', 'submersion', '{"fr": "Submersion marine", "en": "Coastal flooding"}', 60),
  ('hazard', 'erosion', '{"fr": "Érosion", "en": "Erosion"}', 70),
  ('hazard', 'biodiversite', '{"fr": "Perte de biodiversité", "en": "Biodiversity loss"}', 80),
  ('hazard', 'eau', '{"fr": "Ressource en eau", "en": "Water resources"}', 90),
  ('hazard', 'alimentation', '{"fr": "Sécurité alimentaire", "en": "Food security"}', 100),
  ('hazard', 'energie', '{"fr": "Énergie", "en": "Energy"}', 110),
  ('hazard', 'sante', '{"fr": "Santé", "en": "Health"}', 120),
  ('scale', 'individu', '{"fr": "Individu", "en": "Individual"}', 10),
  ('scale', 'collectif', '{"fr": "Collectif", "en": "Group"}', 20),
  ('scale', 'quartier_commune', '{"fr": "Quartier, commune", "en": "Neighbourhood, municipality"}', 30),
  ('scale', 'territoire', '{"fr": "Territoire", "en": "Territory"}', 40),
  ('scale', 'region_plus', '{"fr": "Région et au-delà", "en": "Region and beyond"}', 50),
  ('duration', 'minutes', '{"fr": "Quelques minutes", "en": "A few minutes"}', 10),
  ('duration', 'heures', '{"fr": "Quelques heures", "en": "A few hours"}', 20),
  ('duration', 'journee', '{"fr": "Une journée", "en": "One day"}', 30),
  ('duration', 'jours', '{"fr": "Plusieurs jours", "en": "Several days"}', 40),
  ('duration', 'semaines', '{"fr": "Plusieurs semaines", "en": "Several weeks"}', 50),
  ('duration', 'mois', '{"fr": "Plusieurs mois", "en": "Several months"}', 60)
ON CONFLICT (kind, code) DO NOTHING;

-- ─── 2. Méthodologies et leur historique ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.methodologies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 90),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 200),
  summary text CHECK (summary IS NULL OR length(summary) <= 600),
  description text CHECK (description IS NULL OR length(description) <= 20000),
  cover_image_url text,
  license text NOT NULL DEFAULT 'CC BY-SA 4.0' CHECK (length(btrim(license)) BETWEEN 2 AND 80),
  -- Public visé : liste libre (PA), versionnée avec la fiche.
  audiences text[] NOT NULL DEFAULT '{}',
  -- Variante : fille de l'original tant qu'elle n'est pas détachée ; une fois détachée, detached_from_id garde la filiation.
  parent_id uuid REFERENCES public.methodologies(id) ON DELETE SET NULL,
  detached_from_id uuid REFERENCES public.methodologies(id) ON DELETE SET NULL,
  -- Quête « Méthodologie » d'où elle vient (convert_methodology_quests) : une seule conversion par quête.
  source_quest_id uuid UNIQUE REFERENCES public.quests(id) ON DELETE SET NULL,
  publisher_guild_id uuid REFERENCES public.guilds(id) ON DELETE SET NULL,
  publisher_company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  current_version integer NOT NULL DEFAULT 0 CHECK (current_version >= 0),
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT methodology_one_publisher CHECK (publisher_guild_id IS NULL OR publisher_company_id IS NULL),
  CONSTRAINT methodology_not_own_parent CHECK (parent_id IS DISTINCT FROM id AND detached_from_id IS DISTINCT FROM id)
);
CREATE INDEX IF NOT EXISTS methodologies_parent_idx ON public.methodologies (parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS methodologies_publisher_guild_idx ON public.methodologies (publisher_guild_id) WHERE publisher_guild_id IS NOT NULL;

-- Une ligne par modification de la fiche : jamais réécrite (déclencheur ci-dessous).
CREATE TABLE IF NOT EXISTS public.methodology_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  methodology_id uuid NOT NULL REFERENCES public.methodologies(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version >= 1),
  title text NOT NULL,
  summary text,
  description text,
  cover_image_url text,
  license text NOT NULL,
  audiences text[] NOT NULL DEFAULT '{}',
  topic_ids uuid[] NOT NULL DEFAULT '{}',
  facets jsonb NOT NULL DEFAULT '[]'::jsonb,
  note text CHECK (note IS NULL OR length(note) <= 300),
  edited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (methodology_id, version)
);

CREATE OR REPLACE FUNCTION public.methodology_versions_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'methodology_versions are append-only' USING ERRCODE = '42501';
END $$;
DROP TRIGGER IF EXISTS methodology_versions_append_only ON public.methodology_versions;
CREATE TRIGGER methodology_versions_append_only BEFORE UPDATE ON public.methodology_versions
  FOR EACH ROW EXECUTE FUNCTION public.methodology_versions_append_only();

CREATE TABLE IF NOT EXISTS public.methodology_topics (
  methodology_id uuid NOT NULL REFERENCES public.methodologies(id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  PRIMARY KEY (methodology_id, topic_id)
);
CREATE INDEX IF NOT EXISTS methodology_topics_topic_idx ON public.methodology_topics (topic_id);

CREATE TABLE IF NOT EXISTS public.methodology_facet_values (
  methodology_id uuid NOT NULL REFERENCES public.methodologies(id) ON DELETE CASCADE,
  kind text NOT NULL,
  code text NOT NULL,
  PRIMARY KEY (methodology_id, kind, code),
  FOREIGN KEY (kind, code) REFERENCES public.methodology_facets(kind, code) ON UPDATE CASCADE ON DELETE CASCADE
);

-- Documents publics : un fichier du compartiment methodology-documents (chemin « <id de la méthodologie>/… »), ou un lien
-- externe avec une copie minimale lue par scrape-entity (titre, court extrait, adresse source).
CREATE TABLE IF NOT EXISTS public.methodology_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  methodology_id uuid NOT NULL REFERENCES public.methodologies(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('file', 'link')),
  storage_path text,
  url text CHECK (url IS NULL OR url ~* '^https?://'),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  excerpt text CHECK (excerpt IS NULL OR length(excerpt) <= 600),
  license text NOT NULL DEFAULT 'CC BY-SA 4.0' CHECK (length(btrim(license)) BETWEEN 2 AND 80),
  added_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT methodology_document_source CHECK (
    (kind = 'file' AND storage_path IS NOT NULL) OR (kind = 'link' AND url IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS methodology_documents_methodology_idx ON public.methodology_documents (methodology_id);

CREATE TABLE IF NOT EXISTS public.methodology_stewards (
  methodology_id uuid NOT NULL REFERENCES public.methodologies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  added_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (methodology_id, user_id)
);
CREATE INDEX IF NOT EXISTS methodology_stewards_user_idx ON public.methodology_stewards (user_id);

-- « declared » : la personne dit pratiquer ; « recognised » : un·e gardien·ne l'atteste (seule réservable, lot 2).
-- show_on_entities : la personne accepte que ses structures l'affichent (non par défaut).
-- service_id : le service « Séance : X » du lot 2, sur le modèle de ensure_capability_service (même commission).
CREATE TABLE IF NOT EXISTS public.methodology_practitioners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  methodology_id uuid NOT NULL REFERENCES public.methodologies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'declared' CHECK (status IN ('declared', 'recognised')),
  note text CHECK (note IS NULL OR length(note) <= 500),
  recognised_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recognised_at timestamptz,
  show_on_entities boolean NOT NULL DEFAULT false,
  service_id uuid REFERENCES public.services(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (methodology_id, user_id),
  CONSTRAINT methodology_recognition_complete CHECK (
    (status = 'recognised') = (recognised_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS methodology_practitioners_user_idx ON public.methodology_practitioners (user_id);

CREATE TABLE IF NOT EXISTS public.methodology_entity_uses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  methodology_id uuid NOT NULL REFERENCES public.methodologies(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('GUILD', 'COMPANY')),
  entity_id uuid NOT NULL,
  note text CHECK (note IS NULL OR length(note) <= 300),
  declared_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (methodology_id, entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS methodology_entity_uses_entity_idx ON public.methodology_entity_uses (entity_type, entity_id);

-- ─── 3. Lecture publique, aucune écriture directe ──────────────────────────────────────────────────────────────────
ALTER TABLE public.methodologies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.methodology_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.methodology_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.methodology_facet_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.methodology_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.methodology_stewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.methodology_practitioners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.methodology_entity_uses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Methodologies are readable" ON public.methodologies;
CREATE POLICY "Methodologies are readable" ON public.methodologies FOR SELECT
  USING (NOT is_deleted OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin'));

-- Les tables filles se lisent quand la méthodologie se lit (la règle ci-dessus s'applique dans la sous-requête).
DROP POLICY IF EXISTS "Methodology versions are readable" ON public.methodology_versions;
CREATE POLICY "Methodology versions are readable" ON public.methodology_versions FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.methodologies m WHERE m.id = methodology_id));
DROP POLICY IF EXISTS "Methodology topics are readable" ON public.methodology_topics;
CREATE POLICY "Methodology topics are readable" ON public.methodology_topics FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.methodologies m WHERE m.id = methodology_id));
DROP POLICY IF EXISTS "Methodology facet values are readable" ON public.methodology_facet_values;
CREATE POLICY "Methodology facet values are readable" ON public.methodology_facet_values FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.methodologies m WHERE m.id = methodology_id));
DROP POLICY IF EXISTS "Methodology documents are readable" ON public.methodology_documents;
CREATE POLICY "Methodology documents are readable" ON public.methodology_documents FOR SELECT
  USING (NOT is_deleted AND EXISTS (SELECT 1 FROM public.methodologies m WHERE m.id = methodology_id));
DROP POLICY IF EXISTS "Methodology stewards are readable" ON public.methodology_stewards;
CREATE POLICY "Methodology stewards are readable" ON public.methodology_stewards FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.methodologies m WHERE m.id = methodology_id));
DROP POLICY IF EXISTS "Methodology practitioners are readable" ON public.methodology_practitioners;
CREATE POLICY "Methodology practitioners are readable" ON public.methodology_practitioners FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.methodologies m WHERE m.id = methodology_id));
DROP POLICY IF EXISTS "Methodology entity uses are readable" ON public.methodology_entity_uses;
CREATE POLICY "Methodology entity uses are readable" ON public.methodology_entity_uses FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.methodologies m WHERE m.id = methodology_id));

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.methodology_facets, public.methodologies, public.methodology_versions,
  public.methodology_topics, public.methodology_facet_values, public.methodology_documents, public.methodology_stewards,
  public.methodology_practitioners, public.methodology_entity_uses FROM anon, authenticated;
GRANT SELECT ON public.methodology_facets, public.methodologies, public.methodology_versions, public.methodology_topics,
  public.methodology_facet_values, public.methodology_documents, public.methodology_stewards,
  public.methodology_practitioners, public.methodology_entity_uses TO anon, authenticated;

-- ─── 4. Droits ─────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.methodology_is_platform_admin(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_user IS NOT NULL AND (public.has_role(p_user, 'admin') OR public.has_role(p_user, 'superadmin'))
$$;
REVOKE ALL ON FUNCTION public.methodology_is_platform_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.methodology_is_platform_admin(uuid) TO authenticated, service_role;

-- Modifier la fiche et ses documents : ses gardien·nes ; pour une variante (attachée ou détachée), aussi sa créatrice
-- ou son créateur ; les admins de la plateforme (modération).
CREATE OR REPLACE FUNCTION public.can_edit_methodology(p_methodology_id uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_user IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.methodologies m
    WHERE m.id = p_methodology_id AND NOT m.is_deleted
      AND (EXISTS (SELECT 1 FROM public.methodology_stewards s WHERE s.methodology_id = m.id AND s.user_id = p_user)
           OR (m.created_by = p_user AND (m.parent_id IS NOT NULL OR m.detached_from_id IS NOT NULL))
           OR public.methodology_is_platform_admin(p_user)))
$$;
REVOKE ALL ON FUNCTION public.can_edit_methodology(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_methodology(uuid, uuid) TO authenticated, service_role;

-- Nommer ou retirer des gardien·nes : qui peut modifier la fiche, et les admins de la structure qui la publie.
CREATE OR REPLACE FUNCTION public.can_manage_methodology_stewards(p_methodology_id uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.can_edit_methodology(p_methodology_id, p_user) OR EXISTS (
    SELECT 1 FROM public.methodologies m
    WHERE m.id = p_methodology_id AND NOT m.is_deleted
      AND ((m.publisher_guild_id IS NOT NULL AND public.is_guild_admin(m.publisher_guild_id, p_user))
        OR (m.publisher_company_id IS NOT NULL AND public.is_company_admin(m.publisher_company_id, p_user))))
$$;
REVOKE ALL ON FUNCTION public.can_manage_methodology_stewards(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_methodology_stewards(uuid, uuid) TO authenticated, service_role;

-- ─── 5. Fiche : adresse, contenu, version ──────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.methodology_slugify(p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(nullif(btrim(left(regexp_replace(
    translate(lower(coalesce(p, '')), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæ', 'aaaaaaceeeeiiiinooooouuuuyyoa'),
    '[^a-z0-9]+', '-', 'g'), 80), '-'), ''), 'methodologie')
$$;

CREATE OR REPLACE FUNCTION public.methodology_unique_slug(p_title text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_base text := public.methodology_slugify(p_title);
  v_slug text := v_base;
  v_n integer := 1;
BEGIN
  WHILE EXISTS (SELECT 1 FROM public.methodologies WHERE slug = v_slug) LOOP
    v_n := v_n + 1;
    v_slug := btrim(left(v_base, 80), '-') || '-' || v_n;
  END LOOP;
  RETURN v_slug;
END $$;
REVOKE ALL ON FUNCTION public.methodology_unique_slug(text) FROM PUBLIC, anon, authenticated;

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

CREATE OR REPLACE FUNCTION public.methodology_actor_name(p_user uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT nullif(btrim(p.name), '') FROM public.profiles p WHERE p.user_id = p_user), 'Quelqu''un')
$$;
REVOKE ALL ON FUNCTION public.methodology_actor_name(uuid) FROM PUBLIC, anon, authenticated;

-- Nomme une ou un gardien·ne et la ou le prévient (sauf soi-même). Interne.
CREATE OR REPLACE FUNCTION public.methodology_add_steward(p_methodology_id uuid, p_user uuid, p_by uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  m record;
  v_added integer;
BEGIN
  INSERT INTO public.methodology_stewards (methodology_id, user_id, added_by) VALUES (p_methodology_id, p_user, p_by)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_added = ROW_COUNT;
  IF v_added = 0 THEN RETURN false; END IF;
  IF p_by IS NOT NULL AND p_by <> p_user THEN
    SELECT id, slug, title INTO m FROM public.methodologies WHERE id = p_methodology_id;
    PERFORM public.notification_write(p_by, p_user, 'METHODOLOGY_STEWARD_ADDED', 'methodologyStewardAdded',
      jsonb_build_object('actor', public.methodology_actor_name(p_by), 'methodology', m.title),
      'METHODOLOGY', m.id::text, '/methodologies/' || m.slug, jsonb_build_object('sourceId', m.id));
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.methodology_add_steward(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ─── 6. Créer, modifier, décliner ──────────────────────────────────────────────────────────────────────────────────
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

-- Détacher une variante en méthodologie à part : sa créatrice ou son créateur seulement. La filiation reste affichée.
CREATE OR REPLACE FUNCTION public.detach_variant(p_methodology_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_done integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  UPDATE public.methodologies SET detached_from_id = parent_id, parent_id = NULL, updated_at = now()
  WHERE id = p_methodology_id AND parent_id IS NOT NULL AND created_by = v_uid AND NOT is_deleted;
  GET DIAGNOSTICS v_done = ROW_COUNT;
  IF v_done = 0 THEN RAISE EXCEPTION 'methodology_forbidden' USING ERRCODE = '42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.detach_variant(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.detach_variant(uuid) TO authenticated;

-- Retirer (ou restaurer) une méthodologie : jamais effacée. Les admins de la plateforme ; la créatrice ou le créateur
-- d'une variante encore attachée peut la retirer, pas la restaurer.
CREATE OR REPLACE FUNCTION public.set_methodology_deleted(p_methodology_id uuid, p_deleted boolean)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_done integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  UPDATE public.methodologies m SET is_deleted = coalesce(p_deleted, true), updated_at = now()
  WHERE m.id = p_methodology_id AND (public.methodology_is_platform_admin(v_uid)
    OR (coalesce(p_deleted, true) AND m.parent_id IS NOT NULL AND m.created_by = v_uid));
  GET DIAGNOSTICS v_done = ROW_COUNT;
  IF v_done = 0 THEN RAISE EXCEPTION 'methodology_forbidden' USING ERRCODE = '42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_methodology_deleted(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_methodology_deleted(uuid, boolean) TO authenticated;

-- ─── 7. Gardien·nes ────────────────────────────────────────────────────────────────────────────────────────────────
-- Jamais moins d'une ou un gardien·ne. Erreurs : methodology_forbidden, methodology_last_steward, methodology_unknown_user.
CREATE OR REPLACE FUNCTION public.set_methodology_steward(p_methodology_id uuid, p_user_id uuid, p_add boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF NOT public.can_manage_methodology_stewards(p_methodology_id, v_uid) THEN
    RAISE EXCEPTION 'methodology_forbidden' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.methodologies WHERE id = p_methodology_id FOR UPDATE;
  IF coalesce(p_add, true) THEN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id) THEN RAISE EXCEPTION 'methodology_unknown_user'; END IF;
    PERFORM public.methodology_add_steward(p_methodology_id, p_user_id, v_uid);
  ELSE
    IF EXISTS (SELECT 1 FROM public.methodology_stewards WHERE methodology_id = p_methodology_id AND user_id = p_user_id)
       AND (SELECT count(*) FROM public.methodology_stewards WHERE methodology_id = p_methodology_id) <= 1 THEN
      RAISE EXCEPTION 'methodology_last_steward';
    END IF;
    DELETE FROM public.methodology_stewards WHERE methodology_id = p_methodology_id AND user_id = p_user_id;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_methodology_steward(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_methodology_steward(uuid, uuid, boolean) TO authenticated;

-- ─── 8. Praticien·nes ──────────────────────────────────────────────────────────────────────────────────────────────
-- La personne déclare pratiquer (ou met à jour sa note) ; ses gardien·nes sont prévenu·es à la première déclaration.
CREATE OR REPLACE FUNCTION public.declare_practice(p_methodology_id uuid, p_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  m record;
  v_id uuid;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  v_actor text;
  r record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT id, slug, title INTO m FROM public.methodologies WHERE id = p_methodology_id AND NOT is_deleted;
  IF m.id IS NULL THEN RAISE EXCEPTION 'methodology_not_found'; END IF;
  SELECT id INTO v_id FROM public.methodology_practitioners WHERE methodology_id = m.id AND user_id = v_uid;
  IF v_id IS NOT NULL THEN
    UPDATE public.methodology_practitioners SET note = v_note, updated_at = now() WHERE id = v_id;
    RETURN v_id;
  END IF;
  INSERT INTO public.methodology_practitioners (methodology_id, user_id, note) VALUES (m.id, v_uid, v_note)
  RETURNING id INTO v_id;
  v_actor := public.methodology_actor_name(v_uid);
  FOR r IN SELECT user_id FROM public.methodology_stewards WHERE methodology_id = m.id AND user_id <> v_uid LOOP
    PERFORM public.notification_write(v_uid, r.user_id, 'METHODOLOGY_PRACTICE_DECLARED', 'methodologyPracticeDeclared',
      jsonb_build_object('actor', v_actor, 'methodology', m.title),
      'METHODOLOGY', m.id::text, '/methodologies/' || m.slug || '#praticiens', jsonb_build_object('sourceId', v_id));
  END LOOP;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.declare_practice(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.declare_practice(uuid, text) TO authenticated;

-- La personne retire sa pratique (et la reconnaissance qui allait avec).
CREATE OR REPLACE FUNCTION public.withdraw_practice(p_methodology_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.methodology_practitioners WHERE methodology_id = p_methodology_id AND user_id = auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.withdraw_practice(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.withdraw_practice(uuid) TO authenticated;

-- Une ou un gardien·ne atteste (ou retire l'attestation de) la pratique déclarée de quelqu'un d'autre ; jamais la sienne.
-- Erreurs : methodology_forbidden, methodology_self_recognition, methodology_not_declared.
CREATE OR REPLACE FUNCTION public.recognise_practitioner(p_methodology_id uuid, p_user_id uuid, p_recognised boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  m record;
  pr record;
BEGIN
  SELECT id, slug, title INTO m FROM public.methodologies WHERE id = p_methodology_id AND NOT is_deleted;
  IF v_uid IS NULL OR m.id IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.methodology_stewards WHERE methodology_id = m.id AND user_id = v_uid) THEN
    RAISE EXCEPTION 'methodology_forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_user_id = v_uid THEN RAISE EXCEPTION 'methodology_self_recognition' USING ERRCODE = '42501'; END IF;
  SELECT * INTO pr FROM public.methodology_practitioners WHERE methodology_id = m.id AND user_id = p_user_id FOR UPDATE;
  IF pr.id IS NULL THEN RAISE EXCEPTION 'methodology_not_declared'; END IF;
  IF coalesce(p_recognised, true) THEN
    IF pr.status = 'recognised' THEN RETURN; END IF;
    UPDATE public.methodology_practitioners
      SET status = 'recognised', recognised_by = v_uid, recognised_at = now(), updated_at = now() WHERE id = pr.id;
    PERFORM public.notification_write(v_uid, p_user_id, 'METHODOLOGY_PRACTICE_RECOGNISED', 'methodologyPracticeRecognised',
      jsonb_build_object('actor', public.methodology_actor_name(v_uid), 'methodology', m.title),
      'METHODOLOGY', m.id::text, '/methodologies/' || m.slug, jsonb_build_object('sourceId', pr.id));
  ELSE
    UPDATE public.methodology_practitioners
      SET status = 'declared', recognised_by = NULL, recognised_at = NULL, updated_at = now() WHERE id = pr.id;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.recognise_practitioner(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recognise_practitioner(uuid, uuid, boolean) TO authenticated;

-- « Afficher sur les pages de mes structures » : la personne seule.
CREATE OR REPLACE FUNCTION public.set_practice_visibility(p_methodology_id uuid, p_show boolean)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_done integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  UPDATE public.methodology_practitioners SET show_on_entities = coalesce(p_show, false), updated_at = now()
  WHERE methodology_id = p_methodology_id AND user_id = auth.uid();
  GET DIAGNOSTICS v_done = ROW_COUNT;
  IF v_done = 0 THEN RAISE EXCEPTION 'methodology_not_declared'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_practice_visibility(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_practice_visibility(uuid, boolean) TO authenticated;

-- ─── 9. Structures qui l'utilisent ─────────────────────────────────────────────────────────────────────────────────
-- « Nous utilisons X » : les admins de la guilde (un lieu est une guilde) ou de l'organisation. p_uses = false retire.
CREATE OR REPLACE FUNCTION public.declare_entity_use(
  p_methodology_id uuid, p_entity_type text, p_entity_id uuid, p_uses boolean DEFAULT true, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_type text := upper(coalesce(p_entity_type, ''));
BEGIN
  IF v_uid IS NULL OR v_type NOT IN ('GUILD', 'COMPANY')
     OR (v_type = 'GUILD' AND NOT public.is_guild_admin(p_entity_id, v_uid))
     OR (v_type = 'COMPANY' AND NOT public.is_company_admin(p_entity_id, v_uid)) THEN
    RAISE EXCEPTION 'methodology_forbidden' USING ERRCODE = '42501';
  END IF;
  IF NOT coalesce(p_uses, true) THEN
    DELETE FROM public.methodology_entity_uses
    WHERE methodology_id = p_methodology_id AND entity_type = v_type AND entity_id = p_entity_id;
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.methodologies WHERE id = p_methodology_id AND NOT is_deleted) THEN
    RAISE EXCEPTION 'methodology_not_found';
  END IF;
  INSERT INTO public.methodology_entity_uses (methodology_id, entity_type, entity_id, note, declared_by)
  VALUES (p_methodology_id, v_type, p_entity_id, nullif(left(btrim(coalesce(p_note, '')), 300), ''), v_uid)
  ON CONFLICT (methodology_id, entity_type, entity_id) DO UPDATE SET note = EXCLUDED.note;
END $$;
REVOKE ALL ON FUNCTION public.declare_entity_use(uuid, text, uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.declare_entity_use(uuid, text, uuid, boolean, text) TO authenticated;

-- Méthodologies pratiquées par les membres d'une structure, seulement quand la personne l'a accepté (show_on_entities).
-- Une guilde sur invitation ne montre rien à qui n'en est pas membre (guild_members reste fermé aux visiteurs).
CREATE OR REPLACE FUNCTION public.entity_member_methodologies(p_entity_type text, p_entity_id uuid)
RETURNS TABLE (methodology_id uuid, slug text, title text, user_id uuid, name text, avatar_url text, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH members AS (
    SELECT gm.user_id FROM public.guild_members gm
    JOIN public.guilds g ON g.id = gm.guild_id
    WHERE upper(p_entity_type) = 'GUILD' AND gm.guild_id = p_entity_id AND NOT g.is_deleted
      AND (g.join_policy::text <> 'INVITE_ONLY'
           OR EXISTS (SELECT 1 FROM public.guild_members me WHERE me.guild_id = g.id AND me.user_id = auth.uid())
           OR public.methodology_is_platform_admin(auth.uid()))
    UNION
    SELECT cm.user_id FROM public.company_members cm
    JOIN public.companies c ON c.id = cm.company_id
    WHERE upper(p_entity_type) = 'COMPANY' AND cm.company_id = p_entity_id AND NOT c.is_deleted
  )
  SELECT m.id, m.slug, m.title, pr.user_id, p.name, p.avatar_url, pr.status
  FROM members mb
  JOIN public.methodology_practitioners pr ON pr.user_id = mb.user_id AND pr.show_on_entities
  JOIN public.methodologies m ON m.id = pr.methodology_id AND NOT m.is_deleted
  LEFT JOIN public.profiles p ON p.user_id = pr.user_id
  ORDER BY m.title, (pr.status = 'recognised') DESC, p.name
  LIMIT 300
$$;
REVOKE ALL ON FUNCTION public.entity_member_methodologies(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.entity_member_methodologies(text, uuid) TO anon, authenticated, service_role;

-- ─── 10. Documents ─────────────────────────────────────────────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('methodology-documents', 'methodology-documents', false, 26214400) -- privé : liens temporaires (PA, 14/12)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Methodology documents are public" ON storage.objects;
CREATE POLICY "Methodology documents are public" ON storage.objects FOR SELECT
  USING (bucket_id = 'methodology-documents');
DROP POLICY IF EXISTS "Methodology editors upload documents" ON storage.objects;
CREATE POLICY "Methodology editors upload documents" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'methodology-documents'
    AND public.can_edit_methodology(public.notification_uuid((storage.foldername(name))[1]), auth.uid()));
DROP POLICY IF EXISTS "Methodology editors remove documents" ON storage.objects;
CREATE POLICY "Methodology editors remove documents" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'methodology-documents'
    AND public.can_edit_methodology(public.notification_uuid((storage.foldername(name))[1]), auth.uid()));

-- Ajoute un document : un fichier déjà déposé sous « <id>/… », ou un lien avec sa copie minimale (scrape-entity).
-- Erreurs : methodology_forbidden, methodology_document_invalid.
CREATE OR REPLACE FUNCTION public.add_methodology_document(
  p_methodology_id uuid, p_kind text, p_title text, p_storage_path text DEFAULT NULL, p_url text DEFAULT NULL,
  p_excerpt text DEFAULT NULL, p_license text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
  v_path text := nullif(btrim(coalesce(p_storage_path, '')), '');
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
BEGIN
  IF NOT public.can_edit_methodology(p_methodology_id, v_uid) THEN
    RAISE EXCEPTION 'methodology_forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_kind NOT IN ('file', 'link') OR length(btrim(coalesce(p_title, ''))) NOT BETWEEN 1 AND 200
     OR (p_kind = 'file' AND (v_path IS NULL OR v_path NOT LIKE p_methodology_id::text || '/%' OR v_path LIKE '%..%'))
     OR (p_kind = 'link' AND (v_url IS NULL OR v_url !~* '^https?://')) THEN
    RAISE EXCEPTION 'methodology_document_invalid';
  END IF;
  INSERT INTO public.methodology_documents (methodology_id, kind, storage_path, url, title, excerpt, license, added_by)
  VALUES (p_methodology_id, p_kind, CASE WHEN p_kind = 'file' THEN v_path END, CASE WHEN p_kind = 'link' THEN v_url END,
    btrim(p_title), nullif(left(btrim(coalesce(p_excerpt, '')), 600), ''),
    coalesce(nullif(left(btrim(coalesce(p_license, '')), 80), ''), 'CC BY-SA 4.0'), v_uid)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.add_methodology_document(uuid, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_methodology_document(uuid, text, text, text, text, text, text) TO authenticated;

-- Retire un document de la fiche (la ligne reste, marquée).
CREATE OR REPLACE FUNCTION public.remove_methodology_document(p_document_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_methodology uuid;
BEGIN
  SELECT methodology_id INTO v_methodology FROM public.methodology_documents WHERE id = p_document_id;
  IF v_methodology IS NULL OR NOT public.can_edit_methodology(v_methodology, auth.uid()) THEN
    RAISE EXCEPTION 'methodology_forbidden' USING ERRCODE = '42501';
  END IF;
  UPDATE public.methodology_documents SET is_deleted = true WHERE id = p_document_id;
END $$;
REVOKE ALL ON FUNCTION public.remove_methodology_document(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_methodology_document(uuid) TO authenticated;

-- ─── 11. Conversion des quêtes « Méthodologie » (admins de la plateforme, à lancer à la main) ─────────────────────
-- Idempotente (une quête n'est convertie qu'une fois : source_quest_id). Seules les quêtes publiques deviennent des
-- méthodologies, qui se lisent sans compte : une quête réservée aux membres ou cachée est signalée, jamais publiée.
-- La quête reste en place (équipe, tâches) ; la méthodologie reprend son titre, sa description, son image, ses
-- maisons, sa guilde comme éditrice, et ses responsables (créateur et responsables de la quête) comme gardien·nes.
CREATE OR REPLACE FUNCTION public.convert_methodology_quests()
RETURNS TABLE (quest_id uuid, methodology_id uuid, result text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  q record;
  v_id uuid;
  v_slug text;
  v_mode text;
  v_topics uuid[];
  v_steward uuid;
BEGIN
  IF NOT public.methodology_is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Only platform admins convert methodology quests' USING ERRCODE = '42501';
  END IF;
  FOR q IN
    SELECT * FROM public.quests
    WHERE quest_nature = 'METHODOLOGY' AND NOT coalesce(is_deleted, false) AND NOT coalesce(is_draft, false)
    ORDER BY created_at
  LOOP
    SELECT m.id INTO v_id FROM public.methodologies m WHERE m.source_quest_id = q.id;
    IF v_id IS NOT NULL THEN
      quest_id := q.id; methodology_id := v_id; result := 'already_converted'; RETURN NEXT; CONTINUE;
    END IF;
    v_mode := public.quest_effective_access(q.id)->>'mode';
    IF v_mode IS DISTINCT FROM 'public' THEN
      quest_id := q.id; methodology_id := NULL; result := 'skipped_not_public'; RETURN NEXT; CONTINUE;
    END IF;
    IF length(btrim(coalesce(q.title, ''))) < 2 THEN
      quest_id := q.id; methodology_id := NULL; result := 'skipped_no_title'; RETURN NEXT; CONTINUE;
    END IF;
    SELECT coalesce(array_agg(DISTINCT qt.topic_id), '{}') INTO v_topics
    FROM public.quest_topics qt JOIN public.topics tp ON tp.id = qt.topic_id AND NOT tp.is_deleted
    WHERE qt.quest_id = q.id;

    v_slug := public.methodology_unique_slug(q.title);
    INSERT INTO public.methodologies (slug, title, source_quest_id, publisher_guild_id, created_by, created_at)
    VALUES (v_slug, left(btrim(q.title), 200), q.id,
      CASE WHEN q.guild_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = q.guild_id) THEN q.guild_id END,
      CASE WHEN EXISTS (SELECT 1 FROM auth.users u WHERE u.id = q.created_by_user_id) THEN q.created_by_user_id END,
      q.created_at)
    RETURNING id INTO v_id;
    PERFORM public.methodology_apply_card(v_id, v_uid, left(btrim(q.title), 200), NULL, left(q.description, 20000),
      CASE WHEN q.cover_image_url ~* '^https?://' AND q.cover_image_url !~* 'dicebear' THEN q.cover_image_url END,
      'CC BY-SA 4.0', '{}', v_topics, '[]'::jsonb, 'Reprise de la quête « Méthodologie »');

    FOR v_steward IN
      SELECT DISTINCT s FROM (
        SELECT q.created_by_user_id AS s
        UNION SELECT p.user_id FROM public.quest_participants p
        WHERE p.quest_id = q.id AND (p.access_level::text = 'lead' OR upper(coalesce(p.role::text, '')) IN ('ADMIN', 'OWNER', 'HOST', 'CO_HOST'))
      ) x WHERE s IS NOT NULL AND EXISTS (SELECT 1 FROM public.profiles pf WHERE pf.user_id = s)
    LOOP
      -- Sans notification : c'est une reprise, pas une nomination (methodology_add_steward ne prévient pas l'auteur).
      INSERT INTO public.methodology_stewards (methodology_id, user_id, added_by) VALUES (v_id, v_steward, v_uid)
      ON CONFLICT DO NOTHING;
    END LOOP;
    quest_id := q.id; methodology_id := v_id; result := 'converted'; RETURN NEXT;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.convert_methodology_quests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.convert_methodology_quests() TO authenticated;

-- Une quête convertie quitte la liste des quêtes « Méthodologie » de Formations : sa méthodologie la remplace.
CREATE OR REPLACE FUNCTION public.methodology_quest_converted(p_quest_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.methodologies m WHERE m.source_quest_id = p_quest_id AND NOT m.is_deleted)
$$;
REVOKE ALL ON FUNCTION public.methodology_quest_converted(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.methodology_quest_converted(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.methodology_quests(p_limit integer DEFAULT 60)
RETURNS TABLE (
  id uuid, title text, description text, cover_image_url text, status text,
  guild_id uuid, guild_name text, access_mode text, created_at timestamptz
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT q.id, q.title, q.description, q.cover_image_url, q.status::text,
         q.guild_id, g.name, a.mode, q.created_at
  FROM quests q
  CROSS JOIN LATERAL (SELECT public.quest_effective_access(q.id)->>'mode' AS mode) a
  LEFT JOIN guilds g ON g.id = q.guild_id
  WHERE q.quest_nature = 'METHODOLOGY'
    AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
    AND q.status::text <> 'CANCELLED'
    AND a.mode IN ('public', 'members')
    AND NOT public.methodology_quest_converted(q.id)
  ORDER BY q.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 60), 1), 200)
$$;
REVOKE ALL ON FUNCTION public.methodology_quests(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.methodology_quests(integer) TO anon, authenticated, service_role;

-- ─── 12. Textes des notifications (repli français, en phase avec src/i18n/fr.json) ────────────────────────────────
-- Repris tel quel de 20270117200000 ; trois clés ajoutées à la fin.
CREATE OR REPLACE FUNCTION public.notification_fr_text(p_key text, p_params jsonb, OUT title text, OUT body text)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE kv record;
BEGIN
  SELECT v.ti, v.bo INTO title, body FROM (VALUES
    ('comment', 'Nouveau commentaire', '{{actor}} a commenté : « {{snippet}} »'),
    ('commentGuild', 'Nouveau commentaire', '{{actor}} a commenté votre guilde : « {{snippet}} »'),
    ('commentReply', 'Quelqu''un a répondu à votre commentaire', '{{actor}} a répondu : « {{snippet}} »'),
    ('commentUpvoted', 'Commentaire apprécié', '{{actor}} a voté pour votre commentaire : « {{snippet}} »'),
    ('postUpvoted', 'Votre publication plaît', '{{actor}} a voté pour votre publication'),
    ('mentioned', 'On vous a mentionné·e', '{{actor}} vous a mentionné·e : « {{snippet}} »'),
    ('entityMentioned', 'Votre structure a été mentionnée', '{{actor}} a mentionné {{entities}} : « {{snippet}} »'),
    ('mentionMembers', 'Tous les membres ont été mentionnés', '{{actor}} a mentionné @membres : « {{snippet}} »'),
    ('mentionFollowers', 'Tous les abonné·es ont été mentionné·es', '{{actor}} a mentionné @abonnés : « {{snippet}} »'),
    -- lot 3 : adhésions, rôles, invitations, candidatures
    ('joinRequest', 'Nouvelle demande pour {{entity}}', '{{applicant}} demande à rejoindre {{entity}}'),
    ('applicationApproved', 'Candidature acceptée', 'Votre candidature à {{entity}} est acceptée'),
    ('applicationRefused', 'Candidature non retenue', 'Votre candidature à {{entity}} n''a pas été retenue'),
    ('guildMemberAdded', 'Ajout à une guilde', 'Vous avez été ajouté·e à {{guild}}'),
    ('membershipInvite', 'Devenez adhérent de {{guild}}', 'Votre candidature est acceptée. Vous êtes observateur ; l''adhésion avec cotisation ouvre l''accès complet.'),
    ('invitedTo.quest', 'Invitation à une quête', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.guild', 'Invitation à une guilde', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.pod', 'Invitation à un pod', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.company', 'Invitation à une organisation', '{{inviter}} vous invite dans « {{entity}} »'),
    ('guildRoleChanged', 'Rôle modifié', 'Votre rôle dans {{guild}} est maintenant : {{role}}'),
    ('podHostGranted', 'Vous êtes maintenant hôte du pod', 'Vous êtes désormais hôte de « {{pod}} »'),
    ('podHostRemoved', 'Rôle d''hôte du pod mis à jour', 'Votre rôle d''hôte dans « {{pod}} » a changé'),
    ('roleAssigned', 'Nouveau rôle', 'Vous avez reçu le rôle « {{role}} »'),
    ('partnershipAccepted', 'Partenariat accepté', 'Votre partenariat avec {{partner}} est accepté'),
    ('newFollower', 'Nouvel abonné·e', '{{actor}} vous suit'),
    -- lot 4 : économie et contrats des quêtes
    ('contributionLogged', 'Contribution enregistrée', '{{amount}} {{unit}} pour « {{quest}} » dans {{entity}}'),
    ('questFundedCredits', 'Quête financée !', '{{actor}} a ajouté {{amount}} $CTG à votre quête « {{quest}} »'),
    ('questDistribution', 'Vous avez reçu une distribution', '{{amount}} reçus de la quête « {{quest}} »'),
    ('ocuExitStarted', 'Sortie de la quête « {{quest}} »', 'Une procédure de sortie a été ouverte. Le règlement reste à décider.'),
    ('ocuExitSettled', 'Sortie de la quête « {{quest}} »', 'Votre sortie est enregistrée. Règlement : {{amount}} ({{pct}} % de la valeur).'),
    ('contractSignatureRequest', 'Signature de contrat demandée', 'On vous demande de signer le contrat de « {{quest}} »'),
    ('contractDeclined', 'Signature de contrat refusée', '{{actor}} a refusé de signer le contrat de « {{quest}} »'),
    ('amendmentProposed', 'Avenant n° {{number}} proposé', 'Un nouvel avenant est proposé au contrat de « {{quest}} »'),
    -- lot 5 : diffusions et publications
    ('wallPost', 'Nouvelle publication sur votre mur', '{{actor}} a publié sur votre mur'),
    ('entityPostBy', 'Nouvelle publication dans {{entity}}', '{{actor}} a publié dans {{entity}}'),
    ('entityPostInRoom', 'Nouvelle publication dans {{entity}}', '{{actor}} a publié dans #{{room}} — {{entity}}'),
    ('followedUserPost', 'Nouvelle publication d''une personne suivie', '{{actor}} a publié une nouvelle publication'),
    ('questUpdate', 'Nouvelle actualité de quête', '« {{update}} »'),
    ('guildQuestCreated', 'Nouvelle quête dans votre guilde', 'La quête « {{quest}} » vient d''être créée'),
    ('followedUserQuest', 'Nouvelle quête d''une personne suivie', 'La quête « {{quest}} » vient d''être créée'),
    ('questProposalSubmitted', 'Nouvelle proposition sur votre quête', '{{actor}} a proposé : « {{proposal}} »'),
    ('followedUserService', 'Nouveau service de {{actor}}', '« {{service}} » — réserver une séance'),
    ('podMessage', 'Nouveau message dans un pod', '« {{snippet}} »'),
    ('decisionVote', 'Quelqu''un a répondu à votre décision', 'Un membre a répondu à « {{question}} »'),
    -- fiches d'acteurs revendiquées (20270116160000)
    ('companyClaimRequested', 'Fiche revendiquée', '{{actor}} demande à gérer « {{entity}} »'),
    ('companyClaimAccepted', 'Demande acceptée', 'Vous gérez maintenant « {{entity}} »'),
    ('companyClaimRefused', 'Demande non retenue', 'Votre demande pour gérer « {{entity}} » n''a pas été retenue'),
    -- correspondances repérées par le moteur (20270117090000)
    ('opportunityLead', 'Quelqu''un pourrait aider « {{quest}} »', '{{names}} — pour : {{need}}'),
    ('opportunityLeadMany', 'De nouvelles pistes pour vos quêtes', '{{quests}}'),
    ('opportunityHelper', '« {{quest}} » pourrait avoir besoin de vous', 'Besoin : {{need}} — vous proposez : {{offer}}'),
    ('opportunityHelperMany', 'Des quêtes pourraient avoir besoin de vous', '{{quests}}'),
    -- suggestions de modification et guildes intégrées (20270117170000)
    ('entityEditSuggested', 'Modification suggérée pour « {{entity}} »', '{{actor}} propose de compléter la fiche : à accepter ou refuser'),
    ('entityEditAccepted', 'Suggestion acceptée', 'Votre modification de « {{entity}} » est en ligne'),
    ('entityEditDeclined', 'Suggestion non retenue', 'Votre modification de « {{entity}} » n''a pas été retenue. {{note}}'),
    ('integratedGuildConfirmed', 'Guilde confirmée', '{{actor}} confirme « {{guild}} », que vous avez intégrée'),
    -- collèges de la coopérative (20270117200000)
    ('collegeDesignated', 'Siège de collège', '{{company}} vous désigne pour siéger dans ses collèges'),
    ('collegeSeatsEnded', 'Vos sièges de collège prennent fin', 'La part qui les portait a été remboursée ou n''est plus agréée : {{houses}}'),
    -- méthodologies (20270117230000)
    ('methodologyPracticeDeclared', 'Nouvelle pratique de « {{methodology}} »', '{{actor}} dit pratiquer cette méthodologie : à reconnaître si vous l''avez vu·e à l''œuvre'),
    ('methodologyPracticeRecognised', 'Pratique reconnue', '{{actor}} reconnaît votre pratique de « {{methodology}} »'),
    ('methodologyStewardAdded', 'Vous êtes gardien·ne d''une méthodologie', '{{actor}} vous nomme gardien·ne de « {{methodology}} »')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
