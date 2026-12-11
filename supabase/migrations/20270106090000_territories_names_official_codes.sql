-- Territoires : noms traduits et code officiel unique.
--
-- 1. `name` reste le nom de référence, dans la langue du lieu (Wallonie, Bruxelles, España…) ;
--    `name_i18n` ({fr, en}) porte ses traductions, affichées selon la langue de l'interface.
-- 2. `official_code` identifie un territoire administratif : ISO 3166-1 pour un pays (FR), ISO 3166-2 pour
--    une région, une province ou un département (FR-BFC, FR-89, BE-WAL), code national préfixé du pays pour
--    une commune (FR:89206, INSEE ; BE:92094, INS). Unique parmi les territoires non supprimés : on ne peut
--    plus créer deux fois la même région, et l'assistant range une commune sous son département, sa région
--    ou son pays d'après ces codes. Les biorégions et les périmètres libres n'en ont pas.

ALTER TABLE public.territories
  ADD COLUMN IF NOT EXISTS name_i18n jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS official_code text;

ALTER TABLE public.territories DROP CONSTRAINT IF EXISTS territories_name_i18n_object;
ALTER TABLE public.territories ADD CONSTRAINT territories_name_i18n_object
  CHECK (jsonb_typeof(name_i18n) = 'object');

ALTER TABLE public.territories DROP CONSTRAINT IF EXISTS territories_official_code_format;
ALTER TABLE public.territories ADD CONSTRAINT territories_official_code_format
  CHECK (official_code IS NULL OR official_code ~ '^[A-Z]{2}(-[A-Z0-9]{1,3})?$' OR official_code ~ '^[A-Z]{2}:[A-Z0-9]{1,10}$');

CREATE UNIQUE INDEX IF NOT EXISTS territories_official_code_unique
  ON public.territories (official_code)
  WHERE official_code IS NOT NULL AND NOT is_deleted;

COMMENT ON COLUMN public.territories.name IS 'Nom de référence, dans la langue du lieu.';
COMMENT ON COLUMN public.territories.name_i18n IS 'Traductions du nom : {"fr": "...", "en": "..."}.';
COMMENT ON COLUMN public.territories.official_code IS 'ISO 3166-1 (pays), ISO 3166-2 (région, province, département) ou code national préfixé (FR:89206) ; unique parmi les territoires non supprimés.';
