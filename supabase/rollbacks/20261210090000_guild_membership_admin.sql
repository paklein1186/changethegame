-- Annule 20261210090000_guild_membership_admin.sql. À lancer à la main, avant le retour en arrière de 20261209090000.
-- Rien n'est perdu. Les admins de la guilde ne décident plus un badge qu'en l'absence de référent.
BEGIN;
DROP FUNCTION IF EXISTS public.guild_membership_overview(uuid);
-- Versions de 20261206090000_entity_affiliations.sql et 20261208090000_join_onboarding.sql, à l'identique.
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
DROP FUNCTION IF EXISTS public.guild_admin_decides_affiliation(uuid, uuid);
DROP FUNCTION IF EXISTS public.affiliation_pending_since(uuid);
NOTIFY pgrst, 'reload schema';
COMMIT;
