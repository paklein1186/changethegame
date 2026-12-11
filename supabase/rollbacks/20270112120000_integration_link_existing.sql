-- Annule 20270112120000_integration_link_existing.sql : request_quest_link redevient réservée aux responsables de la quête.
DROP FUNCTION IF EXISTS public.find_integration_project_matches(text[]);

CREATE OR REPLACE FUNCTION public.request_quest_link(p_quest_id uuid, p_entity_type text, p_entity_id uuid, p_link_type text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_guild uuid := public.quest_primary_guild(p_quest_id);
  v_status text;
  v_link guild_entity_links%ROWTYPE;
  v_title text;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_quest_admin(p_quest_id, auth.uid()) OR public.is_platform_superadmin(auth.uid())) THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête relient une entité' USING ERRCODE = '42501';
  END IF;
  IF v_guild IS NULL THEN RAISE EXCEPTION 'Cette quête n''appartient à aucune guilde' USING ERRCODE = '22023'; END IF;
  IF p_entity_type NOT IN ('GUILD', 'COMPANY') THEN RAISE EXCEPTION 'Type d''entité inconnu' USING ERRCODE = '22023'; END IF;
  IF p_link_type NOT IN ('place_concerned', 'partner', 'funder', 'sponsor') THEN RAISE EXCEPTION 'Rôle inconnu' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM guilds WHERE p_entity_type = 'GUILD' AND id = p_entity_id AND coalesce(is_deleted, false) = false)
     AND NOT EXISTS (SELECT 1 FROM companies WHERE p_entity_type = 'COMPANY' AND id = p_entity_id AND coalesce(is_deleted, false) = false) THEN
    RAISE EXCEPTION 'Entité introuvable' USING ERRCODE = 'P0002';
  END IF;
  v_status := CASE WHEN public.is_my_entity(p_entity_type, p_entity_id) THEN 'validated' ELSE 'pending' END;
  INSERT INTO guild_entity_links (guild_id, quest_id, entity_type, entity_id, link_type, status, requested_by, created_by)
  VALUES (v_guild, p_quest_id, p_entity_type, p_entity_id, p_link_type, v_status, 'guild', auth.uid())
  ON CONFLICT (quest_id, entity_type, entity_id, link_type) WHERE quest_id IS NOT NULL DO NOTHING
  RETURNING * INTO v_link;
  IF v_link.id IS NULL THEN
    SELECT * INTO v_link FROM guild_entity_links
      WHERE quest_id = p_quest_id AND entity_type = p_entity_type AND entity_id = p_entity_id AND link_type = p_link_type;
    RETURN v_link.status;
  END IF;
  IF v_status = 'pending' THEN
    SELECT title INTO v_title FROM quests WHERE id = p_quest_id;
    PERFORM notify_entity_admins(p_entity_type, p_entity_id, 'QUEST_LINK_REQUESTED', 'Demande de lien',
      'La quête « ' || coalesce(v_title, '?') || ' » propose de vous y relier.');
  END IF;
  RETURN v_status;
END $$;
REVOKE ALL ON FUNCTION public.request_quest_link(uuid, text, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quests_class_and_closure() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_quest_participant() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.quest_register_level(uuid, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.quest_member_level(uuid, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_read_quest_task(uuid, text, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.quest_accepts_writes(uuid, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_quest_register_entry(uuid, uuid, text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.take_quest_task(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_task_hours(uuid, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_quest_link(uuid, text, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_quest_access(uuid) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.request_quest_link(uuid, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_quest_link(uuid, text, uuid, text) TO authenticated;
