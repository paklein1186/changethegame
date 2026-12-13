-- Annule 20270115170000_service_formats.sql. Les formats créés sont supprimés (marqués is_deleted), les
-- services nés d'une compétence restent ; remettre ensuite ensure_capability_service, services_skill_unlink,
-- bookings_skill_service_guard et le déclencheur trg_capabilities_service_sync de 20270114100000_skill_services.sql.
DROP TRIGGER IF EXISTS trg_guard_service_format ON public.services;
DROP FUNCTION IF EXISTS public.guard_service_format();
DROP TRIGGER IF EXISTS trg_bookings_topic_guard ON public.bookings;
DROP FUNCTION IF EXISTS public.bookings_topic_guard();
DROP TRIGGER IF EXISTS trg_capabilities_formats_after_delete ON public.capabilities;
DROP FUNCTION IF EXISTS public.capabilities_formats_after_delete();
DROP FUNCTION IF EXISTS public.skim_capability_services(boolean);
UPDATE public.services SET is_deleted = true, is_active = false, deleted_at = now() WHERE format IS NOT NULL AND NOT is_deleted;
UPDATE public.capabilities SET evidence = coalesce((SELECT jsonb_agg(e) FROM jsonb_array_elements(evidence) e
  WHERE coalesce(e->>'url', '') NOT LIKE '%?sujet=%'), '[]'::jsonb) WHERE evidence::text LIKE '%?sujet=%';
DROP FUNCTION IF EXISTS public.ensure_person_formats(uuid);
ALTER TABLE public.bookings DROP COLUMN IF EXISTS topic_capability_id;
ALTER TABLE public.capabilities DROP COLUMN IF EXISTS own_service;
DROP INDEX IF EXISTS public.services_person_format_uniq;
ALTER TABLE public.services DROP COLUMN IF EXISTS format;
