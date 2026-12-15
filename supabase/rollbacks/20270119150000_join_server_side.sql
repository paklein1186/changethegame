-- Remet le plan de suppression de compte de 20270119120000 (avant la table entity_invitations).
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

-- Annule 20270119150000_join_server_side.sql : rejoindre redevient décidé par l'écran seul.
-- ATTENTION : cela rouvre l'auto-inscription dans n'importe quelle guilde (même INVITE_ONLY), en HOST dans un pod,
-- et les candidatures créées directement en APPROVED. À ne lancer que si les écrans de la version précédente sont
-- republiés en même temps (ils écrivent directement dans les tables).
-- Les règles recréées sont celles d'avant, sous leurs noms d'origine ; une règle retirée par la boucle de la
-- migration sous un autre nom (voir ses NOTICE) est à recréer à la main.

-- Règles d'origine
DROP POLICY IF EXISTS "Guild admins add members" ON public.guild_members;
DROP POLICY IF EXISTS "Guild admins update members" ON public.guild_members;
DROP POLICY IF EXISTS "Guild admins remove members" ON public.guild_members;
DROP POLICY IF EXISTS "Company admins add members" ON public.company_members;
DROP POLICY IF EXISTS "Pod hosts add members" ON public.pod_members;

DROP POLICY IF EXISTS "Users can join guilds" ON public.guild_members;
CREATE POLICY "Users can join guilds" ON public.guild_members FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can join or admins can add members" ON public.guild_members;
CREATE POLICY "Users can join or admins can add members" ON public.guild_members FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.guild_members gm
    WHERE gm.guild_id = guild_members.guild_id AND gm.user_id = auth.uid() AND gm.role = 'ADMIN'));
DROP POLICY IF EXISTS "Guild admins manage members" ON public.guild_members;
CREATE POLICY "Guild admins manage members" ON public.guild_members FOR ALL TO authenticated
  USING (public.is_guild_admin(guild_id, auth.uid())) WITH CHECK (public.is_guild_admin(guild_id, auth.uid()));

DROP POLICY IF EXISTS "Users can join companies or admins can invite" ON public.company_members;
CREATE POLICY "Users can join companies or admins can invite" ON public.company_members FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.company_members cm
    WHERE cm.company_id = company_members.company_id AND cm.user_id = auth.uid() AND cm.role = 'ADMIN'));

DROP POLICY IF EXISTS "Users can join pods" ON public.pod_members;
CREATE POLICY "Users can join pods" ON public.pod_members FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can join pods or hosts can invite" ON public.pod_members;
CREATE POLICY "Users can join pods or hosts can invite" ON public.pod_members FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.pod_members pm
    WHERE pm.pod_id = pod_members.pod_id AND pm.user_id = auth.uid() AND pm.role = 'HOST'));

GRANT INSERT, UPDATE ON public.guild_applications, public.company_applications, public.pod_applications TO authenticated;
DROP POLICY IF EXISTS "Users can submit applications" ON public.guild_applications;
CREATE POLICY "Users can submit applications" ON public.guild_applications FOR INSERT WITH CHECK (auth.uid() = applicant_user_id);
DROP POLICY IF EXISTS "Guild admins can update applications" ON public.guild_applications;
CREATE POLICY "Guild admins can update applications" ON public.guild_applications FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.guild_members WHERE guild_members.guild_id = guild_applications.guild_id
    AND guild_members.user_id = auth.uid() AND guild_members.role = 'ADMIN'));
DROP POLICY IF EXISTS "Users can submit pod applications" ON public.pod_applications;
CREATE POLICY "Users can submit pod applications" ON public.pod_applications FOR INSERT WITH CHECK (auth.uid() = applicant_user_id);
DROP POLICY IF EXISTS "Pod admins can update pod applications" ON public.pod_applications;
CREATE POLICY "Pod admins can update pod applications" ON public.pod_applications FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.pod_members WHERE pod_members.pod_id = pod_applications.pod_id
    AND pod_members.user_id = auth.uid() AND pod_members.role = 'HOST'));
DROP POLICY IF EXISTS "Users can submit company applications" ON public.company_applications;
CREATE POLICY "Users can submit company applications" ON public.company_applications FOR INSERT WITH CHECK (auth.uid() = applicant_user_id);
DROP POLICY IF EXISTS "Company admins can update company applications" ON public.company_applications;
CREATE POLICY "Company admins can update company applications" ON public.company_applications FOR UPDATE TO authenticated
  USING (public.is_company_admin(company_id, auth.uid()));

-- Garde des rôles d'origine (20261204100000) : un admin d'organisation peut de nouveau nommer un OWNER.
CREATE OR REPLACE FUNCTION public.guard_member_role()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_allowed boolean;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR upper(NEW.role::text) NOT IN ('ADMIN', 'OWNER') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.role::text = OLD.role::text AND NEW.user_id = OLD.user_id
     AND to_jsonb(NEW) -> TG_ARGV[0] = to_jsonb(OLD) -> TG_ARGV[0] THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'guild_members' THEN
    v_allowed := public.is_guild_admin((to_jsonb(NEW) ->> 'guild_id')::uuid, auth.uid());
  ELSE
    v_allowed := public.is_company_admin((to_jsonb(NEW) ->> 'company_id')::uuid, auth.uid())
      OR EXISTS (SELECT 1 FROM public.companies c
                 WHERE c.id = (to_jsonb(NEW) ->> 'company_id')::uuid AND c.contact_user_id = auth.uid());
  END IF;
  IF NOT (coalesce(v_allowed, false) OR public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Only an admin can name an admin' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- Fonctions et invitations (les invitations en cours sont perdues).
DROP FUNCTION IF EXISTS public.decide_join_application(text, uuid, boolean, text);
DROP FUNCTION IF EXISTS public.join_entity(text, uuid, jsonb, text);
DROP FUNCTION IF EXISTS public.entity_join_add_member(text, uuid, uuid);
DROP FUNCTION IF EXISTS public.create_entity_invitation(text, uuid, uuid, integer);
DROP TABLE IF EXISTS public.entity_invitations;
DROP FUNCTION IF EXISTS public.entity_invitation_hash(text);
DROP FUNCTION IF EXISTS public.entity_join_admin(text, uuid, uuid);
DROP FUNCTION IF EXISTS public.is_pod_host(uuid, uuid);
