-- Reprendre une quête ailleurs, lot 2 : les retours vers l'originale (décision de PA, 2026-12-28).
--
-- Un responsable d'une reprise publique envoie à la quête d'origine :
--   - un apprentissage (« ceci a marché, ceci non »), affiché seulement si un de ses responsables l'accepte ;
--   - une nouvelle tâche ou un nouveau texte pour une tâche, écrits dans la quête seulement s'ils sont acceptés.
-- Une reprise n'a aucun pouvoir sur l'originale, et inversement. Aucune récompense.
--
--   1. quest_returns : lue par les responsables des deux quêtes (À traiter en a besoin), écrite seulement par les fonctions.
--   2. send_quest_return, decide_quest_return, withdraw_quest_return. Les deux quêtes sont publiques à l'envoi : un retour
--      ne révèle jamais une reprise en brouillon ou réservée. Les tâches internes ne sont ni montrées ni modifiables.
--   3. quest_returns_view : ce que la page d'une quête montre à la personne qui la lit.
--   4. Notifications et « À traiter » : notification_fr_text (20270119440000) et home_pending_actions (20270119460000)
--      sont repris en entier, deux textes et une branche ajoutés.
-- Retour en arrière : supabase/rollbacks/20270119510000_quest_returns.sql. Test : supabase/tests/quest_returns_rls.sql.

-- ─── 1. Table ────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.quest_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_quest_id uuid NOT NULL REFERENCES public.quests(id) ON DELETE CASCADE,
  reprise_quest_id uuid NOT NULL REFERENCES public.quests(id) ON DELETE CASCADE,
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('learning', 'task_new', 'task_edit')),
  worked text CHECK (length(worked) <= 1000),
  failed text CHECK (length(failed) <= 1000),
  subtask_id uuid REFERENCES public.quest_subtasks(id) ON DELETE SET NULL,
  title text CHECK (length(title) <= 200),
  description text CHECK (length(description) <= 2000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'withdrawn')),
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (CASE WHEN kind = 'learning' THEN coalesce(worked, failed) IS NOT NULL ELSE title IS NOT NULL END)
);
CREATE INDEX IF NOT EXISTS quest_returns_source_idx ON public.quest_returns (source_quest_id, status);
CREATE INDEX IF NOT EXISTS quest_returns_reprise_idx ON public.quest_returns (reprise_quest_id, created_at DESC);
CREATE INDEX IF NOT EXISTS quest_returns_author_idx ON public.quest_returns (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS quest_returns_pending_idx ON public.quest_returns (source_quest_id) WHERE status = 'pending';
ALTER TABLE public.quest_returns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quest_returns FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.quest_returns TO authenticated;
GRANT ALL ON public.quest_returns TO service_role;
DROP POLICY IF EXISTS "Leads of both quests read returns" ON public.quest_returns;
CREATE POLICY "Leads of both quests read returns" ON public.quest_returns FOR SELECT TO authenticated
  USING (public.is_quest_admin(source_quest_id, auth.uid()) OR public.is_quest_admin(reprise_quest_id, auth.uid()));

-- ─── 2. Envoyer, décider, retirer ────────────────────────────────────────────────────────────────────────────────
-- Publiée et publique. Fermer la reprise d'une quête n'empêche pas les retours de celles déjà reprises.
CREATE OR REPLACE FUNCTION public.quest_is_public(p_quest_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM quests q WHERE q.id = p_quest_id
                   AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false))
     AND coalesce(public.quest_effective_access(p_quest_id)->>'mode', '') = 'public'
$$;

-- L'originale à qui cette quête peut écrire, sinon NULL.
CREATE OR REPLACE FUNCTION public.quest_return_target(p_reprise_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.source_quest_id FROM quest_reprises r
  WHERE r.quest_id = p_reprise_id AND r.source_quest_id IS NOT NULL
    AND public.quest_is_public(r.quest_id) AND public.quest_is_public(r.source_quest_id)
$$;

CREATE OR REPLACE FUNCTION public.send_quest_return(
  p_reprise_id uuid, p_kind text, p_worked text DEFAULT NULL, p_failed text DEFAULT NULL,
  p_subtask_id uuid DEFAULT NULL, p_title text DEFAULT NULL, p_description text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_source uuid;
  v_id uuid;
  v_learning boolean := p_kind = 'learning';
  v_worked text := public.quest_reprise_clean(p_worked);
  v_failed text := public.quest_reprise_clean(p_failed);
  v_title text := public.quest_reprise_clean(p_title);
  v_description text := public.quest_reprise_clean(p_description);
  v_lead uuid;
BEGIN
  IF NOT coalesce(public.is_quest_admin(p_reprise_id, v_uid), false) THEN
    RAISE EXCEPTION 'quest_return.not_lead' USING ERRCODE = '42501';
  END IF;
  v_source := public.quest_return_target(p_reprise_id);
  IF v_source IS NULL THEN RAISE EXCEPTION 'quest_return.not_public' USING ERRCODE = '22023'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('learning', 'task_new', 'task_edit') THEN
    RAISE EXCEPTION 'quest_return.content' USING ERRCODE = '22023';
  END IF;
  IF v_learning THEN
    IF coalesce(v_worked, v_failed) IS NULL OR length(v_worked) > 1000 OR length(v_failed) > 1000 THEN
      RAISE EXCEPTION 'quest_return.content' USING ERRCODE = '22023';
    END IF;
  ELSIF v_title IS NULL OR length(v_title) NOT BETWEEN 3 AND 200 OR length(v_description) > 2000 THEN
    RAISE EXCEPTION 'quest_return.content' USING ERRCODE = '22023';
  END IF;
  -- Une quête close n'attend plus de nouvelle tâche ; corriger un texte sert encore aux prochaines reprises.
  IF p_kind = 'task_new' AND EXISTS (SELECT 1 FROM quests WHERE id = v_source AND closed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'quest_return.closed' USING ERRCODE = '22023';
  END IF;
  IF p_kind = 'task_edit' AND NOT EXISTS (SELECT 1 FROM quest_subtasks s WHERE s.id = p_subtask_id
       AND s.quest_id = v_source AND s.visibility IS DISTINCT FROM 'interne') THEN
    RAISE EXCEPTION 'quest_return.task_gone' USING ERRCODE = '22023';
  END IF;
  -- Une personne à la fois : deux envois simultanés ne passent pas la limite.
  PERFORM pg_advisory_xact_lock(hashtextextended('quest_return:' || v_uid, 0));
  IF (SELECT count(*) FROM quest_returns WHERE author_id = v_uid AND created_at > now() - interval '1 day') >= 10 THEN
    RAISE EXCEPTION 'quest_return.daily_limit' USING ERRCODE = '22023';
  END IF;
  INSERT INTO quest_returns (source_quest_id, reprise_quest_id, author_id, kind, worked, failed, subtask_id, title, description)
  VALUES (v_source, p_reprise_id, v_uid, p_kind,
          CASE WHEN v_learning THEN v_worked END, CASE WHEN v_learning THEN v_failed END,
          CASE WHEN p_kind = 'task_edit' THEN p_subtask_id END,
          CASE WHEN NOT v_learning THEN v_title END, CASE WHEN NOT v_learning THEN v_description END)
  RETURNING id INTO v_id;
  -- La créatrice et les responsables inscrits au registre ; les admins de la guilde le voient dans « À traiter ».
  FOR v_lead IN
    SELECT q.created_by_user_id FROM quests q WHERE q.id = v_source
    UNION SELECT p.user_id FROM quest_participants p WHERE p.quest_id = v_source
  LOOP
    IF public.is_quest_admin(v_source, v_lead) THEN
      PERFORM public.notification_write(v_uid, v_lead, 'QUEST_PROPOSAL_SUBMITTED', 'questReturnReceived',
        jsonb_build_object('reprise', (SELECT left(title, 120) FROM quests WHERE id = p_reprise_id),
                           'quest', (SELECT left(title, 120) FROM quests WHERE id = v_source)),
        'QUEST', v_source::text, '/quests/' || v_source || '#retours', jsonb_build_object('sourceId', v_id));
    END IF;
  END LOOP;
  RETURN v_id;
END $$;

-- p_seen : l'empreinte du texte actuel que la personne avait sous les yeux, pour ne pas écraser une version plus récente.
-- Refuser un apprentissage déjà accepté le retire de la page.
CREATE OR REPLACE FUNCTION public.decide_quest_return(p_id uuid, p_accept boolean, p_seen text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  r quest_returns%ROWTYPE;
  s quest_subtasks%ROWTYPE;
BEGIN
  IF p_accept IS NULL THEN RAISE EXCEPTION 'quest_return.content' USING ERRCODE = '22023'; END IF;
  SELECT * INTO r FROM quest_returns WHERE id = p_id FOR UPDATE;
  IF r.id IS NULL OR NOT coalesce(public.is_quest_admin(r.source_quest_id, v_uid), false) THEN
    RAISE EXCEPTION 'quest_return.not_lead' USING ERRCODE = '42501';
  END IF;
  IF r.status <> 'pending' AND NOT (r.kind = 'learning' AND r.status = 'accepted' AND NOT p_accept) THEN
    RAISE EXCEPTION 'quest_return.decided' USING ERRCODE = '22023';
  END IF;
  IF p_accept AND r.kind = 'task_new' THEN
    IF EXISTS (SELECT 1 FROM quests WHERE id = r.source_quest_id AND closed_at IS NOT NULL) THEN
      RAISE EXCEPTION 'quest_return.closed' USING ERRCODE = '22023';
    END IF;
    INSERT INTO quest_subtasks (quest_id, title, description, order_index, status, ctg_reward)
    VALUES (r.source_quest_id, r.title, r.description,
            (SELECT coalesce(max(order_index), -1) + 1 FROM quest_subtasks WHERE quest_id = r.source_quest_id), 'TODO', 0);
  ELSIF p_accept AND r.kind = 'task_edit' THEN
    SELECT * INTO s FROM quest_subtasks WHERE id = r.subtask_id AND quest_id = r.source_quest_id FOR UPDATE;
    IF s.id IS NULL THEN RAISE EXCEPTION 'quest_return.task_gone' USING ERRCODE = '22023'; END IF;
    IF p_seen IS DISTINCT FROM md5(s.title || chr(10) || coalesce(s.description, '')) THEN
      RAISE EXCEPTION 'quest_return.changed' USING ERRCODE = '22023';
    END IF;
    UPDATE quest_subtasks SET title = r.title, description = r.description WHERE id = s.id;
  END IF;
  UPDATE quest_returns SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END, decided_by = v_uid, decided_at = now()
  WHERE id = p_id;
  IF p_accept THEN
    PERFORM public.notification_write(v_uid, r.author_id, 'QUEST_PROPOSAL_ACCEPTED', 'questReturnAccepted',
      jsonb_build_object('quest', (SELECT left(title, 120) FROM quests WHERE id = r.source_quest_id)),
      'QUEST', r.source_quest_id::text, '/quests/' || r.source_quest_id, jsonb_build_object('sourceId', r.id));
  END IF;
END $$;

-- Retirer ce qu'on a envoyé : en attente, ou un apprentissage affiché. Une tâche acceptée appartient à l'originale.
CREATE OR REPLACE FUNCTION public.withdraw_quest_return(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r quest_returns%ROWTYPE;
BEGIN
  SELECT * INTO r FROM quest_returns WHERE id = p_id FOR UPDATE;
  IF r.id IS NULL OR NOT coalesce(public.is_quest_admin(r.reprise_quest_id, auth.uid()), false) THEN
    RAISE EXCEPTION 'quest_return.not_lead' USING ERRCODE = '42501';
  END IF;
  IF NOT (r.status = 'pending' OR (r.kind = 'learning' AND r.status = 'accepted')) THEN
    RAISE EXCEPTION 'quest_return.decided' USING ERRCODE = '22023';
  END IF;
  UPDATE quest_returns SET status = 'withdrawn' WHERE id = p_id;
END $$;

-- ─── 3. Ce que montre la page ────────────────────────────────────────────────────────────────────────────────────
-- learnings : pour qui lit le contenu ; la reprise n'est nommée que si elle est encore publique.
-- pending : pour les responsables de la quête. sent, can_send, tasks : pour les responsables de la reprise.
CREATE OR REPLACE FUNCTION public.quest_returns_view(p_quest_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_lead boolean := coalesce(public.is_quest_admin(p_quest_id, v_uid), false);
  v_target uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM quests WHERE id = p_quest_id AND NOT coalesce(is_deleted, false)
                   AND (NOT coalesce(is_draft, false) OR v_lead))
     OR public.quest_access_level(p_quest_id, v_uid) <> 'full' THEN
    RETURN NULL;
  END IF;
  IF v_lead THEN v_target := public.quest_return_target(p_quest_id); END IF;
  RETURN jsonb_build_object(
    'learnings', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'worked', x.worked, 'failed', x.failed,
          'created_at', x.created_at, 'from', x.origin) ORDER BY x.created_at DESC), '[]'::jsonb)
      FROM (SELECT r.*, CASE WHEN public.quest_is_public(q.id) THEN jsonb_build_object('id', q.id, 'title', q.title) END AS origin
            FROM quest_returns r JOIN quests q ON q.id = r.reprise_quest_id
            WHERE r.source_quest_id = p_quest_id AND r.kind = 'learning' AND r.status = 'accepted'
            ORDER BY r.created_at DESC LIMIT 50) x),
    'pending', CASE WHEN v_lead THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind,
          'worked', x.worked, 'failed', x.failed, 'title', x.title, 'description', x.description, 'created_at', x.created_at,
          'from', x.origin, 'current', x.current) ORDER BY x.created_at), '[]'::jsonb)
      FROM (SELECT r.*, CASE WHEN public.quest_is_public(q.id) THEN jsonb_build_object('id', q.id, 'title', q.title) END AS origin,
                   CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('title', s.title, 'description', s.description,
                     'seen', md5(s.title || chr(10) || coalesce(s.description, ''))) END AS current
            FROM quest_returns r JOIN quests q ON q.id = r.reprise_quest_id LEFT JOIN quest_subtasks s ON s.id = r.subtask_id
            WHERE r.source_quest_id = p_quest_id AND r.status = 'pending' ORDER BY r.created_at LIMIT 50) x) ELSE '[]'::jsonb END,
    'sent', CASE WHEN v_lead THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'worked', x.worked,
          'failed', x.failed, 'title', x.title, 'status', x.status, 'created_at', x.created_at) ORDER BY x.created_at DESC), '[]'::jsonb)
      FROM (SELECT * FROM quest_returns WHERE reprise_quest_id = p_quest_id AND status <> 'withdrawn'
            ORDER BY created_at DESC LIMIT 20) x) ELSE '[]'::jsonb END,
    'can_send', v_target IS NOT NULL,
    'source_closed', coalesce((SELECT closed_at IS NOT NULL FROM quests WHERE id = v_target), false),
    'tasks', CASE WHEN v_target IS NOT NULL THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title,
          'description', s.description) ORDER BY s.order_index, s.created_at), '[]'::jsonb)
      FROM quest_subtasks s WHERE s.quest_id = v_target AND s.visibility IS DISTINCT FROM 'interne') ELSE '[]'::jsonb END);
END $$;

REVOKE ALL ON FUNCTION public.send_quest_return(uuid, text, text, text, uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.decide_quest_return(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.withdraw_quest_return(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_quest_return(uuid, text, text, text, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decide_quest_return(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.withdraw_quest_return(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.quest_returns_view(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.quest_returns_view(uuid) TO anon, authenticated;
-- Internes : appelées seulement par les fonctions ci-dessus.
REVOKE ALL ON FUNCTION public.quest_is_public(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quest_return_target(uuid) FROM PUBLIC, anon, authenticated;

-- ─── 4. Notifications et « À traiter » ───────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.notification_fr_text(p_key text, p_params jsonb, OUT title text, OUT body text)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE kv record;
BEGIN
  SELECT v.ti, v.bo INTO title, body FROM (VALUES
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

    -- Besoins supposés par l'assistant dans les quêtes que la personne mène (audit UX du 28/12) : une seule ligne
    -- pour tous, car il y en a souvent des centaines (5 au plus par quête), même périmètre que my_need_suggestions.
    UNION ALL
    SELECT 'need_suggestion', 'PROFILE', me.uid, s.id, s.created_at
    FROM need_suggestions s JOIN quests q ON q.id = s.quest_id, me
    WHERE s.status = 'suggested' AND NOT coalesce(q.is_deleted, false) AND public.is_quest_admin(q.id, me.uid)

    -- Retours d'une reprise (20270119510000), pour les responsables de la quête d'origine, sur sa page.
    UNION ALL
    SELECT 'quest_return', 'QUEST', r.source_quest_id, r.id, r.created_at
    FROM quest_returns r JOIN quests q ON q.id = r.source_quest_id, me
    WHERE r.status = 'pending' AND r.author_id IS DISTINCT FROM me.uid AND NOT coalesce(q.is_deleted, false)
      AND public.is_quest_admin(r.source_quest_id, me.uid)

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

    -- Quêtes qui proposent à une guilde ou une organisation de les co-organiser (20270119330000) : ses admins
    -- acceptent ou refusent (onglet Quêtes de la fiche, PendingAffiliationRequests).
    UNION ALL
    SELECT 'quest_cohost', a.entity_type, a.entity_id, a.id, a.created_at
    FROM quest_affiliations a, me
    WHERE a.status = 'PENDING' AND a.created_by_user_id <> me.uid AND public.is_my_entity(a.entity_type, a.entity_id)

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

NOTIFY pgrst, 'reload schema';
