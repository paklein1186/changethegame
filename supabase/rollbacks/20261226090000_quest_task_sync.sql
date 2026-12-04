-- Retour en arrière de 20261226090000_quest_task_sync.sql. Les retraits mémorisés sont effacés ; les tâches restent.
DROP TRIGGER IF EXISTS trg_track_quest_withdrawal ON public.quest_participants;
DROP FUNCTION IF EXISTS public.track_quest_withdrawal();
DROP POLICY IF EXISTS "Participants can leave a quest" ON public.quest_participants;
DROP TABLE IF EXISTS public.quest_register_optouts;
DROP TRIGGER IF EXISTS trg_quest_subtasks_touch ON public.quest_subtasks;
DROP FUNCTION IF EXISTS public.quest_subtasks_touch();
DROP INDEX IF EXISTS public.idx_quest_subtasks_quest_updated;
ALTER TABLE public.quest_subtasks DROP COLUMN IF EXISTS external_synced_at;
