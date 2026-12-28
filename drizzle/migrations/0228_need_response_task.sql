-- Réponse acceptée → tâche dans « Travail » (décision de PA, 2026-12-28).
-- Quand les responsables acceptent une réponse à un besoin (decide_quest_proposal → quest_proposal_after_decision),
-- une sous-tâche de la quête est créée au titre du besoin, avec le texte de la proposition, confiée à la porteuse et
-- aux co-répondants qui ont accepté, et reliée au besoin et à la réponse dans quest_subtask_need_links. Une seule par
-- réponse ; rien pour une réponse portée par une entité sans personne engagée. La tâche se coche comme les autres
-- (même contribution en temps) ; la cocher marque aussi la réponse « réalisée » quand c'est une partie qui coche.
-- Aucun verrou sur une table existante (leçon du 55P03 du 28/12) : une table à part, sans clé étrangère, et seule la
-- fonction du déclencheur est reprise (le déclencheur lui-même ne change pas).
-- quest_subtasks.assignee_user_ids est un tableau de textes : les identifiants y sont convertis (::text[]).
-- Retour arrière : supabase/rollbacks/20270119600000_need_response_task.sql.

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.quest_subtask_need_links (
  subtask_id uuid PRIMARY KEY,
  quest_id uuid NOT NULL,
  need_id uuid NOT NULL,
  proposal_id uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quest_subtask_need_links_quest_idx ON public.quest_subtask_need_links (quest_id);
COMMENT ON TABLE public.quest_subtask_need_links IS
  'Sous-tâche née d''une réponse acceptée à un besoin. Écrite seulement par need_response_create_task ; lisible par qui lit la sous-tâche.';
ALTER TABLE public.quest_subtask_need_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quest_subtask_need_links FROM anon, authenticated;
GRANT SELECT ON public.quest_subtask_need_links TO anon, authenticated;
GRANT ALL ON public.quest_subtask_need_links TO service_role;
DROP POLICY IF EXISTS "Readers of the subtask read its need" ON public.quest_subtask_need_links;
CREATE POLICY "Readers of the subtask read its need" ON public.quest_subtask_need_links FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.quest_subtasks s WHERE s.id = subtask_id));

-- Appelée par quest_proposal_after_decision seulement (pas de droit d'exécution pour les comptes).
CREATE OR REPLACE FUNCTION public.need_response_create_task(p_proposal_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p quest_proposals%ROWTYPE;
  n quest_needs%ROWTYPE;
  v_people uuid[];
  v_lead uuid;
  v_task uuid;
BEGIN
  SELECT * INTO p FROM quest_proposals WHERE id = p_proposal_id;
  IF p.id IS NULL OR p.need_id IS NULL OR p.status <> 'ACCEPTED' THEN RETURN NULL; END IF;
  SELECT subtask_id INTO v_task FROM quest_subtask_need_links WHERE proposal_id = p.id;
  IF v_task IS NOT NULL THEN RETURN v_task; END IF;
  SELECT * INTO n FROM quest_needs WHERE id = p.need_id;
  IF n.id IS NULL THEN RETURN NULL; END IF;
  v_people := public.need_response_engaged(p.id);
  IF coalesce(array_length(v_people, 1), 0) = 0 THEN RETURN NULL; END IF;
  v_lead := coalesce(public.need_response_porteuse(p.id), v_people[1]);
  INSERT INTO quest_subtasks (quest_id, title, description, status, assignee_user_id, assignee_user_ids, order_index)
  VALUES (p.quest_id, left(coalesce(nullif(btrim(n.title), ''), nullif(btrim(p.title), ''), 'Besoin'), 200),
          nullif(btrim(left(coalesce(p.description, ''), 4000)), ''), 'TODO', v_lead, v_people::text[],
          coalesce((SELECT max(s.order_index) + 1 FROM quest_subtasks s WHERE s.quest_id = p.quest_id), 0))
  RETURNING id INTO v_task;
  INSERT INTO quest_subtask_need_links (subtask_id, quest_id, need_id, proposal_id)
  VALUES (v_task, p.quest_id, n.id, p.id);
  RETURN v_task;
END $$;
REVOKE ALL ON FUNCTION public.need_response_create_task(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.need_response_create_task(uuid) TO service_role;

-- quest_proposal_after_decision reprise de 20270119200000 : deux lignes ajoutées après l'inscription au registre.
CREATE OR REPLACE FUNCTION public.quest_proposal_after_decision()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid;
BEGIN
  IF OLD.status <> 'PENDING' OR NEW.status = 'PENDING' THEN RETURN NULL; END IF;
  UPDATE quest_proposal_responders SET status = 'expired', responded_at = now()
   WHERE proposal_id = NEW.id AND status = 'invited';
  IF NEW.status = 'ACCEPTED' THEN
    FOREACH v_user IN ARRAY public.need_response_engaged(NEW.id) LOOP
      PERFORM public.need_response_register(NEW.quest_id, v_user);
    END LOOP;
    -- Une tâche dans « Travail », confiée aux personnes engagées et reliée au besoin (PA, 28/12).
    PERFORM public.need_response_create_task(NEW.id);
  END IF;
  RETURN NULL;
END $$;

NOTIFY pgrst, 'reload schema';
