-- Proposer une quête à une guilde (décision de PA, 11/12) : un membre, souvent par son assistant IA (MCP), propose
-- une quête à une guilde qu'il n'administre pas, par exemple Trois-Tiers. La proposition arrive dans « À traiter » de la
-- coordination (les admins de la guilde), qui l'active ou la refuse. L'activation crée la quête dans la guilde, au nom
-- de la personne qui l'a proposée, qui en devient responsable : c'est l'activation explicite du processus du 8/12,
-- et la quête fait foi ensuite. Rien n'est créé sans cette décision.

CREATE TABLE IF NOT EXISTS public.guild_quest_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  proposed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 200),
  description text CHECK (description IS NULL OR char_length(description) <= 5000),
  why text CHECK (why IS NULL OR char_length(why) <= 1000),
  assistant text CHECK (assistant IS NULL OR char_length(assistant) <= 80),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'withdrawn')),
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  decision_note text CHECK (decision_note IS NULL OR char_length(decision_note) <= 1000),
  quest_id uuid REFERENCES public.quests(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.guild_quest_proposals IS
  'Quêtes proposées à une guilde par un de ses membres, en attente de la décision de sa coordination. Écrites seulement par propose_guild_quest et decide_guild_quest_proposal.';
CREATE INDEX IF NOT EXISTS guild_quest_proposals_guild_idx ON public.guild_quest_proposals (guild_id, status);
CREATE INDEX IF NOT EXISTS guild_quest_proposals_author_idx ON public.guild_quest_proposals (proposed_by);

ALTER TABLE public.guild_quest_proposals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_quest_proposals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.guild_quest_proposals TO authenticated;
GRANT ALL ON public.guild_quest_proposals TO service_role;
DROP POLICY IF EXISTS "Quest proposals: author and guild admins read" ON public.guild_quest_proposals;
CREATE POLICY "Quest proposals: author and guild admins read" ON public.guild_quest_proposals FOR SELECT TO authenticated
  USING (proposed_by = auth.uid() OR public.is_guild_admin(guild_id, auth.uid()) OR public.is_platform_superadmin(auth.uid()));

-- Proposer : membre de la guilde (niveau 2 ou plus), dix propositions en attente au plus par personne et par guilde.
CREATE OR REPLACE FUNCTION public.propose_guild_quest(
  p_guild_id uuid, p_title text, p_description text DEFAULT NULL, p_why text DEFAULT NULL, p_assistant text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_guild text;
  v_name text;
  v_title text := btrim(coalesce(p_title, ''));
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT name INTO v_guild FROM guilds WHERE id = p_guild_id AND NOT coalesce(is_deleted, false) AND NOT coalesce(is_draft, false);
  IF v_guild IS NULL THEN RAISE EXCEPTION 'Guilde introuvable' USING ERRCODE = 'P0002'; END IF;
  IF public.guild_member_level(p_guild_id, v_uid) < 2 THEN
    RAISE EXCEPTION 'Seuls les membres de la guilde lui proposent une quête' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM guild_quest_proposals
      WHERE guild_id = p_guild_id AND proposed_by = v_uid AND status = 'pending') >= 10 THEN
    RAISE EXCEPTION 'Dix propositions attendent déjà la décision de cette guilde' USING ERRCODE = '54000';
  END IF;
  IF EXISTS (SELECT 1 FROM guild_quest_proposals
             WHERE guild_id = p_guild_id AND proposed_by = v_uid AND status = 'pending'
               AND public.norm_entity_name(title) = public.norm_entity_name(v_title)) THEN
    RAISE EXCEPTION 'Cette quête est déjà proposée à la guilde' USING ERRCODE = '23505';
  END IF;

  INSERT INTO guild_quest_proposals (guild_id, proposed_by, title, description, why, assistant)
  VALUES (p_guild_id, v_uid, v_title, nullif(btrim(coalesce(p_description, '')), ''), nullif(btrim(coalesce(p_why, '')), ''),
          nullif(btrim(coalesce(p_assistant, '')), ''))
  RETURNING id INTO v_id;

  SELECT coalesce(nullif(btrim(name), ''), 'Un membre') INTO v_name FROM profiles WHERE user_id = v_uid;
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, data)
  SELECT gm.user_id, 'GUILD_QUEST_PROPOSED', 'Quête proposée',
    coalesce(v_name, 'Un membre') || ' propose la quête « ' || v_title || ' » à « ' || v_guild || ' ».',
    'GUILD', p_guild_id::text, '/guilds/' || p_guild_id::text || '/settings?tab=quest-proposals',
    jsonb_build_object('i18n', jsonb_build_object('key', 'questProposed',
      'params', jsonb_build_object('name', coalesce(v_name, 'Un membre'), 'quest', v_title, 'guild', v_guild)))
  FROM guild_members gm
  WHERE gm.guild_id = p_guild_id AND gm.role = 'ADMIN'::guild_member_role AND gm.user_id <> v_uid;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.propose_guild_quest(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.propose_guild_quest(uuid, text, text, text, text) TO authenticated;

-- Décider : la coordination active (accept) ou refuse (decline) ; la personne qui a proposé peut retirer (withdraw).
CREATE OR REPLACE FUNCTION public.decide_guild_quest_proposal(p_proposal_id uuid, p_action text, p_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  p guild_quest_proposals%ROWTYPE;
  v_quest uuid;
  v_guild text;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM guild_quest_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Proposition introuvable' USING ERRCODE = 'P0002'; END IF;
  IF p.status <> 'pending' THEN RAISE EXCEPTION 'Cette proposition a déjà été traitée' USING ERRCODE = '22023'; END IF;

  IF p_action = 'withdraw' THEN
    IF p.proposed_by <> v_uid THEN RAISE EXCEPTION 'Seule la personne qui a proposé la retire' USING ERRCODE = '42501'; END IF;
    UPDATE guild_quest_proposals SET status = 'withdrawn', decided_by = v_uid, decided_at = now() WHERE id = p.id;
    RETURN NULL;
  END IF;
  IF p_action NOT IN ('accept', 'decline') THEN RAISE EXCEPTION 'Action inconnue' USING ERRCODE = '22023'; END IF;
  IF NOT (public.is_guild_admin(p.guild_id, v_uid) OR public.is_platform_superadmin(v_uid)) THEN
    RAISE EXCEPTION 'Seule la coordination de la guilde décide d''une quête proposée' USING ERRCODE = '42501';
  END IF;
  IF v_note IS NOT NULL AND char_length(v_note) > 1000 THEN RAISE EXCEPTION 'Message trop long' USING ERRCODE = '22023'; END IF;
  SELECT name INTO v_guild FROM guilds WHERE id = p.guild_id AND NOT coalesce(is_deleted, false);
  IF v_guild IS NULL THEN RAISE EXCEPTION 'Guilde introuvable' USING ERRCODE = 'P0002'; END IF;

  IF p_action = 'accept' THEN
    -- Les mêmes écritures qu'une création à la main (QuestCreate), au nom de la personne qui a proposé.
    INSERT INTO quests (title, description, status, monetization_type, reward_xp, is_featured, created_by_user_id,
                        guild_id, is_draft, payout_user_id, price_currency)
    VALUES (p.title, p.description, 'OPEN', 'FREE', 100, false, p.proposed_by, p.guild_id, false, p.proposed_by, 'EUR')
    RETURNING id INTO v_quest;
    INSERT INTO quest_hosts (quest_id, entity_type, entity_id, role, created_by_user_id)
    VALUES (v_quest, 'GUILD', p.guild_id, 'PRIMARY', v_uid);
    INSERT INTO quest_affiliations (quest_id, entity_type, entity_id, created_by_user_id)
    VALUES (v_quest, 'GUILD', p.guild_id, v_uid);
    INSERT INTO quest_participants (quest_id, user_id, role, status, access_level)
    VALUES (v_quest, p.proposed_by, 'OWNER', 'ACTIVE', 'lead');
  END IF;

  UPDATE guild_quest_proposals
    SET status = CASE WHEN p_action = 'accept' THEN 'accepted' ELSE 'declined' END,
        decided_by = v_uid, decided_at = now(), decision_note = v_note, quest_id = v_quest
    WHERE id = p.id;

  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, data)
  VALUES (p.proposed_by,
    CASE WHEN p_action = 'accept' THEN 'GUILD_QUEST_ACCEPTED' ELSE 'GUILD_QUEST_DECLINED' END,
    CASE WHEN p_action = 'accept' THEN 'Quête activée' ELSE 'Quête non retenue' END,
    CASE WHEN p_action = 'accept'
      THEN '« ' || v_guild || ' » a activé votre quête « ' || p.title || ' » : vous en êtes responsable.'
      ELSE '« ' || v_guild || ' » n''a pas retenu votre quête « ' || p.title || ' ».' || coalesce(' ' || v_note, '') END,
    CASE WHEN p_action = 'accept' THEN 'QUEST' ELSE 'GUILD' END,
    coalesce(v_quest, p.guild_id)::text,
    CASE WHEN p_action = 'accept' THEN '/quests/' || v_quest::text ELSE '/guilds/' || p.guild_id::text END,
    jsonb_build_object('i18n', jsonb_build_object(
      'key', CASE WHEN p_action = 'accept' THEN 'questProposalAccepted' ELSE 'questProposalDeclined' END,
      'params', jsonb_build_object('guild', v_guild, 'quest', p.title, 'note', coalesce(v_note, '')))));
  RETURN v_quest;
END $$;
REVOKE ALL ON FUNCTION public.decide_guild_quest_proposal(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_guild_quest_proposal(uuid, text, text) TO authenticated;

-- « À traiter » : la coordination voit les quêtes proposées à sa guilde.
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
    WHERE d.user_id = me.uid AND d.expires_at > now()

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
