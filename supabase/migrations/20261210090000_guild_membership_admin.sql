-- Sièges, étape 6 : module d'admin de la guilde. Une seule lecture, réservée à ses admins : adhésions par payeur, sièges et
-- occupants, badges qui attendent leur référent, journal. Aucune écriture : les actions passent par les fonctions existantes
-- (decide_affiliation, set_referent, take_back_seat). Retour en arrière : supabase/rollbacks/20261210090000_guild_membership_admin.sql

CREATE OR REPLACE FUNCTION public.guild_membership_overview(p_guild_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_out jsonb;
BEGIN
  IF auth.uid() IS NULL OR p_guild_id IS NULL OR NOT public.is_guild_admin(p_guild_id, auth.uid()) THEN
    RAISE EXCEPTION 'Guild not found' USING ERRCODE = '42501';
  END IF;

  WITH seat AS (
    -- Sièges en cours, ou finis depuis moins de 180 jours (le temps de les prolonger). Jamais le jeton.
    SELECT c.id, c.payer_entity_type, c.payer_entity_id, c.payer_user_id, c.destination, c.plan_code, c.valid_until, c.created_at,
      c.redeemed_by_user_id, c.redeemed_at, c.occupant_entity_type, c.occupant_entity_id,
      o.status AS order_status, o.payment_method, o.stripe_subscription_id AS order_sub, o.cancel_at_period_end AS order_cancel
    FROM guild_membership_codes c LEFT JOIN guild_seat_orders o ON o.id = c.order_id
    WHERE c.guild_id = p_guild_id AND c.revoked_at IS NULL AND (c.valid_until IS NULL OR c.valid_until > now() - interval '180 days')
  ), seat_json AS (
    SELECT s.*, jsonb_build_object(
      'id', s.id, 'destination', s.destination, 'plan_code', s.plan_code, 'ends', s.valid_until,
      'occupant_id', s.redeemed_by_user_id, 'occupant_name', (SELECT p.name FROM profiles p WHERE p.user_id = s.redeemed_by_user_id LIMIT 1),
      'occupant_entity', coalesce((SELECT g.name FROM guilds g WHERE s.occupant_entity_type = 'GUILD' AND g.id = s.occupant_entity_id),
        (SELECT co.name FROM companies co WHERE s.occupant_entity_type = 'COMPANY' AND co.id = s.occupant_entity_id)),
      'since', s.redeemed_at,
      -- Libre depuis sa création, ou depuis qu'il a été repris, rendu ou libéré.
      'free_since', CASE WHEN s.redeemed_by_user_id IS NULL THEN greatest(s.created_at, (SELECT max(e.created_at) FROM guild_seat_events e
        WHERE e.seat_id = s.id AND e.action IN ('taken_back', 'given_back', 'released'))) END
    ) AS j,
    coalesce(s.order_status IN ('active', 'past_due') AND s.order_sub LIKE 'sub\_%' AND NOT s.order_cancel, false) AS renews
    FROM seat s
  ), entity_payer AS (
    SELECT sj.payer_entity_type AS t, sj.payer_entity_id AS id, public.entity_referent(p_guild_id, sj.payer_entity_type, sj.payer_entity_id) AS referent,
      max(sj.valid_until) AS ends, bool_or(sj.renews) AS renews, bool_or(sj.order_status = 'past_due') AS past_due,
      bool_or(sj.payment_method = 'transfer') AS transfer, array_agg(DISTINCT sj.plan_code) AS plans,
      jsonb_agg(sj.j ORDER BY sj.valid_until DESC NULLS FIRST, sj.destination, sj.created_at) AS seats
    FROM seat_json sj WHERE sj.payer_entity_id IS NOT NULL GROUP BY 1, 2
  ), own_plan AS (
    -- Adhésion payée par la personne elle-même : pas celle qu'un siège lui donne.
    SELECT p.user_id, p.plan_code, p.status, coalesce(p.current_period_end, p.membership_expires_at) AS ends,
      p.stripe_subscription_id LIKE 'sub\_%' AND NOT p.cancel_at_period_end AND p.status = 'active' AS renews,
      CASE WHEN p.chosen_fee_credits IS NOT NULL THEN 'coins' WHEN p.stripe_subscription_id LIKE 'virement\_%' THEN 'transfer'
        WHEN p.stripe_subscription_id IS NOT NULL THEN 'card' ELSE 'manual' END AS method
    FROM user_guild_plans p
    WHERE p.guild_id = p_guild_id AND (p.payer_user_id IS NULL OR p.payer_user_id = p.user_id)
      AND (coalesce(p.current_period_end, p.membership_expires_at) IS NULL OR coalesce(p.current_period_end, p.membership_expires_at) > now() - interval '180 days')
      AND NOT EXISTS (SELECT 1 FROM guild_membership_codes c WHERE c.guild_id = p.guild_id AND c.redeemed_by_user_id = p.user_id
        AND c.stripe_subscription_id IS NOT DISTINCT FROM p.stripe_subscription_id AND c.revoked_at IS NULL)
  ), person_key AS (
    SELECT user_id FROM own_plan UNION SELECT payer_user_id FROM seat_json WHERE payer_entity_id IS NULL AND payer_user_id IS NOT NULL
  ), payers AS (
    SELECT jsonb_build_object(
      'kind', 'entity', 'key', ep.t || ':' || ep.id, 'entity_type', ep.t, 'entity_id', ep.id,
      'name', coalesce((SELECT g.name FROM guilds g WHERE ep.t = 'GUILD' AND g.id = ep.id), (SELECT co.name FROM companies co WHERE ep.t = 'COMPANY' AND co.id = ep.id)),
      'referent_id', ep.referent, 'referent_name', (SELECT p.name FROM profiles p WHERE p.user_id = ep.referent LIMIT 1),
      'ends', ep.ends, 'renews', ep.renews, 'past_due', ep.past_due, 'methods', CASE WHEN ep.transfer THEN '["transfer"]'::jsonb ELSE '["card"]'::jsonb END,
      'plans', to_jsonb(ep.plans), 'seats', ep.seats,
      'members', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.user_id, 'name', (SELECT p.name FROM profiles p WHERE p.user_id = a.user_id LIMIT 1)))
        FROM guild_affiliations a WHERE a.guild_id = p_guild_id AND a.entity_type = ep.t AND a.entity_id = ep.id AND a.role = 'membre'
          AND a.status = 'validated' AND (a.ends_at IS NULL OR a.ends_at > now()) AND a.user_id IS DISTINCT FROM ep.referent), '[]'::jsonb)
    ) AS j FROM entity_payer ep
    UNION ALL
    SELECT jsonb_build_object(
      'kind', 'person', 'key', 'USER:' || k.user_id, 'user_id', k.user_id, 'name', (SELECT p.name FROM profiles p WHERE p.user_id = k.user_id LIMIT 1),
      'ends', greatest((SELECT max(op.ends) FROM own_plan op WHERE op.user_id = k.user_id),
        (SELECT max(sj.valid_until) FROM seat_json sj WHERE sj.payer_entity_id IS NULL AND sj.payer_user_id = k.user_id)),
      'renews', coalesce((SELECT bool_or(op.renews) FROM own_plan op WHERE op.user_id = k.user_id), false)
        OR coalesce((SELECT bool_or(sj.renews) FROM seat_json sj WHERE sj.payer_entity_id IS NULL AND sj.payer_user_id = k.user_id), false),
      'past_due', EXISTS (SELECT 1 FROM own_plan op WHERE op.user_id = k.user_id AND op.status = 'past_due'),
      'methods', coalesce((SELECT jsonb_agg(DISTINCT op.method) FROM own_plan op WHERE op.user_id = k.user_id), '[]'::jsonb),
      'plans', coalesce((SELECT jsonb_agg(DISTINCT op.plan_code) FROM own_plan op WHERE op.user_id = k.user_id), '[]'::jsonb),
      'seats', coalesce((SELECT jsonb_agg(sj.j ORDER BY sj.valid_until DESC NULLS FIRST, sj.created_at) FROM seat_json sj
        WHERE sj.payer_entity_id IS NULL AND sj.payer_user_id = k.user_id), '[]'::jsonb),
      'members', '[]'::jsonb
    ) FROM person_key k
  ), waiting AS (
    -- Badges demandés. Un admin de la guilde ne décide que s'il n'y a pas de référent (même règle que decide_affiliation).
    SELECT jsonb_build_object('id', a.id, 'person_id', a.user_id, 'person', (SELECT p.name FROM profiles p WHERE p.user_id = a.user_id LIMIT 1),
      'entity_type', a.entity_type, 'entity_id', a.entity_id,
      'entity_name', coalesce((SELECT g.name FROM guilds g WHERE a.entity_type = 'GUILD' AND g.id = a.entity_id), (SELECT co.name FROM companies co WHERE a.entity_type = 'COMPANY' AND co.id = a.entity_id)),
      'referent_name', (SELECT p.name FROM profiles p WHERE p.user_id = x.ref LIMIT 1), 'since', a.created_at, 'can_decide', x.ref IS NULL) AS j, a.created_at
    FROM guild_affiliations a CROSS JOIN LATERAL (SELECT public.entity_referent(a.guild_id, a.entity_type, a.entity_id) AS ref) x
    WHERE a.guild_id = p_guild_id AND a.status = 'pending'
  ), journal AS (
    SELECT * FROM (
      SELECT 'badge' AS source, e.action, e.entity_type, e.entity_id, e.user_id, e.previous_user_id, e.actor_user_id, e.reason, e.created_at
      FROM guild_affiliation_events e WHERE e.guild_id = p_guild_id
      UNION ALL
      SELECT 'seat', e.action, e.entity_type, e.entity_id, e.user_id, NULL, e.actor_user_id, e.reason, e.created_at
      FROM guild_seat_events e WHERE e.guild_id = p_guild_id
    ) u ORDER BY created_at DESC LIMIT 200
  )
  SELECT jsonb_build_object(
    'members', (SELECT count(DISTINCT p.user_id) FROM user_guild_plans p WHERE p.guild_id = p_guild_id AND p.status IN ('active', 'past_due', 'grace')
      AND (coalesce(p.current_period_end, p.membership_expires_at) IS NULL OR coalesce(p.current_period_end, p.membership_expires_at) > now())),
    'payers', coalesce((SELECT jsonb_agg(j ORDER BY j->>'name') FROM payers), '[]'::jsonb),
    'waiting', coalesce((SELECT jsonb_agg(j ORDER BY created_at) FROM waiting), '[]'::jsonb),
    'journal', coalesce((SELECT jsonb_agg(jsonb_build_object('source', source, 'action', action, 'reason', reason, 'at', created_at,
      'entity_name', coalesce((SELECT g.name FROM guilds g WHERE entity_type = 'GUILD' AND g.id = entity_id), (SELECT co.name FROM companies co WHERE entity_type = 'COMPANY' AND co.id = entity_id)),
      'person', (SELECT p.name FROM profiles p WHERE p.user_id = journal.user_id LIMIT 1),
      'previous', (SELECT p.name FROM profiles p WHERE p.user_id = previous_user_id LIMIT 1),
      'actor', (SELECT p.name FROM profiles p WHERE p.user_id = actor_user_id LIMIT 1),
      -- Qui a agi n'est pas redit quand c'est la personne elle-même, ou celle qui transmet son rôle.
      'by_self', actor_user_id IS NOT DISTINCT FROM journal.user_id OR actor_user_id = previous_user_id) ORDER BY created_at DESC) FROM journal), '[]'::jsonb)
  ) INTO v_out;
  RETURN v_out;
END $$;
REVOKE ALL ON FUNCTION public.guild_membership_overview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guild_membership_overview(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
