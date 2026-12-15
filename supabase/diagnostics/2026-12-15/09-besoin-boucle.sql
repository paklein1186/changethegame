-- Vérification, en lecture seule, de la migration 20270119200000_quest_need_loop (boucle du besoin).
-- À coller dans l'éditeur SQL de Supabase après l'application. N'écrit rien et ne lit aucune adresse e-mail.
-- Chaque ligne doit afficher « ok » ; toute autre valeur dit ce qui manque.

-- 1. Colonnes ajoutées
SELECT 'colonnes' AS controle,
  CASE WHEN count(*) = 15 THEN 'ok' ELSE 'manque : ' || (15 - count(*))::text || ' colonne(s)' END AS resultat
FROM information_schema.columns
WHERE table_schema = 'public' AND (
  (table_name = 'quest_needs' AND column_name IN ('requires_discovery_call', 'response_channel', 'response_room_id', 'met_at', 'met_by', 'met_proposal_id'))
  OR (table_name = 'quest_proposals' AND column_name IN ('delivered_at', 'delivered_by', 'recognized_at', 'recognized_by'))
  OR (table_name = 'conversations' AND column_name = 'quest_proposal_id')
  OR (table_name = 'quest_proposal_responders' AND column_name IN ('share_pct', 'status', 'role'))
  OR (table_name = 'quest_need_calls' AND column_name = 'call_url'));

-- 2. Tables nouvelles : RLS active, aucune écriture pour les comptes
SELECT 'rls ' || c.relname AS controle,
  CASE WHEN c.relrowsecurity
        AND NOT has_table_privilege('authenticated', c.oid, 'INSERT')
        AND NOT has_table_privilege('authenticated', c.oid, 'UPDATE')
        AND NOT has_table_privilege('authenticated', c.oid, 'DELETE')
       THEN 'ok' ELSE 'écriture ouverte ou RLS inactive' END
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('quest_proposal_responders', 'quest_need_calls');

-- 3. Fonctions des écrans : présentes, ouvertes aux comptes, fermées aux visiteurs
SELECT 'fonction ' || f AS controle,
  CASE WHEN p.oid IS NULL THEN 'absente'
       WHEN NOT has_function_privilege('authenticated', p.oid, 'EXECUTE') THEN 'fermée aux comptes'
       WHEN has_function_privilege('anon', p.oid, 'EXECUTE') THEN 'ouverte aux visiteurs'
       ELSE 'ok' END
FROM unnest(ARRAY['propose_need_contribution', 'invite_need_coresponder', 'answer_need_coresponder_invitation',
  'withdraw_need_coresponder', 'set_need_response_shares', 'open_need_response_conversation', 'schedule_need_discovery_call',
  'mark_need_contribution_delivered', 'recognize_need_contribution', 'mark_quest_need_met', 'need_response_detail',
  'opportunity_quest_need', 'notify_need_response', 'notify_need_response_invitation', 'notify_need_response_decided',
  'notify_need_call_scheduled', 'notify_quest_need_met', 'decide_quest_proposal', 'home_pending_actions']) f
LEFT JOIN LATERAL (SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                   WHERE n.nspname = 'public' AND p.proname = f LIMIT 1) p ON true;

-- 4. Fonctions internes : fermées aux comptes
SELECT 'interne ' || p.proname AS controle,
  CASE WHEN has_function_privilege('authenticated', p.oid, 'EXECUTE') THEN 'ouverte aux comptes' ELSE 'ok' END
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('need_response_register', 'need_response_sync_conversation', 'jitsi_room_url',
  'need_response_engaged', 'need_response_managers');

-- 5. Déclencheurs
SELECT 'déclencheur ' || t AS controle,
  CASE WHEN EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = t AND NOT tgisinternal) THEN 'ok' ELSE 'absent' END
FROM unnest(ARRAY['trg_guard_quest_need_loop', 'trg_guard_quest_proposal_writes', 'trg_quest_proposal_accept_gate',
  'trg_quest_proposal_after_decision', 'trg_keep_conversation_quest_proposal', 'trg_bookings_zz_call_url']) t;

-- 6. Règles restrictives sur les conversations de réponse
SELECT 'règle ' || x AS controle,
  CASE WHEN EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND policyname = x AND permissive = 'RESTRICTIVE')
       THEN 'ok' ELSE 'absente' END
FROM unnest(ARRAY['conv_insert_not_need_response', 'cp_insert_not_need_response']) x;

-- 7. Versions reprises : les ajouts de ce lot et ceux des lots d'avant
SELECT 'decide_quest_proposal répartit selon les parts' AS controle,
  CASE WHEN pg_get_functiondef('public.decide_quest_proposal(uuid, text, uuid)'::regprocedure) LIKE '%share_pct%'
        AND pg_get_functiondef('public.decide_quest_proposal(uuid, text, uuid)'::regprocedure) LIKE '%quest_escrow.credits_insufficient%'
       THEN 'ok' ELSE 'ancienne version' END
UNION ALL
SELECT 'home_pending_actions : invitations et réponses à décider',
  CASE WHEN pg_get_functiondef('public.home_pending_actions()'::regprocedure) LIKE '%need_response_invitation%'
        AND pg_get_functiondef('public.home_pending_actions()'::regprocedure) LIKE '%territory_steward_invitation%'
       THEN 'ok' ELSE 'ancienne version' END
UNION ALL
SELECT 'notification_fr_text : textes du besoin et des retraits de Coins',
  CASE WHEN (SELECT title FROM public.notification_fr_text('questNeedMet', '{"need":"x"}')) = 'Besoin pourvu : « x »'
        AND (SELECT title FROM public.notification_fr_text('coinWithdrawalFailed', '{}')) = 'Retrait non versé'
       THEN 'ok' ELSE 'textes manquants' END;

-- 8. Lien de visio : forme attendue (ne tire qu'une valeur, n'écrit rien)
SELECT 'lien jitsi' AS controle,
  CASE WHEN public.jitsi_room_url() ~ '^https://meet\.jit\.si/ctg-[0-9a-f]{64}$' THEN 'ok' ELSE 'forme inattendue' END;

-- 9. Les séances à venir confirmées d'un service en ligne ont un lien (attendu : 0)
SELECT 'réservations à venir sans lien' AS controle, count(*)::text AS resultat
FROM public.bookings b
WHERE upper(coalesce(b.status, '')) IN ('ACCEPTED', 'CONFIRMED') AND coalesce(btrim(b.call_url), '') = ''
  AND b.start_date_time > now() AND NOT coalesce(b.is_deleted, false)
  AND NOT EXISTS (SELECT 1 FROM public.services s WHERE s.id = b.service_id AND lower(coalesce(s.location_type, 'online')) = 'in_person');

-- 10. Activité (comptes seulement)
SELECT 'réponses à plusieurs' AS controle, count(DISTINCT proposal_id)::text AS resultat FROM public.quest_proposal_responders
UNION ALL SELECT 'échanges découverte programmés', count(*)::text FROM public.quest_need_calls
UNION ALL SELECT 'besoins pourvus avec leur apport', count(*)::text FROM public.quest_needs WHERE met_proposal_id IS NOT NULL;
