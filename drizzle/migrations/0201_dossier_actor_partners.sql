-- Acteurs d'un dossier : partenaires validés et visibles dans le réseau de la guilde (décision de PA, 2026-12-15).
--
-- Le dossier Territory Lab a créé 11 fiches d'acteurs : 2 seulement apparaissaient, en « non confirmé », parce qu'un
-- lien de quête vers une fiche sans gestionnaire attendait un accord que personne ne pouvait donner, et 9 n'étaient
-- reliées à rien (aucune quête du dossier ne les nommait). PA : « valide tous les acteurs partenaires » et
-- « certainement dans le réseau d'une guilde ».
--
-- 1. request_quest_link : un partenaire (link_type partner) sans gestionnaire (entity_awaiting_claim) est validé tout
--    de suite quand un responsable de la quête le relie. Financeurs, mécènes et lieux concernés attendent toujours
--    l'accord de l'entité, parce qu'ils engagent davantage. Une fois la fiche revendiquée, ses gestionnaires retirent
--    le lien s'ils ne sont pas d'accord (decide_guild_link, remove), comme avant.
-- 2. link_dossier_actor(guilde, type, id) : un acteur que le dossier ne relie à aucune quête devient partenaire de la
--    guilde porteuse (partnerships, ACCEPTED, lu par guild_network dans la section partenaires). Seulement par un
--    admin de la guilde, et seulement si la personne gère aussi l'entité ou si l'entité n'a pas de gestionnaire :
--    une structure gérée n'est jamais déclarée partenaire sans son accord (renvoie 'skipped').
--    La garde des partenariats (guard_partnership_decision) l'accepte à ces mêmes conditions ; toute autre demande
--    part toujours en attente.
-- 3. Rattrapage : les liens de quête partenaires en attente vers une fiche sans gestionnaire sont validés ; les fiches
--    d'acteurs créées par un dossier (actor_company_origins.draft_id), sans gestionnaire et reliées à rien, deviennent
--    partenaires de la guilde qui les a ajoutées ; une telle fiche qui porte le nom d'une guilde existante (la relance
--    du dossier Territory Lab a recréé Ceebios et l'Institut des futurs souhaitables en organisations) est retirée
--    (is_deleted) et c'est la guilde qui devient partenaire.
-- Annulation : supabase/rollbacks/20270119320000_dossier_actor_partners.sql (fonctions seulement ; les liens validés
-- et les partenariats créés restent, ils se retirent depuis Réglages → Partenariats).

-- ---------------------------------------------------------------------------
-- 1. request_quest_link
-- ---------------------------------------------------------------------------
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
  -- Validé tout de suite si la personne est responsable des deux côtés, ou, pour un partenaire, si l'entité n'a
  -- encore personne pour répondre (fiche sans gestionnaire ; décision de PA, 2026-12-15).
  v_status := CASE WHEN v_quest_side AND (v_entity_side
      OR (p_link_type = 'partner' AND public.entity_awaiting_claim(p_entity_type, p_entity_id))) THEN 'validated' ELSE 'pending' END;

  INSERT INTO guild_entity_links (guild_id, quest_id, entity_type, entity_id, link_type, status, requested_by, created_by)
  VALUES (v_guild, p_quest_id, p_entity_type, p_entity_id, p_link_type, v_status, v_side, auth.uid())
  ON CONFLICT (quest_id, entity_type, entity_id, link_type) WHERE quest_id IS NOT NULL DO NOTHING
  RETURNING * INTO v_link;

  IF v_link.id IS NULL THEN
    SELECT * INTO v_link FROM guild_entity_links
      WHERE quest_id = p_quest_id AND entity_type = p_entity_type AND entity_id = p_entity_id AND link_type = p_link_type
      FOR UPDATE;
    -- L'autre côté avait déjà demandé ce lien : les deux sont d'accord.
    IF v_link.status = 'pending' AND (v_link.requested_by <> v_side OR v_status = 'validated') THEN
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

-- ---------------------------------------------------------------------------
-- 2. link_dossier_actor
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.link_dossier_actor(p_guild_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ok boolean;
  v_status text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_guild_admin(p_guild_id, v_uid) THEN
    RAISE EXCEPTION 'Seuls les admins de la guilde y relient un acteur' USING ERRCODE = '42501';
  END IF;
  IF p_entity_type NOT IN ('GUILD', 'COMPANY') THEN RAISE EXCEPTION 'Type d''entité inconnu' USING ERRCODE = '22023'; END IF;
  IF p_entity_type = 'GUILD' AND p_entity_id = p_guild_id THEN RETURN 'skipped'; END IF;
  SELECT CASE WHEN p_entity_type = 'GUILD'
    THEN EXISTS (SELECT 1 FROM guilds g WHERE g.id = p_entity_id AND NOT coalesce(g.is_deleted, false))
    ELSE EXISTS (SELECT 1 FROM companies c WHERE c.id = p_entity_id AND NOT coalesce(c.is_deleted, false)) END
    INTO v_ok;
  IF NOT v_ok THEN RAISE EXCEPTION 'Entité introuvable' USING ERRCODE = 'P0002'; END IF;

  -- Déjà partenaires (dans un sens ou dans l'autre) : rien à refaire.
  SELECT p.status INTO v_status FROM partnerships p
  WHERE p.status IN ('PENDING', 'ACCEPTED')
    AND ((p.from_entity_type = 'GUILD' AND p.from_entity_id = p_guild_id AND p.to_entity_type = p_entity_type AND p.to_entity_id = p_entity_id)
      OR (p.to_entity_type = 'GUILD' AND p.to_entity_id = p_guild_id AND p.from_entity_type = p_entity_type AND p.from_entity_id = p_entity_id))
  LIMIT 1;
  IF v_status IS NOT NULL THEN RETURN lower(v_status); END IF;

  -- Une structure qui a des gestionnaires décide elle-même : jamais déclarée partenaire sans son accord.
  IF NOT (public.is_my_entity(p_entity_type, p_entity_id) OR public.entity_awaiting_claim(p_entity_type, p_entity_id)) THEN
    RETURN 'skipped';
  END IF;

  INSERT INTO partnerships (from_entity_type, from_entity_id, to_entity_type, to_entity_id, status, partnership_type, created_by_user_id)
  VALUES ('GUILD', p_guild_id, p_entity_type, p_entity_id, 'ACCEPTED', 'ALLY', v_uid)
  ON CONFLICT DO NOTHING;
  RETURN 'accepted';
END $$;
REVOKE ALL ON FUNCTION public.link_dossier_actor(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_dossier_actor(uuid, text, uuid) TO authenticated;

-- La garde des partenariats accepte cette déclaration directe, et seulement elle.
CREATE OR REPLACE FUNCTION public.guard_partnership_decision()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Appels du serveur (clé de service, tâches planifiées) : pas de personne connectée.
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    -- Exception (décision de PA, 2026-12-15) : un admin d'une guilde la déclare partenaire d'une entité qu'il gère
    -- aussi, ou d'une fiche sans gestionnaire (personne ne pourrait répondre) ; ses gestionnaires, une fois la fiche
    -- revendiquée, l'annulent s'ils ne sont pas d'accord.
    IF NEW.status = 'ACCEPTED' AND NEW.from_entity_type = 'GUILD' AND NEW.created_by_user_id = auth.uid()
       AND public.is_guild_admin(NEW.from_entity_id, auth.uid())
       AND (public.is_my_entity(NEW.to_entity_type, NEW.to_entity_id)
            OR public.entity_awaiting_claim(NEW.to_entity_type, NEW.to_entity_id)) THEN
      RETURN NEW;
    END IF;
    IF NEW.status <> 'PENDING' THEN
      RAISE EXCEPTION 'A partnership starts as a pending request' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW.from_entity_type, NEW.from_entity_id, NEW.to_entity_type, NEW.to_entity_id, NEW.created_by_user_id)
     IS DISTINCT FROM (OLD.from_entity_type, OLD.from_entity_id, OLD.to_entity_type, OLD.to_entity_id, OLD.created_by_user_id) THEN
    RAISE EXCEPTION 'The two sides of a partnership cannot change' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status IN ('ACCEPTED', 'DECLINED') THEN
      IF OLD.status <> 'PENDING' OR NOT public.is_my_entity(NEW.to_entity_type, NEW.to_entity_id) THEN
        RAISE EXCEPTION 'Only the invited side can answer a partnership request' USING ERRCODE = '42501';
      END IF;
    ELSIF NEW.status <> 'CANCELLED' THEN
      RAISE EXCEPTION 'Send a new partnership request instead' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_partnership_decision ON public.partnerships;
CREATE TRIGGER trg_guard_partnership_decision BEFORE INSERT OR UPDATE ON public.partnerships
  FOR EACH ROW EXECUTE FUNCTION public.guard_partnership_decision();

-- ---------------------------------------------------------------------------
-- 3. Rattrapage
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_links int;
  v_dupes int := 0;
  v_partners int := 0;
  r record;
BEGIN
  -- a. Liens de quête partenaires en attente vers une fiche sans gestionnaire, demandés par la quête.
  UPDATE guild_entity_links l SET status = 'validated'
  WHERE l.quest_id IS NOT NULL AND l.status = 'pending' AND l.link_type = 'partner' AND l.requested_by = 'guild'
    AND public.entity_awaiting_claim(l.entity_type, l.entity_id);
  GET DIAGNOSTICS v_links = ROW_COUNT;

  -- b. Fiches d'acteurs d'un dossier, sans gestionnaire, reliées à rien : partenaires de la guilde qui les a ajoutées
  --    (si la personne qui les a créées l'administre), ou, quand une guilde porte déjà ce nom, cette guilde à leur place.
  FOR r IN
    SELECT c.id AS company_id, c.added_by_guild_id AS guild_id, o.user_id,
      (SELECT g.id FROM guilds g
        WHERE public.norm_entity_name(g.name) = public.norm_entity_name(c.name)
          AND g.id <> c.added_by_guild_id AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
        ORDER BY g.created_at LIMIT 1) AS same_guild
    FROM companies c
    JOIN actor_company_origins o ON o.company_id = c.id AND o.draft_id IS NOT NULL
    WHERE coalesce(c.awaiting_claim, false) AND NOT coalesce(c.is_deleted, false) AND c.added_by_guild_id IS NOT NULL
      AND public.is_guild_admin(c.added_by_guild_id, o.user_id)
      AND NOT EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id = c.id)
      AND NOT EXISTS (SELECT 1 FROM guild_entity_links l WHERE l.entity_type = 'COMPANY' AND l.entity_id = c.id)
      AND NOT EXISTS (SELECT 1 FROM partnerships p WHERE (p.from_entity_type = 'COMPANY' AND p.from_entity_id = c.id)
                                                     OR (p.to_entity_type = 'COMPANY' AND p.to_entity_id = c.id))
  LOOP
    IF r.same_guild IS NOT NULL THEN
      UPDATE companies SET is_deleted = true WHERE id = r.company_id;
      v_dupes := v_dupes + 1;
      -- Déjà partenaire d'une de ses quêtes : il paraît déjà dans le réseau, pas une seconde fois.
      CONTINUE WHEN EXISTS (SELECT 1 FROM guild_entity_links l
        WHERE l.guild_id = r.guild_id AND l.entity_type = 'GUILD' AND l.entity_id = r.same_guild);
      INSERT INTO partnerships (from_entity_type, from_entity_id, to_entity_type, to_entity_id, status, partnership_type, created_by_user_id)
      VALUES ('GUILD', r.guild_id, 'GUILD', r.same_guild, 'ACCEPTED', 'ALLY', r.user_id)
      ON CONFLICT DO NOTHING;
    ELSE
      INSERT INTO partnerships (from_entity_type, from_entity_id, to_entity_type, to_entity_id, status, partnership_type, created_by_user_id)
      VALUES ('GUILD', r.guild_id, 'COMPANY', r.company_id, 'ACCEPTED', 'ALLY', r.user_id)
      ON CONFLICT DO NOTHING;
    END IF;
    v_partners := v_partners + 1;
  END LOOP;

  RAISE NOTICE 'Acteurs de dossier : % liens de quête validés, % fiches reliées à leur guilde (dont % doublons de guilde retirés)',
    v_links, v_partners, v_dupes;
END $$;
