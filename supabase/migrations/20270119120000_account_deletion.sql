-- Suppression réelle d'un compte (décisions de PA du 2026-12-15).
--
-- Avant : « Supprimer mon compte » déconnectait sans rien effacer, et admin-delete-user n'effaçait que `profiles`
-- avant auth.admin.deleteUser. La plupart des tables gardaient un user_id orphelin, et sept clés étrangères en
-- NO ACTION faisaient échouer l'effacement du compte de connexion.
--
-- Désormais :
--   1. account_deletion_blockers(p_user) liste ce qui empêche la suppression (seul·e admin d'une guilde ou d'une
--      organisation, seul·e responsable d'une quête ouverte, adhésion ou commande de sièges payée par la personne
--      et pas résiliée, abonnement Stripe à la plateforme, réservation confirmée à venir, dernier superadmin, part
--      de la coopérative). Une personne ne lit que les siens ; le serveur lit ceux de n'importe qui.
--   2. perform_account_deletion(p_user), réservée au serveur, relit ces blocages puis, dans une seule transaction :
--      efface ce qui décrit la personne, garde sans elle ce dont les autres dépendent, annule ses demandes de
--      réservation en attente et libère les sièges qu'elle occupe. Elle ne touche jamais `shareholdings` ni les
--      écritures monétaires. Elle peut être relancée sans effet de bord.
--   3. La fonction edge delete-my-account (et admin-delete-user) appelle 1, puis 2, puis auth.admin.deleteUser.
--
-- Ce qui reste (publications, commentaires, messages, contributions, parts de valeur, transactions, réservations
-- passées, votes) garde l'identifiant du compte supprimé, qui ne mène plus à rien : il n'y a plus ni profil, ni
-- compte de connexion, ni adresse e-mail. C'est déjà la règle des journaux sans clé étrangère (guild_seat_events,
-- coin_transactions, ctg_transactions…), et elle laisse justes les parts de valeur des quêtes. L'interface affiche
-- « Compte supprimé » quand un auteur n'a plus de profil ; aucun champ de contenu ne reçoit ce texte.
--
-- Clés étrangères : celles qui visaient le compte en NO ACTION passent en ON DELETE SET NULL, et les registres
-- monétaires qui disparaissaient en CASCADE (agent_transactions, guild_credit_purchases, guild_credit_uses)
-- aussi. C'est la solution la plus sûre : la base coupe elle-même le lien, même pour un compte effacé depuis le
-- tableau de bord Supabase, et aucune ligne dont d'autres dépendent n'est perdue. Les clés sont retrouvées par
-- leur colonne (leur nom en production n'est pas connu) et recréées NOT VALID, pour ne pas relire les tables.
-- perform_account_deletion vide en plus toute autre clé NO ACTION vers le compte qu'elle trouverait, et refuse
-- clairement si l'une d'elles est obligatoire.
--
-- Toute nouvelle table qui porte un identifiant de personne doit entrer dans account_deletion_plan() : « delete »
-- si elle décrit la personne, « keep » si d'autres en dépendent (voir AGENTS.md).
--
-- Retour arrière : supabase/rollbacks/20270119120000_account_deletion.sql.
-- Test : supabase/tests/account_deletion_rls.sql.

-- ── 1. Clés étrangères vers le compte ─────────────────────────────────────────────────────────────────────────

DO $$
DECLARE
  r record;
  c record;
  v_found boolean;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    -- NO ACTION : bloquaient auth.admin.deleteUser
    ('biopoints_budgets', 'allocated_by_user_id', 'auth.users', 'id'),
    ('biopoints_transactions', 'user_id', 'auth.users', 'id'),
    ('gratitude_donations', 'from_user_id', 'auth.users', 'id'),
    ('natural_systems', 'created_by_user_id', 'auth.users', 'id'),
    ('quests', 'payout_user_id', 'auth.users', 'id'),
    ('stewardship_requests', 'reviewed_by_user_id', 'auth.users', 'id'),
    ('quest_campaigns', 'dispatched_by', 'public.profiles', 'user_id'),
    -- CASCADE : effaçaient des écritures monétaires
    ('agent_transactions', 'user_id', 'auth.users', 'id'),
    ('guild_credit_purchases', 'user_id', 'auth.users', 'id'),
    ('guild_credit_uses', 'user_id', 'auth.users', 'id')
  ) AS v(tbl, col, ref, ref_col)
  LOOP
    IF to_regclass('public.' || r.tbl) IS NULL OR to_regclass(r.ref) IS NULL THEN
      RAISE NOTICE 'account_deletion : table absente, clé ignorée (%.%)', r.tbl, r.col;
      CONTINUE;
    END IF;
    v_found := false;
    FOR c IN
      SELECT con.conname
      FROM pg_constraint con
      JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
      WHERE con.contype = 'f' AND con.conrelid = ('public.' || r.tbl)::regclass
        AND con.confrelid = r.ref::regclass AND array_length(con.conkey, 1) = 1 AND a.attname = r.col
    LOOP
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', r.tbl, c.conname);
      v_found := true;
    END LOOP;
    IF NOT v_found THEN
      RAISE NOTICE 'account_deletion : aucune clé trouvée sur %.%', r.tbl, r.col;
      CONTINUE;
    END IF;
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I DROP NOT NULL', r.tbl, r.col);
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s (%I) ON DELETE SET NULL NOT VALID',
      r.tbl, r.tbl || '_' || r.col || '_fkey', r.col, r.ref, r.ref_col);
  END LOOP;
END $$;

-- ── 2. Le plan : chaque colonne qui désigne une personne, et ce qu'elle devient ─────────────────────────────────
-- delete   : la ligne décrit la personne, elle est effacée.
-- set_null : la ligne reste, la colonne est vidée (référence secondaire, ou contact).
-- keep     : d'autres en dépendent ; la ligne reste avec l'identifiant du compte supprimé, qui ne mène plus à rien
--            (ou la clé étrangère le vide, quand elle est en SET NULL).
-- L'ordre compte : une ligne est effacée avant celles dont elle dépend.

CREATE OR REPLACE FUNCTION public.account_deletion_plan()
RETURNS TABLE (step integer, table_name text, column_name text, action text)
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT (row_number() OVER ())::integer, t, c, a FROM (VALUES
    -- Assistant, Pi, agents : conversations et réglages privés
    ('assistant_proposals', 'user_id', 'delete'),
    ('assistant_sessions', 'user_id', 'delete'),
    ('assistant_settings', 'user_id', 'delete'),
    ('assistant_watches', 'user_id', 'delete'),
    ('pi_triggers', 'user_id', 'delete'),
    ('pi_memories', 'user_id', 'delete'),
    ('pi_news_seen', 'user_id', 'delete'),
    ('pi_conversations', 'user_id', 'delete'),
    ('action_cards', 'user_id', 'delete'),
    ('agent_conversations', 'user_id', 'delete'),
    ('agent_hires', 'user_id', 'delete'),
    ('agent_access_consents', 'user_id', 'delete'),
    ('agent_billing_profiles', 'payer_id', 'delete'),
    ('guild_agent_conversations', 'member_user_id', 'delete'),
    ('integration_drafts', 'user_id', 'delete'),
    ('territory_chat_logs', 'user_id', 'set_null'),
    -- Compétences, CV, signaux
    ('capability_findings', 'owner_id', 'delete'),
    ('capability_runs', 'owner_id', 'delete'),
    ('capability_sector_notes', 'owner_id', 'delete'),
    ('capability_inputs', 'user_id', 'delete'),
    ('capabilities', 'owner_id', 'delete'),
    ('profile_signals', 'user_id', 'delete'),
    ('profile_masked_items', 'user_id', 'delete'),
    ('opportunity_feedback', 'user_id', 'delete'),
    ('opportunity_match_pings', 'user_id', 'delete'),
    ('opportunity_outcomes', 'helper_id', 'delete'),
    -- Disponibilités, agenda, jetons
    ('availability_exceptions', 'provider_user_id', 'delete'),
    ('availability_rules', 'provider_user_id', 'delete'),
    ('unit_availability', 'unit_id', 'delete'),
    ('calendar_busy_events', 'user_id', 'delete'),
    ('calendar_subcalendar_preferences', 'user_id', 'delete'),
    ('calendar_connections', 'user_id', 'delete'),
    ('ics_feeds', 'owner_user_id', 'delete'),
    ('site_codes', 'owner_id', 'delete'),
    ('site_sync_notifications', 'user_id', 'delete'),
    ('guild_mcp_tokens', 'created_by', 'delete'),
    -- Réglages, préférences, traces d'usage
    ('notification_preferences', 'user_id', 'delete'),
    ('notifications', 'user_id', 'delete'),
    -- Les notifications envoyées aux autres portent le nom de la personne dans leur texte : effacées aussi.
    ('notifications', 'sender_user_id', 'delete'),
    ('broadcast_recipients', 'user_id', 'delete'),
    ('digest_read_items', 'user_id', 'delete'),
    ('journey_step_skips', 'user_id', 'delete'),
    ('user_tab_preferences', 'user_id', 'delete'),
    ('user_work_items', 'user_id', 'delete'),
    ('user_pinned_quests', 'user_id', 'delete'),
    ('highlighted_quests', 'user_id', 'delete'),
    ('user_guild_favorites', 'user_id', 'delete'),
    ('quest_visits', 'user_id', 'delete'),
    ('rate_limit_entries', 'user_id', 'delete'),
    ('weekly_usage', 'user_id', 'delete'),
    ('personal_tasks', 'user_id', 'delete'),
    ('task_assignees', 'user_id', 'delete'),
    ('giveback_distribution_rules', 'user_id', 'delete'),
    ('referrals', 'owner_user_id', 'delete'),
    ('user_blocks', 'blocker_id', 'delete'),
    ('user_blocks', 'blocked_id', 'delete'),
    -- Profil : langues, territoires, sujets, gamification
    ('user_spoken_languages', 'user_id', 'delete'),
    ('user_territories', 'user_id', 'delete'),
    ('user_topics', 'user_id', 'delete'),
    ('topic_stewards', 'user_id', 'delete'),
    ('achievements', 'user_id', 'delete'),
    ('user_milestones', 'user_id', 'delete'),
    ('leaderboard_scores', 'user_id', 'delete'),
    ('xp_events', 'user_id', 'delete'),
    ('xp_transactions', 'user_id', 'delete'),
    ('activity_log', 'actor_user_id', 'delete'),
    ('websites', 'owner_id', 'delete'),
    ('search_index', 'entity_id', 'delete'),
    ('content_translations', 'entity_id', 'delete'),
    ('trust_edges', 'to_node_id', 'delete'),
    -- Suivis et appartenances
    ('follows', 'follower_id', 'delete'),
    ('follows', 'target_id', 'delete'),
    ('comment_mentions', 'mentioned_user_id', 'delete'),
    ('guild_members', 'user_id', 'delete'),
    ('company_members', 'user_id', 'delete'),
    ('pod_members', 'user_id', 'delete'),
    ('quest_participants', 'user_id', 'delete'),
    ('quest_register_optouts', 'user_id', 'delete'),
    ('quest_access_grants', 'user_id', 'delete'),
    ('quest_access_requests', 'user_id', 'delete'),
    ('quest_hosts', 'entity_id', 'delete'),
    ('quest_resources', 'offered_by', 'delete'),
    ('quest_update_upvotes', 'user_id', 'delete'),
    ('guild_applications', 'applicant_user_id', 'delete'),
    ('pod_applications', 'applicant_user_id', 'delete'),
    ('company_applications', 'applicant_user_id', 'delete'),
    ('guild_role_requests', 'user_id', 'delete'),
    ('guild_claim_requests', 'user_id', 'delete'),
    ('company_claim_requests', 'user_id', 'delete'),
    ('entity_suggestions', 'user_id', 'delete'),
    ('entity_edit_suggestions', 'suggested_by', 'delete'),
    ('guild_quest_proposals', 'proposed_by', 'delete'),
    ('integration_records', 'validated_by', 'delete'),
    ('stewardship_requests', 'requester_user_id', 'delete'),
    ('guild_affiliations', 'user_id', 'delete'),
    ('entity_member_roles', 'user_id', 'delete'),
    ('entity_member_roles_archive', 'user_id', 'delete'),
    ('methodology_practitioners', 'user_id', 'delete'),
    ('methodology_stewards', 'user_id', 'delete'),
    ('cooperative_designations', 'designated_user_id', 'delete'),
    ('college_seats', 'seat_user_id', 'delete'),
    ('college_seats', 'holder_user_id', 'delete'),
    ('course_enrollments', 'user_id', 'delete'),
    ('lesson_completions', 'user_id', 'delete'),
    -- Adhésions : les formules payées par la personne pour d'autres restent, sans payeur
    ('user_guild_plans', 'payer_user_id', 'set_null'),
    ('user_guild_plans', 'user_id', 'delete'),
    ('user_guild_memberships', 'user_id', 'delete'),
    ('user_subscriptions', 'user_id', 'delete'),
    ('user_roles', 'user_id', 'delete'),
    -- Références secondaires vidées
    ('companies', 'contact_user_id', 'set_null'),
    ('guilds', 'created_by_user_id', 'set_null'),
    ('feature_suggestions', 'user_id', 'set_null'),
    ('biopoints_budgets', 'allocated_by_user_id', 'set_null'),
    ('natural_systems', 'created_by_user_id', 'set_null'),
    ('quests', 'payout_user_id', 'set_null'),
    ('stewardship_requests', 'reviewed_by_user_id', 'set_null'),
    ('quest_campaigns', 'dispatched_by', 'set_null'),
    -- Gardé : d'autres en dépendent
    ('feed_posts', 'author_user_id', 'keep'),
    ('comments', 'author_id', 'keep'),
    ('quest_updates', 'author_id', 'keep'),
    ('direct_messages', 'sender_id', 'keep'),
    ('conversation_participants', 'user_id', 'keep'),
    ('conversations', 'created_by', 'keep'),
    ('broadcast_messages', 'sender_user_id', 'keep'),
    ('unit_chat_messages', 'sender_user_id', 'keep'),
    ('attachments', 'uploaded_by_user_id', 'keep'),
    ('post_upvotes', 'user_id', 'keep'),
    ('comment_upvotes', 'user_id', 'keep'),
    ('attachment_upvotes', 'user_id', 'keep'),
    ('quest_proposal_upvotes', 'user_id', 'keep'),
    ('starred_excerpts', 'created_by_user_id', 'keep'),
    ('starred_excerpt_upvotes', 'user_id', 'keep'),
    ('territory_excerpt_upvotes', 'user_id', 'keep'),
    ('trust_edge_useful_marks', 'user_id', 'keep'),
    ('trust_edges', 'from_node_id', 'keep'),
    ('contribution_logs', 'user_id', 'keep'),
    ('contribution_compensations', 'user_id', 'keep'),
    ('contribution_review_votes', 'reviewer_user_id', 'keep'),
    ('contributor_exits', 'user_id', 'keep'),
    ('exit_votes', 'voter_user_id', 'keep'),
    ('quest_value_pie_log', 'contributor_id', 'keep'),
    ('quest_distributions', 'distributed_by', 'keep'),
    ('quest_funding', 'funder_user_id', 'keep'),
    ('quest_funding_contributions', 'funder_user_id', 'keep'),
    ('mission_agreements', 'owner_user_id', 'keep'),
    ('contract_signatories', 'user_id', 'keep'),
    ('amendment_votes', 'user_id', 'keep'),
    ('decision_poll_votes', 'user_id', 'keep'),
    ('ritual_attendees', 'user_id', 'keep'),
    ('bookings', 'requester_id', 'keep'),
    ('bookings', 'provider_user_id', 'keep'),
    ('guild_event_attendees', 'user_id', 'keep'),
    ('coin_transactions', 'user_id', 'keep'),
    ('coin_withdrawal_requests', 'user_id', 'keep'),
    ('credit_transactions', 'user_id', 'keep'),
    ('ctg_transactions', 'user_id', 'keep'),
    ('ctg_wallets', 'user_id', 'keep'),
    ('ctg_bounty_claims', 'user_id', 'keep'),
    ('demurrage_log', 'user_id', 'keep'),
    ('biopoints_transactions', 'user_id', 'keep'),
    ('gratitude_donations', 'from_user_id', 'keep'),
    ('agent_transactions', 'user_id', 'keep'),
    ('guild_credit_transactions', 'user_id', 'keep'),
    ('guild_credit_purchases', 'user_id', 'keep'),
    ('guild_credit_uses', 'user_id', 'keep'),
    ('guild_solidarity_code_uses', 'user_id', 'keep'),
    ('course_purchases', 'user_id', 'keep'),
    ('shareholdings', 'user_id', 'keep'),
    ('guild_affiliation_events', 'user_id', 'keep'),
    ('guild_seat_events', 'user_id', 'keep'),
    ('distribution_unfairness_reports', 'reporter_user_id', 'keep'),
    ('reports', 'reporter_id', 'keep'),
    ('vision_bank', 'user_id', 'keep'),
    ('opportunity_requests', 'requester_id', 'keep'),
    ('quests', 'created_by_user_id', 'keep'),
    ('pods', 'creator_id', 'keep'),
    ('courses', 'owner_user_id', 'keep'),
    ('agents', 'creator_user_id', 'keep'),
    ('quest_needs', 'created_by_user_id', 'keep'),
    ('rituals', 'created_by_user_id', 'keep'),
    ('guild_events', 'created_by_user_id', 'keep'),
    ('guild_docs', 'created_by_user_id', 'keep'),
    ('decision_polls', 'created_by', 'keep'),
    ('discussion_rooms', 'created_by_user_id', 'keep'),
    ('territory_excerpts', 'created_by_user_id', 'keep'),
    ('territory_memory', 'created_by_user_id', 'keep'),
    ('partnerships', 'created_by_user_id', 'keep'),
    ('quest_contracts', 'created_by', 'keep'),
    ('job_positions', 'created_by_user_id', 'keep'),
    ('actor_company_origins', 'user_id', 'keep')
  ) AS v(t, c, a)
$$;

REVOKE ALL ON FUNCTION public.account_deletion_plan() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_deletion_plan() TO service_role;

-- Exécute une étape du plan sur une table qui existe (la production peut différer des migrations). La valeur est
-- comparée dans le type de la colonne, pour garder ses index.
CREATE OR REPLACE FUNCTION public.account_deletion_apply(p_table text, p_column text, p_action text, p_value uuid)
RETURNS bigint LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_type text;
  v_cast text;
  v_n bigint := 0;
BEGIN
  SELECT c.udt_name INTO v_type FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = p_table AND c.column_name = p_column;
  IF v_type IS NULL OR p_value IS NULL THEN RETURN 0; END IF;
  v_cast := CASE WHEN v_type = 'uuid' THEN 'uuid' ELSE 'text' END;
  IF p_action = 'delete' THEN
    EXECUTE format('DELETE FROM public.%I WHERE %I = $1::%s', p_table, p_column, v_cast) USING p_value;
  ELSIF p_action = 'set_null' THEN
    EXECUTE format('UPDATE public.%I SET %I = NULL WHERE %I = $1::%s', p_table, p_column, p_column, v_cast) USING p_value;
  ELSE
    RETURN 0;
  END IF;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

-- Appelée seulement par perform_account_deletion : personne d'autre ne l'exécute, pas même le serveur.
REVOKE ALL ON FUNCTION public.account_deletion_apply(text, text, text, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ── 3. Les blocages ──────────────────────────────────────────────────────────────────────────────────────────
-- kind : sole_guild_admin, sole_company_admin, sole_quest_lead, guild_membership, seat_order,
--        platform_subscription, upcoming_booking, last_superadmin, shareholder.
-- entity_type / entity_id : de quoi faire un lien (guild, company, quest, booking) ; label : le nom public de la
-- guilde, de l'organisation ou de la quête, ou le titre du service réservé. Jamais un montant ni un identifiant
-- Stripe.

CREATE OR REPLACE FUNCTION public.account_deletion_blockers(p_user uuid DEFAULT auth.uid())
RETURNS TABLE (kind text, entity_type text, entity_id uuid, label text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  v_server boolean := coalesce(auth.role(), '') = 'service_role'
    OR (auth.uid() IS NULL AND coalesce(auth.role(), '') NOT IN ('anon', 'authenticated'));
BEGIN
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT v_server AND p_user IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Une personne ne lit que ses propres blocages' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  -- Seul·e admin d'une guilde non supprimée : personne d'autre, avec un profil, ne l'administre.
  SELECT 'sole_guild_admin'::text, 'guild'::text, g.id, g.name::text
  FROM public.guilds g
  WHERE NOT coalesce(g.is_deleted, false)
    AND public.is_direct_guild_admin(g.id, p_user)
    AND NOT EXISTS (
      SELECT 1 FROM (
        SELECT gm.user_id AS u FROM public.guild_members gm WHERE gm.guild_id = g.id AND gm.role = 'ADMIN'::guild_member_role
        UNION SELECT g.created_by_user_id
        UNION SELECT gm.user_id FROM public.guild_admin_entities e
          JOIN public.guild_members gm ON gm.guild_id = e.entity_id AND gm.role = 'ADMIN'::guild_member_role
          WHERE e.guild_id = g.id AND e.entity_type = 'GUILD'
        UNION SELECT cm.user_id FROM public.guild_admin_entities e
          JOIN public.company_members cm ON cm.company_id = e.entity_id
          WHERE e.guild_id = g.id AND e.entity_type = 'COMPANY'
      ) other
      WHERE other.u IS NOT NULL AND other.u <> p_user
        AND EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.user_id = other.u)
        AND public.is_guild_admin(g.id, other.u))

  UNION ALL
  -- Seul·e admin d'une organisation non supprimée.
  SELECT 'sole_company_admin', 'company', c.id, c.name::text
  FROM public.companies c
  WHERE NOT coalesce(c.is_deleted, false) AND c.merged_into_id IS NULL
    AND public.is_company_admin(c.id, p_user)
    AND NOT EXISTS (
      SELECT 1 FROM public.company_members cm
      WHERE cm.company_id = c.id AND cm.user_id <> p_user AND upper(cm.role) IN ('ADMIN', 'OWNER')
        AND EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.user_id = cm.user_id))

  UNION ALL
  -- Seul·e responsable d'une quête ouverte : la personne la mène (créatrice ou responsable du registre) et
  -- personne d'autre ne peut l'administrer (canAdministerQuest = is_quest_admin, admins de la guilde compris).
  SELECT 'sole_quest_lead', 'quest', q.id, q.title::text
  FROM public.quests q
  WHERE NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
    AND q.status::text NOT IN ('COMPLETED', 'CANCELLED', 'DRAFT')
    AND (q.created_by_user_id = p_user OR EXISTS (
      SELECT 1 FROM public.quest_participants p
      WHERE p.quest_id = q.id AND p.user_id = p_user AND (p.ends_at IS NULL OR p.ends_at > now())
        AND (p.access_level = 'lead' OR (coalesce(p.access_level, 'lead') = 'lead'
             AND upper(coalesce(p.role::text, '')) IN ('ADMIN', 'OWNER', 'HOST', 'CO_HOST')))))
    AND NOT EXISTS (
      SELECT 1 FROM (
        SELECT q.created_by_user_id AS u
        UNION SELECT p.user_id FROM public.quest_participants p WHERE p.quest_id = q.id
        UNION SELECT g.created_by_user_id FROM public.guilds g WHERE g.id = q.guild_id
        UNION SELECT gm.user_id FROM public.guild_members gm
          WHERE gm.role = 'ADMIN'::guild_member_role
            AND (gm.guild_id = q.guild_id OR (upper(coalesce(q.owner_type::text, '')) = 'GUILD' AND gm.guild_id::text = q.owner_id::text))
        UNION SELECT cm.user_id FROM public.company_members cm
          WHERE upper(coalesce(q.owner_type::text, '')) = 'COMPANY' AND cm.company_id::text = q.owner_id::text
        UNION SELECT gm.user_id FROM public.quest_hosts h
          JOIN public.guild_members gm ON gm.guild_id = h.entity_id AND gm.role = 'ADMIN'::guild_member_role
          WHERE h.quest_id = q.id AND upper(h.entity_type) = 'GUILD'
        UNION SELECT cm.user_id FROM public.quest_hosts h
          JOIN public.company_members cm ON cm.company_id = h.entity_id
          WHERE h.quest_id = q.id AND upper(h.entity_type) = 'COMPANY'
        UNION SELECT h.entity_id FROM public.quest_hosts h
          WHERE h.quest_id = q.id AND upper(h.entity_type) IN ('USER', 'PROFILE')
      ) other
      WHERE other.u IS NOT NULL AND other.u <> p_user
        AND EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.user_id = other.u)
        AND public.is_quest_admin(q.id, other.u))

  UNION ALL
  -- Adhésion payée par la personne, par abonnement Stripe, en cours et pas résiliée (les sièges d'une commande
  -- sont comptés par la commande ci-dessous).
  SELECT DISTINCT 'guild_membership', 'guild', g.id, g.name::text
  FROM public.user_guild_plans pl
  JOIN public.guilds g ON g.id = pl.guild_id
  WHERE coalesce(pl.payer_user_id, pl.user_id) = p_user
    AND pl.status IN ('active', 'past_due', 'grace')
    AND NOT coalesce(pl.cancel_at_period_end, false)
    AND coalesce(pl.stripe_subscription_id, '') LIKE 'sub\_%'
    AND NOT EXISTS (SELECT 1 FROM public.guild_seat_orders o WHERE o.stripe_subscription_id = pl.stripe_subscription_id)

  UNION ALL
  -- Commande de sièges payée par la personne en son nom, par abonnement Stripe, en cours et pas résiliée.
  SELECT DISTINCT 'seat_order', 'guild', g.id, g.name::text
  FROM public.guild_seat_orders o
  JOIN public.guilds g ON g.id = o.guild_id
  WHERE (o.payer_entity_type IS NULL OR upper(o.payer_entity_type) IN ('PROFILE', 'USER'))
    AND coalesce(o.payer_entity_id, o.ordered_by) = p_user
    AND o.status IN ('active', 'past_due')
    AND NOT coalesce(o.cancel_at_period_end, false)
    AND coalesce(o.stripe_subscription_id, '') LIKE 'sub\_%'

  UNION ALL
  -- Abonnement Stripe à la plateforme encore actif.
  SELECT 'platform_subscription', NULL::text, NULL::uuid, NULL::text
  WHERE EXISTS (
    SELECT 1 FROM public.user_subscriptions s
    WHERE s.user_id = p_user AND s.is_current AND s.status::text IN ('ACTIVE', 'TRIAL')
      AND s.canceled_at IS NULL AND coalesce(s.stripe_subscription_id, '') LIKE 'sub\_%')

  UNION ALL
  -- Réservation confirmée à venir, comme prestataire ou comme demandeur (les demandes en attente seront annulées).
  SELECT 'upcoming_booking', 'booking', b.id, s.title::text
  FROM public.bookings b
  LEFT JOIN public.services s ON s.id = b.service_id
  WHERE NOT coalesce(b.is_deleted, false)
    AND (b.requester_id = p_user OR b.provider_user_id = p_user)
    AND upper(coalesce(b.status, '')) IN ('ACCEPTED', 'CONFIRMED')
    AND (coalesce(b.start_date_time, b.requested_date_time) IS NULL OR coalesce(b.start_date_time, b.requested_date_time) > now())

  UNION ALL
  -- Dernier superadmin (set_user_role le garde déjà).
  SELECT 'last_superadmin', NULL, NULL, NULL
  WHERE EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p_user AND ur.role::text = 'superadmin')
    AND (SELECT count(*) FROM public.user_roles ur WHERE ur.role::text = 'superadmin') <= 1

  UNION ALL
  -- Sociétaire : une part non remboursée en son nom propre. Sortir de la coopérative suit les statuts.
  SELECT 'shareholder', NULL, NULL, NULL
  WHERE EXISTS (
    SELECT 1 FROM public.shareholdings sh
    WHERE sh.user_id = p_user AND sh.refunded_at IS NULL AND sh.number_of_shares > 0
      AND sh.company_id IS NULL AND sh.share_class IN ('A', 'B', 'C'));
END $$;

REVOKE ALL ON FUNCTION public.account_deletion_blockers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.account_deletion_blockers(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.account_deletion_blockers(uuid) IS
  'Ce qui empêche de supprimer un compte, avec de quoi faire un lien. Une personne ne lit que les siens ; le serveur lit ceux de tout compte. Aucun montant ni identifiant Stripe.';

-- ── 4. La suppression ────────────────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.perform_account_deletion(p_user uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_blockers jsonb;
  v_profile_id uuid;
  v_avatar text;
  v_emails text[];
  v_counts jsonb := '{}'::jsonb;
  v_n bigint;
  v_key uuid;
  r record;
BEGIN
  IF coalesce(auth.role(), '') IN ('anon', 'authenticated') OR auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'La suppression d''un compte passe par le serveur' USING ERRCODE = '42501';
  END IF;
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'Compte attendu' USING ERRCODE = '22023';
  END IF;

  -- Deux suppressions du même compte ne se croisent pas.
  PERFORM pg_advisory_xact_lock(hashtextextended('account_deletion:' || p_user::text, 0));

  SELECT coalesce(jsonb_agg(to_jsonb(b)), '[]'::jsonb) INTO v_blockers FROM public.account_deletion_blockers(p_user) b;
  IF jsonb_array_length(v_blockers) > 0 THEN
    RETURN jsonb_build_object('status', 'blocked', 'blockers', v_blockers);
  END IF;

  SELECT pr.id, pr.avatar_url INTO v_profile_id, v_avatar FROM public.profiles pr WHERE pr.user_id = p_user;
  SELECT array_remove(ARRAY[
      (SELECT lower(pr.email) FROM public.profiles pr WHERE pr.user_id = p_user),
      (SELECT lower(u.email::text) FROM auth.users u WHERE u.id = p_user)], NULL)
    INTO v_emails;

  -- Demandes de réservation en attente : annulées. Les réservations passées restent, sans la personne.
  UPDATE public.bookings SET status = 'CANCELLED'
  WHERE upper(coalesce(status, '')) = 'PENDING' AND (requester_id = p_user OR provider_user_id = p_user);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN v_counts := v_counts || jsonb_build_object('bookings.cancelled', v_n); END IF;

  -- Sièges occupés : rendus à l'entité qui les paie (comme take_back_seat), avec une trace dans le journal.
  INSERT INTO public.guild_seat_events (guild_id, seat_id, entity_type, entity_id, action, user_id, reason)
  SELECT c.guild_id, c.id, c.payer_entity_type, c.payer_entity_id, 'released', p_user, 'account_deleted'
  FROM public.guild_membership_codes c WHERE c.redeemed_by_user_id = p_user AND c.revoked_at IS NULL;
  UPDATE public.guild_membership_codes
  SET code = public.new_membership_code(), redeemed_by_user_id = NULL, redeemed_at = NULL,
      occupant_entity_type = NULL, occupant_entity_id = NULL
  WHERE redeemed_by_user_id = p_user AND revoked_at IS NULL;

  -- Tâches pas encore faites : la personne n'y est plus assignée. Les tâches faites gardent qui les a faites.
  UPDATE public.quest_subtasks
  SET assignee_user_id = CASE WHEN assignee_user_id = p_user THEN NULL ELSE assignee_user_id END,
      assignee_user_ids = array_remove(coalesce(assignee_user_ids::text[], '{}'), p_user::text)
  WHERE upper(coalesce(status::text, '')) <> 'DONE'
    AND (assignee_user_id = p_user OR p_user::text = ANY(coalesce(assignee_user_ids::text[], '{}')));

  -- Distributions de quête : le montant reste, le nom recopié au moment de la distribution s'en va.
  UPDATE public.quest_distributions d
  SET recipient_snapshot = jsonb_set(d.recipient_snapshot, '{recipients}',
    (SELECT coalesce(jsonb_agg(CASE WHEN x->>'user_id' = p_user::text THEN x - 'name' ELSE x END), '[]'::jsonb)
     FROM jsonb_array_elements(d.recipient_snapshot->'recipients') x))
  WHERE jsonb_typeof(d.recipient_snapshot->'recipients') = 'array'
    AND d.recipient_snapshot->'recipients' @> jsonb_build_array(jsonb_build_object('user_id', p_user::text));

  -- Inscriptions aux évènements : la place reste (paiement, jauge), sans nom, adresse ni note.
  UPDATE public.guild_event_attendees
  SET user_id = NULL, email = NULL, name = NULL, notes = NULL
  WHERE user_id = p_user OR (email IS NOT NULL AND lower(email) = ANY(v_emails));

  -- Invitations envoyées à son adresse.
  DELETE FROM public.quest_email_invites WHERE lower(email) = ANY(v_emails);

  -- Le plan.
  FOR r IN SELECT p.table_name, p.column_name, p.action FROM public.account_deletion_plan() p
           WHERE p.action IN ('delete', 'set_null') ORDER BY p.step
  LOOP
    v_n := public.account_deletion_apply(r.table_name, r.column_name, r.action, p_user);
    IF v_n > 0 THEN v_counts := v_counts || jsonb_build_object(r.table_name || '.' || r.column_name, v_n); END IF;
  END LOOP;

  -- Services de la personne, après ses compétences (les effacer recrée ou met en pause ses formats) : effacés, sauf
  -- ceux qu'une réservation cite (la clé est en NO ACTION) ; ceux-là sont retirés et vidés de leur description, le
  -- titre restant pour que la réservation passée dise ce qui a été réservé.
  DELETE FROM public.availability_rules ar
  WHERE ar.service_id IN (SELECT s.id FROM public.services s
                          WHERE s.provider_guild_id IS NULL AND (s.owner_id::text = p_user::text OR (s.owner_id IS NULL AND s.provider_user_id = p_user)));
  UPDATE public.services s
  SET is_deleted = true, is_active = false, deleted_at = coalesce(s.deleted_at, now()), description = NULL, image_url = NULL,
      location_text = NULL, online_location_url_template = NULL
  WHERE s.provider_guild_id IS NULL AND (s.owner_id::text = p_user::text OR (s.owner_id IS NULL AND s.provider_user_id = p_user))
    AND EXISTS (SELECT 1 FROM public.bookings b WHERE b.service_id = s.id);
  DELETE FROM public.services s
  WHERE s.provider_guild_id IS NULL AND (s.owner_id::text = p_user::text OR (s.owner_id IS NULL AND s.provider_user_id = p_user))
    AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.service_id = s.id);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN v_counts := v_counts || jsonb_build_object('services', v_n); END IF;

  -- Traductions et entrée de recherche rangées sous l'identifiant du profil plutôt que du compte.
  IF v_profile_id IS NOT NULL THEN
    PERFORM public.account_deletion_apply('content_translations', 'entity_id', 'delete', v_profile_id);
    PERFORM public.account_deletion_apply('search_index', 'entity_id', 'delete', v_profile_id);
  END IF;

  -- Toute autre clé NO ACTION vers le compte ou son profil, que les migrations ne connaissent pas : vidée si elle le
  -- peut ; sinon la suppression s'arrête ici, sans rien avoir écrit.
  FOR r IN
    SELECT con.conrelid::regclass AS tbl, a.attname AS col, a.attnotnull AS notnull, fa.attname AS ref_col,
           con.confrelid = 'public.profiles'::regclass AS to_profile
    FROM pg_constraint con
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
    JOIN pg_attribute fa ON fa.attrelid = con.confrelid AND fa.attnum = con.confkey[1]
    WHERE con.contype = 'f' AND array_length(con.conkey, 1) = 1 AND con.confdeltype IN ('a', 'r')
      AND con.connamespace = 'public'::regnamespace
      AND con.confrelid IN ('auth.users'::regclass, 'public.profiles'::regclass)
      AND con.conrelid <> 'public.profiles'::regclass
  LOOP
    v_key := CASE WHEN r.to_profile AND r.ref_col = 'id' THEN v_profile_id ELSE p_user END;
    CONTINUE WHEN v_key IS NULL;
    EXECUTE format('SELECT count(*) FROM %s WHERE %I = $1', r.tbl, r.col) INTO v_n USING v_key;
    CONTINUE WHEN v_n = 0;
    IF r.notnull THEN
      RAISE EXCEPTION 'account_deletion: %.% désigne ce compte et ne peut pas être vidé', r.tbl, r.col USING ERRCODE = '23503';
    END IF;
    EXECUTE format('UPDATE %s SET %I = NULL WHERE %I = $1', r.tbl, r.col, r.col) USING v_key;
    v_counts := v_counts || jsonb_build_object(r.tbl::text || '.' || r.col, v_n);
  END LOOP;

  -- Le profil en dernier (nom, photo, bio, liens, e-mail, soldes affichés).
  DELETE FROM public.profiles WHERE user_id = p_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN v_counts := v_counts || jsonb_build_object('profiles', v_n); END IF;

  -- La photo n'est effacée du stockage que si rien d'autre ne l'affiche.
  IF v_avatar IS NOT NULL AND (
       EXISTS (SELECT 1 FROM public.guilds g WHERE g.logo_url = v_avatar OR g.banner_url = v_avatar)
    OR EXISTS (SELECT 1 FROM public.companies c WHERE c.logo_url = v_avatar OR c.banner_url = v_avatar)
    OR EXISTS (SELECT 1 FROM public.quests q WHERE q.cover_image_url = v_avatar)) THEN
    v_avatar := NULL;
  END IF;

  RETURN jsonb_build_object('status', 'deleted', 'avatar_url', v_avatar, 'counts', v_counts);
END $$;

REVOKE ALL ON FUNCTION public.perform_account_deletion(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.perform_account_deletion(uuid) TO service_role;

COMMENT ON FUNCTION public.perform_account_deletion(uuid) IS
  'Réservée au serveur (delete-my-account, admin-delete-user). Relit les blocages, puis efface ce qui décrit la personne et garde sans elle ce dont les autres dépendent, en une transaction. Ne touche jamais shareholdings ni les écritures monétaires. Peut être relancée.';
