-- Besoins supposés (décisions de PA, 2026-12-18) : 5 au plus par quête, seulement les quêtes que la personne mène
-- dans Mon espace › Mon assistant (un admin plateforme en voyait environ 800, venus de tout le site), et la
-- possibilité d'arrêter les suggestions d'une quête ou d'en demander d'autres.

-- 1. Quêtes dont les responsables ne veulent plus de suggestions. Le moteur (clé de service) les saute ; « Proposer
--    d'autres besoins » retire la ligne avant de relancer l'analyse.
CREATE TABLE IF NOT EXISTS public.need_suggestion_optouts (
  quest_id uuid PRIMARY KEY REFERENCES public.quests(id) ON DELETE CASCADE,
  decided_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.need_suggestion_optouts IS
  'Quêtes pour lesquelles l''assistant ne propose plus de besoins supposés (décision d''un responsable de la quête).';
ALTER TABLE public.need_suggestion_optouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.need_suggestion_optouts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.need_suggestion_optouts TO authenticated;
GRANT ALL ON public.need_suggestion_optouts TO service_role;
DROP POLICY IF EXISTS "Need suggestion optouts: quest managers" ON public.need_suggestion_optouts;
CREATE POLICY "Need suggestion optouts: quest managers" ON public.need_suggestion_optouts FOR ALL TO authenticated
  USING (public.is_quest_manager(quest_id, (SELECT auth.uid())))
  WITH CHECK (public.is_quest_manager(quest_id, (SELECT auth.uid())) AND decided_by = (SELECT auth.uid()));

-- 2. Jamais plus de 5 suggestions en attente par quête, ni sur une quête arrêtée : filet sous le moteur, qui en
--    garde déjà 5 au plus. Une ligne de trop est ignorée sans erreur.
CREATE OR REPLACE FUNCTION public.guard_need_suggestion_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'suggested' AND (
       EXISTS (SELECT 1 FROM need_suggestion_optouts o WHERE o.quest_id = NEW.quest_id)
       OR (SELECT count(*) FROM need_suggestions s WHERE s.quest_id = NEW.quest_id AND s.status = 'suggested') >= 5) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_need_suggestion_limit ON public.need_suggestions;
CREATE TRIGGER trg_guard_need_suggestion_limit BEFORE INSERT ON public.need_suggestions
  FOR EACH ROW EXECUTE FUNCTION public.guard_need_suggestion_limit();

-- 3. Ce qui attend aujourd'hui au-delà de 5 par quête est retiré : les écrits dans la quête d'abord, puis les plus
--    urgents, puis les plus récents. Ce ne sont que des suggestions de l'assistant ; acceptées et écartées restent.
DELETE FROM public.need_suggestions s
USING (
  SELECT id, row_number() OVER (PARTITION BY quest_id
    ORDER BY (kind = 'explicit') DESC, priority, created_at DESC) AS rang
  FROM public.need_suggestions WHERE status = 'suggested'
) r
WHERE s.id = r.id AND r.rang > 5;

-- 4. Mon espace › Mon assistant : les besoins supposés des quêtes que la personne mène elle-même (créatrice, lead,
--    admin de la guilde ou de l'organisation porteuse), pas celles de tout le site pour un admin plateforme. Même
--    périmètre que la ligne « besoins à valider » de Pi (is_quest_admin).
CREATE OR REPLACE FUNCTION public.my_need_suggestions()
RETURNS TABLE (id uuid, quest_id uuid, label text, category text, kind text, reason text, priority smallint, created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT s.id, s.quest_id, s.label, s.category, s.kind, s.reason, s.priority, s.created_at
  FROM need_suggestions s
  JOIN quests q ON q.id = s.quest_id
  WHERE s.status = 'suggested' AND NOT coalesce(q.is_deleted, false)
    AND public.is_quest_admin(q.id, (SELECT auth.uid()))
  ORDER BY s.created_at DESC
  LIMIT 2000
$$;
REVOKE ALL ON FUNCTION public.my_need_suggestions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_need_suggestions() TO authenticated;
