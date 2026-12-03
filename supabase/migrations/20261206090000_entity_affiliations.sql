-- Sièges, étape 1 : appartenance des personnes aux entités, rôle de référent, et entité qui paie un siège.
-- Retour en arrière : supabase/rollbacks/20261206090000_entity_affiliations.sql
-- Le lien guilde ↔ entité (type, statut, date de fin) est guild_entity_links, migration 20261203180000.

-- ---------------------------------------------------------------------------
-- 1. Qui appartient à quelle entité, dans une guilde
-- ---------------------------------------------------------------------------
-- Par guilde : c'est elle, ou le référent qu'elle connaît, qui confirme. Un badge confirmé ici ne vaut pas ailleurs, sinon
-- l'admin d'une guilde créée pour l'occasion pourrait donner le badge de n'importe quelle organisation.
-- Deux lignes possibles par personne et par entité : « membre » (le badge) et « referent » (administrer les sièges).
CREATE TABLE IF NOT EXISTS public.guild_affiliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('GUILD', 'COMPANY')),
  entity_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'membre' CHECK (role IN ('membre', 'referent')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'validated', 'refused')),
  -- request : demandé ; seat : siège « membres » occupé ; responsible : la personne administre déjà la fiche de l'entité ;
  -- order : elle a inscrit l'entité et payé ; transfer : le rôle de référent lui a été transmis.
  source text NOT NULL DEFAULT 'request' CHECK (source IN ('request', 'seat', 'responsible', 'order', 'transfer')),
  confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  confirmed_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (guild_id, user_id, entity_type, entity_id, role),
  CHECK (NOT (entity_type = 'GUILD' AND entity_id = guild_id)),
  -- Le rôle de référent se transmet, il n'expire pas : les sièges gardent toujours quelqu'un.
  CHECK (role = 'membre' OR (ends_at IS NULL AND status = 'validated'))
);
CREATE INDEX IF NOT EXISTS idx_guild_affiliations_entity ON public.guild_affiliations (guild_id, entity_type, entity_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_guild_affiliations_referent ON public.guild_affiliations (guild_id, entity_type, entity_id)
  WHERE role = 'referent';

-- Journal : qui, quand, pourquoi. Personne ne l'écrit ni ne l'efface depuis l'application.
CREATE TABLE IF NOT EXISTS public.guild_affiliation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('requested', 'accepted', 'refused', 'ended', 'referent_set', 'referent_transferred')),
  -- Pas de clé étrangère : le journal reste lisible après la suppression d'un compte.
  user_id uuid NOT NULL,
  previous_user_id uuid,
  actor_user_id uuid,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_guild_affiliation_events ON public.guild_affiliation_events (guild_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. Sièges : l'entité qui paie, à qui il est destiné, l'entité que l'occupant représente
-- ---------------------------------------------------------------------------
-- payer_user_id reste : la personne qui a commandé, pour l'historique.
-- Il devient facultatif : supprimer ce compte effaçait tous les sièges payés, y compris ceux occupés par d'autres.
ALTER TABLE public.guild_membership_codes ALTER COLUMN payer_user_id DROP NOT NULL;
ALTER TABLE public.guild_membership_codes DROP CONSTRAINT IF EXISTS guild_membership_codes_payer_user_id_fkey;
ALTER TABLE public.guild_membership_codes ADD CONSTRAINT guild_membership_codes_payer_user_id_fkey
  FOREIGN KEY (payer_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.guild_membership_codes
  ADD COLUMN IF NOT EXISTS payer_entity_type text CHECK (payer_entity_type IN ('GUILD', 'COMPANY')),
  ADD COLUMN IF NOT EXISTS payer_entity_id uuid,
  ADD COLUMN IF NOT EXISTS destination text CHECK (destination IN ('membres', 'tiers')),
  ADD COLUMN IF NOT EXISTS occupant_entity_type text CHECK (occupant_entity_type IN ('GUILD', 'COMPANY')),
  ADD COLUMN IF NOT EXISTS occupant_entity_id uuid;
ALTER TABLE public.guild_membership_codes DROP CONSTRAINT IF EXISTS guild_membership_codes_entities;
ALTER TABLE public.guild_membership_codes ADD CONSTRAINT guild_membership_codes_entities CHECK (
  (payer_entity_type IS NULL) = (payer_entity_id IS NULL)
  AND (occupant_entity_type IS NULL) = (occupant_entity_id IS NULL)
  -- Un siège « membres » donne le badge de l'entité qui paie : il en faut une.
  AND (destination IS DISTINCT FROM 'membres' OR payer_entity_id IS NOT NULL)
  -- Seul l'occupant d'un siège offert à un tiers nomme sa propre entité.
  AND (occupant_entity_id IS NULL OR destination IS NOT DISTINCT FROM 'tiers')
);
COMMENT ON COLUMN public.guild_membership_codes.destination IS
  'membres : donne le badge de l''entité qui paie ; tiers : l''occupant nomme la sienne ; vide : place achetée avant ce modèle';
CREATE INDEX IF NOT EXISTS idx_gmc_payer_entity ON public.guild_membership_codes (guild_id, payer_entity_type, payer_entity_id)
  WHERE payer_entity_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Qui peut quoi
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.entity_referent(p_guild_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT user_id FROM guild_affiliations
  WHERE guild_id = p_guild_id AND entity_type = p_entity_type AND entity_id = p_entity_id AND role = 'referent' AND status = 'validated'
$$;
REVOKE ALL ON FUNCTION public.entity_referent(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.entity_referent(uuid, text, uuid) TO service_role;

-- Voir les appartenances et le journal d'une entité : son référent, le responsable de sa fiche, les admins de la guilde.
CREATE OR REPLACE FUNCTION public.oversees_entity(p_guild_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    coalesce(public.entity_referent(p_guild_id, p_entity_type, p_entity_id) = auth.uid(), false)
    OR public.is_my_entity(p_entity_type, p_entity_id)
    OR public.is_guild_admin(p_guild_id, auth.uid()))
$$;
REVOKE ALL ON FUNCTION public.oversees_entity(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.oversees_entity(uuid, text, uuid) TO authenticated, service_role;

-- Gérer des sièges : le référent de l'entité qui paie. La personne qui a commandé, seulement si aucune entité ne paie
-- ou si l'entité n'a plus de référent.
CREATE OR REPLACE FUNCTION public.manages_seat(p_guild_id uuid, p_payer_user_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(auth.uid() = coalesce(public.entity_referent(p_guild_id, p_entity_type, p_entity_id), p_payer_user_id), false)
$$;
REVOKE ALL ON FUNCTION public.manages_seat(uuid, uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manages_seat(uuid, uuid, text, uuid) TO authenticated, service_role;

ALTER TABLE public.guild_affiliations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_affiliations FROM anon, authenticated;
GRANT SELECT ON public.guild_affiliations TO authenticated;
GRANT ALL ON public.guild_affiliations TO service_role;
DROP POLICY IF EXISTS "Person and entity overseers read affiliations" ON public.guild_affiliations;
CREATE POLICY "Person and entity overseers read affiliations" ON public.guild_affiliations FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.oversees_entity(guild_id, entity_type, entity_id));

ALTER TABLE public.guild_affiliation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_affiliation_events FROM anon, authenticated;
GRANT SELECT ON public.guild_affiliation_events TO authenticated;
GRANT ALL ON public.guild_affiliation_events TO service_role;
DROP POLICY IF EXISTS "Entity overseers read affiliation events" ON public.guild_affiliation_events;
CREATE POLICY "Entity overseers read affiliation events" ON public.guild_affiliation_events FOR SELECT TO authenticated
  USING (public.oversees_entity(guild_id, entity_type, entity_id));

-- Les jetons se lisent par la personne qui gère le siège : l'ancien référent ne les voit plus.
DROP POLICY IF EXISTS "Payer reads own membership codes" ON public.guild_membership_codes;
DROP POLICY IF EXISTS "Seat manager reads membership codes" ON public.guild_membership_codes;
CREATE POLICY "Seat manager reads membership codes" ON public.guild_membership_codes FOR SELECT TO authenticated
  USING (public.manages_seat(guild_id, payer_user_id, payer_entity_type, payer_entity_id));
-- Aucune règle n'autorisait déjà l'écriture ; le droit lui-même est retiré.
REVOKE INSERT, UPDATE, DELETE ON public.guild_membership_codes FROM anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Demander, confirmer, quitter, transmettre
-- ---------------------------------------------------------------------------
-- Demander le badge d'une entité. Renvoie le statut. Le responsable de la fiche est confirmé tout de suite ; toute autre
-- personne attend. Le rôle de référent ne se demande pas : il vient du paiement (referent_from_payment) ou se transmet.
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

-- Qui inscrit une entité et paie en devient le référent, avec le badge. Appelée par le serveur seulement, une fois le
-- paiement confirmé. Un référent déjà en place le reste : la personne qui paie demande alors le badge, et il confirme.
-- Renvoie le référent. Peut être rejouée sans effet (Stripe renvoie parfois le même événement).
CREATE OR REPLACE FUNCTION public.referent_from_payment(p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_user_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_referent uuid; v_rows int;
BEGIN
  -- Une décision à la fois par entité : deux paiements simultanés ne nomment pas deux référents.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guild_id::text || p_entity_type || p_entity_id::text, 0));
  v_referent := public.entity_referent(p_guild_id, p_entity_type, p_entity_id);
  IF v_referent = p_user_id THEN RETURN v_referent; END IF;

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

  INSERT INTO guild_affiliations (guild_id, user_id, entity_type, entity_id, role, status, source, confirmed_at)
  VALUES (p_guild_id, p_user_id, p_entity_type, p_entity_id, 'referent', 'validated', 'order', now());
  INSERT INTO guild_affiliation_events (guild_id, entity_type, entity_id, action, user_id, actor_user_id, reason)
  VALUES (p_guild_id, p_entity_type, p_entity_id, 'referent_set', p_user_id, p_user_id, 'Paiement');
  RETURN p_user_id;
END $$;
REVOKE ALL ON FUNCTION public.referent_from_payment(uuid, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.referent_from_payment(uuid, text, uuid, uuid) TO service_role;

-- Confirmer ou refuser un badge : le référent, ou le responsable de la fiche ; un admin de la guilde si l'entité n'a pas de référent.
CREATE OR REPLACE FUNCTION public.decide_affiliation(p_id uuid, p_accept boolean, p_reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  a guild_affiliations%ROWTYPE; v_referent uuid;
BEGIN
  SELECT * INTO a FROM guild_affiliations WHERE id = p_id AND status = 'pending' FOR UPDATE;
  v_referent := public.entity_referent(a.guild_id, a.entity_type, a.entity_id);
  IF a.id IS NULL OR v_uid IS NULL OR p_accept IS NULL OR NOT coalesce(
    v_referent = v_uid OR public.is_my_entity(a.entity_type, a.entity_id)
    OR (v_referent IS NULL AND public.is_guild_admin(a.guild_id, v_uid)), false) THEN
    RAISE EXCEPTION 'Request not found' USING ERRCODE = '42501';
  END IF;
  UPDATE guild_affiliations SET status = CASE WHEN p_accept THEN 'validated' ELSE 'refused' END, confirmed_by = v_uid, confirmed_at = now()
  WHERE id = a.id;
  INSERT INTO guild_affiliation_events (guild_id, entity_type, entity_id, action, user_id, actor_user_id, reason)
  VALUES (a.guild_id, a.entity_type, a.entity_id, CASE WHEN p_accept THEN 'accepted' ELSE 'refused' END,
    a.user_id, v_uid, nullif(btrim(left(p_reason, 500)), ''));
END $$;
REVOKE ALL ON FUNCTION public.decide_affiliation(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_affiliation(uuid, boolean, text) TO authenticated;

-- Nommer ou remplacer le référent, parmi les membres confirmés de l'entité. Les sièges et les adhésions ne bougent pas.
-- Par le référent en place, le responsable de la fiche ou un admin de la guilde. p_leaves : l'ancien référent quitte l'entité.
CREATE OR REPLACE FUNCTION public.set_referent(
  p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_user_id uuid, p_reason text DEFAULT NULL, p_leaves boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_old uuid; v_reason text := nullif(btrim(left(p_reason, 500)), '');
BEGIN
  IF NOT public.oversees_entity(p_guild_id, p_entity_type, p_entity_id) THEN RAISE EXCEPTION 'Entity not found' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guild_id::text || p_entity_type || p_entity_id::text, 0));
  -- Relu une fois le verrou obtenu : le rôle a pu changer de mains entre-temps.
  IF NOT public.oversees_entity(p_guild_id, p_entity_type, p_entity_id) THEN RAISE EXCEPTION 'Entity not found' USING ERRCODE = '42501'; END IF;
  v_old := public.entity_referent(p_guild_id, p_entity_type, p_entity_id);
  IF v_old IS NOT NULL AND v_old <> v_uid AND v_reason IS NULL THEN RAISE EXCEPTION 'reason_missing' USING ERRCODE = '22023'; END IF;
  IF v_old = p_user_id THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM guild_affiliations WHERE guild_id = p_guild_id AND entity_type = p_entity_type AND entity_id = p_entity_id
                 AND user_id = p_user_id AND role = 'membre' AND status = 'validated' AND (ends_at IS NULL OR ends_at > now())) THEN
    RAISE EXCEPTION 'not_a_member' USING ERRCODE = '22023';
  END IF;

  DELETE FROM guild_affiliations WHERE guild_id = p_guild_id AND entity_type = p_entity_type AND entity_id = p_entity_id AND role = 'referent';
  INSERT INTO guild_affiliations (guild_id, user_id, entity_type, entity_id, role, status, source, confirmed_by, confirmed_at)
  VALUES (p_guild_id, p_user_id, p_entity_type, p_entity_id, 'referent', 'validated', 'transfer', v_uid, now());
  IF p_leaves AND v_old IS NOT NULL THEN
    UPDATE guild_affiliations SET ends_at = now() WHERE guild_id = p_guild_id AND entity_type = p_entity_type AND entity_id = p_entity_id
      AND user_id = v_old AND role = 'membre' AND (ends_at IS NULL OR ends_at > now());
  END IF;
  INSERT INTO guild_affiliation_events (guild_id, entity_type, entity_id, action, user_id, previous_user_id, actor_user_id, reason)
  VALUES (p_guild_id, p_entity_type, p_entity_id, CASE WHEN v_old IS NULL THEN 'referent_set' ELSE 'referent_transferred' END, p_user_id, v_old, v_uid, v_reason);
END $$;
REVOKE ALL ON FUNCTION public.set_referent(uuid, text, uuid, uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_referent(uuid, text, uuid, uuid, text, boolean) TO authenticated;

-- Quitter une entité, ou en retirer quelqu'un. Le référent transmet d'abord son rôle.
CREATE OR REPLACE FUNCTION public.end_affiliation(p_id uuid, p_reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a guild_affiliations%ROWTYPE;
BEGIN
  SELECT * INTO a FROM guild_affiliations WHERE id = p_id AND role = 'membre' AND status = 'validated' AND (ends_at IS NULL OR ends_at > now()) FOR UPDATE;
  IF a.id IS NULL OR auth.uid() IS NULL OR NOT (a.user_id = auth.uid() OR public.oversees_entity(a.guild_id, a.entity_type, a.entity_id)) THEN
    RAISE EXCEPTION 'Affiliation not found' USING ERRCODE = '42501';
  END IF;
  IF public.entity_referent(a.guild_id, a.entity_type, a.entity_id) = a.user_id THEN RAISE EXCEPTION 'is_referent' USING ERRCODE = '22023'; END IF;
  UPDATE guild_affiliations SET ends_at = now() WHERE id = a.id;
  INSERT INTO guild_affiliation_events (guild_id, entity_type, entity_id, action, user_id, actor_user_id, reason)
  VALUES (a.guild_id, a.entity_type, a.entity_id, 'ended', a.user_id, auth.uid(), nullif(btrim(left(p_reason, 500)), ''));
END $$;
REVOKE ALL ON FUNCTION public.end_affiliation(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_affiliation(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Nature de l'entité, pour ne pas mélanger les badges d'appartenance
-- ---------------------------------------------------------------------------
-- Lue sur la fiche, jamais recopiée : corriger la fiche corrige tous les badges. Un lieu est une guilde marquée lieu
-- physique, quel que soit son type ; une entité classique est une organisation. Vide si la fiche n'existe pas.
CREATE OR REPLACE FUNCTION public.entity_kind(p_entity_type text, p_entity_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT CASE WHEN g.is_physical_place THEN 'lieu' WHEN g.type::text = 'NETWORK' THEN 'reseau' ELSE 'collectif' END
  FROM guilds g WHERE p_entity_type = 'GUILD' AND g.id = p_entity_id
  UNION ALL
  -- Les deux écrans de création n'écrivent pas les mêmes mots : les deux sont reconnus.
  SELECT CASE
    WHEN t.org = 'foundation' THEN 'fondation'
    WHEN t.org IN ('public_sector', 'public') THEN 'acteur_public'
    WHEN t.org IN ('corporation', 'company', 'private') THEN 'acteur_prive'
    WHEN t.org = 'cooperative' THEN 'cooperative'
    WHEN t.org = 'ngo' THEN 'association'
    WHEN t.org IN ('academic', 'academics') THEN 'enseignement'
    WHEN t.org = 'territorial_partner' THEN 'partenaire_territorial'
    ELSE 'autre' END
  FROM companies c CROSS JOIN LATERAL (SELECT lower(btrim(c.org_type)) AS org) t WHERE p_entity_type = 'COMPANY' AND c.id = p_entity_id
$$;
REVOKE ALL ON FUNCTION public.entity_kind(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.entity_kind(text, uuid) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
