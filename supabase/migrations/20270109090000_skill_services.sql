-- Compétences → services (décisions de PA du 2026-12-11).
-- Une compétence qu'une personne a confirmée (catégorie SKILLS ou MENTORSHIP) devient automatiquement un service
-- gratuit et réservable : son titre est la compétence, sa description celle de la compétence (vide si elle n'en a
-- pas, jamais de texte de remplissage). Les compétences seulement devinées par le moteur ne deviennent jamais un
-- service : on ne publie pas au nom de quelqu'un ce qu'il n'a pas choisi.
--
-- - Le service garde sa compétence d'origine (services.source_capability_id) et la compétence garde le lien du
--   service dans ses preuves, pour que les opportunités proposent « Réserver ».
-- - Retirer la compétence (« Pas moi », « Retirer », suppression) met le service en pause (is_active = false) ;
--   la reconfirmer le réactive.
-- - Supprimer le service est définitif : il n'est jamais recréé pour cette compétence.
-- - Chaque demande sur un tel service attend que la personne l'accepte ou la refuse (statut PENDING imposé ici,
--   quel que soit ce que le navigateur envoie) ; tant que la personne n'a pas réglé ses disponibilités, le
--   demandeur propose librement une date.
-- - Les compétences déjà confirmées reçoivent leur service une fois, à l'application de cette migration, sauf
--   celles qui s'appuient déjà sur un service publié.

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS source_capability_id uuid REFERENCES public.capabilities(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS services_source_capability_uniq
  ON public.services (source_capability_id) WHERE source_capability_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.ensure_capability_service(_capability_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c public.capabilities%ROWTYPE;
  s_id uuid;
  s_deleted boolean;
  url text;
BEGIN
  SELECT * INTO c FROM public.capabilities WHERE id = _capability_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT id, is_deleted INTO s_id, s_deleted FROM public.services WHERE source_capability_id = c.id;

  IF c.status <> 'confirmed' OR c.owner_type <> 'profile' OR c.category NOT IN ('SKILLS', 'MENTORSHIP') THEN
    -- Compétence retirée, plus confirmée ou passée dans une autre catégorie : le service se met en pause.
    UPDATE public.services SET is_active = false, updated_at = now()
    WHERE id = s_id AND is_active AND NOT is_deleted;
    RETURN s_id;
  END IF;

  IF s_id IS NULL THEN
    -- Déjà adossée à un service que la personne a publié elle-même : rien à créer.
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(c.evidence, '[]'::jsonb)) e
               WHERE e->>'kind' = 'service' AND e->>'url' LIKE '/services/%') THEN
      RETURN NULL;
    END IF;
    INSERT INTO public.services (
      title, description, provider_user_id, owner_type, owner_id, duration_minutes, price_amount,
      service_type, online_location_type, location_type, is_active, is_draft, source_capability_id
    ) VALUES (
      left(c.label, 120), nullif(btrim(coalesce(c.description, '')), ''), c.owner_id, 'USER', c.owner_id, 60, 0,
      'online_call', 'JITSI', 'online', true, false, c.id
    ) RETURNING id INTO s_id;
    s_deleted := false;
  ELSIF s_deleted THEN
    -- La personne a supprimé ce service : ne jamais le recréer.
    RETURN s_id;
  ELSE
    UPDATE public.services SET is_active = true, updated_at = now() WHERE id = s_id AND NOT is_active;
  END IF;

  url := '/services/' || s_id::text;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(c.evidence, '[]'::jsonb)) e WHERE e->>'url' = url) THEN
    UPDATE public.capabilities
    SET evidence = coalesce(evidence, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('kind', 'service', 'title', c.label, 'url', url))
    WHERE id = c.id;
  END IF;
  RETURN s_id;
END $$;
REVOKE ALL ON FUNCTION public.ensure_capability_service(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_capability_service(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.capabilities_service_sync()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- ensure_capability_service réécrit les preuves de la compétence : ne pas repartir de ce second passage.
  IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF;
  PERFORM public.ensure_capability_service(NEW.id);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_capabilities_service_sync ON public.capabilities;
CREATE TRIGGER trg_capabilities_service_sync
  AFTER INSERT OR UPDATE OF status, category, evidence ON public.capabilities
  FOR EACH ROW EXECUTE FUNCTION public.capabilities_service_sync();

-- Compétence supprimée : son service se met en pause (le lien tombe ensuite avec ON DELETE SET NULL).
CREATE OR REPLACE FUNCTION public.capabilities_service_pause()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.services SET is_active = false, updated_at = now()
  WHERE source_capability_id = OLD.id AND is_active AND NOT is_deleted;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS trg_capabilities_service_pause ON public.capabilities;
CREATE TRIGGER trg_capabilities_service_pause
  BEFORE DELETE ON public.capabilities
  FOR EACH ROW EXECUTE FUNCTION public.capabilities_service_pause();

-- Service supprimé par la personne : la compétence ne pointe plus vers lui (sinon « Voir le service » mène à une
-- page supprimée).
CREATE OR REPLACE FUNCTION public.services_skill_unlink()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.source_capability_id IS NOT NULL AND NEW.is_deleted AND NOT OLD.is_deleted THEN
    UPDATE public.capabilities
    SET evidence = coalesce((SELECT jsonb_agg(e) FROM jsonb_array_elements(evidence) e
                             WHERE e->>'url' IS DISTINCT FROM '/services/' || NEW.id::text), '[]'::jsonb)
    WHERE id = NEW.source_capability_id;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_services_skill_unlink ON public.services;
CREATE TRIGGER trg_services_skill_unlink
  AFTER UPDATE OF is_deleted ON public.services
  FOR EACH ROW EXECUTE FUNCTION public.services_skill_unlink();

-- Toute demande sur un service né d'une compétence attend la réponse de la personne : ni confirmation
-- automatique, ni lien d'appel, ni paiement, et le prestataire est celui du service.
CREATE OR REPLACE FUNCTION public.bookings_skill_service_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.services%ROWTYPE;
BEGIN
  SELECT * INTO s FROM public.services WHERE id = NEW.service_id;
  IF FOUND AND s.source_capability_id IS NOT NULL AND coalesce(s.price_amount, 0) = 0 THEN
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
DROP TRIGGER IF EXISTS trg_bookings_skill_service_guard ON public.bookings;
CREATE TRIGGER trg_bookings_skill_service_guard
  BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.bookings_skill_service_guard();

-- Compétences déjà confirmées : leur service, une fois.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.capabilities
           WHERE owner_type = 'profile' AND status = 'confirmed' AND category IN ('SKILLS', 'MENTORSHIP')
  LOOP
    PERFORM public.ensure_capability_service(r.id);
  END LOOP;
END $$;
