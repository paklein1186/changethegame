-- Boucle du besoin : répondre seul ou à plusieurs, se parler, accepter, réaliser, reconnaître (20270119200000).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/quest_need_loop_rls.sql
-- À lancer sur une base locale ou de préproduction à jour des migrations. Transaction annulée à la fin : rien n'est
-- écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 créatrice de la quête (décide, commanditaire du besoin) · 2 porteuse de la réponse · 3 co-répondant invité
-- · 4 personne extérieure · 5 second invité, qui décline
INSERT INTO auth.users (id, email, aud, role)
SELECT ('f9c20000-0000-4000-8000-00000000000' || n)::uuid, 'x' || n || '@need-loop.test', 'authenticated', 'authenticated'
FROM generate_series(1, 5) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@need-loop.test' ON CONFLICT DO NOTHING;

-- Séquestre de 10 crédits (écrit ici par le propriétaire de la base, comme le ferait une fonction) : de quoi payer
-- les 10 crédits demandés par la réponse, à répartir entre la porteuse et son co-répondant.
INSERT INTO public.quests (id, title, created_by_user_id, owner_type, owner_id, is_draft, status, escrow_credits) VALUES
  ('f9c20000-0000-4000-8000-0000000000a1', 'Quête de test (besoin)', 'f9c20000-0000-4000-8000-000000000001',
   'USER', 'f9c20000-0000-4000-8000-000000000001', false, 'ACTIVE', 10);
INSERT INTO public.quest_needs (id, quest_id, title, created_by_user_id, status, is_public, requires_discovery_call) VALUES
  ('f9c20000-0000-4000-8000-0000000000b1', 'f9c20000-0000-4000-8000-0000000000a1', 'Animer un atelier',
   'f9c20000-0000-4000-8000-000000000001', 'OPEN', true, true);

CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"f9c20000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := SQLSTATE || ' ' || SQLERRM;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
-- Le refus attendu : le code de la base apparaît dans le message (« need_response.… »).
CREATE FUNCTION pg_temp.refused(p_label text, p_got text, p_code text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS NULL OR position(p_code IN p_got) = 0 THEN RAISE EXCEPTION 'ÉCHEC : % (attendu le refus %, obtenu %)', p_label, p_code, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
CREATE TEMP TABLE ids (k text PRIMARY KEY, v text);
GRANT ALL ON ids TO authenticated;

-- ── Répondre ──────────────────────────────────────────────────────────────────────────────────────────────────────
INSERT INTO ids SELECT 'proposal', pg_temp.ask(2, $q$SELECT (public.propose_need_contribution(
  'f9c20000-0000-4000-8000-0000000000b1', 'Je peux animer', 'Avec une amie', 'CREDITS', 10, 0))->>'proposal_id'$q$);
SELECT pg_temp.expect('la porteuse crée la fiche d''apport', (SELECT count(*)::text FROM public.quest_proposals
  WHERE id = (SELECT v FROM ids WHERE k = 'proposal')::uuid AND status = 'PENDING' AND proposer_id = 'f9c20000-0000-4000-8000-000000000002'), '1');
SELECT pg_temp.expect('la commanditaire est prévenue par notify_need_response', (SELECT count(*)::text FROM public.notifications
  WHERE user_id = 'f9c20000-0000-4000-8000-000000000001' AND type = 'NEED_RESPONSE_RECEIVED'), '1');

-- ── Co-répondants : seulement par les fonctions ───────────────────────────────────────────────────────────────────
SELECT pg_temp.refused('personne n''écrit les co-répondants à la main', pg_temp.ask(2, format(
  $q$INSERT INTO public.quest_proposal_responders (proposal_id, quest_id, user_id, role, status)
     VALUES (%L, 'f9c20000-0000-4000-8000-0000000000a1', 'f9c20000-0000-4000-8000-000000000003', 'co', 'accepted') RETURNING 'écrit'$q$,
  (SELECT v FROM ids WHERE k = 'proposal'))), '42501');
SELECT pg_temp.refused('une personne extérieure n''invite pas', pg_temp.ask(4, format(
  $q$SELECT public.invite_need_coresponder(%L, 'f9c20000-0000-4000-8000-000000000003')::text$q$, (SELECT v FROM ids WHERE k = 'proposal'))),
  'need_response.porteuse_only');
INSERT INTO ids SELECT 'r3', pg_temp.ask(2, format(
  $q$SELECT public.invite_need_coresponder(%L, 'f9c20000-0000-4000-8000-000000000003')::text$q$, (SELECT v FROM ids WHERE k = 'proposal')));
INSERT INTO ids SELECT 'r5', pg_temp.ask(2, format(
  $q$SELECT public.invite_need_coresponder(%L, 'f9c20000-0000-4000-8000-000000000005')::text$q$, (SELECT v FROM ids WHERE k = 'proposal')));
SELECT pg_temp.expect('deux invitations en attente, personne n''est engagé', (SELECT string_agg(status, ',' ORDER BY user_id)
  FROM public.quest_proposal_responders WHERE proposal_id = (SELECT v FROM ids WHERE k = 'proposal')::uuid AND role = 'co'), 'invited,invited');
SELECT pg_temp.expect('l''invitation figure dans « À traiter » de la personne invitée', pg_temp.ask(3,
  $q$SELECT count(*)::text FROM public.home_pending_actions() WHERE kind = 'need_response_invitation'$q$), '1');
SELECT pg_temp.expect('la réponse à décider figure dans « À traiter » de la créatrice', pg_temp.ask(1,
  $q$SELECT count(*)::text FROM public.home_pending_actions() WHERE kind = 'need_response'$q$), '1');
SELECT pg_temp.expect('l''invitation est annoncée', pg_temp.ask(2, format(
  $q$SELECT (public.notify_need_response_invitation(%L))->>'inserted'$q$, (SELECT v FROM ids WHERE k = 'r3'))), '1');
SELECT pg_temp.refused('une personne extérieure ne lit pas la fiche', pg_temp.ask(4, format(
  $q$SELECT public.need_response_detail(%L)::text$q$, (SELECT v FROM ids WHERE k = 'proposal'))), 'need_response.not_found');
SELECT pg_temp.expect('la personne invitée ne voit ni la visio ni la conversation', pg_temp.ask(3, format(
  $q$SELECT (d->>'role') || ':' || coalesce(d->>'call', 'null') || ':' || coalesce(d->>'conversation_id', 'null')
     FROM public.need_response_detail(%L) d$q$, (SELECT v FROM ids WHERE k = 'proposal'))), 'invited:null:null');

-- ── Accepter : pas tant qu'une invitation attend ──────────────────────────────────────────────────────────────────
SELECT pg_temp.refused('pas d''acceptation tant qu''une invitation attend', pg_temp.ask(1, format(
  $q$SELECT public.decide_quest_proposal(%L, 'accept')::text$q$, (SELECT v FROM ids WHERE k = 'proposal'))), 'need_response.invitations_pending');
-- ── Parts proposées : 100 %, chacun accepte la sienne ─────────────────────────────────────────────────────────────
SELECT pg_temp.refused('des parts qui ne font pas 100 sont refusées', pg_temp.ask(2, format(
  $q$SELECT public.set_need_response_shares(%L, '{"f9c20000-0000-4000-8000-000000000002": 60, "f9c20000-0000-4000-8000-000000000003": 30}')::text$q$,
  (SELECT v FROM ids WHERE k = 'proposal'))), 'need_response.shares_total');
SELECT pg_temp.refused('seule la porteuse propose les parts', pg_temp.ask(3, format(
  $q$SELECT public.set_need_response_shares(%L, '{"f9c20000-0000-4000-8000-000000000002": 60, "f9c20000-0000-4000-8000-000000000003": 40}')::text$q$,
  (SELECT v FROM ids WHERE k = 'proposal'))), 'need_response.porteuse_only');
SELECT pg_temp.expect('la porteuse propose 60 / 40 avant que l''invité ne réponde : personne à faire réaccepter', pg_temp.ask(2, format(
  $q$SELECT jsonb_array_length(public.set_need_response_shares(%L, '{"f9c20000-0000-4000-8000-000000000002": 60, "f9c20000-0000-4000-8000-000000000003": 40}')->'reconfirm')::text$q$,
  (SELECT v FROM ids WHERE k = 'proposal'))), '0');

SELECT pg_temp.expect('la personne 3 accepte, et sa part avec', pg_temp.ask(3, format(
  $q$SELECT public.answer_need_coresponder_invitation(%L, true)$q$, (SELECT v FROM ids WHERE k = 'r3'))), 'accepted');
SELECT pg_temp.expect('la personne 5 décline', pg_temp.ask(5, format(
  $q$SELECT public.answer_need_coresponder_invitation(%L, false)$q$, (SELECT v FROM ids WHERE k = 'r5'))), 'declined');
SELECT pg_temp.expect('des parts qui changent : le co-répondant engagé réaccepte', pg_temp.ask(2, format(
  $q$SELECT jsonb_array_length(public.set_need_response_shares(%L, '{"f9c20000-0000-4000-8000-000000000002": 50, "f9c20000-0000-4000-8000-000000000003": 50}')->'reconfirm')::text$q$,
  (SELECT v FROM ids WHERE k = 'proposal'))), '1');
SELECT pg_temp.expect('le co-répondant est de nouveau en attente', (SELECT status FROM public.quest_proposal_responders
  WHERE id = (SELECT v FROM ids WHERE k = 'r3')::uuid), 'invited');
SELECT pg_temp.refused('pas d''acceptation tant qu''il n''a pas réaccepté', pg_temp.ask(1, format(
  $q$SELECT public.decide_quest_proposal(%L, 'accept')::text$q$, (SELECT v FROM ids WHERE k = 'proposal'))), 'need_response.invitations_pending');
SELECT pg_temp.expect('il réaccepte sa part de 50 %', pg_temp.ask(3, format(
  $q$SELECT public.answer_need_coresponder_invitation(%L, true)$q$, (SELECT v FROM ids WHERE k = 'r3'))), 'accepted');
SELECT pg_temp.refused('une invitation déclinée ne se renvoie pas', pg_temp.ask(2, format(
  $q$SELECT public.invite_need_coresponder(%L, 'f9c20000-0000-4000-8000-000000000005')::text$q$, (SELECT v FROM ids WHERE k = 'proposal'))),
  'need_response.declined');

-- ── Se parler : conversation privée, participants par la base ─────────────────────────────────────────────────────
INSERT INTO ids SELECT 'conv', pg_temp.ask(2, format(
  $q$SELECT (public.open_need_response_conversation(%L))->>'conversation_id'$q$, (SELECT v FROM ids WHERE k = 'proposal')));
SELECT pg_temp.expect('la conversation réunit la porteuse, le co-répondant engagé et la créatrice', (SELECT string_agg(right(user_id::text, 1), ',' ORDER BY user_id)
  FROM public.conversation_participants WHERE conversation_id = (SELECT v FROM ids WHERE k = 'conv')::uuid), '1,2,3');
SELECT pg_temp.refused('personne n''y ajoute un participant à la main', pg_temp.ask(2, format(
  $q$INSERT INTO public.conversation_participants (conversation_id, user_id) VALUES (%L, 'f9c20000-0000-4000-8000-000000000004') RETURNING 'écrit'$q$,
  (SELECT v FROM ids WHERE k = 'conv'))), '42501');
SELECT pg_temp.refused('une personne extérieure n''ouvre pas la conversation', pg_temp.ask(4, format(
  $q$SELECT public.open_need_response_conversation(%L)::text$q$, (SELECT v FROM ids WHERE k = 'proposal'))), 'need_response.not_party');

-- ── Échange découverte exigé ──────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.refused('pas d''acceptation avant l''échange découverte exigé', pg_temp.ask(1, format(
  $q$SELECT public.decide_quest_proposal(%L, 'accept')::text$q$, (SELECT v FROM ids WHERE k = 'proposal'))), 'need_response.discovery_call_required');
SELECT pg_temp.expect('la visio reçoit un lien Jitsi impossible à deviner', pg_temp.ask(2, format(
  $q$SELECT ((public.schedule_need_discovery_call(%L, now() - interval '30 minutes'))->>'call_url') ~ '^https://meet\.jit\.si/ctg-[0-9a-f]{64}$'$q$,
  (SELECT v FROM ids WHERE k = 'proposal')))::text, 'true');
SELECT pg_temp.expect('une personne extérieure ne lit pas le lien de la visio', pg_temp.ask(4, format(
  $q$SELECT count(*)::text FROM public.quest_need_calls WHERE proposal_id = %L$q$, (SELECT v FROM ids WHERE k = 'proposal'))), '0');
SELECT pg_temp.refused('la porteuse n''accepte pas sa propre réponse', pg_temp.ask(2, format(
  $q$SELECT public.decide_quest_proposal(%L, 'accept')::text$q$, (SELECT v FROM ids WHERE k = 'proposal'))), '42501');
SELECT pg_temp.refused('le statut ne s''écrit pas depuis le navigateur', pg_temp.ask(1, format(
  $q$UPDATE public.quest_proposals SET status = 'ACCEPTED' WHERE id = %L RETURNING 'écrit'$q$, (SELECT v FROM ids WHERE k = 'proposal'))),
  'quest_proposal.decide_via_rpc');

-- ── Accepter : inscription au registre, sans le cadre ─────────────────────────────────────────────────────────────
SELECT pg_temp.expect('la créatrice accepte', pg_temp.ask(1, format(
  $q$SELECT (public.decide_quest_proposal(%L, 'accept') IS NOT NULL)::text$q$, (SELECT v FROM ids WHERE k = 'proposal'))), 'true');
SELECT pg_temp.expect('porteuse et co-répondant entrent au registre comme contributeurs, sans cadre accepté à leur place',
  (SELECT string_agg(right(user_id::text, 1) || '=' || access_level || ':' || coalesce(cadre_version::text, '-'), ',' ORDER BY user_id)
   FROM public.quest_participants WHERE quest_id = 'f9c20000-0000-4000-8000-0000000000a1'
     AND user_id IN ('f9c20000-0000-4000-8000-000000000002', 'f9c20000-0000-4000-8000-000000000003', 'f9c20000-0000-4000-8000-000000000005')),
  '2=contributeur:-,3=contributeur:-');
SELECT pg_temp.expect('les 10 crédits du séquestre sont répartis selon les parts acceptées (5 / 5)',
  (SELECT string_agg(right(user_id::text, 1) || '=' || amount::text, ',' ORDER BY user_id) FROM public.credit_transactions
   WHERE related_entity_id = 'f9c20000-0000-4000-8000-0000000000a1' AND source = 'QUEST_PROPOSAL_ACCEPTED'), '2=5,3=5');
SELECT pg_temp.expect('le séquestre est débité une fois, du total', (SELECT escrow_credits::text FROM public.quests
  WHERE id = 'f9c20000-0000-4000-8000-0000000000a1'), '0');
SELECT pg_temp.expect('le co-répondant est prévenu de l''acceptation', pg_temp.ask(1, format(
  $q$SELECT (public.notify_need_response_decided(%L))->>'inserted'$q$, (SELECT v FROM ids WHERE k = 'proposal'))), '1');
SELECT pg_temp.refused('une proposition décidée ne revient pas en attente', pg_temp.ask(1, format(
  $q$UPDATE public.quest_proposals SET status = 'PENDING' WHERE id = %L RETURNING 'écrit'$q$, (SELECT v FROM ids WHERE k = 'proposal'))),
  'quest_proposal.decide_via_rpc');

-- ── Réaliser, reconnaître, pourvoir ───────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('le co-répondant indique que c''est réalisé', pg_temp.ask(3, format(
  $q$SELECT 'ok' FROM public.mark_need_contribution_delivered(%L)$q$, (SELECT v FROM ids WHERE k = 'proposal'))), 'ok');
SELECT pg_temp.refused('la porteuse ne reconnaît pas son propre apport', pg_temp.ask(2, format(
  $q$SELECT public.recognize_need_contribution(%L)::text$q$, (SELECT v FROM ids WHERE k = 'proposal'))), 'need_response.managers_only');
SELECT pg_temp.refused('la porteuse ne marque pas le besoin pourvu', pg_temp.ask(2,
  $q$SELECT public.mark_quest_need_met('f9c20000-0000-4000-8000-0000000000b1')::text$q$), 'quest_need.managers_only');
SELECT pg_temp.expect('la commanditaire marque le besoin pourvu grâce à cet apport', pg_temp.ask(1, format(
  $q$SELECT 'ok' FROM public.mark_quest_need_met('f9c20000-0000-4000-8000-0000000000b1', %L)$q$, (SELECT v FROM ids WHERE k = 'proposal'))), 'ok');
SELECT pg_temp.expect('pourvu : quand, par qui, quel apport, et l''apport est reconnu', (SELECT
  n.status || ':' || (n.met_by = 'f9c20000-0000-4000-8000-000000000001')::text || ':' || (n.met_proposal_id::text = (SELECT v FROM ids WHERE k = 'proposal'))::text
  || ':' || (p.recognized_at IS NOT NULL)::text
  FROM public.quest_needs n JOIN public.quest_proposals p ON p.id = n.met_proposal_id WHERE n.id = 'f9c20000-0000-4000-8000-0000000000b1'), 'MET:true:true:true');
SELECT pg_temp.expect('les personnes engagées sont prévenues', pg_temp.ask(1,
  $q$SELECT (public.notify_quest_need_met('f9c20000-0000-4000-8000-0000000000b1'))->>'inserted'$q$), '2');

-- ── Droits ────────────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('les fonctions internes ne s''appellent pas depuis le navigateur',
  (SELECT string_agg(p.proname, ',' ORDER BY p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname IN ('need_response_register', 'need_response_sync_conversation', 'jitsi_room_url',
     'need_response_engaged', 'need_response_managers') AND has_function_privilege('authenticated', p.oid, 'EXECUTE')), NULL);
SELECT pg_temp.expect('rien n''est ouvert aux visiteurs sans compte',
  (SELECT string_agg(p.proname, ',' ORDER BY p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND (p.proname LIKE '%need_response%' OR p.proname LIKE '%need_coresponder%'
     OR p.proname IN ('schedule_need_discovery_call', 'mark_quest_need_met', 'notify_quest_need_met', 'notify_need_call_scheduled'))
     AND has_function_privilege('anon', p.oid, 'EXECUTE')), NULL);

ROLLBACK;
