-- Audit d'appartenance, point 2 (suite) — 2026-12-15.
-- Les pods sont masqués partout côté écrans (décision de PA du 2026-12-15) : leurs tables et leurs fonctions restent,
-- rien n'est effacé ici. home_pending_actions() et my_journeys() n'ont aucune branche de pod : elles ne changent pas.
--
-- 1. Retirer un membre d'une organisation : jusqu'ici seuls la personne elle-même et un admin de la plateforme
--    pouvaient effacer une ligne de company_members (« Members can leave or admins can manage »), si bien que le
--    bouton « Exclure » des réglages d'organisation ne retirait rien (sans erreur). Les admins de l'organisation
--    (is_company_admin : ADMIN ou OWNER) peuvent désormais retirer un membre, sauf :
--      - la personne de contact de l'organisation (companies.contact_user_id) ;
--      - un propriétaire (OWNER), sauf par un autre propriétaire, et jamais le dernier.
--    La personne qui part d'elle-même, un admin de la plateforme et le code serveur (suppression de compte, fusion
--    d'organisations, clé de service) ne sont pas concernés par ces limites.
-- 2. Le déclencheur trg_notify_guild_application (notify_guild_application_submitted, type ENTITY_JOIN_REQUEST, texte
--    anglais écrit en dur) doublait notify_join_request, que join_entity envoie depuis 20270119150000 à chaque
--    candidature : il est retiré, comme ses deux jumeaux des organisations et des pods. Les fonctions restent (le
--    retour arrière recrée les déclencheurs).
-- Retour arrière : supabase/rollbacks/20270119190000_company_member_removal.sql.
-- Test : supabase/tests/company_member_removal_rls.sql.

-- ── 1. Retrait d'un membre par les admins de l'organisation ──────────────────────────────────────────────────
DROP POLICY IF EXISTS "Company admins remove members" ON public.company_members;
CREATE POLICY "Company admins remove members" ON public.company_members FOR DELETE TO authenticated
  USING (public.is_company_admin(company_id, auth.uid()));

-- Les limites du retrait, quelle que soit la règle qui l'a permis (une règle ajoutée sous un autre nom aussi).
CREATE OR REPLACE FUNCTION public.guard_company_member_removal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_contact uuid;
BEGIN
  -- Code serveur (clé de service, migrations), départ volontaire, admin de la plateforme (fusion d'organisations).
  -- La fonction lit companies sans dépendre de ce que l'appelant voit : current_user y est son propriétaire, d'où
  -- auth.uid() / auth.role() pour reconnaître l'appelant.
  IF v_caller IS NULL OR coalesce(auth.role(), '') = 'service_role' OR v_caller = OLD.user_id
     OR public.has_role(v_caller, 'admin') OR public.has_role(v_caller, 'superadmin') THEN
    RETURN OLD;
  END IF;
  SELECT c.contact_user_id INTO v_contact FROM companies c WHERE c.id = OLD.company_id;
  -- L'organisation elle-même est en train d'être effacée : ses membres partent avec elle.
  IF NOT FOUND THEN RETURN OLD; END IF;

  IF v_contact IS NOT NULL AND v_contact = OLD.user_id THEN
    RAISE EXCEPTION 'contact_person' USING ERRCODE = '42501',
      DETAIL = 'The contact person of an organisation cannot be removed by another member.';
  END IF;
  IF upper(OLD.role::text) = 'OWNER' THEN
    IF NOT EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id = OLD.company_id AND cm.user_id = v_caller
                   AND upper(cm.role::text) = 'OWNER') THEN
      RAISE EXCEPTION 'owner_only' USING ERRCODE = '42501', DETAIL = 'Only an owner can remove an owner.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id = OLD.company_id AND cm.id <> OLD.id
                   AND upper(cm.role::text) = 'OWNER') THEN
      RAISE EXCEPTION 'last_owner' USING ERRCODE = '42501', DETAIL = 'The last owner of an organisation stays.';
    END IF;
  END IF;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.guard_company_member_removal() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_company_member_removal ON public.company_members;
CREATE TRIGGER trg_guard_company_member_removal BEFORE DELETE ON public.company_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_company_member_removal();

-- ── 2. Notifications de candidature en double ────────────────────────────────────────────────────────────────
DROP TRIGGER IF EXISTS trg_notify_guild_application ON public.guild_applications;
DROP TRIGGER IF EXISTS trg_notify_company_application ON public.company_applications;
DROP TRIGGER IF EXISTS trg_notify_pod_application ON public.pod_applications;

-- Vérification (Lovable), après application :
--   SELECT tgname FROM pg_trigger WHERE tgname IN ('trg_notify_guild_application', 'trg_notify_company_application',
--     'trg_notify_pod_application', 'trg_guard_company_member_removal') AND NOT tgisinternal;
--   → une seule ligne : trg_guard_company_member_removal.
--   SELECT policyname, cmd FROM pg_policies WHERE schemaname = 'public' AND tablename = 'company_members' AND cmd = 'DELETE';
--   → « Members can leave or admins can manage » et « Company admins remove members ».
