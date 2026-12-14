-- Annule 20270119100000_guild_quest_proposals_admin_direct.sql : un admin de la guilde qui lui propose une quête attend de
-- nouveau la décision de la coordination. Remet propose_guild_quest de 20270117140000_guild_quest_proposals_25.sql et
-- decide_guild_quest_proposal de 20270112130000_guild_quest_proposals.sql, puis supprime activate_guild_quest_proposal.
-- Les quêtes déjà créées et les propositions déjà activées restent.

CREATE OR REPLACE FUNCTION public.propose_guild_quest(
  p_guild_id uuid, p_title text, p_description text DEFAULT NULL, p_why text DEFAULT NULL, p_assistant text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_guild text;
  v_name text;
  v_title text := btrim(coalesce(p_title, ''));
  v_id uuid;
  v_recent boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT name INTO v_guild FROM guilds WHERE id = p_guild_id AND NOT coalesce(is_deleted, false) AND NOT coalesce(is_draft, false);
  IF v_guild IS NULL THEN RAISE EXCEPTION 'Guilde introuvable' USING ERRCODE = 'P0002'; END IF;
  IF public.guild_member_level(p_guild_id, v_uid) < 2 THEN
    RAISE EXCEPTION 'Seuls les membres de la guilde lui proposent une quête' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM guild_quest_proposals
      WHERE guild_id = p_guild_id AND proposed_by = v_uid AND status = 'pending') >= 25 THEN
    RAISE EXCEPTION 'Vingt-cinq propositions attendent déjà la décision de cette guilde' USING ERRCODE = '54000';
  END IF;
  IF EXISTS (SELECT 1 FROM guild_quest_proposals
             WHERE guild_id = p_guild_id AND proposed_by = v_uid AND status = 'pending'
               AND public.norm_entity_name(title) = public.norm_entity_name(v_title)) THEN
    RAISE EXCEPTION 'Cette quête est déjà proposée à la guilde' USING ERRCODE = '23505';
  END IF;

  -- Une salve de propositions (un assistant qui envoie plusieurs projets) ne prévient les admins qu'une fois par heure :
  -- « À traiter » et Réglages › Propositions de quêtes les listent toutes.
  v_recent := EXISTS (SELECT 1 FROM guild_quest_proposals
    WHERE guild_id = p_guild_id AND proposed_by = v_uid AND status = 'pending' AND created_at > now() - interval '1 hour');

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
  WHERE NOT v_recent AND gm.guild_id = p_guild_id AND gm.role = 'ADMIN'::guild_member_role AND gm.user_id <> v_uid;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.propose_guild_quest(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.propose_guild_quest(uuid, text, text, text, text) TO authenticated;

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

DROP FUNCTION IF EXISTS public.activate_guild_quest_proposal(uuid, uuid, text);

NOTIFY pgrst, 'reload schema';
