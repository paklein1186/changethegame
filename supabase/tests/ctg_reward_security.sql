-- Run through the privileged data-query tool, or psql with a database-owner connection.
-- All fixtures, credits and notifications are rolled back, including on failure.
BEGIN;
DO $$
DECLARE
  u uuid := gen_random_uuid(); other_user uuid := gen_random_uuid();
  q uuid := gen_random_uuid(); q2 uuid := gen_random_uuid(); s uuid := gen_random_uuid();
  result jsonb; balance_before numeric; balance_after numeric; admin_id uuid; reward_type text;
BEGIN
  -- Rule: disconnected callers cannot mint or distribute.
  IF has_function_privilege('anon', 'public.emit_ctg_for_contribution(uuid,text,text,text,text)', 'EXECUTE') THEN RAISE EXCEPTION 'anon can mint'; END IF;
  IF has_function_privilege('anon', 'public.distribute_commons_pulse(uuid)', 'EXECUTE') THEN RAISE EXCEPTION 'anon can distribute'; END IF;
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  BEGIN
    PERFORM public.emit_ctg_for_contribution(u, 'quest_created', q::text, 'quest');
    RAISE EXCEPTION 'anonymous mint succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true);
  -- Rule: an ordinary user cannot trigger Commons Pulse.
  BEGIN
    PERFORM public.distribute_commons_pulse(u);
    RAISE EXCEPTION 'ordinary user distributed commons';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  -- Rule: an ordinary user cannot mint for someone else.
  BEGIN
    PERFORM public.emit_ctg_for_contribution(other_user, 'quest_created', q::text, 'quest');
    RAISE EXCEPTION 'cross-user mint succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  -- Rule: a made-up action never pays.
  result := public.emit_ctg_for_contribution(u, 'quest_created', q::text, 'quest');
  IF result->>'reason' IS DISTINCT FROM 'invalid_evidence' THEN RAISE EXCEPTION 'fake quest accepted: %', result; END IF;
  FOREACH reward_type IN ARRAY ARRAY['quest_created','quest_completed','subtask_completed','guild_created','service_delivered','post_published','comment_given','trust_given','documentation','governance_vote','bounty_claimed','course_published','course_completed','event_hosted','natural_system_documented','profile_completed','proposal_accepted','ritual_participation','contribution_verified'] LOOP
    result := public.emit_ctg_for_contribution(u, reward_type, gen_random_uuid()::text, 'test');
    IF result->>'reason' IS DISTINCT FROM 'invalid_evidence' THEN RAISE EXCEPTION 'fake action accepted for %: %', reward_type, result; END IF;
  END LOOP;

  INSERT INTO quests(id, title, created_by_user_id) VALUES(q, 'CTG rollback test', u), (q2, 'CTG rollback test 2', u);
  INSERT INTO quest_subtasks(id, quest_id, title, assignee_user_id) VALUES(s, q, 'CTG rollback task', u);
  -- Rule: legitimate creation keeps the configured 10-token / 10%-commons reward.
  result := public.emit_ctg_for_contribution(u, 'quest_created', q::text, 'quest');
  IF result->>'ok' IS DISTINCT FROM 'true' OR (result->>'user_amount')::numeric IS DISTINCT FROM 9 OR (result->>'commons_amount')::numeric IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'wrong quest reward: %', result; END IF;
  SELECT balance INTO balance_before FROM ctg_wallets WHERE user_id = u;
  -- Rule: repeating a reward cannot increase the wallet.
  result := public.emit_ctg_for_contribution(u, 'quest_created', q::text, 'quest');
  SELECT balance INTO balance_after FROM ctg_wallets WHERE user_id = u;
  IF result->>'reason' IS DISTINCT FROM 'already_rewarded' OR balance_after IS DISTINCT FROM balance_before THEN RAISE EXCEPTION 'duplicate reward paid'; END IF;

  -- Rule: a linked contribution credits exactly 1 token and its real resulting balance.
  INSERT INTO contribution_logs(user_id, quest_id, subtask_id, title, contribution_type, status)
    VALUES(u, q, s, 'Linked contribution', 'TIME', 'pending');
  SELECT balance INTO balance_after FROM ctg_wallets WHERE user_id = u;
  IF balance_after IS DISTINCT FROM balance_before + 1 THEN RAISE EXCEPTION 'linked subtask did not credit 1'; END IF;
  IF NOT EXISTS (SELECT 1 FROM ctg_transactions t WHERE t.user_id = u AND t.reward_key = 'linked_subtask:' || s::text AND t.amount = 1 AND t.balance_after = balance_before + 1 AND t.type = 'EARNED_SUBTASK') THEN RAISE EXCEPTION 'missing valid bonus transaction'; END IF;
  -- Rule: linking the same task again does not pay twice.
  INSERT INTO contribution_logs(user_id, quest_id, subtask_id, title, contribution_type, status)
    VALUES(u, q, s, 'Same task again', 'TIME', 'pending');
  SELECT balance INTO balance_after FROM ctg_wallets WHERE user_id = u;
  IF balance_after IS DISTINCT FROM balance_before + 1 THEN RAISE EXCEPTION 'duplicate task link paid'; END IF;
  -- Rule: a task from another quest is rejected atomically.
  BEGIN
    INSERT INTO contribution_logs(user_id, quest_id, subtask_id, title, contribution_type, status)
      VALUES(u, q2, s, 'Wrong quest', 'TIME', 'pending');
    RAISE EXCEPTION 'wrong-quest link accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  -- Rule: a plain logged TIME contribution remains saveable and mints nothing.
  INSERT INTO contribution_logs(user_id, quest_id, title, contribution_type, status)
    VALUES(u, q, 'Logged TIME', 'TIME', 'logged');
  SELECT balance INTO balance_after FROM ctg_wallets WHERE user_id = u;
  IF balance_after IS DISTINCT FROM balance_before + 1 THEN RAISE EXCEPTION 'unproven logged contribution paid'; END IF;

  -- Rule: attribution cannot impersonate another initiator, even for admins.
  SELECT user_id INTO admin_id FROM user_roles WHERE role IN ('admin', 'superadmin') LIMIT 1;
  IF admin_id IS NULL THEN RAISE EXCEPTION 'admin-path test needs an existing platform admin'; END IF;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  BEGIN
    PERFORM public.distribute_commons_pulse(u);
    RAISE EXCEPTION 'spoofed initiator accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE NOTICE 'ctg_reward_security: all rules passed; fixtures will be rolled back';
END $$;
ROLLBACK;