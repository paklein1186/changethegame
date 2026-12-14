-- Pings des correspondances (décisions de PA, 2026-12-13) : quand le moteur d'opportunités repère une nouvelle
-- correspondance entre un besoin et une compétence ou une ressource, les deux côtés sont prévenus : les responsables
-- de la quête (« X pourrait aider ») et qui peut aider (« telle quête pourrait avoir besoin de vous »). Une seule
-- notification par personne et par jour au plus, qui regroupe ses nouvelles pistes ; l'e-mail suit la même
-- notification, donc au plus un par jour, et se règle dans le thème « Opportunités ».
--
-- Seul le moteur appelle notify_opportunity_matches(), avec la clé de service, à la fin de chaque passage.
-- opportunity_match_pings retient qui a déjà été prévenu de quelle correspondance : une piste n'est annoncée
-- qu'une fois à chaque personne, et une personne limitée aujourd'hui l'apprend demain (pendant 14 jours).
-- Rien n'est annoncé de ce qui existait avant cette migration (opportunity_ping_state.since).

ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS notify_opportunity_matches boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS email_opportunity_matches boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.opportunity_ping_state (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  since timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.opportunity_ping_state (id) VALUES (true) ON CONFLICT DO NOTHING;
ALTER TABLE public.opportunity_ping_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.opportunity_ping_state FROM anon, authenticated;
GRANT ALL ON public.opportunity_ping_state TO service_role;

CREATE TABLE IF NOT EXISTS public.opportunity_match_pings (
  match_id uuid NOT NULL REFERENCES public.opportunity_matches(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  side text NOT NULL CHECK (side IN ('lead', 'helper')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, user_id)
);
CREATE INDEX IF NOT EXISTS opportunity_match_pings_user_idx ON public.opportunity_match_pings (user_id, created_at DESC);
ALTER TABLE public.opportunity_match_pings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.opportunity_match_pings FROM anon, authenticated;
GRANT ALL ON public.opportunity_match_pings TO service_role;
-- Chacun lit les pistes dont il a été prévenu (Pi s'en sert pour « depuis ta dernière visite »).
DROP POLICY IF EXISTS "Read my own match pings" ON public.opportunity_match_pings;
CREATE POLICY "Read my own match pings" ON public.opportunity_match_pings FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));
GRANT SELECT ON public.opportunity_match_pings TO authenticated;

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
    ('opportunityHelperMany', 'Des quêtes pourraient avoir besoin de vous', '{{quests}}')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;


-- Qui prévenir de quelles correspondances : les responsables de la quête d'un côté, de l'autre la personne dont
-- c'est la compétence (ou les admins de la guilde ou de l'organisation qui la propose), seulement si elle peut voir
-- la quête. Jamais celui qui a écarté la piste, jamais soi-même, jamais qui a coupé ce thème.
CREATE OR REPLACE FUNCTION public.opportunity_ping_candidates()
RETURNS TABLE (match_id uuid, user_id uuid, side text, quest_id uuid, quest_title text, need text, offer text, helper text, score numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH m AS (
    SELECT om.id, om.quest_id, om.score, n.label AS need, c.owner_type, c.owner_id,
      coalesce(c.label_i18n->>'fr', c.label) AS offer, q.title AS quest_title, q.created_by_user_id
    FROM opportunity_matches om
    JOIN opportunity_needs n ON n.id = om.need_id
    JOIN capabilities c ON c.id = om.capability_id
    JOIN quests q ON q.id = om.quest_id
    WHERE om.created_at > greatest((SELECT s.since FROM opportunity_ping_state s), now() - interval '14 days')
      AND coalesce(q.is_deleted, false) = false AND coalesce(q.is_draft, false) = false
      AND c.status <> 'dismissed' AND c.merged_into IS NULL
  ),
  named AS (
    SELECT m.*, CASE m.owner_type
      WHEN 'profile' THEN (SELECT nullif(btrim(p.name), '') FROM profiles p WHERE p.user_id = m.owner_id)
      WHEN 'guild' THEN (SELECT g.name FROM guilds g WHERE g.id = m.owner_id)
      WHEN 'company' THEN (SELECT co.name FROM companies co WHERE co.id = m.owner_id) END AS helper
    FROM m
  ),
  leads AS (
    SELECT DISTINCT nm.id AS match_id, u.uid AS user_id, 'lead'::text AS side
    FROM named nm
    CROSS JOIN LATERAL (
      SELECT nm.created_by_user_id AS uid
      UNION SELECT qp.user_id FROM quest_participants qp WHERE qp.quest_id = nm.quest_id
    ) u
    WHERE u.uid IS NOT NULL AND public.is_quest_admin(nm.quest_id, u.uid)
      AND NOT (nm.owner_type = 'profile' AND nm.owner_id = u.uid)
  ),
  helpers AS (
    SELECT DISTINCT nm.id AS match_id, u.uid AS user_id, 'helper'::text AS side
    FROM named nm
    CROSS JOIN LATERAL (
      SELECT nm.owner_id AS uid WHERE nm.owner_type = 'profile'
      UNION SELECT gm.user_id FROM guild_members gm
        WHERE nm.owner_type = 'guild' AND gm.guild_id = nm.owner_id AND public.is_guild_admin(nm.owner_id, gm.user_id)
      UNION SELECT cm.user_id FROM company_members cm
        WHERE nm.owner_type = 'company' AND cm.company_id = nm.owner_id AND public.is_company_admin(nm.owner_id, cm.user_id)
    ) u
    WHERE u.uid IS NOT NULL AND public.quest_access_level(nm.quest_id, u.uid) <> 'none'
      AND NOT public.is_quest_admin(nm.quest_id, u.uid)
  ),
  both_sides AS (SELECT * FROM leads UNION ALL SELECT * FROM helpers)
  SELECT b.match_id, b.user_id, b.side, nm.quest_id, nm.quest_title, nm.need, nm.offer, coalesce(nm.helper, '—'), nm.score
  FROM both_sides b
  JOIN named nm ON nm.id = b.match_id
  WHERE NOT EXISTS (SELECT 1 FROM opportunity_match_pings p WHERE p.match_id = b.match_id AND p.user_id = b.user_id)
    AND NOT EXISTS (SELECT 1 FROM opportunity_feedback f WHERE f.match_id = b.match_id AND f.user_id = b.user_id
                      AND f.verdict = 'not_relevant')
    AND NOT EXISTS (SELECT 1 FROM notification_preferences np WHERE np.user_id = b.user_id
                      AND (np.notify_opportunity_matches = false OR np.channel_in_app_enabled = false))
    AND EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = b.user_id)
$$;
REVOKE ALL ON FUNCTION public.opportunity_ping_candidates() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.opportunity_ping_candidates() TO service_role;

-- Écrit au plus une notification par personne et par jour (côté responsable d'abord), qui regroupe ses pistes.
CREATE OR REPLACE FUNCTION public.notify_opportunity_matches()
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  v_sent int := 0;
  v_key text;
  v_params jsonb;
  v_link text;
  v_text record;
BEGIN
  FOR r IN
    SELECT c.user_id, c.side, count(DISTINCT c.quest_id)::int AS quests_n,
      (array_agg(c.quest_id ORDER BY c.score DESC))[1] AS quest_id,
      (array_agg(c.quest_title ORDER BY c.score DESC))[1] AS quest_title,
      (array_agg(c.need ORDER BY c.score DESC))[1] AS need,
      (array_agg(c.offer ORDER BY c.score DESC))[1] AS offer,
      array_agg(DISTINCT c.helper) AS helpers,
      array_agg(DISTINCT c.quest_title) AS titles,
      array_agg(c.match_id) AS match_ids
    FROM public.opportunity_ping_candidates() c
    GROUP BY c.user_id, c.side
    ORDER BY CASE c.side WHEN 'lead' THEN 0 ELSE 1 END
  LOOP
    IF EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = r.user_id AND n.type = 'OPPORTUNITY_MATCHES'
                 AND n.created_at > now() - interval '20 hours') THEN CONTINUE; END IF;
    IF r.side = 'lead' AND r.quests_n = 1 THEN
      v_key := 'opportunityLead';
      v_params := jsonb_build_object('quest', r.quest_title, 'need', r.need,
        'names', array_to_string(r.helpers[1:3], ', ') || CASE WHEN cardinality(r.helpers) > 3 THEN '…' ELSE '' END);
      v_link := '/quests/' || r.quest_id || '?tab=explore#opportunites';
    ELSIF r.side = 'lead' THEN
      v_key := 'opportunityLeadMany';
      v_params := jsonb_build_object('quests', array_to_string(r.titles[1:3], ', ') || CASE WHEN cardinality(r.titles) > 3 THEN '…' ELSE '' END);
      v_link := '/explore?tab=matchmaker';
    ELSIF r.quests_n = 1 THEN
      v_key := 'opportunityHelper';
      v_params := jsonb_build_object('quest', r.quest_title, 'need', r.need, 'offer', r.offer);
      v_link := '/quests/' || r.quest_id;
    ELSE
      v_key := 'opportunityHelperMany';
      v_params := jsonb_build_object('quests', array_to_string(r.titles[1:3], ', ') || CASE WHEN cardinality(r.titles) > 3 THEN '…' ELSE '' END);
      v_link := '/explore?tab=matchmaker';
    END IF;
    SELECT * INTO v_text FROM public.notification_fr_text(v_key, v_params);
    INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, data)
    VALUES (r.user_id, 'OPPORTUNITY_MATCHES', v_text.title, nullif(v_text.body, ''), 'quest', r.quest_id::text, v_link,
      jsonb_build_object('side', r.side, 'count', cardinality(r.match_ids),
        'i18n', jsonb_build_object('key', v_key, 'params', v_params)));
    INSERT INTO opportunity_match_pings (match_id, user_id, side)
    SELECT DISTINCT unnest(r.match_ids), r.user_id, r.side ON CONFLICT DO NOTHING;
    v_sent := v_sent + 1;
  END LOOP;
  RETURN v_sent;
END $$;
REVOKE ALL ON FUNCTION public.notify_opportunity_matches() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_opportunity_matches() TO service_role;

NOTIFY pgrst, 'reload schema';
