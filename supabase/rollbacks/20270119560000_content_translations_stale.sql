-- Retour arrière de 20270119560000_content_translations_stale.sql
DROP TRIGGER IF EXISTS trg_clear_content_translations ON public.quests;
DROP TRIGGER IF EXISTS trg_clear_content_translations ON public.quest_needs;
DROP TRIGGER IF EXISTS trg_clear_content_translations ON public.guilds;
DROP TRIGGER IF EXISTS trg_clear_content_translations ON public.companies;
DROP TRIGGER IF EXISTS trg_clear_content_translations ON public.profiles;
DROP TRIGGER IF EXISTS trg_clear_content_translations ON public.feed_posts;
DROP FUNCTION IF EXISTS public.clear_content_translations();
