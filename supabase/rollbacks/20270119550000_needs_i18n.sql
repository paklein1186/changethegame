-- Retour arrière de 20270119550000_needs_i18n.sql
DROP TRIGGER IF EXISTS trg_reset_need_translations ON public.quest_needs;
DROP TRIGGER IF EXISTS trg_reset_need_translations ON public.need_suggestions;
DROP FUNCTION IF EXISTS public.reset_need_translations();
DROP INDEX IF EXISTS public.quest_needs_untranslated_idx;
ALTER TABLE public.quest_needs DROP COLUMN IF EXISTS title_i18n, DROP COLUMN IF EXISTS description_i18n;
ALTER TABLE public.need_suggestions DROP COLUMN IF EXISTS label_i18n, DROP COLUMN IF EXISTS reason_i18n;
