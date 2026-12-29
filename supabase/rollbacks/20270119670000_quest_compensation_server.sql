-- Retour en arrière de 20270119670000_quest_compensation_server.sql : retire la fonction et remet les deux règles
-- d'écriture directe de contribution_compensations (20260310175423). Les compensations inscrites restent.
-- quest_compensation_requests est gardée (historique des demandes) ; la supprimer à part si besoin.

SET LOCAL lock_timeout = '5s';

DROP FUNCTION IF EXISTS public.record_quest_compensation(uuid, jsonb, text, text, text, uuid);

DROP POLICY IF EXISTS "Users can insert compensations" ON public.contribution_compensations;
CREATE POLICY "Users can insert compensations"
  ON public.contribution_compensations FOR INSERT TO authenticated
  WITH CHECK (compensated_by = auth.uid());
DROP POLICY IF EXISTS "Users can update their own compensations" ON public.contribution_compensations;
CREATE POLICY "Users can update their own compensations"
  ON public.contribution_compensations FOR UPDATE TO authenticated
  USING (compensated_by = auth.uid()) WITH CHECK (compensated_by = auth.uid());

NOTIFY pgrst, 'reload schema';
