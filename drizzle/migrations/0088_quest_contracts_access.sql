-- Contrats de quête (module OCU) : accès et signataires.
--
-- Constaté le 8/12 (session du site) : créer un contrat avec les membres comme signataires échouait sans message.
-- La règle d'origine (mars 2026) n'acceptait qu'un signataire qui s'ajoute lui-même ; l'écran envoie tous les membres
-- d'un coup, donc tout l'envoi était refusé, et l'écran ignorait l'erreur. Le contrat partait sans signataires, ce
-- qui bloque la conversion du cadre en contrat.
-- Au passage : tout compte connecté lisait tous les contrats, signataires, avenants et votes, même d'une quête réservée
-- ou de l'équipe seule, et n'importe qui créait un contrat sur n'importe quelle quête.
--   1. Contrats, signataires, avenants et votes se lisent comme le contenu de la quête (chacun garde sa signature).
--   2. Un contrat se crée par les responsables de la quête (référent, lead, coordination).
--   3. Les responsables ajoutent les membres de la quête (contributeur et plus) comme signataires ; un membre arrivé plus tard peut s'ajouter
--      lui-même ; personne d'extérieur à la quête.
--   4. Quand toutes les personnes ont signé, le contrat devient actif dans la base : l'écran ne pouvait le faire que
--      si la dernière signature était celle de la personne qui l'avait créé.
-- Retour en arrière : supabase/rollbacks/20261231090000_quest_contracts_access.sql.

CREATE OR REPLACE FUNCTION public.quest_contract_quest_id(_contract_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT quest_id FROM quest_contracts WHERE id = _contract_id
$$;

CREATE OR REPLACE FUNCTION public.contract_amendment_quest_id(_amendment_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.quest_id FROM contract_amendments a JOIN quest_contracts c ON c.id = a.contract_id WHERE a.id = _amendment_id
$$;

-- Peut signer le contrat d'une quête : ses responsables et ses membres (contributeur et plus au registre ; le suivi ne
-- voit que la face).
CREATE OR REPLACE FUNCTION public.quest_contract_member(_quest_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user_id IS NOT NULL AND (public.is_quest_admin(_quest_id, _user_id) OR public.quest_register_level(_quest_id, _user_id) >= 3)
$$;

-- 1–2. Contrats
DROP POLICY IF EXISTS "Quest access: contracts" ON public.quest_contracts;
CREATE POLICY "Quest access: contracts" ON public.quest_contracts AS RESTRICTIVE FOR SELECT
  USING (public.can_access_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: create contracts" ON public.quest_contracts;
CREATE POLICY "Quest access: create contracts" ON public.quest_contracts AS RESTRICTIVE FOR INSERT
  WITH CHECK (public.is_quest_admin(quest_id, auth.uid()) OR public.is_platform_superadmin(auth.uid()));

-- 1, 3. Signataires
DROP POLICY IF EXISTS "Quest access: contract signatories" ON public.contract_signatories;
CREATE POLICY "Quest access: contract signatories" ON public.contract_signatories AS RESTRICTIVE FOR SELECT
  USING (user_id = auth.uid() OR public.can_access_quest(public.quest_contract_quest_id(contract_id)));
DROP POLICY IF EXISTS "Quest admins add signatories" ON public.contract_signatories;
CREATE POLICY "Quest admins add signatories" ON public.contract_signatories FOR INSERT TO authenticated
  WITH CHECK (public.is_quest_admin(public.quest_contract_quest_id(contract_id), auth.uid())
              OR public.is_platform_superadmin(auth.uid()));
DROP POLICY IF EXISTS "Quest access: signatories are quest members" ON public.contract_signatories;
CREATE POLICY "Quest access: signatories are quest members" ON public.contract_signatories AS RESTRICTIVE FOR INSERT
  WITH CHECK (public.quest_contract_member(public.quest_contract_quest_id(contract_id), user_id));

-- 1. Avenants et votes
DROP POLICY IF EXISTS "Quest access: contract amendments" ON public.contract_amendments;
CREATE POLICY "Quest access: contract amendments" ON public.contract_amendments AS RESTRICTIVE FOR SELECT
  USING (public.can_access_quest(public.quest_contract_quest_id(contract_id)));
DROP POLICY IF EXISTS "Quest access: propose amendments" ON public.contract_amendments;
CREATE POLICY "Quest access: propose amendments" ON public.contract_amendments AS RESTRICTIVE FOR INSERT
  WITH CHECK (public.can_access_quest(public.quest_contract_quest_id(contract_id)));
DROP POLICY IF EXISTS "Quest access: amendment votes" ON public.amendment_votes;
CREATE POLICY "Quest access: amendment votes" ON public.amendment_votes AS RESTRICTIVE FOR SELECT
  USING (public.can_access_quest(public.contract_amendment_quest_id(amendment_id)));
DROP POLICY IF EXISTS "Quest access: cast amendment votes" ON public.amendment_votes;
CREATE POLICY "Quest access: cast amendment votes" ON public.amendment_votes AS RESTRICTIVE FOR INSERT
  WITH CHECK (public.can_access_quest(public.contract_amendment_quest_id(amendment_id)));

-- 4. Toutes les signatures : contrat actif.
CREATE OR REPLACE FUNCTION public.activate_fully_signed_contract()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.signed_at IS NOT NULL AND OLD.signed_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM contract_signatories s WHERE s.contract_id = NEW.contract_id AND s.signed_at IS NULL) THEN
    UPDATE quest_contracts SET status = 'active', updated_at = now()
    WHERE id = NEW.contract_id AND status = 'pending_signatures';
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_activate_fully_signed_contract ON public.contract_signatories;
CREATE TRIGGER trg_activate_fully_signed_contract AFTER UPDATE OF signed_at ON public.contract_signatories
  FOR EACH ROW EXECUTE FUNCTION public.activate_fully_signed_contract();

REVOKE ALL ON FUNCTION public.activate_fully_signed_contract() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.quest_contract_quest_id(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.contract_amendment_quest_id(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.quest_contract_member(uuid, uuid) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
