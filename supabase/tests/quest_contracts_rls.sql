-- Test des contrats de quête (20261231090000_quest_contracts_access.sql, 20270119650000_quest_contracts_recursion.sql).
--
-- Une quête semi-sensible avec un lead, une contributrice et une personne au suivi ; une cotisante de la guilde (la
-- face). Le lead crée le contrat et y ajoute la contributrice (le bug du 8/12 : refusé sans message) ; le suivi n'est
-- pas signataire ; la face ne lit rien ; la dernière signature rend le contrat actif.
--
-- Tout se passe dans une transaction annulée à la fin : rien n'est écrit. À lancer sur une base locale ou de
-- préproduction à jour des migrations :
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_contracts_rls.sql

BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000001"}', true);

INSERT INTO auth.users (id, email, aud, role) VALUES
  ('d0000000-0000-4000-8000-000000000001', 'test-coordination@quest-contracts.test', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-000000000002', 'test-lead@quest-contracts.test', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-000000000003', 'test-contributrice@quest-contracts.test', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-000000000004', 'test-suivi@quest-contracts.test', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-000000000005', 'test-cotisante@quest-contracts.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@quest-contracts.test'
ON CONFLICT DO NOTHING;
INSERT INTO public.guilds (id, name, created_by_user_id, enable_membership)
VALUES ('d0000000-0000-4000-8000-0000000000a1', 'Guilde de test (contrats de quête)', 'd0000000-0000-4000-8000-000000000001', true);
INSERT INTO public.user_guild_memberships (guild_id, user_id, role, status, plan_code, current_period_end)
VALUES ('d0000000-0000-4000-8000-0000000000a1', 'd0000000-0000-4000-8000-000000000005', 'member', 'active', 'citoyen', now() + interval '30 days');
INSERT INTO public.quests (id, title, created_by_user_id, guild_id, owner_type, owner_id, is_draft, access_mode)
VALUES ('d0000000-0000-4000-8000-0000000000b1', 'Quête avec contrat', 'd0000000-0000-4000-8000-000000000001',
        'd0000000-0000-4000-8000-0000000000a1', 'GUILD', 'd0000000-0000-4000-8000-0000000000a1', false, 'members');
SELECT public.set_quest_register_entry('d0000000-0000-4000-8000-0000000000b1', 'd0000000-0000-4000-8000-000000000002', 'lead');
SELECT public.set_quest_register_entry('d0000000-0000-4000-8000-0000000000b1', 'd0000000-0000-4000-8000-000000000003', 'contributeur');
SELECT public.set_quest_register_entry('d0000000-0000-4000-8000-0000000000b1', 'd0000000-0000-4000-8000-000000000004', 'suivi');

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  q constant uuid := 'd0000000-0000-4000-8000-0000000000b1';
  c constant uuid := 'd0000000-0000-4000-8000-0000000000c1';
  lead constant text := 'd0000000-0000-4000-8000-000000000002';
  contrib constant text := 'd0000000-0000-4000-8000-000000000003';
  suivi constant text := 'd0000000-0000-4000-8000-000000000004';
  cotisante constant text := 'd0000000-0000-4000-8000-000000000005';
BEGIN
  -- La contributrice ne crée pas de contrat.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', contrib, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', contrib, true);
  BEGIN
    INSERT INTO public.quest_contracts (quest_id, title, created_by) VALUES (q, 'Contrat', contrib::uuid);
    RAISE EXCEPTION 'ÉCHEC : une contributrice crée un contrat';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Le lead crée le contrat et ajoute les membres (le bug du 8/12).
  PERFORM set_config('request.jwt.claims', json_build_object('sub', lead, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', lead, true);
  INSERT INTO public.quest_contracts (id, quest_id, title, created_by, status) VALUES (c, q, 'Contrat', lead::uuid, 'pending_signatures');
  INSERT INTO public.contract_signatories (contract_id, user_id) VALUES (c, lead::uuid), (c, contrib::uuid);
  BEGIN
    INSERT INTO public.contract_signatories (contract_id, user_id) VALUES (c, suivi::uuid);
    RAISE EXCEPTION 'ÉCHEC : le suivi est signataire';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.contract_signatories SET signed_at = now() WHERE contract_id = c AND user_id = lead::uuid;
  INSERT INTO public.contract_amendments (contract_id, amendment_number, proposed_by)
  VALUES (c, 1, lead::uuid);
  INSERT INTO public.amendment_votes (amendment_id, user_id, vote)
  SELECT a.id, lead::uuid, 'accept' FROM public.contract_amendments a WHERE a.contract_id = c;

  -- 20270119650000 : la contributrice lit le contrat, ses signataires, l'avenant et le vote, sans récursion (42P17
  -- en production jusque-là pour toute lecture de ces tables).
  PERFORM set_config('request.jwt.claims', json_build_object('sub', contrib, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', contrib, true);
  IF NOT EXISTS (SELECT 1 FROM public.quest_contracts WHERE id = c)
     OR (SELECT count(*) FROM public.contract_signatories WHERE contract_id = c) <> 2
     OR NOT EXISTS (SELECT 1 FROM public.contract_amendments WHERE contract_id = c)
     OR NOT EXISTS (SELECT 1 FROM public.amendment_votes v JOIN public.contract_amendments a ON a.id = v.amendment_id WHERE a.contract_id = c) THEN
    RAISE EXCEPTION 'ÉCHEC : la contributrice ne lit pas le contrat, ses signataires, l''avenant ou le vote';
  END IF;

  -- Le suivi est inscrit à la quête mais ne voit que sa face : rien du contrat.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', suivi, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', suivi, true);
  IF EXISTS (SELECT 1 FROM public.quest_contracts WHERE id = c) OR EXISTS (SELECT 1 FROM public.contract_amendments WHERE contract_id = c) THEN
    RAISE EXCEPTION 'ÉCHEC : le suivi lit le contrat ou ses avenants';
  END IF;

  -- La face ne lit rien.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', cotisante, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', cotisante, true);
  IF EXISTS (SELECT 1 FROM public.quest_contracts WHERE id = c) OR EXISTS (SELECT 1 FROM public.contract_signatories WHERE contract_id = c) THEN
    RAISE EXCEPTION 'ÉCHEC : la face lit le contrat ou ses signataires';
  END IF;

  -- La dernière signature (celle de la contributrice) rend le contrat actif.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', contrib, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', contrib, true);
  UPDATE public.contract_signatories SET signed_at = now() WHERE contract_id = c AND user_id = contrib::uuid;
  IF (SELECT status FROM public.quest_contracts WHERE id = c) <> 'active' THEN
    RAISE EXCEPTION 'ÉCHEC : toutes les signatures, contrat toujours en attente';
  END IF;

  RAISE NOTICE 'OK : contrat créé par le lead, membres signataires, face sans accès, actif à la dernière signature.';
END $$;
RESET ROLE;

ROLLBACK;
