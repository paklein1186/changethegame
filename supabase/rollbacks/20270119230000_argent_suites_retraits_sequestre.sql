-- Annule 20270119230000_argent_suites_retraits_sequestre.sql. À n'appliquer qu'avec le code d'avant (écran des retraits
-- sans clôture à la main, page de quête sans « reste du séquestre », onglet des séquestres absent).
-- Ce retour arrière ROUVRE ce que la migration fermait : un·e admin peut de nouveau approuver ou refuser sa propre
-- demande de retrait, une demande « processing » ne se clôt plus que par le serveur, les admins ne sont plus prévenus
-- des nouvelles demandes, le remboursement d'une quête annulée repasse « financeurs d'abord » et redevient réservé à
-- la personne qui l'a créée (et aux admins), et le reste du séquestre d'une quête close n'est plus ni rappelé ni rendu.
-- Ce qui a déjà été rendu, distribué ou clos à la main ne bouge pas. Les colonnes manual_resolved_by / _at de
-- coin_withdrawal_requests restent, avec leur contenu (trace des clôtures à la main) ; la table quest_escrow_remainders
-- est supprimée (ses décisions se lisent encore dans credit_transactions et les notifications).

DO $$
BEGIN
  PERFORM cron.unschedule('quest-escrow-remainders-hourly');
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

DROP TRIGGER IF EXISTS trg_quest_escrow_remainder_open ON public.quests;
DROP TRIGGER IF EXISTS trg_alert_admins_coin_withdrawal ON public.coin_withdrawal_requests;
DROP FUNCTION IF EXISTS public.settle_quest_escrow_remainders();
DROP FUNCTION IF EXISTS public.decide_quest_escrow_remainder(uuid, text, jsonb, uuid);
DROP FUNCTION IF EXISTS public.quest_escrow_remainder(uuid);
DROP FUNCTION IF EXISTS public.quest_escrow_lead_ids(uuid);
DROP FUNCTION IF EXISTS public.quest_escrow_remainder_open();
DROP FUNCTION IF EXISTS public.admin_quest_credit_escrows();
DROP FUNCTION IF EXISTS public.alert_admins_coin_withdrawal();
DROP FUNCTION IF EXISTS public.mark_coin_withdrawal_paid(uuid, text, text);
DROP FUNCTION IF EXISTS public.mark_coin_withdrawal_failed(uuid, text);
DROP FUNCTION IF EXISTS public.coin_withdrawal_manual_check(uuid, text);

-- home_pending_actions : version de 20270119200000 (avant la suppression de la table qu'elle lit).
CREATE OR REPLACE FUNCTION public.home_pending_actions()
RETURNS TABLE (kind text, context_type text, context_id uuid, context_name text, total integer, first_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  items AS (
    -- Réservations à accepter ou refuser (prestataire).
    SELECT 'booking'::text AS kind, 'PROFILE'::text AS ctype, me.uid AS cid, b.id AS item_id, b.created_at AS at
    FROM bookings b, me
    WHERE b.provider_user_id = me.uid AND b.status IN ('PENDING', 'REQUESTED') AND NOT coalesce(b.is_deleted, false)

    -- Dossiers d'intégration préparés par l'assistant, à relire puis valider (la validation les supprime).
    UNION ALL
    SELECT 'integration_draft', 'PROFILE', me.uid, d.id, d.updated_at
    FROM integration_drafts d, me
    WHERE d.user_id = me.uid AND d.expires_at > now() AND d.held_at IS NULL

    -- Demandes de badge, pour les admins de la guilde.
    UNION ALL
    SELECT 'role_request', 'GUILD', r.guild_id, r.id, r.created_at
    FROM guild_role_requests r, me
    WHERE r.status = 'pending' AND r.user_id <> me.uid AND public.is_guild_admin(r.guild_id, me.uid)

    -- Candidatures à la guilde.
    UNION ALL
    SELECT 'guild_application', 'GUILD', a.guild_id, a.id, a.created_at
    FROM guild_applications a, me
    WHERE a.status = 'PENDING' AND a.applicant_user_id <> me.uid AND public.is_guild_admin(a.guild_id, me.uid)

    -- Appartenances à confirmer, pour le référent de l'entité ou son responsable. manages_seat sans payeur vaut
    -- « je suis le référent de cette entité dans cette guilde » (entity_referent n'est pas ouvert aux comptes).
    -- Les admins de la guilde ne les voient pas ici : ils ne décident qu'après 14 jours sans réponse.
    UNION ALL
    SELECT 'affiliation', 'GUILD', f.guild_id, f.id, f.created_at
    FROM guild_affiliations f, me
    WHERE f.status = 'pending' AND f.user_id <> me.uid AND (f.ends_at IS NULL OR f.ends_at > now())
      AND (public.manages_seat(f.guild_id, NULL, f.entity_type, f.entity_id) OR public.is_my_entity(f.entity_type, f.entity_id))

    -- Liens proposés par une guilde ou une quête : l'entité nommée accepte.
    UNION ALL
    SELECT 'link_entity', l.entity_type, l.entity_id, l.id, l.created_at
    FROM guild_entity_links l
    WHERE l.status = 'pending' AND l.requested_by = 'guild' AND public.is_my_entity(l.entity_type, l.entity_id)

    -- Liens demandés par une entité : la guilde accepte.
    UNION ALL
    SELECT 'link_guild', 'GUILD', l.guild_id, l.id, l.created_at
    FROM guild_entity_links l, me
    WHERE l.status = 'pending' AND l.requested_by = 'entity' AND l.quest_id IS NULL AND public.is_guild_admin(l.guild_id, me.uid)

    -- … ou la quête, quand le lien la concerne.
    UNION ALL
    SELECT 'link_quest', 'QUEST', l.quest_id, l.id, l.created_at
    FROM guild_entity_links l, me
    WHERE l.status = 'pending' AND l.requested_by = 'entity' AND l.quest_id IS NOT NULL AND public.is_quest_admin(l.quest_id, me.uid)

    -- Revendications de fiches importées, pour qui gère l'agent importateur.
    UNION ALL
    SELECT 'claim', 'GUILD', c.guild_id, c.id, c.created_at
    FROM guild_claim_requests c, me
    WHERE c.status = 'pending' AND c.user_id <> me.uid AND public.can_decide_guild_claim(c.guild_id)

    -- Sièges payés pas encore attribués, pour qui les gère (jamais pour un simple admin de la guilde).
    UNION ALL
    SELECT 'free_seat', 'GUILD', s.guild_id, s.id, s.created_at
    FROM guild_membership_codes s
    WHERE s.redeemed_by_user_id IS NULL AND s.revoked_at IS NULL AND (s.valid_until IS NULL OR s.valid_until > now())
      AND public.manages_seat(s.guild_id, s.payer_user_id, s.payer_entity_type, s.payer_entity_id)

    -- Compétences devinées sur son profil : confirmées, elles deviennent des services réservables.
    UNION ALL
    SELECT 'skill_to_confirm', 'PROFILE', me.uid, k.id, k.created_at
    FROM capabilities k, me
    WHERE k.owner_type = 'profile' AND k.owner_id = me.uid AND k.status = 'inferred'

    -- Quêtes proposées à la guilde par un membre : sa coordination les active ou les refuse.
    UNION ALL
    SELECT 'quest_proposal', 'GUILD', p.guild_id, p.id, p.created_at
    FROM guild_quest_proposals p, me
    WHERE p.status = 'pending' AND public.is_guild_admin(p.guild_id, me.uid)

    -- Propositions de son assistant (conversation ou veille) sur une quête, à publier ou écarter.
    UNION ALL
    SELECT 'assistant_proposal', CASE WHEN p.quest_id IS NOT NULL THEN 'QUEST' ELSE 'GUILD' END, coalesce(p.quest_id, p.guild_id), p.id, p.created_at
    FROM assistant_proposals p, me
    WHERE p.user_id = me.uid AND p.status = 'pending' AND p.expires_at > now()

    -- Modifications de fiche suggérées par quelqu'un qui ne la gère pas : ses responsables les acceptent ou les refusent.
    UNION ALL
    SELECT 'entity_edit', s.entity_type, s.entity_id, s.id, s.created_at
    FROM entity_edit_suggestions s, me
    WHERE s.status = 'pending' AND s.suggested_by <> me.uid AND public.entity_edit_can_decide(s.entity_type, s.entity_id, me.uid)

    -- Demandes de stewardship d'un territoire, pour ses stewards (20270119160000). Personne ne voit la sienne.
    UNION ALL
    SELECT 'territory_steward', 'TERRITORY', sr.territory_id, sr.id, sr.created_at
    FROM stewardship_requests sr, me
    WHERE sr.status = 'pending' AND sr.kind = 'request' AND sr.requester_user_id <> me.uid
      AND public.is_territory_steward(sr.territory_id, me.uid)

    -- Invitations à rejoindre les stewards d'un territoire, pour la personne invitée, tant que l'inviteur peut encore
    -- inviter (20270119160000). Elle répond depuis la page du territoire.
    UNION ALL
    SELECT 'territory_steward_invitation', 'TERRITORY', sr.territory_id, sr.id, sr.created_at
    FROM stewardship_requests sr, me
    WHERE sr.status = 'pending' AND sr.kind = 'invitation' AND sr.requester_user_id = me.uid
      AND public.can_manage_territory_stewards(sr.territory_id, sr.invited_by_user_id)

    -- Invitations à répondre à plusieurs au besoin d'une quête (20270119200000), pour la personne invitée : elle
    -- accepte ou refuse sur la fiche de l'apport (/apports/<proposition>). Une décision ou un retrait les ferme.
    UNION ALL
    SELECT 'need_response_invitation', 'QUEST', r.quest_id, r.proposal_id, r.created_at
    FROM quest_proposal_responders r, me
    WHERE r.user_id = me.uid AND r.role = 'co' AND r.status = 'invited'

    -- Réponses aux besoins à accepter ou refuser (20270119200000), pour qui peut en décider (la règle de
    -- decide_quest_proposal, lue par quest_proposal_decider). Personne ne décide de la sienne.
    UNION ALL
    SELECT 'need_response', 'QUEST', p.quest_id, p.id, p.created_at
    FROM quest_proposals p, me
    WHERE p.status = 'PENDING' AND p.need_id IS NOT NULL AND p.proposer_id <> me.uid::text
      AND public.quest_proposal_decider(p.quest_id, me.uid)
  )
  SELECT i.kind, i.ctype, i.cid,
    CASE i.ctype
      WHEN 'GUILD' THEN (SELECT g.name FROM guilds g WHERE g.id = i.cid)
      WHEN 'COMPANY' THEN (SELECT c.name FROM companies c WHERE c.id = i.cid)
      WHEN 'QUEST' THEN (SELECT q.title FROM quests q WHERE q.id = i.cid)
      WHEN 'TERRITORY' THEN (SELECT t.name FROM territories t WHERE t.id = i.cid)
    END,
    count(*)::integer,
    (array_agg(i.item_id ORDER BY i.at DESC))[1]
  FROM items i
  WHERE (SELECT uid FROM me) IS NOT NULL
  GROUP BY i.kind, i.ctype, i.cid
$$;

REVOKE ALL ON FUNCTION public.home_pending_actions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.home_pending_actions() TO authenticated;

DROP TABLE IF EXISTS public.quest_escrow_remainders;

-- refund_quest_funding : version de 20270119180000 (financeurs d'abord, créateur ou admin).
CREATE OR REPLACE FUNCTION public.refund_quest_funding(_quest_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _actor_id uuid := auth.uid();
  _quest record;
  _funding record;
  _left integer;
  _part integer;
  _tx uuid;
  _count integer := 0;
  _funders_total integer := 0;
  _creator_total integer := 0;
  _not_covered integer := 0;
  _budget_due integer;
  _handled integer := 0;
BEGIN
  IF _actor_id IS NULL THEN
    RAISE EXCEPTION 'quest_escrow.sign_in' USING ERRCODE = '42501';
  END IF;

  SELECT id, created_by_user_id, coalesce(escrow_credits, 0) AS escrow_credits, status::text AS status,
         coalesce(credit_budget_debited, 0) AS budget_debited, coalesce(credit_budget_settled, 0) AS budget_settled
  INTO _quest FROM public.quests WHERE id = _quest_id FOR UPDATE;
  IF NOT FOUND OR (_quest.created_by_user_id IS DISTINCT FROM _actor_id AND NOT public.has_role(_actor_id, 'admin')) THEN
    RAISE EXCEPTION 'quest_escrow.not_owner' USING ERRCODE = '42501';
  END IF;
  IF _quest.status <> 'CANCELLED' THEN
    RAISE EXCEPTION 'quest_escrow.not_cancelled' USING ERRCODE = '22023';
  END IF;

  _left := greatest(_quest.escrow_credits, 0);

  -- Financeurs : seulement les lignes dont le débit est inscrit (même personne, même montant).
  FOR _funding IN
    SELECT qf.id, qf.funder_user_id, qf.amount
    FROM public.quest_funding qf
    JOIN public.credit_transactions ct ON ct.id = qf.debit_transaction_id
      AND ct.user_id = qf.funder_user_id AND ct.amount = -qf.amount
    WHERE qf.quest_id = _quest_id
      AND qf.type = 'CREDITS'
      AND qf.refunded_at IS NULL
      AND qf.funder_user_id IS NOT NULL
      AND qf.amount > 0
    ORDER BY qf.created_at, qf.id
    FOR UPDATE OF qf
  LOOP
    _part := least(_funding.amount, _left);
    _tx := NULL;
    IF _part > 0 THEN
      PERFORM set_config('ctg.credits_refund', 'on', true);
      UPDATE public.profiles SET credits_balance = coalesce(credits_balance, 0) + _part
      WHERE user_id = _funding.funder_user_id;
      PERFORM set_config('ctg.credits_refund', '', true);

      INSERT INTO public.credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
      VALUES (_funding.funder_user_id, 'QUEST_FUNDING_REFUND', _part, 'Quest funding refunded', 'quest', _quest_id::text)
      RETURNING id INTO _tx;

      _left := _left - _part;
      _funders_total := _funders_total + _part;
      _count := _count + 1;
    END IF;
    _not_covered := _not_covered + (_funding.amount - _part);
    _handled := _handled + 1;

    UPDATE public.quest_funding
    SET refunded_at = now(), status = 'REFUNDED', refunded_amount = _part, refund_transaction_id = _tx, updated_at = now()
    WHERE id = _funding.id;
  END LOOP;

  -- Budget débité à la personne qui a créé la quête, pas encore réglé.
  _budget_due := greatest(_quest.budget_debited - _quest.budget_settled, 0);
  IF _budget_due > 0 THEN
    _part := least(_budget_due, _left);
    IF _part > 0 AND _quest.created_by_user_id IS NOT NULL THEN
      PERFORM set_config('ctg.credits_refund', 'on', true);
      UPDATE public.profiles SET credits_balance = coalesce(credits_balance, 0) + _part
      WHERE user_id = _quest.created_by_user_id;
      PERFORM set_config('ctg.credits_refund', '', true);

      INSERT INTO public.credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
      VALUES (_quest.created_by_user_id, 'QUEST_FUNDING_REFUND', _part, 'Quest budget refunded', 'quest', _quest_id::text);

      _left := _left - _part;
      _creator_total := _part;
    ELSE
      _part := 0;
    END IF;
    _not_covered := _not_covered + (_budget_due - _part);
    _handled := _handled + 1;
  END IF;

  PERFORM set_config('ctg.quest_escrow_rpc', 'on', true);
  UPDATE public.quests
  SET escrow_credits = coalesce(escrow_credits, 0) - (_funders_total + _creator_total),
      credit_budget_settled = coalesce(credit_budget_settled, 0) + _budget_due,
      fundraising_cancelled = true,
      updated_at = now()
  WHERE id = _quest_id;
  PERFORM set_config('ctg.quest_escrow_rpc', '', true);

  RETURN jsonb_build_object(
    'refunded_count', _count,
    'refunded_total', _funders_total,
    'creator_refunded', _creator_total,
    'not_covered', _not_covered,
    'escrow_left', _left,
    'already_done', _handled = 0);
END;
$function$;
REVOKE ALL ON FUNCTION public.refund_quest_funding(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refund_quest_funding(uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.quest_credit_refund(uuid, uuid);
DROP FUNCTION IF EXISTS public.quest_credit_refund_plan(uuid, bigint);
DROP FUNCTION IF EXISTS public.quest_credit_claims(uuid);
DROP FUNCTION IF EXISTS public.notification_write_system(uuid, text, text, jsonb, text, text, text, jsonb);

-- admin_coin_withdrawals : version de 20270119170000 (forme du résultat d'avant).
DROP FUNCTION IF EXISTS public.admin_coin_withdrawals(integer);
CREATE FUNCTION public.admin_coin_withdrawals(p_limit integer DEFAULT 200)
RETURNS TABLE (
  id uuid, user_id uuid, user_name text, avatar_url text,
  amount_tokens numeric, amount_fiat numeric, currency text, current_rate numeric,
  status text, created_at timestamptz, reviewed_at timestamptz, reviewer_name text, admin_note text,
  processed_at timestamptz, completed_at timestamptz,
  reserved boolean, refunded boolean, connect_ready boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT w.id, w.user_id, coalesce(nullif(btrim(p.name), ''), '—')::text, p.avatar_url::text,
    w.amount_tokens, w.amount_fiat, w.currency::text, public.coins_eur_rate(),
    w.status::text, w.created_at, w.reviewed_at, nullif(btrim(rv.name), '')::text,
    regexp_replace(w.admin_note, '(acct|tr|po|py|ch|pi|cus|sub|cs|ba|card|src|txn)_[A-Za-z0-9]+', '…', 'g')::text,
    w.processed_at, w.completed_at,
    w.reserved_at IS NOT NULL, w.refunded_at IS NOT NULL,
    (p.stripe_account_id IS NOT NULL AND coalesce(p.stripe_onboarding_complete, false))
  FROM coin_withdrawal_requests w
  LEFT JOIN profiles p ON p.user_id = w.user_id
  LEFT JOIN profiles rv ON rv.user_id = w.reviewed_by_user_id
  ORDER BY (w.status IN ('pending', 'approved', 'processing')) DESC, w.created_at DESC
  LIMIT greatest(1, least(coalesce(p_limit, 200), 500));
END $$;
REVOKE ALL ON FUNCTION public.admin_coin_withdrawals(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_coin_withdrawals(integer) TO authenticated;

-- decide_coin_withdrawal : version de 20270119170000.
CREATE OR REPLACE FUNCTION public.decide_coin_withdrawal(p_withdrawal_id uuid, p_approve boolean, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  w coin_withdrawal_requests%ROWTYPE;
  v_status text;
BEGIN
  IF v_uid IS NOT NULL THEN
    IF NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
      RAISE EXCEPTION 'coin_withdrawal.admin_required' USING ERRCODE = '42501';
    END IF;
  ELSIF coalesce(auth.role(), '') IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'coin_withdrawal.admin_required' USING ERRCODE = '42501';
  END IF;
  IF p_approve IS NULL THEN
    RAISE EXCEPTION 'coin_withdrawal.invalid_decision' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO w FROM coin_withdrawal_requests WHERE id = p_withdrawal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'coin_withdrawal.not_found' USING ERRCODE = 'P0002';
  END IF;
  IF w.status <> 'pending' THEN
    RAISE EXCEPTION 'coin_withdrawal.not_pending' USING ERRCODE = 'P0001';
  END IF;
  IF p_approve AND w.reserved_at IS NULL THEN
    RAISE EXCEPTION 'coin_withdrawal.not_reserved' USING ERRCODE = 'P0001',
      DETAIL = 'Demande antérieure au 2026-12-15 : aucun Coin réservé, elle ne peut qu''être refusée';
  END IF;

  v_status := CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END;
  UPDATE coin_withdrawal_requests
  SET status = v_status, reviewed_by_user_id = v_uid, reviewed_at = now(),
      admin_note = coalesce(left(p_note, 1000), admin_note), updated_at = now()
  WHERE id = w.id;
  IF NOT p_approve THEN
    PERFORM public.coin_withdrawal_release(w.id);
  END IF;
  PERFORM public.coin_withdrawal_notify(w.id, v_uid);
  RETURN jsonb_build_object('id', w.id, 'status', v_status);
END $$;
REVOKE ALL ON FUNCTION public.decide_coin_withdrawal(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_coin_withdrawal(uuid, boolean, text) TO authenticated, service_role;

-- notify_platform_admins : version de 20270112160000.
CREATE OR REPLACE FUNCTION public.notify_platform_admins(
  p_type text, p_title text, p_body text DEFAULT NULL, p_link text DEFAULT NULL,
  p_rel_type text DEFAULT NULL, p_rel_id text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
  v_count int;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF p_type NOT IN ('SYSTEM_ABUSE_REPORT', 'SYSTEM_BUG_REPORT', 'excerpt_report', 'distribution_concern') THEN
    RAISE EXCEPTION 'invalid_type' USING ERRCODE = '22023';
  END IF;
  IF length(btrim(coalesce(p_title, ''))) = 0 THEN RAISE EXCEPTION 'invalid_title' USING ERRCODE = '22023'; END IF;
  IF v_link IS NOT NULL AND (v_link NOT LIKE '/%' OR v_link LIKE '//%') THEN
    RAISE EXCEPTION 'invalid_link' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM notifications n
      WHERE n.sender_user_id = v_uid AND n.type IN ('SYSTEM_ABUSE_REPORT', 'SYSTEM_BUG_REPORT', 'excerpt_report', 'distribution_concern')
        AND n.created_at > now() - interval '1 hour') >= 10 THEN
    RAISE EXCEPTION 'too_many_alerts' USING ERRCODE = '22023';
  END IF;

  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, sender_user_id)
  SELECT DISTINCT r.user_id, p_type, left(btrim(p_title), 200), left(p_body, 1000), p_rel_type, p_rel_id, v_link, v_uid
  FROM user_roles r
  LEFT JOIN notification_preferences np ON np.user_id = r.user_id
  WHERE r.role::text = ANY (CASE WHEN p_type = 'distribution_concern' THEN ARRAY['superadmin'] ELSE ARRAY['admin', 'superadmin'] END)
    AND (p_type <> 'SYSTEM_BUG_REPORT' OR coalesce(np.notify_new_bug_reports, true))
    AND (p_type <> 'SYSTEM_ABUSE_REPORT' OR coalesce(np.notify_abuse_reports, true));
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.notify_platform_admins(text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_platform_admins(text, text, text, text, text, text) TO authenticated;

-- notification_fr_text : version de 20270119200000.
CREATE OR REPLACE FUNCTION public.notification_fr_text(p_key text, p_params jsonb, OUT title text, OUT body text)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE kv record;
BEGIN
  SELECT v.ti, v.bo INTO title, body FROM (VALUES
    ('comment', 'Nouveau commentaire', '{{actor}} a commenté : « {{snippet}} »'),
    ('commentGuild', 'Nouveau commentaire', '{{actor}} a commenté votre guilde : « {{snippet}} »'),
    ('commentReply', 'Quelqu''un a répondu à votre commentaire', '{{actor}} a répondu : « {{snippet}} »'),
    ('commentUpvoted', 'Commentaire apprécié', '{{actor}} a voté pour votre commentaire : « {{snippet}} »'),
    ('postUpvoted', 'Votre publication plaît', '{{actor}} a voté pour votre publication'),
    ('mentioned', 'On vous a mentionné·e', '{{actor}} vous a mentionné·e : « {{snippet}} »'),
    ('entityMentioned', 'Votre structure a été mentionnée', '{{actor}} a mentionné {{entities}} : « {{snippet}} »'),
    ('mentionMembers', 'Tous les membres ont été mentionnés', '{{actor}} a mentionné @membres : « {{snippet}} »'),
    ('mentionFollowers', 'Tous les abonné·es ont été mentionné·es', '{{actor}} a mentionné @abonnés : « {{snippet}} »'),
    -- lot 3 : adhésions, rôles, invitations, candidatures
    ('joinRequest', 'Nouvelle demande pour {{entity}}', '{{applicant}} demande à rejoindre {{entity}}'),
    ('applicationApproved', 'Candidature acceptée', 'Votre candidature à {{entity}} est acceptée'),
    ('applicationRefused', 'Candidature non retenue', 'Votre candidature à {{entity}} n''a pas été retenue'),
    ('guildMemberAdded', 'Ajout à une guilde', 'Vous avez été ajouté·e à {{guild}}'),
    ('membershipInvite', 'Devenez adhérent de {{guild}}', 'Votre candidature est acceptée. Vous êtes observateur ; l''adhésion avec cotisation ouvre l''accès complet.'),
    ('invitedTo.quest', 'Invitation à une quête', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.guild', 'Invitation à une guilde', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.pod', 'Invitation à un pod', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.company', 'Invitation à une organisation', '{{inviter}} vous invite dans « {{entity}} »'),
    ('guildRoleChanged', 'Rôle modifié', 'Votre rôle dans {{guild}} est maintenant : {{role}}'),
    ('podHostGranted', 'Vous êtes maintenant hôte du pod', 'Vous êtes désormais hôte de « {{pod}} »'),
    ('podHostRemoved', 'Rôle d''hôte du pod mis à jour', 'Votre rôle d''hôte dans « {{pod}} » a changé'),
    ('roleAssigned', 'Nouveau rôle', 'Vous avez reçu le rôle « {{role}} »'),
    ('partnershipAccepted', 'Partenariat accepté', 'Votre partenariat avec {{partner}} est accepté'),
    ('newFollower', 'Nouvel abonné·e', '{{actor}} vous suit'),
    -- lot 4 : économie et contrats des quêtes
    ('contributionLogged', 'Contribution enregistrée', '{{amount}} {{unit}} pour « {{quest}} » dans {{entity}}'),
    ('questFundedCredits', 'Quête financée !', '{{actor}} a ajouté {{amount}} $CTG à votre quête « {{quest}} »'),
    ('questDistribution', 'Vous avez reçu une distribution', '{{amount}} reçus de la quête « {{quest}} »'),
    ('ocuExitStarted', 'Sortie de la quête « {{quest}} »', 'Une procédure de sortie a été ouverte. Le règlement reste à décider.'),
    ('ocuExitSettled', 'Sortie de la quête « {{quest}} »', 'Votre sortie est enregistrée. Règlement : {{amount}} ({{pct}} % de la valeur).'),
    ('contractSignatureRequest', 'Signature de contrat demandée', 'On vous demande de signer le contrat de « {{quest}} »'),
    ('contractDeclined', 'Signature de contrat refusée', '{{actor}} a refusé de signer le contrat de « {{quest}} »'),
    ('amendmentProposed', 'Avenant n° {{number}} proposé', 'Un nouvel avenant est proposé au contrat de « {{quest}} »'),
    -- lot 5 : diffusions et publications
    ('wallPost', 'Nouvelle publication sur votre mur', '{{actor}} a publié sur votre mur'),
    ('entityPostBy', 'Nouvelle publication dans {{entity}}', '{{actor}} a publié dans {{entity}}'),
    ('entityPostInRoom', 'Nouvelle publication dans {{entity}}', '{{actor}} a publié dans #{{room}} — {{entity}}'),
    ('followedUserPost', 'Nouvelle publication d''une personne suivie', '{{actor}} a publié une nouvelle publication'),
    ('questUpdate', 'Nouvelle actualité de quête', '« {{update}} »'),
    ('guildQuestCreated', 'Nouvelle quête dans votre guilde', 'La quête « {{quest}} » vient d''être créée'),
    ('followedUserQuest', 'Nouvelle quête d''une personne suivie', 'La quête « {{quest}} » vient d''être créée'),
    ('questProposalSubmitted', 'Nouvelle proposition sur votre quête', '{{actor}} a proposé : « {{proposal}} »'),
    ('followedUserService', 'Nouveau service de {{actor}}', '« {{service}} » — réserver une séance'),
    ('podMessage', 'Nouveau message dans un pod', '« {{snippet}} »'),
    ('decisionVote', 'Quelqu''un a répondu à votre décision', 'Un membre a répondu à « {{question}} »'),
    -- fiches d'acteurs revendiquées (20270116160000)
    ('companyClaimRequested', 'Fiche revendiquée', '{{actor}} demande à gérer « {{entity}} »'),
    ('companyClaimAccepted', 'Demande acceptée', 'Vous gérez maintenant « {{entity}} »'),
    ('companyClaimRefused', 'Demande non retenue', 'Votre demande pour gérer « {{entity}} » n''a pas été retenue'),
    -- correspondances repérées par le moteur (20270117090000)
    ('opportunityLead', 'Quelqu''un pourrait aider « {{quest}} »', '{{names}} — pour : {{need}}'),
    ('opportunityLeadMany', 'De nouvelles pistes pour vos quêtes', '{{quests}}'),
    ('opportunityHelper', '« {{quest}} » pourrait avoir besoin de vous', 'Besoin : {{need}} — vous proposez : {{offer}}'),
    ('opportunityHelperMany', 'Des quêtes pourraient avoir besoin de vous', '{{quests}}'),
    -- suggestions de modification et guildes intégrées (20270117170000)
    ('entityEditSuggested', 'Modification suggérée pour « {{entity}} »', '{{actor}} propose de compléter la fiche : à accepter ou refuser'),
    ('entityEditAccepted', 'Suggestion acceptée', 'Votre modification de « {{entity}} » est en ligne'),
    ('entityEditDeclined', 'Suggestion non retenue', 'Votre modification de « {{entity}} » n''a pas été retenue. {{note}}'),
    ('integratedGuildConfirmed', 'Guilde confirmée', '{{actor}} confirme « {{guild}} », que vous avez intégrée'),
    -- collèges de la coopérative (20270117200000)
    ('collegeDesignated', 'Siège de collège', '{{company}} vous désigne pour siéger dans ses collèges'),
    ('collegeSeatsEnded', 'Vos sièges de collège prennent fin', 'La part qui les portait a été remboursée ou n''est plus agréée : {{houses}}'),
    -- méthodologies (20270117230000)
    ('methodologyPracticeDeclared', 'Nouvelle pratique de « {{methodology}} »', '{{actor}} dit pratiquer cette méthodologie : à reconnaître si vous l''avez vu·e à l''œuvre'),
    ('methodologyPracticeRecognised', 'Pratique reconnue', '{{actor}} reconnaît votre pratique de « {{methodology}} »'),
    ('methodologyStewardAdded', 'Vous êtes gardien·ne d''une méthodologie', '{{actor}} vous nomme gardien·ne de « {{methodology}} »'),
    -- stewards validés (20270119160000)
    ('territoryStewardRequested', 'Demande de stewardship pour {{territory}}', '{{actor}} demande à devenir steward de {{territory}} : à accepter ou refuser'),
    ('territoryPioneerRequested', 'Territoire sans steward : {{territory}}', '{{actor}} demande à en devenir le premier steward : à accepter ou refuser'),
    ('territoryStewardAccepted', 'Vous êtes steward de {{territory}}', 'Votre demande a été acceptée : l''administration du territoire vous est ouverte'),
    ('territoryStewardRefused', 'Demande de stewardship non retenue', 'Votre demande pour {{territory}} n''a pas été retenue'),
    ('territoryStewardInvited', 'Invitation à devenir steward de {{territory}}', '{{actor}} vous invite à rejoindre les stewards de {{territory}} : à accepter ou refuser'),
    ('territoryStewardInvitationAccepted', 'Invitation acceptée : {{territory}}', '{{actor}} a rejoint les stewards de {{territory}}'),
    ('territoryStewardInvitationDeclined', 'Invitation déclinée : {{territory}}', '{{actor}} a décliné votre invitation à rejoindre les stewards de {{territory}}'),
    -- retraits de Coins (20270119170000)
    ('coinWithdrawalApproved', 'Retrait validé', 'Votre retrait de {{coins}} Coins est validé : le virement va suivre'),
    ('coinWithdrawalRejected', 'Retrait non retenu', 'Votre retrait de {{coins}} Coins n''a pas été retenu : les Coins restent sur votre solde. {{note}}'),
    ('coinWithdrawalCompleted', 'Retrait versé', 'Le virement de votre retrait de {{coins}} Coins est parti vers votre compte Stripe'),
    ('coinWithdrawalFailed', 'Retrait non versé', 'Le virement de votre retrait de {{coins}} Coins n''a pas pu partir : les Coins sont revenus sur votre solde'),
    -- boucle du besoin (20270119200000)
    ('needResponseReceived', 'Réponse à votre besoin « {{need}} »', '{{actor}} propose son aide pour « {{quest}} » : « {{proposal}} »'),
    ('needResponseRelayed', 'Aide proposée sur une quête sans membre', '{{actor}} propose son aide pour « {{need}} » ({{quest}}) : personne n''est joignable sur cette quête, à relayer au lieu'),
    ('needResponseInvited', 'Invitation à répondre ensemble', '{{actor}} vous invite à répondre avec son équipe au besoin « {{need}} » ({{quest}}) : à accepter ou refuser'),
    ('needResponseAccepted', 'Réponse acceptée : « {{need}} »', 'Votre réponse commune pour « {{quest}} » est acceptée : vous voilà contributeur·ice de la quête'),
    ('needResponseRejected', 'Réponse non retenue : « {{need}} »', 'La réponse commune pour « {{quest}} » n''a pas été retenue cette fois-ci'),
    ('needCallScheduled', 'Échange découverte le {{date}}', 'Visio prévue pour « {{need}} » ({{quest}}) : le lien est sur la fiche de l''apport'),
    ('questNeedMet', 'Besoin pourvu : « {{need}} »', '{{actor}} indique que ce besoin de « {{quest}} » est pourvu. Merci pour votre apport')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
