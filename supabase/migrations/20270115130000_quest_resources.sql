-- Ressources d'une quête (décision de PA, 2026-12-12) : ce que le projet a et peut partager (lieu, matériel,
-- savoir-faire, données, financement obtenu…) et ce que chaque personne dit pouvoir apporter en rejoignant.
-- Lisibles comme le contenu de la quête : c'est voulu transparent. Les besoins restent dans quest_needs.

CREATE TABLE IF NOT EXISTS public.quest_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quest_id uuid NOT NULL REFERENCES public.quests(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('lieu', 'materiel', 'savoir_faire', 'competence', 'donnees', 'financement', 'reseau', 'temps', 'autre')),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  description text CHECK (description IS NULL OR length(description) <= 1000),
  -- Vide : une ressource du projet. Sinon : ce que cette personne apporte.
  offered_by uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Une compétence que la personne a déjà listée sur son profil.
  capability_id uuid REFERENCES public.capabilities(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'projet' CHECK (source IN ('projet', 'adhesion', 'dossier')),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quest_resources_quest_idx ON public.quest_resources (quest_id);
CREATE INDEX IF NOT EXISTS quest_resources_offered_by_idx ON public.quest_resources (offered_by) WHERE offered_by IS NOT NULL;
ALTER TABLE public.quest_resources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Quest resources: quest content" ON public.quest_resources;
CREATE POLICY "Quest resources: quest content" ON public.quest_resources FOR SELECT
  USING (public.can_access_quest(quest_id) OR offered_by = auth.uid() OR public.is_quest_admin(quest_id, auth.uid()));

-- Les ressources du projet : ses responsables. Ce qu'une personne apporte passe par offer_quest_resources.
DROP POLICY IF EXISTS "Quest resources: leads add the project's" ON public.quest_resources;
CREATE POLICY "Quest resources: leads add the project's" ON public.quest_resources FOR INSERT TO authenticated
  WITH CHECK (offered_by IS NULL AND capability_id IS NULL AND source IN ('projet', 'dossier')
              AND public.is_quest_admin(quest_id, auth.uid()));

DROP POLICY IF EXISTS "Quest resources: owner or leads remove" ON public.quest_resources;
CREATE POLICY "Quest resources: owner or leads remove" ON public.quest_resources FOR DELETE TO authenticated
  USING (offered_by = auth.uid() OR public.is_quest_admin(quest_id, auth.uid()));

REVOKE UPDATE ON public.quest_resources FROM anon, authenticated;
GRANT SELECT ON public.quest_resources TO anon, authenticated;
GRANT INSERT, DELETE ON public.quest_resources TO authenticated;

-- Ce qu'une personne dit pouvoir apporter : membre de la quête ou en demande pour la rejoindre. Une compétence
-- citée doit être la sienne ; 20 propositions au plus par personne et par quête ; les doublons sont ignorés.
CREATE OR REPLACE FUNCTION public.offer_quest_resources(p_quest_id uuid, p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_kind text;
  v_title text;
  v_desc text;
  v_cap uuid;
  v_label text;
  v_saved int := 0;
  v_refused jsonb := '[]'::jsonb;
  v_count int;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM quests WHERE id = p_quest_id AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF public.quest_register_level(p_quest_id, v_uid) < 3
     AND NOT EXISTS (SELECT 1 FROM quest_access_requests WHERE quest_id = p_quest_id AND user_id = v_uid AND status = 'pending') THEN
    RAISE EXCEPTION 'Rejoignez d''abord la quête pour proposer ce que vous apportez' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'Entre 1 et 10 propositions' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_kind := coalesce(nullif(btrim(v_item->>'kind'), ''), 'autre');
    v_title := btrim(coalesce(v_item->>'title', ''));
    v_desc := nullif(btrim(coalesce(v_item->>'description', '')), '');
    v_cap := NULL;
    IF coalesce(v_item->>'capability_id', '') <> '' THEN
      BEGIN v_cap := (v_item->>'capability_id')::uuid; EXCEPTION WHEN OTHERS THEN v_cap := NULL; END;
      SELECT label INTO v_label FROM capabilities
        WHERE id = v_cap AND owner_type = 'profile' AND owner_id::text = v_uid::text;
      IF NOT FOUND THEN
        v_refused := v_refused || jsonb_build_object('title', v_title, 'reason', 'compétence inconnue de votre profil');
        CONTINUE;
      END IF;
      IF v_title = '' THEN v_title := v_label; END IF;
      v_kind := 'competence';
    END IF;
    IF v_kind NOT IN ('lieu', 'materiel', 'savoir_faire', 'competence', 'donnees', 'financement', 'reseau', 'temps', 'autre') THEN
      v_refused := v_refused || jsonb_build_object('title', v_title, 'reason', 'type inconnu'); CONTINUE;
    END IF;
    IF length(v_title) NOT BETWEEN 1 AND 200 OR length(coalesce(v_desc, '')) > 1000 THEN
      v_refused := v_refused || jsonb_build_object('title', left(v_title, 60), 'reason', 'titre de 1 à 200 caractères, description de 1000 au plus');
      CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM quest_resources WHERE quest_id = p_quest_id AND offered_by = v_uid AND lower(title) = lower(v_title)) THEN
      CONTINUE;
    END IF;
    SELECT count(*) INTO v_count FROM quest_resources WHERE quest_id = p_quest_id AND offered_by = v_uid;
    IF v_count >= 20 THEN
      v_refused := v_refused || jsonb_build_object('title', v_title, 'reason', '20 propositions au plus par quête'); CONTINUE;
    END IF;
    INSERT INTO quest_resources (quest_id, kind, title, description, offered_by, capability_id, source, created_by)
    VALUES (p_quest_id, v_kind, v_title, v_desc, v_uid, v_cap, 'adhesion', v_uid);
    v_saved := v_saved + 1;
  END LOOP;
  RETURN jsonb_build_object('saved', v_saved, 'refused', v_refused);
END $$;

-- Le formulaire pour rejoindre : le mode d'entrée et le cadre en vigueur, pour qui voit au moins la face de la quête.
-- (Le cadre lui-même n'est lisible qu'avec le contenu ; il faut pourtant pouvoir le lire avant de l'accepter.)
CREATE OR REPLACE FUNCTION public.quest_join_form(p_quest_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cadre record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  IF public.quest_access_level(p_quest_id, v_uid) = 'none' THEN RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002'; END IF;
  SELECT version, intention, modalites INTO v_cadre FROM quest_cadres
    WHERE quest_id = p_quest_id AND version = public.quest_current_cadre_version(p_quest_id);
  RETURN jsonb_build_object(
    'entry_mode', public.quest_entry_mode(p_quest_id),
    'member', public.quest_register_level(p_quest_id, v_uid) >= 3,
    'pending', EXISTS (SELECT 1 FROM quest_access_requests WHERE quest_id = p_quest_id AND user_id = v_uid AND status = 'pending'),
    'cadre', CASE WHEN v_cadre.version IS NULL THEN NULL
                  ELSE jsonb_build_object('version', v_cadre.version, 'intention', v_cadre.intention, 'modalites', v_cadre.modalites) END);
END $$;

REVOKE ALL ON FUNCTION public.offer_quest_resources(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quest_join_form(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.offer_quest_resources(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quest_join_form(uuid) TO authenticated;
