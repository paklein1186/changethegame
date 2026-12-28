-- Besoins dans la langue de l'interface (décision de PA, 2026-12-28) : comme les compétences, un besoin garde son
-- texte d'origine (title, description ; label, reason pour un besoin supposé) et reçoit ses traductions {fr, en},
-- écrites par opportunity-engine avec la clé de service. L'écran montre la langue de l'interface, l'original sinon.
-- Quand l'auteur réécrit son texte, les traductions de ce texte sont effacées : le moteur les refait au passage suivant,
-- plutôt que d'afficher une traduction d'un texte qui n'existe plus.

ALTER TABLE public.quest_needs
  ADD COLUMN IF NOT EXISTS title_i18n jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS description_i18n jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.need_suggestions
  ADD COLUMN IF NOT EXISTS label_i18n jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS reason_i18n jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.quest_needs.title_i18n IS 'Traductions {fr, en} du titre, écrites par opportunity-engine ; effacées quand le titre change.';
COMMENT ON COLUMN public.need_suggestions.label_i18n IS 'Traductions {fr, en} du libellé, écrites par opportunity-engine ; effacées quand le libellé change.';

CREATE OR REPLACE FUNCTION public.reset_need_translations()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'quest_needs' THEN
    IF NEW.title IS DISTINCT FROM OLD.title AND NEW.title_i18n IS NOT DISTINCT FROM OLD.title_i18n THEN
      NEW.title_i18n := '{}'::jsonb;
    END IF;
    IF NEW.description IS DISTINCT FROM OLD.description AND NEW.description_i18n IS NOT DISTINCT FROM OLD.description_i18n THEN
      NEW.description_i18n := '{}'::jsonb;
    END IF;
  ELSE
    IF NEW.label IS DISTINCT FROM OLD.label AND NEW.label_i18n IS NOT DISTINCT FROM OLD.label_i18n THEN
      NEW.label_i18n := '{}'::jsonb;
    END IF;
    IF NEW.reason IS DISTINCT FROM OLD.reason AND NEW.reason_i18n IS NOT DISTINCT FROM OLD.reason_i18n THEN
      NEW.reason_i18n := '{}'::jsonb;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_reset_need_translations ON public.quest_needs;
CREATE TRIGGER trg_reset_need_translations BEFORE UPDATE ON public.quest_needs
  FOR EACH ROW EXECUTE FUNCTION public.reset_need_translations();
DROP TRIGGER IF EXISTS trg_reset_need_translations ON public.need_suggestions;
CREATE TRIGGER trg_reset_need_translations BEFORE UPDATE ON public.need_suggestions
  FOR EACH ROW EXECUTE FUNCTION public.reset_need_translations();

-- Le moteur cherche ce qui reste à traduire parmi les besoins ouverts.
CREATE INDEX IF NOT EXISTS quest_needs_untranslated_idx ON public.quest_needs (created_at DESC)
  WHERE (title_i18n->>'fr') IS NULL OR (title_i18n->>'en') IS NULL;
