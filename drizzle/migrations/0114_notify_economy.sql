-- Notifications d'économie et de contrats des quêtes : preuve exacte au lieu du lien générique.
--
-- Quatrième lot thématique après la barrière send_notifications (décision de PA du 2026-12-11).
-- Jusqu'ici, un simple membre d'une quête pouvait annoncer à toute l'équipe un versement, un
-- financement, une sortie ou une demande de signature qui n'existe pas, avec le texte de son choix.
-- Désormais une notification d'argent n'annonce qu'un mouvement réellement enregistré : la base relit
-- la ligne écrite, vérifie l'appelant, prend les montants dans ses propres lignes et écrit le texte.
-- Aucune de ces fonctions ne crée ni ne modifie de mouvement (règle « Contribution tokens »).
--   - notify_contribution_logged(contribution) : une contribution de moins de 15 minutes au nom
--     d'une autre personne, annoncée par un responsable de la quête ;
--   - notify_quest_funded(financement) : le financement de l'appelant (moins de 15 minutes) ET la
--     dépense de crédits correspondante ; prévient la personne qui a créé la quête ;
--   - notify_quest_distribution(distribution) : une distribution de moins de 15 minutes, annoncée
--     par n'importe quel responsable de la quête (décision de PA du 2026-12-11) ; chaque bénéficiaire
--     n'est prévenu que des montants réellement inscrits à son nom (coin_transactions /
--     ctg_transactions), jamais du tableau saisi par l'écran, et une seule fois même si plusieurs
--     responsables l'annoncent ;
--   - notify_contributor_exit(sortie) : la sortie que l'appelant vient d'ouvrir (pour lui-même, ou
--     pour un autre s'il est responsable) ;
--   - notify_contract_signatories(contrat) : un responsable, sur un contrat en attente de signatures ;
--     les signataires inscrits, une fois par contrat ;
--   - notify_contract_declined(contrat) : un signataire qui vient de refuser ; prévient qui a créé la
--     quête et qui a rédigé le contrat ;
--   - notify_amendment_proposed(avenant) : l'avenant que l'appelant vient de proposer ; les autres
--     signataires, une fois par avenant.
-- value_pie_ready, milestone_completed, campaign_threshold et campaign_auto_dispatch n'ont pas de
-- RPC : aucun écran en service ne les envoie (code mort retiré), et un déclenchement de campagne ou
-- un jalon relève d'une fonction serveur, qui écrira par notification_write.
-- Ces onze types sortent de notification_client_types(), et une contribution ne relie plus deux
-- personnes dans notification_link_ok. Textes : clés notif.* (repli français ci-dessous).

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
    ('amendmentProposed', 'Avenant n° {{number}} proposé', 'Un nouvel avenant est proposé au contrat de « {{quest}} »')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

-- Un montant lisible : « 12 Coins + 3 $CTG ».
CREATE OR REPLACE FUNCTION public.notification_amount(p_coins numeric, p_ctg numeric)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT concat_ws(' + ',
    CASE WHEN coalesce(p_coins, 0) > 0 THEN trim_scale(p_coins)::text || ' Coins' END,
    CASE WHEN coalesce(p_ctg, 0) > 0 THEN trim_scale(p_ctg)::text || ' $CTG' END)
$$;

-- Une contribution enregistrée au nom d'une autre personne, annoncée par un responsable de la quête.
CREATE OR REPLACE FUNCTION public.notify_contribution_logged(p_log_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  l record;
  v_quest text;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO l FROM contribution_logs WHERE id = p_log_id;
  IF NOT FOUND OR l.quest_id IS NULL
     OR NOT coalesce(public.notification_entity_admin('QUEST', l.quest_id, v_caller), false) THEN
    RAISE EXCEPTION 'Not allowed to announce this contribution' USING ERRCODE = '42501';
  END IF;
  IF l.created_at < now() - interval '15 minutes' THEN
    RAISE EXCEPTION 'Contribution too old to announce' USING ERRCODE = '22023';
  END IF;
  IF l.user_id = v_caller THEN RETURN jsonb_build_object('inserted', 0); END IF;
  v_quest := public.notification_entity_label('QUEST', l.quest_id);
  RETURN jsonb_build_object('inserted', CASE WHEN public.notification_write(v_caller, l.user_id, 'CONTRIBUTION_LOGGED', 'contributionLogged',
    jsonb_build_object('amount', trim_scale(coalesce(l.weighted_units, 0))::text, 'unit', 'WU', 'quest', v_quest,
      'entity', coalesce(nullif(public.notification_entity_label('GUILD', l.guild_id), ''), v_quest)),
    'QUEST', l.quest_id::text, '/work?tab=contributions', jsonb_build_object('sourceId', l.id)) THEN 1 ELSE 0 END);
END $$;

-- Un financement en crédits que l'appelant vient de payer.
CREATE OR REPLACE FUNCTION public.notify_quest_funded(p_funding_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  f record;
  v_owner uuid;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO f FROM quest_funding WHERE id = p_funding_id AND funder_user_id = v_caller
    AND upper(type) = 'CREDITS' AND upper(status) = 'PAID' AND refunded_at IS NULL
    AND created_at > now() - interval '15 minutes';
  -- La dépense de crédits correspondante, inscrite par spend_user_credits.
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM credit_transactions WHERE user_id = v_caller AND source = 'QUEST_FUNDING'
       AND related_entity_id = f.quest_id::text AND amount = -f.amount AND created_at > now() - interval '15 minutes') THEN
    RAISE EXCEPTION 'No paid funding to announce' USING ERRCODE = '42501';
  END IF;
  SELECT created_by_user_id INTO v_owner FROM quests WHERE id = f.quest_id;
  IF v_owner IS NULL OR v_owner = v_caller THEN RETURN jsonb_build_object('inserted', 0); END IF;
  RETURN jsonb_build_object('inserted', CASE WHEN public.notification_write(v_caller, v_owner, 'QUEST_FUNDED_CREDITS', 'questFundedCredits',
    jsonb_build_object('actor', public.notification_actor_name(v_caller), 'amount', trim_scale(f.amount)::text,
      'quest', public.notification_entity_label('QUEST', f.quest_id)),
    'QUEST', f.quest_id::text, '/quests/' || f.quest_id, jsonb_build_object('sourceId', f.id)) THEN 1 ELSE 0 END);
END $$;

-- Une distribution récente, annoncée par un responsable de la quête (n'importe lequel : décision de PA
-- du 2026-12-11) : chaque bénéficiaire n'est prévenu que de ce qui est réellement inscrit à son nom,
-- une seule fois quel que soit le responsable qui annonce.
CREATE OR REPLACE FUNCTION public.notify_quest_distribution(p_distribution_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  d record;
  v_quest text;
  v_coins numeric;
  v_ctg numeric;
  v_n int := 0;
  r record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO d FROM quest_distributions WHERE id = p_distribution_id;
  IF NOT FOUND OR NOT coalesce(public.notification_entity_admin('QUEST', d.quest_id, v_caller), false) THEN
    RAISE EXCEPTION 'Not allowed to announce this distribution' USING ERRCODE = '42501';
  END IF;
  IF d.distributed_at < now() - interval '15 minutes' THEN
    RAISE EXCEPTION 'Distribution too old to announce' USING ERRCODE = '22023';
  END IF;
  v_quest := public.notification_entity_label('QUEST', d.quest_id);
  FOR r IN
    SELECT DISTINCT public.notification_uuid(x->>'user_id') AS user_id
    FROM jsonb_array_elements(coalesce(d.recipient_snapshot->'recipients', '[]'::jsonb)) x
  LOOP
    CONTINUE WHEN r.user_id IS NULL OR EXISTS (SELECT 1 FROM notifications WHERE user_id = r.user_id
      AND type = 'quest_distribution' AND data->>'sourceId' = d.id::text);
    SELECT coalesce(sum(amount), 0) INTO v_coins FROM coin_transactions
      WHERE user_id = r.user_id AND source = 'quest_distribution:' || d.id AND amount > 0;
    SELECT coalesce(sum(amount), 0) INTO v_ctg FROM ctg_transactions
      WHERE user_id = r.user_id AND type = 'QUEST_DISTRIBUTION' AND related_entity_id = d.quest_id::text AND amount > 0
        AND created_at BETWEEN d.distributed_at - interval '1 minute' AND d.distributed_at + interval '15 minutes';
    CONTINUE WHEN v_coins <= 0 AND v_ctg <= 0;
    IF public.notification_write(v_caller, r.user_id, 'quest_distribution', 'questDistribution',
         jsonb_build_object('amount', public.notification_amount(v_coins, v_ctg), 'quest', v_quest),
         'QUEST', d.quest_id::text, '/quests/' || d.quest_id, jsonb_build_object('sourceId', d.id)) THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('inserted', v_n);
END $$;

-- Une sortie que l'appelant vient d'ouvrir, pour lui-même ou, s'il est responsable, pour un autre.
CREATE OR REPLACE FUNCTION public.notify_contributor_exit(p_exit_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  e record;
  v_quest text;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO e FROM contributor_exits WHERE id = p_exit_id AND coalesce(exit_initiated_by, user_id) = v_caller;
  IF NOT FOUND OR (e.user_id <> v_caller AND NOT coalesce(public.notification_entity_admin('QUEST', e.quest_id, v_caller), false)) THEN
    RAISE EXCEPTION 'Not allowed to announce this exit' USING ERRCODE = '42501';
  END IF;
  IF e.exited_at < now() - interval '15 minutes' THEN
    RAISE EXCEPTION 'Exit too old to announce' USING ERRCODE = '22023';
  END IF;
  v_quest := public.notification_entity_label('QUEST', e.quest_id);
  RETURN jsonb_build_object('inserted', CASE WHEN public.notification_write(v_caller, e.user_id, 'ocu_exit',
    CASE WHEN coalesce(e.settlement_amount, 0) > 0 THEN 'ocuExitSettled' ELSE 'ocuExitStarted' END,
    jsonb_build_object('quest', v_quest, 'amount', public.notification_amount(e.settlement_amount, 0),
      'pct', trim_scale(coalesce(e.settlement_pct, 0))::text),
    'QUEST', e.quest_id::text, '/quests/' || e.quest_id, jsonb_build_object('sourceId', e.id)) THEN 1 ELSE 0 END);
END $$;

-- Un contrat en attente de signatures, annoncé par un responsable de la quête à ses signataires.
CREATE OR REPLACE FUNCTION public.notify_contract_signatories(p_contract_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  c record;
  v_quest text;
  v_n int := 0;
  r record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM quest_contracts WHERE id = p_contract_id;
  IF NOT FOUND OR NOT coalesce(public.notification_entity_admin('QUEST', c.quest_id, v_caller), false) THEN
    RAISE EXCEPTION 'Not allowed to announce this contract' USING ERRCODE = '42501';
  END IF;
  IF c.status <> 'pending_signatures' THEN RAISE EXCEPTION 'Contract is not awaiting signatures' USING ERRCODE = '22023'; END IF;
  v_quest := public.notification_entity_label('QUEST', c.quest_id);
  FOR r IN SELECT user_id FROM contract_signatories WHERE contract_id = c.id AND signed_at IS NULL AND rejected_at IS NULL AND user_id <> v_caller LOOP
    IF public.notification_write(v_caller, r.user_id, 'contract_signature_request', 'contractSignatureRequest',
         jsonb_build_object('quest', v_quest), 'QUEST', c.quest_id::text,
         '/quests/' || c.quest_id || '?tab=work&section=contract', jsonb_build_object('sourceId', c.id)) THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('inserted', v_n);
END $$;

-- Un refus de signature que l'appelant vient d'enregistrer.
CREATE OR REPLACE FUNCTION public.notify_contract_declined(p_contract_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  c record;
  v_sig uuid;
  v_n int := 0;
  r record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT s.id INTO v_sig FROM contract_signatories s WHERE s.contract_id = p_contract_id AND s.user_id = v_caller
    AND s.rejected_at > now() - interval '15 minutes';
  IF v_sig IS NULL THEN RAISE EXCEPTION 'No refusal to announce' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM quest_contracts WHERE id = p_contract_id;
  FOR r IN
    SELECT created_by_user_id AS user_id FROM quests WHERE id = c.quest_id
    UNION SELECT c.created_by
  LOOP
    CONTINUE WHEN r.user_id IS NULL OR r.user_id = v_caller;
    IF public.notification_write(v_caller, r.user_id, 'contract_declined', 'contractDeclined',
         jsonb_build_object('actor', public.notification_actor_name(v_caller), 'quest', public.notification_entity_label('QUEST', c.quest_id)),
         'QUEST', c.quest_id::text, '/quests/' || c.quest_id || '?tab=work&section=contract', jsonb_build_object('sourceId', v_sig)) THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('inserted', v_n);
END $$;

-- Un avenant que l'appelant vient de proposer : les autres signataires du contrat.
CREATE OR REPLACE FUNCTION public.notify_amendment_proposed(p_amendment_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  a record;
  v_quest uuid;
  v_n int := 0;
  r record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO a FROM contract_amendments WHERE id = p_amendment_id AND proposed_by = v_caller
    AND proposed_at > now() - interval '15 minutes';
  IF NOT FOUND THEN RAISE EXCEPTION 'No amendment to announce' USING ERRCODE = '42501'; END IF;
  SELECT quest_id INTO v_quest FROM quest_contracts WHERE id = a.contract_id;
  FOR r IN SELECT user_id FROM contract_signatories WHERE contract_id = a.contract_id AND user_id <> v_caller LOOP
    IF public.notification_write(v_caller, r.user_id, 'amendment_proposed', 'amendmentProposed',
         jsonb_build_object('number', a.amendment_number::text, 'quest', public.notification_entity_label('QUEST', v_quest)),
         'QUEST', v_quest::text, '/quests/' || v_quest || '?tab=work&section=contract', jsonb_build_object('sourceId', a.id)) THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('inserted', v_n);
END $$;

REVOKE ALL ON FUNCTION public.notification_amount(numeric, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_contribution_logged(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_quest_funded(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_quest_distribution(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_contributor_exit(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_contract_signatories(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_contract_declined(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_amendment_proposed(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_contribution_logged(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_quest_funded(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_quest_distribution(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_contributor_exit(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_contract_signatories(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_contract_declined(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_amendment_proposed(uuid) TO authenticated;

-- Les écrans n'envoient plus ces onze types par send_notifications.
CREATE OR REPLACE FUNCTION public.notification_client_types()
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    -- suivis
    'FOLLOWED_USER_NEW_POST', 'FOLLOWED_ENTITY_NEW_POST', 'FOLLOWED_USER_NEW_SERVICE', 'FOLLOWED_USER_NEW_COURSE',
    -- guildes, organisations, pods
    'POD_MESSAGE', 'ENTITY_NEW_DECISION',
    -- quêtes
    'QUEST_UPDATE', 'QUEST_CREATED', 'GUILD_QUEST_CREATED', 'QUEST_PROPOSAL_SUBMITTED'
  ] || public.notification_report_types()
$$;

-- Plus de lien générique par contribution : notify_contribution_logged en fait la preuve.
CREATE OR REPLACE FUNCTION public.notification_link_ok(
  p_sender uuid, p_recipient uuid, p_type text, p_rel_type text, p_rel_id text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_rel uuid := public.notification_uuid(p_rel_id);
  v_rel_type text := upper(coalesce(p_rel_type, ''));
BEGIN
  IF p_sender IS NULL OR p_recipient IS NULL THEN RETURN false; END IF;
  IF p_sender = p_recipient THEN RETURN true; END IF;

  -- Signalements : seulement vers les admins de la plateforme, et rien d'autre vers eux à ce titre.
  IF p_type = ANY (public.notification_report_types()) THEN
    RETURN EXISTS (SELECT 1 FROM user_roles WHERE user_id = p_recipient AND role::text IN ('admin', 'superadmin'));
  END IF;

  RETURN
    -- Une entité en commun.
    EXISTS (SELECT 1 FROM guild_members a JOIN guild_members b USING (guild_id) WHERE a.user_id = p_sender AND b.user_id = p_recipient)
    OR EXISTS (SELECT 1 FROM company_members a JOIN company_members b USING (company_id) WHERE a.user_id = p_sender AND b.user_id = p_recipient)
    OR EXISTS (SELECT 1 FROM pod_members a JOIN pod_members b USING (pod_id) WHERE a.user_id = p_sender AND b.user_id = p_recipient)
    OR EXISTS (SELECT 1 FROM quest_participants a JOIN quest_participants b USING (quest_id) WHERE a.user_id = p_sender AND b.user_id = p_recipient)
    OR EXISTS (SELECT 1 FROM quests q WHERE (q.created_by_user_id = p_recipient AND public.notification_in_entity('QUEST', q.id, p_sender))
                                         OR (q.created_by_user_id = p_sender AND public.notification_in_entity('QUEST', q.id, p_recipient)))
    -- Le destinataire suit l'expéditeur, ou une entité dont l'expéditeur est membre.
    OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = p_recipient AND (
         (f.target_type = 'USER' AND f.target_id = p_sender::text)
         OR (upper(f.target_type) IN ('GUILD', 'COMPANY', 'POD', 'QUEST')
             AND public.notification_in_entity(f.target_type, public.notification_uuid(f.target_id), p_sender))))
    -- Le destinataire administre l'entité concernée (candidature, partenariat, proposition…).
    OR public.notification_entity_admin(v_rel_type, v_rel, p_recipient)
    -- Une publication de l'expéditeur sur le mur du destinataire, un vote sur son sondage.
    OR EXISTS (SELECT 1 FROM feed_posts p WHERE p.id = v_rel AND p.author_user_id = p_sender
               AND upper(p.context_type) = 'USER' AND p.context_id = p_recipient)
    OR EXISTS (SELECT 1 FROM decision_poll_votes v JOIN decision_polls d ON d.id = v.poll_id
               WHERE v.user_id = p_sender AND d.created_by = p_recipient);
END $$;
