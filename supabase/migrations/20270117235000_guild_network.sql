-- Le réseau d'une guilde, visible (demandes de PA, 2026-12-14) :
-- « dans Réseau mettre les individus impliqués, mais aussi […] RaYonne qui est une des écoles de la guilde Être […] et
-- autres partenaires également » ; et, pour les acteurs que l'assistant listait « à inviter » : « Pourquoi ne pas créer
-- les entités directement ? […] Attendre de les inviter les invisibilise. » puis « il faut un clic, pas de
-- l'automatique absolu ».
--
-- 1. guild_network(_guild_id) : tout ce à quoi une guilde est reliée, en une requête (SECURITY INVOKER : chaque ligne
--    passe les règles de lecture de la personne ; une quête cachée, ses liens et son équipe restent cachés) :
--    structure porteuse, membres du réseau, partenaires (partenariats acceptés, liens des quêtes de la guilde, quêtes
--    d'autres guildes où elle est nommée), soutiens territoriaux, réseaux dont elle fait partie, et les personnes
--    engagées dans ses quêtes sans en être membres.
-- 2. Un lien de guilde en attente vers une fiche d'organisation sans gestionnaire (companies.awaiting_claim) se lit
--    publiquement : la structure n'a encore personne pour l'accepter, et la cacher l'invisibiliserait. L'écran le
--    marque « à confirmer par la structure ». Tout autre lien en attente reste privé.
-- 3. Les acteurs proposés par l'assistant ne sont plus seulement « à inviter » : d'un clic de la personne
--    (add_assistant_actor), la fiche existante est reprise (même nom normalisé ou même site, guilde ou organisation),
--    sinon une fiche d'organisation est créée sans gestionnaire, comme celles d'un dossier d'intégration, puis reliée
--    au réseau (ou à la quête). Jamais sans un clic : enregistrer une proposition ne crée rien. Les acteurs déjà
--    « invités » à l'ancienne (status applied sans applied_id) reçoivent le même bouton ; la fiche créée s'inscrit
--    alors dans applied_id et payload, sans changer leur statut.
-- Annulation : supabase/rollbacks/20270117235000_guild_network.sql

-- ---------------------------------------------------------------------------
-- 2. Lecture des liens : les liens en attente vers une fiche sans gestionnaire sont publics
-- ---------------------------------------------------------------------------
-- Repris de 20261225090000_quest_classes_register.sql, une clause en plus.
DROP POLICY IF EXISTS "Guild entity links are readable" ON public.guild_entity_links;
CREATE POLICY "Guild entity links are readable" ON public.guild_entity_links FOR SELECT USING (
  (status = 'validated' AND (ends_at IS NULL OR ends_at > now())
    AND EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND coalesce(g.is_deleted, false) = false)
    AND (quest_id IS NULL OR public.can_access_quest(quest_id)))
  -- Ajoutée par le réseau, à confirmer par la structure, qui n'a encore personne pour le faire.
  OR (status = 'pending' AND quest_id IS NULL AND entity_type = 'COMPANY' AND (ends_at IS NULL OR ends_at > now())
    AND EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND coalesce(g.is_deleted, false) = false)
    AND EXISTS (SELECT 1 FROM public.companies c WHERE c.id = entity_id AND c.awaiting_claim AND coalesce(c.is_deleted, false) = false))
  OR (quest_id IS NULL AND public.is_guild_admin(guild_id, auth.uid()))
  OR (quest_id IS NOT NULL AND public.is_quest_admin(quest_id, auth.uid()))
  OR public.is_my_entity(entity_type, entity_id)
);

-- ---------------------------------------------------------------------------
-- 1. Le réseau d'une guilde
-- ---------------------------------------------------------------------------
-- section : holder · member · partner · territorial · belongs_to (structures) ; person (personnes des quêtes).
-- relation : le type de lien (member, network_place, holder, territorial_support, partner, funder, sponsor,
-- place_concerned), « partnership » pour un partenariat, le niveau au registre pour une personne.
-- via : own_quest (une quête de la guilde), their_quest (la quête d'une autre guilde qui nomme celle-ci).
-- Seules les colonnes ouvertes de guild_entity_links sont lues (droits par colonne).
CREATE OR REPLACE FUNCTION public.guild_network(_guild_id uuid)
RETURNS TABLE (section text, relation text, entity_type text, entity_id uuid, name text, logo_url text, kind text,
  awaiting_claim boolean, link_status text, quest_id uuid, quest_title text, via text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH links AS (
    SELECT l.guild_id, l.quest_id, l.entity_type, l.entity_id, l.link_type, l.status,
      CASE WHEN l.guild_id = _guild_id THEN 'guild' ELSE 'entity' END AS side
    FROM guild_entity_links l
    WHERE (l.guild_id = _guild_id OR (l.entity_type = 'GUILD' AND l.entity_id = _guild_id))
      AND (l.ends_at IS NULL OR l.ends_at > now())
      AND (l.status = 'validated'
           OR (l.status = 'pending' AND l.quest_id IS NULL AND l.guild_id = _guild_id AND l.entity_type = 'COMPANY'
               AND EXISTS (SELECT 1 FROM companies c WHERE c.id = l.entity_id AND c.awaiting_claim)))
  ),
  structures AS (
    SELECT
      CASE WHEN x.quest_id IS NOT NULL THEN 'partner'
           WHEN x.side = 'entity' THEN 'belongs_to'
           WHEN x.link_type = 'holder' THEN 'holder'
           WHEN x.link_type = 'territorial_support' THEN 'territorial'
           ELSE 'member' END AS section,
      x.link_type AS relation,
      CASE WHEN x.side = 'guild' THEN x.entity_type ELSE 'GUILD' END AS etype,
      CASE WHEN x.side = 'guild' THEN x.entity_id ELSE x.guild_id END AS eid,
      x.status, x.quest_id,
      CASE WHEN x.quest_id IS NULL THEN NULL WHEN x.side = 'guild' THEN 'own_quest' ELSE 'their_quest' END AS via
    FROM links x
    UNION ALL
    SELECT 'partner', 'partnership',
      CASE WHEN p.from_entity_type = 'GUILD' AND p.from_entity_id = _guild_id THEN p.to_entity_type ELSE p.from_entity_type END,
      CASE WHEN p.from_entity_type = 'GUILD' AND p.from_entity_id = _guild_id THEN p.to_entity_id ELSE p.from_entity_id END,
      'validated', NULL::uuid, NULL::text
    FROM partnerships p
    WHERE p.status = 'ACCEPTED'
      AND ((p.from_entity_type = 'GUILD' AND p.from_entity_id = _guild_id) OR (p.to_entity_type = 'GUILD' AND p.to_entity_id = _guild_id))
  )
  SELECT s.section, s.relation, s.etype, s.eid, n.name, n.logo_url, n.kind, n.awaiting_claim, s.status, s.quest_id, q.title, s.via
  FROM structures s
  JOIN LATERAL (
    SELECT g.name::text AS name, g.logo_url::text AS logo_url, g.type::text AS kind, false AS awaiting_claim
    FROM guilds g WHERE s.etype = 'GUILD' AND g.id = s.eid AND g.id <> _guild_id
      AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
    UNION ALL
    SELECT c.name::text, c.logo_url::text, c.org_type::text, coalesce(c.awaiting_claim, false)
    FROM companies c WHERE s.etype = 'COMPANY' AND c.id = s.eid AND NOT coalesce(c.is_deleted, false)
    UNION ALL
    SELECT t.name::text, t.logo_url::text, NULL::text, false
    FROM territories t WHERE s.etype = 'TERRITORY' AND t.id = s.eid AND NOT coalesce(t.is_deleted, false)
  ) n ON true
  LEFT JOIN quests q ON q.id = s.quest_id AND NOT coalesce(q.is_deleted, false)
  -- Le lien d'une quête que la personne ne voit pas ne se montre pas.
  WHERE s.quest_id IS NULL OR q.id IS NOT NULL

  UNION ALL
  -- Les personnes engagées dans les quêtes de la guilde sans en être membres. quest_participants se lit avec le
  -- contenu de la quête (can_access_quest) : l'équipe d'une quête cachée reste cachée. Les « suivi » regardent la
  -- quête sans y être engagés ; un visiteur sans compte ne reçoit aucune personne.
  SELECT 'person', coalesce(qp.access_level, lower(qp.role)), 'USER', qp.user_id, pp.name::text, pp.avatar_url::text,
    NULL::text, false, 'validated', q.id, q.title, 'own_quest'
  FROM quest_participants qp
  JOIN quests q ON q.id = qp.quest_id
  JOIN profiles_public pp ON pp.user_id = qp.user_id
  WHERE auth.uid() IS NOT NULL
    AND (q.guild_id = _guild_id OR EXISTS (
      SELECT 1 FROM quest_hosts h WHERE h.quest_id = q.id AND upper(h.entity_type) = 'GUILD' AND h.entity_id = _guild_id))
    AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
    AND (qp.ends_at IS NULL OR qp.ends_at > now())
    AND coalesce(qp.access_level, '') <> 'suivi'
    AND upper(coalesce(qp.status, 'ACCEPTED')) NOT IN ('PENDING', 'INVITED', 'REQUESTED', 'DECLINED', 'REJECTED', 'LEFT', 'REMOVED')
    AND NOT EXISTS (SELECT 1 FROM guild_members gm WHERE gm.guild_id = _guild_id AND gm.user_id = qp.user_id)
$$;
REVOKE ALL ON FUNCTION public.guild_network(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guild_network(uuid) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Les acteurs de l'assistant : repris ou créés, d'un clic
-- ---------------------------------------------------------------------------
ALTER TABLE public.actor_company_origins ADD COLUMN IF NOT EXISTS proposal_id uuid;

-- La fiche qui correspond à un acteur : même nom normalisé, sinon même site (un site d'hébergement partagé ne prouve
-- rien, voir site_host) ; une guilde avant une organisation de même nom, la plus ancienne d'abord. Jamais la guilde
-- qui reçoit l'acteur. Pas de droits propres : appelée par add_assistant_actor.
CREATE OR REPLACE FUNCTION public.actor_entity_match(p_name text, p_url text, p_exclude_guild uuid DEFAULT NULL)
RETURNS TABLE (entity_type text, entity_id uuid, name text)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH k AS (SELECT public.norm_entity_name(p_name) AS n, public.site_host(p_url) AS h),
  cands AS (
    SELECT 'GUILD'::text AS etype, g.id, g.name::text AS name, public.norm_entity_name(g.name) = k.n AS by_name, g.created_at
    FROM guilds g, k
    WHERE NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false) AND g.id IS DISTINCT FROM p_exclude_guild
      AND ((length(k.n) >= 2 AND public.norm_entity_name(g.name) = k.n) OR (k.h IS NOT NULL AND public.site_host(g.website_url) = k.h))
    UNION ALL
    SELECT 'COMPANY', c.id, c.name::text, public.norm_entity_name(c.name) = k.n, c.created_at
    FROM companies c, k
    WHERE NOT coalesce(c.is_deleted, false)
      AND ((length(k.n) >= 2 AND public.norm_entity_name(c.name) = k.n) OR (k.h IS NOT NULL AND public.site_host(c.website_url) = k.h))
  )
  SELECT c.etype, c.id, c.name FROM cands c ORDER BY c.by_name DESC, (c.etype = 'GUILD') DESC, c.created_at LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.actor_entity_match(text, text, uuid) FROM PUBLIC, anon, authenticated;

-- Pour l'écran : les acteurs de la personne encore sans fiche reliée, la fiche qui leur correspond déjà (même règle,
-- avec ses droits de lecture) et si elle peut les ajouter (admin de la guilde, responsable de la quête).
CREATE OR REPLACE FUNCTION public.my_assistant_actor_matches()
RETURNS TABLE (proposal_id uuid, entity_type text, entity_id uuid, name text, can_add boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH mine AS MATERIALIZED (
    SELECT p.id, p.guild_id, p.quest_id, public.norm_entity_name(p.payload->>'title') AS n,
      public.site_host(p.payload->>'url') AS h, coalesce(p.guild_id, public.quest_primary_guild(p.quest_id)) AS target_guild
    FROM assistant_proposals p
    WHERE p.user_id = auth.uid() AND p.kind = 'acteur' AND p.payload->>'entity_id' IS NULL
      AND (p.status IN ('pending', 'a_inviter') OR (p.status = 'applied' AND p.applied_id IS NULL))
  ),
  cands AS MATERIALIZED (
    SELECT 'GUILD'::text AS etype, g.id, g.name::text AS name, public.norm_entity_name(g.name) AS n,
      public.site_host(g.website_url) AS h, g.created_at
    FROM guilds g
    WHERE EXISTS (SELECT 1 FROM mine) AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
    UNION ALL
    SELECT 'COMPANY', c.id, c.name::text, public.norm_entity_name(c.name), public.site_host(c.website_url), c.created_at
    FROM companies c
    WHERE EXISTS (SELECT 1 FROM mine) AND NOT coalesce(c.is_deleted, false)
  ),
  hits AS (
    SELECT DISTINCT ON (m.id) m.id AS pid, c.etype, c.id AS eid, c.name
    FROM mine m
    JOIN cands c ON (length(m.n) >= 2 AND c.n = m.n) OR (m.h IS NOT NULL AND c.h = m.h)
    WHERE NOT (c.etype = 'GUILD' AND c.id IS NOT DISTINCT FROM m.target_guild)
    ORDER BY m.id, (c.n = m.n) DESC, (c.etype = 'GUILD') DESC, c.created_at
  )
  SELECT m.id, h.etype, h.eid, h.name,
    CASE WHEN m.guild_id IS NOT NULL THEN public.is_guild_admin(m.guild_id, auth.uid())
         ELSE public.is_quest_admin(m.quest_id, auth.uid()) END
  FROM mine m LEFT JOIN hits h ON h.pid = m.id
$$;
REVOKE ALL ON FUNCTION public.my_assistant_actor_matches() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_assistant_actor_matches() TO authenticated;

-- Ajouter un acteur proposé, d'un clic de la personne qui a reçu la proposition :
--   - sur une guilde, si elle l'administre (lien member, ou network_place pour un lieu) ; sur une quête, si elle en
--     est responsable (lien partner, funder, sponsor ou place_concerned) ;
--   - la fiche choisie à l'écran (p_entity_type / p_entity_id), sinon celle que l'assistant a trouvée, sinon celle
--     qui correspond (actor_entity_match) : une fiche n'est jamais créée deux fois ;
--   - sinon une fiche d'organisation sans gestionnaire, comme create_actor_company (30 par jour au plus, toutes
--     origines confondues ; le réseau qui l'ajoute seulement s'il est administré par la personne ; une description
--     seulement si la proposition en porte une avec sa source ; ni logo ni image) ;
--   - puis le lien, par request_guild_link / request_quest_link (mêmes règles d'accord) ;
--   - puis la proposition : publiée avec l'id de la fiche ; un acteur déjà marqué « invité » garde son statut et reçoit
--     l'id (applied_id, payload).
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
    IF (SELECT count(*) FROM actor_company_origins o WHERE o.user_id = v_uid AND o.created_at > now() - interval '1 day') >= 30 THEN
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
REVOKE ALL ON FUNCTION public.add_assistant_actor(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_assistant_actor(uuid, text, uuid) TO authenticated;

-- Un acteur marqué « invité » à l'ancienne, toujours sans fiche, peut aussi être écarté de la liste.
-- Repris de 20270115160000_assistant_watch.sql, une transition en plus.
CREATE OR REPLACE FUNCTION public.guard_assistant_proposal()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_settings record;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'pending' AND NEW.status IN ('applied', 'auto_applied', 'dismissed', 'a_inviter'))
    OR (OLD.status = 'a_inviter' AND NEW.status IN ('applied', 'dismissed'))
    OR (OLD.status = 'applied' AND NEW.status = 'dismissed' AND OLD.kind = 'acteur' AND OLD.applied_id IS NULL)) THEN
    RAISE EXCEPTION 'Proposition déjà traitée' USING ERRCODE = '22023';
  END IF;
  IF NEW.status = 'pending' AND (NEW.applied_id IS NOT NULL OR NEW.decided_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Une proposition à traiter n''a pas de décision' USING ERRCODE = '22023';
  END IF;
  IF NEW.status = 'auto_applied' AND OLD.status = 'pending' THEN
    SELECT auto_kinds, auto_internal INTO v_settings FROM assistant_settings WHERE user_id = NEW.user_id;
    IF NEW.kind IN ('projet', 'acteur') OR v_settings IS NULL OR NOT (NEW.kind = ANY(v_settings.auto_kinds))
       OR (NEW.source_visibility = 'interne' AND NOT v_settings.auto_internal) THEN
      RAISE EXCEPTION 'Cette proposition attend l''accord de la personne' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NEW.status NOT IN ('pending', 'a_inviter') AND NEW.decided_at IS NULL THEN NEW.decided_at := now(); END IF;
  RETURN NEW;
END $$;

NOTIFY pgrst, 'reload schema';
