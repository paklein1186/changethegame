-- Étape 1 du chantier « adhésions, packs et onboarding » : entités liées à une guilde.

-- ---------------------------------------------------------------------------
-- 1. Table de liens : une organisation, un lieu, une guilde ou un territoire « dans » la guilde
-- ---------------------------------------------------------------------------
-- Les partenariats (type « partenaire ») restent dans partnerships : ils sont réciproques, et déjà lus par les pages
-- de guilde, les co-hôtes, les sites et le graphe. Ici, uniquement les liens qui rattachent une entité à la guilde.
CREATE TABLE IF NOT EXISTS public.guild_entity_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('GUILD', 'COMPANY', 'TERRITORY')),
  entity_id uuid NOT NULL,
  link_type text NOT NULL CHECK (link_type IN ('member', 'territorial_support', 'network_place')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'validated', 'suspended')),
  -- Qui a demandé le lien : l'autre côté doit accepter.
  requested_by text NOT NULL DEFAULT 'guild' CHECK (requested_by IN ('guild', 'entity')),
  created_by uuid,
  -- Passé cette date, le lien ne se voit plus, sans tâche planifiée. Vide : sans fin.
  ends_at timestamptz,
  -- Le pack qui a créé le lien (formule de la personne qui paie) ; écrit par le serveur seulement.
  source_user_id uuid,
  source_plan_code text,
  from_pack boolean GENERATED ALWAYS AS (source_plan_code IS NOT NULL) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (guild_id, entity_type, entity_id, link_type),
  CHECK (NOT (entity_type = 'GUILD' AND entity_id = guild_id)),
  -- Un territoire ne peut être que soutenu.
  CHECK (entity_type <> 'TERRITORY' OR link_type = 'territorial_support')
);
CREATE INDEX IF NOT EXISTS idx_guild_entity_links_entity ON public.guild_entity_links (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_guild_entity_links_source ON public.guild_entity_links (guild_id, source_user_id, source_plan_code)
  WHERE source_plan_code IS NOT NULL;

DROP TRIGGER IF EXISTS update_guild_entity_links_updated_at ON public.guild_entity_links;
CREATE TRIGGER update_guild_entity_links_updated_at BEFORE UPDATE ON public.guild_entity_links
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- La personne connectée est-elle responsable de cette entité ? Un territoire n'a pas de responsable.
CREATE OR REPLACE FUNCTION public.is_my_entity(p_entity_type text, p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE p_entity_type
    WHEN 'GUILD' THEN public.is_guild_admin(p_entity_id, auth.uid())
    WHEN 'COMPANY' THEN public.is_company_admin(p_entity_id, auth.uid())
    ELSE false
  END
$$;
REVOKE ALL ON FUNCTION public.is_my_entity(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_my_entity(text, uuid) TO anon, authenticated, service_role;

-- Lecture : liens validés et en cours pour tous, si la guilde est lisible ; tous les liens pour les deux côtés.
-- Qui paie et avec quelle formule (source_*, created_by) n'est jamais lisible depuis l'application.
ALTER TABLE public.guild_entity_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_entity_links FROM anon, authenticated;
GRANT SELECT (id, guild_id, entity_type, entity_id, link_type, status, requested_by, ends_at, from_pack, created_at)
  ON public.guild_entity_links TO anon, authenticated;
GRANT ALL ON public.guild_entity_links TO service_role;
DROP POLICY IF EXISTS "Guild entity links are readable" ON public.guild_entity_links;
CREATE POLICY "Guild entity links are readable" ON public.guild_entity_links FOR SELECT USING (
  (status = 'validated' AND (ends_at IS NULL OR ends_at > now())
    AND EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND coalesce(g.is_deleted, false) = false))
  OR public.is_guild_admin(guild_id, auth.uid())
  OR public.is_my_entity(entity_type, entity_id)
);
-- Écriture : uniquement par les deux fonctions ci-dessous, ou par le serveur (packs).

-- ---------------------------------------------------------------------------
-- 2. Demander un lien, puis l'accepter, le suspendre ou le retirer
-- ---------------------------------------------------------------------------
-- Prévient les responsables d'un côté du lien (jamais la personne qui agit).
CREATE OR REPLACE FUNCTION public.notify_entity_admins(
  p_entity_type text, p_entity_id uuid, p_type text, p_title text, p_body text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT a.user_id, p_type, p_title, p_body, p_entity_type, p_entity_id::text,
         CASE WHEN p_entity_type = 'GUILD' THEN '/guilds/' ELSE '/companies/' END || p_entity_id::text || '/settings?tab=partnerships'
  FROM (
    SELECT gm.user_id FROM guild_members gm
    WHERE p_entity_type = 'GUILD' AND gm.guild_id = p_entity_id AND gm.role = 'ADMIN'::guild_member_role
    UNION
    SELECT cm.user_id FROM company_members cm
    WHERE p_entity_type = 'COMPANY' AND cm.company_id = p_entity_id AND upper(cm.role) IN ('ADMIN', 'OWNER')
  ) a
  WHERE a.user_id IS DISTINCT FROM auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.notify_entity_admins(text, uuid, text, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.request_guild_link(
  p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_link_type text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_guild_side boolean := public.is_guild_admin(p_guild_id, auth.uid());
  v_entity_side boolean := public.is_my_entity(p_entity_type, p_entity_id);
  v_guild_name text;
  v_entity_name text;
  v_has_responsible boolean := false;
  v_side text;
  v_status text;
  v_link guild_entity_links%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT (v_guild_side OR v_entity_side) THEN
    RAISE EXCEPTION 'Only an admin of the guild or of the entity can link them' USING ERRCODE = '42501';
  END IF;

  SELECT name INTO v_guild_name FROM guilds WHERE id = p_guild_id AND coalesce(is_deleted, false) = false;
  IF v_guild_name IS NULL THEN RAISE EXCEPTION 'Guild not found'; END IF;

  IF p_entity_type = 'GUILD' THEN
    SELECT g.name, g.created_by_user_id IS NOT NULL
        OR EXISTS (SELECT 1 FROM guild_members gm WHERE gm.guild_id = g.id AND gm.role = 'ADMIN'::guild_member_role)
        OR EXISTS (SELECT 1 FROM guild_admin_entities e WHERE e.guild_id = g.id)
      INTO v_entity_name, v_has_responsible
      FROM guilds g WHERE g.id = p_entity_id AND coalesce(g.is_deleted, false) = false;
  ELSIF p_entity_type = 'COMPANY' THEN
    SELECT c.name, EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id = c.id AND upper(cm.role) IN ('ADMIN', 'OWNER'))
      INTO v_entity_name, v_has_responsible
      FROM companies c WHERE c.id = p_entity_id AND coalesce(c.is_deleted, false) = false;
  ELSIF p_entity_type = 'TERRITORY' THEN
    SELECT name INTO v_entity_name FROM territories WHERE id = p_entity_id AND coalesce(is_deleted, false) = false;
  END IF;
  IF v_entity_name IS NULL THEN RAISE EXCEPTION 'Entity not found'; END IF;

  v_side := CASE WHEN v_guild_side THEN 'guild' ELSE 'entity' END;
  -- Validé tout de suite si la personne est responsable des deux côtés, ou si l'entité n'a pas de responsable.
  v_status := CASE WHEN v_guild_side AND (v_entity_side OR NOT v_has_responsible) THEN 'validated' ELSE 'pending' END;

  INSERT INTO guild_entity_links (guild_id, entity_type, entity_id, link_type, status, requested_by, created_by)
  VALUES (p_guild_id, p_entity_type, p_entity_id, p_link_type, v_status, v_side, auth.uid())
  ON CONFLICT (guild_id, entity_type, entity_id, link_type) DO NOTHING
  RETURNING * INTO v_link;

  IF v_link.id IS NULL THEN
    SELECT * INTO v_link FROM guild_entity_links
      WHERE guild_id = p_guild_id AND entity_type = p_entity_type AND entity_id = p_entity_id AND link_type = p_link_type
      FOR UPDATE;
    -- Suspendu par la guilde : seul un admin de la guilde peut le rétablir (decide_guild_link).
    IF v_link.status = 'suspended' THEN RAISE EXCEPTION 'This link is suspended' USING ERRCODE = '42501'; END IF;
    IF v_link.status = 'validated' AND (v_link.ends_at IS NULL OR v_link.ends_at > now()) THEN RETURN 'validated'; END IF;
    IF v_link.status = 'pending' THEN
      -- L'autre côté avait déjà demandé ce lien : les deux sont d'accord.
      IF v_status <> 'validated' AND v_link.requested_by = v_side THEN RETURN 'pending'; END IF;
      UPDATE guild_entity_links SET status = 'validated' WHERE id = v_link.id;
      v_status := 'validated';
    ELSE
      -- Lien arrivé à sa fin : nouvelle demande, détachée du pack d'origine.
      UPDATE guild_entity_links
        SET status = v_status, requested_by = v_side, created_by = auth.uid(), ends_at = NULL,
            source_user_id = NULL, source_plan_code = NULL
        WHERE id = v_link.id;
    END IF;
  END IF;

  IF v_side = 'guild' THEN
    PERFORM notify_entity_admins(p_entity_type, p_entity_id,
      CASE WHEN v_status = 'pending' THEN 'GUILD_LINK_REQUESTED' ELSE 'GUILD_LINK_VALIDATED' END,
      CASE WHEN v_status = 'pending' THEN 'Demande de lien' ELSE 'Lien validé' END,
      CASE WHEN v_status = 'pending' THEN '« ' || v_guild_name || ' » propose de relier « ' || v_entity_name || ' » à sa communauté.'
           ELSE '« ' || v_entity_name || ' » est maintenant reliée à « ' || v_guild_name || ' ».' END);
  ELSE
    PERFORM notify_entity_admins('GUILD', p_guild_id,
      CASE WHEN v_status = 'pending' THEN 'GUILD_LINK_REQUESTED' ELSE 'GUILD_LINK_VALIDATED' END,
      CASE WHEN v_status = 'pending' THEN 'Demande de lien' ELSE 'Lien validé' END,
      CASE WHEN v_status = 'pending' THEN '« ' || v_entity_name || ' » demande à être reliée à « ' || v_guild_name || ' ».'
           ELSE '« ' || v_entity_name || ' » est maintenant reliée à « ' || v_guild_name || ' ».' END);
  END IF;
  RETURN v_status;
END $$;
REVOKE ALL ON FUNCTION public.request_guild_link(uuid, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_guild_link(uuid, text, uuid, text) TO authenticated;

-- accept : le côté qui n'a pas demandé. suspend et resume : la guilde. remove : l'un ou l'autre
-- (refuser une demande, la retirer, ou mettre fin au lien) ; un lien créé par un pack se suspend, il ne s'efface pas.
CREATE OR REPLACE FUNCTION public.decide_guild_link(p_link_id uuid, p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_link guild_entity_links%ROWTYPE;
  v_guild_side boolean;
  v_entity_side boolean;
  v_allowed boolean;
BEGIN
  SELECT * INTO v_link FROM guild_entity_links WHERE id = p_link_id FOR UPDATE;
  v_guild_side := v_link.id IS NOT NULL AND public.is_guild_admin(v_link.guild_id, auth.uid());
  v_entity_side := v_link.id IS NOT NULL AND public.is_my_entity(v_link.entity_type, v_link.entity_id);
  IF auth.uid() IS NULL OR NOT (v_guild_side OR v_entity_side) THEN
    RAISE EXCEPTION 'Link not found' USING ERRCODE = '42501';
  END IF;

  v_allowed := CASE p_action
    WHEN 'accept' THEN v_link.status = 'pending'
      AND CASE v_link.requested_by WHEN 'guild' THEN v_entity_side ELSE v_guild_side END
    WHEN 'suspend' THEN v_guild_side AND v_link.status = 'validated'
    WHEN 'resume' THEN v_guild_side AND v_link.status = 'suspended'
    -- Une entité suspendue ne peut pas effacer son lien pour en redemander un neuf.
    WHEN 'remove' THEN NOT v_link.from_pack AND (v_guild_side OR v_link.status <> 'suspended')
    ELSE false
  END;
  IF NOT v_allowed THEN RAISE EXCEPTION 'This action is not allowed on this link' USING ERRCODE = '42501'; END IF;

  IF p_action = 'remove' THEN
    DELETE FROM guild_entity_links WHERE id = p_link_id;
    RETURN;
  END IF;
  UPDATE guild_entity_links SET status = CASE WHEN p_action = 'suspend' THEN 'suspended' ELSE 'validated' END WHERE id = p_link_id;

  IF p_action = 'accept' THEN
    IF v_link.requested_by = 'guild' THEN
      PERFORM notify_entity_admins('GUILD', v_link.guild_id, 'GUILD_LINK_VALIDATED', 'Lien validé', 'Votre demande de lien a été acceptée.');
    ELSE
      PERFORM notify_entity_admins(v_link.entity_type, v_link.entity_id, 'GUILD_LINK_VALIDATED', 'Lien validé', 'Votre demande de lien a été acceptée.');
    END IF;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.decide_guild_link(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_guild_link(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Partenariats : chaque côté ne décide que de ce qui lui revient
-- ---------------------------------------------------------------------------
-- Une demande part toujours en attente, et seul le côté sollicité l'accepte ou la refuse.
CREATE OR REPLACE FUNCTION public.guard_partnership_decision()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Appels du serveur (clé de service, tâches planifiées) : pas de personne connectée.
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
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
