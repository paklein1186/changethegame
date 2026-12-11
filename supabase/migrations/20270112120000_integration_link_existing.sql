-- Rattacher plutôt que dupliquer (décision de PA, 11/12) : la page de validation d'un dossier d'intégration
-- reconnaît les projets qui existent déjà comme quête ou comme guilde, et les rattache à la guilde du dossier
-- au lieu d'en créer une copie.

-- 1. Quêtes et guildes de même nom, pour chaque projet du dossier. SECURITY INVOKER : la personne ne voit que ce
--    que ses droits lui laissent voir ; aucune quête cachée n'est révélée par son titre.
CREATE OR REPLACE FUNCTION public.find_integration_project_matches(p_titles text[])
RETURNS TABLE (idx integer, kind text, id uuid, name text, status text, i_am_admin boolean)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH t AS (
    SELECT (o - 1)::int AS idx, public.norm_entity_name(v) AS n
    FROM unnest(p_titles[1:50]) WITH ORDINALITY AS u(v, o)
  )
  SELECT t.idx, 'guild'::text, g.id, g.name, NULL::text,
    public.is_guild_admin(g.id, auth.uid()) OR public.is_platform_superadmin(auth.uid())
  FROM t JOIN guilds g ON public.norm_entity_name(g.name) = t.n
  WHERE t.n <> '' AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
  UNION ALL
  SELECT t.idx, 'quest'::text, q.id, q.title, q.status::text,
    public.is_quest_admin(q.id, auth.uid()) OR public.is_platform_superadmin(auth.uid())
  FROM t JOIN quests q ON public.norm_entity_name(q.title) = t.n
  WHERE t.n <> '' AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
$$;
REVOKE ALL ON FUNCTION public.find_integration_project_matches(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_integration_project_matches(text[]) TO authenticated;

-- 2. Une structure peut demander à être reliée à la quête de quelqu'un d'autre. Jusqu'ici seuls les responsables
--    de la quête reliaient une entité. La demande reste en attente jusqu'à ce que ces responsables l'acceptent
--    (decide_guild_link, onglet Registre de la quête) ; seuls les admins de la structure la font en son nom.
CREATE OR REPLACE FUNCTION public.request_quest_link(p_quest_id uuid, p_entity_type text, p_entity_id uuid, p_link_type text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_guild uuid := public.quest_primary_guild(p_quest_id);
  v_quest_side boolean := public.is_quest_admin(p_quest_id, auth.uid()) OR public.is_platform_superadmin(auth.uid());
  v_entity_side boolean := public.is_my_entity(p_entity_type, p_entity_id);
  v_side text;
  v_status text;
  v_link guild_entity_links%ROWTYPE;
  v_title text;
  v_entity_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT (v_quest_side OR v_entity_side) THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête ou de l''entité relient une entité à une quête' USING ERRCODE = '42501';
  END IF;
  IF v_guild IS NULL THEN RAISE EXCEPTION 'Cette quête n''appartient à aucune guilde' USING ERRCODE = '22023'; END IF;
  IF p_entity_type NOT IN ('GUILD', 'COMPANY') THEN RAISE EXCEPTION 'Type d''entité inconnu' USING ERRCODE = '22023'; END IF;
  IF p_link_type NOT IN ('place_concerned', 'partner', 'funder', 'sponsor') THEN RAISE EXCEPTION 'Rôle inconnu' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(
    (SELECT name FROM guilds WHERE p_entity_type = 'GUILD' AND id = p_entity_id AND coalesce(is_deleted, false) = false),
    (SELECT name FROM companies WHERE p_entity_type = 'COMPANY' AND id = p_entity_id AND coalesce(is_deleted, false) = false))
    INTO v_entity_name;
  IF v_entity_name IS NULL THEN RAISE EXCEPTION 'Entité introuvable' USING ERRCODE = 'P0002'; END IF;
  SELECT title INTO v_title FROM quests WHERE id = p_quest_id AND coalesce(is_deleted, false) = false;
  IF v_title IS NULL THEN RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002'; END IF;

  v_side := CASE WHEN v_quest_side THEN 'guild' ELSE 'entity' END;
  v_status := CASE WHEN v_quest_side AND v_entity_side THEN 'validated' ELSE 'pending' END;

  INSERT INTO guild_entity_links (guild_id, quest_id, entity_type, entity_id, link_type, status, requested_by, created_by)
  VALUES (v_guild, p_quest_id, p_entity_type, p_entity_id, p_link_type, v_status, v_side, auth.uid())
  ON CONFLICT (quest_id, entity_type, entity_id, link_type) WHERE quest_id IS NOT NULL DO NOTHING
  RETURNING * INTO v_link;

  IF v_link.id IS NULL THEN
    SELECT * INTO v_link FROM guild_entity_links
      WHERE quest_id = p_quest_id AND entity_type = p_entity_type AND entity_id = p_entity_id AND link_type = p_link_type
      FOR UPDATE;
    -- L'autre côté avait déjà demandé ce lien : les deux sont d'accord.
    IF v_link.status = 'pending' AND v_link.requested_by <> v_side THEN
      UPDATE guild_entity_links SET status = 'validated' WHERE id = v_link.id;
      RETURN 'validated';
    END IF;
    RETURN v_link.status;
  END IF;

  IF v_status = 'pending' AND v_side = 'guild' THEN
    PERFORM notify_entity_admins(p_entity_type, p_entity_id, 'QUEST_LINK_REQUESTED', 'Demande de lien',
      'La quête « ' || v_title || ' » propose de vous y relier.');
  ELSIF v_status = 'pending' THEN
    -- Écrit pour les responsables de la quête, dans leur langue : clé et paramètres dans data.i18n.
    INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url, data)
    SELECT DISTINCT u.user_id, 'QUEST_LINK_REQUESTED', 'Demande de lien',
      '« ' || v_entity_name || ' » demande à être reliée à la quête « ' || v_title || ' ».',
      'QUEST', p_quest_id::text, '/quests/' || p_quest_id::text || '/settings?tab=register',
      jsonb_build_object('i18n', jsonb_build_object('key', 'questLinkAsked',
        'params', jsonb_build_object('entity', v_entity_name, 'quest', v_title)))
    FROM (
      SELECT q.created_by_user_id AS user_id FROM quests q WHERE q.id = p_quest_id
      UNION SELECT p.user_id FROM quest_participants p WHERE p.quest_id = p_quest_id
    ) u
    WHERE u.user_id IS NOT NULL AND u.user_id IS DISTINCT FROM auth.uid() AND public.is_quest_admin(p_quest_id, u.user_id);
  END IF;
  RETURN v_status;
END $$;
REVOKE ALL ON FUNCTION public.request_quest_link(uuid, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_quest_link(uuid, text, uuid, text) TO authenticated;
