-- Domaines de compétences (PA, 2026-12-13). Plutôt que fusionner des compétences proches et perdre leurs nuances,
-- la personne les range dans un domaine (« Stratégie territoriale ») : le profil montre le domaine, et ses 2 à 5
-- compétences précises en dessous. Un service par domaine : c'est le domaine qui se réserve (son propre service s'il
-- est « offre à part », sinon l'échange découverte avec le domaine pour sujet) ; ses compétences n'ont plus de service
-- à elles et pointent vers lui.
--   - Un domaine est une compétence (is_domain) de la même personne ; une compétence est dans un domaine au plus,
--     et un domaine n'est jamais dans un autre (garde guard_capability_domain).
--   - group_capabilities range des compétences dans un domaine (nouveau, ou existant) ; ungroup_capability en sort
--     une, ou défait le domaine entier. Les compétences restent confirmées : rien n'est perdu.
--   - L'assistant de la personne peut proposer un domaine (propose_skill_domain) : il arrive « à confirmer », avec
--     les compétences qu'il regrouperait (proposed_members), et rien ne change tant qu'elle ne l'a pas confirmé.

ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS is_domain boolean NOT NULL DEFAULT false;
ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS domain_id uuid REFERENCES public.capabilities(id) ON DELETE SET NULL;
ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS proposed_members uuid[];
CREATE INDEX IF NOT EXISTS capabilities_domain_idx ON public.capabilities (domain_id) WHERE domain_id IS NOT NULL;
GRANT SELECT (is_domain, domain_id, proposed_members) ON public.capabilities TO authenticated;

-- Un domaine appartient à la même personne, n'est pas lui-même rangé, et ne se range pas dans un autre.
CREATE OR REPLACE FUNCTION public.guard_capability_domain()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.domain_id IS NOT NULL THEN
    IF NEW.is_domain OR NEW.domain_id = NEW.id OR NOT EXISTS (
      SELECT 1 FROM capabilities d WHERE d.id = NEW.domain_id AND d.is_domain AND d.owner_type = NEW.owner_type AND d.owner_id = NEW.owner_id
    ) THEN
      RAISE EXCEPTION 'A skill goes only into a domain of the same person' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.is_domain AND NOT NEW.is_domain
     AND EXISTS (SELECT 1 FROM capabilities WHERE domain_id = NEW.id) THEN
    RAISE EXCEPTION 'Empty the domain first' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_capability_domain ON public.capabilities;
CREATE TRIGGER trg_guard_capability_domain BEFORE INSERT OR UPDATE OF domain_id, is_domain, owner_type, owner_id
  ON public.capabilities FOR EACH ROW EXECUTE FUNCTION public.guard_capability_domain();

CREATE OR REPLACE FUNCTION public.ensure_capability_service(_capability_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c public.capabilities%ROWTYPE;
  s_id uuid;
  s_deleted boolean;
  f_id uuid;
  url text;
  v_mine text[];
BEGIN
  SELECT * INTO c FROM public.capabilities WHERE id = _capability_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF c.owner_type = 'profile' THEN PERFORM public.ensure_person_formats(c.owner_id); END IF;
  SELECT id, is_deleted INTO s_id, s_deleted FROM public.services WHERE source_capability_id = c.id;
  -- Les liens vers les services automatiques de la personne (le sien, ses formats) : on les réécrit.
  SELECT coalesce(array_agg('/services/' || id::text), '{}') INTO v_mine FROM public.services
  WHERE provider_user_id = c.owner_id AND (source_capability_id = c.id OR format IS NOT NULL
    -- Le service d'un domaine de la personne (une compétence d'un domaine se réserve par lui).
    OR source_capability_id IN (SELECT d.id FROM public.capabilities d WHERE d.is_domain AND d.owner_type = c.owner_type AND d.owner_id = c.owner_id));
  IF c.status <> 'confirmed' OR c.owner_type <> 'profile' OR c.category NOT IN ('SKILLS', 'MENTORSHIP') OR NOT c.own_service
     OR c.domain_id IS NOT NULL THEN
    UPDATE public.services SET is_active = false, updated_at = now()
    WHERE id = s_id AND is_active AND NOT is_deleted;
    url := NULL;
    IF c.status = 'confirmed' AND c.owner_type = 'profile' AND c.category IN ('SKILLS', 'MENTORSHIP') THEN
      -- Une compétence d'un domaine se réserve par son domaine : son service s'il en a un, sinon l'échange
      -- découverte avec le domaine pour sujet (un service par domaine, PA, 2026-12-13).
      IF c.domain_id IS NOT NULL THEN
        SELECT id INTO f_id FROM public.services WHERE source_capability_id = c.domain_id AND is_active AND NOT is_deleted;
        IF f_id IS NOT NULL THEN url := '/services/' || f_id::text; END IF;
      END IF;
      IF url IS NULL THEN
        SELECT id INTO f_id FROM public.services
        WHERE provider_user_id = c.owner_id AND format = 'decouverte' AND is_active AND NOT is_deleted;
        IF f_id IS NOT NULL THEN url := '/services/' || f_id::text || '?sujet=' || coalesce(c.domain_id, c.id)::text; END IF;
      END IF;
    END IF;
  ELSE
    IF s_id IS NULL THEN
      -- Déjà adossée à un service que la personne a publié elle-même : rien à créer.
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(c.evidence, '[]'::jsonb)) e
                 WHERE e->>'kind' = 'service' AND e->>'url' LIKE '/services/%'
                   AND split_part(e->>'url', '?', 1) <> ALL (v_mine)) THEN
        RETURN NULL;
      END IF;
      INSERT INTO public.services (
        title, description, provider_user_id, owner_type, owner_id, duration_minutes, price_amount,
        service_type, online_location_type, location_type, is_active, is_draft, source_capability_id
      ) VALUES (
        left(c.label, 120), nullif(btrim(coalesce(c.description, '')), ''), c.owner_id, 'USER', c.owner_id, 60, 0,
        'online_call', 'JITSI', 'online', true, false, c.id
      ) RETURNING id INTO s_id;
      v_mine := v_mine || ('/services/' || s_id::text);
    ELSIF s_deleted THEN
      -- La personne a supprimé ce service : ne jamais le recréer.
      RETURN s_id;
    ELSE
      UPDATE public.services SET is_active = true, updated_at = now() WHERE id = s_id AND NOT is_active;
    END IF;
    url := '/services/' || s_id::text;
  END IF;
  UPDATE public.capabilities
  SET evidence = coalesce((SELECT jsonb_agg(e) FROM jsonb_array_elements(coalesce(evidence, '[]'::jsonb)) e
                           WHERE NOT (e->>'kind' = 'service' AND split_part(coalesce(e->>'url', ''), '?', 1) = ANY (v_mine))), '[]'::jsonb)
               || CASE WHEN url IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('kind', 'service', 'title', c.label, 'url', url)) END
  WHERE id = c.id
    AND evidence IS DISTINCT FROM (coalesce((SELECT jsonb_agg(e) FROM jsonb_array_elements(coalesce(evidence, '[]'::jsonb)) e
                           WHERE NOT (e->>'kind' = 'service' AND split_part(coalesce(e->>'url', ''), '?', 1) = ANY (v_mine))), '[]'::jsonb)
               || CASE WHEN url IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('kind', 'service', 'title', c.label, 'url', url)) END);
  RETURN s_id;
END $$;

-- Un domaine change (confirmé, retiré, « offre à part ») : ses compétences suivent, elles se réservent par lui.
CREATE OR REPLACE FUNCTION public.capabilities_service_sync()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  -- ensure_capability_service réécrit les preuves de la compétence : ne pas repartir de ce second passage.
  IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF;
  PERFORM public.ensure_capability_service(NEW.id);
  IF NEW.is_domain THEN
    FOR r IN SELECT id FROM public.capabilities WHERE domain_id = NEW.id LOOP
      PERFORM public.ensure_capability_service(r.id);
    END LOOP;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_capabilities_service_sync ON public.capabilities;
CREATE TRIGGER trg_capabilities_service_sync
  AFTER INSERT OR UPDATE OF status, category, evidence, own_service, domain_id ON public.capabilities
  FOR EACH ROW EXECUTE FUNCTION public.capabilities_service_sync();

-- Ranger des compétences dans un domaine : un nouveau (p_label, dans la langue p_lang), ou un domaine existant de la
-- même personne (p_domain ; un domaine proposé par l'assistant se confirme ainsi). Les compétences rangées sont
-- confirmées et perdent leur service à part : elles se réservent par le domaine. Rend l'id du domaine.
CREATE OR REPLACE FUNCTION public.group_capabilities(
  p_ids uuid[], p_label text DEFAULT NULL, p_lang text DEFAULT 'fr', p_domain uuid DEFAULT NULL, p_description text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner_type text; v_owner_id uuid; v_count int; v_old uuid[];
  v_domain uuid := p_domain;
  v_label text := btrim(coalesce(p_label, ''));
  v_lang text := CASE WHEN lower(coalesce(p_lang, 'fr')) LIKE 'en%' THEN 'en' ELSE 'fr' END;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT min(owner_type), (array_agg(owner_id))[1], count(DISTINCT (owner_type, owner_id)) INTO v_owner_type, v_owner_id, v_count
    FROM capabilities WHERE id = ANY(coalesce(p_ids, '{}'));
  IF v_count <> 1 OR NOT public.can_manage_capability_owner(v_owner_type, v_owner_id, auth.uid()) THEN
    RAISE EXCEPTION 'Skills not found' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM capabilities WHERE id = ANY(p_ids)) <> cardinality(array(SELECT DISTINCT unnest(p_ids)))
     OR EXISTS (SELECT 1 FROM capabilities WHERE id = ANY(p_ids) AND is_domain) THEN
    RAISE EXCEPTION 'Only skills of one person go into a domain' USING ERRCODE = '22023';
  END IF;
  IF cardinality(p_ids) > 30 OR (v_domain IS NULL AND cardinality(p_ids) < 2) THEN
    RAISE EXCEPTION 'A new domain gathers 2 to 30 skills' USING ERRCODE = '22023';
  END IF;

  IF v_domain IS NULL THEN
    IF length(v_label) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Name the domain (2 to 80 characters)' USING ERRCODE = '22023'; END IF;
    INSERT INTO capabilities (owner_type, owner_id, label, label_i18n, description, category, confidence, status, source, evidence, is_domain)
    VALUES (v_owner_type, v_owner_id, v_label, jsonb_build_object(v_lang, v_label), nullif(btrim(coalesce(p_description, '')), ''),
      'SKILLS', 1, 'confirmed', 'manual', '[]'::jsonb, true)
    RETURNING id INTO v_domain;
  ELSE
    PERFORM 1 FROM capabilities WHERE id = v_domain AND is_domain AND owner_type = v_owner_type AND owner_id = v_owner_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Domain not found' USING ERRCODE = '22023'; END IF;
    UPDATE capabilities SET status = 'confirmed', proposed_members = NULL,
      label = CASE WHEN length(v_label) BETWEEN 2 AND 80 THEN v_label ELSE label END,
      label_i18n = CASE WHEN length(v_label) BETWEEN 2 AND 80 THEN coalesce(label_i18n, '{}'::jsonb) || jsonb_build_object(v_lang, v_label) ELSE label_i18n END
    WHERE id = v_domain;
  END IF;

  SELECT array_agg(DISTINCT domain_id) INTO v_old FROM capabilities WHERE id = ANY(p_ids) AND domain_id IS NOT NULL AND domain_id <> v_domain;
  UPDATE capabilities SET domain_id = v_domain, status = 'confirmed', own_service = false, merged_into = NULL
    WHERE id = ANY(p_ids);
  -- Un domaine que ses compétences ont toutes quitté disparaît.
  DELETE FROM capabilities d WHERE d.id = ANY(coalesce(v_old, '{}')) AND NOT EXISTS (SELECT 1 FROM capabilities c WHERE c.domain_id = d.id);
  RETURN v_domain;
END $$;

-- Sortir une compétence de son domaine (il disparaît s'il n'en garde aucune), ou défaire un domaine entier :
-- ses compétences restent confirmées et redeviennent réservables chacune.
CREATE OR REPLACE FUNCTION public.ungroup_capability(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c capabilities%ROWTYPE; v_domain uuid;
BEGIN
  SELECT * INTO c FROM capabilities WHERE id = p_id;
  IF auth.uid() IS NULL OR NOT FOUND OR NOT public.can_manage_capability_owner(c.owner_type, c.owner_id, auth.uid()) THEN
    RAISE EXCEPTION 'Skill not found' USING ERRCODE = '42501';
  END IF;
  IF c.is_domain THEN
    UPDATE capabilities SET domain_id = NULL WHERE domain_id = c.id;
    DELETE FROM capabilities WHERE id = c.id;
    RETURN;
  END IF;
  v_domain := c.domain_id;
  IF v_domain IS NULL THEN RETURN; END IF;
  UPDATE capabilities SET domain_id = NULL WHERE id = c.id;
  IF NOT EXISTS (SELECT 1 FROM capabilities WHERE domain_id = v_domain) THEN
    DELETE FROM capabilities WHERE id = v_domain;
  END IF;
END $$;

-- L'assistant de la personne propose un domaine : il arrive « à confirmer » (status inferred, source assistant),
-- avec les compétences qu'il regrouperait ; rien n'est rangé avant qu'elle confirme (group_capabilities).
CREATE OR REPLACE FUNCTION public.propose_skill_domain(
  p_label_fr text, p_label_en text, p_member_ids uuid[], p_description_fr text DEFAULT NULL, p_description_en text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_fr text := nullif(left(btrim(coalesce(p_label_fr, '')), 80), '');
  v_en text := nullif(left(btrim(coalesce(p_label_en, '')), 80), '');
  v_label text;
  v_members uuid[];
  v_existing record;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  v_label := coalesce(v_fr, v_en);
  IF v_label IS NULL OR length(v_label) < 2 THEN RAISE EXCEPTION 'Name the domain' USING ERRCODE = '22023'; END IF;
  SELECT array_agg(id) INTO v_members FROM capabilities
    WHERE id = ANY(coalesce(p_member_ids, '{}')) AND owner_type = 'profile' AND owner_id = v_uid
      AND NOT is_domain AND status IN ('confirmed', 'inferred');
  IF coalesce(cardinality(v_members), 0) < 2 OR cardinality(v_members) > 12 THEN
    RAISE EXCEPTION 'A domain gathers 2 to 12 of the user''s own skills (ids from list_my_skills)' USING ERRCODE = '22023';
  END IF;
  SELECT id, label, status INTO v_existing FROM capabilities
    WHERE owner_type = 'profile' AND owner_id = v_uid AND is_domain AND status <> 'dismissed'
      AND (lower(label) IN (lower(v_fr), lower(v_en)) OR lower(label_i18n->>'fr') IN (lower(v_fr), lower(v_en))
           OR lower(label_i18n->>'en') IN (lower(v_fr), lower(v_en)))
    LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('skipped', true, 'existing', v_existing.label, 'status', v_existing.status);
  END IF;
  IF (SELECT count(*) FROM capabilities WHERE owner_type = 'profile' AND owner_id = v_uid AND is_domain AND status = 'inferred') >= 10 THEN
    RAISE EXCEPTION 'Ten domain proposals are already waiting' USING ERRCODE = '22023';
  END IF;
  INSERT INTO capabilities (owner_type, owner_id, label, label_i18n, description, description_i18n, category, confidence, status, source,
    evidence, is_domain, proposed_members)
  VALUES ('profile', v_uid, v_label, jsonb_strip_nulls(jsonb_build_object('fr', v_fr, 'en', v_en)),
    nullif(btrim(coalesce(p_description_fr, p_description_en, '')), ''),
    jsonb_strip_nulls(jsonb_build_object('fr', nullif(btrim(coalesce(p_description_fr, '')), ''), 'en', nullif(btrim(coalesce(p_description_en, '')), ''))),
    'SKILLS', 0.6, 'inferred', 'assistant', '[]'::jsonb, true, v_members)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'label', v_label, 'members', cardinality(v_members));
END $$;

REVOKE ALL ON FUNCTION public.group_capabilities(uuid[], text, text, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ungroup_capability(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.propose_skill_domain(text, text, uuid[], text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.group_capabilities(uuid[], text, text, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ungroup_capability(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.propose_skill_domain(text, text, uuid[], text, text) TO authenticated;
