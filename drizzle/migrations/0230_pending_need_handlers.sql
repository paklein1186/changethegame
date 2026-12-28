-- « À traiter » : les demandes de prise en charge d'un besoin (rattachement, 20270119580000) y apparaissent pour la
-- personne sollicitée ou les admins de la guilde sollicitée, et le reste du séquestre d'une quête close y revient
-- (20270119330000 avait repris home_pending_actions de 20270119200000 et perdu la branche ajoutée par 20270119230000).
-- home_pending_actions est reprise de sa dernière version (20270119510000, identique au journal Drizzle 0220), deux
-- branches ajoutées à la fin. Fonction seulement : aucune table touchée, aucun verrou.
-- Retour arrière : supabase/rollbacks/20270119620000_pending_need_handlers.sql.
SET LOCAL lock_timeout = '5s';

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

    -- Reste du séquestre en crédits d'une quête close, à distribuer ou rendre avant l'échéance, pour ses responsables
    -- (20270119230000). Ils décident sur la page de la quête. Rétabli par 20270119620000 : 20270119330000 avait repris
    -- la fonction d'une version antérieure et l'avait perdu.
    UNION ALL
    SELECT 'quest_escrow_remainder', 'QUEST', x.quest_id, x.quest_id, x.closed_at
    FROM quest_escrow_remainders x
    JOIN quests q ON q.id = x.quest_id
    CROSS JOIN me
    WHERE x.status = 'pending' AND q.status::text = 'COMPLETED' AND coalesce(q.escrow_credits, 0) > 0
      AND NOT coalesce(q.is_deleted, false) AND public.is_quest_admin(x.quest_id, me.uid)

    -- Besoins qu'on propose à la personne (ou à une guilde qu'elle administre) de prendre en charge (20270119580000,
    -- decide_need_handler) : elle accepte ou refuse sous le besoin, sur la page de la quête. L'élément est le besoin,
    -- pour que le lien y mène.
    UNION ALL
    SELECT 'need_handler', 'QUEST', h.quest_id, h.need_id, h.created_at
    FROM quest_need_handlers h, me
    WHERE h.status = 'pending'
      AND ((h.handler_type = 'user' AND h.handler_id = me.uid)
        OR (h.handler_type = 'guild' AND public.is_guild_admin(h.handler_id, me.uid)))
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
