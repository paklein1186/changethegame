-- Écran d'administration des retraits de Coins.
--
-- Depuis 20270119140000_coins_withdrawal_guard.sql, un retrait est une demande (request_coin_withdrawal) qu'un admin ou
-- un superadmin de la plateforme décide (decide_coin_withdrawal), puis que process-gameb-withdrawal verse. Aucun écran
-- n'appelait decide_coin_withdrawal : les demandes restaient en attente. Cette migration ajoute ce qu'il faut à l'écran
-- Admin › Paiements › Retraits (/admin/economy/payments?tab=withdrawals) :
--   1. admin_coin_withdrawals() : la liste des demandes pour les admins et superadmins (contrôle explicite, comme
--      platform_pending_actions). La règle de lecture de la table ne laisse passer que le rôle « admin », pas les
--      superadmins, et la table porte le compte Stripe Connect et l'identifiant du virement : la fonction n'en rend
--      aucun, seulement si le compte Connect de la personne est prêt.
--   2. La personne est prévenue de chaque étape (validé, refusé, versé, échec) : decide_coin_withdrawal,
--      complete_coin_withdrawal et fail_coin_withdrawal, reprises en entier de 20270119140000, écrivent par
--      notification_write (clés notif.coinWithdrawal*). Rien d'autre ne change dans ces trois fonctions.
--   3. « À traiter » de la plateforme : une sorte coin_withdrawal (demandes à décider, à verser ou au virement
--      incertain), sans montant ni identifiant Stripe ni e-mail. platform_pending_actions reprise en entier de
--      20270119160000, une branche ajoutée.
--   4. notification_fr_text reprise en entier de 20270119160000, quatre clés ajoutées à la fin.
-- Retour arrière : supabase/rollbacks/20270119170000_admin_coin_withdrawals.sql.

-- ─── 1. Liste des demandes pour les admins de la plateforme ───────────────────────────────────────────────────────
-- Les demandes ouvertes (à décider, à verser, virement incertain) d'abord, puis l'historique, le plus récent en tête.
-- Les euros sont ceux que la base a calculés à la demande (amount_fiat) ; current_rate est le taux de référence du
-- moment, pour les demandes antérieures à 20270119140000, dont le navigateur choisissait le montant en euros.
-- La note d'admin peut contenir le message d'erreur de Stripe : les identifiants Stripe (acct_…, tr_…) en sont masqués.
CREATE OR REPLACE FUNCTION public.admin_coin_withdrawals(p_limit integer DEFAULT 200)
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

-- ─── 2. Prévenir la personne (interne) ────────────────────────────────────────────────────────────────────────────
-- Une notification par étape (sourceId = demande:statut), écrite au nom de l'admin qui a décidé : sans admin
-- (décision depuis l'éditeur SQL) ou quand l'admin décide de sa propre demande, notification_write n'écrit rien.
-- Pas de préférence à consulter : c'est l'argent de la personne, comme un reçu.
CREATE OR REPLACE FUNCTION public.coin_withdrawal_notify(p_withdrawal_id uuid, p_sender uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  w coin_withdrawal_requests%ROWTYPE;
  v_key text;
BEGIN
  SELECT * INTO w FROM coin_withdrawal_requests WHERE id = p_withdrawal_id;
  IF NOT FOUND THEN RETURN false; END IF;
  v_key := CASE w.status
    WHEN 'approved' THEN 'coinWithdrawalApproved'
    WHEN 'rejected' THEN 'coinWithdrawalRejected'
    WHEN 'completed' THEN 'coinWithdrawalCompleted'
    WHEN 'failed' THEN 'coinWithdrawalFailed'
  END;
  IF v_key IS NULL THEN RETURN false; END IF;
  RETURN public.notification_write(
    coalesce(p_sender, w.reviewed_by_user_id), w.user_id, 'COIN_WITHDRAWAL', v_key,
    jsonb_build_object('coins', trim_scale(w.amount_tokens)::text,
                       'note', CASE WHEN w.status = 'rejected' THEN coalesce(left(btrim(w.admin_note), 300), '') ELSE '' END),
    'coin_withdrawal', w.id::text, '/work?tab=wallet',
    jsonb_build_object('sourceId', w.id::text || ':' || w.status));
END $$;
REVOKE ALL ON FUNCTION public.coin_withdrawal_notify(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ─── 3. Décision et versement : reprises de 20270119140000, plus la notification ──────────────────────────────────
-- Un admin ou superadmin connecté, ou le serveur / l'éditeur SQL (aucun compte). Seulement une demande
-- « pending » ; une demande antérieure à 20270119140000 (rien réservé) ne peut qu'être refusée.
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

CREATE OR REPLACE FUNCTION public.complete_coin_withdrawal(p_withdrawal_id uuid, p_transfer_id text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_transfer_id IS NULL OR p_transfer_id = '' THEN
    RAISE EXCEPTION 'coin_withdrawal.transfer_required' USING ERRCODE = '22023';
  END IF;
  UPDATE coin_withdrawal_requests
  SET status = 'completed', completed_at = now(), stripe_transfer_id = p_transfer_id, updated_at = now()
  WHERE id = p_withdrawal_id AND status = 'processing';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'coin_withdrawal.not_processing' USING ERRCODE = 'P0001';
  END IF;
  PERFORM public.coin_withdrawal_notify(p_withdrawal_id, NULL);
  RETURN jsonb_build_object('id', p_withdrawal_id, 'status', 'completed');
END $$;

-- Échec sûr (rien n'est parti chez Stripe) : « failed », et les Coins reviennent.
CREATE OR REPLACE FUNCTION public.fail_coin_withdrawal(p_withdrawal_id uuid, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE coin_withdrawal_requests
  SET status = 'failed', admin_note = coalesce(left(p_note, 1000), admin_note), updated_at = now()
  WHERE id = p_withdrawal_id AND status = 'processing';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'coin_withdrawal.not_processing' USING ERRCODE = 'P0001';
  END IF;
  PERFORM public.coin_withdrawal_release(p_withdrawal_id);
  PERFORM public.coin_withdrawal_notify(p_withdrawal_id, NULL);
  RETURN jsonb_build_object('id', p_withdrawal_id, 'status', 'failed');
END $$;

-- Toujours réservées au serveur, comme dans 20270119140000.
REVOKE ALL ON FUNCTION public.complete_coin_withdrawal(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_coin_withdrawal(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_coin_withdrawal(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_coin_withdrawal(uuid, text) TO service_role;

-- ─── 4. « À traiter » ─────────────────────────────────────────────────────────────────────────────────────────────
-- platform_pending_actions reprise de 20270119160000, une branche coin_withdrawal ajoutée avant les signalements.
CREATE OR REPLACE FUNCTION public.platform_pending_actions()
RETURNS TABLE (kind text, item_id uuid, entity_id uuid, title text, detail text, severity text,
  created_at timestamptz, link text, total integer)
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
  WITH items AS (
    SELECT 'claim'::text AS kind, c.id AS item_id, c.guild_id AS entity_id, g.name::text AS title,
      concat_ws(' — ', p.name, nullif(left(btrim(c.message), 160), ''))::text AS detail, NULL::text AS severity,
      c.created_at, ('/guilds/' || c.guild_id)::text AS link
    FROM guild_claim_requests c
    JOIN guilds g ON g.id = c.guild_id
    LEFT JOIN profiles p ON p.user_id = c.user_id
    WHERE c.status = 'pending'

    UNION ALL
    SELECT 'company_claim', cc.id, cc.company_id, co.name::text,
      concat_ws(' — ', p.name, nullif(left(btrim(cc.message), 160), ''))::text, NULL, cc.created_at,
      ('/companies/' || cc.company_id)::text
    FROM company_claim_requests cc
    JOIN companies co ON co.id = cc.company_id
    LEFT JOIN profiles p ON p.user_id = cc.user_id
    WHERE cc.status = 'pending'

    -- Demandes de stewardship d'un territoire qui n'a aucun steward (« pionnier ») : la plateforme décide
    -- (20270119160000). Celles d'un territoire qui en a vont dans l'« À traiter » de ses stewards.
    UNION ALL
    SELECT 'territory_steward', sr.id, sr.territory_id, t.name::text,
      concat_ws(' — ', p.name, nullif(left(btrim(sr.motivation), 160), ''))::text, NULL, sr.created_at,
      ('/territories/' || sr.territory_id)::text
    FROM stewardship_requests sr
    JOIN territories t ON t.id = sr.territory_id
    LEFT JOIN profiles p ON p.user_id = sr.requester_user_id
    WHERE sr.status = 'pending' AND sr.kind = 'request' AND NOT coalesce(t.is_deleted, false)
      AND NOT public.territory_has_steward(sr.territory_id)

    -- Retraits de Coins qui attendent la plateforme (20270119170000) : à décider (pending), à verser (approved) ou dont
    -- le virement n'a pas abouti (processing, à vérifier dans Stripe). Ni montant, ni identifiant Stripe, ni e-mail : le
    -- nom de la personne et le statut, que la page Admin › Paiements › Retraits montre aussi.
    UNION ALL
    SELECT 'coin_withdrawal', w.id, w.user_id, coalesce(nullif(btrim(p.name), ''), '—')::text, w.status::text, NULL,
      w.created_at, '/admin/economy/payments?tab=withdrawals'::text
    FROM coin_withdrawal_requests w
    LEFT JOIN profiles p ON p.user_id = w.user_id
    WHERE w.status IN ('pending', 'approved', 'processing')

    UNION ALL
    SELECT 'report', r.id,
      CASE WHEN r.target_id::text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN r.target_id::text::uuid END,
      coalesce(nullif(left(btrim(r.reason), 160), ''), lower(r.target_type)), lower(r.target_type), NULL, r.created_at,
      '/admin/content/reports'
    FROM reports r
    WHERE upper(r.status) = 'PENDING'

    UNION ALL
    SELECT 'excerpt_report', er.id, er.excerpt_id, coalesce(nullif(left(btrim(e.excerpt_text), 160), ''), er.reason),
      concat_ws(' — ', er.reason, nullif(left(btrim(er.custom_reason), 120), '')), NULL, er.created_at,
      '/admin/content/excerpt-reports'
    FROM starred_excerpt_reports er
    LEFT JOIN starred_excerpts e ON e.id = er.excerpt_id
    WHERE er.status = 'PENDING'

    UNION ALL
    SELECT 'distribution_concern', d.id, d.quest_id, coalesce(q.title, '—')::text, left(btrim(d.reason), 160), d.severity,
      d.created_at, '/admin/economy/distribution-concerns'
    FROM distribution_unfairness_reports d
    LEFT JOIN quests q ON q.id = d.quest_id
    WHERE v_super AND d.status IN ('open', 'reviewing')

    UNION ALL
    SELECT 'idea', f.id, NULL, left(btrim(f.original_text), 160), NULL, NULL, f.created_at, '/admin/content/feature-suggestions'
    FROM feature_suggestions f
    WHERE f.status = 'NEW'

    UNION ALL
    SELECT 'payment_failed', g.id, g.id, g.name::text, x.n::text, NULL, x.since, ('/guilds/' || g.id)::text
    FROM (
      SELECT y.guild_id, count(*)::int AS n, min(y.at) AS since FROM (
        SELECT pl.guild_id, pl.updated_at AS at FROM user_guild_plans pl WHERE pl.status = 'past_due'
        UNION ALL
        SELECT o.guild_id, o.created_at FROM guild_seat_orders o WHERE o.status = 'past_due'
      ) y GROUP BY y.guild_id
    ) x
    JOIN guilds g ON g.id = x.guild_id

    UNION ALL
    SELECT 'new_user', p.user_id, p.user_id, coalesce(nullif(btrim(p.name), ''), '—')::text, NULL, NULL, p.created_at,
      '/admin/community/users'
    FROM profiles p
    LEFT JOIN auth.users u ON u.id = p.user_id
    WHERE p.created_at >= now() - interval '7 days'
      AND coalesce(u.email, '') NOT LIKE 'demo+%@changethegame.xyz'
  ),
  ranked AS (
    SELECT i.*, row_number() OVER (PARTITION BY i.kind ORDER BY i.created_at DESC) AS rn,
      count(*) OVER (PARTITION BY i.kind)::int AS total
    FROM items i
  )
  SELECT r.kind, r.item_id, r.entity_id, r.title, r.detail, r.severity, r.created_at, r.link, r.total
  FROM ranked r
  WHERE r.rn <= 5
  ORDER BY r.kind, r.created_at DESC;
END $$;

REVOKE ALL ON FUNCTION public.platform_pending_actions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_pending_actions() TO authenticated;

-- ─── 5. Textes des notifications (repli français, en phase avec src/i18n/fr.json) ─────────────────────────────────
-- Repris tel quel de 20270119160000 ; quatre clés ajoutées à la fin.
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
    ('coinWithdrawalFailed', 'Retrait non versé', 'Le virement de votre retrait de {{coins}} Coins n''a pas pu partir : les Coins sont revenus sur votre solde')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
