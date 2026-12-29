-- Retour en arrière de 20270119650000_quest_contracts_recursion.sql : remet les règles de lecture de drizzle 0003.
-- Attention : ces règles se citent l'une l'autre, la lecture des contrats répond de nouveau 42P17 (récursion infinie).
-- is_quest_member reste : elle existait en production avant (drizzle 0003).

SET LOCAL lock_timeout = '5s';

DROP POLICY IF EXISTS "Quest members read contracts" ON public.quest_contracts;
CREATE POLICY "Quest members read contracts" ON public.quest_contracts FOR SELECT TO authenticated
  USING (public.is_quest_member(quest_id, auth.uid()) OR created_by = auth.uid()
    OR EXISTS (SELECT 1 FROM contract_signatories s WHERE s.contract_id = quest_contracts.id AND s.user_id = auth.uid()));
DROP POLICY IF EXISTS "Quest members read signatories" ON public.contract_signatories;
CREATE POLICY "Quest members read signatories" ON public.contract_signatories FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM quest_contracts c WHERE c.id = contract_id AND public.is_quest_member(c.quest_id, auth.uid())));
DROP POLICY IF EXISTS "Quest members read amendments" ON public.contract_amendments;
CREATE POLICY "Quest members read amendments" ON public.contract_amendments FOR SELECT TO authenticated
  USING (proposed_by = auth.uid() OR EXISTS (SELECT 1 FROM quest_contracts c WHERE c.id = contract_id AND public.is_quest_member(c.quest_id, auth.uid()))
    OR EXISTS (SELECT 1 FROM contract_signatories s WHERE s.contract_id = contract_amendments.contract_id AND s.user_id = auth.uid()));
DROP POLICY IF EXISTS "Quest members read amendment votes" ON public.amendment_votes;
CREATE POLICY "Quest members read amendment votes" ON public.amendment_votes FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM contract_amendments a JOIN quest_contracts c ON c.id = a.contract_id
    WHERE a.id = amendment_id AND (public.is_quest_member(c.quest_id, auth.uid())
      OR EXISTS (SELECT 1 FROM contract_signatories s WHERE s.contract_id = c.id AND s.user_id = auth.uid()))));

DROP FUNCTION IF EXISTS public.is_contract_signatory(uuid, uuid);
DROP FUNCTION IF EXISTS public.contract_amendment_contract_id(uuid);

NOTIFY pgrst, 'reload schema';
