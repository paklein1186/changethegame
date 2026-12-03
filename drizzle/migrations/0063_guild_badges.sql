-- Sièges, étape 8 : chaque guilde définit ses badges.
-- Badges de statut, cartes d'accès et fonctions : ce sont les rôles de la guilde (entity_roles), décrits ici comme dans le
-- Handbook (famille, comment on l'obtient, qui valide, ce qu'il ouvre, durée). Badges d'appartenance : la guilde range les
-- natures d'entité dans ses catégories, pour ne pas mélanger lieux et fondations ; une nature hors catégorie ne peut plus
-- être demandée. Décision de PA (2026-12-03) : l'appartenance ne donne aucun niveau d'accès.
-- Retour en arrière : supabase/rollbacks/20261212090000_guild_badges.sql

-- ---------------------------------------------------------------------------
-- 1. Description des badges de la guilde
-- ---------------------------------------------------------------------------
-- Textes lus par les membres : vides tant que la guilde ne les a pas écrits, jamais remplis d'office.
-- Durée : sans limite, un nombre de mois compté à l'attribution, ou une date de fin choisie à chaque attribution.
-- « Tant que l'adhésion court » reste requires_dues.
ALTER TABLE public.entity_roles
  ADD COLUMN IF NOT EXISTS family text,
  ADD COLUMN IF NOT EXISTS how_obtained text,
  ADD COLUMN IF NOT EXISTS validated_by text,
  ADD COLUMN IF NOT EXISTS opens text,
  ADD COLUMN IF NOT EXISTS duration text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS duration_months smallint;
ALTER TABLE public.entity_roles DROP CONSTRAINT IF EXISTS entity_roles_badge_description;
ALTER TABLE public.entity_roles ADD CONSTRAINT entity_roles_badge_description CHECK (
  (family IS NULL OR family IN ('statut', 'carte', 'fonction'))
  AND char_length(coalesce(how_obtained, '')) <= 160
  AND char_length(coalesce(validated_by, '')) <= 120
  AND char_length(coalesce(opens, '')) <= 300
  AND duration IN ('none', 'months', 'on_assign')
  AND (duration = 'months') = (duration_months IS NOT NULL)
  AND (duration_months IS NULL OR duration_months BETWEEN 1 AND 60)
);
COMMENT ON COLUMN public.entity_roles.family IS 'statut : suit la cotisation ; carte : ouvre une bulle (projet, groupe) ; fonction : réservé à l''équipe';

-- Familles du catalogue (20261128 0047) quand rien n'est encore choisi. Les catégories héritées des packs (Membre lieu,
-- Allié, Partenaire territorial) restent à classer : elles seront converties à part.
UPDATE public.entity_roles SET family = CASE code WHEN 'source' THEN 'fonction' WHEN 'accompagnant' THEN 'carte' WHEN 'actif' THEN 'carte' ELSE 'statut' END
WHERE entity_type = 'guild' AND family IS NULL
  AND code IN ('source', 'observateur', 'citoyen_soutenant', 'membre_sympathisant', 'accompagnant', 'actif', 'effectif');
-- « Actif » demandait déjà une date de fin à l'écran : la base la demande désormais aussi.
UPDATE public.entity_roles SET duration = 'on_assign' WHERE entity_type = 'guild' AND code = 'actif' AND duration = 'none';

-- La durée s'applique à l'attribution. Le serveur (service) peut attribuer sans date : il fixe lui-même la fin.
CREATE OR REPLACE FUNCTION public.apply_role_duration()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  SELECT duration, duration_months INTO r FROM entity_roles WHERE id = NEW.entity_role_id;
  IF NEW.expires_at IS NULL AND r.duration = 'months' THEN
    NEW.expires_at := now() + make_interval(months => r.duration_months);
  ELSIF NEW.expires_at IS NULL AND r.duration = 'on_assign' AND coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '') IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'Ce badge demande une date de fin.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_apply_role_duration ON public.entity_member_roles;
CREATE TRIGGER trg_apply_role_duration BEFORE INSERT ON public.entity_member_roles
  FOR EACH ROW EXECUTE FUNCTION public.apply_role_duration();

-- ---------------------------------------------------------------------------
-- 2. Catégories des badges d'appartenance
-- ---------------------------------------------------------------------------
-- Une nature (entity_kind) dans une seule catégorie par guilde. Sans aucune catégorie, toutes les natures sont acceptées,
-- comme avant. La catégorie n'est pas recopiée dans l'appartenance : elle se lit sur la nature de la fiche.
CREATE TABLE IF NOT EXISTS public.guild_affiliation_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  color text NOT NULL DEFAULT '#64748b' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  natures text[] NOT NULL DEFAULT '{}' CHECK (natures <@ ARRAY['lieu', 'collectif', 'reseau', 'partenaire_territorial', 'association',
    'cooperative', 'acteur_prive', 'acteur_public', 'fondation', 'enseignement', 'autre']::text[]),
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (guild_id, name)
);
CREATE INDEX IF NOT EXISTS idx_guild_affiliation_categories ON public.guild_affiliation_categories (guild_id, sort_order);
ALTER TABLE public.guild_affiliation_categories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_affiliation_categories FROM anon, authenticated;
GRANT SELECT ON public.guild_affiliation_categories TO anon, authenticated;
GRANT ALL ON public.guild_affiliation_categories TO service_role;
-- Réglage public de la guilde, affiché avec les badges. Écriture : save_affiliation_categories seulement.
DROP POLICY IF EXISTS "Anyone reads affiliation categories" ON public.guild_affiliation_categories;
CREATE POLICY "Anyone reads affiliation categories" ON public.guild_affiliation_categories FOR SELECT TO anon, authenticated USING (true);

CREATE OR REPLACE FUNCTION public.affiliation_natures_once()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM guild_affiliation_categories c WHERE c.guild_id = NEW.guild_id AND c.id <> NEW.id AND c.natures && NEW.natures) THEN
    RAISE EXCEPTION 'nature_twice' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_affiliation_natures_once ON public.guild_affiliation_categories;
CREATE TRIGGER trg_affiliation_natures_once BEFORE INSERT OR UPDATE ON public.guild_affiliation_categories
  FOR EACH ROW EXECUTE FUNCTION public.affiliation_natures_once();

-- La guilde accepte-t-elle le badge de cette entité ?
CREATE OR REPLACE FUNCTION public.guild_accepts_entity(p_guild_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT EXISTS (SELECT 1 FROM guild_affiliation_categories WHERE guild_id = p_guild_id)
    OR EXISTS (SELECT 1 FROM guild_affiliation_categories WHERE guild_id = p_guild_id AND public.entity_kind(p_entity_type, p_entity_id) = ANY (natures))
$$;
REVOKE ALL ON FUNCTION public.guild_accepts_entity(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guild_accepts_entity(uuid, text, uuid) TO anon, authenticated, service_role;

-- La catégorie du badge d'une entité dans une guilde : { id, nom, couleur }, ou null.
CREATE OR REPLACE FUNCTION public.affiliation_category(p_guild_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', c.id, 'nom', c.name, 'couleur', c.color) FROM guild_affiliation_categories c
  WHERE c.guild_id = p_guild_id AND public.entity_kind(p_entity_type, p_entity_id) = ANY (c.natures) LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.affiliation_category(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.affiliation_category(uuid, text, uuid) TO anon, authenticated, service_role;

-- Remplace toutes les catégories de la guilde, dans l'ordre donné : [{ id?, name, color, natures[] }]. Admins de la guilde.
CREATE OR REPLACE FUNCTION public.save_affiliation_categories(p_guild_id uuid, p_categories jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT (public.is_guild_admin(p_guild_id, v_uid) OR public.has_role(v_uid, 'admin')) THEN
    RAISE EXCEPTION 'Only guild admins can define badges' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_categories) IS DISTINCT FROM 'array' OR jsonb_array_length(p_categories) > 20 THEN
    RAISE EXCEPTION 'invalid_categories' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('affiliation_categories' || p_guild_id::text, 0));
  DELETE FROM guild_affiliation_categories WHERE guild_id = p_guild_id;
  INSERT INTO guild_affiliation_categories (id, guild_id, name, color, natures, sort_order)
  SELECT coalesce(nullif(x->>'id', '')::uuid, gen_random_uuid()), p_guild_id, btrim(coalesce(x->>'name', '')), coalesce(nullif(x->>'color', ''), '#64748b'),
    ARRAY(SELECT DISTINCT jsonb_array_elements_text(CASE WHEN jsonb_typeof(x->'natures') = 'array' THEN x->'natures' ELSE '[]'::jsonb END)), (n - 1)::int
  FROM jsonb_array_elements(p_categories) WITH ORDINALITY AS t(x, n);
END $$;
REVOKE ALL ON FUNCTION public.save_affiliation_categories(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_affiliation_categories(uuid, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Une nature hors catégorie ne peut plus être demandée ni payée
-- ---------------------------------------------------------------------------
-- request_affiliation (20261206090000) : même fonction, refus « nature_not_accepted » pour un nouveau badge. Un badge déjà
-- confirmé ou demandé n'est pas touché. name_seat_entity passe par elle.
CREATE OR REPLACE FUNCTION public.request_affiliation(p_guild_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_mine boolean; v_status text; v_current text;
BEGIN
  IF v_uid IS NULL OR public.guild_member_level(p_guild_id, v_uid) < 1 THEN
    RAISE EXCEPTION 'Join the guild first' USING ERRCODE = '42501';
  END IF;
  IF NOT coalesce(CASE p_entity_type
    WHEN 'GUILD' THEN p_entity_id <> p_guild_id AND EXISTS (SELECT 1 FROM guilds WHERE id = p_entity_id AND NOT coalesce(is_deleted, false) AND NOT coalesce(is_draft, false))
    WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM companies WHERE id = p_entity_id AND NOT coalesce(is_deleted, false))
  END, false) THEN
    RAISE EXCEPTION 'Entity not found' USING ERRCODE = '22023';
  END IF;
  v_mine := public.is_my_entity(p_entity_type, p_entity_id);
  SELECT CASE WHEN ends_at <= now() THEN 'ended' ELSE status END INTO v_current FROM guild_affiliations
  WHERE guild_id = p_guild_id AND user_id = v_uid AND entity_type = p_entity_type AND entity_id = p_entity_id AND role = 'membre';
  IF v_current = 'validated' OR (v_current = 'pending' AND NOT v_mine) THEN RETURN v_current; END IF;
  IF NOT public.guild_accepts_entity(p_guild_id, p_entity_type, p_entity_id) THEN
    RAISE EXCEPTION 'nature_not_accepted' USING ERRCODE = '22023';
  END IF;
  v_status := CASE WHEN v_mine THEN 'validated' ELSE 'pending' END;

  INSERT INTO guild_affiliations (guild_id, user_id, entity_type, entity_id, status, source, confirmed_by, confirmed_at)
  VALUES (p_guild_id, v_uid, p_entity_type, p_entity_id, v_status, CASE WHEN v_mine THEN 'responsible' ELSE 'request' END,
    CASE WHEN v_mine THEN v_uid END, CASE WHEN v_mine THEN now() END)
  ON CONFLICT (guild_id, user_id, entity_type, entity_id, role) DO UPDATE SET status = EXCLUDED.status, source = EXCLUDED.source,
    confirmed_by = EXCLUDED.confirmed_by, confirmed_at = EXCLUDED.confirmed_at, ends_at = NULL;
  INSERT INTO guild_affiliation_events (guild_id, entity_type, entity_id, action, user_id, actor_user_id)
  VALUES (p_guild_id, p_entity_type, p_entity_id, CASE WHEN v_mine THEN 'accepted' ELSE 'requested' END, v_uid, v_uid);
  RETURN v_status;
END $$;
REVOKE ALL ON FUNCTION public.request_affiliation(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_affiliation(uuid, text, uuid) TO authenticated;

-- can_order_seats (20261208090000) : même fonction, refus pour une entité qui n'a pas encore de sièges dans la guilde.
-- Une entité qui en a garde le droit d'en reprendre si la guilde change ses catégories.
CREATE OR REPLACE FUNCTION public.can_order_seats(p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN NOT coalesce(CASE p_entity_type
      WHEN 'GUILD' THEN p_entity_id <> p_guild_id AND EXISTS (SELECT 1 FROM guilds WHERE id = p_entity_id AND NOT coalesce(is_deleted, false))
      WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM companies WHERE id = p_entity_id AND NOT coalesce(is_deleted, false)) END, false) THEN 'not_found'
    WHEN NOT public.entity_has_seats(p_guild_id, p_entity_type, p_entity_id) AND NOT public.guild_accepts_entity(p_guild_id, p_entity_type, p_entity_id) THEN 'nature_not_accepted'
    WHEN public.entity_referent(p_guild_id, p_entity_type, p_entity_id) = p_user_id THEN 'ok'
    WHEN CASE p_entity_type WHEN 'GUILD' THEN public.is_guild_admin(p_entity_id, p_user_id)
      ELSE public.is_company_admin(p_entity_id, p_user_id) END THEN 'ok'
    WHEN public.entity_referent(p_guild_id, p_entity_type, p_entity_id) IS NOT NULL THEN 'referent_exists'
    -- Son propre virement attendu : le paiement répond « transfer_pending », sans proposer une adhésion individuelle en double.
    WHEN EXISTS (SELECT 1 FROM guild_seat_orders o WHERE o.guild_id = p_guild_id AND o.payer_entity_type = p_entity_type AND o.payer_entity_id = p_entity_id
      AND o.payment_method = 'transfer' AND o.status = 'pending' AND o.ordered_by = p_user_id) THEN 'ok'
    WHEN public.entity_has_seats(p_guild_id, p_entity_type, p_entity_id) THEN 'has_seats'
    ELSE 'ok' END
$$;
REVOKE ALL ON FUNCTION public.can_order_seats(uuid, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_order_seats(uuid, text, uuid, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- 4. Le site de la guilde lit la catégorie de chaque appartenance
-- ---------------------------------------------------------------------------
-- member_seat_profile (20261211090000) : même fonction, avec « categorie » dans chaque appartenance.
CREATE OR REPLACE FUNCTION public.member_seat_profile(p_guild_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH plan AS (
    -- Adhésions en cours ; celle qui dure le plus longtemps fait foi.
    SELECT p.*, coalesce(p.current_period_end, p.membership_expires_at) AS ends, s.id AS seat_id, s.destination, s.payer_entity_type,
      s.payer_entity_id, s.payer_user_id AS seat_payer, o.status AS order_status, o.stripe_subscription_id AS order_sub, o.cancel_at_period_end AS order_cancel
    FROM user_guild_plans p
    LEFT JOIN LATERAL (SELECT c.* FROM guild_membership_codes c WHERE c.guild_id = p.guild_id AND c.redeemed_by_user_id = p.user_id
      AND c.revoked_at IS NULL AND p.stripe_subscription_id IS NOT NULL AND c.stripe_subscription_id = p.stripe_subscription_id
      ORDER BY c.valid_until DESC NULLS FIRST LIMIT 1) s ON true
    LEFT JOIN guild_seat_orders o ON o.id = s.order_id
    WHERE p.guild_id = p_guild_id AND p.user_id = p_user_id AND p.status IN ('active', 'grace', 'past_due')
      AND (coalesce(p.current_period_end, p.membership_expires_at) IS NULL OR coalesce(p.current_period_end, p.membership_expires_at) > now())
    ORDER BY coalesce(p.current_period_end, p.membership_expires_at) DESC NULLS FIRST LIMIT 1
  ), entity AS (
    SELECT a.entity_type, a.entity_id, a.status, a.created_at, a.ends_at,
      coalesce((SELECT g.name FROM guilds g WHERE a.entity_type = 'GUILD' AND g.id = a.entity_id),
        (SELECT c.name FROM companies c WHERE a.entity_type = 'COMPANY' AND c.id = a.entity_id)) AS name,
      (SELECT jsonb_build_object('id', t.id, 'nom', t.name) FROM (
        SELECT gt.territory_id AS id, gt.is_primary FROM guild_territories gt WHERE a.entity_type = 'GUILD' AND gt.guild_id = a.entity_id
        UNION ALL SELECT ct.territory_id, ct.is_primary FROM company_territories ct WHERE a.entity_type = 'COMPANY' AND ct.company_id = a.entity_id
      ) x JOIN territories t ON t.id = x.id ORDER BY x.is_primary DESC LIMIT 1) AS territory,
      EXISTS (SELECT 1 FROM guild_affiliations r WHERE r.guild_id = a.guild_id AND r.user_id = a.user_id AND r.entity_type = a.entity_type
        AND r.entity_id = a.entity_id AND r.role = 'referent') AS is_referent
    FROM guild_affiliations a
    WHERE a.guild_id = p_guild_id AND a.user_id = p_user_id AND a.role = 'membre' AND a.status IN ('validated', 'pending')
      AND (a.ends_at IS NULL OR a.ends_at > now())
  ), lead AS (
    SELECT r.entity_type, r.entity_id,
      coalesce((SELECT g.name FROM guilds g WHERE r.entity_type = 'GUILD' AND g.id = r.entity_id),
        (SELECT c.name FROM companies c WHERE r.entity_type = 'COMPANY' AND c.id = r.entity_id)) AS name,
      count(c.id) AS total, count(c.redeemed_by_user_id) AS taken, max(c.valid_until) AS ends,
      coalesce(bool_or(o.status IN ('active', 'past_due') AND o.stripe_subscription_id LIKE 'sub\_%' AND NOT o.cancel_at_period_end), false) AS renews
    FROM guild_affiliations r
    LEFT JOIN guild_membership_codes c ON c.guild_id = r.guild_id AND c.payer_entity_type = r.entity_type AND c.payer_entity_id = r.entity_id
      AND c.revoked_at IS NULL AND (c.valid_until IS NULL OR c.valid_until > now())
    LEFT JOIN guild_seat_orders o ON o.id = c.order_id
    WHERE r.guild_id = p_guild_id AND r.user_id = p_user_id AND r.role = 'referent'
    GROUP BY r.entity_type, r.entity_id
  )
  SELECT jsonb_build_object(
    'adhesion_par', (SELECT jsonb_build_object(
      'via', CASE WHEN pl.seat_id IS NOT NULL THEN 'siege' ELSE 'personnelle' END,
      'formule', pl.plan_code, 'fin', pl.ends,
      'se_renouvelle', CASE WHEN pl.seat_id IS NOT NULL
        THEN coalesce(pl.order_status IN ('active', 'past_due') AND pl.order_sub LIKE 'sub\_%' AND NOT pl.order_cancel, false)
        ELSE coalesce(pl.status = 'active' AND pl.stripe_subscription_id LIKE 'sub\_%' AND NOT pl.cancel_at_period_end, false) END,
      'siege', CASE WHEN pl.seat_id IS NOT NULL THEN jsonb_build_object('destination', pl.destination,
        'paye_par', CASE WHEN pl.payer_entity_id IS NOT NULL THEN jsonb_build_object('type', 'entite', 'entity_type', pl.payer_entity_type, 'entity_id', pl.payer_entity_id,
            'nom', coalesce((SELECT g.name FROM guilds g WHERE pl.payer_entity_type = 'GUILD' AND g.id = pl.payer_entity_id),
              (SELECT c.name FROM companies c WHERE pl.payer_entity_type = 'COMPANY' AND c.id = pl.payer_entity_id)))
          ELSE jsonb_build_object('type', 'personne', 'nom', (SELECT pr.name FROM profiles pr WHERE pr.user_id = pl.seat_payer LIMIT 1)) END) END
    ) FROM plan pl),
    'appartenances', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'entity_type', e.entity_type, 'entity_id', e.entity_id, 'nom', e.name, 'nature', public.entity_kind(e.entity_type, e.entity_id),
      'categorie', public.affiliation_category(p_guild_id, e.entity_type, e.entity_id),
      'territoire', e.territory, 'statut', CASE WHEN e.status = 'validated' THEN 'validee' ELSE 'en_attente' END,
      'referent', e.is_referent, 'depuis', e.created_at, 'fin', e.ends_at) ORDER BY e.status DESC, e.name) FROM entity e), '[]'::jsonb),
    'referent_de', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'entity_type', l.entity_type, 'entity_id', l.entity_id, 'nom', l.name,
      'sieges', jsonb_build_object('total', l.total, 'occupes', l.taken, 'libres', l.total - l.taken),
      'fin', l.ends, 'se_renouvelle', l.renews) ORDER BY l.name) FROM lead l), '[]'::jsonb)
  )
$$;
REVOKE ALL ON FUNCTION public.member_seat_profile(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_seat_profile(uuid, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
