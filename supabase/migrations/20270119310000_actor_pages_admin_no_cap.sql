-- Fiches d'acteurs : plus de plafond quotidien pour les admins de la plateforme (décision de PA, 2026-12-15).
--
-- create_actor_company (validation d'un dossier d'intégration) et add_assistant_actor (acteur proposé par
-- l'assistant) refusaient plus de 30 fiches d'organisation sans gestionnaire par personne et par 24 h. Le garde-fou
-- reste pour tous les comptes ; les admins et superadmins, qui importent des réseaux entiers (TerritoryLab : 9 fiches
-- d'un coup), n'en ont plus. Le message du plafond est le même dans les deux fonctions, et l'écran le traduit.
-- Seule la condition du plafond change ; le reste des deux fonctions est repris tel quel (mêmes signatures, mêmes
-- droits).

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

  IF NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin'))
     AND (SELECT count(*) FROM actor_company_origins o WHERE o.user_id = v_uid AND o.created_at > now() - interval '1 day') >= 30 THEN
    RAISE EXCEPTION 'Trente fiches par jour au plus' USING ERRCODE = '22023';
  END IF;
  -- Le réseau qui cite l'acteur, seulement si la personne l'administre.
  IF p_guild IS NOT NULL AND NOT public.is_guild_admin(p_guild, v_uid) THEN p_guild := NULL; END IF;

  INSERT INTO companies (id, name, website_url, awaiting_claim, added_by_guild_id)
  VALUES (coalesce(p_id, gen_random_uuid()), v_name, v_site, true, p_guild)
  RETURNING id INTO v_id;
  INSERT INTO actor_company_origins (company_id, user_id, draft_id) VALUES (v_id, v_uid, p_draft);
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.add_assistant_actor(p_proposal_id uuid, p_entity_type text DEFAULT NULL, p_entity_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_p assistant_proposals%ROWTYPE;
  v_name text;
  v_site text;
  v_desc text;
  v_target_guild uuid;
  v_added_by uuid;
  v_role text;
  v_type text;
  v_id uuid;
  v_entity_name text;
  v_created boolean := false;
  v_status text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_p FROM assistant_proposals WHERE id = p_proposal_id AND user_id = v_uid FOR UPDATE;
  IF v_p.id IS NULL OR v_p.kind <> 'acteur' THEN RAISE EXCEPTION 'Proposition introuvable' USING ERRCODE = 'P0002'; END IF;
  IF NOT (v_p.status IN ('pending', 'a_inviter') OR (v_p.status = 'applied' AND v_p.applied_id IS NULL)) THEN
    RAISE EXCEPTION 'Proposition déjà traitée' USING ERRCODE = '22023';
  END IF;

  IF v_p.guild_id IS NOT NULL THEN
    IF NOT public.is_guild_admin(v_p.guild_id, v_uid) THEN
      RAISE EXCEPTION 'Seuls les admins de la guilde ajoutent un acteur à son réseau' USING ERRCODE = '42501';
    END IF;
    v_target_guild := v_p.guild_id;
    v_added_by := v_p.guild_id;
    v_role := CASE WHEN v_p.payload->>'role' = 'network_place' THEN 'network_place' ELSE 'member' END;
  ELSE
    IF NOT public.is_quest_admin(v_p.quest_id, v_uid) THEN
      RAISE EXCEPTION 'Seuls les responsables de la quête la relient à un acteur' USING ERRCODE = '42501';
    END IF;
    v_target_guild := public.quest_primary_guild(v_p.quest_id);
    v_added_by := CASE WHEN v_target_guild IS NOT NULL AND public.is_guild_admin(v_target_guild, v_uid) THEN v_target_guild END;
    v_role := CASE WHEN v_p.payload->>'role' IN ('partner', 'funder', 'sponsor', 'place_concerned') THEN v_p.payload->>'role' ELSE 'partner' END;
  END IF;

  v_name := btrim(regexp_replace(coalesce(v_p.payload->>'title', ''), '\s+', ' ', 'g'));
  v_site := CASE WHEN coalesce(v_p.payload->>'url', '') ~* '^https://[^\s/]+' THEN left(v_p.payload->>'url', 500) END;

  -- La fiche : choisie, connue de l'assistant, ou déjà sur changethegame.
  IF p_entity_id IS NOT NULL THEN
    v_type := upper(coalesce(p_entity_type, ''));
    v_id := p_entity_id;
  ELSIF coalesce(v_p.payload->>'entity_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_type := upper(coalesce(v_p.payload->>'entity_type', ''));
    v_id := (v_p.payload->>'entity_id')::uuid;
  ELSE
    SELECT m.entity_type, m.entity_id INTO v_type, v_id FROM public.actor_entity_match(v_name, v_site, v_target_guild) m;
  END IF;

  IF v_id IS NOT NULL THEN
    IF v_type = 'GUILD' THEN
      SELECT g.name INTO v_entity_name FROM guilds g
      WHERE g.id = v_id AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false);
    ELSIF v_type = 'COMPANY' THEN
      SELECT c.name INTO v_entity_name FROM companies c WHERE c.id = v_id AND NOT coalesce(c.is_deleted, false);
    END IF;
    IF v_entity_name IS NULL THEN RAISE EXCEPTION 'Fiche introuvable' USING ERRCODE = 'P0002'; END IF;
    IF v_type = 'GUILD' AND v_id = v_target_guild THEN
      RAISE EXCEPTION 'Une guilde ne se relie pas à elle-même' USING ERRCODE = '22023';
    END IF;
  ELSE
    -- Absente de changethegame : sa fiche, sans gestionnaire, que la structure revendiquera.
    IF length(v_name) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'Nommez la structure' USING ERRCODE = '22023'; END IF;
    IF NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin'))
     AND (SELECT count(*) FROM actor_company_origins o WHERE o.user_id = v_uid AND o.created_at > now() - interval '1 day') >= 30 THEN
      RAISE EXCEPTION 'Trente fiches par jour au plus' USING ERRCODE = '22023';
    END IF;
    v_desc := CASE WHEN nullif(btrim(coalesce(v_p.source, '')), '') IS NOT NULL
      THEN nullif(btrim(left(coalesce(v_p.payload->>'description', ''), 2000)), '') END;
    INSERT INTO companies (name, website_url, description, awaiting_claim, added_by_guild_id)
    VALUES (v_name, v_site, v_desc, true, v_added_by)
    RETURNING id, name INTO v_id, v_entity_name;
    INSERT INTO actor_company_origins (company_id, user_id, proposal_id) VALUES (v_id, v_uid, v_p.id);
    v_type := 'COMPANY';
    v_created := true;
  END IF;

  IF v_p.guild_id IS NOT NULL THEN
    v_status := public.request_guild_link(v_p.guild_id, v_type, v_id, v_role);
  ELSE
    v_status := public.request_quest_link(v_p.quest_id, v_type, v_id, v_role);
  END IF;

  UPDATE assistant_proposals
  SET status = 'applied', applied_id = v_id, decided_at = coalesce(decided_at, now()),
      payload = payload || jsonb_build_object('entity_type', v_type, 'entity_id', v_id)
  WHERE id = v_p.id;

  RETURN jsonb_build_object('entity_type', v_type, 'entity_id', v_id, 'name', v_entity_name,
    'created', v_created, 'link_status', v_status);
END $$;
