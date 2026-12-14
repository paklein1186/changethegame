-- Propositions de quêtes à une guilde (PA, 2026-12-14) : un assistant qui ramène les projets d'un réseau butait sur
-- « Dix propositions attendent déjà la décision de cette guilde ». Le plafond par personne et par guilde passe à 25,
-- et une salve ne prévient plus les admins qu'une fois par heure, pour ne pas les noyer. Le reste est la définition
-- de 20270112130000_guild_quest_proposals.sql.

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

NOTIFY pgrst, 'reload schema';
