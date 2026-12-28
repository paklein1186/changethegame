-- Rattacher un besoin (décision de PA du 28/12/2026) : « quelqu'un s'en occupe déjà ».
-- Les responsables d'une quête désignent qui prend en charge un besoin : une personne ou une guilde.
--   * Directement, sans demande : un membre de l'équipe de la quête (quest_member_level >= 4 : équipe ou lead) ou la
--     guilde de la quête. La personne est prévenue (needHandlerAssigned).
--   * Toute autre personne ou guilde reçoit une demande (needHandlerRequest, aux admins pour une guilde) et n'apparaît
--     « pris en charge par » qu'après avoir accepté. Tant qu'elle attend, seuls les responsables et la personne (ou les
--     admins de la guilde) voient la demande.
-- Un besoin a au plus un rattachement actif (en attente ou accepté) ; en désigner un autre remplace le précédent.
-- Écritures seulement par attach_need_handler, decide_need_handler et detach_need_handler (aucune règle d'écriture).
-- Une personne extérieure doit voir le contenu de la quête (quest_access_level = 'full') pour qu'on la sollicite.
-- Retour arrière : supabase/rollbacks/20270119580000_need_handlers.sql.

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.quest_need_handlers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  need_id uuid NOT NULL REFERENCES public.quest_needs(id) ON DELETE CASCADE,
  quest_id uuid NOT NULL REFERENCES public.quests(id) ON DELETE CASCADE,
  handler_type text NOT NULL CHECK (handler_type IN ('user', 'guild')),
  handler_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'accepted', 'declined')),
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
COMMENT ON TABLE public.quest_need_handlers IS
  'Qui prend en charge un besoin de quête (personne ou guilde) : accepté d''office pour l''équipe et la guilde de la quête, sur demande pour les autres. Écrit seulement par attach/decide/detach_need_handler.';
CREATE UNIQUE INDEX IF NOT EXISTS quest_need_handlers_active_uniq ON public.quest_need_handlers (need_id)
  WHERE status IN ('pending', 'accepted');
CREATE INDEX IF NOT EXISTS quest_need_handlers_quest_idx ON public.quest_need_handlers (quest_id);
CREATE INDEX IF NOT EXISTS quest_need_handlers_handler_idx ON public.quest_need_handlers (handler_type, handler_id) WHERE status = 'pending';

ALTER TABLE public.quest_need_handlers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quest_need_handlers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.quest_need_handlers TO anon, authenticated;
GRANT ALL ON public.quest_need_handlers TO service_role;

-- Accepté : lisible par qui voit le contenu de la quête. En attente ou décliné : les responsables et la personne
-- sollicitée (ou les admins de la guilde sollicitée).
DROP POLICY IF EXISTS "Need handlers: accepted with the quest" ON public.quest_need_handlers;
CREATE POLICY "Need handlers: accepted with the quest" ON public.quest_need_handlers FOR SELECT TO anon, authenticated
  USING (status = 'accepted' AND public.can_access_quest(quest_id));
DROP POLICY IF EXISTS "Need handlers: requests for managers and the asked" ON public.quest_need_handlers;
CREATE POLICY "Need handlers: requests for managers and the asked" ON public.quest_need_handlers FOR SELECT TO authenticated
  USING (public.is_quest_manager(quest_id, (SELECT auth.uid()))
      OR (handler_type = 'user' AND handler_id = (SELECT auth.uid()))
      OR (handler_type = 'guild' AND public.is_guild_admin(handler_id, (SELECT auth.uid()))));

CREATE OR REPLACE FUNCTION public.notification_fr_text(p_key text, p_params jsonb, OUT title text, OUT body text)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE kv record;
BEGIN
  SELECT v.ti, v.bo INTO title, body FROM (VALUES
    -- rattachement d'un besoin (20270119580000)
    ('needHandlerRequest', 'On vous propose un besoin', '{{actor}} vous propose de prendre en charge « {{need}} » dans « {{quest}} »'),
    ('needHandlerRequestGuild', 'Un besoin proposé à {{guild}}', '{{actor}} propose à {{guild}} de prendre en charge « {{need}} » dans « {{quest}} »'),
    ('needHandlerAssigned', 'Un besoin vous est confié', '{{actor}} vous a confié « {{need}} » dans « {{quest}} »'),
    ('needHandlerAccepted', 'Besoin pris en charge', '{{handler}} prend en charge « {{need}} » dans « {{quest}} »'),
    ('needHandlerDeclined', 'Besoin non pris en charge', '{{handler}} ne prend pas en charge « {{need}} » dans « {{quest}} »'),
    -- retours entre une reprise et son originale (20270119510000)
    ('questReturnReceived', 'Un retour sur votre quête', '« {{reprise}} » partage un retour sur « {{quest}} »'),
    ('questReturnAccepted', 'Votre retour est accepté', 'Les responsables de « {{quest}} » ont accepté votre retour'),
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
    ('guildLeftPaidPlan', 'Cotisation arrêtée', '{{person}} a quitté {{guild}} : la cotisation que vous payiez pour cette personne est arrêtée, sans nouveau prélèvement'),
    -- rappel de cotisation nommé (20270119440000)
    ('guildDuesReminder', 'Cotisation de {{guild}} à décider', '{{guild}} n''a pas encore de règle de cotisation. Choisissez : pas de cotisation, en euros ou en Coins. Sans cotisation, elle reste ouverte et participative ; ce rappel s''arrête dès votre choix.')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

-- Nom affiché d'un rattachement (personne ou guilde).
CREATE OR REPLACE FUNCTION public.need_handler_name(p_type text, p_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE p_type
    WHEN 'guild' THEN (SELECT g.name FROM guilds g WHERE g.id = p_id)
    ELSE (SELECT coalesce(nullif(btrim(p.name), ''), 'Quelqu''un') FROM profiles p WHERE p.user_id = p_id)
  END
$$;
REVOKE ALL ON FUNCTION public.need_handler_name(text, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.attach_need_handler(p_need_id uuid, p_handler_type text, p_handler_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_need record;
  v_quest record;
  v_quest_guild uuid;
  v_direct boolean;
  v_id uuid;
  v_params jsonb;
  v_link text;
  v_admin uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF p_handler_type NOT IN ('user', 'guild') OR p_handler_id IS NULL THEN
    RAISE EXCEPTION 'need_handler.invalid' USING ERRCODE = '22023';
  END IF;
  SELECT id, quest_id, title, status INTO v_need FROM quest_needs WHERE id = p_need_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'need_handler.need_not_found' USING ERRCODE = 'P0002'; END IF;
  IF upper(coalesce(v_need.status, 'OPEN')) = 'MET' THEN RAISE EXCEPTION 'need_handler.need_met' USING ERRCODE = '22023'; END IF;
  SELECT id, title, guild_id INTO v_quest FROM quests WHERE id = v_need.quest_id AND NOT coalesce(is_deleted, false);
  IF NOT FOUND THEN RAISE EXCEPTION 'need_handler.need_not_found' USING ERRCODE = 'P0002'; END IF;
  IF NOT public.is_quest_manager(v_quest.id, v_uid) OR NOT public.quest_accepts_writes(v_quest.id, v_uid) THEN
    RAISE EXCEPTION 'need_handler.not_allowed' USING ERRCODE = '42501';
  END IF;
  v_quest_guild := coalesce(v_quest.guild_id, (SELECT h.entity_id FROM quest_hosts h
                     WHERE h.quest_id = v_quest.id AND upper(h.entity_type::text) = 'GUILD' LIMIT 1));

  IF p_handler_type = 'user' THEN
    IF NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = p_handler_id) THEN
      RAISE EXCEPTION 'need_handler.not_found' USING ERRCODE = 'P0002';
    END IF;
    v_direct := public.quest_member_level(v_quest.id, p_handler_id) >= 4;
    IF NOT v_direct AND coalesce(public.quest_access_level(v_quest.id, p_handler_id), '') <> 'full' THEN
      RAISE EXCEPTION 'need_handler.cannot_see_quest' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM guilds WHERE id = p_handler_id AND NOT coalesce(is_deleted, false)) THEN
      RAISE EXCEPTION 'need_handler.not_found' USING ERRCODE = 'P0002';
    END IF;
    v_direct := p_handler_id = v_quest_guild;
  END IF;

  -- Un seul rattachement actif : le nouveau remplace l'ancien.
  DELETE FROM quest_need_handlers WHERE need_id = p_need_id AND status IN ('pending', 'accepted');
  INSERT INTO quest_need_handlers (need_id, quest_id, handler_type, handler_id, status, requested_by, decided_at, decided_by)
  VALUES (p_need_id, v_quest.id, p_handler_type, p_handler_id,
          CASE WHEN v_direct THEN 'accepted' ELSE 'pending' END, v_uid,
          CASE WHEN v_direct THEN now() END, CASE WHEN v_direct THEN v_uid END)
  RETURNING id INTO v_id;

  v_link := '/quests/' || v_quest.id || '#need-' || p_need_id;
  v_params := jsonb_build_object('actor', public.notification_actor_name(v_uid), 'need', left(v_need.title, 120),
                                 'quest', left(v_quest.title, 120), 'guild', public.need_handler_name('guild', p_handler_id));
  IF p_handler_type = 'user' THEN
    PERFORM public.notification_write(v_uid, p_handler_id, 'NEED_HANDLER_REQUEST',
      CASE WHEN v_direct THEN 'needHandlerAssigned' ELSE 'needHandlerRequest' END, v_params,
      'quest_need', p_need_id::text, v_link, jsonb_build_object('sourceId', v_id));
  ELSIF NOT v_direct THEN
    FOR v_admin IN SELECT DISTINCT gm.user_id FROM guild_members gm
                   WHERE gm.guild_id = p_handler_id AND gm.role = 'ADMIN'::guild_member_role LIMIT 20 LOOP
      PERFORM public.notification_write(v_uid, v_admin, 'NEED_HANDLER_REQUEST', 'needHandlerRequestGuild', v_params,
        'quest_need', p_need_id::text, v_link, jsonb_build_object('sourceId', v_id));
    END LOOP;
  END IF;
  RETURN jsonb_build_object('id', v_id, 'status', CASE WHEN v_direct THEN 'accepted' ELSE 'pending' END);
END $$;

CREATE OR REPLACE FUNCTION public.decide_need_handler(p_handler_row_id uuid, p_accept boolean)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row record;
  v_need record;
  v_quest_title text;
  v_status text := CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_row FROM quest_need_handlers WHERE id = p_handler_row_id FOR UPDATE;
  IF NOT FOUND OR v_row.status <> 'pending' THEN RAISE EXCEPTION 'need_handler.not_pending' USING ERRCODE = '22023'; END IF;
  IF NOT ((v_row.handler_type = 'user' AND v_row.handler_id = v_uid)
       OR (v_row.handler_type = 'guild' AND public.is_guild_admin(v_row.handler_id, v_uid))) THEN
    RAISE EXCEPTION 'need_handler.not_allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE quest_need_handlers SET status = v_status, decided_at = now(), decided_by = v_uid WHERE id = v_row.id;
  SELECT id, title INTO v_need FROM quest_needs WHERE id = v_row.need_id;
  SELECT title INTO v_quest_title FROM quests WHERE id = v_row.quest_id;
  PERFORM public.notification_write(v_uid, v_row.requested_by, 'NEED_HANDLER_DECIDED',
    CASE WHEN p_accept THEN 'needHandlerAccepted' ELSE 'needHandlerDeclined' END,
    jsonb_build_object('handler', public.need_handler_name(v_row.handler_type, v_row.handler_id),
                       'need', left(v_need.title, 120), 'quest', left(v_quest_title, 120)),
    'quest_need', v_row.need_id::text, '/quests/' || v_row.quest_id || '#need-' || v_row.need_id,
    jsonb_build_object('sourceId', v_row.id));
  RETURN v_status;
END $$;

-- Retirer un rattachement : les responsables de la quête, ou la personne (les admins de la guilde) qui le porte.
CREATE OR REPLACE FUNCTION public.detach_need_handler(p_need_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_row FROM quest_need_handlers WHERE need_id = p_need_id AND status IN ('pending', 'accepted');
  IF NOT FOUND THEN RETURN false; END IF;
  IF NOT ((public.is_quest_manager(v_row.quest_id, v_uid) AND public.quest_accepts_writes(v_row.quest_id, v_uid))
       OR (v_row.handler_type = 'user' AND v_row.handler_id = v_uid)
       OR (v_row.handler_type = 'guild' AND public.is_guild_admin(v_row.handler_id, v_uid))) THEN
    RAISE EXCEPTION 'need_handler.not_allowed' USING ERRCODE = '42501';
  END IF;
  DELETE FROM quest_need_handlers WHERE id = v_row.id;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.attach_need_handler(uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.decide_need_handler(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.detach_need_handler(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attach_need_handler(uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decide_need_handler(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.detach_need_handler(uuid) TO authenticated;
