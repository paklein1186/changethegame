-- Étape 4 du chantier adhésions : parcours « Rejoindre », badges des packs, organisation ou lieu de chaque pack.

-- ---------------------------------------------------------------------------
-- 1. Badges des packs, et ceux que la coordination valide
-- ---------------------------------------------------------------------------
ALTER TABLE public.entity_roles ADD COLUMN IF NOT EXISTS needs_validation boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.entity_roles.needs_validation IS
  'Badge donné par une formule seulement après validation par un admin de la guilde (guild_badge_validations)';

CREATE OR REPLACE FUNCTION public.pack_default_badges(_pack_type text)
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  -- La personne qui paie est toujours adhérente, quel que soit le pack.
  SELECT CASE _pack_type
    WHEN 'adherent' THEN ARRAY['adherent']
    WHEN 'lieu' THEN ARRAY['adherent', 'lieu']
    WHEN 'organisation' THEN ARRAY['adherent', 'lead_organisation']
    WHEN 'reseau' THEN ARRAY['adherent', 'reseau']
    WHEN 'acteur_public' THEN ARRAY['adherent', 'lead_organisation', 'acteur_public']
    WHEN 'acteur_prive' THEN ARRAY['adherent', 'lead_organisation', 'acteur_prive']
  END
$$;

CREATE OR REPLACE FUNCTION public.set_pack_badges()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.pack_type IS NOT NULL AND (
    (TG_OP = 'INSERT' AND coalesce(cardinality(NEW.badge_codes), 0) = 0)
    OR (TG_OP = 'UPDATE' AND NEW.pack_type IS DISTINCT FROM OLD.pack_type)
  ) THEN
    NEW.badge_codes := public.pack_default_badges(NEW.pack_type);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_set_pack_badges ON public.guild_membership_plans;
CREATE TRIGGER trg_set_pack_badges BEFORE INSERT OR UPDATE ON public.guild_membership_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_pack_badges();

-- Crée dans la guilde les badges cités par ses packs ; un badge déjà là garde ses réglages.
CREATE OR REPLACE FUNCTION public.ensure_pack_badges()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.pack_type IS NULL THEN RETURN NULL; END IF;
  INSERT INTO entity_roles (entity_type, entity_id, code, name, color, level, requires_dues, needs_validation, sort_order)
  SELECT 'guild', NEW.guild_id, d.code, d.name, d.color, 2, true, d.validation, d.sort
  FROM (VALUES
    ('adherent', 'Adhérent', '#22c55e', false, 20),
    ('lieu', 'Lieu', '#14b8a6', true, 21),
    ('lead_organisation', 'Lead d''organisation', '#0ea5e9', false, 22),
    ('reseau', 'Réseau', '#6366f1', false, 23),
    ('acteur_public', 'Acteur public', '#f97316', true, 24),
    ('acteur_prive', 'Acteur privé', '#ec4899', false, 25)
  ) AS d(code, name, color, validation, sort)
  WHERE d.code = ANY(NEW.badge_codes)
    AND NOT EXISTS (SELECT 1 FROM entity_roles er WHERE er.entity_type = 'guild' AND er.entity_id = NEW.guild_id AND er.code = d.code);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.ensure_pack_badges() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_ensure_pack_badges ON public.guild_membership_plans;
CREATE TRIGGER trg_ensure_pack_badges AFTER INSERT OR UPDATE ON public.guild_membership_plans
  FOR EACH ROW EXECUTE FUNCTION public.ensure_pack_badges();

-- Packs déjà enregistrés sans badge (étape 2).
UPDATE public.guild_membership_plans SET badge_codes = public.pack_default_badges(pack_type)
  WHERE pack_type IS NOT NULL AND coalesce(cardinality(badge_codes), 0) = 0;

CREATE TABLE IF NOT EXISTS public.guild_badge_validations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  badge_code text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'refused')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (guild_id, user_id, badge_code)
);
ALTER TABLE public.guild_badge_validations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_badge_validations FROM anon, authenticated;
GRANT SELECT ON public.guild_badge_validations TO authenticated;
GRANT ALL ON public.guild_badge_validations TO service_role;
DROP POLICY IF EXISTS "Person and guild admins read badge validations" ON public.guild_badge_validations;
CREATE POLICY "Person and guild admins read badge validations" ON public.guild_badge_validations FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_guild_admin(guild_id, auth.uid()));
-- Écriture : uniquement par sync_plan_badges et decide_pack_request.

-- ---------------------------------------------------------------------------
-- 2. Le titulaire d'un pack : l'organisation ou le lieu, et le territoire déclaré
-- ---------------------------------------------------------------------------
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS registration_number text;
COMMENT ON COLUMN public.companies.registration_number IS 'Numéro d''entreprise, donnée publique ; sert à éviter les doublons';

CREATE TABLE IF NOT EXISTS public.guild_pack_entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  plan_code text NOT NULL,
  entity_type text NOT NULL CHECK (entity_type IN ('GUILD', 'COMPANY')),
  entity_id uuid NOT NULL,
  territory_id uuid REFERENCES public.territories(id) ON DELETE SET NULL,
  territory_scale text CHECK (territory_scale IN ('commune', 'intercommunalite', 'province', 'bassin_de_vie')),
  -- Accord pour apparaître comme soutien territorial.
  show_support boolean NOT NULL DEFAULT false,
  -- Vide si la personne est responsable de l'entité. claim : entité sans responsable. join : elle en a un.
  claim text CHECK (claim IN ('claim', 'join')),
  claim_status text CHECK (claim_status IN ('pending', 'accepted', 'refused')),
  decided_by uuid,
  decided_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (guild_id, user_id, plan_code),
  CHECK ((claim IS NULL) = (claim_status IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_guild_pack_entities_entity ON public.guild_pack_entities (entity_type, entity_id);
ALTER TABLE public.guild_pack_entities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_pack_entities FROM anon, authenticated;
GRANT SELECT ON public.guild_pack_entities TO authenticated;
GRANT ALL ON public.guild_pack_entities TO service_role;
DROP POLICY IF EXISTS "Person, guild admins and entity admins read pack entities" ON public.guild_pack_entities;
CREATE POLICY "Person, guild admins and entity admins read pack entities" ON public.guild_pack_entities FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_guild_admin(guild_id, auth.uid()) OR public.is_my_entity(entity_type, entity_id));
-- Écriture : uniquement par save_pack_entity et decide_pack_request.

-- Une fiche importée et jamais réclamée appartient au compte de l'agent : elle n'a pas de responsable.
CREATE OR REPLACE FUNCTION public.entity_has_responsible(p_entity_type text, p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE p_entity_type
    WHEN 'GUILD' THEN EXISTS (SELECT 1 FROM guilds g WHERE g.id = p_entity_id
      AND NOT (g.auto_created_by_agent_id IS NOT NULL AND g.claimed_at IS NULL))
    WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM companies c WHERE c.id = p_entity_id AND (c.contact_user_id IS NOT NULL
      OR EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id = c.id AND upper(cm.role) IN ('ADMIN', 'OWNER'))))
    ELSE false
  END
$$;
REVOKE ALL ON FUNCTION public.entity_has_responsible(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entity_has_responsible(text, uuid) TO authenticated, service_role;

-- Une formule en cours pour cette personne : sa fin, « infinity » si elle n'en a pas, vide si elle n'est pas active.
CREATE OR REPLACE FUNCTION public.active_plan_end(_guild_id uuid, _user_id uuid, _plan_code text)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(up.current_period_end, up.membership_expires_at, 'infinity')
  FROM user_guild_plans up
  WHERE up.guild_id = _guild_id AND up.user_id = _user_id AND up.plan_code = _plan_code
    AND public.guild_plan_is_active(up.status, coalesce(up.current_period_end, up.membership_expires_at))
$$;
REVOKE ALL ON FUNCTION public.active_plan_end(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.active_plan_end(uuid, uuid, text) TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Badges et liens suivent la formule
-- ---------------------------------------------------------------------------
-- Même règle qu'avant (la plus longue formule active qui porte le badge), sauf pour un badge à valider : il attend.
CREATE OR REPLACE FUNCTION public.sync_plan_badges(_guild_id uuid, _user_id uuid, _plan_code text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role record; v_end timestamptz; v_new uuid; v_ok boolean;
BEGIN
  FOR v_role IN
    SELECT er.id, er.code, er.name, er.needs_validation
    FROM guild_membership_plans p
    JOIN entity_roles er ON er.entity_type = 'guild' AND er.entity_id = p.guild_id AND er.code = ANY(p.badge_codes)
    WHERE p.guild_id = _guild_id AND p.code = _plan_code
  LOOP
    SELECT max(coalesce(up.current_period_end, up.membership_expires_at, 'infinity')) INTO v_end
    FROM user_guild_plans up JOIN guild_membership_plans p ON p.guild_id = up.guild_id AND p.code = up.plan_code
    WHERE up.guild_id = _guild_id AND up.user_id = _user_id AND v_role.code = ANY(p.badge_codes)
      AND public.guild_plan_is_active(up.status, coalesce(up.current_period_end, up.membership_expires_at));

    v_ok := v_end IS NOT NULL;
    IF v_ok AND v_role.needs_validation THEN
      INSERT INTO guild_badge_validations (guild_id, user_id, badge_code) VALUES (_guild_id, _user_id, v_role.code)
        ON CONFLICT (guild_id, user_id, badge_code) DO NOTHING RETURNING id INTO v_new;
      IF v_new IS NOT NULL THEN
        PERFORM notify_entity_admins('GUILD', _guild_id, 'GUILD_BADGE_TO_VALIDATE', 'Badge à valider',
          coalesce((SELECT name FROM profiles WHERE user_id = _user_id), 'Une personne') || ' attend la validation du badge « ' || v_role.name || ' ».');
      END IF;
      v_ok := EXISTS (SELECT 1 FROM guild_badge_validations v
        WHERE v.guild_id = _guild_id AND v.user_id = _user_id AND v.badge_code = v_role.code AND v.status = 'accepted');
    END IF;

    IF v_ok THEN
      INSERT INTO entity_member_roles (entity_role_id, user_id, expires_at)
      VALUES (v_role.id, _user_id, nullif(v_end, 'infinity'))
      ON CONFLICT (entity_role_id, user_id) DO UPDATE SET expires_at = EXCLUDED.expires_at;
    ELSE
      UPDATE entity_member_roles SET expires_at = least(coalesce(expires_at, now()), now())
      WHERE entity_role_id = v_role.id AND user_id = _user_id AND scope_type IS NULL;
    END IF;
  END LOOP;
END $$;

-- Le lien entre la guilde et l'organisation ou le lieu du pack : il apparaît quand tout est validé, et finit avec le pack.
CREATE OR REPLACE FUNCTION public.sync_pack_entity(_guild_id uuid, _user_id uuid, _plan_code text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  h guild_pack_entities%ROWTYPE;
  v_pack text; v_badges text[]; v_link_type text; v_end timestamptz; v_ok boolean; v_name text;
BEGIN
  SELECT * INTO h FROM guild_pack_entities WHERE guild_id = _guild_id AND user_id = _user_id AND plan_code = _plan_code;
  IF h.id IS NULL THEN RETURN; END IF;
  SELECT pack_type, badge_codes INTO v_pack, v_badges FROM guild_membership_plans WHERE guild_id = _guild_id AND code = _plan_code;
  v_link_type := CASE WHEN v_pack = 'lieu' THEN 'network_place'
    WHEN v_pack IN ('acteur_public', 'acteur_prive') AND h.show_support THEN 'territorial_support' ELSE 'member' END;
  v_end := public.active_plan_end(_guild_id, _user_id, _plan_code);

  -- Demande de réclamer ou de rejoindre : envoyée une fois l'adhésion active.
  IF v_end IS NOT NULL AND h.claim_status = 'pending' AND h.notified_at IS NULL THEN
    SELECT CASE h.entity_type WHEN 'GUILD' THEN (SELECT name FROM guilds WHERE id = h.entity_id)
      ELSE (SELECT name FROM companies WHERE id = h.entity_id) END INTO v_name;
    v_name := coalesce((SELECT name FROM profiles WHERE user_id = _user_id), 'Une personne')
      || CASE h.claim WHEN 'claim' THEN ' demande à être responsable de « ' ELSE ' demande à rejoindre « ' END || v_name || ' ».';
    PERFORM notify_entity_admins('GUILD', _guild_id, 'PACK_ENTITY_REQUESTED', 'Demande à examiner', v_name);
    IF h.claim = 'join' THEN
      PERFORM notify_entity_admins(h.entity_type, h.entity_id, 'PACK_ENTITY_REQUESTED', 'Demande à examiner', v_name);
    END IF;
    UPDATE guild_pack_entities SET notified_at = now() WHERE id = h.id;
  END IF;

  v_ok := v_end IS NOT NULL AND coalesce(h.claim_status, 'accepted') = 'accepted' AND NOT EXISTS (
    SELECT 1 FROM entity_roles er
    WHERE er.entity_type = 'guild' AND er.entity_id = _guild_id AND er.code = ANY(v_badges) AND er.needs_validation
      AND NOT EXISTS (SELECT 1 FROM guild_badge_validations v WHERE v.guild_id = _guild_id AND v.user_id = _user_id
                      AND v.badge_code = er.code AND v.status = 'accepted'));

  -- Ancien lien de ce pack : autre entité, autre type de lien, ou conditions plus remplies.
  UPDATE guild_entity_links SET ends_at = least(coalesce(ends_at, now()), now())
  WHERE guild_id = _guild_id AND source_user_id = _user_id AND source_plan_code = _plan_code
    AND (NOT v_ok OR (entity_type, entity_id, link_type) IS DISTINCT FROM (h.entity_type, h.entity_id, v_link_type));
  IF NOT v_ok THEN RETURN; END IF;

  INSERT INTO guild_entity_links AS l (guild_id, entity_type, entity_id, link_type, status, requested_by, created_by,
    ends_at, source_user_id, source_plan_code)
  VALUES (_guild_id, h.entity_type, h.entity_id, v_link_type, 'validated', 'entity', _user_id,
    nullif(v_end, 'infinity'), _user_id, _plan_code)
  ON CONFLICT (guild_id, entity_type, entity_id, link_type) DO UPDATE SET
    -- Suspendu par la guilde : il le reste.
    status = CASE WHEN l.status = 'suspended' THEN l.status ELSE 'validated' END,
    ends_at = EXCLUDED.ends_at, source_user_id = EXCLUDED.source_user_id, source_plan_code = EXCLUDED.source_plan_code
  -- Un lien sans fin, ou tenu plus longtemps par le pack d'une autre personne, n'est pas raccourci.
  WHERE (l.source_user_id = _user_id AND l.source_plan_code = _plan_code)
    OR (l.status = 'pending')
    OR (l.ends_at IS NOT NULL AND (EXCLUDED.ends_at IS NULL OR l.ends_at < EXCLUDED.ends_at));
END $$;
REVOKE ALL ON FUNCTION public.sync_plan_badges(uuid, uuid, text), public.sync_pack_entity(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_plan_badges(uuid, uuid, text), public.sync_pack_entity(uuid, uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.sync_plan_categories()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.sync_plan_badges(NEW.guild_id, NEW.user_id, NEW.plan_code);
  PERFORM public.sync_pack_entity(NEW.guild_id, NEW.user_id, NEW.plan_code);
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Chercher avant de créer
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.norm_entity_name(_s text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT btrim(regexp_replace(translate(lower(coalesce(_s, '')),
    'àáâäãåçèéêëìíîïñòóôöõùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '[^a-z0-9]+', ' ', 'g'))
$$;
CREATE OR REPLACE FUNCTION public.site_host(_url text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT nullif(regexp_replace(lower(btrim(coalesce(_url, ''))), '^(https?://)?(www\.)?([^/:?#]*).*$', '\3'), '')
$$;
CREATE OR REPLACE FUNCTION public.norm_registration_number(_s text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT nullif(regexp_replace(upper(coalesce(_s, '')), '[^A-Z0-9]', '', 'g'), '') $$;

-- Lieux (guildes « lieu physique ») ou organisations qui ressemblent : même site, même numéro, ou nom contenant tous les mots.
-- SECURITY INVOKER voulu : on ne trouve que ce que la personne a le droit de lire.
CREATE OR REPLACE FUNCTION public.search_pack_entities(
  p_entity_type text, p_name text, p_website text DEFAULT NULL, p_number text DEFAULT NULL)
RETURNS TABLE (id uuid, name text, logo_url text, website_url text, town text, same boolean, has_responsible boolean, is_mine boolean)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH q AS (
    SELECT norm_entity_name(p_name) AS n, site_host(p_website) AS host, norm_registration_number(p_number) AS num
  ), found AS (
    SELECT g.id, g.name, g.logo_url, g.website_url, NULL::text AS num,
      (SELECT t.name FROM guild_territories gt JOIN territories t ON t.id = gt.territory_id WHERE gt.guild_id = g.id ORDER BY gt.is_primary DESC LIMIT 1) AS town
    FROM guilds g WHERE p_entity_type = 'GUILD' AND g.is_physical_place AND NOT coalesce(g.is_deleted, false)
    UNION ALL
    SELECT c.id, c.name, c.logo_url, c.website_url, norm_registration_number(c.registration_number),
      (SELECT t.name FROM company_territories ct JOIN territories t ON t.id = ct.territory_id WHERE ct.company_id = c.id ORDER BY ct.is_primary DESC LIMIT 1)
    FROM companies c WHERE p_entity_type = 'COMPANY' AND NOT coalesce(c.is_deleted, false)
  ), scored AS (
    SELECT f.*, (f.num = q.num OR site_host(f.website_url) = q.host OR norm_entity_name(f.name) = q.n) IS TRUE AS same,
      length(q.n) >= 2 AND NOT EXISTS (
        SELECT 1 FROM unnest(string_to_array(q.n, ' ')) w WHERE position(w IN norm_entity_name(f.name)) = 0) AS alike
    FROM found f, q
  )
  SELECT s.id, s.name, s.logo_url, s.website_url, s.town, s.same,
    public.entity_has_responsible(p_entity_type, s.id), public.is_my_entity(p_entity_type, s.id)
  FROM scored s WHERE s.same OR s.alike
  ORDER BY s.same DESC, length(s.name), s.name LIMIT 8
$$;
REVOKE ALL ON FUNCTION public.search_pack_entities(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_pack_entities(text, text, text, text) TO authenticated;

-- Un lieu créé à la main qui est le même que celui d'un agent : même nom, et même site ou même commune.
-- Utilisé par agent-sync, pour relier ce lieu au lieu d'en créer un double.
CREATE OR REPLACE FUNCTION public.find_manual_place(p_name text, p_website text, p_territory_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT g.id FROM guilds g
  WHERE g.is_physical_place AND NOT coalesce(g.is_deleted, false) AND g.auto_created_by_agent_id IS NULL
    AND norm_entity_name(p_name) <> '' AND norm_entity_name(g.name) = norm_entity_name(p_name)
    AND (site_host(g.website_url) = site_host(p_website)
      OR EXISTS (SELECT 1 FROM guild_territories gt WHERE gt.guild_id = g.id AND gt.territory_id = p_territory_id))
    AND NOT EXISTS (SELECT 1 FROM agent_external_refs r WHERE r.entity_type = 'guild' AND r.entity_id = g.id)
  ORDER BY g.id LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.find_manual_place(text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_manual_place(text, text, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Choisir (ou créer) l'organisation ou le lieu d'un pack, avant ou après le paiement
-- ---------------------------------------------------------------------------
-- p_new : {name, website, registration_number}. Renvoie {status: 'saved' | 'duplicate', entity_id, claim}.
CREATE OR REPLACE FUNCTION public.save_pack_entity(
  p_guild_id uuid, p_plan_code text, p_entity_id uuid DEFAULT NULL, p_new jsonb DEFAULT NULL,
  p_territory_id uuid DEFAULT NULL, p_territory_scale text DEFAULT NULL, p_show_support boolean DEFAULT false,
  p_confirm_new boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pack text; v_badges text[]; v_type text; v_entity uuid := p_entity_id; v_claim text;
  v_name text := btrim(coalesce(p_new ->> 'name', ''));
  v_site text := nullif(btrim(coalesce(p_new ->> 'website', '')), '');
  v_number text := norm_registration_number(p_new ->> 'registration_number');
  o guild_pack_entities%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT p.pack_type, p.badge_codes INTO v_pack, v_badges FROM guild_membership_plans p
  WHERE p.guild_id = p_guild_id AND p.code = p_plan_code
    AND (p.active OR public.active_plan_end(p_guild_id, v_uid, p_plan_code) IS NOT NULL);
  IF v_pack IS NULL OR v_pack = 'adherent' THEN RAISE EXCEPTION 'This pack has no organisation or place' USING ERRCODE = '22023'; END IF;
  v_type := CASE v_pack WHEN 'lieu' THEN 'GUILD' ELSE 'COMPANY' END;
  IF v_pack IN ('acteur_public', 'acteur_prive') AND (p_territory_id IS NULL OR p_territory_scale IS NULL) THEN
    RAISE EXCEPTION 'territory_missing' USING ERRCODE = '22023';
  END IF;
  IF p_territory_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM territories WHERE id = p_territory_id AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'territory_missing' USING ERRCODE = '22023';
  END IF;

  IF v_entity IS NULL THEN
    IF char_length(v_name) NOT BETWEEN 2 AND 150 OR char_length(coalesce(v_site, '')) > 300 OR char_length(coalesce(v_number, '')) > 40 THEN
      RAISE EXCEPTION 'name_invalid' USING ERRCODE = '22023';
    END IF;
    IF v_site IS NOT NULL AND v_site !~* '^https?://' THEN v_site := 'https://' || v_site; END IF;
    -- Même numéro d'entreprise : c'est la même organisation. Même nom ou même site : la personne confirme.
    IF EXISTS (SELECT 1 FROM companies c WHERE v_type = 'COMPANY' AND NOT coalesce(c.is_deleted, false)
               AND norm_registration_number(c.registration_number) = v_number)
       OR (NOT p_confirm_new AND EXISTS (SELECT 1 FROM search_pack_entities(v_type, v_name, v_site, v_number) s WHERE s.same)) THEN
      RETURN jsonb_build_object('status', 'duplicate');
    END IF;
    IF v_type = 'GUILD' THEN
      INSERT INTO guilds (name, website_url, type, created_by_user_id, is_physical_place, is_draft, is_approved)
      VALUES (v_name, v_site, 'GUILD', v_uid, true, false, false) RETURNING id INTO v_entity;
      INSERT INTO guild_members (guild_id, user_id, role) SELECT v_entity, v_uid, 'ADMIN'
        WHERE NOT EXISTS (SELECT 1 FROM guild_members WHERE guild_id = v_entity AND user_id = v_uid);
      INSERT INTO guild_territories (guild_id, territory_id, is_primary) SELECT v_entity, p_territory_id, true WHERE p_territory_id IS NOT NULL;
    ELSE
      INSERT INTO companies (name, website_url, registration_number, contact_user_id)
      VALUES (v_name, v_site, v_number, v_uid) RETURNING id INTO v_entity;
      INSERT INTO company_members (company_id, user_id, role) VALUES (v_entity, v_uid, 'ADMIN');
      INSERT INTO company_territories (company_id, territory_id, is_primary) SELECT v_entity, p_territory_id, true WHERE p_territory_id IS NOT NULL;
    END IF;
  ELSE
    IF v_entity = p_guild_id OR NOT (CASE v_type
      WHEN 'GUILD' THEN EXISTS (SELECT 1 FROM guilds g WHERE g.id = v_entity AND g.is_physical_place AND NOT coalesce(g.is_deleted, false))
      ELSE EXISTS (SELECT 1 FROM companies c WHERE c.id = v_entity AND NOT coalesce(c.is_deleted, false)) END) THEN
      RAISE EXCEPTION 'Entity not found' USING ERRCODE = '22023';
    END IF;
    v_claim := CASE WHEN public.is_my_entity(v_type, v_entity) THEN NULL
      WHEN public.entity_has_responsible(v_type, v_entity) THEN 'join' ELSE 'claim' END;
  END IF;

  SELECT * INTO o FROM guild_pack_entities WHERE guild_id = p_guild_id AND user_id = v_uid AND plan_code = p_plan_code FOR UPDATE;
  INSERT INTO guild_pack_entities AS h (guild_id, user_id, plan_code, entity_type, entity_id, territory_id, territory_scale, show_support, claim, claim_status)
  VALUES (p_guild_id, v_uid, p_plan_code, v_type, v_entity, p_territory_id, p_territory_scale, coalesce(p_show_support, false), v_claim,
    CASE WHEN v_claim IS NOT NULL THEN 'pending' END)
  ON CONFLICT (guild_id, user_id, plan_code) DO UPDATE SET
    entity_type = EXCLUDED.entity_type, entity_id = EXCLUDED.entity_id, territory_id = EXCLUDED.territory_id,
    territory_scale = EXCLUDED.territory_scale, show_support = EXCLUDED.show_support,
    -- Une décision déjà prise sur la même entité reste valable.
    claim = CASE WHEN h.entity_id = EXCLUDED.entity_id AND h.claim_status IN ('accepted', 'refused') THEN h.claim ELSE EXCLUDED.claim END,
    claim_status = CASE WHEN h.entity_id = EXCLUDED.entity_id AND h.claim_status IN ('accepted', 'refused') THEN h.claim_status ELSE EXCLUDED.claim_status END,
    decided_by = CASE WHEN h.entity_id = EXCLUDED.entity_id THEN h.decided_by END,
    decided_at = CASE WHEN h.entity_id = EXCLUDED.entity_id THEN h.decided_at END,
    notified_at = CASE WHEN h.entity_id = EXCLUDED.entity_id THEN h.notified_at END;

  -- Autre lieu, autre organisation ou autre territoire : la coordination vérifie à nouveau.
  IF o.id IS NOT NULL AND (o.entity_id, o.territory_id, o.territory_scale) IS DISTINCT FROM (v_entity, p_territory_id, p_territory_scale) THEN
    DELETE FROM guild_badge_validations WHERE guild_id = p_guild_id AND user_id = v_uid AND badge_code = ANY(v_badges);
  END IF;
  PERFORM public.sync_plan_badges(p_guild_id, v_uid, p_plan_code);
  PERFORM public.sync_pack_entity(p_guild_id, v_uid, p_plan_code);
  RETURN (SELECT jsonb_build_object('status', 'saved', 'entity_id', entity_id, 'claim', claim, 'claim_status', claim_status)
          FROM guild_pack_entities WHERE guild_id = p_guild_id AND user_id = v_uid AND plan_code = p_plan_code);
END $$;
REVOKE ALL ON FUNCTION public.save_pack_entity(uuid, text, uuid, jsonb, uuid, text, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_pack_entity(uuid, text, uuid, jsonb, uuid, text, boolean, boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Valider ou refuser
-- ---------------------------------------------------------------------------
-- badge : un admin de la guilde. claim : un admin de la guilde (entité sans responsable).
-- join : le responsable de l'entité, ou un admin de la guilde si l'entité y est déjà reliée.
CREATE OR REPLACE FUNCTION public.decide_pack_request(p_kind text, p_id uuid, p_accept boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status text := CASE WHEN p_accept THEN 'accepted' ELSE 'refused' END;
  b guild_badge_validations%ROWTYPE; h guild_pack_entities%ROWTYPE;
  v_plan text; v_label text; v_agent uuid; v_allowed boolean;
BEGIN
  IF v_uid IS NULL OR p_accept IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;

  IF p_kind = 'badge' THEN
    SELECT * INTO b FROM guild_badge_validations WHERE id = p_id FOR UPDATE;
    IF b.id IS NULL OR NOT public.is_guild_admin(b.guild_id, v_uid) THEN RAISE EXCEPTION 'Request not found' USING ERRCODE = '42501'; END IF;
    UPDATE guild_badge_validations SET status = v_status, decided_by = v_uid, decided_at = now() WHERE id = b.id;
    FOR v_plan IN SELECT up.plan_code FROM user_guild_plans up JOIN guild_membership_plans p ON p.guild_id = up.guild_id AND p.code = up.plan_code
      WHERE up.guild_id = b.guild_id AND up.user_id = b.user_id AND b.badge_code = ANY(p.badge_codes)
    LOOP
      PERFORM public.sync_plan_badges(b.guild_id, b.user_id, v_plan);
      PERFORM public.sync_pack_entity(b.guild_id, b.user_id, v_plan);
    END LOOP;
    SELECT name INTO v_label FROM entity_roles WHERE entity_type = 'guild' AND entity_id = b.guild_id AND code = b.badge_code;
    INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
    VALUES (b.user_id, 'GUILD_BADGE_DECIDED', CASE WHEN p_accept THEN 'Badge validé' ELSE 'Badge non validé' END,
      '« ' || coalesce(v_label, b.badge_code) || ' »' || CASE WHEN p_accept THEN ' est actif.' ELSE ' n''a pas été validé. Votre adhésion reste active.' END,
      'GUILD', b.guild_id::text, '/rejoindre/' || b.guild_id);
    RETURN;
  END IF;

  IF p_kind <> 'entity' THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE = '22023'; END IF;
  SELECT * INTO h FROM guild_pack_entities WHERE id = p_id AND claim_status = 'pending' FOR UPDATE;
  v_allowed := h.id IS NOT NULL AND CASE h.claim
    WHEN 'claim' THEN public.is_guild_admin(h.guild_id, v_uid)
    ELSE public.is_my_entity(h.entity_type, h.entity_id)
      OR (h.entity_type = 'COMPANY' AND EXISTS (SELECT 1 FROM companies WHERE id = h.entity_id AND contact_user_id = v_uid))
      OR (public.is_guild_admin(h.guild_id, v_uid) AND EXISTS (
        SELECT 1 FROM guild_entity_links l WHERE l.guild_id = h.guild_id AND l.entity_type = h.entity_type AND l.entity_id = h.entity_id
          AND l.status = 'validated' AND (l.ends_at IS NULL OR l.ends_at > now())))
    END;
  IF NOT coalesce(v_allowed, false) THEN RAISE EXCEPTION 'Request not found' USING ERRCODE = '42501'; END IF;
  -- Seul un pack payé donne un droit sur une organisation ou un lieu.
  IF p_accept AND public.active_plan_end(h.guild_id, h.user_id, h.plan_code) IS NULL THEN
    RAISE EXCEPTION 'plan_inactive' USING ERRCODE = '22023';
  END IF;

  IF p_accept AND h.claim = 'claim' THEN
    IF public.entity_has_responsible(h.entity_type, h.entity_id) THEN RAISE EXCEPTION 'already_claimed' USING ERRCODE = '22023'; END IF;
    IF h.entity_type = 'GUILD' THEN
      SELECT a.agent_user_id INTO v_agent FROM guilds g JOIN agents a ON a.id = g.auto_created_by_agent_id WHERE g.id = h.entity_id;
      UPDATE guild_members SET role = 'ADMIN' WHERE guild_id = h.entity_id AND user_id = h.user_id;
      IF NOT FOUND THEN INSERT INTO guild_members (guild_id, user_id, role) VALUES (h.entity_id, h.user_id, 'ADMIN'); END IF;
      DELETE FROM guild_members WHERE guild_id = h.entity_id AND user_id = v_agent;
      UPDATE guilds SET claimed_at = now(), claimed_by = h.user_id, created_by_user_id = h.user_id WHERE id = h.entity_id;
    ELSE
      UPDATE company_members SET role = 'ADMIN' WHERE company_id = h.entity_id AND user_id = h.user_id;
      IF NOT FOUND THEN INSERT INTO company_members (company_id, user_id, role) VALUES (h.entity_id, h.user_id, 'ADMIN'); END IF;
      UPDATE companies SET contact_user_id = h.user_id WHERE id = h.entity_id;
    END IF;
    -- Les autres demandes sur la même entité s'adressent maintenant à son responsable.
    UPDATE guild_pack_entities SET claim = 'join', notified_at = NULL
      WHERE entity_type = h.entity_type AND entity_id = h.entity_id AND id <> h.id AND claim_status = 'pending';
    PERFORM public.sync_pack_entity(x.guild_id, x.user_id, x.plan_code) FROM guild_pack_entities x
      WHERE x.entity_type = h.entity_type AND x.entity_id = h.entity_id AND x.id <> h.id AND x.claim_status = 'pending';
  ELSIF p_accept THEN
    IF h.entity_type = 'GUILD' THEN
      INSERT INTO guild_members (guild_id, user_id, role) SELECT h.entity_id, h.user_id, 'MEMBER'
        WHERE NOT EXISTS (SELECT 1 FROM guild_members WHERE guild_id = h.entity_id AND user_id = h.user_id);
    ELSE
      INSERT INTO company_members (company_id, user_id, role) SELECT h.entity_id, h.user_id, 'MEMBER'
        WHERE NOT EXISTS (SELECT 1 FROM company_members WHERE company_id = h.entity_id AND user_id = h.user_id);
    END IF;
  END IF;

  UPDATE guild_pack_entities SET claim_status = v_status, decided_by = v_uid, decided_at = now() WHERE id = h.id;
  PERFORM public.sync_pack_entity(h.guild_id, h.user_id, h.plan_code);
  SELECT CASE h.entity_type WHEN 'GUILD' THEN (SELECT name FROM guilds WHERE id = h.entity_id) ELSE (SELECT name FROM companies WHERE id = h.entity_id) END INTO v_label;
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  VALUES (h.user_id, 'PACK_ENTITY_DECIDED', CASE WHEN p_accept THEN 'Demande acceptée' ELSE 'Demande refusée' END,
    'Votre demande concernant « ' || v_label || ' » a été ' || CASE WHEN p_accept THEN 'acceptée.' ELSE 'refusée. Votre adhésion reste active.' END,
    'GUILD', h.guild_id::text, '/rejoindre/' || h.guild_id);
END $$;
REVOKE ALL ON FUNCTION public.decide_pack_request(text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_pack_request(text, uuid, boolean) TO authenticated;

-- Réclamation directe d'une fiche importée (bannière de la guilde) : refusée tant qu'une autre personne, adhérente,
-- attend la décision de la coordination sur cette fiche. Le reste est inchangé.
CREATE OR REPLACE FUNCTION public.claim_auto_guild(p_guild_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  g public.guilds%ROWTYPE;
  agent_uid uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT * INTO g FROM public.guilds WHERE id = p_guild_id FOR UPDATE;
  IF NOT FOUND OR g.auto_created_by_agent_id IS NULL OR g.claimed_at IS NOT NULL OR g.is_deleted THEN
    RAISE EXCEPTION 'guild is not claimable';
  END IF;
  IF EXISTS (SELECT 1 FROM guild_pack_entities h WHERE h.entity_type = 'GUILD' AND h.entity_id = p_guild_id
             AND h.user_id <> auth.uid() AND h.claim = 'claim' AND h.claim_status = 'pending'
             AND public.active_plan_end(h.guild_id, h.user_id, h.plan_code) IS NOT NULL) THEN
    RAISE EXCEPTION 'claim_pending' USING ERRCODE = '22023';
  END IF;
  SELECT agent_user_id INTO agent_uid FROM public.agents WHERE id = g.auto_created_by_agent_id;
  IF EXISTS (SELECT 1 FROM public.guild_members WHERE guild_id = p_guild_id AND user_id = auth.uid()) THEN
    UPDATE public.guild_members SET role = 'ADMIN' WHERE guild_id = p_guild_id AND user_id = auth.uid();
  ELSE
    INSERT INTO public.guild_members (guild_id, user_id, role) VALUES (p_guild_id, auth.uid(), 'ADMIN');
  END IF;
  IF agent_uid IS NOT NULL THEN
    DELETE FROM public.guild_members WHERE guild_id = p_guild_id AND user_id = agent_uid;
  END IF;
  UPDATE public.guilds SET claimed_at = now(), claimed_by = auth.uid(), created_by_user_id = auth.uid() WHERE id = p_guild_id;
END $$;
REVOKE ALL ON FUNCTION public.claim_auto_guild(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_auto_guild(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. Page d'entrée de la guilde (« Je veux rejoindre … ») : {title, intro, return_sites}
-- ---------------------------------------------------------------------------
ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS join_page jsonb;
COMMENT ON COLUMN public.guilds.join_page IS 'Textes de la page /rejoindre/<guilde> : title, intro, return_sites (autres sites où le retour est permis)';

NOTIFY pgrst, 'reload schema';
