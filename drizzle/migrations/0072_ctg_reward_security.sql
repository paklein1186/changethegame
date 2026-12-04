ALTER TABLE public.ctg_transactions ADD COLUMN IF NOT EXISTS reward_key text;
CREATE UNIQUE INDEX IF NOT EXISTS ctg_transactions_reward_key_unique ON public.ctg_transactions(user_id, reward_key) WHERE reward_key IS NOT NULL;
CREATE OR REPLACE FUNCTION public.emit_ctg_for_contribution(p_user_id uuid, p_contribution_type text, p_related_entity_id text DEFAULT NULL, p_related_entity_type text DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 v_actor uuid := auth.uid(); v_privileged boolean := coalesce(auth.role() = 'service_role', false);
 v_evidence text; v_entity_type text := p_related_entity_type; v_key text; v_rule record;
 v_user_amount numeric; v_commons_amount numeric; v_new_balance numeric; v_multiplier numeric := 1; v_tx_type text;
BEGIN
 IF v_actor IS NOT NULL THEN v_privileged := v_privileged OR public.has_role(v_actor, 'admin') OR public.has_role(v_actor, 'superadmin'); END IF;
 IF v_actor IS NULL AND NOT v_privileged THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF p_user_id IS NULL OR nullif(p_related_entity_id, '') IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'missing_evidence'); END IF;
 IF NOT v_privileged AND p_user_id <> v_actor AND p_contribution_type NOT IN ('ritual_participation', 'contribution_verified') THEN RAISE EXCEPTION 'Cannot claim another user reward' USING ERRCODE = '42501'; END IF;
 -- Persisted evidence, never the browser's label, authorizes an ordinary user's reward.
 IF v_privileged THEN v_evidence := p_related_entity_id;
 ELSE
 CASE p_contribution_type
 WHEN 'quest_created' THEN
  SELECT id::text INTO v_evidence FROM quests WHERE id::text = p_related_entity_id AND created_by_user_id = p_user_id AND NOT is_deleted; v_entity_type := 'quest';
 WHEN 'quest_completed' THEN
  SELECT q.id::text INTO v_evidence FROM quests q WHERE q.id::text = p_related_entity_id AND q.status = 'COMPLETED' AND NOT q.is_deleted AND (q.created_by_user_id = p_user_id OR EXISTS (SELECT 1 FROM quest_participants p WHERE p.quest_id = q.id AND p.user_id = p_user_id AND p.status = 'ACCEPTED')); v_entity_type := 'quest';
 WHEN 'subtask_completed' THEN
  SELECT id::text INTO v_evidence FROM quest_subtasks WHERE id::text = p_related_entity_id AND status = 'DONE' AND (completed_by_user_id = p_user_id OR assignee_user_id = p_user_id OR p_user_id::text = ANY(coalesce(assignee_user_ids, '{}'::text[]))); v_entity_type := 'subtask';
 WHEN 'guild_created' THEN
  SELECT id::text INTO v_evidence FROM guilds WHERE id::text = p_related_entity_id AND created_by_user_id = p_user_id AND NOT is_deleted; v_entity_type := 'guild';
 WHEN 'service_delivered' THEN
  SELECT id::text INTO v_evidence FROM bookings WHERE id::text = p_related_entity_id AND provider_user_id = p_user_id AND status = 'COMPLETED' AND NOT is_deleted; v_entity_type := 'booking';
 WHEN 'post_published' THEN
  SELECT p.id::text INTO v_evidence FROM feed_posts p WHERE p.author_user_id = p_user_id AND NOT p.is_deleted AND (p.id::text = p_related_entity_id OR (p.context_id::text = p_related_entity_id AND p.context_type = p_related_entity_type) OR (p_related_entity_id = p_user_id::text AND p_related_entity_type = 'user' AND p.context_type = 'USER')) AND NOT EXISTS (SELECT 1 FROM ctg_transactions t WHERE t.user_id = p_user_id AND t.reward_key = 'post_published:' || p.id::text) ORDER BY p.created_at, p.id LIMIT 1; v_entity_type := 'post';
 WHEN 'comment_given' THEN
  SELECT c.id::text INTO v_evidence FROM comments c WHERE c.author_id = p_user_id AND NOT c.is_deleted AND (c.id::text = p_related_entity_id OR (c.target_id::text = p_related_entity_id AND c.target_type = p_related_entity_type)) AND NOT EXISTS (SELECT 1 FROM ctg_transactions t WHERE t.user_id = p_user_id AND t.reward_key = 'comment_given:' || c.id::text) ORDER BY c.created_at, c.id LIMIT 1; v_entity_type := 'comment';
 WHEN 'trust_given' THEN
  SELECT e.id::text INTO v_evidence FROM trust_edges e WHERE e.created_by = p_user_id AND e.from_node_type = 'profile' AND e.from_node_id = p_user_id AND e.status = 'active' AND (e.id::text = p_related_entity_id OR e.to_node_id::text = p_related_entity_id) AND NOT EXISTS (SELECT 1 FROM ctg_transactions t WHERE t.user_id = p_user_id AND t.reward_key = 'trust_given:' || e.id::text) ORDER BY e.created_at, e.id LIMIT 1; v_entity_type := 'trust_edge';
 WHEN 'documentation' THEN
  SELECT d.id::text INTO v_evidence FROM guild_docs d WHERE d.created_by_user_id = p_user_id AND (d.id::text = p_related_entity_id OR d.guild_id::text = p_related_entity_id) AND NOT EXISTS (SELECT 1 FROM ctg_transactions t WHERE t.user_id = p_user_id AND t.reward_key = 'documentation:' || d.id::text) ORDER BY d.created_at, d.id LIMIT 1; v_entity_type := 'guild_doc';
 WHEN 'governance_vote' THEN
  SELECT poll_id::text INTO v_evidence FROM decision_poll_votes WHERE user_id = p_user_id AND (poll_id::text = p_related_entity_id OR id::text = p_related_entity_id) LIMIT 1; v_entity_type := 'decision';
 WHEN 'bounty_claimed' THEN
  SELECT bounty_id::text INTO v_evidence FROM ctg_bounty_claims WHERE user_id = p_user_id AND verified AND (bounty_id::text = p_related_entity_id OR id::text = p_related_entity_id) LIMIT 1; v_entity_type := 'bounty';
 WHEN 'course_published' THEN
  SELECT id::text INTO v_evidence FROM courses WHERE id::text = p_related_entity_id AND owner_user_id = p_user_id AND is_published AND NOT is_deleted; v_entity_type := 'course';
 WHEN 'course_completed' THEN
  SELECT course_id::text INTO v_evidence FROM course_enrollments WHERE user_id = p_user_id AND completed_at IS NOT NULL AND (course_id::text = p_related_entity_id OR id::text = p_related_entity_id) LIMIT 1; v_entity_type := 'course';
 WHEN 'event_hosted' THEN
  SELECT e.id::text INTO v_evidence FROM guild_events e WHERE e.created_by_user_id = p_user_id AND NOT e.is_cancelled AND (e.id::text = p_related_entity_id OR e.guild_id::text = p_related_entity_id) AND NOT EXISTS (SELECT 1 FROM ctg_transactions t WHERE t.user_id = p_user_id AND t.reward_key = 'event_hosted:' || e.id::text) ORDER BY e.created_at, e.id LIMIT 1; v_entity_type := 'event';
 WHEN 'natural_system_documented' THEN
  SELECT id::text INTO v_evidence FROM natural_systems WHERE id::text = p_related_entity_id AND created_by_user_id = p_user_id AND NOT is_deleted; v_entity_type := 'natural_system';
 WHEN 'profile_completed' THEN
  SELECT user_id::text INTO v_evidence FROM profiles WHERE user_id = p_user_id AND p_related_entity_id = p_user_id::text AND has_completed_onboarding AND nullif(trim(headline), '') IS NOT NULL AND nullif(trim(bio), '') IS NOT NULL; v_entity_type := 'profile';
 WHEN 'proposal_accepted' THEN
  SELECT id::text INTO v_evidence FROM quest_proposals WHERE id::text = p_related_entity_id AND proposer_id = p_user_id AND status = 'ACCEPTED'; v_entity_type := 'proposal';
 WHEN 'ritual_participation' THEN
  SELECT o.id::text INTO v_evidence FROM ritual_occurrences o JOIN rituals r ON r.id = o.ritual_id JOIN ritual_attendees a ON a.occurrence_id = o.id WHERE o.id::text = p_related_entity_id AND o.status = 'completed' AND a.user_id = p_user_id AND a.status = 'attending' AND (v_actor = p_user_id OR r.created_by_user_id = v_actor OR public.is_guild_admin(r.guild_id, v_actor) OR EXISTS (SELECT 1 FROM quests q WHERE q.id = r.quest_id AND q.created_by_user_id = v_actor)) LIMIT 1; v_entity_type := 'ritual';
 WHEN 'contribution_verified' THEN
  SELECT c.id::text INTO v_evidence FROM contribution_logs c JOIN quests q ON q.id = c.quest_id WHERE c.id::text = p_related_entity_id AND c.user_id = p_user_id AND c.status = 'verified' AND c.verified_by_user_id = v_actor AND v_actor <> p_user_id AND (q.created_by_user_id = v_actor OR public.is_guild_admin(q.guild_id, v_actor)); v_entity_type := 'contribution_log';
 ELSE v_evidence := NULL;
 END CASE;
 END IF;
 IF v_evidence IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'invalid_evidence'); END IF;
 SELECT * INTO v_rule FROM ctg_emission_rules WHERE contribution_type = p_contribution_type AND is_active LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'no_active_rule'); END IF;
 v_key := p_contribution_type || ':' || v_evidence;
 IF p_contribution_type IN ('stewardship_house', 'stewardship_territory') THEN v_key := v_key || ':' || to_char(now(), 'YYYY-MM'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
 IF EXISTS (SELECT 1 FROM ctg_transactions WHERE user_id = p_user_id AND reward_key = v_key) THEN RETURN jsonb_build_object('ok', false, 'reason', 'already_rewarded'); END IF;
 SELECT coalesce(multiplier, 1) INTO v_multiplier FROM harvest_windows WHERE is_active AND starts_at <= now() AND ends_at >= now() LIMIT 1;
 IF NOT FOUND THEN v_multiplier := 1; END IF;
 v_user_amount := floor(v_rule.ctg_amount * v_multiplier * (1 - v_rule.commons_share_percent / 100));
 v_commons_amount := v_rule.ctg_amount * v_multiplier - v_user_amount;
 INSERT INTO ctg_wallets(user_id, balance, lifetime_earned) VALUES(p_user_id, v_user_amount, v_user_amount) ON CONFLICT(user_id) DO UPDATE SET balance = ctg_wallets.balance + v_user_amount, lifetime_earned = ctg_wallets.lifetime_earned + v_user_amount, updated_at = now() RETURNING balance INTO v_new_balance;
 v_tx_type := CASE p_contribution_type
 WHEN 'subtask_completed' THEN 'EARNED_SUBTASK' WHEN 'quest_completed' THEN 'EARNED_QUEST' WHEN 'quest_created' THEN 'EARNED_QUEST'
 WHEN 'ritual_participation' THEN 'EARNED_RITUAL' WHEN 'governance_vote' THEN 'EARNED_GOVERNANCE' WHEN 'review_given' THEN 'EARNED_REVIEW'
 WHEN 'documentation' THEN 'EARNED_DOCUMENTATION' WHEN 'mentorship' THEN 'EARNED_MENTORSHIP' WHEN 'proposal_accepted' THEN 'EARNED_GOVERNANCE'
 WHEN 'ecological_annotation' THEN 'EARNED_ECOLOGICAL' WHEN 'service_delivered' THEN 'EARNED_SERVICE' WHEN 'comment_given' THEN 'EARNED_COMMENT'
 WHEN 'trust_given' THEN 'EARNED_TRUST' WHEN 'post_published' THEN 'EARNED_POST' WHEN 'guild_created' THEN 'EARNED_GUILD'
 WHEN 'profile_completed' THEN 'EARNED_PROFILE' WHEN 'bounty_claimed' THEN 'EARNED_BOUNTY' WHEN 'course_completed' THEN 'EARNED_COURSE'
 WHEN 'course_published' THEN 'EARNED_COURSE' WHEN 'event_hosted' THEN 'EARNED_EVENT' WHEN 'natural_system_documented' THEN 'EARNED_NATURAL_SYSTEM'
 ELSE 'EARNED_CONTRIBUTION' END;
 INSERT INTO ctg_transactions(user_id, amount, balance_after, type, note, related_entity_id, related_entity_type, reward_key) VALUES(p_user_id, v_user_amount, v_new_balance, v_tx_type, p_note, v_evidence, v_entity_type, v_key);
 UPDATE ctg_commons_wallet SET balance = balance + v_commons_amount, lifetime_received = lifetime_received + v_commons_amount, updated_at = now() WHERE id = (SELECT id FROM ctg_commons_wallet LIMIT 1);
 RETURN jsonb_build_object('ok', true, 'user_amount', v_user_amount, 'commons_amount', v_commons_amount, 'new_balance', v_new_balance);
END $$;
REVOKE EXECUTE ON FUNCTION public.emit_ctg_for_contribution(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.emit_ctg_for_contribution(uuid, text, text, text, text) TO authenticated, service_role;
-- Route legacy auto-emissions through the same evidence checks, not a client-authored label.
CREATE OR REPLACE FUNCTION public.emit_ctg_on_contribution() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_entity_id text;
BEGIN
 IF NEW.status NOT IN ('verified', 'logged') THEN RETURN NEW; END IF;
 v_entity_id := CASE WHEN NEW.contribution_type IN ('quest_created', 'quest_completed') THEN NEW.quest_id::text WHEN NEW.contribution_type = 'subtask_completed' THEN NEW.subtask_id::text ELSE NEW.id::text END;
 PERFORM public.emit_ctg_for_contribution(NEW.user_id, NEW.contribution_type, v_entity_id, 'contribution_log', 'Auto-émission : ' || NEW.title);
 RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.emit_ctg_on_contribution() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.credit_linked_subtask_contribution() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_key text; v_balance numeric;
BEGIN
 IF NEW.subtask_id IS NULL THEN RETURN NEW; END IF;
 IF NOT EXISTS (SELECT 1 FROM quest_subtasks s WHERE s.id = NEW.subtask_id AND s.quest_id = NEW.quest_id) THEN RAISE EXCEPTION 'Subtask must belong to the contribution quest' USING ERRCODE = '22023'; END IF;
 IF NOT EXISTS (SELECT 1 FROM quest_subtasks s JOIN quests q ON q.id = s.quest_id WHERE s.id = NEW.subtask_id AND NOT q.is_deleted AND (q.created_by_user_id = NEW.user_id OR s.assignee_user_id = NEW.user_id OR NEW.user_id::text = ANY(coalesce(s.assignee_user_ids, '{}'::text[])) OR EXISTS (SELECT 1 FROM quest_participants p WHERE p.quest_id = q.id AND p.user_id = NEW.user_id AND p.status = 'ACCEPTED'))) THEN RETURN NEW; END IF;
 v_key := 'linked_subtask:' || NEW.subtask_id::text;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 0));
 IF EXISTS (SELECT 1 FROM ctg_transactions WHERE user_id = NEW.user_id AND reward_key = v_key) THEN RETURN NEW; END IF;
 INSERT INTO ctg_wallets(user_id, balance, lifetime_earned) VALUES(NEW.user_id, 1, 1) ON CONFLICT(user_id) DO UPDATE SET balance = ctg_wallets.balance + 1, lifetime_earned = ctg_wallets.lifetime_earned + 1, updated_at = now() RETURNING balance INTO v_balance;
 INSERT INTO ctg_transactions(user_id, amount, balance_after, type, related_entity_id, related_entity_type, reward_key, note) VALUES(NEW.user_id, 1, v_balance, 'EARNED_SUBTASK', NEW.subtask_id::text, 'subtask', v_key, 'Subtask linked to contribution: ' || NEW.title);
 RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.credit_linked_subtask_contribution() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_credit_linked_subtask_contribution AFTER INSERT OR UPDATE OF subtask_id ON public.contribution_logs FOR EACH ROW EXECUTE FUNCTION public.credit_linked_subtask_contribution();
CREATE OR REPLACE FUNCTION public.distribute_commons_pulse(p_triggered_by uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_actor uuid := auth.uid(); v_wallet_id uuid; v_pool numeric; v_total_wu numeric; v_distributed numeric := 0; v_recipients integer := 0; v_share numeric; v_new_bal numeric; rec record;
BEGIN
 IF NOT coalesce(auth.role() = 'service_role', false) THEN
  IF v_actor IS NULL OR NOT (public.has_role(v_actor, 'admin') OR public.has_role(v_actor, 'superadmin')) THEN RAISE EXCEPTION 'Platform admin required' USING ERRCODE = '42501'; END IF;
  IF p_triggered_by IS NOT NULL AND p_triggered_by <> v_actor THEN RAISE EXCEPTION 'Invalid initiator' USING ERRCODE = '42501'; END IF;
 END IF;
 SELECT id, balance INTO v_wallet_id, v_pool FROM ctg_commons_wallet LIMIT 1 FOR UPDATE;
 IF v_pool IS NULL OR v_pool < 1 THEN RETURN jsonb_build_object('ok', false, 'reason', 'pool_empty'); END IF;
 SELECT coalesce(sum(weighted_units), 0) INTO v_total_wu FROM contribution_logs WHERE created_at >= now() - interval '30 days' AND weighted_units > 0;
 IF v_total_wu = 0 THEN RETURN jsonb_build_object('ok', false, 'reason', 'no_contributors'); END IF;
 FOR rec IN SELECT user_id, sum(weighted_units) AS wu FROM contribution_logs WHERE created_at >= now() - interval '30 days' AND weighted_units > 0 GROUP BY user_id LOOP
  v_share := floor(rec.wu / v_total_wu * v_pool * 100) / 100;
  IF v_share < 0.1 THEN CONTINUE; END IF;
  INSERT INTO ctg_wallets(user_id, balance, lifetime_earned) VALUES(rec.user_id, v_share, v_share) ON CONFLICT(user_id) DO UPDATE SET balance = ctg_wallets.balance + v_share, lifetime_earned = ctg_wallets.lifetime_earned + v_share, updated_at = now() RETURNING balance INTO v_new_bal;
  INSERT INTO ctg_transactions(user_id, amount, balance_after, type, note) VALUES(rec.user_id, v_share, v_new_bal, 'COMMONS_EMISSION', 'Commons Pulse distribution');
  v_distributed := v_distributed + v_share; v_recipients := v_recipients + 1;
 END LOOP;
 UPDATE ctg_commons_wallet SET balance = balance - v_distributed, updated_at = now() WHERE id = v_wallet_id;
 INSERT INTO commons_pulse_history(total_distributed, recipients_count, triggered_by_user_id) VALUES(v_distributed, v_recipients, coalesce(v_actor, p_triggered_by));
 RETURN jsonb_build_object('ok', true, 'distributed', v_distributed, 'recipients', v_recipients);
END $$;
REVOKE EXECUTE ON FUNCTION public.distribute_commons_pulse(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.distribute_commons_pulse(uuid) TO authenticated, service_role;
NOTIFY pgrst, 'reload schema';