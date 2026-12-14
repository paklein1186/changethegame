-- Retour arrière de 20270117230000_methodologies.sql : retire les méthodologies (tables, fonctions, règles du
-- compartiment) et remet methodology_quests et notification_fr_text comme en 20270114130000 / 20270117200000.
-- Les quêtes « Méthodologie » ne sont pas touchées (la conversion les laisse en place).
-- Le compartiment methodology-documents reste : le vider puis le supprimer depuis le tableau de bord Supabase.

CREATE OR REPLACE FUNCTION public.methodology_quests(p_limit integer DEFAULT 60)
RETURNS TABLE (
  id uuid, title text, description text, cover_image_url text, status text,
  guild_id uuid, guild_name text, access_mode text, created_at timestamptz
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT q.id, q.title, q.description, q.cover_image_url, q.status::text,
         q.guild_id, g.name, a.mode, q.created_at
  FROM quests q
  CROSS JOIN LATERAL (SELECT public.quest_effective_access(q.id)->>'mode' AS mode) a
  LEFT JOIN guilds g ON g.id = q.guild_id
  WHERE q.quest_nature = 'METHODOLOGY'
    AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
    AND q.status::text <> 'CANCELLED'
    AND a.mode IN ('public', 'members')
  ORDER BY q.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 60), 1), 200)
$$;
REVOKE ALL ON FUNCTION public.methodology_quests(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.methodology_quests(integer) TO anon, authenticated, service_role;

DROP FUNCTION IF EXISTS public.methodology_quest_converted(uuid);
DROP FUNCTION IF EXISTS public.convert_methodology_quests();
DROP FUNCTION IF EXISTS public.remove_methodology_document(uuid);
DROP FUNCTION IF EXISTS public.add_methodology_document(uuid, text, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.entity_member_methodologies(text, uuid);
DROP FUNCTION IF EXISTS public.declare_entity_use(uuid, text, uuid, boolean, text);
DROP FUNCTION IF EXISTS public.set_practice_visibility(uuid, boolean);
DROP FUNCTION IF EXISTS public.recognise_practitioner(uuid, uuid, boolean);
DROP FUNCTION IF EXISTS public.withdraw_practice(uuid);
DROP FUNCTION IF EXISTS public.declare_practice(uuid, text);
DROP FUNCTION IF EXISTS public.set_methodology_steward(uuid, uuid, boolean);
DROP FUNCTION IF EXISTS public.set_methodology_deleted(uuid, boolean);
DROP FUNCTION IF EXISTS public.detach_variant(uuid);
DROP FUNCTION IF EXISTS public.create_variant(uuid, text, text);
DROP FUNCTION IF EXISTS public.update_methodology(uuid, integer, text, text, text, text, text, uuid[], jsonb, text[], text);
DROP FUNCTION IF EXISTS public.create_methodology(text, text, text, text, text, uuid[], jsonb, text[], uuid, uuid, uuid[], text);
DROP FUNCTION IF EXISTS public.methodology_add_steward(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public.methodology_actor_name(uuid);
DROP FUNCTION IF EXISTS public.methodology_apply_card(uuid, uuid, text, text, text, text, text, text[], uuid[], jsonb, text);
DROP FUNCTION IF EXISTS public.methodology_unique_slug(text);
DROP FUNCTION IF EXISTS public.methodology_slugify(text);

DROP POLICY IF EXISTS "Methodology documents are public" ON storage.objects;
DROP POLICY IF EXISTS "Methodology editors upload documents" ON storage.objects;
DROP POLICY IF EXISTS "Methodology editors remove documents" ON storage.objects;

DROP FUNCTION IF EXISTS public.can_manage_methodology_stewards(uuid, uuid);
DROP FUNCTION IF EXISTS public.can_edit_methodology(uuid, uuid);
DROP FUNCTION IF EXISTS public.methodology_is_platform_admin(uuid);

DROP TABLE IF EXISTS public.methodology_entity_uses;
DROP TABLE IF EXISTS public.methodology_practitioners;
DROP TABLE IF EXISTS public.methodology_stewards;
DROP TABLE IF EXISTS public.methodology_documents;
DROP TABLE IF EXISTS public.methodology_facet_values;
DROP TABLE IF EXISTS public.methodology_topics;
DROP TABLE IF EXISTS public.methodology_versions;
DROP FUNCTION IF EXISTS public.methodology_versions_append_only();
DROP TABLE IF EXISTS public.methodologies;
DROP TABLE IF EXISTS public.methodology_facets;

-- Textes des notifications : version de 20270117200000 (sans les trois clés des méthodologies).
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
    ('collegeSeatsEnded', 'Vos sièges de collège prennent fin', 'La part qui les portait a été remboursée ou n''est plus agréée : {{houses}}')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
