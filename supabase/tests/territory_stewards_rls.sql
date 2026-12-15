-- Stewards validés (20270119160000_territory_stewards_validated.sql, décision de PA du 2026-12-15) : on ne devient
-- steward d'un territoire que sur une demande acceptée par un steward en place ou un admin de la plateforme.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/territory_stewards_rls.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- s1 crée le territoire T1 ; s2 et u3 demandent ; u5 demande T2, territoire sans steward ; adm est admin de la plateforme ;
-- u6 et u7 sont invités.
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('5e000000-0000-4000-8000-000000000001', 's1@stewards.test', 'authenticated', 'authenticated'),
  ('5e000000-0000-4000-8000-000000000002', 's2@stewards.test', 'authenticated', 'authenticated'),
  ('5e000000-0000-4000-8000-000000000003', 'u3@stewards.test', 'authenticated', 'authenticated'),
  ('5e000000-0000-4000-8000-000000000004', 'adm@stewards.test', 'authenticated', 'authenticated'),
  ('5e000000-0000-4000-8000-000000000005', 'u5@stewards.test', 'authenticated', 'authenticated'),
  ('5e000000-0000-4000-8000-000000000006', 'u6@stewards.test', 'authenticated', 'authenticated'),
  ('5e000000-0000-4000-8000-000000000007', 'u7@stewards.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('5e000000-0000-4000-8000-000000000001', 's1'), ('5e000000-0000-4000-8000-000000000002', 's2'),
  ('5e000000-0000-4000-8000-000000000003', 'u3'), ('5e000000-0000-4000-8000-000000000004', 'adm'),
  ('5e000000-0000-4000-8000-000000000005', 'u5'), ('5e000000-0000-4000-8000-000000000006', 'u6'),
  ('5e000000-0000-4000-8000-000000000007', 'u7')
ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES ('5e000000-0000-4000-8000-000000000004', 'admin');
-- T2 vient d'un import (aucun créateur) : personne n'en est steward.
INSERT INTO public.territories (id, name) VALUES ('5e000000-0000-4000-8000-0000000000c2', 'Territoire pionnier (test)');

CREATE FUNCTION pg_temp.ask(p_user text, q text, p_role text DEFAULT 'authenticated') RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', CASE WHEN p_user IS NULL THEN json_build_object('role', p_role)::text
    ELSE json_build_object('sub', p_user, 'role', p_role)::text END, true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  BEGIN EXECUTE q INTO v_out; EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
CREATE FUNCTION pg_temp.steward(p_territory text, p_user text) RETURNS text LANGUAGE sql AS $$
  SELECT public.is_territory_steward(p_territory::uuid, p_user::uuid)::text
$$;
-- Ce qu'une personne peut modifier sur un territoire : le nombre de lignes changées (0 sans droit).
CREATE FUNCTION pg_temp.edit(p_user text, p_territory text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.ask(p_user, format($q$WITH x AS (UPDATE public.territories SET summary = 'Résumé de test' WHERE id = %L RETURNING 1)
    SELECT count(*)::text FROM x$q$, p_territory))
$$;

-- Le créateur d'un territoire en devient steward, par le déclencheur.
SELECT pg_temp.expect('s1 crée le territoire T1',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$INSERT INTO public.territories (id, name, created_by_user_id)
    VALUES ('5e000000-0000-4000-8000-0000000000c1', 'Territoire de test (stewards)', '5e000000-0000-4000-8000-000000000001') RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('… et en est steward', pg_temp.steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000001'), 'true');
SELECT pg_temp.expect('… il peut modifier le territoire', pg_temp.edit('5e000000-0000-4000-8000-000000000001', '5e000000-0000-4000-8000-0000000000c1'), '1');
SELECT pg_temp.expect('T2 n''a aucun steward', public.territory_has_steward('5e000000-0000-4000-8000-0000000000c2')::text, 'false');

-- Personne ne se proclame steward.
SELECT pg_temp.expect('l''insertion directe d''un lien stewardship pour soi est refusée',
  pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$INSERT INTO public.trust_edges (from_node_type, from_node_id, to_node_type, to_node_id, edge_type, created_by)
    VALUES ('profile', '5e000000-0000-4000-8000-000000000003', 'territory', '5e000000-0000-4000-8000-0000000000c2', 'stewardship', '5e000000-0000-4000-8000-000000000003') RETURNING 'inséré'$q$), '42501');
SELECT pg_temp.expect('… même en déguisant le type de cible',
  pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$INSERT INTO public.trust_edges (from_node_type, from_node_id, to_node_type, to_node_id, edge_type, created_by)
    VALUES ('profile', '5e000000-0000-4000-8000-000000000003', 'partner_entity', '5e000000-0000-4000-8000-0000000000c1', 'stewardship', '5e000000-0000-4000-8000-000000000003') RETURNING 'inséré'$q$), '42501');
SELECT pg_temp.expect('… et un admin de la plateforme non plus, sans passer par une décision',
  pg_temp.ask('5e000000-0000-4000-8000-000000000004', $q$INSERT INTO public.trust_edges (from_node_type, from_node_id, to_node_type, to_node_id, edge_type, created_by)
    VALUES ('profile', '5e000000-0000-4000-8000-000000000004', 'territory', '5e000000-0000-4000-8000-0000000000c2', 'stewardship', '5e000000-0000-4000-8000-000000000004') RETURNING 'inséré'$q$), '42501');

-- Une attestation ordinaire ne devient pas une stewardship.
SELECT pg_temp.expect('u3 atteste une collaboration avec le territoire',
  pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$INSERT INTO public.trust_edges (from_node_type, from_node_id, to_node_type, to_node_id, edge_type, created_by, note)
    VALUES ('profile', '5e000000-0000-4000-8000-000000000003', 'territory', '5e000000-0000-4000-8000-0000000000c1', 'collaboration', '5e000000-0000-4000-8000-000000000003', 'test-type') RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('… changer son type en stewardship est refusé',
  pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$WITH x AS (UPDATE public.trust_edges SET edge_type = 'stewardship' WHERE note = 'test-type' RETURNING 1) SELECT count(*)::text FROM x$q$), '42501');
SELECT pg_temp.expect('u3 atteste la fiabilité de s1',
  pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$INSERT INTO public.trust_edges (from_node_type, from_node_id, to_node_type, to_node_id, edge_type, created_by, note)
    VALUES ('profile', '5e000000-0000-4000-8000-000000000003', 'profile', '5e000000-0000-4000-8000-000000000001', 'reliability', '5e000000-0000-4000-8000-000000000003', 'test-cible') RETURNING 'ok'$q$), 'ok');
SELECT pg_temp.expect('… en faire une stewardship du territoire (type et cible) est refusé',
  pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$WITH x AS (UPDATE public.trust_edges SET edge_type = 'stewardship', to_node_type = 'territory', to_node_id = '5e000000-0000-4000-8000-0000000000c1'
    WHERE note = 'test-cible' RETURNING 1) SELECT count(*)::text FROM x$q$), '42501');
-- Un ancien lien retiré (écrit avant cette migration) ne se réactive pas.
INSERT INTO public.trust_edges (from_node_type, from_node_id, to_node_type, to_node_id, edge_type, created_by, status, note)
VALUES ('profile', '5e000000-0000-4000-8000-000000000003', 'territory', '5e000000-0000-4000-8000-0000000000c1', 'stewardship',
        '5e000000-0000-4000-8000-000000000003', 'retracted', 'test-retire');
SELECT pg_temp.expect('… réactiver une stewardship retirée est refusé',
  pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$WITH x AS (UPDATE public.trust_edges SET status = 'active' WHERE note = 'test-retire' RETURNING 1) SELECT count(*)::text FROM x$q$), '42501');
SELECT pg_temp.expect('… u3 n''est toujours pas steward', pg_temp.steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000003'), 'false');
SELECT pg_temp.expect('… ni ne modifie le territoire', pg_temp.edit('5e000000-0000-4000-8000-000000000003', '5e000000-0000-4000-8000-0000000000c1'), '0');
SELECT pg_temp.expect('le steward s1 change le score de sa propre stewardship (rien n''est obtenu)',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$WITH x AS (UPDATE public.trust_edges SET score = 4
    WHERE from_node_id = '5e000000-0000-4000-8000-000000000001' AND to_node_id = '5e000000-0000-4000-8000-0000000000c1' AND edge_type = 'stewardship' RETURNING 1)
    SELECT count(*)::text FROM x$q$), '1');

-- Les demandes ne s'écrivent plus directement.
SELECT pg_temp.expect('une demande écrite à la main est refusée',
  pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$INSERT INTO public.stewardship_requests (territory_id, requester_user_id, status)
    VALUES ('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000003', 'approved') RETURNING 'inséré'$q$), '42501');
SELECT pg_temp.expect('un visiteur sans compte ne demande rien',
  pg_temp.ask(NULL, $q$SELECT public.request_territory_stewardship('5e000000-0000-4000-8000-0000000000c1')::text$q$, 'anon'), '42501');

-- Une demande crée une ligne en attente, sans aucun droit.
SELECT pg_temp.expect('s2 demande à être steward de T1',
  (pg_temp.ask('5e000000-0000-4000-8000-000000000002', $q$SELECT public.request_territory_stewardship('5e000000-0000-4000-8000-0000000000c1', 'J''habite ici')::text$q$) ~ '^[0-9a-f-]{36}$')::text, 'true');
SELECT pg_temp.expect('… une ligne en attente, avec sa motivation',
  (SELECT string_agg(status || '/' || motivation, ',') FROM public.stewardship_requests
   WHERE requester_user_id = '5e000000-0000-4000-8000-000000000002'), 'pending/J''habite ici');
SELECT pg_temp.expect('… redemander rend la même demande (une seule à la fois)',
  (pg_temp.ask('5e000000-0000-4000-8000-000000000002', $q$SELECT public.request_territory_stewardship('5e000000-0000-4000-8000-0000000000c1')::text$q$)
   = (SELECT id::text FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000002'))::text, 'true');
SELECT pg_temp.expect('… s2 n''est pas steward', pg_temp.steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000002'), 'false');
SELECT pg_temp.expect('… et ne modifie pas le territoire', pg_temp.edit('5e000000-0000-4000-8000-000000000002', '5e000000-0000-4000-8000-0000000000c1'), '0');
SELECT pg_temp.expect('… le steward en place est prévenu, une fois',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'TERRITORY_STEWARD_REQUESTED'
     AND user_id = '5e000000-0000-4000-8000-000000000001' AND data->'i18n'->>'key' = 'territoryStewardRequested'), '1');
SELECT pg_temp.expect('… et la voit dans son « À traiter »',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT total::text FROM public.home_pending_actions()
    WHERE kind = 'territory_steward' AND context_id = '5e000000-0000-4000-8000-0000000000c1'$q$), '1');
SELECT pg_temp.expect('… pas le demandeur',
  pg_temp.ask('5e000000-0000-4000-8000-000000000002', $q$SELECT count(*)::text FROM public.home_pending_actions() WHERE kind = 'territory_steward'$q$), '0');
SELECT pg_temp.expect('… ni la plateforme : T1 a un steward',
  pg_temp.ask('5e000000-0000-4000-8000-000000000004', $q$SELECT count(*)::text FROM public.platform_pending_actions() WHERE kind = 'territory_steward'
    AND entity_id IN ('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-0000000000c2')$q$), '0');
SELECT pg_temp.expect('le steward ne décide pas en écrivant la demande à la main',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$WITH x AS (UPDATE public.stewardship_requests SET status = 'approved'
    WHERE requester_user_id = '5e000000-0000-4000-8000-000000000002' RETURNING 1) SELECT count(*)::text FROM x$q$), '42501');

-- Qui décide.
SELECT pg_temp.expect('un non-steward ne peut pas décider',
  pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$SELECT public.decide_territory_stewardship(
    (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000002'), true)$q$), '42501');
SELECT pg_temp.expect('personne ne décide sa propre demande',
  pg_temp.ask('5e000000-0000-4000-8000-000000000002', $q$SELECT public.decide_territory_stewardship(
    (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000002'), true)$q$), '42501');

-- Un steward accepte : le lien naît, au nom de la personne.
SELECT pg_temp.expect('s1 accepte la demande de s2',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT public.decide_territory_stewardship(
    (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000002'), true)$q$), 'approved');
SELECT pg_temp.expect('… s2 est steward', pg_temp.steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000002'), 'true');
SELECT pg_temp.expect('… le lien lui appartient',
  (SELECT created_by::text FROM public.trust_edges WHERE from_node_id = '5e000000-0000-4000-8000-000000000002'
     AND to_node_id = '5e000000-0000-4000-8000-0000000000c1' AND edge_type = 'stewardship' AND status = 'active'),
  '5e000000-0000-4000-8000-000000000002');
SELECT pg_temp.expect('… la demande est acceptée par s1',
  (SELECT status || '/' || reviewed_by_user_id::text FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000002'),
  'approved/5e000000-0000-4000-8000-000000000001');
SELECT pg_temp.expect('… s2 est prévenu',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'TERRITORY_STEWARD_DECIDED'
     AND user_id = '5e000000-0000-4000-8000-000000000002' AND data->'i18n'->>'key' = 'territoryStewardAccepted'), '1');
SELECT pg_temp.expect('… et peut modifier le territoire', pg_temp.edit('5e000000-0000-4000-8000-000000000002', '5e000000-0000-4000-8000-0000000000c1'), '1');
SELECT pg_temp.expect('… une demande décidée ne se décide plus',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT public.decide_territory_stewardship(
    (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000002'), false)$q$), '22023');
SELECT pg_temp.expect('… et quitte l''« À traiter » de s1',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT count(*)::text FROM public.home_pending_actions() WHERE kind = 'territory_steward'$q$), '0');

-- Un refus ne crée rien.
SELECT pg_temp.expect('u3 demande T1',
  (pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$SELECT public.request_territory_stewardship('5e000000-0000-4000-8000-0000000000c1')::text$q$) IS NOT NULL)::text, 'true');
SELECT pg_temp.expect('… les deux stewards le voient',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'TERRITORY_STEWARD_REQUESTED' AND sender_user_id = '5e000000-0000-4000-8000-000000000003'), '2');
SELECT pg_temp.expect('… s2 refuse',
  pg_temp.ask('5e000000-0000-4000-8000-000000000002', $q$SELECT public.decide_territory_stewardship(
    (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000003'), false)$q$), 'rejected');
SELECT pg_temp.expect('… u3 n''est pas steward', pg_temp.steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000003'), 'false');
SELECT pg_temp.expect('… et il est prévenu du refus',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'TERRITORY_STEWARD_DECIDED'
     AND user_id = '5e000000-0000-4000-8000-000000000003' AND data->'i18n'->>'key' = 'territoryStewardRefused'), '1');

-- Territoire sans steward : la plateforme décide.
SELECT pg_temp.expect('u5 demande T2, sans steward',
  (pg_temp.ask('5e000000-0000-4000-8000-000000000005', $q$SELECT public.request_territory_stewardship('5e000000-0000-4000-8000-0000000000c2', 'Premier pas')::text$q$) IS NOT NULL)::text, 'true');
SELECT pg_temp.expect('… l''admin de la plateforme est prévenu',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'TERRITORY_STEWARD_REQUESTED'
     AND user_id = '5e000000-0000-4000-8000-000000000004' AND data->'i18n'->>'key' = 'territoryPioneerRequested'), '1');
SELECT pg_temp.expect('… et la voit dans l''« À traiter » de la plateforme, avec la motivation',
  pg_temp.ask('5e000000-0000-4000-8000-000000000004', $q$SELECT detail FROM public.platform_pending_actions()
    WHERE kind = 'territory_steward' AND entity_id = '5e000000-0000-4000-8000-0000000000c2'$q$), 'u5 — Premier pas');
SELECT pg_temp.expect('… le steward d''un autre territoire ne décide pas',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT public.decide_territory_stewardship(
    (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000005'), true)$q$), '42501');
SELECT pg_temp.expect('… l''admin de la plateforme accepte',
  pg_temp.ask('5e000000-0000-4000-8000-000000000004', $q$SELECT public.decide_territory_stewardship(
    (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000005'), true)$q$), 'approved');
SELECT pg_temp.expect('… u5 est steward de T2', pg_temp.steward('5e000000-0000-4000-8000-0000000000c2', '5e000000-0000-4000-8000-000000000005'), 'true');
SELECT pg_temp.expect('… et peut le modifier', pg_temp.edit('5e000000-0000-4000-8000-000000000005', '5e000000-0000-4000-8000-0000000000c2'), '1');
SELECT pg_temp.expect('… la demande quitte l''« À traiter » de la plateforme',
  pg_temp.ask('5e000000-0000-4000-8000-000000000004', $q$SELECT count(*)::text FROM public.platform_pending_actions() WHERE kind = 'territory_steward'
    AND entity_id IN ('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-0000000000c2')$q$), '0');

-- Nomination depuis Admin › Stewards : une demande acceptée par l'admin.
SELECT pg_temp.expect('un steward ne nomme personne par la voie des admins',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT public.assign_territory_steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000003')$q$), '42501');
SELECT pg_temp.expect('l''admin nomme u3 steward de T1',
  pg_temp.ask('5e000000-0000-4000-8000-000000000004', $q$SELECT public.assign_territory_steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000003')$q$), 'approved');
SELECT pg_temp.expect('… u3 est steward, par une demande acceptée par l''admin',
  pg_temp.steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000003') || '/'
  || (SELECT count(*)::text FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000003'
        AND status = 'approved' AND note = 'admin_assigned' AND reviewed_by_user_id = '5e000000-0000-4000-8000-000000000004'), 'true/1');

-- Un admin de la plateforme peut se nommer lui-même (décision de PA du 2026-12-15).
SELECT pg_temp.expect('l''admin se nomme lui-même steward de T1',
  pg_temp.ask('5e000000-0000-4000-8000-000000000004', $q$SELECT public.assign_territory_steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000004')$q$), 'approved');
SELECT pg_temp.expect('… il est steward de T1', pg_temp.steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000004'), 'true');
SELECT pg_temp.expect('… et décide sa propre demande sur T2, qu''un non-admin ne décide pas',
  pg_temp.ask('5e000000-0000-4000-8000-000000000004', $q$SELECT public.decide_territory_stewardship(
    public.request_territory_stewardship('5e000000-0000-4000-8000-0000000000c2', 'Admin'), true)$q$), 'approved');
SELECT pg_temp.expect('… il est steward de T2', pg_temp.steward('5e000000-0000-4000-8000-0000000000c2', '5e000000-0000-4000-8000-000000000004'), 'true');

-- Invitations : un steward invite, la personne invitée accepte ou refuse (décisions de PA du 2026-12-15).
SELECT pg_temp.expect('un non-steward n''invite personne',
  pg_temp.ask('5e000000-0000-4000-8000-000000000007', $q$SELECT public.invite_territory_steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000006')$q$), '42501');
SELECT pg_temp.expect('un steward ne s''invite pas lui-même',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT public.invite_territory_steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000001')$q$), '22023');
SELECT pg_temp.expect('s1 invite u6',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT public.invite_territory_steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000006')$q$), 'invited');
SELECT pg_temp.expect('… une invitation en attente, au nom de u6, par s1, sans aucun droit',
  (SELECT string_agg(kind || '/' || status || '/' || invited_by_user_id::text, ',') FROM public.stewardship_requests
   WHERE requester_user_id = '5e000000-0000-4000-8000-000000000006') || '/' || pg_temp.steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000006'),
  'invitation/pending/5e000000-0000-4000-8000-000000000001/false');
SELECT pg_temp.expect('… réinviter rend la même invitation',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT public.invite_territory_steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000006')$q$)
  || '/' || (SELECT count(*)::text FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000006'), 'invited/1');
SELECT pg_temp.expect('… u6 est prévenu, une fois',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'TERRITORY_STEWARD_INVITED'
     AND user_id = '5e000000-0000-4000-8000-000000000006' AND data->'i18n'->>'key' = 'territoryStewardInvited'), '1');
SELECT pg_temp.expect('… et la voit dans son « À traiter »',
  pg_temp.ask('5e000000-0000-4000-8000-000000000006', $q$SELECT total::text FROM public.home_pending_actions()
    WHERE kind = 'territory_steward_invitation' AND context_id = '5e000000-0000-4000-8000-0000000000c1'$q$), '1');
SELECT pg_temp.expect('… les stewards ne la décident pas à sa place',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT count(*)::text FROM public.home_pending_actions() WHERE kind = 'territory_steward'$q$)
  || '/' || pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT public.decide_territory_stewardship(
    (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000006'), true)$q$), '0/42501');
SELECT pg_temp.expect('… ni la plateforme',
  pg_temp.ask('5e000000-0000-4000-8000-000000000004', $q$SELECT count(*)::text FROM public.platform_pending_actions() WHERE kind = 'territory_steward'
    AND item_id IN (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000006')$q$), '0');
SELECT pg_temp.expect('… u6 ne dépose pas de demande à côté',
  pg_temp.ask('5e000000-0000-4000-8000-000000000006', $q$SELECT public.request_territory_stewardship('5e000000-0000-4000-8000-0000000000c1')::text$q$), '22023');
SELECT pg_temp.expect('… personne d''autre ne répond à sa place',
  pg_temp.ask('5e000000-0000-4000-8000-000000000007', $q$SELECT public.respond_territory_stewardship_invitation(
    (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000006'), true)$q$), '42501');
SELECT pg_temp.expect('u6 accepte',
  pg_temp.ask('5e000000-0000-4000-8000-000000000006', $q$SELECT public.respond_territory_stewardship_invitation(
    (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000006'), true)$q$), 'approved');
SELECT pg_temp.expect('… u6 est steward, par un lien qui lui appartient',
  pg_temp.steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000006') || '/'
  || (SELECT created_by::text || '/' || array_to_string(tags, ',') FROM public.trust_edges WHERE from_node_id = '5e000000-0000-4000-8000-000000000006'
        AND to_node_id = '5e000000-0000-4000-8000-0000000000c1' AND edge_type = 'stewardship' AND status = 'active'),
  'true/5e000000-0000-4000-8000-000000000006/co-steward');
SELECT pg_temp.expect('… et peut modifier le territoire', pg_temp.edit('5e000000-0000-4000-8000-000000000006', '5e000000-0000-4000-8000-0000000000c1'), '1');
SELECT pg_temp.expect('… s1 est prévenu',
  (SELECT count(*)::text FROM public.notifications WHERE type = 'TERRITORY_STEWARD_INVITATION_ANSWERED'
     AND user_id = '5e000000-0000-4000-8000-000000000001' AND data->'i18n'->>'key' = 'territoryStewardInvitationAccepted'), '1');
SELECT pg_temp.expect('… l''invitation quitte son « À traiter » et ne se répond plus',
  pg_temp.ask('5e000000-0000-4000-8000-000000000006', $q$SELECT count(*)::text FROM public.home_pending_actions() WHERE kind = 'territory_steward_invitation'$q$)
  || '/' || pg_temp.ask('5e000000-0000-4000-8000-000000000006', $q$SELECT public.respond_territory_stewardship_invitation(
    (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000006'), false)$q$), '0/22023');

SELECT pg_temp.expect('s1 invite u7, qui refuse',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT public.invite_territory_steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000007')$q$)
  || '/' || pg_temp.ask('5e000000-0000-4000-8000-000000000007', $q$SELECT public.respond_territory_stewardship_invitation(
    (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000007' AND status = 'pending'), false)$q$), 'invited/rejected');
SELECT pg_temp.expect('… u7 n''est pas steward, et s1 est prévenu du refus',
  pg_temp.steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000007') || '/'
  || (SELECT count(*)::text FROM public.notifications WHERE type = 'TERRITORY_STEWARD_INVITATION_ANSWERED'
        AND user_id = '5e000000-0000-4000-8000-000000000001' AND data->'i18n'->>'key' = 'territoryStewardInvitationDeclined'), 'false/1');

SELECT pg_temp.expect('u3 invite u7, puis cesse d''être steward',
  pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$SELECT public.invite_territory_steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000007')$q$)
  || '/' || pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$WITH x AS (DELETE FROM public.trust_edges WHERE from_node_id = '5e000000-0000-4000-8000-000000000003'
    AND edge_type = 'stewardship' AND status = 'active' RETURNING 1) SELECT count(*)::text FROM x$q$), 'invited/1');
SELECT pg_temp.expect('… l''invitation quitte l''« À traiter » de u7',
  pg_temp.ask('5e000000-0000-4000-8000-000000000007', $q$SELECT count(*)::text FROM public.home_pending_actions() WHERE kind = 'territory_steward_invitation'$q$), '0');
SELECT pg_temp.expect('… et ne vaut plus : l''accepter ne donne rien',
  pg_temp.ask('5e000000-0000-4000-8000-000000000007', $q$SELECT public.respond_territory_stewardship_invitation(
    (SELECT id FROM public.stewardship_requests WHERE requester_user_id = '5e000000-0000-4000-8000-000000000007' AND status = 'pending'), true)$q$)
  || '/' || pg_temp.steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000007'), 'withdrawn/false');

SELECT pg_temp.expect('u7 demande T1, puis s1 l''invite : l''invitation accepte sa demande',
  (pg_temp.ask('5e000000-0000-4000-8000-000000000007', $q$SELECT public.request_territory_stewardship('5e000000-0000-4000-8000-0000000000c1')::text$q$) IS NOT NULL)::text
  || '/' || pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT public.invite_territory_steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000007')$q$)
  || '/' || pg_temp.steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000007'), 'true/approved/true');
SELECT pg_temp.expect('inviter un steward ne change rien',
  pg_temp.ask('5e000000-0000-4000-8000-000000000001', $q$SELECT public.invite_territory_steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000007')$q$), '22023');

-- Les liens de stewardship des quêtes écologiques ne s'écrivent plus depuis un compte (created_by était libre).
SELECT pg_temp.expect('upsert_stewardship_edge n''est plus exécutable par un compte',
  pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$SELECT public.upsert_stewardship_edge('profile'::public.trust_node_type, '5e000000-0000-4000-8000-000000000003'::uuid,
    'territory'::public.trust_node_type, '5e000000-0000-4000-8000-0000000000c1'::uuid)::text$q$), '42501');
SELECT pg_temp.expect('… ni create_eco_quest_otg_edges',
  pg_temp.ask('5e000000-0000-4000-8000-000000000003', $q$SELECT public.create_eco_quest_otg_edges('5e000000-0000-4000-8000-0000000000c1'::uuid)::text$q$), '42501');

-- Démissionner reste possible.
SELECT pg_temp.expect('s2 supprime sa stewardship',
  pg_temp.ask('5e000000-0000-4000-8000-000000000002', $q$WITH x AS (DELETE FROM public.trust_edges WHERE from_node_id = '5e000000-0000-4000-8000-000000000002'
    AND edge_type = 'stewardship' RETURNING 1) SELECT count(*)::text FROM x$q$), '1');
SELECT pg_temp.expect('… il n''est plus steward', pg_temp.steward('5e000000-0000-4000-8000-0000000000c1', '5e000000-0000-4000-8000-000000000002'), 'false');
SELECT pg_temp.expect('… ni ne modifie le territoire', pg_temp.edit('5e000000-0000-4000-8000-000000000002', '5e000000-0000-4000-8000-0000000000c1'), '0');
SELECT pg_temp.expect('u5 retire sa stewardship (statut retiré)',
  pg_temp.ask('5e000000-0000-4000-8000-000000000005', $q$WITH x AS (UPDATE public.trust_edges SET status = 'retracted' WHERE from_node_id = '5e000000-0000-4000-8000-000000000005'
    AND edge_type = 'stewardship' RETURNING 1) SELECT count(*)::text FROM x$q$), '1');
SELECT pg_temp.expect('… il n''est plus steward de T2', pg_temp.steward('5e000000-0000-4000-8000-0000000000c2', '5e000000-0000-4000-8000-000000000005'), 'false');
SELECT pg_temp.expect('… et ne le réactive pas lui-même',
  pg_temp.ask('5e000000-0000-4000-8000-000000000005', $q$WITH x AS (UPDATE public.trust_edges SET status = 'active' WHERE from_node_id = '5e000000-0000-4000-8000-000000000005'
    AND edge_type = 'stewardship' RETURNING 1) SELECT count(*)::text FROM x$q$), '42501');

-- La clé de service garde la main (fonctions serveur).
SELECT pg_temp.expect('la clé de service peut écrire un lien stewardship',
  pg_temp.ask(NULL, $q$INSERT INTO public.trust_edges (from_node_type, from_node_id, to_node_type, to_node_id, edge_type, created_by)
    VALUES ('profile', '5e000000-0000-4000-8000-000000000005', 'territory', '5e000000-0000-4000-8000-0000000000c2', 'stewardship', '5e000000-0000-4000-8000-000000000005') RETURNING 'ok'$q$, 'service_role'), 'ok');

ROLLBACK;
