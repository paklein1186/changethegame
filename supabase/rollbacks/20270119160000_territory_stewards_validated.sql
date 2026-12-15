-- Retour arrière de 20270119160000_territory_stewards_validated.sql : rend l'écriture directe des liens stewardship et
-- des demandes, remet le déclencheur du créateur de 20261127190000, home_pending_actions de 20270117170000,
-- platform_pending_actions de 20270116160000, notification_fr_text de 20270117230000 et l'exécution de
-- upsert_stewardship_edge / create_eco_quest_otg_edges par tous les comptes (état d'avant, faille comprise).
-- Les liens stewardship créés entre-temps restent en place. Les invitations encore en attente sont closes
-- (« withdrawn ») avant la suppression de leurs colonnes, pour ne pas devenir des demandes ordinaires ; les colonnes
-- motivation, kind et invited_by_user_id des demandes sont supprimées.
-- La fonction edge invite-territory-steward et trust-renewal-cron sont à redéployer depuis leur version d'avant.

DROP TRIGGER IF EXISTS trg_trust_edges_territory_stewardship_guard ON public.trust_edges;
DROP FUNCTION IF EXISTS public.guard_territory_stewardship_edge();

DROP FUNCTION IF EXISTS public.respond_territory_stewardship_invitation(uuid, boolean);
DROP FUNCTION IF EXISTS public.invite_territory_steward(uuid, uuid);
DROP FUNCTION IF EXISTS public.assign_territory_steward(uuid, uuid);
DROP FUNCTION IF EXISTS public.decide_territory_stewardship(uuid, boolean);
DROP FUNCTION IF EXISTS public.request_territory_stewardship(uuid, text);
DROP FUNCTION IF EXISTS public.territory_stewardship_grant(uuid, uuid, uuid, text, text);

-- Invitations en attente : closes, puis colonnes supprimées.
UPDATE public.stewardship_requests SET status = 'withdrawn', updated_at = now()
WHERE kind = 'invitation' AND status = 'pending';
DROP INDEX IF EXISTS public.idx_stewardship_requests_invited_by;
ALTER TABLE public.stewardship_requests DROP CONSTRAINT IF EXISTS stewardship_requests_kind_check;
ALTER TABLE public.stewardship_requests DROP COLUMN IF EXISTS invited_by_user_id;
ALTER TABLE public.stewardship_requests DROP COLUMN IF EXISTS kind;

-- Liens des quêtes écologiques : exécutables par tous, comme avant.
DO $$
DECLARE
  v_sig text;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.upsert_stewardship_edge(public.trust_node_type, uuid, public.trust_node_type, uuid, public.trust_edge_type, numeric, uuid, uuid, uuid, uuid, text[])',
    'public.create_eco_quest_otg_edges(uuid)']
  LOOP
    IF to_regprocedure(v_sig) IS NOT NULL THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO PUBLIC, anon, authenticated', v_sig);
    END IF;
  END LOOP;
END $$;

-- Demandes : les règles de 20260309192333.
DROP POLICY IF EXISTS "Stewards can view territory requests" ON public.stewardship_requests;
CREATE POLICY "Stewards can view territory requests"
  ON public.stewardship_requests FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.trust_edges te
      WHERE te.from_node_id = auth.uid()
        AND te.to_node_id = stewardship_requests.territory_id
        AND te.edge_type = 'stewardship'
        AND te.status = 'active'
    )
  );
DROP POLICY IF EXISTS "Users can create requests" ON public.stewardship_requests;
CREATE POLICY "Users can create requests"
  ON public.stewardship_requests FOR INSERT TO authenticated
  WITH CHECK (requester_user_id = auth.uid());
DROP POLICY IF EXISTS "Stewards can update requests" ON public.stewardship_requests;
CREATE POLICY "Stewards can update requests"
  ON public.stewardship_requests FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.trust_edges te
      WHERE te.from_node_id = auth.uid()
        AND te.to_node_id = stewardship_requests.territory_id
        AND te.edge_type = 'stewardship'
        AND te.status = 'active'
    )
  );
GRANT INSERT, UPDATE, DELETE ON public.stewardship_requests TO authenticated;
DROP INDEX IF EXISTS public.idx_stewardship_requests_pending;
ALTER TABLE public.stewardship_requests DROP CONSTRAINT IF EXISTS stewardship_requests_motivation_length;
ALTER TABLE public.stewardship_requests DROP COLUMN IF EXISTS motivation;

-- Déclencheur du créateur de 20261127190000.
CREATE OR REPLACE FUNCTION public.territory_creator_becomes_steward()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.created_by_user_id IS NULL
     OR NOT EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = NEW.created_by_user_id AND coalesce(p.is_agent, false) = false)
     OR EXISTS (SELECT 1 FROM trust_edges te
                WHERE te.from_node_type = 'profile' AND te.from_node_id::text = NEW.created_by_user_id::text
                  AND te.to_node_type = 'territory' AND te.to_node_id::text = NEW.id::text
                  AND te.edge_type = 'stewardship' AND te.status = 'active') THEN
    RETURN NEW;
  END IF;

  BEGIN
    INSERT INTO trust_edges (
      from_node_type, from_node_id, to_node_type, to_node_id, edge_type,
      score, status, visibility, created_by, context_territory_id, tags, note, last_confirmed_at
    ) VALUES (
      'profile', NEW.created_by_user_id, 'territory', NEW.id, 'stewardship',
      3, 'active', 'public', NEW.created_by_user_id, NEW.id, ARRAY['founder'], 'Créateur du territoire', now()
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'territory % : steward du créateur non ajouté (%)', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.territory_creator_becomes_steward() FROM PUBLIC, anon, authenticated;

-- home_pending_actions de 20270117170000.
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

-- platform_pending_actions de 20270116160000.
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

-- notification_fr_text de 20270117230000.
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
    ('methodologyStewardAdded', 'Vous êtes gardien·ne d''une méthodologie', '{{actor}} vous nomme gardien·ne de « {{methodology}} »')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;


DROP FUNCTION IF EXISTS public.can_manage_territory_stewards(uuid, uuid);
DROP FUNCTION IF EXISTS public.territory_has_steward(uuid);
DROP FUNCTION IF EXISTS public.is_territory_steward(uuid, uuid);

NOTIFY pgrst, 'reload schema';

-- Remet process_trust_renewal de 20270119130000.
CREATE OR REPLACE FUNCTION public.process_trust_renewal(p_edge_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _edge RECORD;
  _target_name TEXT;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND (auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  -- Verify the edge belongs to the user (row locked: two renewals at once wait for each other)
  SELECT * INTO _edge FROM trust_edges WHERE id = p_edge_id AND created_by = p_user_id AND status = 'active' FOR UPDATE;
  IF _edge IS NULL THEN
    RETURN jsonb_build_object('error', 'Edge not found or not owned by you');
  END IF;
  IF _edge.last_confirmed_at IS NOT NULL AND _edge.last_confirmed_at > now() - interval '12 months' THEN
    RAISE EXCEPTION 'Une attestation se renouvelle 12 mois après sa dernière confirmation' USING ERRCODE = '22023';
  END IF;

  UPDATE trust_edges
  SET last_confirmed_at = now(),
      updated_at = now(),
      renewal_notified_at = NULL,
      renewal_credit_granted = true
  WHERE id = p_edge_id;

  -- Grant +2 credits for renewal, once per attestation
  IF NOT coalesce(_edge.renewal_credit_granted, false) THEN
    INSERT INTO credit_transactions (user_id, amount, type, source, related_entity_type, related_entity_id)
    VALUES (p_user_id, 2, 'TRUST_RENEWAL', 'Trust attestation renewed', 'trust_edge', p_edge_id::text);

    UPDATE profiles SET credits_balance = credits_balance + 2 WHERE user_id = p_user_id;
  END IF;

  IF _edge.to_node_type = 'profile' THEN
    SELECT name INTO _target_name FROM profiles WHERE user_id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'guild' THEN
    SELECT name INTO _target_name FROM guilds WHERE id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'quest' THEN
    SELECT title INTO _target_name FROM quests WHERE id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'service' THEN
    SELECT title INTO _target_name FROM services WHERE id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'partner_entity' THEN
    SELECT name INTO _target_name FROM companies WHERE id = _edge.to_node_id::uuid;
  END IF;

  RETURN jsonb_build_object('success', true, 'target_name', COALESCE(_target_name, 'Unknown'));
END;
$function$;
