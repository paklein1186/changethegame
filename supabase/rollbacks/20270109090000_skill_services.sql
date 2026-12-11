-- Annule 20270109090000_skill_services.sql.
-- Les services déjà créés depuis des compétences restent en place (ce sont des services ordinaires une fois le
-- lien retiré) ; pour les retirer aussi, les supprimer avant d'enlever la colonne :
--   UPDATE public.services SET is_deleted = true, deleted_at = now() WHERE source_capability_id IS NOT NULL;
DROP TRIGGER IF EXISTS trg_bookings_skill_service_guard ON public.bookings;
DROP FUNCTION IF EXISTS public.bookings_skill_service_guard();
DROP TRIGGER IF EXISTS trg_services_skill_unlink ON public.services;
DROP FUNCTION IF EXISTS public.services_skill_unlink();
DROP TRIGGER IF EXISTS trg_capabilities_service_pause ON public.capabilities;
DROP FUNCTION IF EXISTS public.capabilities_service_pause();
DROP TRIGGER IF EXISTS trg_capabilities_service_sync ON public.capabilities;
DROP FUNCTION IF EXISTS public.capabilities_service_sync();
DROP FUNCTION IF EXISTS public.ensure_capability_service(uuid);
DROP INDEX IF EXISTS public.services_source_capability_uniq;
ALTER TABLE public.services DROP COLUMN IF EXISTS source_capability_id;
