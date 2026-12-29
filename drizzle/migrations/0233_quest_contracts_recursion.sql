-- Contrats de quête : la lecture répondait « récursion infinie » (42P17) à tout compte connecté.
--
-- Constaté en production le 2026-12-29 (lecture seule, compte connecté) : quest_contracts, contract_signatories,
-- contract_amendments et amendment_votes répondaient toutes 500 « infinite recursion detected in policy ». Les règles
-- de lecture posées par drizzle 0003 se citent l'une l'autre : celle des contrats lit les signataires, celle des
-- signataires lit les contrats. Postgres refuse alors toute requête sur ces tables, si bien que l'onglet Contrat, sa
-- création, les avenants, la sortie d'un contributeur, la répartition et le tableau des contributions échouaient
-- (souvent sans message, l'écran ignorant l'erreur).
--
-- La règle ne change pas : lisent un contrat les membres de la quête (is_quest_member), son auteur et ses
-- signataires ; un signataire lit sa ligne, les membres celles de la quête ; avenants et votes de même ; les règles
-- restrictives de 20261231090000 (accès au contenu de la quête) restent en plus. Seul le calcul change : les liens
-- entre tables passent par des fonctions SECURITY DEFINER, qui lisent sans repasser par les règles.
-- is_quest_member est reprise telle quelle de drizzle 0003 (absente de supabase/migrations), pour que les deux
-- historiques aient la même fonction.
--
-- Pas de colonne, d'index, de déclencheur ni de donnée touchés ; les règles se remplacent sur des tables que plus
-- aucune requête ne lit (elles échouent toutes).
-- Retour en arrière : supabase/rollbacks/20270119650000_quest_contracts_recursion.sql.

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.is_quest_member(_quest_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND (
    public.has_role(_uid,'admin') OR public.has_role(_uid,'superadmin')
    OR EXISTS (SELECT 1 FROM quests q WHERE q.id = _quest_id AND q.created_by_user_id = _uid)
    OR EXISTS (SELECT 1 FROM quest_participants p WHERE p.quest_id = _quest_id AND p.user_id = _uid)
    OR EXISTS (SELECT 1 FROM contribution_logs c WHERE c.quest_id = _quest_id AND c.user_id = _uid)
  )
$$;

CREATE OR REPLACE FUNCTION public.is_contract_signatory(_contract_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND EXISTS (
    SELECT 1 FROM contract_signatories s WHERE s.contract_id = _contract_id AND s.user_id = _uid
  )
$$;

CREATE OR REPLACE FUNCTION public.contract_amendment_contract_id(_amendment_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT contract_id FROM contract_amendments WHERE id = _amendment_id
$$;

REVOKE ALL ON FUNCTION public.is_contract_signatory(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.contract_amendment_contract_id(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_contract_signatory(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.contract_amendment_contract_id(uuid) TO authenticated, service_role;

-- Contrats
DROP POLICY IF EXISTS "Read contracts" ON public.quest_contracts;
DROP POLICY IF EXISTS "Quest members read contracts" ON public.quest_contracts;
CREATE POLICY "Quest members read contracts" ON public.quest_contracts FOR SELECT TO authenticated
  USING (public.is_quest_member(quest_id, (SELECT auth.uid()))
         OR created_by = (SELECT auth.uid())
         OR public.is_contract_signatory(id, (SELECT auth.uid())));

-- Signataires
DROP POLICY IF EXISTS "Read signatories" ON public.contract_signatories;
DROP POLICY IF EXISTS "Quest members read signatories" ON public.contract_signatories;
CREATE POLICY "Quest members read signatories" ON public.contract_signatories FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid())
         OR public.is_quest_member(public.quest_contract_quest_id(contract_id), (SELECT auth.uid())));

-- Avenants
DROP POLICY IF EXISTS "Read amendments" ON public.contract_amendments;
DROP POLICY IF EXISTS "Quest members read amendments" ON public.contract_amendments;
CREATE POLICY "Quest members read amendments" ON public.contract_amendments FOR SELECT TO authenticated
  USING (proposed_by = (SELECT auth.uid())
         OR public.is_quest_member(public.quest_contract_quest_id(contract_id), (SELECT auth.uid()))
         OR public.is_contract_signatory(contract_id, (SELECT auth.uid())));

-- Votes sur les avenants
DROP POLICY IF EXISTS "Read amendment votes" ON public.amendment_votes;
DROP POLICY IF EXISTS "Quest members read amendment votes" ON public.amendment_votes;
CREATE POLICY "Quest members read amendment votes" ON public.amendment_votes FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid())
         OR public.is_quest_member(public.contract_amendment_quest_id(amendment_id), (SELECT auth.uid()))
         OR public.is_contract_signatory(public.contract_amendment_contract_id(amendment_id), (SELECT auth.uid())));

NOTIFY pgrst, 'reload schema';
