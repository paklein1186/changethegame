-- Annule 20270119360000_quest_participant_level_default.sql. Les niveaux déjà donnés restent.
DROP TRIGGER IF EXISTS trg_quest_participant_level_default ON public.quest_participants;
DROP FUNCTION IF EXISTS public.quest_participant_level_default();
