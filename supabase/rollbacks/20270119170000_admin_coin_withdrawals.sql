-- Retour arrière de 20270119170000_admin_coin_withdrawals.sql : remet decide_coin_withdrawal,
-- complete_coin_withdrawal et fail_coin_withdrawal de 20270119140000 (sans notification), platform_pending_actions et
-- notification_fr_text de 20270119160000, et supprime admin_coin_withdrawals et coin_withdrawal_notify.
-- Les demandes et leurs statuts ne bougent pas ; les notifications déjà envoyées restent (leur texte est stocké).
-- L'écran Admin › Paiements › Retraits ne charge plus rien après ce retour : republier le site d'avant.

-- decide / complete / fail : versions de 20270119140000, sans notification.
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
  RETURN jsonb_build_object('id', p_withdrawal_id, 'status', 'completed');
END $$;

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
  RETURN jsonb_build_object('id', p_withdrawal_id, 'status', 'failed');
END $$;

REVOKE ALL ON FUNCTION public.complete_coin_withdrawal(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_coin_withdrawal(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_coin_withdrawal(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_coin_withdrawal(uuid, text) TO service_role;

DROP FUNCTION IF EXISTS public.coin_withdrawal_notify(uuid, uuid);
DROP FUNCTION IF EXISTS public.admin_coin_withdrawals(integer);

-- platform_pending_actions et notification_fr_text : versions de 20270119160000.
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
    ('territoryStewardInvitationDeclined', 'Invitation déclinée : {{territory}}', '{{actor}} a décliné votre invitation à rejoindre les stewards de {{territory}}')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
