-- Sièges, étape 7 : ce que lit le site d'une guilde (guild-member-profile) sur l'adhésion de la personne connectée.
-- Comment elle adhère (à son nom ou par un siège, et qui paie), ses badges d'appartenance, les entités dont elle est
-- référente. Ses propres données seulement, jamais de jeton ni le nom des occupants.
-- Retour en arrière : supabase/rollbacks/20261211090000_member_seat_profile.sql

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
