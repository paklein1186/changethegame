-- Retour arrière de 20270105090000_capabilities_translations.sql : les traductions sont perdues,
-- l'écran retombe sur le libellé d'origine.
ALTER TABLE public.capabilities DROP CONSTRAINT IF EXISTS capabilities_i18n_objects;
ALTER TABLE public.capabilities DROP COLUMN IF EXISTS label_i18n, DROP COLUMN IF EXISTS description_i18n;
