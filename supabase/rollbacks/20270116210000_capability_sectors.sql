-- Annule 20270116210000_capability_sectors.sql : les compétences perdent leur secteur.
DROP INDEX IF EXISTS public.capabilities_sector_idx;
ALTER TABLE public.capabilities DROP COLUMN IF EXISTS sector_checked_at;
ALTER TABLE public.capabilities DROP COLUMN IF EXISTS sector_confirmed;
ALTER TABLE public.capabilities DROP COLUMN IF EXISTS sector_topic_id;
