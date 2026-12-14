-- Retour en arrière de supabase/migrations/20270117160000_leave_quest_task.sql.
DROP FUNCTION IF EXISTS public.leave_quest_task(uuid);
NOTIFY pgrst, 'reload schema';
