-- Annule 20270116170000 : retire la recherche et rend à create_actor_company sa signature de 20270116160000.
DROP FUNCTION IF EXISTS public.search_integration_entities(text, text[]);
DROP FUNCTION IF EXISTS public.create_actor_company(uuid, text, text, uuid, uuid, boolean);
CREATE OR REPLACE FUNCTION public.create_actor_company(
  p_draft uuid, p_name text, p_website text DEFAULT NULL, p_guild uuid DEFAULT NULL, p_id uuid DEFAULT NULL)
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
  -- Déjà sur changethegame (même nom, ou même site) : la fiche existante, jamais une seconde.
  SELECT c.id INTO v_id FROM companies c
  WHERE coalesce(c.is_deleted, false) = false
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
REVOKE ALL ON FUNCTION public.create_actor_company(uuid, text, text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_actor_company(uuid, text, text, uuid, uuid) TO authenticated;
