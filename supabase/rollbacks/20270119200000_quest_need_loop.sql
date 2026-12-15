-- Retour en arrière de 20270119200000_quest_need_loop.sql (boucle du besoin).
-- Remet propose_need_contribution (20261127210000), decide_quest_proposal (20270119130000), home_pending_actions
-- (20270119160000) et notification_fr_text (20270119170000)
-- tels qu'ils étaient, puis retire ce que la migration a ajouté. Les réponses à plusieurs, les liens de visio des
-- besoins et les conversations de réponse sont perdus (les conversations elles-mêmes restent, sans leur rattachement) ;
-- les inscriptions au registre faites à l'acceptation restent. Les liens Jitsi écrits dans bookings.call_url restent.

-- Fonctions reprises
CREATE OR REPLACE FUNCTION public.propose_need_contribution(
  p_need_id uuid,
  p_title text,
  p_description text DEFAULT NULL,
  p_currency text DEFAULT 'CREDITS',
  p_requested_credits numeric DEFAULT 0,
  p_requested_fiat numeric DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_need record;
  v_quest record;
  v_guild_id uuid;
  v_name text;
  v_id uuid;
  v_recipients uuid[];
  v_relay boolean := false;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF coalesce(btrim(p_title), '') = '' OR length(p_title) > 160 THEN RAISE EXCEPTION 'Invalid title'; END IF;
  IF length(coalesce(p_description, '')) > 2000 THEN RAISE EXCEPTION 'Description too long'; END IF;
  IF p_currency NOT IN ('CREDITS', 'FIAT', 'BOTH') THEN RAISE EXCEPTION 'Invalid currency'; END IF;
  IF coalesce(p_requested_credits, 0) < 0 OR coalesce(p_requested_fiat, 0) < 0 THEN RAISE EXCEPTION 'Invalid amount'; END IF;

  SELECT * INTO v_need FROM quest_needs WHERE id = p_need_id;
  IF NOT FOUND OR upper(coalesce(v_need.status, 'OPEN')) NOT IN ('OPEN', 'ACTIVE', 'IN_PROGRESS') THEN
    RAISE EXCEPTION 'This need is no longer open';
  END IF;
  SELECT id, title, created_by_user_id, guild_id INTO v_quest FROM quests
   WHERE id = v_need.quest_id AND is_deleted = false AND coalesce(is_draft, false) = false;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quest not found'; END IF;
  -- Quête réservée : il faut d'abord y avoir accès (demande d'accès depuis sa fiche).
  IF NOT public.can_access_quest(v_quest.id) THEN RAISE EXCEPTION 'Quest not found'; END IF;
  v_guild_id := coalesce(v_quest.guild_id, (SELECT h.entity_id FROM quest_hosts h
                 WHERE h.quest_id = v_quest.id AND upper(h.entity_type::text) = 'GUILD' LIMIT 1));

  SELECT id INTO v_id FROM quest_proposals
   WHERE need_id = p_need_id AND proposer_id = v_uid::text AND proposer_type = 'USER' AND status = 'PENDING' LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE quest_proposals
       SET title = btrim(p_title), description = nullif(btrim(coalesce(p_description, '')), ''),
           requested_currency = p_currency,
           requested_credits = CASE WHEN p_currency <> 'FIAT' THEN coalesce(p_requested_credits, 0) ELSE 0 END,
           requested_fiat = CASE WHEN p_currency <> 'CREDITS' THEN coalesce(p_requested_fiat, 0) ELSE 0 END,
           updated_at = now()
     WHERE id = v_id;
    RETURN jsonb_build_object('proposal_id', v_id, 'notified', 0, 'relayed_to_platform', false, 'updated', true);
  END IF;

  INSERT INTO quest_proposals (quest_id, proposer_type, proposer_id, title, description, requested_currency,
                               requested_credits, requested_fiat, need_id, status)
  VALUES (v_quest.id, 'USER', v_uid::text, btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''), p_currency,
          CASE WHEN p_currency <> 'FIAT' THEN coalesce(p_requested_credits, 0) ELSE 0 END,
          CASE WHEN p_currency <> 'CREDITS' THEN coalesce(p_requested_fiat, 0) ELSE 0 END,
          p_need_id, 'PENDING')
  RETURNING id INTO v_id;

  SELECT array_agg(DISTINCT r.uid) INTO v_recipients
  FROM (
    SELECT v_need.created_by_user_id AS uid
    UNION SELECT v_quest.created_by_user_id
    UNION SELECT gm.user_id FROM guild_members gm WHERE gm.guild_id = v_guild_id AND upper(gm.role::text) = 'ADMIN'
  ) r
  JOIN profiles p ON p.user_id = r.uid
  WHERE r.uid IS NOT NULL AND r.uid <> v_uid AND coalesce(p.is_agent, false) = false;

  IF coalesce(array_length(v_recipients, 1), 0) = 0 THEN
    v_relay := true;
    SELECT array_agg(DISTINCT ur.user_id) INTO v_recipients FROM user_roles ur
     WHERE ur.role::text = 'admin' AND ur.user_id <> v_uid;
  END IF;

  SELECT name INTO v_name FROM profiles WHERE user_id = v_uid;
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT u, 'QUEST_PROPOSAL_SUBMITTED',
         CASE WHEN v_relay THEN 'Aide proposée sur une quête sans membre' ELSE 'Aide proposée pour un besoin' END,
         coalesce(v_name, 'Quelqu''un') || ' propose son aide pour « ' || v_need.title || ' » (' || v_quest.title || ')'
           || CASE WHEN v_relay THEN ' : personne n''est joignable sur cette quête, à relayer au lieu.' ELSE '.' END,
         'QUEST', v_quest.id, '/quests/' || v_quest.id::text
  FROM unnest(coalesce(v_recipients, ARRAY[]::uuid[])) u;

  RETURN jsonb_build_object('proposal_id', v_id, 'notified', coalesce(array_length(v_recipients, 1), 0),
                            'relayed_to_platform', v_relay, 'updated', false);
END;
$$;
REVOKE ALL ON FUNCTION public.propose_need_contribution(uuid, text, text, text, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.propose_need_contribution(uuid, text, text, text, numeric, numeric) TO authenticated;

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


-- Notifications et lectures
-- decide_quest_proposal de 20270119130000 : tous les crédits à l'autrice, sans répartition.
CREATE OR REPLACE FUNCTION public.decide_quest_proposal(p_proposal_id uuid, p_decision text, p_actor uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_server boolean := auth.uid() IS NULL AND coalesce(auth.role(), '') = 'service_role';
  v_actor uuid;
  p record;
  q record;
  v_guild uuid;
  v_credits integer := 0;
  v_euros numeric := 0;
  v_escrow integer;
BEGIN
  IF p_decision NOT IN ('accept', 'reject') THEN RAISE EXCEPTION 'Invalid decision' USING ERRCODE = '22023'; END IF;
  IF v_uid IS NULL AND NOT v_server THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;

  SELECT * INTO p FROM quest_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Proposal not found' USING ERRCODE = 'P0002'; END IF;
  -- La quête est verrouillée : son séquestre ne bouge pas entre la lecture et le débit.
  SELECT id, title, created_by_user_id, guild_id, coalesce(escrow_credits, 0) AS escrow_credits INTO q
  FROM quests WHERE id = p.quest_id FOR UPDATE;
  v_guild := coalesce(q.guild_id, (SELECT h.entity_id FROM quest_hosts h
                                   WHERE h.quest_id = q.id AND upper(h.entity_type::text) = 'GUILD' LIMIT 1));

  IF v_server THEN
    v_actor := p_actor;
  ELSE
    v_actor := v_uid;
    IF NOT (q.created_by_user_id = v_uid OR public.has_role(v_uid, 'admin')
            OR EXISTS (SELECT 1 FROM guild_members gm WHERE gm.guild_id = v_guild AND gm.user_id = v_uid
                       AND upper(gm.role::text) = 'ADMIN')) THEN
      RAISE EXCEPTION 'Only the quest owner or a guild admin can decide' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF p.status <> 'PENDING' THEN RAISE EXCEPTION 'Proposal already decided' USING ERRCODE = 'P0001'; END IF;

  IF p_decision = 'accept' AND NOT v_server AND p.proposer_type = 'USER' AND p.proposer_id = v_uid::text THEN
    RAISE EXCEPTION 'quest_proposal.self_accept' USING ERRCODE = '42501',
      DETAIL = 'Une proposition s''accepte par quelqu''un d''autre que son auteur';
  END IF;

  IF p_decision = 'accept' AND p.proposer_type = 'USER' AND p.proposer_id ~* '^[0-9a-f-]{36}$' THEN
    v_credits := greatest(coalesce(p.requested_credits, 0), 0);
    IF v_credits > q.escrow_credits THEN
      RAISE EXCEPTION 'quest_escrow.credits_insufficient' USING ERRCODE = '22023',
        DETAIL = format('Séquestre de la quête : %s crédits, demandés : %s', q.escrow_credits, v_credits);
    END IF;
  END IF;

  UPDATE quest_proposals SET status = CASE WHEN p_decision = 'accept' THEN 'ACCEPTED' ELSE 'REJECTED' END, updated_at = now()
  WHERE id = p.id;

  IF p.proposer_type = 'USER' AND p.proposer_id ~* '^[0-9a-f-]{36}$' THEN
    IF p_decision = 'accept' THEN
      v_euros := greatest(coalesce(p.requested_fiat, 0), 0);
      IF v_credits > 0 THEN
        PERFORM set_config('ctg.quest_escrow_rpc', 'on', true);
        UPDATE quests SET escrow_credits = escrow_credits - v_credits WHERE id = q.id
        RETURNING escrow_credits INTO v_escrow;
        PERFORM set_config('ctg.quest_escrow_rpc', '', true);
        INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
        VALUES (p.proposer_id::uuid, 'QUEST_REWARD', v_credits, 'QUEST_PROPOSAL_ACCEPTED', 'quest', q.id::text);
        UPDATE profiles SET credits_balance = coalesce(credits_balance, 0) + v_credits WHERE user_id = p.proposer_id::uuid;
      END IF;
      -- XP de la personne aidante (20, PROPOSAL_ACCEPTED), comme l'écran.
      IF v_actor IS NOT NULL THEN
        BEGIN
          PERFORM public.grant_user_xp(p.proposer_id::uuid, 'PROPOSAL_ACCEPTED', 20, NULL, NULL, 'Quest', q.id::text);
        EXCEPTION WHEN OTHERS THEN
          RAISE WARNING 'decide_quest_proposal: XP non attribuée (%)', SQLERRM;
        END;
      END IF;
    END IF;
    INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
    VALUES (p.proposer_id::uuid,
            CASE WHEN p_decision = 'accept' THEN 'QUEST_PROPOSAL_ACCEPTED' ELSE 'QUEST_PROPOSAL_REJECTED' END,
            CASE WHEN p_decision = 'accept' THEN 'Proposition acceptée' ELSE 'Proposition non retenue' END,
            '« ' || p.title || ' » (' || q.title || ') '
              || CASE WHEN p_decision = 'accept' THEN 'a été acceptée.' ELSE 'n''a pas été retenue cette fois-ci.' END
              || CASE WHEN v_credits > 0 THEN ' ' || v_credits || ' crédits vous ont été versés.' ELSE '' END
              || CASE WHEN v_euros > 0 THEN ' Les ' || v_euros || ' € demandés se règlent directement avec l''équipe.' ELSE '' END,
            'QUEST', q.id, '/quests/' || q.id::text);
  END IF;

  RETURN jsonb_build_object('proposal_id', p.id, 'status', CASE WHEN p_decision = 'accept' THEN 'ACCEPTED' ELSE 'REJECTED' END,
                            'credits_granted', v_credits, 'fiat_to_follow', v_euros,
                            'escrow_credits', coalesce(v_escrow, q.escrow_credits));
END;
$$;

DROP FUNCTION IF EXISTS public.notify_need_response(uuid);
DROP FUNCTION IF EXISTS public.notify_need_response_invitation(uuid);
DROP FUNCTION IF EXISTS public.notify_need_response_decided(uuid);
DROP FUNCTION IF EXISTS public.notify_need_call_scheduled(uuid);
DROP FUNCTION IF EXISTS public.notify_quest_need_met(uuid);
DROP FUNCTION IF EXISTS public.need_response_detail(uuid);
DROP FUNCTION IF EXISTS public.opportunity_quest_need(uuid);

-- Écritures
DROP FUNCTION IF EXISTS public.invite_need_coresponder(uuid, uuid);
DROP FUNCTION IF EXISTS public.answer_need_coresponder_invitation(uuid, boolean);
DROP FUNCTION IF EXISTS public.withdraw_need_coresponder(uuid);
DROP FUNCTION IF EXISTS public.set_need_response_shares(uuid, jsonb);
DROP FUNCTION IF EXISTS public.open_need_response_conversation(uuid);
DROP FUNCTION IF EXISTS public.schedule_need_discovery_call(uuid, timestamptz);
DROP FUNCTION IF EXISTS public.mark_need_contribution_delivered(uuid);
DROP FUNCTION IF EXISTS public.recognize_need_contribution(uuid);
DROP FUNCTION IF EXISTS public.mark_quest_need_met(uuid, uuid);

-- Déclencheurs
DROP TRIGGER IF EXISTS trg_bookings_zz_call_url ON public.bookings;
DROP FUNCTION IF EXISTS public.bookings_fill_call_url();
DROP TRIGGER IF EXISTS trg_quest_proposal_after_decision ON public.quest_proposals;
DROP FUNCTION IF EXISTS public.quest_proposal_after_decision();
DROP TRIGGER IF EXISTS trg_quest_proposal_accept_gate ON public.quest_proposals;
DROP FUNCTION IF EXISTS public.quest_proposal_accept_gate();
DROP TRIGGER IF EXISTS trg_guard_quest_proposal_writes ON public.quest_proposals;
DROP FUNCTION IF EXISTS public.guard_quest_proposal_writes();
DROP TRIGGER IF EXISTS trg_guard_quest_need_loop ON public.quest_needs;
DROP FUNCTION IF EXISTS public.guard_quest_need_loop();
DROP TRIGGER IF EXISTS trg_keep_conversation_quest_proposal ON public.conversations;
DROP FUNCTION IF EXISTS public.keep_conversation_quest_proposal();
DROP FUNCTION IF EXISTS public.need_response_register(uuid, uuid);
DROP FUNCTION IF EXISTS public.need_response_sync_conversation(uuid);

-- Conversation
DROP POLICY IF EXISTS "cp_insert_not_need_response" ON public.conversation_participants;
DROP POLICY IF EXISTS "cp_insert_anon_refused" ON public.conversation_participants;
DROP POLICY IF EXISTS "conv_insert_not_need_response" ON public.conversations;
DROP FUNCTION IF EXISTS public.is_need_response_conversation(uuid);
DROP INDEX IF EXISTS public.conversations_quest_proposal_idx;
ALTER TABLE public.conversations DROP COLUMN IF EXISTS quest_proposal_id;

-- Tables et règles
DROP POLICY IF EXISTS "Échange découverte : parties engagées" ON public.quest_need_calls;
DROP POLICY IF EXISTS "Co-répondants : parties de la réponse" ON public.quest_proposal_responders;
DROP TABLE IF EXISTS public.quest_need_calls;
DROP TABLE IF EXISTS public.quest_proposal_responders;
DROP FUNCTION IF EXISTS public.need_response_role(uuid, uuid);
DROP FUNCTION IF EXISTS public.need_response_engaged(uuid);
DROP FUNCTION IF EXISTS public.need_response_managers(uuid);
DROP FUNCTION IF EXISTS public.need_response_is_manager(uuid, uuid);
DROP FUNCTION IF EXISTS public.need_response_porteuse(uuid);
DROP FUNCTION IF EXISTS public.quest_proposal_decider(uuid, uuid);
DROP FUNCTION IF EXISTS public.jitsi_room_url();

-- Colonnes
ALTER TABLE public.quest_proposals
  DROP COLUMN IF EXISTS delivered_at, DROP COLUMN IF EXISTS delivered_by,
  DROP COLUMN IF EXISTS recognized_at, DROP COLUMN IF EXISTS recognized_by;
ALTER TABLE public.quest_needs DROP CONSTRAINT IF EXISTS quest_needs_response_channel_check;
ALTER TABLE public.quest_needs
  DROP COLUMN IF EXISTS requires_discovery_call, DROP COLUMN IF EXISTS response_channel,
  DROP COLUMN IF EXISTS response_room_id, DROP COLUMN IF EXISTS met_at, DROP COLUMN IF EXISTS met_by,
  DROP COLUMN IF EXISTS met_proposal_id;

NOTIFY pgrst, 'reload schema';
