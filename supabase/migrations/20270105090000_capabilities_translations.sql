-- Compétences traduites (demande de PA, 10/12) : chaque capacité garde son libellé d'origine (`label`, qui sert à
-- reconnaître une capacité déjà connue) et reçoit ses traductions, par langue de l'interface :
--   label_i18n = {"fr": "...", "en": "..."}, description_i18n = {"fr": "...", "en": "..."}.
-- Le moteur (opportunity-engine) les écrit en analysant et complète celles qui manquent (ajouts à la main compris) ;
-- l'écran affiche la langue de l'interface, sinon le libellé d'origine.
-- Retour arrière : supabase/rollbacks/20270105090000_capabilities_translations.sql

ALTER TABLE public.capabilities
  ADD COLUMN IF NOT EXISTS label_i18n jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS description_i18n jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.capabilities DROP CONSTRAINT IF EXISTS capabilities_i18n_objects;
ALTER TABLE public.capabilities ADD CONSTRAINT capabilities_i18n_objects
  CHECK (jsonb_typeof(label_i18n) = 'object' AND jsonb_typeof(description_i18n) = 'object');

-- Lecture colonne par colonne (jamais les vecteurs) : les traductions s'ajoutent à la liste.
GRANT SELECT (label_i18n, description_i18n) ON public.capabilities TO authenticated;
