-- Suites des retraits de Coins et du séquestre en crédits (décisions de PA du 2026-12-15).
--
-- Retraits de Coins (20270119140000, 20270119170000) :
--   1. Une demande « processing » (Stripe n'a pas répondu clairement) se clôt à la main par un·e superadmin, après
--      vérification dans Stripe : mark_coin_withdrawal_paid (versé, identifiant du virement facultatif, jamais
--      affiché ensuite) ou mark_coin_withdrawal_failed (échoué, les Coins reviennent). Note obligatoire disant ce qui
--      a été vérifié. Les deux réutilisent complete_coin_withdrawal / fail_coin_withdrawal (logique, notification à
--      la personne), qui restent réservées au serveur.
--   2. Personne n'approuve ni ne refuse sa propre demande : decide_coin_withdrawal (reprise entière de
--      20270119170000) le refuse (coin_withdrawal.own_request), et les clôtures à la main aussi. La liste
--      admin_coin_withdrawals (reprise de 20270119170000, trois colonnes de plus) dit à l'écran quelle demande est
--      celle de l'admin connecté·e et lesquelles il ou elle peut clore à la main.
--   3. Chaque nouvelle demande prévient les admins de la plateforme par notify_platform_admins (reprise entière de
--      20270112160000, une sorte COIN_WITHDRAWAL_REQUEST de plus, prouvée par la demande elle-même) : le nom de la
--      personne, ni montant, ni identifiant Stripe, lien vers /admin/economy/payments?tab=withdrawals, selon la
--      préférence « paiements » de chaque admin.
--
-- Séquestre en crédits (20270119180000) :
--   4. Les séquestres sans débit prouvé restent (ils ne paient que le travail de la quête et ne se remboursent pas) :
--      admin_quest_credit_escrows() les liste en lecture seule pour les admins de la plateforme (part adossée à des
--      débits inscrits, part non adossée).
--   5. Quand le séquestre ne couvre plus tout, le remboursement se fait au prorata entre financeurs et budget du
--      créateur (au lieu de « financeurs d'abord ») : parts entières, plus forts restes, jamais plus que le séquestre.
--      refund_quest_funding est reprise en entier de 20270119180000 et passe par quest_credit_refund.
--   6. Le remboursement d'une quête annulée peut être lancé par ses responsables (is_quest_admin : créateur, leads,
--      coordination, la règle qui permet de changer le statut de la quête), en plus des admins de la plateforme.
--   7. Reste du séquestre à la clôture (crédits seulement ; les Coins et le $CTG gardent distribute_quest_escrow) :
--      quand une quête passe « Terminée » avec des crédits au séquestre, ses responsables ont 30 jours pour choisir
--      sur la page de la quête (decide_quest_escrow_remainder) entre distribuer aux contributeur·ices (mêmes
--      bénéficiaires que distribute_quest_escrow, jamais soi-même) ou rendre ; ce qui n'est pas distribué est rendu au
--      prorata. Sans choix au bout de 30 jours, settle_quest_escrow_remainders (pg_cron, toutes les heures) le rend au
--      prorata. Les responsables sont prévenus à J+0 et J+25, les personnes remboursées ou payées à chaque fois.
--      « À traiter » (home_pending_actions, reprise entière de 20270119200000) : une sorte quest_escrow_remainder.
--      Seules les quêtes closes après cette migration entrent dans ce mécanisme : aucune donnée existante ne bouge.
-- notification_fr_text est reprise en entier de 20270119200000, cinq clés ajoutées à la fin.
-- Retour arrière : supabase/rollbacks/20270119230000_argent_suites_retraits_sequestre.sql.
-- Test : supabase/tests/argent_suites_rls.sql (et supabase/tests/quest_credit_escrow_rls.sql, mis au prorata).

-- ═══ 1. Retraits de Coins ═══════════════════════════════════════════════════════════════════════════════════════

-- Qui a clos une demande à la main, et quand (la note va dans admin_note, comme pour un échec).
ALTER TABLE public.coin_withdrawal_requests
  ADD COLUMN IF NOT EXISTS manual_resolved_by uuid,
  ADD COLUMN IF NOT EXISTS manual_resolved_at timestamptz;

-- ─── 1.1 Liste des demandes : reprise de 20270119170000, trois colonnes de plus ───────────────────────────────────
-- own_request : la demande de l'admin connecté·e (ni approbation ni refus) ; can_mark : une demande « processing »
-- qu'il ou elle peut clore à la main (superadmin, pas la sienne) ; manually_resolved : close à la main.
DROP FUNCTION IF EXISTS public.admin_coin_withdrawals(integer);
CREATE FUNCTION public.admin_coin_withdrawals(p_limit integer DEFAULT 200)
RETURNS TABLE (
  id uuid, user_id uuid, user_name text, avatar_url text,
  amount_tokens numeric, amount_fiat numeric, currency text, current_rate numeric,
  status text, created_at timestamptz, reviewed_at timestamptz, reviewer_name text, admin_note text,
  processed_at timestamptz, completed_at timestamptz,
  reserved boolean, refunded boolean, connect_ready boolean,
  own_request boolean, can_mark boolean, manually_resolved boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_super boolean;
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  v_super := public.has_role(v_uid, 'superadmin');

  RETURN QUERY
  SELECT w.id, w.user_id, coalesce(nullif(btrim(p.name), ''), '—')::text, p.avatar_url::text,
    w.amount_tokens, w.amount_fiat, w.currency::text, public.coins_eur_rate(),
    w.status::text, w.created_at, w.reviewed_at, nullif(btrim(rv.name), '')::text,
    regexp_replace(w.admin_note, '(acct|tr|po|py|ch|pi|cus|sub|cs|ba|card|src|txn)_[A-Za-z0-9]+', '…', 'g')::text,
    w.processed_at, w.completed_at,
    w.reserved_at IS NOT NULL, w.refunded_at IS NOT NULL,
    (p.stripe_account_id IS NOT NULL AND coalesce(p.stripe_onboarding_complete, false)),
    w.user_id = v_uid,
    (w.status = 'processing' AND v_super AND w.user_id <> v_uid),
    w.manual_resolved_at IS NOT NULL
  FROM coin_withdrawal_requests w
  LEFT JOIN profiles p ON p.user_id = w.user_id
  LEFT JOIN profiles rv ON rv.user_id = w.reviewed_by_user_id
  ORDER BY (w.status IN ('pending', 'approved', 'processing')) DESC, w.created_at DESC
  LIMIT greatest(1, least(coalesce(p_limit, 200), 500));
END $$;
REVOKE ALL ON FUNCTION public.admin_coin_withdrawals(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_coin_withdrawals(integer) TO authenticated;

-- ─── 1.2 Décision : reprise entière de 20270119170000, sa propre demande refusée ──────────────────────────────────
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
  -- Personne ne décide de sa propre demande (décision de PA du 2026-12-15), même un·e superadmin.
  IF v_uid IS NOT NULL AND w.user_id = v_uid THEN
    RAISE EXCEPTION 'coin_withdrawal.own_request' USING ERRCODE = '42501';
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

-- ─── 1.3 Clore à la main une demande au virement incertain ────────────────────────────────────────────────────────
-- Contrôles communs : superadmin connecté·e, note d'au moins 10 caractères (ce qui a été vérifié dans Stripe), demande
-- « processing » qui n'est pas la sienne. Rend la demande verrouillée.
CREATE OR REPLACE FUNCTION public.coin_withdrawal_manual_check(p_withdrawal_id uuid, p_note text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  w record;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'superadmin') THEN
    RAISE EXCEPTION 'coin_withdrawal.superadmin_required' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(coalesce(p_note, ''))) < 10 THEN
    RAISE EXCEPTION 'coin_withdrawal.note_required' USING ERRCODE = '22023';
  END IF;
  SELECT id, user_id, status INTO w FROM coin_withdrawal_requests WHERE id = p_withdrawal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'coin_withdrawal.not_found' USING ERRCODE = 'P0002';
  END IF;
  IF w.user_id = v_uid THEN
    RAISE EXCEPTION 'coin_withdrawal.own_request' USING ERRCODE = '42501';
  END IF;
  IF w.status <> 'processing' THEN
    RAISE EXCEPTION 'coin_withdrawal.not_processing' USING ERRCODE = 'P0001';
  END IF;
  RETURN w.id;
END $$;
REVOKE ALL ON FUNCTION public.coin_withdrawal_manual_check(uuid, text) FROM PUBLIC, anon, authenticated, service_role;

-- Versé : le virement existe dans Stripe. L'identifiant du virement (facultatif) va dans stripe_transfer_id, qu'aucune
-- liste ne rend ; sans lui, « manuel ». La personne est prévenue par complete_coin_withdrawal.
CREATE OR REPLACE FUNCTION public.mark_coin_withdrawal_paid(p_withdrawal_id uuid, p_note text, p_transfer_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_transfer text := nullif(btrim(coalesce(p_transfer_id, '')), '');
BEGIN
  IF v_transfer IS NOT NULL AND v_transfer !~ '^[A-Za-z0-9_-]{3,255}$' THEN
    RAISE EXCEPTION 'coin_withdrawal.invalid_transfer' USING ERRCODE = '22023';
  END IF;
  v_id := public.coin_withdrawal_manual_check(p_withdrawal_id, p_note);
  PERFORM public.complete_coin_withdrawal(v_id, coalesce(v_transfer, 'manuel'));
  UPDATE coin_withdrawal_requests
  SET admin_note = left(btrim(p_note), 1000), manual_resolved_by = auth.uid(), manual_resolved_at = now(), updated_at = now()
  WHERE id = v_id;
  RETURN jsonb_build_object('id', v_id, 'status', 'completed');
END $$;

-- Échoué : aucun virement dans Stripe. Les Coins reviennent et la personne est prévenue par fail_coin_withdrawal.
CREATE OR REPLACE FUNCTION public.mark_coin_withdrawal_failed(p_withdrawal_id uuid, p_note text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid;
BEGIN
  v_id := public.coin_withdrawal_manual_check(p_withdrawal_id, p_note);
  PERFORM public.fail_coin_withdrawal(v_id, btrim(p_note));
  UPDATE coin_withdrawal_requests
  SET manual_resolved_by = auth.uid(), manual_resolved_at = now(), updated_at = now()
  WHERE id = v_id;
  RETURN jsonb_build_object('id', v_id, 'status', 'failed');
END $$;
REVOKE ALL ON FUNCTION public.mark_coin_withdrawal_paid(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_coin_withdrawal_failed(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_coin_withdrawal_paid(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_coin_withdrawal_failed(uuid, text) TO authenticated;

-- ─── 1.4 Alerte aux admins de la plateforme : reprise entière de 20270112160000, une sorte de plus ────────────────
-- COIN_WITHDRAWAL_REQUEST se prouve par la demande elle-même (p_rel_id) : la sienne, « pending », de moins de
-- 15 minutes, une seule alerte par demande. Le texte vient de la base (notif.coinWithdrawalRequested) : le nom de la
-- personne, ni montant, ni identifiant Stripe ; titre, corps et lien envoyés par l'appelant sont ignorés. Selon la
-- préférence « paiements » (notify_payments_and_shares) ; jamais à la personne qui demande.
CREATE OR REPLACE FUNCTION public.notify_platform_admins(
  p_type text, p_title text, p_body text DEFAULT NULL, p_link text DEFAULT NULL,
  p_rel_type text DEFAULT NULL, p_rel_id text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
  v_count int;
  v_wid uuid;
  w record;
  v_params jsonb;
  v_text record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;

  IF p_type = 'COIN_WITHDRAWAL_REQUEST' THEN
    IF coalesce(p_rel_id, '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      v_wid := p_rel_id::uuid;
    END IF;
    SELECT cw.id, cw.user_id, cw.status, cw.created_at INTO w FROM coin_withdrawal_requests cw WHERE cw.id = v_wid;
    IF NOT FOUND OR w.user_id <> v_uid OR w.status <> 'pending' OR w.created_at < now() - interval '15 minutes' THEN
      RAISE EXCEPTION 'invalid_proof' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM notifications n WHERE n.type = 'COIN_WITHDRAWAL_REQUEST' AND n.related_entity_id = w.id::text) THEN
      RETURN 0;
    END IF;
    IF (SELECT count(DISTINCT n.related_entity_id) FROM notifications n
        WHERE n.sender_user_id = v_uid AND n.type = 'COIN_WITHDRAWAL_REQUEST' AND n.created_at > now() - interval '1 hour') >= 10 THEN
      RETURN 0;
    END IF;
    v_params := jsonb_build_object('name', coalesce((SELECT nullif(btrim(p.name), '') FROM profiles p WHERE p.user_id = v_uid), '—'));
    SELECT * INTO v_text FROM public.notification_fr_text('coinWithdrawalRequested', v_params);
    INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, sender_user_id, data)
    SELECT DISTINCT r.user_id, 'COIN_WITHDRAWAL_REQUEST', v_text.title, nullif(v_text.body, ''), 'coin_withdrawal', w.id::text,
      '/admin/economy/payments?tab=withdrawals', v_uid,
      jsonb_build_object('i18n', jsonb_build_object('key', 'coinWithdrawalRequested', 'params', v_params))
    FROM user_roles r
    LEFT JOIN notification_preferences np ON np.user_id = r.user_id
    WHERE r.role::text IN ('admin', 'superadmin') AND r.user_id <> v_uid
      AND coalesce(np.notify_payments_and_shares, true);
    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
  END IF;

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

-- Chaque demande créée par request_coin_withdrawal prévient les admins. Une alerte qui échoue ne bloque jamais la
-- demande : les Coins sont déjà réservés et la demande paraît de toute façon dans « À traiter ».
CREATE OR REPLACE FUNCTION public.alert_admins_coin_withdrawal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.user_id = auth.uid() AND NEW.status = 'pending' THEN
    BEGIN
      PERFORM public.notify_platform_admins('COIN_WITHDRAWAL_REQUEST', '-', NULL, NULL, 'coin_withdrawal', NEW.id::text);
    EXCEPTION WHEN others THEN
      RAISE WARNING 'alert_admins_coin_withdrawal: %', SQLERRM;
    END;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.alert_admins_coin_withdrawal() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_alert_admins_coin_withdrawal ON public.coin_withdrawal_requests;
CREATE TRIGGER trg_alert_admins_coin_withdrawal AFTER INSERT ON public.coin_withdrawal_requests
  FOR EACH ROW EXECUTE FUNCTION public.alert_admins_coin_withdrawal();

-- ═══ 2. Notifications sans auteur ═══════════════════════════════════════════════════════════════════════════════
-- notification_write exige un auteur (et n'écrit rien quand l'auteur est le destinataire). Le rappel du séquestre et
-- son remboursement automatique n'en ont pas : la même écriture, sans sender_user_id, avec les mêmes garde-fous
-- (sourceId une fois par destinataire, 30 par heure et par destinataire). Interne : aucun compte ne l'appelle.
CREATE OR REPLACE FUNCTION public.notification_write_system(
  p_user uuid, p_type text, p_key text, p_params jsonb,
  p_rel_type text, p_rel_id text, p_link text, p_data jsonb DEFAULT '{}'::jsonb)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_text record;
BEGIN
  IF p_user IS NULL THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = p_user) THEN RETURN false; END IF;
  IF p_data ? 'sourceId' AND EXISTS (SELECT 1 FROM notifications WHERE user_id = p_user AND type = p_type
       AND sender_user_id IS NULL AND data->>'sourceId' = p_data->>'sourceId') THEN RETURN false; END IF;
  IF (SELECT count(*) FROM notifications WHERE user_id = p_user AND sender_user_id IS NULL
        AND created_at > now() - interval '1 hour') >= 30 THEN RETURN false; END IF;
  SELECT * INTO v_text FROM public.notification_fr_text(p_key, p_params);
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, data)
  VALUES (p_user, p_type, v_text.title, nullif(v_text.body, ''), p_rel_type, p_rel_id, p_link,
          coalesce(p_data, '{}'::jsonb) || jsonb_build_object('i18n', jsonb_build_object('key', p_key, 'params', p_params)));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.notification_write_system(uuid, text, text, jsonb, text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

-- ═══ 3. Séquestre en crédits : ce qui est adossé, et son remboursement au prorata ═════════════════════════════════

-- Ce que le séquestre doit encore à qui l'a rempli par un débit inscrit : chaque financement en crédits lié à sa
-- transaction de débit (fund_quest_credits) et pas encore traité, puis le budget débité au créateur à la publication
-- et pas encore réglé. Rien d'autre n'est remboursable (décision de PA du 2026-12-15 : les séquestres sans débit
-- prouvé ne paient que le travail).
CREATE OR REPLACE FUNCTION public.quest_credit_claims(p_quest_id uuid)
RETURNS TABLE (grp integer, at timestamptz, funding_id uuid, user_id uuid, amount bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 1, qf.created_at, qf.id, qf.funder_user_id, qf.amount::bigint
  FROM quest_funding qf
  JOIN credit_transactions ct ON ct.id = qf.debit_transaction_id
    AND ct.user_id = qf.funder_user_id AND ct.amount = -qf.amount
  WHERE qf.quest_id = p_quest_id
    AND qf.type = 'CREDITS'
    AND qf.refunded_at IS NULL
    AND qf.funder_user_id IS NOT NULL
    AND qf.amount > 0
  UNION ALL
  SELECT 2, NULL::timestamptz, NULL::uuid, q.created_by_user_id,
    (coalesce(q.credit_budget_debited, 0) - coalesce(q.credit_budget_settled, 0))::bigint
  FROM quests q
  WHERE q.id = p_quest_id AND q.created_by_user_id IS NOT NULL
    AND coalesce(q.credit_budget_debited, 0) > coalesce(q.credit_budget_settled, 0)
$$;
REVOKE ALL ON FUNCTION public.quest_credit_claims(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Répartition de p_available crédits entre ces créances, au prorata (décision de PA du 2026-12-15) : chacune reçoit
-- la partie entière de montant × disponible / total, puis les crédits restants vont un par un aux plus forts restes
-- (à égalité : financeurs du plus ancien au plus récent, puis le budget). La somme vaut exactement
-- min(disponible, total) : jamais plus que le séquestre. Tout est rendu quand le séquestre couvre tout.
CREATE OR REPLACE FUNCTION public.quest_credit_refund_plan(p_quest_id uuid, p_available bigint)
RETURNS TABLE (grp integer, funding_id uuid, user_id uuid, amount bigint, part bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH c AS (
    SELECT * FROM public.quest_credit_claims(p_quest_id)
  ), tot AS (
    SELECT coalesce(sum(c.amount), 0)::bigint AS t, greatest(coalesce(p_available, 0), 0)::bigint AS a FROM c
  ), b AS (
    SELECT c.grp, c.at, c.funding_id, c.user_id, c.amount, tot.t, tot.a,
      CASE WHEN tot.a >= tot.t THEN c.amount ELSE (c.amount * tot.a) / tot.t END AS share,
      CASE WHEN tot.a >= tot.t THEN 0::bigint ELSE (c.amount * tot.a) % tot.t END AS rem
    FROM c CROSS JOIN tot
  ), r AS (
    SELECT b.*,
      row_number() OVER (ORDER BY b.rem DESC, b.grp, b.at NULLS LAST, b.funding_id) AS rk,
      least(b.a, b.t) - sum(b.share) OVER () AS leftover
    FROM b
  )
  SELECT r.grp, r.funding_id, r.user_id, r.amount,
    (r.share + CASE WHEN r.rk <= r.leftover THEN 1 ELSE 0 END)::bigint
  FROM r
  ORDER BY r.grp, r.at NULLS LAST, r.funding_id
$$;
REVOKE ALL ON FUNCTION public.quest_credit_refund_plan(uuid, bigint) FROM PUBLIC, anon, authenticated, service_role;

-- Rendre ce que le séquestre couvre encore, au prorata, une seule fois (interne : refund_quest_funding,
-- decide_quest_escrow_remainder, settle_quest_escrow_remainders). Chaque financement est marqué traité (rendu en
-- tout, en partie ou pas du tout s'il n'est plus couvert), le budget est réglé en entier, le séquestre ne baisse que
-- de ce qui est rendu (sa part non adossée reste), et la collecte de crédits se ferme. Chaque personne remboursée
-- est prévenue (par p_actor, ou sans auteur pour le remboursement automatique ; jamais p_actor lui-même).
CREATE OR REPLACE FUNCTION public.quest_credit_refund(p_quest_id uuid, p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q record;
  p record;
  v_left bigint;
  v_tx uuid;
  v_count integer := 0;
  v_handled integer := 0;
  v_funders bigint := 0;
  v_creator bigint := 0;
  v_not_covered bigint := 0;
  v_refunds jsonb := '{}'::jsonb;
  v_key text;
  v_credits text;
  v_source text := p_quest_id::text || ':refund:' || txid_current()::text;
BEGIN
  SELECT id, title, created_by_user_id, coalesce(escrow_credits, 0) AS escrow,
         greatest(coalesce(credit_budget_debited, 0) - coalesce(credit_budget_settled, 0), 0) AS budget_due
  INTO q FROM quests WHERE id = p_quest_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('refunded_count', 0, 'refunded_total', 0, 'creator_refunded', 0, 'not_covered', 0,
                              'escrow_left', 0, 'already_done', true, 'refunds', '{}'::jsonb);
  END IF;
  PERFORM 1 FROM quest_funding WHERE quest_id = p_quest_id FOR UPDATE;
  v_left := greatest(q.escrow, 0);

  FOR p IN SELECT * FROM public.quest_credit_refund_plan(p_quest_id, v_left) LOOP
    v_tx := NULL;
    IF p.part > 0 THEN
      PERFORM set_config('ctg.credits_refund', 'on', true);
      UPDATE profiles SET credits_balance = coalesce(credits_balance, 0) + p.part::integer WHERE user_id = p.user_id;
      PERFORM set_config('ctg.credits_refund', '', true);
      INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
      VALUES (p.user_id, 'QUEST_FUNDING_REFUND', p.part::integer,
              CASE WHEN p.grp = 1 THEN 'Quest funding refunded' ELSE 'Quest budget refunded' END, 'quest', p_quest_id::text)
      RETURNING id INTO v_tx;
      v_refunds := v_refunds || jsonb_build_object(p.user_id::text,
        coalesce((v_refunds->>p.user_id::text)::bigint, 0) + p.part);
    END IF;
    IF p.grp = 1 THEN
      UPDATE quest_funding
      SET refunded_at = now(), status = 'REFUNDED', refunded_amount = p.part::integer, refund_transaction_id = v_tx,
          updated_at = now()
      WHERE id = p.funding_id;
      v_funders := v_funders + p.part;
      IF p.part > 0 THEN v_count := v_count + 1; END IF;
    ELSE
      v_creator := v_creator + p.part;
    END IF;
    v_not_covered := v_not_covered + (p.amount - p.part);
    v_handled := v_handled + 1;
  END LOOP;
  -- Un budget sans personne qui a créé la quête (compte supprimé) n'est rendu à personne, mais réglé quand même.
  IF q.budget_due > 0 AND q.created_by_user_id IS NULL THEN
    v_not_covered := v_not_covered + q.budget_due;
    v_handled := v_handled + 1;
  END IF;

  PERFORM set_config('ctg.quest_escrow_rpc', 'on', true);
  UPDATE quests
  SET escrow_credits = coalesce(escrow_credits, 0) - (v_funders + v_creator)::integer,
      credit_budget_settled = coalesce(credit_budget_settled, 0) + q.budget_due,
      fundraising_cancelled = true,
      updated_at = now()
  WHERE id = p_quest_id;
  PERFORM set_config('ctg.quest_escrow_rpc', '', true);

  FOR v_key, v_credits IN SELECT e.key, e.value FROM jsonb_each_text(v_refunds) e LOOP
    CONTINUE WHEN p_actor IS NOT NULL AND v_key = p_actor::text;
    IF p_actor IS NOT NULL THEN
      PERFORM public.notification_write(p_actor, v_key::uuid, 'QUEST_ESCROW', 'questEscrowRefunded',
        jsonb_build_object('quest', coalesce(q.title, ''), 'credits', v_credits), 'quest', p_quest_id::text,
        '/work?tab=wallet', jsonb_build_object('sourceId', v_source));
    ELSE
      PERFORM public.notification_write_system(v_key::uuid, 'QUEST_ESCROW', 'questEscrowRefunded',
        jsonb_build_object('quest', coalesce(q.title, ''), 'credits', v_credits), 'quest', p_quest_id::text,
        '/work?tab=wallet', jsonb_build_object('sourceId', v_source));
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'refunded_count', v_count,
    'refunded_total', v_funders,
    'creator_refunded', v_creator,
    'not_covered', v_not_covered,
    'escrow_left', v_left - v_funders - v_creator,
    'already_done', v_handled = 0,
    'refunds', v_refunds);
END $$;
REVOKE ALL ON FUNCTION public.quest_credit_refund(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ─── 3.1 Rembourser une quête annulée : reprise entière de 20270119180000 ─────────────────────────────────────────
-- Changent : qui (les responsables de la quête, is_quest_admin, la règle qui permet d'annuler, et les admins de la
-- plateforme, admin ou superadmin) et comment (au prorata, par quest_credit_refund). La forme du résultat ne change
-- pas ; ce qui n'est plus couvert reste dans not_covered, et la part non adossée du séquestre dans escrow_left.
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
BEGIN
  IF _actor_id IS NULL THEN
    RAISE EXCEPTION 'quest_escrow.sign_in' USING ERRCODE = '42501';
  END IF;

  SELECT id, status::text AS status INTO _quest FROM public.quests WHERE id = _quest_id FOR UPDATE;
  IF NOT FOUND OR NOT (public.is_quest_admin(_quest_id, _actor_id)
                       OR public.has_role(_actor_id, 'admin') OR public.has_role(_actor_id, 'superadmin')) THEN
    RAISE EXCEPTION 'quest_escrow.not_lead' USING ERRCODE = '42501';
  END IF;
  IF _quest.status <> 'CANCELLED' THEN
    RAISE EXCEPTION 'quest_escrow.not_cancelled' USING ERRCODE = '22023';
  END IF;

  RETURN public.quest_credit_refund(_quest_id, _actor_id) - 'refunds';
END;
$function$;
REVOKE ALL ON FUNCTION public.refund_quest_funding(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refund_quest_funding(uuid) TO authenticated;


-- ═══ 4. Reste du séquestre à la clôture : 30 jours pour choisir ═════════════════════════════════════════════════

-- Une ligne par quête close avec des crédits au séquestre. pending : à décider jusqu'à deadline (clôture + 30 jours) ;
-- distributed / returned : choix des responsables ; auto_returned : rendu automatiquement à l'échéance.
CREATE TABLE IF NOT EXISTS public.quest_escrow_remainders (
  quest_id uuid PRIMARY KEY REFERENCES public.quests(id) ON DELETE CASCADE,
  closed_at timestamptz NOT NULL,
  deadline timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'distributed', 'returned', 'auto_returned')),
  decided_by uuid,
  decided_at timestamptz,
  request_id uuid,
  result jsonb,
  notified_start_at timestamptz,
  notified_reminder_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quest_escrow_remainders_pending ON public.quest_escrow_remainders (deadline) WHERE status = 'pending';
ALTER TABLE public.quest_escrow_remainders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quest_escrow_remainders FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.quest_escrow_remainders TO authenticated;
-- Lu par home_pending_actions (SECURITY INVOKER) : les responsables de la quête, et les admins de la plateforme.
DROP POLICY IF EXISTS "Quest leads read their escrow remainder" ON public.quest_escrow_remainders;
CREATE POLICY "Quest leads read their escrow remainder" ON public.quest_escrow_remainders FOR SELECT TO authenticated
  USING (public.is_quest_admin(quest_id, auth.uid())
         OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin'));

-- La quête passe « Terminée » (close_quest, réglages, édition : tous les chemins changent quests.status) avec des
-- crédits au séquestre : les 30 jours commencent à closed_at, que quests_class_and_closure vient de poser. Une quête
-- rouverte puis close de nouveau repart pour 30 jours.
CREATE OR REPLACE FUNCTION public.quest_escrow_remainder_open()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status::text = 'COMPLETED' AND OLD.status::text IS DISTINCT FROM 'COMPLETED'
     AND NEW.closed_at IS NOT NULL AND coalesce(NEW.escrow_credits, 0) > 0 THEN
    INSERT INTO quest_escrow_remainders (quest_id, closed_at, deadline)
    VALUES (NEW.id, NEW.closed_at, NEW.closed_at + interval '30 days')
    ON CONFLICT (quest_id) DO UPDATE
    SET closed_at = EXCLUDED.closed_at, deadline = EXCLUDED.deadline, status = 'pending', decided_by = NULL,
        decided_at = NULL, request_id = NULL, result = NULL, notified_start_at = NULL, notified_reminder_at = NULL;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.quest_escrow_remainder_open() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_quest_escrow_remainder_open ON public.quests;
CREATE TRIGGER trg_quest_escrow_remainder_open AFTER UPDATE OF status ON public.quests
  FOR EACH ROW EXECUTE FUNCTION public.quest_escrow_remainder_open();

-- Les responsables à prévenir : la personne qui a créé la quête et les leads du registre (la même règle que
-- is_quest_admin pour le registre). La coordination de la guilde voit la décision dans « À traiter ».
CREATE OR REPLACE FUNCTION public.quest_escrow_lead_ids(p_quest_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT q.created_by_user_id FROM quests q WHERE q.id = p_quest_id AND q.created_by_user_id IS NOT NULL
  UNION
  SELECT p.user_id FROM quest_participants p
  WHERE p.quest_id = p_quest_id AND p.user_id IS NOT NULL
    AND (p.ends_at IS NULL OR p.ends_at > now())
    AND (p.access_level = 'lead' OR (coalesce(p.access_level, 'lead') = 'lead'
         AND upper(coalesce(p.role::text, '')) IN ('ADMIN', 'OWNER', 'HOST', 'CO_HOST')))
$$;
REVOKE ALL ON FUNCTION public.quest_escrow_lead_ids(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ─── 4.1 Ce que voit l'écran de la quête ──────────────────────────────────────────────────────────────────────────
-- Pour ses responsables et les admins de la plateforme : l'état du reste, le séquestre (adossé / non adossé), les
-- Coins et $CTG encore au séquestre (distribués par distribute_quest_escrow), et, quand l'appelant·e peut décider,
-- les bénéficiaires possibles (règle de distribute_quest_escrow, jamais soi-même).
CREATE OR REPLACE FUNCTION public.quest_escrow_remainder(p_quest_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  q record;
  x quest_escrow_remainders%ROWTYPE;
  v_claims bigint;
  v_escrow bigint;
  v_backed bigint;
  v_can boolean;
  v_recipients jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'quest_escrow.sign_in' USING ERRCODE = '42501'; END IF;
  IF NOT (public.is_quest_admin(p_quest_id, v_uid) OR public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
    RAISE EXCEPTION 'quest_escrow.not_lead' USING ERRCODE = '42501';
  END IF;
  SELECT id, status::text AS status, coalesce(escrow_credits, 0) AS escrow_credits, coalesce(coins_escrow, 0) AS coins_escrow,
         coalesce(ctg_escrow, 0) AS ctg_escrow, pie_snapshot
  INTO q FROM quests WHERE id = p_quest_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'quest_escrow.not_lead' USING ERRCODE = '42501'; END IF;
  SELECT * INTO x FROM quest_escrow_remainders WHERE quest_id = p_quest_id;

  SELECT coalesce(sum(k.amount), 0) INTO v_claims FROM public.quest_credit_claims(p_quest_id) k;
  v_escrow := greatest(q.escrow_credits, 0);
  v_backed := least(v_escrow, v_claims);
  v_can := x.status = 'pending' AND q.status = 'COMPLETED' AND public.is_quest_admin(p_quest_id, v_uid);

  IF coalesce(v_can, false) THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', c.u, 'name', coalesce(nullif(btrim(p.name), ''), '—'),
             'avatar_url', p.avatar_url) ORDER BY p.name), '[]'::jsonb)
    INTO v_recipients
    FROM (
      SELECT DISTINCT s.u FROM (
        SELECT qp.user_id AS u FROM quest_participants qp WHERE qp.quest_id = p_quest_id
        UNION SELECT cl.user_id FROM contribution_logs cl WHERE cl.quest_id = p_quest_id AND cl.status = 'verified'
        UNION SELECT (e->>'user_id')::uuid FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(q.pie_snapshot->'contributors') = 'array' THEN q.pie_snapshot->'contributors' ELSE '[]'::jsonb END) e
          WHERE coalesce(e->>'user_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      ) s
      WHERE s.u IS NOT NULL AND s.u <> v_uid AND public.quest_distribution_recipient_ok(p_quest_id, s.u)
      LIMIT 200
    ) c
    JOIN profiles p ON p.user_id = c.u;
  END IF;

  RETURN jsonb_build_object(
    'status', coalesce(x.status, 'none'),
    'closed_at', x.closed_at,
    'deadline', x.deadline,
    'decided_at', x.decided_at,
    'result', x.result,
    'quest_status', q.status,
    'escrow_credits', v_escrow,
    'backed', v_backed,
    'unbacked', v_escrow - v_backed,
    'coins_escrow', q.coins_escrow,
    'ctg_escrow', q.ctg_escrow,
    'can_decide', coalesce(v_can, false),
    'recipients', v_recipients);
END $$;
REVOKE ALL ON FUNCTION public.quest_escrow_remainder(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quest_escrow_remainder(uuid) TO authenticated;

-- ─── 4.2 Le choix des responsables ────────────────────────────────────────────────────────────────────────────────
-- p_choice 'return' : tout ce qui est adossé est rendu au prorata. 'distribute' : p_recipients
-- [{user_id, credits}] (entiers positifs, 500 au plus) sont payés depuis le séquestre, puis ce qui reste d'adossé est
-- rendu au prorata. Bénéficiaires : la règle de distribute_quest_escrow (quest_distribution_recipient_ok), jamais la
-- personne qui décide (un versement en crédits ne va jamais à celui ou celle qui le déclenche). Une seule décision
-- par clôture ; la même demande (p_request_id) rend le résultat déjà écrit. Erreurs quest_escrow.<cas>.
CREATE OR REPLACE FUNCTION public.decide_quest_escrow_remainder(
  p_quest_id uuid, p_choice text, p_recipients jsonb, p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  q record;
  x quest_escrow_remainders%ROWTYPE;
  e jsonb;
  v_user uuid;
  v_credits bigint;
  v_seen uuid[] := '{}';
  v_rows jsonb := '[]'::jsonb;
  v_total bigint := 0;
  v_refund jsonb;
  v_result jsonb;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'quest_escrow.sign_in' USING ERRCODE = '42501'; END IF;
  IF p_request_id IS NULL OR p_choice IS NULL OR p_choice NOT IN ('return', 'distribute') THEN
    RAISE EXCEPTION 'quest_escrow.invalid_request' USING ERRCODE = '22023';
  END IF;
  SELECT id, title, status::text AS status, coalesce(escrow_credits, 0) AS escrow_credits
  INTO q FROM quests WHERE id = p_quest_id FOR UPDATE;
  IF NOT FOUND OR NOT public.is_quest_admin(p_quest_id, v_caller) THEN
    RAISE EXCEPTION 'quest_escrow.not_lead' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO x FROM quest_escrow_remainders WHERE quest_id = p_quest_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'quest_escrow.no_remainder' USING ERRCODE = '22023'; END IF;
  IF x.status <> 'pending' THEN
    IF x.request_id = p_request_id THEN
      RETURN coalesce(x.result, '{}'::jsonb) || jsonb_build_object('already_done', true);
    END IF;
    RAISE EXCEPTION 'quest_escrow.remainder_decided' USING ERRCODE = '22023';
  END IF;
  IF q.status <> 'COMPLETED' THEN RAISE EXCEPTION 'quest_escrow.not_closed' USING ERRCODE = '22023'; END IF;

  IF p_choice = 'distribute' THEN
    IF p_recipients IS NULL OR jsonb_typeof(p_recipients) <> 'array'
       OR jsonb_array_length(p_recipients) = 0 OR jsonb_array_length(p_recipients) > 500 THEN
      RAISE EXCEPTION 'quest_escrow.invalid_recipients' USING ERRCODE = '22023';
    END IF;
    -- Tout est vérifié avant la première écriture.
    FOR e IN SELECT value FROM jsonb_array_elements(p_recipients) LOOP
      IF jsonb_typeof(e) <> 'object'
         OR coalesce(e->>'user_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'quest_escrow.invalid_recipients' USING ERRCODE = '22023';
      END IF;
      IF jsonb_typeof(e->'credits') IS DISTINCT FROM 'number' OR (e->>'credits') !~ '^[0-9]{1,9}$' THEN
        RAISE EXCEPTION 'quest_escrow.invalid_amount' USING ERRCODE = '22023';
      END IF;
      v_user := (e->>'user_id')::uuid;
      v_credits := (e->>'credits')::bigint;
      CONTINUE WHEN v_credits = 0;
      IF v_user = v_caller THEN
        RAISE EXCEPTION 'quest_escrow.self_recipient' USING ERRCODE = '42501';
      END IF;
      IF v_user = ANY (v_seen) THEN
        RAISE EXCEPTION 'quest_escrow.duplicate_recipient' USING ERRCODE = '22023';
      END IF;
      v_seen := v_seen || v_user;
      IF NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = v_user)
         OR NOT public.quest_distribution_recipient_ok(p_quest_id, v_user) THEN
        RAISE EXCEPTION 'quest_escrow.not_member' USING ERRCODE = '42501', DETAIL = v_user::text;
      END IF;
      v_total := v_total + v_credits;
      v_rows := v_rows || jsonb_build_array(jsonb_build_object('user_id', v_user, 'credits', v_credits));
    END LOOP;
    IF v_total = 0 THEN RAISE EXCEPTION 'quest_escrow.invalid_amount' USING ERRCODE = '22023'; END IF;
    IF v_total > q.escrow_credits THEN
      RAISE EXCEPTION 'quest_escrow.escrow_insufficient' USING ERRCODE = '22023',
        DETAIL = format('Séquestre : %s crédits', q.escrow_credits);
    END IF;

    PERFORM set_config('ctg.quest_escrow_rpc', 'on', true);
    UPDATE quests SET escrow_credits = escrow_credits - v_total::integer WHERE id = p_quest_id;
    PERFORM set_config('ctg.quest_escrow_rpc', '', true);
    FOR e IN SELECT value FROM jsonb_array_elements(v_rows) LOOP
      v_user := (e->>'user_id')::uuid;
      v_credits := (e->>'credits')::bigint;
      PERFORM public.grant_user_credits(v_user, v_credits::integer, 'QUEST_REWARD_EARNED',
        'quest_escrow_remainder:' || p_quest_id::text, 'quest', p_quest_id::text);
      PERFORM public.notification_write(v_caller, v_user, 'QUEST_ESCROW', 'questEscrowCreditsDistributed',
        jsonb_build_object('quest', coalesce(q.title, ''), 'credits', v_credits::text), 'quest', p_quest_id::text,
        '/work?tab=wallet', jsonb_build_object('sourceId', p_quest_id::text || ':remainder:' || p_request_id::text));
    END LOOP;
  END IF;

  -- Ce qui reste d'adossé revient aux financeurs et au budget, au prorata.
  v_refund := public.quest_credit_refund(p_quest_id, v_caller);
  v_result := jsonb_build_object(
    'choice', p_choice,
    'distributed', v_total,
    'recipients', jsonb_array_length(v_rows),
    'refunded_count', v_refund->'refunded_count',
    'refunded_total', v_refund->'refunded_total',
    'creator_refunded', v_refund->'creator_refunded',
    'not_covered', v_refund->'not_covered',
    'escrow_left', v_refund->'escrow_left');

  UPDATE quest_escrow_remainders
  SET status = CASE WHEN p_choice = 'distribute' THEN 'distributed' ELSE 'returned' END,
      decided_by = v_caller, decided_at = now(), request_id = p_request_id, result = v_result
  WHERE quest_id = p_quest_id;

  RETURN v_result || jsonb_build_object('already_done', false);
END $$;
REVOKE ALL ON FUNCTION public.decide_quest_escrow_remainder(uuid, text, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_quest_escrow_remainder(uuid, text, jsonb, uuid) TO authenticated;

-- ─── 4.3 L'échéance (pg_cron, toutes les heures) ──────────────────────────────────────────────────────────────────
-- Idempotente : J+0 (dès la première heure où il reste des crédits), J+25 (rappel), J+30 (rendu au prorata, sans
-- auteur, puis plus rien). Une quête rouverte (plus « Terminée ») ou supprimée attend. Rend ce qu'elle a fait.
CREATE OR REPLACE FUNCTION public.settle_quest_escrow_remainders()
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  q record;
  x quest_escrow_remainders%ROWTYPE;
  v_lead uuid;
  v_refund jsonb;
  v_started integer := 0;
  v_reminded integer := 0;
  v_returned integer := 0;
BEGIN
  IF coalesce(auth.role(), '') IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  FOR r IN
    SELECT x0.quest_id FROM quest_escrow_remainders x0
    JOIN quests q0 ON q0.id = x0.quest_id
    WHERE x0.status = 'pending' AND q0.status::text = 'COMPLETED' AND q0.closed_at IS NOT NULL
      AND NOT coalesce(q0.is_deleted, false)
    ORDER BY x0.deadline
    LIMIT 500
  LOOP
    SELECT id, title, coalesce(escrow_credits, 0) AS escrow INTO q FROM quests WHERE id = r.quest_id FOR UPDATE;
    SELECT * INTO x FROM quest_escrow_remainders WHERE quest_id = r.quest_id FOR UPDATE;
    CONTINUE WHEN x.status <> 'pending';

    IF now() >= x.deadline THEN
      v_refund := public.quest_credit_refund(r.quest_id, NULL);
      UPDATE quest_escrow_remainders
      SET status = 'auto_returned', decided_at = now(),
          result = jsonb_build_object('choice', 'auto_return', 'distributed', 0, 'recipients', 0) || (v_refund - 'refunds' - 'already_done')
      WHERE quest_id = r.quest_id;
      v_returned := v_returned + 1;
    ELSIF q.escrow > 0 AND x.notified_start_at IS NULL THEN
      FOR v_lead IN SELECT public.quest_escrow_lead_ids(r.quest_id) LOOP
        PERFORM public.notification_write_system(v_lead, 'QUEST_ESCROW', 'questEscrowRemainderOpen',
          jsonb_build_object('quest', coalesce(q.title, ''), 'credits', q.escrow::text, 'date', to_char(x.deadline, 'DD/MM/YYYY')),
          'quest', r.quest_id::text, '/quests/' || r.quest_id::text || '#escrow-remainder',
          jsonb_build_object('sourceId', r.quest_id::text || ':remainder:open:' || x.closed_at::text));
      END LOOP;
      UPDATE quest_escrow_remainders SET notified_start_at = now() WHERE quest_id = r.quest_id;
      v_started := v_started + 1;
    ELSIF q.escrow > 0 AND x.notified_reminder_at IS NULL AND now() >= x.closed_at + interval '25 days' THEN
      FOR v_lead IN SELECT public.quest_escrow_lead_ids(r.quest_id) LOOP
        PERFORM public.notification_write_system(v_lead, 'QUEST_ESCROW', 'questEscrowRemainderReminder',
          jsonb_build_object('quest', coalesce(q.title, ''), 'credits', q.escrow::text, 'date', to_char(x.deadline, 'DD/MM/YYYY')),
          'quest', r.quest_id::text, '/quests/' || r.quest_id::text || '#escrow-remainder',
          jsonb_build_object('sourceId', r.quest_id::text || ':remainder:reminder:' || x.closed_at::text));
      END LOOP;
      UPDATE quest_escrow_remainders SET notified_reminder_at = now() WHERE quest_id = r.quest_id;
      v_reminded := v_reminded + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('started', v_started, 'reminded', v_reminded, 'returned', v_returned);
END $$;
REVOKE ALL ON FUNCTION public.settle_quest_escrow_remainders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_quest_escrow_remainders() TO service_role;

-- pg_cron est déjà installé en production : CREATE EXTENSION y est refusé (2BP01, comme dans 20270115180000).
DO $$
BEGIN
  PERFORM cron.unschedule('quest-escrow-remainders-hourly');
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
SELECT cron.schedule('quest-escrow-remainders-hourly', '25 * * * *', $cron$SELECT public.settle_quest_escrow_remainders();$cron$);

-- ═══ 5. Liste des séquestres en crédits pour les admins de la plateforme (lecture seule) ══════════════════════════
-- Chaque quête dont le séquestre en crédits n'est pas vide : ce qui est adossé à des débits inscrits (au plus le
-- séquestre) et ce qui ne l'est pas (séquestres remplis avant 20270119180000 sans débit : gardés, ne paient que le
-- travail de la quête, jamais remboursés). Ni montant par personne, ni nom de financeur.
CREATE OR REPLACE FUNCTION public.admin_quest_credit_escrows()
RETURNS TABLE (quest_id uuid, title text, status text, closed_at timestamptz, is_deleted boolean,
  escrow_credits integer, backed integer, unbacked integer, remainder_status text, remainder_deadline timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT q.id, coalesce(q.title, '—')::text, q.status::text, q.closed_at, coalesce(q.is_deleted, false),
    q.escrow_credits, least(q.escrow_credits, c.t)::integer, (q.escrow_credits - least(q.escrow_credits, c.t))::integer,
    x.status, x.deadline
  FROM quests q
  CROSS JOIN LATERAL (SELECT coalesce(sum(k.amount), 0)::bigint AS t FROM public.quest_credit_claims(q.id) k) c
  LEFT JOIN quest_escrow_remainders x ON x.quest_id = q.id
  WHERE coalesce(q.escrow_credits, 0) > 0
  ORDER BY (q.escrow_credits - least(q.escrow_credits, c.t)) DESC, q.escrow_credits DESC, q.id
  LIMIT 500;
END $$;
REVOKE ALL ON FUNCTION public.admin_quest_credit_escrows() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_quest_credit_escrows() TO authenticated;

-- ═══ 6. « À traiter » ════════════════════════════════════════════════════════════════════════════════════════════
-- home_pending_actions repris de 20270119200000, une branche quest_escrow_remainder ajoutée à la fin.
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

    -- Reste du séquestre en crédits d'une quête close, à distribuer ou rendre avant l'échéance, pour ses responsables
    -- (20270119230000). Ils décident sur la page de la quête.
    UNION ALL
    SELECT 'quest_escrow_remainder', 'QUEST', x.quest_id, x.quest_id, x.closed_at
    FROM quest_escrow_remainders x
    JOIN quests q ON q.id = x.quest_id
    CROSS JOIN me
    WHERE x.status = 'pending' AND q.status::text = 'COMPLETED' AND coalesce(q.escrow_credits, 0) > 0
      AND NOT coalesce(q.is_deleted, false) AND public.is_quest_admin(x.quest_id, me.uid)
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

-- ═══ 7. Textes des notifications (repli français, en phase avec src/i18n/fr.json) ═══════════════════════════════
-- Repris tel quel de 20270119200000 ; cinq clés ajoutées à la fin.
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
    ('questNeedMet', 'Besoin pourvu : « {{need}} »', '{{actor}} indique que ce besoin de « {{quest}} » est pourvu. Merci pour votre apport'),
    ('coinWithdrawalRequested', 'Retrait de Coins à décider', '{{name}} demande un retrait de Coins : à approuver ou refuser'),
    ('questEscrowRemainderOpen', 'Reste du séquestre de « {{quest}} »', '{{credits}} crédits restent au séquestre : distribuez-les aux contributeur·ices ou rendez-les avant le {{date}}. Sans choix, ils seront rendus aux financeurs.'),
    ('questEscrowRemainderReminder', 'Plus que 5 jours pour le séquestre de « {{quest}} »', '{{credits}} crédits restent au séquestre : sans choix avant le {{date}}, ils seront rendus aux financeurs.'),
    ('questEscrowRefunded', 'Crédits rendus', '« {{quest}} » : {{credits}} crédits vous sont rendus depuis le séquestre de la quête'),
    ('questEscrowCreditsDistributed', 'Crédits reçus', '« {{quest}} » : {{credits}} crédits vous sont versés depuis le séquestre de la quête')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
