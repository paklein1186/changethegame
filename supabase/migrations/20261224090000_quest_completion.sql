-- Terminer une quête et dire qui l'a réalisée. Décisions de PA (2026-12-04) :
--  * ses responsables la déclarent terminée (is_quest_admin : créateur, co-responsables, admins de la guilde
--    ou de l'organisation qui la porte, entités co-hôtes) ;
--  * « Réalisée par » est proposé (participants acceptés, sous-tâches faites, contributions déclarées) puis ajusté
--    par la personne qui clôt, parmi les personnes liées à la quête seulement : on ne crédite pas un inconnu ;
--  * rien n'est versé ici : les récompenses feront l'objet d'une fonction à part.

CREATE TABLE IF NOT EXISTS public.quest_completion_credits (
  quest_id uuid NOT NULL REFERENCES public.quests(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  added_by_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quest_id, user_id)
);
CREATE INDEX IF NOT EXISTS quest_completion_credits_user_idx ON public.quest_completion_credits (user_id);

ALTER TABLE public.quest_completion_credits ENABLE ROW LEVEL SECURITY;
-- Lisible par qui voit la quête en entier ; écrit seulement par complete_quest.
DROP POLICY IF EXISTS "Quest completion credits readable with the quest" ON public.quest_completion_credits;
CREATE POLICY "Quest completion credits readable with the quest" ON public.quest_completion_credits
  FOR SELECT USING (public.can_access_quest(quest_id));
REVOKE INSERT, UPDATE, DELETE ON public.quest_completion_credits FROM anon, authenticated;
GRANT SELECT ON public.quest_completion_credits TO anon, authenticated;

-- Personnes qui peuvent figurer dans « Réalisée par », avec ce qui les relie à la quête.
-- suggested : cochée d'office à la clôture.
CREATE OR REPLACE FUNCTION public.quest_completion_candidates(p_quest_id uuid)
RETURNS TABLE (user_id uuid, is_creator boolean, participant_status text, subtasks_done integer,
               contributions integer, suggested boolean, credited boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH q AS (
    SELECT id, created_by_user_id FROM quests
    WHERE id = p_quest_id AND NOT is_deleted AND public.is_quest_admin(id, (SELECT auth.uid()))
  ),
  links AS (
    SELECT q.created_by_user_id AS uid FROM q
    UNION SELECT p.user_id FROM quest_participants p JOIN q ON q.id = p.quest_id
      WHERE upper(p.status) IN ('ACCEPTED', 'APPROVED', 'PENDING')
    UNION SELECT s.completed_by_user_id FROM quest_subtasks s JOIN q ON q.id = s.quest_id
    UNION SELECT s.assignee_user_id FROM quest_subtasks s JOIN q ON q.id = s.quest_id
    UNION SELECT a.uid::uuid FROM quest_subtasks s JOIN q ON q.id = s.quest_id,
      unnest(coalesce(s.assignee_user_ids, '{}'::text[])) AS a(uid)
      WHERE a.uid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    UNION SELECT c.user_id FROM contribution_logs c JOIN q ON q.id = c.quest_id
      WHERE lower(coalesce(c.status, '')) NOT IN ('rejected', 'refused', 'cancelled')
    UNION SELECT k.user_id FROM quest_completion_credits k JOIN q ON q.id = k.quest_id
  ),
  facts AS (
    SELECT l.uid,
      l.uid = (SELECT created_by_user_id FROM q) AS is_creator,
      (SELECT upper(p.status) FROM quest_participants p WHERE p.quest_id = p_quest_id AND p.user_id = l.uid
        ORDER BY (upper(p.status) IN ('ACCEPTED', 'APPROVED')) DESC LIMIT 1) AS participant_status,
      (SELECT count(*) FROM quest_subtasks s WHERE s.quest_id = p_quest_id AND s.status = 'DONE'
        AND (s.completed_by_user_id = l.uid OR s.assignee_user_id = l.uid
             OR l.uid::text = ANY(coalesce(s.assignee_user_ids, '{}'::text[]))))::integer AS subtasks_done,
      (SELECT count(*) FROM contribution_logs c WHERE c.quest_id = p_quest_id AND c.user_id = l.uid
        AND lower(coalesce(c.status, '')) NOT IN ('rejected', 'refused', 'cancelled'))::integer AS contributions,
      EXISTS (SELECT 1 FROM quest_completion_credits k WHERE k.quest_id = p_quest_id AND k.user_id = l.uid) AS credited
    FROM links l WHERE l.uid IS NOT NULL
  )
  SELECT uid, is_creator, participant_status, subtasks_done, contributions,
    (is_creator OR coalesce(participant_status IN ('ACCEPTED', 'APPROVED'), false) OR subtasks_done > 0 OR contributions > 0),
    credited
  FROM facts
$$;

-- Déclare la quête terminée et fixe « Réalisée par ». Rejouable : une quête déjà terminée peut voir sa liste corrigée.
CREATE OR REPLACE FUNCTION public.complete_quest(p_quest_id uuid, p_user_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status text;
  v_stranger uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_quest_admin(p_quest_id, v_uid) THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête peuvent la déclarer terminée' USING ERRCODE = '42501';
  END IF;
  SELECT status::text INTO v_status FROM quests WHERE id = p_quest_id AND NOT is_deleted;
  IF v_status IS NULL THEN RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002'; END IF;
  IF v_status = 'CANCELLED' THEN RAISE EXCEPTION 'Une quête annulée ne peut pas être terminée' USING ERRCODE = '22023'; END IF;
  IF coalesce(array_length(p_user_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'Indiquez au moins une personne qui a réalisé la quête' USING ERRCODE = '22023';
  END IF;

  SELECT u INTO v_stranger FROM unnest(p_user_ids) AS u
  WHERE u NOT IN (SELECT c.user_id FROM public.quest_completion_candidates(p_quest_id) c) LIMIT 1;
  IF v_stranger IS NOT NULL THEN
    RAISE EXCEPTION 'Cette personne n''est pas liée à la quête' USING ERRCODE = '22023';
  END IF;

  DELETE FROM quest_completion_credits WHERE quest_id = p_quest_id AND user_id <> ALL (p_user_ids);
  INSERT INTO quest_completion_credits (quest_id, user_id, added_by_user_id)
  SELECT DISTINCT p_quest_id, u, v_uid FROM unnest(p_user_ids) AS u
  ON CONFLICT (quest_id, user_id) DO NOTHING;

  IF v_status <> 'COMPLETED' THEN
    UPDATE quests SET status = 'COMPLETED', is_draft = false WHERE id = p_quest_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.quest_completion_candidates(uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.complete_quest(uuid, uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.quest_completion_candidates(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.complete_quest(uuid, uuid[]) TO authenticated, service_role;
