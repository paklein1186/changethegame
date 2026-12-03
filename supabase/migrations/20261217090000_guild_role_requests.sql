-- Demander un badge de statut ou une carte (accompagnant, actif…) depuis /rejoindre ; un admin de la guilde décide.
-- Décision de PA (2026-12-04) : ces badges donnent des droits, ils se demandent et ne s'obtiennent qu'après validation.
-- Chaque guilde coche les badges qui peuvent être demandés (Réglages → Badges) : aucun par défaut.
-- La validation passe par l'attribution habituelle (entity_member_roles) : cotisation requise et date de fin restent
-- vérifiées par enforce_role_dues et apply_role_duration, comme pour une attribution à la main.
-- Les badges des formules (guild_membership_plans.badge_codes) ne se demandent pas : le paiement les donne.
-- Retour en arrière : supabase/rollbacks/20261217090000_guild_role_requests.sql.

ALTER TABLE public.entity_roles ADD COLUMN IF NOT EXISTS requestable boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.entity_roles.requestable IS 'Les membres peuvent demander ce badge ; un admin de la guilde valide (request_guild_role).';

CREATE TABLE IF NOT EXISTS public.guild_role_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  entity_role_id uuid NOT NULL REFERENCES public.entity_roles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  message text CHECK (char_length(message) <= 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'refused', 'canceled')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Une seule demande en attente par badge et par personne.
CREATE UNIQUE INDEX IF NOT EXISTS guild_role_requests_one_pending
  ON public.guild_role_requests (entity_role_id, user_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS guild_role_requests_guild ON public.guild_role_requests (guild_id, status);

ALTER TABLE public.guild_role_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guild_role_requests FROM anon, authenticated;
GRANT SELECT ON public.guild_role_requests TO authenticated;
GRANT ALL ON public.guild_role_requests TO service_role;
-- Écriture seulement par les fonctions ci-dessous.
DROP POLICY IF EXISTS "Requester and guild admins read role requests" ON public.guild_role_requests;
CREATE POLICY "Requester and guild admins read role requests" ON public.guild_role_requests FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_guild_admin(guild_id, (SELECT auth.uid())));

-- Admins de la guilde et personne qui l'a créée : ceux qui décident.
CREATE OR REPLACE FUNCTION public.notify_guild_deciders(p_guild_id uuid, p_except uuid, p_type text, p_title text, p_body text, p_link text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT DISTINCT u, p_type, p_title, p_body, 'guild', p_guild_id::text, p_link
  FROM (SELECT gm.user_id AS u FROM guild_members gm WHERE gm.guild_id = p_guild_id AND gm.role::text = 'ADMIN'
        UNION SELECT g.created_by_user_id FROM guilds g WHERE g.id = p_guild_id) d
  WHERE u IS NOT NULL AND u IS DISTINCT FROM p_except;
$$;
REVOKE ALL ON FUNCTION public.notify_guild_deciders(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;

-- Demander un badge. Renvoie l'id de la demande (la même si elle attend déjà).
-- Erreurs : not_requestable, already_held, follow_first (suivre la guilde d'abord), dues_required (payer d'abord).
CREATE OR REPLACE FUNCTION public.request_guild_role(p_role_id uuid, p_message text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  r record;
  v_id uuid;
  v_name text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT er.id, er.entity_id AS guild_id, er.name, er.code, er.requires_dues INTO r
  FROM entity_roles er WHERE er.id = p_role_id AND er.entity_type = 'guild' AND er.requestable AND NOT er.is_default;
  -- Badge d'une formule : le paiement le donne et le synchronise, il ne s'accorde pas à la main.
  IF NOT FOUND OR EXISTS (SELECT 1 FROM guild_membership_plans p WHERE p.guild_id = r.guild_id AND r.code = ANY (p.badge_codes)) THEN
    RAISE EXCEPTION 'not_requestable' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM entity_member_roles emr WHERE emr.entity_role_id = r.id AND emr.user_id = v_uid
             AND (emr.expires_at IS NULL OR emr.expires_at > now())) THEN
    RAISE EXCEPTION 'already_held' USING ERRCODE = '22023';
  END IF;
  IF public.guild_member_level(r.guild_id, v_uid) < 1 THEN RAISE EXCEPTION 'follow_first' USING ERRCODE = '22023'; END IF;
  IF r.requires_dues AND NOT public.guild_dues_in_order(r.guild_id, v_uid) THEN
    RAISE EXCEPTION 'dues_required' USING ERRCODE = '22023';
  END IF;

  SELECT id INTO v_id FROM guild_role_requests WHERE entity_role_id = r.id AND user_id = v_uid AND status = 'pending';
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  INSERT INTO guild_role_requests (guild_id, entity_role_id, user_id, message)
  VALUES (r.guild_id, r.id, v_uid, nullif(left(btrim(coalesce(p_message, '')), 500), ''))
  RETURNING id INTO v_id;

  SELECT coalesce(nullif(btrim(p.name), ''), 'Quelqu''un') INTO v_name FROM profiles p WHERE p.user_id = v_uid;
  PERFORM public.notify_guild_deciders(r.guild_id, v_uid, 'GUILD_ROLE_REQUEST', 'Badge demandé : ' || r.name,
    coalesce(v_name, 'Quelqu''un') || ' demande le badge « ' || r.name || ' ». Acceptez ou refusez dans Réglages → Badges.',
    '/guilds/' || r.guild_id || '/settings?tab=roles');
  RETURN v_id;
END $$;

-- Décider. p_expires_at : obligatoire pour un badge dont la durée se choisit à l'attribution (ex. Actif).
CREATE OR REPLACE FUNCTION public.decide_guild_role_request(p_request_id uuid, p_approve boolean, p_expires_at timestamptz DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  q record;
BEGIN
  SELECT rq.*, er.name AS role_name INTO q
  FROM guild_role_requests rq JOIN entity_roles er ON er.id = rq.entity_role_id
  WHERE rq.id = p_request_id FOR UPDATE OF rq;
  IF NOT FOUND OR NOT (public.is_guild_admin(q.guild_id, v_uid) OR public.has_role(v_uid, 'admin')) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = '42501';
  END IF;
  IF q.status <> 'pending' THEN RAISE EXCEPTION 'already_decided' USING ERRCODE = '22023'; END IF;
  IF p_expires_at IS NOT NULL AND p_expires_at <= now() THEN RAISE EXCEPTION 'end_in_past' USING ERRCODE = '22023'; END IF;

  IF p_approve THEN
    -- Les déclencheurs d'attribution vérifient cotisation et date de fin.
    INSERT INTO entity_member_roles (entity_role_id, user_id, expires_at) VALUES (q.entity_role_id, q.user_id, p_expires_at)
    ON CONFLICT (entity_role_id, user_id) DO UPDATE SET expires_at = EXCLUDED.expires_at;
  END IF;
  UPDATE guild_role_requests SET status = CASE WHEN p_approve THEN 'approved' ELSE 'refused' END,
    decided_by = v_uid, decided_at = now() WHERE id = q.id;
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  VALUES (q.user_id, CASE WHEN p_approve THEN 'GUILD_ROLE_GRANTED' ELSE 'GUILD_ROLE_REFUSED' END,
    CASE WHEN p_approve THEN 'Badge accordé : ' ELSE 'Badge refusé : ' END || q.role_name,
    CASE WHEN p_approve THEN 'Votre demande du badge « ' || q.role_name || ' » est acceptée.'
         ELSE 'Votre demande du badge « ' || q.role_name || ' » n''a pas été acceptée. Vous pouvez en parler aux admins de la guilde.' END,
    'guild', q.guild_id::text, '/guilds/' || q.guild_id);
  RETURN CASE WHEN p_approve THEN 'approved' ELSE 'refused' END;
END $$;

-- Retirer sa propre demande en attente.
CREATE OR REPLACE FUNCTION public.cancel_guild_role_request(p_request_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE guild_role_requests SET status = 'canceled', decided_at = now()
  WHERE id = p_request_id AND user_id = auth.uid() AND status = 'pending';
$$;

REVOKE ALL ON FUNCTION public.request_guild_role(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.decide_guild_role_request(uuid, boolean, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_guild_role_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_guild_role(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decide_guild_role_request(uuid, boolean, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_guild_role_request(uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
