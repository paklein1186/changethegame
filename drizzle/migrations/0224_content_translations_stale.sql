-- Traductions d'interface jamais périmées (PA, 2026-12-28) : quand le texte d'origine change, sa traduction en cache
-- (content_translations, écrite par translate-content avec la clé de service) est effacée, et la suivante est refaite
-- à partir du texte relu en base. Avant, un titre modifié gardait l'ancienne traduction indéfiniment.
-- Retour arrière : supabase/rollbacks/20270119560000_content_translations_stale.sql.
--
-- Première tentative refusée le 2026-12-28 (40P01, interblocage) : six DROP TRIGGER prenaient chacun le verrou
-- exclusif d'une table très lue, dans la même transaction. CREATE OR REPLACE TRIGGER ne prend que SHARE ROW EXCLUSIVE,
-- qui laisse passer les lectures, et lock_timeout fait échouer vite (et en entier) plutôt que d'attendre ou de bloquer.
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.clear_content_translations()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_type text := TG_ARGV[0];
  v_id text := to_jsonb(NEW) ->> TG_ARGV[1];
  v_changed text[] := '{}';
  i int;
BEGIN
  FOR i IN 2 .. TG_NARGS - 1 LOOP
    IF (to_jsonb(NEW) ->> TG_ARGV[i]) IS DISTINCT FROM (to_jsonb(OLD) ->> TG_ARGV[i]) THEN
      v_changed := v_changed || TG_ARGV[i];
    END IF;
  END LOOP;
  IF v_id IS NOT NULL AND cardinality(v_changed) > 0 THEN
    DELETE FROM content_translations
    WHERE entity_type = v_type AND entity_id::text = v_id AND field_name = ANY (v_changed);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.clear_content_translations() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER trg_clear_content_translations AFTER UPDATE ON public.quests
  FOR EACH ROW EXECUTE FUNCTION public.clear_content_translations('QUEST', 'id', 'title', 'description', 'ai_summary');
CREATE OR REPLACE TRIGGER trg_clear_content_translations AFTER UPDATE ON public.quest_needs
  FOR EACH ROW EXECUTE FUNCTION public.clear_content_translations('QUEST_NEED', 'id', 'title', 'description');
CREATE OR REPLACE TRIGGER trg_clear_content_translations AFTER UPDATE ON public.guilds
  FOR EACH ROW EXECUTE FUNCTION public.clear_content_translations('GUILD', 'id', 'name', 'description');
CREATE OR REPLACE TRIGGER trg_clear_content_translations AFTER UPDATE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.clear_content_translations('COMPANY', 'id', 'name', 'description');
CREATE OR REPLACE TRIGGER trg_clear_content_translations AFTER UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.clear_content_translations('PROFILE', 'user_id', 'bio');
CREATE OR REPLACE TRIGGER trg_clear_content_translations AFTER UPDATE ON public.feed_posts
  FOR EACH ROW EXECUTE FUNCTION public.clear_content_translations('FEED_POST', 'id', 'content');
