-- XP et crédits : seulement côté serveur (audit du 2026-12-15).
--
-- Trouvé dans le dépôt :
-- 1. grant_user_credits sautait tous ses contrôles quand auth.uid() était nul : un visiteur sans compte créditait
--    n'importe qui, de n'importe quel montant. Un compte connecté se créditait lui-même, de n'importe quel montant et
--    sous n'importe quel type de la liste (PURCHASE, ADMIN_GRANT…). Aucune révocation EXECUTE n'existait.
-- 2. grant_user_xp : tout compte connecté donnait n'importe quel montant d'XP à n'importe qui ; le navigateur
--    choisissait le montant (useXpCredits).
-- 3. process_trust_renewal ne vérifiait pas l'âge de l'attestation, et le créateur pouvait remettre
--    trust_edges.renewal_credit_granted à faux (règle UPDATE sans contrôle de colonne) : +2 crédits en boucle.
-- 4. release_pending_trust_xp (fonction edge release-pending-xp, clé de service) passait par grant_user_xp, qui levait
--    « Not authenticated » sans personne connectée : le surplus d'XP de confiance n'était jamais libéré.
--
-- Ce que fait cette migration :
-- • grant_user_xp et grant_user_credits ne s'exécutent plus que pour service_role et les fonctions SECURITY DEFINER ou
--   déclencheurs qui les appellent ; un garde interne refuse en plus tout appel direct (hors service_role) et tout
--   appel sans personne connectée hors service_role et hors déclencheur.
-- • Les gains déclenchés depuis le navigateur passent par claim_xp_reward(genre, identifiant) : la base lit l'appelant,
--   vérifie le fait (quête créée par lui, tâche faite, quête clôturée par un responsable…), fixe le montant (barème
--   xp_reward_scale pour l'XP, ligne de la quête ou de la tâche pour les crédits) et ne paie qu'une fois par fait
--   (xp_reward_claims.claim_key unique).
-- • process_trust_renewal exige une attestation confirmée il y a 12 mois au moins ; le créateur ne réécrit plus
--   last_confirmed_at, created_at ni renewal_credit_granted (guard_trust_edge_bookkeeping).
-- Retour en arrière : supabase/rollbacks/20270119130000_xp_credit_grants_caller.sql.
-- Test : supabase/tests/xp_credit_grants_rls.sql.

-- ---------------------------------------------------------------------------
-- 1. Barème de l'XP (montants repris tels quels de src/lib/xpRewards.ts)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.xp_reward_scale (
  xp_type text PRIMARY KEY,
  amount integer NOT NULL CHECK (amount >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.xp_reward_scale ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Barème de l'XP lisible" ON public.xp_reward_scale;
CREATE POLICY "Barème de l'XP lisible" ON public.xp_reward_scale FOR SELECT USING (true);
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.xp_reward_scale FROM PUBLIC, anon, authenticated;

INSERT INTO public.xp_reward_scale (xp_type, amount) VALUES
  ('QUEST_CREATED', 5),
  ('QUEST_COMPLETED_CREATOR', 40),
  ('QUEST_COMPLETED_USER', 30),
  ('SUBTASK_COMPLETED', 5),
  ('PROPOSAL_SUBMITTED', 3),
  ('GOVERNANCE_VOTE_CAST', 3),
  ('TERRITORY_MEMORY_CONTRIBUTED', 3),
  ('TERRITORY_CHAT_KNOWLEDGE', 10),
  ('TERRITORY_EXCERPT_CREATED', 3),
  ('TERRITORY_EXCERPT_UPVOTE_AUTHOR', 5),
  ('TERRITORY_EXCERPT_UPVOTE_CURATOR', 1)
ON CONFLICT (xp_type) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Registre des gains versés : une ligne par fait, par personne et par monnaie
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.xp_reward_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_key text NOT NULL UNIQUE,
  kind text NOT NULL,
  entity_id uuid NOT NULL,
  user_id uuid NOT NULL,
  actor_id uuid,
  reward_type text NOT NULL,
  xp integer NOT NULL DEFAULT 0,
  credits integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_xp_reward_claims_user ON public.xp_reward_claims (user_id, created_at DESC);
ALTER TABLE public.xp_reward_claims ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Ses propres gains" ON public.xp_reward_claims;
CREATE POLICY "Ses propres gains" ON public.xp_reward_claims FOR SELECT TO authenticated USING (user_id = auth.uid());
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.xp_reward_claims FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. grant_user_xp et grant_user_credits : réservées au serveur
-- ---------------------------------------------------------------------------
-- Le garde : service_role passe ; sinon il faut être appelé par une autre fonction (PG_CONTEXT a plus d'une ligne),
-- et avec une personne connectée sauf dans un déclencheur. Le REVOKE plus bas suffit en temps normal ; le garde tient
-- même si un EXECUTE était rouvert un jour (les migrations de Lovable ont déjà rouvert des règles fermées).
CREATE OR REPLACE FUNCTION public.grant_user_xp(
  _target_user_id uuid,
  _type text,
  _amount integer,
  _topic_id uuid DEFAULT NULL,
  _territory_id uuid DEFAULT NULL,
  _related_entity_type text DEFAULT NULL,
  _related_entity_id text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _ctx text;
  _current_xp integer;
  _current_xp_recent integer;
  _new_level integer;
  _today_total integer;
  _new_xp integer;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    IF auth.uid() IS NULL AND pg_trigger_depth() = 0 THEN
      RAISE EXCEPTION 'L''XP ne s''accorde que côté serveur' USING ERRCODE = '42501';
    END IF;
    GET DIAGNOSTICS _ctx = PG_CONTEXT;
    IF strpos(_ctx, E'\n') = 0 THEN
      RAISE EXCEPTION 'L''XP ne s''accorde que côté serveur' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF _target_user_id IS NULL OR _amount IS NULL OR _amount <= 0 THEN
    RETURN;
  END IF;

  -- Daily cap check for COMMENT_UPVOTED
  IF _type = 'COMMENT_UPVOTED' THEN
    SELECT COALESCE(SUM(amount), 0) INTO _today_total
    FROM xp_events
    WHERE user_id = _target_user_id
      AND type = 'COMMENT_UPVOTED'
      AND created_at >= date_trunc('day', now());

    IF _today_total >= 50 THEN
      RETURN;
    END IF;
  END IF;

  INSERT INTO xp_events (user_id, type, amount, topic_id, territory_id, related_entity_type, related_entity_id)
  VALUES (_target_user_id, _type, _amount, _topic_id, _territory_id, _related_entity_type, _related_entity_id);

  SELECT COALESCE(xp, 0), COALESCE(xp_recent_12m, 0)
  INTO _current_xp, _current_xp_recent
  FROM profiles
  WHERE user_id = _target_user_id
  FOR UPDATE;

  _new_xp := _current_xp + _amount;

  -- 15-level Regenerative Collaboration Ladder thresholds
  _new_level := CASE
    WHEN _new_xp >= 12000 THEN 15
    WHEN _new_xp >= 9000 THEN 14
    WHEN _new_xp >= 6500 THEN 13
    WHEN _new_xp >= 4500 THEN 12
    WHEN _new_xp >= 3000 THEN 11
    WHEN _new_xp >= 2000 THEN 10
    WHEN _new_xp >= 1300 THEN 9
    WHEN _new_xp >= 900 THEN 8
    WHEN _new_xp >= 600 THEN 7
    WHEN _new_xp >= 400 THEN 6
    WHEN _new_xp >= 250 THEN 5
    WHEN _new_xp >= 150 THEN 4
    WHEN _new_xp >= 75 THEN 3
    WHEN _new_xp >= 25 THEN 2
    ELSE 1
  END;

  UPDATE profiles
  SET xp = _new_xp,
      xp_recent_12m = _current_xp_recent + _amount,
      xp_level = _new_level,
      contribution_index = _new_xp / 10
  WHERE user_id = _target_user_id;

  -- Legacy xp_transactions
  INSERT INTO xp_transactions (user_id, type, amount_xp, description, related_entity_type, related_entity_id)
  VALUES (_target_user_id, 'REWARD', _amount, _type, _related_entity_type, _related_entity_id);
END;
$function$;

-- Les contrôles « qui crédite qui » de l'ancienne version disparaissent : seuls le serveur et les fonctions de la base,
-- qui vérifient chacune leur fait, l'appellent désormais.
CREATE OR REPLACE FUNCTION public.grant_user_credits(_target_user_id uuid, _amount integer, _type text, _source text DEFAULT NULL::text, _related_entity_type text DEFAULT NULL::text, _related_entity_id text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  _ctx text;
  _current_balance integer;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    IF auth.uid() IS NULL AND pg_trigger_depth() = 0 THEN
      RAISE EXCEPTION 'Les crédits ne s''accordent que côté serveur' USING ERRCODE = '42501';
    END IF;
    GET DIAGNOSTICS _ctx = PG_CONTEXT;
    IF strpos(_ctx, E'\n') = 0 THEN
      RAISE EXCEPTION 'Les crédits ne s''accordent que côté serveur' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF _amount IS NULL OR _amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be positive';
  END IF;

  IF _type NOT IN (
    'INITIAL_GRANT', 'PURCHASE', 'REFERRAL_BONUS', 'QUEST_REWARD',
    'ACHIEVEMENT_REWARD', 'MILESTONE_REWARD', 'ADMIN_GRANT',
    'QUEST_REWARD_EARNED', 'SUBSCRIPTION_MONTHLY_CREDIT',
    'TRUST_EDGE_CREATOR', 'TRUST_EDGE_USEFUL', 'TRUST_EDGE_RENEWAL',
    'TRUST_EDGE_MUTUAL', 'TRUST_EDGE_FACILITATOR', 'TRUST_EDGE_STEWARD_RECEIVED',
    'ECO_QUEST_REWARD'
  ) THEN
    RAISE EXCEPTION 'Invalid credit transaction type';
  END IF;

  SELECT COALESCE(credits_balance, 0) INTO _current_balance
  FROM profiles WHERE user_id = _target_user_id FOR UPDATE;

  INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
  VALUES (_target_user_id, _type, _amount, _source, _related_entity_type, _related_entity_id);

  UPDATE profiles SET credits_balance = _current_balance + _amount WHERE user_id = _target_user_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Verser un gain une seule fois (appelé seulement par claim_xp_reward)
-- ---------------------------------------------------------------------------
-- p_currency 'xp' : le montant vient du barème. 'credits' : p_amount, lu par l'appelant sur une ligne de la base.
-- p_legacy : un gain déjà versé par l'ancien chemin (même type, même personne, même entité liée) ne l'est pas deux fois.
-- Rend un tableau d'une ligne versée, ou un tableau vide.
CREATE OR REPLACE FUNCTION public.pay_xp_reward(
  p_key text, p_kind text, p_entity uuid, p_user uuid, p_actor uuid,
  p_currency text, p_type text, p_amount integer DEFAULT NULL,
  p_rel_type text DEFAULT NULL, p_rel_id text DEFAULT NULL, p_territory uuid DEFAULT NULL,
  p_source text DEFAULT NULL, p_legacy boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_amount integer;
  v_id uuid;
BEGIN
  IF p_user IS NULL OR p_currency NOT IN ('xp', 'credits') THEN RETURN '[]'::jsonb; END IF;
  IF p_currency = 'xp' THEN
    SELECT amount INTO v_amount FROM xp_reward_scale WHERE xp_type = p_type;
  ELSE
    v_amount := p_amount;
  END IF;
  IF coalesce(v_amount, 0) <= 0 THEN RETURN '[]'::jsonb; END IF;

  IF p_legacy AND p_rel_id IS NOT NULL THEN
    IF p_currency = 'xp' AND EXISTS (SELECT 1 FROM xp_events
        WHERE user_id = p_user AND type = p_type AND related_entity_id = p_rel_id) THEN
      RETURN '[]'::jsonb;
    END IF;
    IF p_currency = 'credits' AND EXISTS (SELECT 1 FROM credit_transactions
        WHERE user_id = p_user AND type = p_type AND related_entity_id = p_rel_id) THEN
      RETURN '[]'::jsonb;
    END IF;
  END IF;

  INSERT INTO xp_reward_claims (claim_key, kind, entity_id, user_id, actor_id, reward_type, xp, credits)
  VALUES (p_key, p_kind, p_entity, p_user, p_actor, p_type,
          CASE WHEN p_currency = 'xp' THEN v_amount ELSE 0 END,
          CASE WHEN p_currency = 'credits' THEN v_amount ELSE 0 END)
  ON CONFLICT (claim_key) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN RETURN '[]'::jsonb; END IF;

  IF p_currency = 'xp' THEN
    PERFORM public.grant_user_xp(p_user, p_type, v_amount, NULL, p_territory, p_rel_type, p_rel_id);
  ELSE
    PERFORM public.grant_user_credits(p_user, v_amount, p_type, p_source, p_rel_type, p_rel_id);
  END IF;

  RETURN jsonb_build_array(jsonb_build_object(
    'user_id', p_user, 'type', p_type,
    'xp', CASE WHEN p_currency = 'xp' THEN v_amount ELSE 0 END,
    'credits', CASE WHEN p_currency = 'credits' THEN v_amount ELSE 0 END));
END $$;

-- ---------------------------------------------------------------------------
-- 5. claim_xp_reward : les gains déclenchés depuis un écran
-- ---------------------------------------------------------------------------
-- Genres et faits vérifiés :
--   quest_created            la quête existe, créée par l'appelant                          → QUEST_CREATED
--   proposal_submitted       la proposition (id) est la sienne                               → PROPOSAL_SUBMITTED
--   governance_vote          l'appelant a voté dans cette décision (poll_id)                 → GOVERNANCE_VOTE_CAST
--   territory_memory         l'entrée de mémoire du territoire est la sienne                 → TERRITORY_MEMORY_CONTRIBUTED
--   territory_chat_knowledge la même entrée, née d'un message « connaissance » de sa part    → TERRITORY_CHAT_KNOWLEDGE
--   excerpt_created          l'extrait est le sien                                           → TERRITORY_EXCERPT_CREATED
--   excerpt_upvote           l'appelant a voté pour l'extrait (lui, puis l'auteur s'il est un autre)
--   subtask_completed        la tâche est faite ; appelant porteur ou responsable de la quête : XP de chaque porteur ;
--                            crédits de la tâche (credit_reward) seulement quand un responsable valide, jamais pour
--                            lui-même
--   quest_completed          la quête est COMPLETED ; appelant responsable : XP de la personne qui l'a créée et des
--                            participants acceptés ; crédits par participant (credit_reward), jamais pour l'appelant
-- Rend { kind, lines: [{ user_id, type, xp, credits }], xp, credits } : seulement ce qui vient d'être versé ;
-- xp et credits sont la part de l'appelant.
CREATE OR REPLACE FUNCTION public.claim_xp_reward(p_kind text, p_entity_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_lines jsonb := '[]'::jsonb;
  r record;
  v_person uuid;
  v_people uuid[];
  v_lead boolean;
  v_credits integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  IF p_entity_id IS NULL THEN RAISE EXCEPTION 'Identifiant attendu' USING ERRCODE = '22023'; END IF;

  IF p_kind = 'quest_created' THEN
    SELECT q.id INTO r FROM quests q
    WHERE q.id = p_entity_id AND q.created_by_user_id = v_uid AND NOT coalesce(q.is_deleted, false);
    IF NOT FOUND THEN RAISE EXCEPTION 'Quête introuvable ou créée par quelqu''un d''autre' USING ERRCODE = '42501'; END IF;
    v_lines := v_lines || public.pay_xp_reward(format('QUEST_CREATED:%s:%s', p_entity_id, v_uid), p_kind, p_entity_id,
      v_uid, v_uid, 'xp', 'QUEST_CREATED', NULL, 'Quest', p_entity_id::text);

  ELSIF p_kind = 'proposal_submitted' THEN
    SELECT p.quest_id INTO r FROM quest_proposals p
    WHERE p.id = p_entity_id AND p.proposer_type = 'USER' AND p.proposer_id = v_uid::text;
    IF NOT FOUND THEN RAISE EXCEPTION 'Proposition introuvable ou faite par quelqu''un d''autre' USING ERRCODE = '42501'; END IF;
    -- Une par proposition, comme avant (l'entité liée reste la quête) : pas de reprise de l'ancien chemin par quête.
    v_lines := v_lines || public.pay_xp_reward(format('PROPOSAL_SUBMITTED:%s:%s', p_entity_id, v_uid), p_kind, p_entity_id,
      v_uid, v_uid, 'xp', 'PROPOSAL_SUBMITTED', NULL, 'Quest', r.quest_id::text, NULL, NULL, false);

  ELSIF p_kind = 'governance_vote' THEN
    IF NOT EXISTS (SELECT 1 FROM decision_poll_votes v WHERE v.poll_id = p_entity_id AND v.user_id = v_uid) THEN
      RAISE EXCEPTION 'Aucun vote de votre part dans cette décision' USING ERRCODE = '42501';
    END IF;
    v_lines := v_lines || public.pay_xp_reward(format('GOVERNANCE_VOTE_CAST:%s:%s', p_entity_id, v_uid), p_kind, p_entity_id,
      v_uid, v_uid, 'xp', 'GOVERNANCE_VOTE_CAST', NULL, 'decision', p_entity_id::text);

  ELSIF p_kind = 'territory_memory' THEN
    SELECT m.territory_id INTO r FROM territory_memory m WHERE m.id = p_entity_id AND m.created_by_user_id = v_uid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Entrée introuvable ou écrite par quelqu''un d''autre' USING ERRCODE = '42501'; END IF;
    v_lines := v_lines || public.pay_xp_reward(format('TERRITORY_MEMORY_CONTRIBUTED:%s:%s', p_entity_id, v_uid), p_kind,
      p_entity_id, v_uid, v_uid, 'xp', 'TERRITORY_MEMORY_CONTRIBUTED', NULL, 'TERRITORY_MEMORY', p_entity_id::text, r.territory_id);

  ELSIF p_kind = 'territory_chat_knowledge' THEN
    SELECT m.territory_id INTO r FROM territory_memory m
    WHERE m.id = p_entity_id AND m.created_by_user_id = v_uid
      AND EXISTS (SELECT 1 FROM territory_chat_logs c
                  WHERE c.territory_id = m.territory_id AND c.user_id = v_uid AND c.is_knowledge_contribution
                    AND c.created_at BETWEEN m.created_at - interval '10 minutes' AND m.created_at + interval '1 minute');
    IF NOT FOUND THEN RAISE EXCEPTION 'Aucune contribution de connaissance de votre part pour cette entrée' USING ERRCODE = '42501'; END IF;
    v_lines := v_lines || public.pay_xp_reward(format('TERRITORY_CHAT_KNOWLEDGE:%s:%s', p_entity_id, v_uid), p_kind,
      p_entity_id, v_uid, v_uid, 'xp', 'TERRITORY_CHAT_KNOWLEDGE', NULL, NULL, p_entity_id::text, r.territory_id);

  ELSIF p_kind = 'excerpt_created' THEN
    SELECT e.territory_id INTO r FROM territory_excerpts e
    WHERE e.id = p_entity_id AND e.created_by_user_id = v_uid AND NOT coalesce(e.is_deleted, false);
    IF NOT FOUND THEN RAISE EXCEPTION 'Extrait introuvable ou enregistré par quelqu''un d''autre' USING ERRCODE = '42501'; END IF;
    v_lines := v_lines || public.pay_xp_reward(format('TERRITORY_EXCERPT_CREATED:%s:%s', p_entity_id, v_uid), p_kind,
      p_entity_id, v_uid, v_uid, 'xp', 'TERRITORY_EXCERPT_CREATED', NULL, NULL, p_entity_id::text, r.territory_id);

  ELSIF p_kind = 'excerpt_upvote' THEN
    SELECT e.created_by_user_id AS author INTO r FROM territory_excerpts e
    WHERE e.id = p_entity_id AND NOT coalesce(e.is_deleted, false)
      AND EXISTS (SELECT 1 FROM territory_excerpt_upvotes u WHERE u.excerpt_id = e.id AND u.user_id = v_uid);
    IF NOT FOUND THEN RAISE EXCEPTION 'Aucun vote de votre part pour cet extrait' USING ERRCODE = '42501'; END IF;
    v_lines := v_lines || public.pay_xp_reward(format('TERRITORY_EXCERPT_UPVOTE_CURATOR:%s:%s', p_entity_id, v_uid), p_kind,
      p_entity_id, v_uid, v_uid, 'xp', 'TERRITORY_EXCERPT_UPVOTE_CURATOR', NULL, NULL, p_entity_id::text);
    -- L'auteur une fois par personne qui vote (retirer puis remettre son vote ne paie plus).
    IF r.author IS NOT NULL AND r.author <> v_uid THEN
      v_lines := v_lines || public.pay_xp_reward(format('TERRITORY_EXCERPT_UPVOTE_AUTHOR:%s:%s:%s', p_entity_id, r.author, v_uid),
        p_kind, p_entity_id, r.author, v_uid, 'xp', 'TERRITORY_EXCERPT_UPVOTE_AUTHOR', NULL, NULL, p_entity_id::text,
        NULL, NULL, false);
    END IF;

  ELSIF p_kind = 'subtask_completed' THEN
    SELECT t.id, t.quest_id, t.title, t.status, t.credit_reward, t.assignee_user_id, t.assignee_user_ids, q.is_deleted
    INTO r FROM quest_subtasks t JOIN quests q ON q.id = t.quest_id WHERE t.id = p_entity_id;
    IF NOT FOUND OR coalesce(r.is_deleted, false) THEN RAISE EXCEPTION 'Tâche introuvable' USING ERRCODE = 'P0002'; END IF;
    IF coalesce(r.status, '') <> 'DONE' THEN RAISE EXCEPTION 'Cette tâche n''est pas faite' USING ERRCODE = '22023'; END IF;
    -- Porteurs : la liste, sinon l'ancienne colonne ; une personne une fois (même règle que close_quest).
    SELECT coalesce(array_agg(DISTINCT p), '{}') INTO v_people FROM (
      SELECT x::uuid AS p FROM unnest(coalesce(r.assignee_user_ids::text[], '{}')) AS x
      WHERE x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      UNION SELECT r.assignee_user_id
    ) s WHERE p IS NOT NULL;
    v_lead := public.is_quest_admin(r.quest_id, v_uid) OR public.is_platform_superadmin(v_uid);
    IF NOT (v_lead OR v_uid = ANY (v_people)) THEN
      RAISE EXCEPTION 'Seuls les porteurs de la tâche et les responsables de la quête la font valoir' USING ERRCODE = '42501';
    END IF;
    v_credits := floor(greatest(coalesce(r.credit_reward, 0), 0))::int;
    FOREACH v_person IN ARRAY v_people LOOP
      v_lines := v_lines || public.pay_xp_reward(format('SUBTASK_COMPLETED:%s:%s', p_entity_id, v_person), p_kind,
        p_entity_id, v_person, v_uid, 'xp', 'SUBTASK_COMPLETED', NULL, 'quest_subtask', p_entity_id::text);
      IF v_credits > 0 AND v_lead AND v_person <> v_uid THEN
        v_lines := v_lines || public.pay_xp_reward(format('QUEST_REWARD_EARNED:subtask:%s:%s', p_entity_id, v_person), p_kind,
          p_entity_id, v_person, v_uid, 'credits', 'QUEST_REWARD_EARNED', v_credits, 'quest_subtask', p_entity_id::text,
          NULL, left('Subtask: ' || coalesce(r.title, ''), 200));
      END IF;
    END LOOP;

  ELSIF p_kind = 'quest_completed' THEN
    SELECT q.id, q.title, q.status, q.is_deleted, q.created_by_user_id, q.credit_reward INTO r
    FROM quests q WHERE q.id = p_entity_id;
    IF NOT FOUND OR coalesce(r.is_deleted, false) THEN RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002'; END IF;
    IF r.status::text IS DISTINCT FROM 'COMPLETED' THEN RAISE EXCEPTION 'Cette quête n''est pas clôturée' USING ERRCODE = '22023'; END IF;
    IF NOT (public.is_quest_admin(p_entity_id, v_uid) OR public.is_platform_superadmin(v_uid)) THEN
      RAISE EXCEPTION 'Seuls les responsables de la quête font valoir sa clôture' USING ERRCODE = '42501';
    END IF;
    v_lines := v_lines || public.pay_xp_reward(format('QUEST_COMPLETED_CREATOR:%s:%s', p_entity_id, r.created_by_user_id),
      p_kind, p_entity_id, r.created_by_user_id, v_uid, 'xp', 'QUEST_COMPLETED_CREATOR', NULL, 'quest', p_entity_id::text);
    v_credits := floor(greatest(coalesce(r.credit_reward, 0), 0))::int;
    FOR v_person IN SELECT DISTINCT p.user_id FROM quest_participants p
                    WHERE p.quest_id = p_entity_id AND p.status = 'ACCEPTED' AND p.user_id IS NOT NULL LOOP
      IF v_person <> r.created_by_user_id THEN
        v_lines := v_lines || public.pay_xp_reward(format('QUEST_COMPLETED_USER:%s:%s', p_entity_id, v_person), p_kind,
          p_entity_id, v_person, v_uid, 'xp', 'QUEST_COMPLETED_USER', NULL, 'quest', p_entity_id::text);
      END IF;
      IF v_credits > 0 AND v_person <> v_uid THEN
        v_lines := v_lines || public.pay_xp_reward(format('QUEST_REWARD_EARNED:quest:%s:%s', p_entity_id, v_person), p_kind,
          p_entity_id, v_person, v_uid, 'credits', 'QUEST_REWARD_EARNED', v_credits, 'quest', p_entity_id::text,
          NULL, left('Quest completed: ' || coalesce(r.title, ''), 200));
      END IF;
    END LOOP;

  ELSE
    RAISE EXCEPTION 'Genre de gain inconnu : %', p_kind USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object(
    'kind', p_kind,
    'lines', v_lines,
    'xp', (SELECT coalesce(sum((l->>'xp')::int), 0) FROM jsonb_array_elements(v_lines) l WHERE l->>'user_id' = v_uid::text),
    'credits', (SELECT coalesce(sum((l->>'credits')::int), 0) FROM jsonb_array_elements(v_lines) l WHERE l->>'user_id' = v_uid::text));
END $$;

-- ---------------------------------------------------------------------------
-- 6. Renouvellement d'une attestation de confiance : 12 mois au moins, payé une fois
-- ---------------------------------------------------------------------------
-- Règle de l'écran (TrustRenewalWidget, textes « après 12 mois ») : renouvelable quand la dernière confirmation date
-- de 12 mois ou plus. renewal_credit_granted reste vrai après le premier renouvellement payé.
CREATE OR REPLACE FUNCTION public.process_trust_renewal(p_edge_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _edge RECORD;
  _target_name TEXT;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND (auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  -- Verify the edge belongs to the user (row locked: two renewals at once wait for each other)
  SELECT * INTO _edge FROM trust_edges WHERE id = p_edge_id AND created_by = p_user_id AND status = 'active' FOR UPDATE;
  IF _edge IS NULL THEN
    RETURN jsonb_build_object('error', 'Edge not found or not owned by you');
  END IF;
  IF _edge.last_confirmed_at IS NOT NULL AND _edge.last_confirmed_at > now() - interval '12 months' THEN
    RAISE EXCEPTION 'Une attestation se renouvelle 12 mois après sa dernière confirmation' USING ERRCODE = '22023';
  END IF;

  UPDATE trust_edges
  SET last_confirmed_at = now(),
      updated_at = now(),
      renewal_notified_at = NULL,
      renewal_credit_granted = true
  WHERE id = p_edge_id;

  -- Grant +2 credits for renewal, once per attestation
  IF NOT coalesce(_edge.renewal_credit_granted, false) THEN
    INSERT INTO credit_transactions (user_id, amount, type, source, related_entity_type, related_entity_id)
    VALUES (p_user_id, 2, 'TRUST_RENEWAL', 'Trust attestation renewed', 'trust_edge', p_edge_id::text);

    UPDATE profiles SET credits_balance = credits_balance + 2 WHERE user_id = p_user_id;
  END IF;

  IF _edge.to_node_type = 'profile' THEN
    SELECT name INTO _target_name FROM profiles WHERE user_id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'guild' THEN
    SELECT name INTO _target_name FROM guilds WHERE id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'quest' THEN
    SELECT title INTO _target_name FROM quests WHERE id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'service' THEN
    SELECT title INTO _target_name FROM services WHERE id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'partner_entity' THEN
    SELECT name INTO _target_name FROM companies WHERE id = _edge.to_node_id::uuid;
  END IF;

  RETURN jsonb_build_object('success', true, 'target_name', COALESCE(_target_name, 'Unknown'));
END;
$function$;

-- Le créateur d'une attestation garde la main sur son contenu (note, score, visibilité, retrait), pas sur sa
-- comptabilité : depuis le navigateur, une attestation naît « confirmée maintenant » et sans renouvellement payé, et
-- ni ses dates ni renewal_credit_granted ne se réécrivent ensuite. Les fonctions de la base (process_trust_renewal)
-- et le serveur ne sont pas concernés.
CREATE OR REPLACE FUNCTION public.guard_trust_edge_bookkeeping()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
    NEW.last_confirmed_at := now();
    NEW.renewal_credit_granted := false;
    NEW.renewal_notified_at := NULL;
    RETURN NEW;
  END IF;
  IF NEW.last_confirmed_at IS DISTINCT FROM OLD.last_confirmed_at
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.renewal_credit_granted IS DISTINCT FROM OLD.renewal_credit_granted
     OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Les dates et le renouvellement d''une attestation ne se modifient pas depuis le navigateur'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_trust_edge_bookkeeping ON public.trust_edges;
CREATE TRIGGER trg_guard_trust_edge_bookkeeping
  BEFORE INSERT OR UPDATE ON public.trust_edges
  FOR EACH ROW EXECUTE FUNCTION public.guard_trust_edge_bookkeeping();

-- ---------------------------------------------------------------------------
-- 7. Droits d'exécution (toutes les surcharges, quelle que soit leur signature en production)
-- ---------------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname IN ('grant_user_xp', 'grant_user_credits', 'pay_xp_reward')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.guard_trust_edge_bookkeeping() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_xp_reward(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_xp_reward(text, uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
