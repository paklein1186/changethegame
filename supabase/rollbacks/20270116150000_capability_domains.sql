-- Retour arrière de 20270116150000_capability_domains.sql. Les compétences rangées redeviennent indépendantes et
-- les domaines sont supprimés ; la synchronisation des services revient à sa version de 20270115170000.
DROP FUNCTION IF EXISTS public.group_capabilities(uuid[], text, text, uuid, text);
DROP FUNCTION IF EXISTS public.ungroup_capability(uuid);
DROP FUNCTION IF EXISTS public.propose_skill_domain(text, text, uuid[], text, text);
DROP TRIGGER IF EXISTS trg_guard_capability_domain ON public.capabilities;
DROP FUNCTION IF EXISTS public.guard_capability_domain();
UPDATE public.capabilities SET domain_id = NULL WHERE domain_id IS NOT NULL;
DELETE FROM public.capabilities WHERE is_domain;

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
  WHERE provider_user_id = c.owner_id AND (source_capability_id = c.id OR format IS NOT NULL);
  IF c.status <> 'confirmed' OR c.owner_type <> 'profile' OR c.category NOT IN ('SKILLS', 'MENTORSHIP') OR NOT c.own_service THEN
    UPDATE public.services SET is_active = false, updated_at = now()
    WHERE id = s_id AND is_active AND NOT is_deleted;
    url := NULL;
    IF c.status = 'confirmed' AND c.owner_type = 'profile' AND c.category IN ('SKILLS', 'MENTORSHIP') THEN
      SELECT id INTO f_id FROM public.services
      WHERE provider_user_id = c.owner_id AND format = 'decouverte' AND is_active AND NOT is_deleted;
      IF f_id IS NOT NULL THEN url := '/services/' || f_id::text || '?sujet=' || c.id::text; END IF;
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

CREATE OR REPLACE FUNCTION public.capabilities_service_sync()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF;
  PERFORM public.ensure_capability_service(NEW.id);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_capabilities_service_sync ON public.capabilities;
CREATE TRIGGER trg_capabilities_service_sync
  AFTER INSERT OR UPDATE OF status, category, evidence, own_service ON public.capabilities
  FOR EACH ROW EXECUTE FUNCTION public.capabilities_service_sync();

DROP INDEX IF EXISTS public.capabilities_domain_idx;
ALTER TABLE public.capabilities DROP COLUMN IF EXISTS proposed_members;
ALTER TABLE public.capabilities DROP COLUMN IF EXISTS domain_id;
ALTER TABLE public.capabilities DROP COLUMN IF EXISTS is_domain;
