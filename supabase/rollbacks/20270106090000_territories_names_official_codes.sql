-- Annule 20270106090000_territories_names_official_codes.sql (les traductions et codes saisis sont perdus).
DROP INDEX IF EXISTS public.territories_official_code_unique;
ALTER TABLE public.territories DROP CONSTRAINT IF EXISTS territories_official_code_format;
ALTER TABLE public.territories DROP CONSTRAINT IF EXISTS territories_name_i18n_object;
ALTER TABLE public.territories DROP COLUMN IF EXISTS official_code, DROP COLUMN IF EXISTS name_i18n;
