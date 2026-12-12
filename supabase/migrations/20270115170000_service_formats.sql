-- Services par format (décisions de PA, 2026-12-12). Une compétence confirmée ne devient plus un service à elle
-- seule : chaque personne qui a des compétences confirmées reçoit des formats, et le demandeur choisit le sujet.
-- - « Échange découverte », 30 min, gratuit : publié d'office dès la première compétence confirmée, en pause
--   quand il n'en reste aucune. Chaque demande attend la réponse de la personne, comme avant.
-- - « Accompagnement », 2 h : préparé en brouillon et éteint. Il ne se publie qu'une fois que la personne a
--   fixé son prix (aucun prix suggéré) : rien de payant n'est publié au nom de quelqu'un.
-- - Une compétence garde son propre service seulement si la personne la coche « offre à part »
--   (capabilities.own_service). Les services nés d'une compétence avant ce lot restent tels quels : la migration
--   les coche tous « offre à part ». skim_capability_services() compte, puis met en pause (sans rien supprimer)
--   ceux que personne n'a retouchés et qui n'ont reçu aucune demande : PA a demandé de compter d'abord.
-- - Un format ou un service supprimé par la personne n'est jamais recréé.

ALTER TABLE public.services ADD COLUMN IF NOT EXISTS format text CHECK (format IN ('decouverte', 'accompagnement'));
CREATE UNIQUE INDEX IF NOT EXISTS services_person_format_uniq ON public.services (provider_user_id, format) WHERE format IS NOT NULL;

ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS own_service boolean NOT NULL DEFAULT false;
GRANT SELECT (own_service, merged_into) ON public.capabilities TO authenticated;

-- Le sujet choisi pour une demande sur un format : une compétence confirmée du prestataire.
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS topic_capability_id uuid REFERENCES public.capabilities(id) ON DELETE SET NULL;

-- Les formats d'une personne, selon ses compétences confirmées.
CREATE OR REPLACE FUNCTION public.ensure_person_formats(_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_has boolean;
  v_en boolean;
BEGIN
  IF _user_id IS NULL THEN RETURN; END IF;
  SELECT EXISTS (SELECT 1 FROM capabilities WHERE owner_type = 'profile' AND owner_id = _user_id
                   AND status = 'confirmed' AND category IN ('SKILLS', 'MENTORSHIP')) INTO v_has;
  IF NOT v_has THEN
    UPDATE services SET is_active = false, updated_at = now()
    WHERE provider_user_id = _user_id AND format = 'decouverte' AND is_active AND NOT is_deleted;
    RETURN;
  END IF;
  SELECT coalesce(preferred_language, 'fr') = 'en' INTO v_en FROM profiles WHERE user_id = _user_id;
  IF NOT EXISTS (SELECT 1 FROM services WHERE provider_user_id = _user_id AND format = 'decouverte') THEN
    INSERT INTO services (title, provider_user_id, owner_type, owner_id, duration_minutes, price_amount,
      service_type, online_location_type, location_type, is_active, is_draft, format)
    VALUES (CASE WHEN coalesce(v_en, false) THEN 'Discovery call' ELSE 'Échange découverte' END,
      _user_id, 'USER', _user_id, 30, 0, 'online_call', 'JITSI', 'online', true, false, 'decouverte');
  ELSE
    UPDATE services SET is_active = true, updated_at = now()
    WHERE provider_user_id = _user_id AND format = 'decouverte' AND NOT is_active AND NOT is_deleted;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM services WHERE provider_user_id = _user_id AND format = 'accompagnement') THEN
    INSERT INTO services (title, provider_user_id, owner_type, owner_id, duration_minutes, price_amount,
      service_type, online_location_type, location_type, is_active, is_draft, format)
    VALUES (CASE WHEN coalesce(v_en, false) THEN 'In-depth session' ELSE 'Accompagnement' END,
      _user_id, 'USER', _user_id, 120, NULL, 'online_call', 'JITSI', 'online', false, true, 'accompagnement');
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.ensure_person_formats(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_person_formats(uuid) TO service_role;

-- Une compétence : ses formats, et son propre service seulement si elle est « offre à part ». Ses preuves
-- pointent vers ce qui se réserve : son service, sinon l'échange découverte avec elle pour sujet.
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

DROP TRIGGER IF EXISTS trg_capabilities_service_sync ON public.capabilities;
CREATE TRIGGER trg_capabilities_service_sync
  AFTER INSERT OR UPDATE OF status, category, evidence, own_service ON public.capabilities
  FOR EACH ROW EXECUTE FUNCTION public.capabilities_service_sync();

-- Compétence supprimée : son service se met en pause, et l'échange découverte aussi s'il n'en reste aucune.
CREATE OR REPLACE FUNCTION public.capabilities_formats_after_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.owner_type = 'profile' THEN PERFORM public.ensure_person_formats(OLD.owner_id); END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_capabilities_formats_after_delete ON public.capabilities;
CREATE TRIGGER trg_capabilities_formats_after_delete
  AFTER DELETE ON public.capabilities
  FOR EACH ROW EXECUTE FUNCTION public.capabilities_formats_after_delete();

-- Un format ne change pas de nature, et l'accompagnement ne se publie qu'avec un prix fixé par la personne.
-- current_user distingue l'écriture du navigateur (authenticated) de celle des fonctions de la base : auth.uid()
-- reste celui de la personne même dans ensure_person_formats.
CREATE OR REPLACE FUNCTION public.guard_service_format()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.format IS DISTINCT FROM OLD.format AND current_user IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'Le format d''un service ne se change pas.' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.format IS NOT NULL AND current_user IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'Les formats sont créés par changethegame.' USING ERRCODE = '42501';
  END IF;
  IF NEW.format = 'accompagnement' AND NEW.is_active AND NOT coalesce(NEW.is_draft, false) AND NOT NEW.is_deleted
     AND coalesce(NEW.price_amount, 0) <= 0 THEN
    RAISE EXCEPTION 'Fixez votre prix avant de publier cet accompagnement.' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_service_format ON public.services;
CREATE TRIGGER trg_guard_service_format BEFORE INSERT OR UPDATE ON public.services
  FOR EACH ROW EXECUTE FUNCTION public.guard_service_format();

-- Supprimer un format retire aussi les liens « réserver » qui y menaient.
CREATE OR REPLACE FUNCTION public.services_skill_unlink()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.is_deleted AND NOT OLD.is_deleted AND (NEW.source_capability_id IS NOT NULL OR NEW.format IS NOT NULL) THEN
    UPDATE public.capabilities
    SET evidence = coalesce((SELECT jsonb_agg(e) FROM jsonb_array_elements(evidence) e
                             WHERE split_part(coalesce(e->>'url', ''), '?', 1) IS DISTINCT FROM '/services/' || NEW.id::text), '[]'::jsonb)
    WHERE (id = NEW.source_capability_id OR (owner_type = 'profile' AND owner_id = NEW.provider_user_id))
      AND evidence::text LIKE '%/services/' || NEW.id::text || '%';
  END IF;
  RETURN NULL;
END $$;

-- Les demandes sur un format gratuit suivent la règle des services nés d'une compétence : elles attendent la
-- réponse de la personne. Le sujet doit être une de ses compétences confirmées.
CREATE OR REPLACE FUNCTION public.bookings_skill_service_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.services%ROWTYPE;
BEGIN
  SELECT * INTO s FROM public.services WHERE id = NEW.service_id;
  IF NEW.topic_capability_id IS NOT NULL AND (NOT FOUND OR s.format IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.capabilities WHERE id = NEW.topic_capability_id AND owner_type = 'profile'
         AND owner_id = s.provider_user_id AND status = 'confirmed')) THEN
    NEW.topic_capability_id := NULL;
  END IF;
  IF FOUND AND (s.source_capability_id IS NOT NULL OR s.format IS NOT NULL) AND coalesce(s.price_amount, 0) = 0 THEN
    IF NOT s.is_active OR s.is_deleted THEN
      RAISE EXCEPTION 'Ce service est en pause.' USING ERRCODE = 'P0001';
    END IF;
    IF NEW.start_date_time IS NULL OR NEW.start_date_time < now() THEN
      RAISE EXCEPTION 'Proposez une date à venir.' USING ERRCODE = 'P0001';
    END IF;
    NEW.status := 'PENDING';
    NEW.payment_status := 'NOT_REQUIRED';
    NEW.amount := 0;
    NEW.call_url := NULL;
    NEW.provider_user_id := s.provider_user_id;
    NEW.requested_date_time := coalesce(NEW.requested_date_time, NEW.start_date_time);
    NEW.end_date_time := coalesce(NEW.end_date_time, NEW.start_date_time + make_interval(mins => coalesce(s.duration_minutes, 60)));
  END IF;
  RETURN NEW;
END $$;

-- Le sujet d'une demande ne change pas ensuite.
CREATE OR REPLACE FUNCTION public.bookings_topic_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.topic_capability_id IS DISTINCT FROM OLD.topic_capability_id AND NEW.topic_capability_id IS NOT NULL
     AND auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'Le sujet d''une demande ne se change pas.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_bookings_topic_guard ON public.bookings;
CREATE TRIGGER trg_bookings_topic_guard BEFORE UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.bookings_topic_guard();

-- Compter puis écrémer les services nés d'une compétence (PA : compter d'abord). Sans p_apply, ne fait que
-- compter ; avec p_apply, met en pause ceux que personne n'a retouchés et qui n'ont reçu aucune demande, en
-- décochant « offre à part » sur leur compétence (ce qui les relie à l'échange découverte). Rien n'est supprimé.
CREATE OR REPLACE FUNCTION public.skim_capability_services(p_apply boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_skim uuid[];
  v_out jsonb;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'superadmin') THEN
    RAISE EXCEPTION 'Réservé à l''équipe de changethegame' USING ERRCODE = '42501';
  END IF;
  WITH auto AS (
    SELECT s.id, s.provider_user_id, c.id AS cap_id,
      (s.title IS DISTINCT FROM left(c.label, 120)
        OR s.description IS DISTINCT FROM nullif(btrim(coalesce(c.description, '')), '')
        OR coalesce(s.duration_minutes, 60) <> 60 OR coalesce(s.price_amount, 0) <> 0) AS edited,
      EXISTS (SELECT 1 FROM bookings b WHERE b.service_id = s.id) AS requested
    FROM services s JOIN capabilities c ON c.id = s.source_capability_id
    WHERE NOT s.is_deleted AND s.is_active
  )
  SELECT jsonb_build_object(
      'personnes', count(DISTINCT provider_user_id) FILTER (WHERE NOT edited AND NOT requested),
      'a_mettre_en_pause', count(*) FILTER (WHERE NOT edited AND NOT requested),
      'gardes_modifies', count(*) FILTER (WHERE edited),
      'gardes_demandes', count(*) FILTER (WHERE requested AND NOT edited)),
    array_agg(cap_id) FILTER (WHERE NOT edited AND NOT requested)
  INTO v_out, v_skim FROM auto;
  IF p_apply AND v_skim IS NOT NULL THEN
    UPDATE capabilities SET own_service = false WHERE id = ANY (v_skim) AND own_service;
    v_out := v_out || jsonb_build_object('applique', true);
  END IF;
  RETURN v_out;
END $$;
REVOKE ALL ON FUNCTION public.skim_capability_services(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.skim_capability_services(boolean) TO authenticated, service_role;

-- Les services nés d'une compétence avant ce lot restent tels quels : « offre à part ».
UPDATE public.capabilities c SET own_service = true
WHERE EXISTS (SELECT 1 FROM public.services s WHERE s.source_capability_id = c.id AND NOT s.is_deleted);

-- Les formats de chaque personne qui a des compétences confirmées, et les liens « réserver » de chaque
-- compétence (son service, sinon l'échange découverte), une fois.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.capabilities
           WHERE owner_type = 'profile' AND status = 'confirmed' AND category IN ('SKILLS', 'MENTORSHIP') LOOP
    PERFORM public.ensure_capability_service(r.id);
  END LOOP;
END $$;
