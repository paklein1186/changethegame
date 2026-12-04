-- Retour en arrière de 20261224090000_quest_completion.sql (les statuts « terminée » déjà posés restent).
DROP FUNCTION IF EXISTS public.complete_quest(uuid, uuid[]);
DROP FUNCTION IF EXISTS public.quest_completion_candidates(uuid);
DROP TABLE IF EXISTS public.quest_completion_credits;
