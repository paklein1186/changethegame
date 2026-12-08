-- Retour en arrière de 20261231090000_quest_contracts_access.sql : règles d'origine des contrats de quête (mars 2026).
DROP TRIGGER IF EXISTS trg_activate_fully_signed_contract ON public.contract_signatories;
DROP FUNCTION IF EXISTS public.activate_fully_signed_contract();
DROP POLICY IF EXISTS "Quest access: contracts" ON public.quest_contracts;
DROP POLICY IF EXISTS "Quest access: create contracts" ON public.quest_contracts;
DROP POLICY IF EXISTS "Quest access: contract signatories" ON public.contract_signatories;
DROP POLICY IF EXISTS "Quest admins add signatories" ON public.contract_signatories;
DROP POLICY IF EXISTS "Quest access: signatories are quest members" ON public.contract_signatories;
DROP POLICY IF EXISTS "Quest access: contract amendments" ON public.contract_amendments;
DROP POLICY IF EXISTS "Quest access: propose amendments" ON public.contract_amendments;
DROP POLICY IF EXISTS "Quest access: amendment votes" ON public.amendment_votes;
DROP POLICY IF EXISTS "Quest access: cast amendment votes" ON public.amendment_votes;
DROP FUNCTION IF EXISTS public.quest_contract_member(uuid, uuid);
DROP FUNCTION IF EXISTS public.contract_amendment_quest_id(uuid);
DROP FUNCTION IF EXISTS public.quest_contract_quest_id(uuid);
NOTIFY pgrst, 'reload schema';
