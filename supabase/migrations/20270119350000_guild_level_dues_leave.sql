-- Adhérent = cotisation payée dans une guilde à cotisation ; quitter une guilde fait tout perdre (décisions de PA,
-- 2026-12-15, lot 5 de l'audit d'appartenance, points 2 et 3).
--
-- Point 3. guild_member_level donnait le niveau 2 (adhérent) à toute personne inscrite quand enable_membership était
-- faux, y compris dans une guilde qui cotise en euros (euro_membership_enabled), et à toute ligne active de
-- user_guild_memberships, payée ou non. Une guilde à cotisation (euros ou Coins, guildDuesMode) ne fait plus adhérent
-- que sur cotisation en ordre (guild_dues_in_order : formule active, ou paiement enregistré) ; un inscrit qui n'a pas
-- payé y est observateur (niveau 1), inscrits actuels compris. Une guilde sans cotisation ne change pas : toute
-- personne inscrite y est adhérente.
--
-- Point 2. Quitter une guilde n'effaçait que l'inscription : la formule et les badges continuaient de donner un
-- niveau. leave_guild fait maintenant tout perdre, tout de suite, formule en cours comprise (sans remboursement) :
-- inscription, formules et résumé arrêtés, badges de la guilde retirés, siège rendu à l'entité qui le paie,
-- appartenances à une entité dans la guilde terminées. Un abonnement Stripe que la personne (ou quelqu'un pour elle)
-- paie encore pour cette guilde doit d'abord être arrêté chez Stripe : leave_guild le refuse
-- (subscription_running) et l'écran passe par la fonction guild-leave, qui l'arrête puis appelle leave_guild_server.
-- Le référent d'une entité transmet d'abord son rôle (is_referent), comme pour un siège. Suivre la guilde (follows)
-- reste : c'est recevoir ses nouvelles, sans droit (niveau 1).
-- Se retirer soi-même de guild_members passe désormais par ces fonctions (guard_guild_member_self_delete) ; un admin
-- qui retire quelqu'un d'autre ne change pas.
-- Annulation : supabase/rollbacks/20270119350000_guild_level_dues_leave.sql

-- ---------------------------------------------------------------------------
-- 1. Le niveau
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guild_member_level(_guild_id uuid, _user_id uuid)
RETURNS smallint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_level int := 0; v_has_dues boolean; v_dues boolean;
BEGIN
  IF _guild_id IS NULL OR _user_id IS NULL THEN RETURN 0; END IF;
  -- Guilde à cotisation : en euros ou en Coins (guildDuesMode).
  SELECT coalesce(g.enable_membership, false) OR coalesce(g.euro_membership_enabled, false) INTO v_has_dues
  FROM guilds g WHERE g.id = _guild_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  IF public.is_guild_admin(_guild_id, _user_id)
     OR EXISTS (SELECT 1 FROM guilds g WHERE g.id = _guild_id AND g.created_by_user_id = _user_id) THEN
    RETURN 5;
  END IF;
  v_dues := public.guild_dues_in_order(_guild_id, _user_id);
  SELECT greatest(v_level, coalesce(max(least(er.level, 3)), 0)) INTO v_level
  FROM entity_member_roles emr JOIN entity_roles er ON er.id = emr.entity_role_id
  WHERE emr.user_id = _user_id AND er.entity_type = 'guild' AND er.entity_id = _guild_id
    AND emr.scope_type IS NULL AND (emr.expires_at IS NULL OR emr.expires_at > now())
    AND (NOT er.requires_dues OR v_dues);
  SELECT greatest(v_level, coalesce(max(least(coalesce(p.level, 2), 3)), 0)) INTO v_level
  FROM user_guild_plans up
  LEFT JOIN guild_membership_plans p ON p.guild_id = up.guild_id AND p.code = up.plan_code
  WHERE up.guild_id = _guild_id AND up.user_id = _user_id
    AND public.guild_plan_is_active(up.status, coalesce(up.current_period_end, up.membership_expires_at));
  IF v_level >= 2 THEN RETURN v_level; END IF;
  -- Cotisation en ordre (formule active, ou paiement Coins enregistré dans le résumé) : adhérent.
  IF v_dues THEN RETURN 2; END IF;
  -- Guilde sans cotisation : toute personne inscrite est adhérente (décision de PA, 2026-12-15).
  IF NOT v_has_dues AND EXISTS (SELECT 1 FROM guild_members gm WHERE gm.guild_id = _guild_id AND gm.user_id = _user_id) THEN
    RETURN 2;
  END IF;
  IF v_level >= 1
     OR EXISTS (SELECT 1 FROM guild_members gm WHERE gm.guild_id = _guild_id AND gm.user_id = _user_id)
     OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = _user_id AND upper(f.target_type) = 'GUILD' AND f.target_id = _guild_id::text)
     OR EXISTS (SELECT 1 FROM user_guild_memberships m WHERE m.guild_id = _guild_id AND m.user_id = _user_id) THEN
    RETURN 1;
  END IF;
  RETURN 0;
END $$;
REVOKE EXECUTE ON FUNCTION public.guild_member_level(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guild_member_level(uuid, uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Quitter une guilde
-- ---------------------------------------------------------------------------
-- Les abonnements Stripe qui prélèveraient encore pour la personne dans cette guilde : les siens ou ceux qu'on paie
-- pour elle, actifs, sans arrêt déjà prévu, hors sièges payés par une entité (la commande appartient à l'entité).
CREATE OR REPLACE FUNCTION public.guild_leave_subscriptions(p_guild uuid, p_user uuid)
RETURNS TABLE (stripe_subscription_id text, payer_user_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT x.sub, x.payer FROM (
    SELECT up.stripe_subscription_id AS sub, up.payer_user_id AS payer, up.status, up.cancel_at_period_end,
           coalesce(up.current_period_end, up.membership_expires_at) AS ends
    FROM user_guild_plans up WHERE up.guild_id = p_guild AND up.user_id = p_user
    UNION ALL
    SELECT m.stripe_subscription_id, m.payer_user_id, m.status, m.cancel_at_period_end, coalesce(m.current_period_end, m.membership_expires_at)
    FROM user_guild_memberships m WHERE m.guild_id = p_guild AND m.user_id = p_user
  ) x
  WHERE x.sub LIKE 'sub\_%' AND NOT coalesce(x.cancel_at_period_end, false)
    AND public.guild_plan_is_active(x.status, x.ends)
    AND NOT EXISTS (SELECT 1 FROM guild_membership_codes c WHERE c.stripe_subscription_id = x.sub)
    AND NOT EXISTS (SELECT 1 FROM guild_seat_orders o WHERE o.stripe_subscription_id = x.sub)
$$;
REVOKE ALL ON FUNCTION public.guild_leave_subscriptions(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guild_leave_subscriptions(uuid, uuid) TO service_role;

-- Ce que quitter retire, dans une seule transaction. Interne : appelée par leave_guild et leave_guild_server.
CREATE OR REPLACE FUNCTION public.guild_leave_apply(p_guild uuid, p_user uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_n int;
  v_counts jsonb := '{}'::jsonb;
  v_guild text;
  v_person text;
  r record;
BEGIN
  IF EXISTS (SELECT 1 FROM guild_affiliations a WHERE a.guild_id = p_guild AND a.user_id = p_user
             AND a.role = 'referent' AND a.status = 'validated') THEN
    RAISE EXCEPTION 'is_referent' USING ERRCODE = '22023',
      HINT = 'Transmettez d''abord votre rôle de référent de structure dans cette guilde';
  END IF;
  SELECT name INTO v_guild FROM guilds WHERE id = p_guild;
  SELECT name INTO v_person FROM profiles WHERE user_id = p_user LIMIT 1;

  -- Payeurs à prévenir : quelqu'un d'autre payait une formule encore active pour la personne.
  FOR r IN
    SELECT DISTINCT up.payer_user_id AS payer FROM user_guild_plans up
    WHERE up.guild_id = p_guild AND up.user_id = p_user AND up.payer_user_id IS NOT NULL AND up.payer_user_id <> p_user
      AND public.guild_plan_is_active(up.status, coalesce(up.current_period_end, up.membership_expires_at))
      AND NOT EXISTS (SELECT 1 FROM guild_membership_codes c WHERE c.stripe_subscription_id = up.stripe_subscription_id)
  LOOP
    PERFORM public.notification_write(p_user, r.payer, 'GUILD_MEMBERSHIP_LEFT', 'guildLeftPaidPlan',
      jsonb_build_object('person', coalesce(v_person, ''), 'guild', coalesce(v_guild, '')),
      'GUILD', p_guild::text, '/guilds/' || p_guild::text, jsonb_build_object('sourceId', p_guild::text || ':' || p_user::text));
  END LOOP;

  -- Siège occupé : rendu à l'entité qui le paie (comme take_back_seat par l'occupant), avec sa trace.
  INSERT INTO guild_seat_events (guild_id, seat_id, entity_type, entity_id, action, user_id, actor_user_id, reason)
  SELECT c.guild_id, c.id, c.payer_entity_type, c.payer_entity_id, 'given_back', p_user, p_user, 'Guilde quittée'
  FROM guild_membership_codes c WHERE c.guild_id = p_guild AND c.redeemed_by_user_id = p_user AND c.revoked_at IS NULL;
  UPDATE guild_membership_codes SET code = public.new_membership_code(), redeemed_by_user_id = NULL, redeemed_at = NULL,
    occupant_entity_type = NULL, occupant_entity_id = NULL
  WHERE guild_id = p_guild AND redeemed_by_user_id = p_user AND revoked_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN v_counts := v_counts || jsonb_build_object('seats', v_n); END IF;

  -- Formules : arrêtées maintenant, sans renouvellement ; le résumé suit (et les lignes Coins sans formule).
  UPDATE user_guild_plans SET status = 'canceled', cancel_at_period_end = true,
    current_period_end = least(coalesce(current_period_end, now()), now()),
    membership_expires_at = least(coalesce(membership_expires_at, now()), now())
  WHERE guild_id = p_guild AND user_id = p_user AND status <> 'canceled';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN v_counts := v_counts || jsonb_build_object('plans', v_n); END IF;
  UPDATE user_guild_memberships SET status = 'canceled', cancel_at_period_end = true,
    current_period_end = least(coalesce(current_period_end, now()), now()),
    membership_expires_at = least(coalesce(membership_expires_at, now()), now())
  WHERE guild_id = p_guild AND user_id = p_user AND status <> 'canceled';

  -- Badges de la guilde (pas ceux d'une salle ou d'un autre périmètre).
  DELETE FROM entity_member_roles emr USING entity_roles er
  WHERE er.id = emr.entity_role_id AND er.entity_type = 'guild' AND er.entity_id = p_guild AND emr.user_id = p_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN v_counts := v_counts || jsonb_build_object('badges', v_n); END IF;

  -- Appartenances à une entité dans la guilde : terminées ; demandes en attente : retirées.
  UPDATE guild_affiliations SET ends_at = now()
  WHERE guild_id = p_guild AND user_id = p_user AND role = 'membre' AND status = 'validated' AND (ends_at IS NULL OR ends_at > now());
  DELETE FROM guild_affiliations WHERE guild_id = p_guild AND user_id = p_user AND status = 'pending';

  -- L'inscription.
  PERFORM set_config('ctg.guild_leave', 'on', true);
  DELETE FROM guild_members WHERE guild_id = p_guild AND user_id = p_user;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM set_config('ctg.guild_leave', 'off', true);
  RETURN v_counts || jsonb_build_object('status', 'left', 'member', v_n);
END $$;
REVOKE ALL ON FUNCTION public.guild_leave_apply(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Depuis un compte : la personne elle-même ; refusé tant qu'un abonnement Stripe prélèverait encore.
CREATE OR REPLACE FUNCTION public.leave_guild(p_guild_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.guild_leave_subscriptions(p_guild_id, v_uid)) THEN
    RAISE EXCEPTION 'subscription_running' USING ERRCODE = '22023',
      HINT = 'La cotisation en euros est arrêtée par la fonction guild-leave avant de quitter';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('guild_leave:' || p_guild_id::text || ':' || v_uid::text, 0));
  RETURN public.guild_leave_apply(p_guild_id, v_uid);
END $$;
REVOKE ALL ON FUNCTION public.leave_guild(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_guild(uuid) TO authenticated;

-- Depuis guild-leave (clé de service), une fois les abonnements arrêtés chez Stripe.
CREATE OR REPLACE FUNCTION public.leave_guild_server(p_guild_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL OR coalesce(auth.role(), '') IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'Réservé au serveur' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('guild_leave:' || p_guild_id::text || ':' || p_user_id::text, 0));
  RETURN public.guild_leave_apply(p_guild_id, p_user_id);
END $$;
REVOKE ALL ON FUNCTION public.leave_guild_server(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.leave_guild_server(uuid, uuid) TO service_role;

-- Se retirer soi-même passe par leave_guild : un DELETE direct gardait formule, badges et siège.
CREATE OR REPLACE FUNCTION public.guard_guild_member_self_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND OLD.user_id = auth.uid()
     AND coalesce(current_setting('ctg.guild_leave', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Quitter une guilde passe par leave_guild' USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS trg_guard_guild_member_self_delete ON public.guild_members;
CREATE TRIGGER trg_guard_guild_member_self_delete BEFORE DELETE ON public.guild_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_guild_member_self_delete();

-- ---------------------------------------------------------------------------
-- 3. Texte de la notification au payeur (notification_fr_text repris en entier de 20270119340000, une clé ajoutée)
-- ---------------------------------------------------------------------------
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
    ('questEscrowCreditsDistributed', 'Crédits reçus', '« {{quest}} » : {{credits}} crédits vous sont versés depuis le séquestre de la quête'),
    -- co-hôtes d'une quête (20270119330000)
    ('questCohostRequested', 'Co-organiser « {{quest}} » ?', '{{actor}} propose à {{entity}} de co-organiser la quête « {{quest}} » : à accepter ou refuser'),
    ('questCohostAccepted', 'Co-organisation acceptée', '{{entity}} co-organise maintenant la quête « {{quest}} »'),
    ('questCohostDeclined', 'Co-organisation refusée', '{{entity}} ne co-organise pas la quête « {{quest}} »'),
    -- commentaires : ce qui est commenté, dans le titre (20270119340000)
    ('commentOn', 'Commentaire sur « {{target}} »', '{{actor}} a commenté : « {{snippet}} »'),
    ('commentReplyOn', 'Réponse sur « {{target}} »', '{{actor}} a répondu à votre commentaire : « {{snippet}} »'),
    -- quitter une guilde (20270119350000)
    ('guildLeftPaidPlan', 'Cotisation arrêtée', '{{person}} a quitté {{guild}} : la cotisation que vous payiez pour cette personne est arrêtée, sans nouveau prélèvement')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

-- Combien d'inscrits d'une guilde à cotisation passent observateurs (lecture, pour la vérification).
DO $$
DECLARE v_n int;
BEGIN
  SELECT count(*) INTO v_n FROM guild_members gm JOIN guilds g ON g.id = gm.guild_id
  WHERE (coalesce(g.enable_membership, false) OR coalesce(g.euro_membership_enabled, false))
    AND NOT public.is_guild_admin(gm.guild_id, gm.user_id) AND g.created_by_user_id IS DISTINCT FROM gm.user_id
    AND public.guild_member_level(gm.guild_id, gm.user_id) < 2;
  RAISE NOTICE 'Inscrits sans cotisation dans une guilde à cotisation, désormais observateurs : %', v_n;
END $$;
