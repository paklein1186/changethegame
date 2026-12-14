-- Revue des dossiers d'intégration (décisions de PA du 2026-12-13) : choisir une autre fiche que celle trouvée, et dire
-- « ce n'est pas la même » face à une fiche de même nom.

-- 1. Chercher une fiche par son nom, avec les droits de la personne (SECURITY INVOKER : une quête cachée reste cachée).
--    Une guilde se rattache seulement si la personne l'administre (finish_integration le vérifie) ; une quête ou une
--    organisation aussi pour un admin de la plateforme, comme find_integration_project_matches et
--    find_integration_actor_matches.
CREATE OR REPLACE FUNCTION public.search_integration_entities(p_query text, p_kinds text[])
RETURNS TABLE (kind text, id uuid, name text, detail text, i_am_admin boolean, claimable boolean)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH q AS (SELECT public.norm_entity_name(left(p_query, 200)) AS n),
  found AS (
    SELECT 'guild'::text AS kind, g.id, g.name,
      (SELECT t.name FROM guild_territories gt JOIN territories t ON t.id = gt.territory_id
        WHERE gt.guild_id = g.id ORDER BY gt.is_primary DESC LIMIT 1) AS detail,
      public.is_guild_admin(g.id, auth.uid()) AS i_am_admin,
      g.auto_created_by_agent_id IS NOT NULL AND g.claimed_at IS NULL AS claimable,
      public.norm_entity_name(g.name) AS n
    FROM guilds g
    WHERE 'guild' = ANY(p_kinds) AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
    UNION ALL
    SELECT 'company', c.id, c.name, NULL,
      public.is_company_admin(c.id, auth.uid()) OR public.is_platform_superadmin(auth.uid()), false,
      public.norm_entity_name(c.name)
    FROM companies c
    WHERE 'company' = ANY(p_kinds) AND NOT coalesce(c.is_deleted, false)
    UNION ALL
    SELECT 'quest', qu.id, qu.title, qu.status::text,
      public.is_quest_admin(qu.id, auth.uid()) OR public.is_platform_superadmin(auth.uid()), false,
      public.norm_entity_name(qu.title)
    FROM quests qu
    WHERE 'quest' = ANY(p_kinds) AND NOT coalesce(qu.is_deleted, false) AND NOT coalesce(qu.is_draft, false)
  )
  SELECT f.kind, f.id, f.name, f.detail, f.i_am_admin, f.claimable
  FROM found f, q
  WHERE length(q.n) >= 2 AND position(q.n IN f.n) > 0
  ORDER BY (f.n = q.n) DESC, (position(q.n IN f.n) = 1) DESC, length(f.n), f.name
  LIMIT 12
$$;
REVOKE ALL ON FUNCTION public.search_integration_entities(text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_integration_entities(text, text[]) TO authenticated;

-- 2. Fiche d'un acteur : « ce n'est pas la même » crée la sienne même si une organisation porte le même nom ou le même
--    site (repris de 20270116160000, seul p_distinct change). L'ancienne signature disparaît.
DROP FUNCTION IF EXISTS public.create_actor_company(uuid, text, text, uuid, uuid);
CREATE OR REPLACE FUNCTION public.create_actor_company(
  p_draft uuid, p_name text, p_website text DEFAULT NULL, p_guild uuid DEFAULT NULL, p_id uuid DEFAULT NULL,
  p_distinct boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_site text := nullif(btrim(coalesce(p_website, '')), '');
  v_host text;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM integration_drafts d WHERE d.id = p_draft AND d.user_id = v_uid) THEN
    RAISE EXCEPTION 'Only the author of a dossier adds its actors' USING ERRCODE = '42501';
  END IF;
  IF length(v_name) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'Name the organisation' USING ERRCODE = '22023'; END IF;
  IF v_site IS NOT NULL AND v_site !~* '^https?://[^\s/]+' THEN v_site := NULL; END IF;
  v_host := lower(substring(v_site FROM '^https?://(?:www\.)?([^/:?#]+)'));

  -- Une reprise après un échec : la fiche déjà créée pour cet acteur.
  IF p_id IS NOT NULL AND EXISTS (SELECT 1 FROM actor_company_origins o WHERE o.company_id = p_id AND o.user_id = v_uid) THEN
    RETURN p_id;
  END IF;
  -- Déjà sur changethegame (même nom, ou même site) : la fiche existante, jamais une seconde, sauf si la personne
  -- a dit que ce n'est pas la même structure (p_distinct).
  SELECT c.id INTO v_id FROM companies c
  WHERE NOT coalesce(p_distinct, false) AND coalesce(c.is_deleted, false) = false
    AND (lower(btrim(c.name)) = lower(v_name)
         OR (v_host IS NOT NULL AND lower(substring(c.website_url FROM '^https?://(?:www\.)?([^/:?#]+)')) = v_host))
  ORDER BY (lower(btrim(c.name)) = lower(v_name)) DESC, c.created_at
  LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  IF (SELECT count(*) FROM actor_company_origins o WHERE o.user_id = v_uid AND o.created_at > now() - interval '1 day') >= 30 THEN
    RAISE EXCEPTION 'Thirty organisations a day at most' USING ERRCODE = '22023';
  END IF;
  -- Le réseau qui cite l'acteur, seulement si la personne l'administre.
  IF p_guild IS NOT NULL AND NOT public.is_guild_admin(p_guild, v_uid) THEN p_guild := NULL; END IF;

  INSERT INTO companies (id, name, website_url, awaiting_claim, added_by_guild_id)
  VALUES (coalesce(p_id, gen_random_uuid()), v_name, v_site, true, p_guild)
  RETURNING id INTO v_id;
  INSERT INTO actor_company_origins (company_id, user_id, draft_id) VALUES (v_id, v_uid, p_draft);
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.create_actor_company(uuid, text, text, uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_actor_company(uuid, text, text, uuid, uuid, boolean) TO authenticated;
