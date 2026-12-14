-- Rendre une tâche qu'on porte (demande de l'assistant d'une personne, 2026-12-14) : le pendant de take_quest_task.
-- La règle de mise à jour des sous-tâches (« Quest owner, guild admin, or assignee can update subtasks ») n'a pas de
-- WITH CHECK : sa condition USING (auth.uid() = assignee_user_id) s'applique aussi à la ligne écrite. Une personne
-- assignée qui se retire ne la remplit plus, et seuls le créateur de la quête et les admins de sa guilde pouvaient donc
-- retirer quelqu'un d'une tâche. Cette fonction laisse la personne se retirer elle-même, et seulement elle-même :
--   la tâche doit lui être assignée, ne pas être faite, la quête ne pas être close ni en lecture seule pour elle
--   (quest_accepts_writes, comme toute écriture dans une quête) ;
--   elle sort de assignee_user_ids, et l'ancienne colonne assignee_user_id prend la première personne restante
--   (comme l'écran de la quête quand on retire un porteur).
-- Retour en arrière : supabase/rollbacks/20270117160000_leave_quest_task.sql.

CREATE OR REPLACE FUNCTION public.leave_quest_task(p_subtask_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  t record;
  v_left text[];
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  SELECT s.*, q.closed_at, q.is_deleted AS quest_deleted INTO t
  FROM quest_subtasks s JOIN quests q ON q.id = s.quest_id WHERE s.id = p_subtask_id FOR UPDATE OF s;
  IF NOT FOUND OR t.quest_deleted
     OR NOT (t.assignee_user_id = v_uid OR v_uid::text = ANY (coalesce(t.assignee_user_ids::text[], '{}'))) THEN
    RAISE EXCEPTION 'Tâche introuvable parmi les vôtres' USING ERRCODE = 'P0002';
  END IF;
  IF upper(coalesce(t.status, '')) = 'DONE' THEN RAISE EXCEPTION 'Cette tâche est déjà faite' USING ERRCODE = '22023'; END IF;
  IF NOT public.quest_accepts_writes(t.quest_id, v_uid) THEN
    RAISE EXCEPTION 'Quête close ou en lecture seule pour vous : rien n''a changé' USING ERRCODE = '42501';
  END IF;
  v_left := array_remove(coalesce(t.assignee_user_ids::text[], '{}'), v_uid::text);
  UPDATE quest_subtasks
    SET assignee_user_ids = v_left,
        assignee_user_id = CASE WHEN coalesce(array_length(v_left, 1), 0) = 0 THEN NULL
                                ELSE CASE WHEN v_left[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                          THEN v_left[1]::uuid END END,
        updated_at = now()
    WHERE id = p_subtask_id;
  RETURN jsonb_build_object('id', t.id, 'quest_id', t.quest_id, 'remaining_assignees', coalesce(array_length(v_left, 1), 0));
END $$;

REVOKE ALL ON FUNCTION public.leave_quest_task(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_quest_task(uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
