-- Notifications de commentaires : un lien qui ouvre ce qui est commenté, et son nom dans le titre (retour de PA,
-- 2026-12-15 : « Nouveau commentaire » sur une actualité de quête n'ouvrait rien et ne disait pas où).
--
-- 1. notification_target_link envoyait un commentaire d'actualité de quête vers /quests/<id de l'actualité>, une
--    page qui n'existe pas, et un commentaire de proposition vers /notifications : ils ouvrent maintenant la quête
--    (onglet Actualités, onglet Explorer où vivent les propositions). Elle lit donc des tables : STABLE et SECURITY
--    DEFINER (elle ne renvoie qu'une adresse, jamais de contenu).
-- 2. notification_target_name : le nom de ce qui est commenté (quête, actualité, service, guilde, organisation,
--    cercle, formation, événement, proposition) ; rien pour une publication ou un profil.
-- 3. notify_comment (reprise de 20270113180000) écrit les clés commentOn / commentReplyOn avec ce nom quand il existe.
-- 4. notification_fr_text (reprise de 20270119330000) : deux clés ajoutées.
-- 5. Rattrapage : les notifications déjà envoyées pour un commentaire d'actualité ou de proposition reçoivent le
--    bon lien.
-- Annulation : supabase/rollbacks/20270119340000_comment_notification_targets.sql

CREATE OR REPLACE FUNCTION public.notification_target_link(p_type text, p_id text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN public.notification_uuid(p_id) IS NULL THEN '/notifications' ELSE CASE upper(coalesce(p_type, ''))
    WHEN 'QUEST' THEN '/quests/' || p_id
    WHEN 'QUEST_UPDATE' THEN coalesce((SELECT '/quests/' || u.quest_id::text || '?tab=updates' FROM quest_updates u
                                       WHERE u.id = public.notification_uuid(p_id)), '/notifications')
    WHEN 'QUEST_PROPOSAL' THEN coalesce((SELECT '/quests/' || p.quest_id::text || '?tab=explore' FROM quest_proposals p
                                         WHERE p.id = public.notification_uuid(p_id)), '/notifications')
    WHEN 'SERVICE' THEN '/services/' || p_id
    WHEN 'GUILD' THEN '/guilds/' || p_id
    WHEN 'POD' THEN '/pods/' || p_id
    WHEN 'COMPANY' THEN '/companies/' || p_id
    WHEN 'COURSE' THEN '/courses/' || p_id
    WHEN 'USER' THEN '/users/' || p_id
    WHEN 'GUILD_EVENT' THEN '/events/' || p_id
    WHEN 'EVENT' THEN '/events/' || p_id
    WHEN 'TERRITORY' THEN '/territories/' || p_id
    WHEN 'FEED_POST' THEN '/feed?post=' || p_id
    WHEN 'ACHIEVEMENT' THEN '/#parcours'
    ELSE '/notifications' END END
$$;
REVOKE ALL ON FUNCTION public.notification_target_link(text, text) FROM PUBLIC, anon, authenticated;

-- Le nom affiché à qui reçoit la notification : le responsable de ce qui est commenté ou l'auteur du commentaire
-- auquel on répond, qui le voient déjà.
CREATE OR REPLACE FUNCTION public.notification_target_name(p_type text, p_id text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT nullif(btrim(public.notification_snippet(CASE upper(coalesce(p_type, ''))
    WHEN 'QUEST' THEN (SELECT title FROM quests WHERE id = public.notification_uuid(p_id))
    WHEN 'QUEST_UPDATE' THEN (SELECT coalesce(nullif(btrim(u.title), ''), q.title) FROM quest_updates u
                              JOIN quests q ON q.id = u.quest_id WHERE u.id = public.notification_uuid(p_id))
    WHEN 'QUEST_PROPOSAL' THEN (SELECT title FROM quest_proposals WHERE id = public.notification_uuid(p_id))
    WHEN 'SERVICE' THEN (SELECT title FROM services WHERE id = public.notification_uuid(p_id))
    WHEN 'GUILD' THEN (SELECT name FROM guilds WHERE id = public.notification_uuid(p_id))
    WHEN 'COMPANY' THEN (SELECT name FROM companies WHERE id = public.notification_uuid(p_id))
    WHEN 'POD' THEN (SELECT name FROM pods WHERE id = public.notification_uuid(p_id))
    WHEN 'COURSE' THEN (SELECT title FROM courses WHERE id = public.notification_uuid(p_id))
    WHEN 'GUILD_EVENT' THEN (SELECT title FROM guild_events WHERE id = public.notification_uuid(p_id))
    WHEN 'EVENT' THEN (SELECT title FROM guild_events WHERE id = public.notification_uuid(p_id))
  END, 60, true)), '')
$$;
REVOKE ALL ON FUNCTION public.notification_target_name(text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_comment(p_comment_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  c comments%ROWTYPE;
  v_tid uuid;
  v_type text;
  v_actor text;
  v_snip text;
  v_link text;
  v_owner uuid;
  v_parent uuid;
  v_target text;
  v_n int := 0;
  r record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM comments WHERE id = p_comment_id AND coalesce(is_deleted, false) = false;
  IF NOT FOUND OR c.author_id IS DISTINCT FROM v_caller THEN
    RAISE EXCEPTION 'Not allowed to announce this comment' USING ERRCODE = '42501';
  END IF;
  IF c.created_at < now() - interval '15 minutes' THEN
    RAISE EXCEPTION 'Comment too old to announce' USING ERRCODE = '22023';
  END IF;

  v_type := upper(coalesce(c.target_type, ''));
  v_tid := public.notification_uuid(c.target_id);
  v_actor := public.notification_actor_name(v_caller);
  v_snip := public.notification_snippet(c.content, 60);
  v_link := public.notification_target_link(c.target_type, c.target_id);
  -- Ce qui est commenté, nommé dans le titre (« Commentaire sur « Atelier compost » ») ; sans nom (publication,
  -- profil), le titre d'avant.
  v_target := public.notification_target_name(c.target_type, c.target_id);

  -- Le responsable de ce qui est commenté.
  IF v_tid IS NOT NULL AND v_type = 'GUILD' THEN
    FOR r IN SELECT user_id FROM guild_members WHERE guild_id = v_tid AND upper(role::text) = 'ADMIN' LIMIT 10 LOOP
      IF public.notification_write(v_caller, r.user_id, 'COMMENT', CASE WHEN v_target IS NULL THEN 'commentGuild' ELSE 'commentOn' END,
           jsonb_build_object('actor', v_actor, 'snippet', v_snip, 'target', coalesce(v_target, '')), c.target_type, c.id::text, v_link,
           jsonb_build_object('targetType', c.target_type, 'targetId', c.target_id, 'commentId', c.id, 'sourceId', c.id)) THEN
        v_n := v_n + 1;
      END IF;
    END LOOP;
  ELSIF v_tid IS NOT NULL AND v_type = 'COMPANY' THEN
    FOR r IN SELECT user_id FROM company_members WHERE company_id = v_tid AND upper(role::text) IN ('ADMIN', 'OWNER') LIMIT 10 LOOP
      IF public.notification_write(v_caller, r.user_id, 'COMMENT', CASE WHEN v_target IS NULL THEN 'comment' ELSE 'commentOn' END,
           jsonb_build_object('actor', v_actor, 'snippet', v_snip, 'target', coalesce(v_target, '')), 'COMPANY', c.target_id, v_link,
           jsonb_build_object('targetType', c.target_type, 'targetId', c.target_id, 'commentId', c.id, 'sourceId', c.id)) THEN
        v_n := v_n + 1;
      END IF;
    END LOOP;
  ELSIF v_tid IS NOT NULL THEN
    v_owner := CASE v_type
      WHEN 'QUEST' THEN (SELECT created_by_user_id FROM quests WHERE id = v_tid)
      WHEN 'POD' THEN (SELECT user_id FROM pod_members WHERE pod_id = v_tid AND upper(role::text) = 'HOST' LIMIT 1)
      WHEN 'GUILD_EVENT' THEN (SELECT created_by_user_id FROM guild_events WHERE id = v_tid)
      WHEN 'EVENT' THEN (SELECT created_by_user_id FROM guild_events WHERE id = v_tid)
      WHEN 'SERVICE' THEN (SELECT provider_user_id FROM services WHERE id = v_tid)
      WHEN 'COURSE' THEN (SELECT owner_user_id FROM courses WHERE id = v_tid)
      WHEN 'FEED_POST' THEN (SELECT author_user_id FROM feed_posts WHERE id = v_tid)
      WHEN 'USER' THEN v_tid
      WHEN 'QUEST_UPDATE' THEN (SELECT author_id FROM quest_updates WHERE id = v_tid)
      WHEN 'ACHIEVEMENT' THEN (SELECT user_id FROM achievements WHERE id = v_tid)
      WHEN 'QUEST_PROPOSAL' THEN (SELECT public.notification_uuid(proposer_id) FROM quest_proposals WHERE id = v_tid AND upper(proposer_type) = 'USER')
    END;
    IF public.notification_write(v_caller, v_owner, 'COMMENT', CASE WHEN v_target IS NULL OR v_type = 'USER' THEN 'comment' ELSE 'commentOn' END,
         jsonb_build_object('actor', v_actor, 'snippet', v_snip, 'target', coalesce(v_target, '')), c.target_type, c.id::text, v_link,
         jsonb_build_object('targetType', c.target_type, 'targetId', c.target_id, 'commentId', c.id, 'sourceId', c.id)) THEN
      v_n := v_n + 1;
    END IF;
  END IF;

  -- L'auteur du commentaire auquel il répond (même fil).
  IF c.parent_id IS NOT NULL THEN
    SELECT author_id INTO v_parent FROM comments
      WHERE id = c.parent_id AND target_type = c.target_type AND target_id = c.target_id;
    IF public.notification_write(v_caller, v_parent, 'COMMENT_REPLY', CASE WHEN v_target IS NULL THEN 'commentReply' ELSE 'commentReplyOn' END,
         jsonb_build_object('actor', v_actor, 'snippet', v_snip, 'target', coalesce(v_target, '')), c.target_type, c.id::text, v_link,
         jsonb_build_object('commentId', c.id, 'sourceId', c.id)) THEN
      v_n := v_n + 1;
    END IF;
  END IF;

  v_n := v_n + public.notification_send_mentions(v_caller, v_actor, c.content, c.id, true, c.target_type, c.target_id, true);
  RETURN jsonb_build_object('inserted', v_n);
END $$;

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
    ('commentReplyOn', 'Réponse sur « {{target}} »', '{{actor}} a répondu à votre commentaire : « {{snippet}} »')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

-- Rattrapage des liens déjà envoyés (commentaires, réponses, mentions et votes qui gardent l'id du commentaire).
DO $$
DECLARE v_n int;
BEGIN
  UPDATE notifications n SET deep_link_url = public.notification_target_link(c.target_type, c.target_id)
  FROM comments c
  WHERE n.data ? 'commentId' AND public.notification_uuid(n.data->>'commentId') = c.id
    AND upper(c.target_type) IN ('QUEST_UPDATE', 'QUEST_PROPOSAL')
    AND n.deep_link_url IS DISTINCT FROM public.notification_target_link(c.target_type, c.target_id);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RAISE NOTICE 'Liens de commentaires corrigés : %', v_n;
END $$;
