-- Sièges, étape 4 : page « Rejoindre », entité cherchée avant d'être créée, « qui je représente », demandes à examiner.
-- Retour en arrière : supabase/rollbacks/20261208090000_join_onboarding.sql

ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS join_page jsonb;
COMMENT ON COLUMN public.guilds.join_page IS 'Page /rejoindre/<guilde> : title, intro, return_sites (autres sites où le retour est permis)';
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS registration_number text;
COMMENT ON COLUMN public.companies.registration_number IS 'Numéro d''entreprise, donnée publique ; sert à éviter les doublons';

-- ---------------------------------------------------------------------------
-- 1. Chercher avant de créer
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.norm_entity_name(_s text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT btrim(regexp_replace(translate(replace(lower(coalesce(_s, '')), 'œ', 'oe'),
    'àáâäãåçèéêëìíîïñòóôöõùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '[^a-z0-9]+', ' ', 'g'))
$$;
-- Une page Facebook ou un site hébergé partage son domaine avec des milliers d'autres : il ne prouve rien.
CREATE OR REPLACE FUNCTION public.site_host(_url text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN h ~ '(^|\.)(facebook|instagram|linkedin|twitter|x|youtube|linktr|google|framer)\.(com|ee|be|fr|app)$' THEN NULL ELSE nullif(h, '') END
  FROM (SELECT regexp_replace(lower(btrim(coalesce(_url, ''))), '^(https?://)?(www\.)?([^/:?#]*).*$', '\3') AS h) x
$$;
CREATE OR REPLACE FUNCTION public.norm_registration_number(_s text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT nullif(regexp_replace(upper(coalesce(_s, '')), '[^A-Z0-9]', '', 'g'), '') $$;

-- L'entité a-t-elle déjà des sièges payés dans cette guilde, ou un virement attendu ?
CREATE OR REPLACE FUNCTION public.entity_has_seats(p_guild_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM guild_membership_codes s WHERE s.guild_id = p_guild_id AND s.payer_entity_type = p_entity_type
      AND s.payer_entity_id = p_entity_id AND s.revoked_at IS NULL AND (s.valid_until IS NULL OR s.valid_until > now()))
    OR EXISTS (SELECT 1 FROM guild_seat_orders o WHERE o.guild_id = p_guild_id AND o.payer_entity_type = p_entity_type
      AND o.payer_entity_id = p_entity_id AND o.payment_method = 'transfer' AND o.status = 'pending')
$$;
REVOKE ALL ON FUNCTION public.entity_has_seats(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entity_has_seats(uuid, text, uuid) TO authenticated, service_role;

-- Le référent est la personne qui souhaite payer la cotisation de l'entité. Si l'entité a déjà un référent ou des sièges, seuls
-- son référent et le responsable de sa fiche en commandent d'autres ; les autres utilisent un jeton ou adhèrent pour eux-mêmes.
CREATE OR REPLACE FUNCTION public.can_order_seats(p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN NOT coalesce(CASE p_entity_type
      WHEN 'GUILD' THEN p_entity_id <> p_guild_id AND EXISTS (SELECT 1 FROM guilds WHERE id = p_entity_id AND NOT coalesce(is_deleted, false))
      WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM companies WHERE id = p_entity_id AND NOT coalesce(is_deleted, false)) END, false) THEN 'not_found'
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

-- Qui paie devient référent s'il n'y en a pas (20261206090000). En plus ici : si l'adhésion de l'entité a expiré, un admin de sa
-- fiche qui la paie à nouveau remplace l'ancien référent. Sans ces droits, la commande est refusée avant (can_order_seats).
CREATE OR REPLACE FUNCTION public.referent_from_payment(p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_user_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_referent uuid; v_previous uuid; v_rows int;
BEGIN
  -- Une décision à la fois par entité : deux paiements simultanés ne nomment pas deux référents.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guild_id::text || p_entity_type || p_entity_id::text, 0));
  v_referent := public.entity_referent(p_guild_id, p_entity_type, p_entity_id);
  IF v_referent = p_user_id THEN RETURN v_referent; END IF;
  -- Adhésion de l'entité expirée, payée à nouveau par un admin de sa fiche. Les sièges de la commande encore « pending » sont
  -- ceux de ce paiement : ils ne comptent pas.
  IF v_referent IS NOT NULL AND (CASE p_entity_type WHEN 'GUILD' THEN public.is_guild_admin(p_entity_id, p_user_id)
      ELSE public.is_company_admin(p_entity_id, p_user_id) END)
    AND NOT EXISTS (SELECT 1 FROM guild_membership_codes s LEFT JOIN guild_seat_orders o ON o.id = s.order_id
      WHERE s.guild_id = p_guild_id AND s.payer_entity_type = p_entity_type AND s.payer_entity_id = p_entity_id
        AND s.revoked_at IS NULL AND (s.valid_until IS NULL OR s.valid_until > now()) AND o.status IS DISTINCT FROM 'pending') THEN
    v_previous := v_referent;
    v_referent := NULL;
    DELETE FROM guild_affiliations WHERE guild_id = p_guild_id AND entity_type = p_entity_type AND entity_id = p_entity_id AND role = 'referent';
  END IF;

  INSERT INTO guild_affiliations (guild_id, user_id, entity_type, entity_id, status, source, confirmed_at)
  VALUES (p_guild_id, p_user_id, p_entity_type, p_entity_id, CASE WHEN v_referent IS NULL THEN 'validated' ELSE 'pending' END,
    CASE WHEN v_referent IS NULL THEN 'order' ELSE 'request' END, CASE WHEN v_referent IS NULL THEN now() END)
  ON CONFLICT (guild_id, user_id, entity_type, entity_id, role) DO UPDATE SET status = EXCLUDED.status, source = EXCLUDED.source,
    confirmed_by = NULL, confirmed_at = EXCLUDED.confirmed_at, ends_at = NULL
  -- Une appartenance en cours n'est pas remise en attente, une demande refusée n'est pas relancée par un paiement.
  WHERE v_referent IS NULL AND NOT (guild_affiliations.status = 'validated' AND guild_affiliations.ends_at IS NULL);
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_referent IS NOT NULL THEN
    IF v_rows > 0 THEN
      INSERT INTO guild_affiliation_events (guild_id, entity_type, entity_id, action, user_id, actor_user_id)
      VALUES (p_guild_id, p_entity_type, p_entity_id, 'requested', p_user_id, p_user_id);
    END IF;
    RETURN v_referent;
  END IF;

  -- Le journal d'abord : notify_affiliation y lit l'ancien référent.
  INSERT INTO guild_affiliation_events (guild_id, entity_type, entity_id, action, user_id, previous_user_id, actor_user_id, reason)
  VALUES (p_guild_id, p_entity_type, p_entity_id, CASE WHEN v_previous IS NULL THEN 'referent_set' ELSE 'referent_transferred' END,
    p_user_id, v_previous, p_user_id, 'Paiement');
  INSERT INTO guild_affiliations (guild_id, user_id, entity_type, entity_id, role, status, source, confirmed_at)
  VALUES (p_guild_id, p_user_id, p_entity_type, p_entity_id, 'referent', 'validated', 'order', now());
  RETURN p_user_id;
END $$;

-- La personne connectée peut-elle commander des sièges pour cette entité ? (can_order_seats, pour elle-même seulement)
CREATE OR REPLACE FUNCTION public.i_can_order_for(p_guild_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND public.can_order_seats(p_guild_id, p_entity_type, p_entity_id, auth.uid()) = 'ok'
$$;
REVOKE ALL ON FUNCTION public.i_can_order_for(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.i_can_order_for(uuid, text, uuid) TO authenticated;

-- Guildes (lieux, réseaux, collectifs) et organisations qui ressemblent : même site, même numéro, ou tous les mots dans
-- le nom ou la commune. Les lieux de Space2 y sont déjà : agent-sync les importe.
-- SECURITY INVOKER voulu : on ne trouve que ce que la personne a le droit de lire.
CREATE OR REPLACE FUNCTION public.search_join_entities(
  p_guild_id uuid, p_name text, p_website text DEFAULT NULL, p_number text DEFAULT NULL)
RETURNS TABLE (entity_type text, id uuid, name text, logo_url text, kind text, town text, same boolean, is_mine boolean, can_order boolean, has_seats boolean)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH q AS (
    SELECT norm_entity_name(p_name) AS n, site_host(p_website) AS host, norm_registration_number(p_number) AS num
  ), found AS (
    SELECT 'GUILD'::text AS entity_type, g.id, g.name, g.logo_url, g.website_url, NULL::text AS num,
      (SELECT t.name FROM guild_territories gt JOIN territories t ON t.id = gt.territory_id WHERE gt.guild_id = g.id ORDER BY gt.is_primary DESC LIMIT 1) AS town
    FROM guilds g WHERE g.id <> p_guild_id AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
    UNION ALL
    SELECT 'COMPANY', c.id, c.name, c.logo_url, c.website_url, norm_registration_number(c.registration_number),
      (SELECT t.name FROM company_territories ct JOIN territories t ON t.id = ct.territory_id WHERE ct.company_id = c.id ORDER BY ct.is_primary DESC LIMIT 1)
    FROM companies c WHERE NOT coalesce(c.is_deleted, false)
  ), scored AS (
    SELECT f.*, (f.num = q.num OR site_host(f.website_url) = q.host OR (q.n <> '' AND norm_entity_name(f.name) = q.n)) IS TRUE AS same,
      length(q.n) >= 2 AND NOT EXISTS (
        SELECT 1 FROM unnest(string_to_array(q.n, ' ')) w WHERE position(w IN norm_entity_name(f.name || ' ' || coalesce(f.town, ''))) = 0) AS alike
    FROM found f, q
  ), best AS (
    SELECT * FROM scored s WHERE s.same OR s.alike ORDER BY s.same DESC, length(s.name), s.name LIMIT 8
  )
  SELECT b.entity_type, b.id, b.name, b.logo_url, public.entity_kind(b.entity_type, b.id), b.town, b.same,
    public.is_my_entity(b.entity_type, b.id), public.i_can_order_for(p_guild_id, b.entity_type, b.id),
    public.entity_has_seats(p_guild_id, b.entity_type, b.id)
  FROM best b ORDER BY b.same DESC, length(b.name), b.name
$$;
REVOKE ALL ON FUNCTION public.search_join_entities(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_join_entities(uuid, text, text, text) TO authenticated;

-- Nature → org_type d'une organisation : les mêmes natures qu'entity_kind, dans l'autre sens. Vide pour une guilde.
CREATE OR REPLACE FUNCTION public.org_type_of_kind(_kind text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE _kind WHEN 'fondation' THEN 'foundation' WHEN 'acteur_public' THEN 'public_sector' WHEN 'acteur_prive' THEN 'corporation'
    WHEN 'cooperative' THEN 'cooperative' WHEN 'association' THEN 'ngo' WHEN 'enseignement' THEN 'academic'
    WHEN 'partenaire_territorial' THEN 'territorial_partner' WHEN 'autre' THEN 'other' END
$$;

-- Crée la fiche d'une entité introuvable ; qui la crée en est responsable, comme partout ailleurs sur la plateforme.
-- p_new : {kind, name, website, registration_number, territory_id}. Renvoie {status: 'created' | 'duplicate', …}.
-- Même numéro d'entreprise : toujours refusé. Même nom ou même site : la personne confirme (p_confirm_new).
CREATE OR REPLACE FUNCTION public.create_join_entity(p_guild_id uuid, p_new jsonb, p_confirm_new boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_kind text := p_new ->> 'kind';
  v_name text := btrim(coalesce(p_new ->> 'name', ''));
  v_site text := nullif(btrim(coalesce(p_new ->> 'website', '')), '');
  v_number text := norm_registration_number(p_new ->> 'registration_number');
  v_territory uuid := nullif(p_new ->> 'territory_id', '')::uuid;
  v_type text; v_org text; v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;
  v_org := org_type_of_kind(v_kind);
  v_type := CASE WHEN v_kind IN ('lieu', 'reseau', 'collectif') THEN 'GUILD' WHEN v_org IS NOT NULL THEN 'COMPANY' END;
  IF v_type IS NULL THEN RAISE EXCEPTION 'kind_missing' USING ERRCODE = '22023'; END IF;
  IF char_length(v_name) NOT BETWEEN 2 AND 150 OR norm_entity_name(v_name) = ''
     OR char_length(coalesce(v_site, '')) > 300 OR char_length(coalesce(v_number, '')) > 40 THEN
    RAISE EXCEPTION 'name_invalid' USING ERRCODE = '22023';
  END IF;
  IF v_site IS NOT NULL AND v_site !~* '^https?://' THEN v_site := 'https://' || v_site; END IF;
  IF v_territory IS NOT NULL AND NOT EXISTS (SELECT 1 FROM territories WHERE id = v_territory AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'territory_missing' USING ERRCODE = '22023';
  END IF;
  -- Deux personnes qui créent la même entité au même instant : la seconde voit la fiche de la première.
  PERFORM pg_advisory_xact_lock(hashtextextended('join_entity:' || norm_entity_name(v_name), 0));
  IF EXISTS (SELECT 1 FROM companies c WHERE NOT coalesce(c.is_deleted, false) AND norm_registration_number(c.registration_number) = v_number) THEN
    RETURN jsonb_build_object('status', 'duplicate', 'same_number', true);
  END IF;
  IF NOT p_confirm_new AND EXISTS (SELECT 1 FROM search_join_entities(p_guild_id, v_name, v_site, v_number) s WHERE s.same) THEN
    RETURN jsonb_build_object('status', 'duplicate', 'same_number', false);
  END IF;

  IF v_type = 'GUILD' THEN
    INSERT INTO guilds (name, website_url, type, created_by_user_id, is_physical_place, is_draft, is_approved)
    VALUES (v_name, v_site, CASE WHEN v_kind = 'reseau' THEN 'NETWORK' ELSE 'GUILD' END::guild_type, v_uid, v_kind = 'lieu', false, false)
    RETURNING id INTO v_id;
    INSERT INTO guild_members (guild_id, user_id, role) SELECT v_id, v_uid, 'ADMIN'
      WHERE NOT EXISTS (SELECT 1 FROM guild_members WHERE guild_id = v_id AND user_id = v_uid);
    INSERT INTO guild_territories (guild_id, territory_id, is_primary) SELECT v_id, v_territory, true WHERE v_territory IS NOT NULL;
  ELSE
    INSERT INTO companies (name, website_url, registration_number, org_type, contact_user_id)
    VALUES (v_name, v_site, v_number, v_org, v_uid) RETURNING id INTO v_id;
    INSERT INTO company_members (company_id, user_id, role) VALUES (v_id, v_uid, 'ADMIN');
    INSERT INTO company_territories (company_id, territory_id, is_primary) SELECT v_id, v_territory, true WHERE v_territory IS NOT NULL;
  END IF;
  RETURN jsonb_build_object('status', 'created', 'entity_type', v_type, 'entity_id', v_id, 'name', v_name, 'kind', v_kind);
END $$;
REVOKE ALL ON FUNCTION public.create_join_entity(uuid, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_join_entity(uuid, jsonb, boolean) TO authenticated;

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
-- 2. Occuper un siège : « qui je représente »
-- ---------------------------------------------------------------------------
-- Les sièges que j'occupe. Le jeton et l'identité de qui a payé ne sortent pas, seulement l'entité qui paie.
CREATE OR REPLACE FUNCTION public.my_occupied_seats(p_guild_id uuid)
RETURNS TABLE (id uuid, destination text, valid_until timestamptz, payer_name text, entity_type text, entity_id uuid, entity_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, s.destination, s.valid_until,
    coalesce((SELECT g.name FROM guilds g WHERE s.payer_entity_type = 'GUILD' AND g.id = s.payer_entity_id),
             (SELECT c.name FROM companies c WHERE s.payer_entity_type = 'COMPANY' AND c.id = s.payer_entity_id)),
    s.occupant_entity_type, s.occupant_entity_id,
    coalesce((SELECT g.name FROM guilds g WHERE s.occupant_entity_type = 'GUILD' AND g.id = s.occupant_entity_id),
             (SELECT c.name FROM companies c WHERE s.occupant_entity_type = 'COMPANY' AND c.id = s.occupant_entity_id))
  FROM guild_membership_codes s
  WHERE s.guild_id = p_guild_id AND s.redeemed_by_user_id = auth.uid() AND s.revoked_at IS NULL
    AND (s.valid_until IS NULL OR s.valid_until > now())
  ORDER BY s.redeemed_at
$$;
REVOKE ALL ON FUNCTION public.my_occupied_seats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_occupied_seats(uuid) TO authenticated;

-- Les sièges que la personne gère (manages_seat) et leurs jetons. Pas de lecture directe de la table : ses règles montrent
-- aussi aux admins de la guilde les jetons de tout le monde.
CREATE OR REPLACE FUNCTION public.my_seat_tokens(p_guild_id uuid)
RETURNS TABLE (id uuid, code text, destination text, used boolean, payer_id uuid, payer_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, s.code, s.destination, s.redeemed_by_user_id IS NOT NULL, s.payer_entity_id,
    coalesce((SELECT g.name FROM guilds g WHERE s.payer_entity_type = 'GUILD' AND g.id = s.payer_entity_id),
             (SELECT c.name FROM companies c WHERE s.payer_entity_type = 'COMPANY' AND c.id = s.payer_entity_id))
  FROM guild_membership_codes s
  WHERE s.guild_id = p_guild_id AND s.revoked_at IS NULL AND (s.valid_until IS NULL OR s.valid_until > now())
    AND public.manages_seat(s.guild_id, s.payer_user_id, s.payer_entity_type, s.payer_entity_id)
  ORDER BY s.created_at, s.position
$$;
REVOKE ALL ON FUNCTION public.my_seat_tokens(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_seat_tokens(uuid) TO authenticated;

-- Siège offert à un tiers : l'occupant nomme son entité, jamais celle qui paie. Le badge suit les règles de
-- request_affiliation : immédiat pour le responsable de la fiche, sinon à confirmer. Renvoie le statut du badge.
CREATE OR REPLACE FUNCTION public.name_seat_entity(p_seat_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s guild_membership_codes%ROWTYPE; v_status text;
BEGIN
  SELECT * INTO s FROM guild_membership_codes
  WHERE id = p_seat_id AND redeemed_by_user_id = auth.uid() AND destination = 'tiers' AND revoked_at IS NULL
    AND (valid_until IS NULL OR valid_until > now()) FOR UPDATE;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Seat not found' USING ERRCODE = '42501'; END IF;
  IF p_entity_type = s.payer_entity_type AND p_entity_id = s.payer_entity_id THEN RAISE EXCEPTION 'payer_entity' USING ERRCODE = '22023'; END IF;
  v_status := public.request_affiliation(s.guild_id, p_entity_type, p_entity_id);
  -- Changement d'avis : la demande précédente n'attend plus de réponse.
  DELETE FROM guild_affiliations WHERE guild_id = s.guild_id AND user_id = auth.uid() AND status = 'pending'
    AND entity_type = s.occupant_entity_type AND entity_id = s.occupant_entity_id AND (entity_type, entity_id) <> (p_entity_type, p_entity_id);
  UPDATE guild_membership_codes SET occupant_entity_type = p_entity_type, occupant_entity_id = p_entity_id WHERE id = s.id;
  RETURN v_status;
END $$;
REVOKE ALL ON FUNCTION public.name_seat_entity(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.name_seat_entity(uuid, text, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Nature ou territoire manquant sur une fiche existante
-- ---------------------------------------------------------------------------
-- Le responsable complète tout de suite ; toute autre personne propose. Rien de déjà rempli n'est remplacé.
CREATE TABLE IF NOT EXISTS public.entity_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('GUILD', 'COMPANY')),
  entity_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  territory_id uuid REFERENCES public.territories(id) ON DELETE CASCADE,
  org_kind text CHECK (public.org_type_of_kind(org_kind) IS NOT NULL AND org_kind <> 'autre'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'refused')),
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (territory_id IS NOT NULL OR org_kind IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_entity_suggestions_pending ON public.entity_suggestions (entity_type, entity_id, user_id) WHERE status = 'pending';
ALTER TABLE public.entity_suggestions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.entity_suggestions FROM anon, authenticated;
GRANT ALL ON public.entity_suggestions TO service_role;
-- Aucune règle de lecture : tout passe par les fonctions ci-dessous.

-- Qui décide : le responsable de la fiche, un admin de la plateforme, la coordination de l'agent pour une fiche importée sans
-- responsable, et les admins d'une guilde à laquelle l'entité est déjà reliée (n'importe qui peut créer une guilde).
CREATE OR REPLACE FUNCTION public.can_decide_suggestion(p_guild_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND coalesce(public.is_my_entity(p_entity_type, p_entity_id) OR public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM guilds g WHERE p_entity_type = 'GUILD' AND g.id = p_entity_id AND g.auto_created_by_agent_id IS NOT NULL
               AND g.claimed_at IS NULL AND public.can_manage_agent(g.auto_created_by_agent_id, auth.uid()))
    OR (public.is_guild_admin(p_guild_id, auth.uid()) AND EXISTS (
        SELECT 1 FROM guild_entity_links l WHERE l.guild_id = p_guild_id AND l.entity_type = p_entity_type AND l.entity_id = p_entity_id
          AND l.status = 'validated' AND (l.ends_at IS NULL OR l.ends_at > now()))), false)
$$;
REVOKE ALL ON FUNCTION public.can_decide_suggestion(uuid, text, uuid) FROM PUBLIC, anon, authenticated;

-- Ce qui manque à une fiche. La nature ne manque qu'à une organisation : celle d'une guilde est toujours connue.
CREATE OR REPLACE FUNCTION public.entity_missing(p_entity_type text, p_entity_id uuid)
RETURNS TABLE (territory boolean, kind boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT EXISTS (SELECT 1 FROM guild_territories WHERE p_entity_type = 'GUILD' AND guild_id = p_entity_id)
     AND NOT EXISTS (SELECT 1 FROM company_territories WHERE p_entity_type = 'COMPANY' AND company_id = p_entity_id),
    coalesce(public.entity_kind(p_entity_type, p_entity_id) = 'autre', false)
$$;
REVOKE ALL ON FUNCTION public.entity_missing(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entity_missing(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.fill_entity(p_entity_type text, p_entity_id uuid, p_territory_id uuid, p_kind text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m record;
BEGIN
  SELECT * INTO m FROM public.entity_missing(p_entity_type, p_entity_id);
  IF m.territory AND p_territory_id IS NOT NULL THEN
    IF p_entity_type = 'GUILD' THEN INSERT INTO guild_territories (guild_id, territory_id, is_primary) VALUES (p_entity_id, p_territory_id, true);
    ELSE INSERT INTO company_territories (company_id, territory_id, is_primary) VALUES (p_entity_id, p_territory_id, true); END IF;
  END IF;
  IF m.kind AND p_kind IS NOT NULL THEN UPDATE companies SET org_type = org_type_of_kind(p_kind) WHERE id = p_entity_id; END IF;
END $$;
REVOKE ALL ON FUNCTION public.fill_entity(text, uuid, uuid, text) FROM PUBLIC, anon, authenticated;

-- Renvoie « saved », « pending », ou « known » si la fiche avait déjà ce qui est proposé.
CREATE OR REPLACE FUNCTION public.suggest_entity_details(
  p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_territory_id uuid DEFAULT NULL, p_kind text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_territory uuid := p_territory_id; v_kind text := p_kind; m record; v_known boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;
  IF public.entity_kind(p_entity_type, p_entity_id) IS NULL
     OR (v_territory IS NOT NULL AND NOT EXISTS (SELECT 1 FROM territories WHERE id = v_territory AND NOT coalesce(is_deleted, false)))
     OR (v_kind IS NOT NULL AND (org_type_of_kind(v_kind) IS NULL OR v_kind = 'autre')) THEN
    RAISE EXCEPTION 'Entity not found' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO m FROM public.entity_missing(p_entity_type, p_entity_id);
  IF NOT m.territory THEN v_territory := NULL; END IF;
  IF NOT m.kind THEN v_kind := NULL; END IF;
  IF v_territory IS NULL AND v_kind IS NULL THEN RETURN 'known'; END IF;
  IF public.is_my_entity(p_entity_type, p_entity_id) THEN
    PERFORM public.fill_entity(p_entity_type, p_entity_id, v_territory, v_kind);
    RETURN 'saved';
  END IF;
  v_known := EXISTS (SELECT 1 FROM entity_suggestions WHERE entity_type = p_entity_type AND entity_id = p_entity_id AND user_id = v_uid AND status = 'pending');
  INSERT INTO entity_suggestions (guild_id, entity_type, entity_id, user_id, territory_id, org_kind)
  VALUES (p_guild_id, p_entity_type, p_entity_id, v_uid, v_territory, v_kind)
  ON CONFLICT (entity_type, entity_id, user_id) WHERE status = 'pending' DO UPDATE SET
    territory_id = EXCLUDED.territory_id, org_kind = EXCLUDED.org_kind, guild_id = EXCLUDED.guild_id;
  IF v_known THEN RETURN 'pending'; END IF; -- déjà prévenus
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT x.user_id, 'ENTITY_DETAILS_SUGGESTED', 'Fiche à compléter', 'Une personne propose de compléter la fiche « ' || coalesce(
      (SELECT name FROM guilds WHERE p_entity_type = 'GUILD' AND id = p_entity_id), (SELECT name FROM companies WHERE p_entity_type = 'COMPANY' AND id = p_entity_id), '?') || ' ».',
    'GUILD', p_guild_id::text, '/rejoindre/' || p_guild_id
  FROM (
    SELECT gm.user_id FROM guild_members gm WHERE gm.role = 'ADMIN' AND ((p_entity_type = 'GUILD' AND gm.guild_id = p_entity_id)
      OR (gm.guild_id = p_guild_id AND EXISTS (SELECT 1 FROM guild_entity_links l WHERE l.guild_id = p_guild_id AND l.entity_type = p_entity_type
          AND l.entity_id = p_entity_id AND l.status = 'validated' AND (l.ends_at IS NULL OR l.ends_at > now()))))
    UNION
    SELECT cm.user_id FROM company_members cm WHERE p_entity_type = 'COMPANY' AND cm.company_id = p_entity_id AND upper(cm.role) IN ('ADMIN', 'OWNER')
  ) x WHERE x.user_id <> v_uid;
  RETURN 'pending';
END $$;
REVOKE ALL ON FUNCTION public.suggest_entity_details(uuid, text, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.suggest_entity_details(uuid, text, uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.decide_entity_suggestion(p_id uuid, p_accept boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s entity_suggestions%ROWTYPE;
BEGIN
  SELECT * INTO s FROM entity_suggestions WHERE id = p_id AND status = 'pending' FOR UPDATE;
  IF s.id IS NULL OR p_accept IS NULL OR NOT public.can_decide_suggestion(s.guild_id, s.entity_type, s.entity_id) THEN
    RAISE EXCEPTION 'Suggestion not found' USING ERRCODE = '42501';
  END IF;
  IF p_accept THEN PERFORM public.fill_entity(s.entity_type, s.entity_id, s.territory_id, s.org_kind); END IF;
  UPDATE entity_suggestions SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'refused' END, decided_by = auth.uid(), decided_at = now() WHERE id = s.id;
END $$;
REVOKE ALL ON FUNCTION public.decide_entity_suggestion(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_entity_suggestion(uuid, boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Ce que la personne connectée peut décider dans cette guilde, et qui est prévenu
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.entity_requests(p_guild_id uuid)
RETURNS TABLE (kind text, id uuid, person text, entity_type text, entity_id uuid, entity_name text, territory_name text, org_kind text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH r AS (
    -- Même règle que decide_affiliation.
    SELECT 'badge'::text AS kind, a.id, a.user_id, a.entity_type, a.entity_id, NULL::text AS territory_name, NULL::text AS org_kind, a.created_at
    FROM guild_affiliations a CROSS JOIN LATERAL (SELECT public.entity_referent(a.guild_id, a.entity_type, a.entity_id) AS ref) x
    WHERE a.guild_id = p_guild_id AND a.status = 'pending' AND (x.ref = auth.uid() OR public.is_my_entity(a.entity_type, a.entity_id)
      OR (x.ref IS NULL AND public.is_guild_admin(a.guild_id, auth.uid())))
    UNION ALL
    SELECT 'details', s.id, s.user_id, s.entity_type, s.entity_id, (SELECT t.name FROM territories t WHERE t.id = s.territory_id), s.org_kind, s.created_at
    FROM entity_suggestions s
    WHERE s.guild_id = p_guild_id AND s.status = 'pending' AND public.can_decide_suggestion(s.guild_id, s.entity_type, s.entity_id)
  )
  SELECT r.kind, r.id, (SELECT p.name FROM profiles p WHERE p.user_id = r.user_id LIMIT 1), r.entity_type, r.entity_id,
    coalesce((SELECT g.name FROM guilds g WHERE r.entity_type = 'GUILD' AND g.id = r.entity_id),
             (SELECT c.name FROM companies c WHERE r.entity_type = 'COMPANY' AND c.id = r.entity_id)), r.territory_name, r.org_kind, r.created_at
  FROM r WHERE auth.uid() IS NOT NULL ORDER BY r.created_at
$$;
REVOKE ALL ON FUNCTION public.entity_requests(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entity_requests(uuid) TO authenticated;

-- Badge demandé : le référent est prévenu ; sans référent, le responsable de la fiche et les admins de la guilde.
-- Référent nommé par un paiement : le responsable de la fiche et les admins de la guilde, qui peuvent le remplacer (set_referent).
CREATE OR REPLACE FUNCTION public.notify_affiliation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_referent uuid; v_order boolean := NEW.role = 'referent'; v_entity text; v_person text;
BEGIN
  v_referent := public.entity_referent(NEW.guild_id, NEW.entity_type, NEW.entity_id);
  SELECT coalesce((SELECT name FROM guilds WHERE NEW.entity_type = 'GUILD' AND id = NEW.entity_id),
                  (SELECT name FROM companies WHERE NEW.entity_type = 'COMPANY' AND id = NEW.entity_id), '?') INTO v_entity;
  SELECT coalesce((SELECT name FROM profiles WHERE user_id = NEW.user_id LIMIT 1), 'Une personne') INTO v_person;
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT x.user_id, CASE WHEN v_order THEN 'GUILD_REFERENT_SET' ELSE 'GUILD_AFFILIATION_REQUESTED' END,
    CASE WHEN v_order THEN 'Nouveau référent' ELSE 'Badge demandé' END,
    CASE WHEN v_order THEN v_person || ' a payé l''adhésion de « ' || v_entity || ' » et en devient le référent.'
         ELSE v_person || ' demande le badge de « ' || v_entity || ' ».' END,
    'GUILD', NEW.guild_id::text, '/rejoindre/' || NEW.guild_id
  FROM (
    SELECT v_referent AS user_id WHERE NOT v_order AND v_referent IS NOT NULL
    UNION
    SELECT gm.user_id FROM guild_members gm WHERE (v_order OR v_referent IS NULL) AND gm.role = 'ADMIN'
      AND (gm.guild_id = NEW.guild_id OR (NEW.entity_type = 'GUILD' AND gm.guild_id = NEW.entity_id))
    UNION
    SELECT cm.user_id FROM company_members cm WHERE (v_order OR v_referent IS NULL) AND NEW.entity_type = 'COMPANY'
      AND cm.company_id = NEW.entity_id AND upper(cm.role) IN ('ADMIN', 'OWNER')
    UNION
    -- L'ancien référent remplacé par ce paiement : now() est l'heure de la transaction.
    SELECT e.previous_user_id FROM guild_affiliation_events e WHERE v_order AND e.guild_id = NEW.guild_id AND e.entity_type = NEW.entity_type
      AND e.entity_id = NEW.entity_id AND e.action = 'referent_transferred' AND e.user_id = NEW.user_id AND e.created_at = now()
      AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = e.previous_user_id)
  ) x WHERE x.user_id <> NEW.user_id;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.notify_affiliation() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS notify_affiliation_new ON public.guild_affiliations;
CREATE TRIGGER notify_affiliation_new AFTER INSERT ON public.guild_affiliations FOR EACH ROW
  WHEN (NEW.status = 'pending' OR (NEW.role = 'referent' AND NEW.source = 'order')) EXECUTE FUNCTION public.notify_affiliation();
DROP TRIGGER IF EXISTS notify_affiliation_again ON public.guild_affiliations;
CREATE TRIGGER notify_affiliation_again AFTER UPDATE OF status ON public.guild_affiliations FOR EACH ROW
  WHEN (NEW.status = 'pending' AND OLD.status <> 'pending') EXECUTE FUNCTION public.notify_affiliation();

NOTIFY pgrst, 'reload schema';
