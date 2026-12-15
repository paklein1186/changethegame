-- Plans d'abonnement : offre du 2026-12-15, prix et limites tenus par la base (note « Modèle de paiement »).
--
-- Avant : les limites du plan n'étaient contrôlées que dans le navigateur (usePlanLimits), qui écrivait aussi le solde
-- en crédits lui-même ; la garde des profils refuse cette écriture, donc les créations au-delà du plan étaient gratuites
-- de fait. user_subscriptions acceptait l'INSERT et l'UPDATE de la personne elle-même : n'importe qui pouvait se mettre
-- en Territory Builder. create-checkout prenait l'identifiant de prix Stripe du navigateur.
--
-- Décisions de PA (2026-12-15) appliquées ici :
-- 1. Base gratuite (FREE) : services et guildes rejointes sans limite, 2 quêtes créées par semaine, 1 guilde et
--    1 formation créées, au-delà en crédits ; 20 crédits par mois inchangés.
-- 2. Trois plans payants seulement : Pro (29 €/mois, 290 €/an), Structure (nouveau, pour une organisation ou une
--    guilde : 12 € par siège et par mois ou 120 €/an, 3 sièges au moins, Pro pour chaque siège + diffusion, agents,
--    mémoire, analyses), Territoire (affichage de TERRITORY_BUILDER, code gardé ; 199 €/mois, 1 990 €/an). Les autres
--    plans sortent de l'offre (is_public = false) ; aucune ligne n'est supprimée, un abonné garde son plan.
-- 3. Remise sociétaire de 20 % sur les abonnements (member_discount_percent), décidée par le serveur à la souscription
--    et retirée au renouvellement si le payeur n'est plus sociétaire. Pas de remise sur les packs de crédits.
--
-- Ce que fait cette migration :
-- A. subscription_plans : prix annuels, prix par siège et minimum de sièges, limite de guildes créées, remise
--    sociétaire ; l'offre ci-dessus.
-- B. user_subscriptions : plus aucune écriture d'un compte (seuls le serveur et les fonctions ci-dessous écrivent) ;
--    une ligne peut être un siège d'un abonnement Structure (entity_subscription_id).
-- C. entity_subscriptions : l'abonnement Structure d'une organisation ou d'une guilde (sièges, Stripe), lu par ses
--    admins ; écrit par le webhook Stripe (clé de service) seulement.
-- D. Limites en base : un déclencheur sur quests, guilds et courses refuse une création directe d'un compte au-delà du
--    plan, sauf droit acheté en crédits (plan_extra_allowances, buy_plan_extra, vrai débit sous ctg.credits_debit,
--    comme spend_user_credits de 20270119180000 ; la garde des profils n'est pas reprise). Les créations faites par
--    une fonction de la base (activation d'une proposition, site d'une guilde…) ne sont pas comptées ici. created_at et
--    le créateur ne bougent plus sur une écriture directe d'un compte (sinon on effaçait son compteur de la semaine).
-- E. Les sièges Structure : my_structure_payers, structure_seat_members, assign_structure_seat, release_structure_seat.
-- F. Fonctions du serveur (service_role) : prix, sociétariat du payeur, enregistrement, renouvellement, fin.
-- G. account_deletion_plan (reprise de 20270119150000) : plan_extra_allowances.user_id effacé, le créateur d'un
--    abonnement Structure vidé.
--
-- Dépend de 20270119210000 (is_cooperative_member).
-- Retour arrière : supabase/rollbacks/20270119240000_subscription_plans_server.sql.
-- Test : supabase/tests/subscription_plans_rls.sql.

-- ─── A. Offre ────────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.subscription_plans
  ADD COLUMN IF NOT EXISTS yearly_price_amount numeric(10,2),
  ADD COLUMN IF NOT EXISTS price_per_seat boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS min_seats integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS max_guilds_created integer,
  ADD COLUMN IF NOT EXISTS member_discount_percent numeric(5,2) NOT NULL DEFAULT 0;

DO $$ BEGIN
  ALTER TABLE public.subscription_plans ADD CONSTRAINT subscription_plans_min_seats_check CHECK (min_seats >= 1);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.subscription_plans ADD CONSTRAINT subscription_plans_member_discount_check
    CHECK (member_discount_percent >= 0 AND member_discount_percent <= 100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMENT ON COLUMN public.subscription_plans.yearly_price_amount IS 'Prix annuel (par siège si price_per_seat), en monthly_price_currency.';
COMMENT ON COLUMN public.subscription_plans.price_per_seat IS 'Vrai pour Structure : le prix est par siège, min_seats au moins.';
COMMENT ON COLUMN public.subscription_plans.max_guilds_created IS 'Guildes créées par la personne (non supprimées) ; NULL = sans limite.';
COMMENT ON COLUMN public.subscription_plans.member_discount_percent IS 'Remise sociétaire sur le prix de l''abonnement (décision PA 2026-12-15 : 20 %).';

-- Base gratuite : services et guildes rejointes sans limite, 2 quêtes par semaine, 1 guilde et 1 formation créées.
UPDATE public.subscription_plans SET
  free_quests_per_week = 2,
  max_guild_memberships = NULL,
  max_services_active = NULL,
  max_courses = 1,
  max_guilds_created = 1,
  is_public = true
WHERE code = 'FREE';

UPDATE public.subscription_plans SET
  monthly_price_amount = 29,
  yearly_price_amount = 290,
  member_discount_percent = 20,
  max_guild_memberships = NULL,
  max_services_active = NULL,
  max_courses = NULL,
  max_guilds_created = NULL,
  is_public = true
WHERE code = 'PRO';

UPDATE public.subscription_plans SET
  name = 'Territoire',
  monthly_price_amount = 199,
  yearly_price_amount = 1990,
  member_discount_percent = 20,
  max_guild_memberships = NULL,
  max_services_active = NULL,
  max_courses = NULL,
  max_guilds_created = NULL,
  is_public = true
WHERE code = 'TERRITORY_BUILDER';

-- Structure : les avantages de Pro pour chaque siège, plus les outils d'une organisation.
INSERT INTO public.subscription_plans (
  code, name, description, monthly_price_amount, monthly_price_currency,
  free_quests_per_week, max_guild_memberships, max_pods, max_services_active, max_courses,
  xp_multiplier, stripe_price_id, monthly_included_credits, visibility_ranking,
  ai_muse_mode, can_create_company, custom_guild_tools, commission_discount_percentage,
  max_territories, can_create_territory, max_attachment_size_mb,
  partnership_proposals_enabled, fundraising_tools_enabled, ai_agents_enabled,
  territory_intelligence_enabled, memory_engine_enabled, broadcast_enabled, is_public, monthly_agent_interactions
)
SELECT
  'STRUCTURE', 'Structure', 'For an organisation or a guild: Pro for each seat, plus broadcast, agents, memory and analytics.',
  12, p.monthly_price_currency,
  p.free_quests_per_week, NULL, p.max_pods, NULL, NULL,
  p.xp_multiplier, NULL, p.monthly_included_credits, p.visibility_ranking,
  p.ai_muse_mode, p.can_create_company, p.custom_guild_tools, p.commission_discount_percentage,
  p.max_territories, p.can_create_territory, p.max_attachment_size_mb,
  true, true, true,
  true, true, true, true, p.monthly_agent_interactions
FROM public.subscription_plans p
WHERE p.code = 'PRO'
  AND NOT EXISTS (SELECT 1 FROM public.subscription_plans WHERE code = 'STRUCTURE');

UPDATE public.subscription_plans SET
  monthly_price_amount = 12,
  yearly_price_amount = 120,
  price_per_seat = true,
  min_seats = 3,
  member_discount_percent = 20,
  max_guilds_created = NULL,
  is_public = true
WHERE code = 'STRUCTURE';

-- Les anciens plans sortent de l'offre ; leurs abonnés gardent leur ligne et leurs droits jusqu'au terme.
UPDATE public.subscription_plans SET is_public = false
WHERE code NOT IN ('FREE', 'PRO', 'STRUCTURE', 'TERRITORY_BUILDER');

-- ─── B. user_subscriptions : plus d'écriture d'un compte ───────────────────────────────────────────────────────
-- 20260210000121 laissait la personne insérer et modifier sa propre ligne (donc choisir son plan). Toute règle
-- d'écriture est retirée, y compris une règle ajoutée sous un autre nom (drizzle/migrations de Lovable).
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT policyname FROM pg_policies
           WHERE schemaname = 'public' AND tablename = 'user_subscriptions' AND cmd <> 'SELECT'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.user_subscriptions', r.policyname);
  END LOOP;
END $$;
REVOKE INSERT, UPDATE, DELETE ON public.user_subscriptions FROM anon, authenticated;

ALTER TABLE public.user_subscriptions
  ADD COLUMN IF NOT EXISTS billing_interval text,
  ADD COLUMN IF NOT EXISTS member_discount boolean NOT NULL DEFAULT false;

DO $$ BEGIN
  ALTER TABLE public.user_subscriptions ADD CONSTRAINT user_subscriptions_billing_interval_check
    CHECK (billing_interval IS NULL OR billing_interval IN ('month', 'year'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─── C. Abonnement Structure d'une organisation ou d'une guilde ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.entity_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('company', 'guild')),
  entity_id uuid NOT NULL,
  plan_id uuid NOT NULL REFERENCES public.subscription_plans(id),
  seats integer NOT NULL CHECK (seats >= 1),
  billing_interval text NOT NULL CHECK (billing_interval IN ('month', 'year')),
  status public.subscription_status NOT NULL DEFAULT 'ACTIVE',
  member_discount boolean NOT NULL DEFAULT false,
  stripe_subscription_id text UNIQUE,
  stripe_customer_id text,
  valid_until timestamptz,
  started_at timestamptz NOT NULL DEFAULT now(),
  canceled_at timestamptz,
  created_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_entity_subscriptions_entity ON public.entity_subscriptions (entity_type, entity_id);

DROP TRIGGER IF EXISTS update_entity_subscriptions_updated_at ON public.entity_subscriptions;
CREATE TRIGGER update_entity_subscriptions_updated_at
  BEFORE UPDATE ON public.entity_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.entity_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.entity_subscriptions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.entity_subscriptions TO authenticated;
GRANT ALL ON TABLE public.entity_subscriptions TO service_role;

DROP POLICY IF EXISTS "Entity admins read their structure subscription" ON public.entity_subscriptions;
CREATE POLICY "Entity admins read their structure subscription" ON public.entity_subscriptions
  FOR SELECT TO authenticated
  USING (
    (entity_type = 'company' AND public.is_company_admin(entity_id, auth.uid()))
    OR (entity_type = 'guild' AND public.is_guild_admin(entity_id, auth.uid()))
    OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin')
  );

COMMENT ON TABLE public.entity_subscriptions IS
  'Abonnement Structure d''une organisation ou d''une guilde (sièges). Lu par ses admins ; écrit par le webhook Stripe seulement.';

ALTER TABLE public.user_subscriptions
  ADD COLUMN IF NOT EXISTS entity_subscription_id uuid REFERENCES public.entity_subscriptions(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_entity_subscription
  ON public.user_subscriptions (entity_subscription_id) WHERE entity_subscription_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_stripe ON public.user_subscriptions (stripe_subscription_id)
  WHERE stripe_subscription_id IS NOT NULL;

COMMENT ON COLUMN public.user_subscriptions.entity_subscription_id IS
  'Siège d''un abonnement Structure : la personne a le plan Structure tant que le siège lui est attribué.';

-- ─── D. Limites de création ────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.plan_extra_allowances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('quest', 'guild', 'course')),
  cost_credits integer NOT NULL CHECK (cost_credits > 0),
  request_id uuid NOT NULL,
  credit_transaction_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz,
  consumed_entity_id uuid,
  UNIQUE (user_id, request_id)
);
CREATE INDEX IF NOT EXISTS idx_plan_extra_allowances_open
  ON public.plan_extra_allowances (user_id, kind) WHERE consumed_at IS NULL;

ALTER TABLE public.plan_extra_allowances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.plan_extra_allowances FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.plan_extra_allowances TO authenticated;
GRANT ALL ON TABLE public.plan_extra_allowances TO service_role;
DROP POLICY IF EXISTS "Own plan extras" ON public.plan_extra_allowances;
CREATE POLICY "Own plan extras" ON public.plan_extra_allowances FOR SELECT TO authenticated USING (user_id = auth.uid());

COMMENT ON TABLE public.plan_extra_allowances IS
  'Création au-delà du plan payée en crédits (buy_plan_extra), consommée par la création suivante. Aucune écriture d''un compte.';

-- Coût en crédits d'une création au-delà du plan (montants d'avant : quête 10, guilde 5, formation 8).
CREATE OR REPLACE FUNCTION public.plan_extra_cost(p_kind text)
RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_kind WHEN 'quest' THEN 10 WHEN 'guild' THEN 5 WHEN 'course' THEN 8 END
$$;

-- Début de la semaine (lundi, heure de Paris).
CREATE OR REPLACE FUNCTION public.plan_week_start()
RETURNS timestamptz LANGUAGE sql STABLE AS $$
  SELECT date_trunc('week', now() AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'Europe/Paris'
$$;

-- Plan en cours d'une personne : sa ligne courante active (la sienne ou un siège), sinon FREE.
CREATE OR REPLACE FUNCTION public.plan_of_user(p_user uuid)
RETURNS public.subscription_plans
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT sp.* FROM public.subscription_plans sp
  WHERE sp.id = coalesce(
    (SELECT us.plan_id FROM public.user_subscriptions us
     WHERE us.user_id = p_user AND us.is_current AND us.status IN ('ACTIVE', 'TRIAL')
     ORDER BY us.started_at DESC LIMIT 1),
    (SELECT f.id FROM public.subscription_plans f WHERE f.code = 'FREE'))
$$;
REVOKE ALL ON FUNCTION public.plan_of_user(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_of_user(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.plan_limit_value(p_plan public.subscription_plans, p_kind text)
RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_kind
    WHEN 'quest' THEN p_plan.free_quests_per_week
    WHEN 'guild' THEN p_plan.max_guilds_created
    WHEN 'course' THEN p_plan.max_courses
  END
$$;

-- Ce que la personne a déjà créé : quêtes de la semaine (supprimées comprises), guildes et formations non supprimées.
CREATE OR REPLACE FUNCTION public.plan_creation_used(p_user uuid, p_kind text)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (CASE p_kind
    WHEN 'quest' THEN (SELECT count(*) FROM public.quests q
                       WHERE q.created_by_user_id = p_user AND q.created_at >= public.plan_week_start())
    WHEN 'guild' THEN (SELECT count(*) FROM public.guilds g
                       WHERE g.created_by_user_id = p_user AND NOT coalesce(g.is_deleted, false))
    WHEN 'course' THEN (SELECT count(*) FROM public.courses c
                        WHERE c.owner_user_id = p_user AND NOT coalesce(c.is_deleted, false))
  END)::integer
$$;
REVOKE ALL ON FUNCTION public.plan_creation_used(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_creation_used(uuid, text) TO service_role;

-- Sans limite : superadmins, et les 30 premiers jours d'un compte (GRACE_PERIOD_DAYS, règle d'avant gardée).
CREATE OR REPLACE FUNCTION public.plan_limits_waived(p_user uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_user IS NOT NULL AND (
    public.has_role(p_user, 'superadmin')
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = p_user AND p.created_at > now() - interval '30 days')
  )
$$;
REVOKE ALL ON FUNCTION public.plan_limits_waived(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_limits_waived(uuid) TO service_role;

-- Admission d'une création qui vient d'être insérée (appelée par le déclencheur AFTER INSERT) : sous la limite, rien ;
-- au-delà, un droit acheté est consommé, sinon la création est refusée (plan_limit_reached, détail = le genre).
-- Elle ne fait rien pour une ligne qui n'est pas de l'appelant ou qui n'est pas née dans cette transaction : appelée
-- seule, elle ne consomme rien.
CREATE OR REPLACE FUNCTION public.plan_limit_admit(p_kind text, p_entity_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_plan public.subscription_plans;
  v_limit integer;
  v_slot uuid;
  v_fresh boolean;
BEGIN
  IF v_uid IS NULL OR p_kind NOT IN ('quest', 'guild', 'course') OR p_entity_id IS NULL THEN
    RETURN;
  END IF;

  v_fresh := CASE p_kind
    WHEN 'quest' THEN EXISTS (SELECT 1 FROM quests WHERE id = p_entity_id AND created_by_user_id = v_uid AND created_at = now())
    WHEN 'guild' THEN EXISTS (SELECT 1 FROM guilds WHERE id = p_entity_id AND created_by_user_id = v_uid AND created_at = now())
    WHEN 'course' THEN EXISTS (SELECT 1 FROM courses WHERE id = p_entity_id AND owner_user_id = v_uid AND created_at = now())
  END;
  IF NOT v_fresh OR public.plan_limits_waived(v_uid) THEN
    RETURN;
  END IF;

  v_plan := public.plan_of_user(v_uid);
  v_limit := public.plan_limit_value(v_plan, p_kind);
  IF v_limit IS NULL THEN
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('plan_limit:' || v_uid::text || ':' || p_kind, 0));
  -- La ligne insérée est déjà comptée.
  IF public.plan_creation_used(v_uid, p_kind) <= v_limit THEN
    RETURN;
  END IF;

  UPDATE plan_extra_allowances SET consumed_at = now(), consumed_entity_id = p_entity_id
  WHERE id = (SELECT a.id FROM plan_extra_allowances a
              WHERE a.user_id = v_uid AND a.kind = p_kind AND a.consumed_at IS NULL
              ORDER BY a.created_at LIMIT 1 FOR UPDATE)
  RETURNING id INTO v_slot;

  IF v_slot IS NULL THEN
    RAISE EXCEPTION 'plan_limit_reached' USING ERRCODE = 'P0001', DETAIL = p_kind, HINT = 'buy_plan_extra';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.plan_limit_admit(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.plan_limit_admit(text, uuid) TO authenticated, service_role;

-- Écriture directe d'un compte : date de création et créateur fixés par la base.
CREATE OR REPLACE FUNCTION public.plan_creation_stamp()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
  ELSE
    NEW.created_at := OLD.created_at;
    IF TG_TABLE_NAME = 'courses' THEN
      NEW.owner_user_id := OLD.owner_user_id;
    ELSE
      NEW.created_by_user_id := OLD.created_by_user_id;
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.plan_creation_limit()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    PERFORM public.plan_limit_admit(TG_ARGV[0], NEW.id);
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS plan_creation_stamp ON public.quests;
CREATE TRIGGER plan_creation_stamp BEFORE INSERT OR UPDATE OF created_at, created_by_user_id ON public.quests
  FOR EACH ROW EXECUTE FUNCTION public.plan_creation_stamp();
DROP TRIGGER IF EXISTS plan_creation_stamp ON public.guilds;
CREATE TRIGGER plan_creation_stamp BEFORE INSERT OR UPDATE OF created_at, created_by_user_id ON public.guilds
  FOR EACH ROW EXECUTE FUNCTION public.plan_creation_stamp();
DROP TRIGGER IF EXISTS plan_creation_stamp ON public.courses;
CREATE TRIGGER plan_creation_stamp BEFORE INSERT OR UPDATE OF created_at, owner_user_id ON public.courses
  FOR EACH ROW EXECUTE FUNCTION public.plan_creation_stamp();

DROP TRIGGER IF EXISTS plan_creation_limit ON public.quests;
CREATE TRIGGER plan_creation_limit AFTER INSERT ON public.quests
  FOR EACH ROW EXECUTE FUNCTION public.plan_creation_limit('quest');
DROP TRIGGER IF EXISTS plan_creation_limit ON public.guilds;
CREATE TRIGGER plan_creation_limit AFTER INSERT ON public.guilds
  FOR EACH ROW EXECUTE FUNCTION public.plan_creation_limit('guild');
DROP TRIGGER IF EXISTS plan_creation_limit ON public.courses;
CREATE TRIGGER plan_creation_limit AFTER INSERT ON public.courses
  FOR EACH ROW EXECUTE FUNCTION public.plan_creation_limit('course');

-- Acheter une création au-delà du plan : vrai débit (garde des profils, ctg.credits_debit), une fois par demande.
-- Rien n'est débité si la personne est encore sous sa limite ou a déjà un droit non utilisé.
CREATE OR REPLACE FUNCTION public.buy_plan_extra(p_kind text, p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_plan public.subscription_plans;
  v_limit integer;
  v_cost integer;
  v_rows integer;
  v_tx uuid;
  v_existing public.plan_extra_allowances;
  v_balance integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('quest', 'guild', 'course') OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'Demande invalide' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('plan_limit:' || v_uid::text || ':' || p_kind, 0));

  SELECT * INTO v_existing FROM plan_extra_allowances WHERE user_id = v_uid AND request_id = p_request_id;
  IF FOUND THEN
    RETURN jsonb_build_object('status', 'already', 'kind', v_existing.kind, 'cost', v_existing.cost_credits);
  END IF;

  IF public.plan_limits_waived(v_uid) THEN
    RETURN jsonb_build_object('status', 'not_needed', 'kind', p_kind, 'cost', 0);
  END IF;
  v_plan := public.plan_of_user(v_uid);
  v_limit := public.plan_limit_value(v_plan, p_kind);
  IF v_limit IS NULL OR public.plan_creation_used(v_uid, p_kind) < v_limit THEN
    RETURN jsonb_build_object('status', 'not_needed', 'kind', p_kind, 'cost', 0);
  END IF;
  IF EXISTS (SELECT 1 FROM plan_extra_allowances WHERE user_id = v_uid AND kind = p_kind AND consumed_at IS NULL) THEN
    RETURN jsonb_build_object('status', 'available', 'kind', p_kind, 'cost', 0);
  END IF;

  v_cost := public.plan_extra_cost(p_kind);
  PERFORM set_config('ctg.credits_debit', 'on', true);
  UPDATE profiles SET credits_balance = credits_balance - v_cost
  WHERE user_id = v_uid AND coalesce(credits_balance, 0) >= v_cost
  RETURNING credits_balance INTO v_balance;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  PERFORM set_config('ctg.credits_debit', '', true);
  IF v_rows = 0 THEN
    RAISE EXCEPTION 'insufficient_credits' USING ERRCODE = 'P0001', DETAIL = v_cost::text;
  END IF;

  INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type)
  VALUES (v_uid, 'PLAN_EXTRA_' || upper(p_kind), -v_cost, 'Création au-delà du plan', 'plan_extra')
  RETURNING id INTO v_tx;

  INSERT INTO plan_extra_allowances (user_id, kind, cost_credits, request_id, credit_transaction_id)
  VALUES (v_uid, p_kind, v_cost, p_request_id, v_tx);

  RETURN jsonb_build_object('status', 'bought', 'kind', p_kind, 'cost', v_cost, 'balance', v_balance);
END $$;
REVOKE ALL ON FUNCTION public.buy_plan_extra(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buy_plan_extra(text, uuid) TO authenticated, service_role;

-- Ce que voit la personne : son plan, d'où il vient, ses compteurs, ses droits achetés, son statut de sociétaire.
CREATE OR REPLACE FUNCTION public.my_plan_usage()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_plan public.subscription_plans;
  v_sub public.user_subscriptions;
  v_profile record;
  v_usage jsonb := '{}'::jsonb;
  v_kind text;
  v_entity jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501';
  END IF;
  v_plan := public.plan_of_user(v_uid);
  SELECT * INTO v_sub FROM user_subscriptions
  WHERE user_id = v_uid AND is_current AND status IN ('ACTIVE', 'TRIAL')
  ORDER BY started_at DESC LIMIT 1;
  SELECT created_at, coalesce(credits_balance, 0) AS credits INTO v_profile FROM profiles WHERE user_id = v_uid;

  FOREACH v_kind IN ARRAY ARRAY['quest', 'guild', 'course'] LOOP
    v_usage := v_usage || jsonb_build_object(v_kind, jsonb_build_object(
      'used', public.plan_creation_used(v_uid, v_kind),
      'limit', public.plan_limit_value(v_plan, v_kind),
      'extra_available', (SELECT count(*) FROM plan_extra_allowances
                          WHERE user_id = v_uid AND kind = v_kind AND consumed_at IS NULL),
      'cost', public.plan_extra_cost(v_kind)));
  END LOOP;

  IF v_sub.entity_subscription_id IS NOT NULL THEN
    SELECT jsonb_build_object('type', es.entity_type, 'id', es.entity_id,
             'name', CASE es.entity_type
               WHEN 'company' THEN (SELECT c.name FROM companies c WHERE c.id = es.entity_id)
               ELSE (SELECT g.name FROM guilds g WHERE g.id = es.entity_id) END)
    INTO v_entity FROM entity_subscriptions es WHERE es.id = v_sub.entity_subscription_id;
  END IF;

  RETURN jsonb_build_object(
    'plan', to_jsonb(v_plan) - 'stripe_price_id',
    'source', CASE WHEN v_sub.id IS NULL OR v_plan.code = 'FREE' THEN 'free'
                   WHEN v_sub.entity_subscription_id IS NOT NULL THEN 'seat' ELSE 'own' END,
    'valid_until', v_sub.valid_until,
    'billing_interval', v_sub.billing_interval,
    'member_discount', coalesce(v_sub.member_discount, false),
    'has_stripe_subscription', coalesce(v_sub.stripe_subscription_id, '') LIKE 'sub\_%',
    'seat_entity', v_entity,
    'limits_waived', public.plan_limits_waived(v_uid),
    'is_superadmin', public.has_role(v_uid, 'superadmin'),
    'grace_days_left', CASE WHEN v_profile.created_at > now() - interval '30 days'
                            THEN ceil(extract(epoch FROM (v_profile.created_at + interval '30 days' - now())) / 86400)::integer
                            ELSE 0 END,
    'is_cooperative_member', public.is_cooperative_member(v_uid),
    'credits_balance', coalesce(v_profile.credits, 0),
    'week_start', public.plan_week_start(),
    'usage', v_usage
  );
END $$;
REVOKE ALL ON FUNCTION public.my_plan_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_plan_usage() TO authenticated, service_role;

-- ─── E. Sièges Structure ───────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.entity_admin_of(p_user uuid, p_entity_type text, p_entity_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_user IS NOT NULL AND CASE p_entity_type
    WHEN 'company' THEN EXISTS (SELECT 1 FROM companies c WHERE c.id = p_entity_id AND NOT coalesce(c.is_deleted, false))
                        AND public.is_company_admin(p_entity_id, p_user)
    WHEN 'guild' THEN EXISTS (SELECT 1 FROM guilds g WHERE g.id = p_entity_id AND NOT coalesce(g.is_deleted, false))
                      AND public.is_guild_admin(p_entity_id, p_user)
    ELSE false END
$$;
REVOKE ALL ON FUNCTION public.entity_admin_of(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.entity_admin_of(uuid, text, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.entity_member_of(p_user uuid, p_entity_type text, p_entity_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_user IS NOT NULL AND CASE p_entity_type
    WHEN 'company' THEN EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = p_entity_id AND m.user_id = p_user)
    WHEN 'guild' THEN EXISTS (SELECT 1 FROM guild_members m WHERE m.guild_id = p_entity_id AND m.user_id = p_user)
    ELSE false END
$$;
REVOKE ALL ON FUNCTION public.entity_member_of(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.entity_member_of(uuid, text, uuid) TO service_role;

-- Une organisation sociétaire : au moins une part non remboursée à son nom (shareholdings.company_id).
CREATE OR REPLACE FUNCTION public.company_holds_shares(p_company uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_company IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.shareholdings sh
    WHERE sh.company_id = p_company AND sh.refunded_at IS NULL AND sh.number_of_shares > 0
  )
$$;
REVOKE ALL ON FUNCTION public.company_holds_shares(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_holds_shares(uuid) TO service_role;

-- Le payeur a-t-il droit à la remise sociétaire ? Une personne : is_cooperative_member. Une organisation : une part à
-- son nom. Une guilde : non (shareholdings ne relie aucune part à une guilde).
CREATE OR REPLACE FUNCTION public.subscription_payer_is_member(p_user uuid, p_entity_type text, p_entity_id uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_entity_type IS NULL THEN
    RETURN public.is_cooperative_member(p_user);
  ELSIF p_entity_type = 'company' THEN
    RETURN public.company_holds_shares(p_entity_id);
  END IF;
  RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.subscription_payer_is_member(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.subscription_payer_is_member(uuid, text, uuid) TO service_role;

-- Les organisations et guildes que l'appelant administre, et leur abonnement Structure en cours.
CREATE OR REPLACE FUNCTION public.my_structure_payers()
RETURNS TABLE (entity_type text, entity_id uuid, name text, holds_shares boolean,
               subscription_id uuid, seats integer, seats_used integer, billing_interval text, valid_until timestamptz,
               member_discount boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH mine AS (
    SELECT 'company'::text AS entity_type, c.id AS entity_id, c.name::text AS name
    FROM companies c
    WHERE NOT coalesce(c.is_deleted, false) AND public.is_company_admin(c.id, auth.uid())
      AND EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = c.id AND m.user_id = auth.uid())
    UNION ALL
    SELECT 'guild', g.id, g.name::text
    FROM guilds g
    WHERE NOT coalesce(g.is_deleted, false)
      AND EXISTS (SELECT 1 FROM guild_members m WHERE m.guild_id = g.id AND m.user_id = auth.uid())
      AND public.is_guild_admin(g.id, auth.uid())
  )
  SELECT m.entity_type, m.entity_id, m.name,
         CASE WHEN m.entity_type = 'company' THEN public.company_holds_shares(m.entity_id) ELSE false END,
         es.id, es.seats,
         (SELECT count(*)::integer FROM user_subscriptions us WHERE us.entity_subscription_id = es.id AND us.is_current),
         es.billing_interval, es.valid_until, es.member_discount
  FROM mine m
  LEFT JOIN LATERAL (
    SELECT * FROM entity_subscriptions e
    WHERE e.entity_type = m.entity_type AND e.entity_id = m.entity_id AND e.status IN ('ACTIVE', 'TRIAL')
    ORDER BY e.started_at DESC LIMIT 1
  ) es ON true
  WHERE auth.uid() IS NOT NULL
  ORDER BY m.name
$$;
REVOKE ALL ON FUNCTION public.my_structure_payers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_structure_payers() TO authenticated, service_role;

-- Les membres d'une structure abonnée, pour ses admins : qui a un siège, qui a déjà un plan payant.
CREATE OR REPLACE FUNCTION public.structure_seat_members(p_entity_subscription_id uuid)
RETURNS TABLE (user_id uuid, name text, avatar_url text, has_seat boolean, has_other_plan boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_es public.entity_subscriptions;
BEGIN
  SELECT * INTO v_es FROM entity_subscriptions WHERE id = p_entity_subscription_id;
  IF NOT FOUND OR NOT public.entity_admin_of(auth.uid(), v_es.entity_type, v_es.entity_id) THEN
    RAISE EXCEPTION 'Réservé aux admins de la structure' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH members AS (
    SELECT m.user_id FROM company_members m WHERE v_es.entity_type = 'company' AND m.company_id = v_es.entity_id
    UNION
    SELECT m.user_id FROM guild_members m WHERE v_es.entity_type = 'guild' AND m.guild_id = v_es.entity_id
  )
  SELECT mb.user_id, p.name::text, p.avatar_url::text,
         EXISTS (SELECT 1 FROM user_subscriptions us
                 WHERE us.user_id = mb.user_id AND us.is_current AND us.entity_subscription_id = v_es.id),
         EXISTS (SELECT 1 FROM user_subscriptions us JOIN subscription_plans sp ON sp.id = us.plan_id
                 WHERE us.user_id = mb.user_id AND us.is_current AND us.status IN ('ACTIVE', 'TRIAL')
                   AND sp.code <> 'FREE' AND us.entity_subscription_id IS DISTINCT FROM v_es.id)
  FROM members mb
  JOIN profiles p ON p.user_id = mb.user_id
  ORDER BY p.name;
END $$;
REVOKE ALL ON FUNCTION public.structure_seat_members(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.structure_seat_members(uuid) TO authenticated, service_role;

-- Remettre une personne sur la base gratuite si elle n'a plus de ligne courante.
CREATE OR REPLACE FUNCTION public.plan_revert_to_free(p_user uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_free uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM user_subscriptions WHERE user_id = p_user AND is_current) THEN
    RETURN;
  END IF;
  SELECT id INTO v_free FROM subscription_plans WHERE code = 'FREE';
  IF v_free IS NOT NULL THEN
    INSERT INTO user_subscriptions (user_id, plan_id, status, is_current) VALUES (p_user, v_free, 'ACTIVE', true);
  END IF;
  UPDATE profiles SET current_plan_code = 'FREE' WHERE user_id = p_user;
END $$;
REVOKE ALL ON FUNCTION public.plan_revert_to_free(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_revert_to_free(uuid) TO service_role;

-- Donner un siège : admin de la structure, à un de ses membres qui est sur la base gratuite, dans la limite des sièges.
CREATE OR REPLACE FUNCTION public.assign_structure_seat(p_entity_subscription_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_es public.entity_subscriptions;
  v_used integer;
  v_current public.user_subscriptions;
  v_code text;
BEGIN
  SELECT * INTO v_es FROM entity_subscriptions WHERE id = p_entity_subscription_id FOR UPDATE;
  IF NOT FOUND OR NOT public.entity_admin_of(auth.uid(), v_es.entity_type, v_es.entity_id) THEN
    RAISE EXCEPTION 'Réservé aux admins de la structure' USING ERRCODE = '42501';
  END IF;
  IF v_es.status NOT IN ('ACTIVE', 'TRIAL') OR (v_es.valid_until IS NOT NULL AND v_es.valid_until < now()) THEN
    RAISE EXCEPTION 'subscription_inactive' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.entity_member_of(p_user_id, v_es.entity_type, v_es.entity_id) THEN
    RAISE EXCEPTION 'not_a_member' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_current FROM user_subscriptions WHERE user_id = p_user_id AND is_current ORDER BY started_at DESC LIMIT 1;
  IF v_current.entity_subscription_id = v_es.id THEN
    RETURN jsonb_build_object('status', 'already');
  END IF;
  SELECT code INTO v_code FROM subscription_plans WHERE id = v_current.plan_id;
  IF v_current.id IS NOT NULL AND v_current.status IN ('ACTIVE', 'TRIAL') AND coalesce(v_code, 'FREE') <> 'FREE' THEN
    RAISE EXCEPTION 'already_subscribed' USING ERRCODE = 'P0001';
  END IF;

  SELECT count(*) INTO v_used FROM user_subscriptions WHERE entity_subscription_id = v_es.id AND is_current;
  IF v_used >= v_es.seats THEN
    RAISE EXCEPTION 'no_seat_left' USING ERRCODE = 'P0001';
  END IF;

  UPDATE user_subscriptions SET is_current = false, status = 'CANCELED', canceled_at = now()
  WHERE user_id = p_user_id AND is_current;
  INSERT INTO user_subscriptions (user_id, plan_id, status, is_current, valid_until, entity_subscription_id, billing_interval)
  VALUES (p_user_id, v_es.plan_id, 'ACTIVE', true, v_es.valid_until, v_es.id, v_es.billing_interval);
  UPDATE profiles SET current_plan_code = (SELECT code FROM subscription_plans WHERE id = v_es.plan_id)
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object('status', 'assigned', 'seats_used', v_used + 1, 'seats', v_es.seats);
END $$;
REVOKE ALL ON FUNCTION public.assign_structure_seat(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_structure_seat(uuid, uuid) TO authenticated, service_role;

-- Rendre un siège : un admin de la structure, ou la personne elle-même ; elle revient à la base gratuite.
CREATE OR REPLACE FUNCTION public.release_structure_seat(p_entity_subscription_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_es public.entity_subscriptions;
  v_rows integer;
BEGIN
  SELECT * INTO v_es FROM entity_subscriptions WHERE id = p_entity_subscription_id FOR UPDATE;
  IF NOT FOUND OR NOT (auth.uid() = p_user_id OR public.entity_admin_of(auth.uid(), v_es.entity_type, v_es.entity_id)) THEN
    RAISE EXCEPTION 'Réservé aux admins de la structure' USING ERRCODE = '42501';
  END IF;
  UPDATE user_subscriptions SET is_current = false, status = 'CANCELED', canceled_at = now()
  WHERE user_id = p_user_id AND entity_subscription_id = v_es.id AND is_current;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows > 0 THEN
    PERFORM public.plan_revert_to_free(p_user_id);
  END IF;
  RETURN jsonb_build_object('status', CASE WHEN v_rows > 0 THEN 'released' ELSE 'none' END);
END $$;
REVOKE ALL ON FUNCTION public.release_structure_seat(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_structure_seat(uuid, uuid) TO authenticated, service_role;

-- ─── F. Fonctions du serveur (create-checkout, stripe-webhook, subscription-enforcement) ──────────────────────
-- Le payeur peut-il acheter Structure pour cette entité ? Admin et membre, entité non supprimée.
CREATE OR REPLACE FUNCTION public.can_pay_structure_plan(p_user uuid, p_entity_type text, p_entity_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.entity_admin_of(p_user, p_entity_type, p_entity_id)
     AND public.entity_member_of(p_user, p_entity_type, p_entity_id)
$$;
REVOKE ALL ON FUNCTION public.can_pay_structure_plan(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_pay_structure_plan(uuid, text, uuid) TO service_role;

-- Abonnement personnel payé (checkout.session.completed). Relivré : sans effet.
CREATE OR REPLACE FUNCTION public.record_plan_subscription(
  p_user uuid, p_plan_code text, p_interval text, p_stripe_subscription_id text,
  p_valid_until timestamptz, p_member_discount boolean
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_plan public.subscription_plans;
BEGIN
  IF p_user IS NULL OR coalesce(p_stripe_subscription_id, '') NOT LIKE 'sub\_%' THEN
    RAISE EXCEPTION 'Demande invalide' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_plan FROM subscription_plans WHERE code = p_plan_code;
  IF NOT FOUND OR v_plan.price_per_seat THEN
    RAISE EXCEPTION 'Plan inconnu : %', p_plan_code USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('plan_sub:' || p_stripe_subscription_id, 0));
  IF EXISTS (SELECT 1 FROM user_subscriptions WHERE stripe_subscription_id = p_stripe_subscription_id) THEN
    RETURN jsonb_build_object('status', 'already');
  END IF;

  UPDATE user_subscriptions SET is_current = false, status = 'CANCELED', canceled_at = coalesce(canceled_at, now())
  WHERE user_id = p_user AND is_current;
  INSERT INTO user_subscriptions (user_id, plan_id, status, is_current, stripe_subscription_id, started_at, valid_until,
                                  billing_interval, member_discount)
  VALUES (p_user, v_plan.id, 'ACTIVE', true, p_stripe_subscription_id, now(), p_valid_until,
          CASE WHEN p_interval IN ('month', 'year') THEN p_interval END, coalesce(p_member_discount, false));
  UPDATE profiles SET current_plan_code = v_plan.code WHERE user_id = p_user;
  RETURN jsonb_build_object('status', 'recorded', 'plan', v_plan.code);
END $$;
REVOKE ALL ON FUNCTION public.record_plan_subscription(uuid, text, text, text, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_plan_subscription(uuid, text, text, text, timestamptz, boolean) TO service_role;

-- Abonnement Structure payé. L'acheteur reçoit un siège s'il est membre et sur la base gratuite.
CREATE OR REPLACE FUNCTION public.record_entity_subscription(
  p_entity_type text, p_entity_id uuid, p_plan_code text, p_interval text, p_seats integer,
  p_stripe_subscription_id text, p_stripe_customer_id text, p_valid_until timestamptz, p_member_discount boolean,
  p_buyer uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_plan public.subscription_plans;
  v_id uuid;
  v_current public.user_subscriptions;
  v_code text;
BEGIN
  IF coalesce(p_entity_type, '') NOT IN ('company', 'guild') OR p_entity_id IS NULL
     OR coalesce(p_stripe_subscription_id, '') NOT LIKE 'sub\_%' OR coalesce(p_interval, '') NOT IN ('month', 'year') THEN
    RAISE EXCEPTION 'Demande invalide' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_plan FROM subscription_plans WHERE code = p_plan_code;
  IF NOT FOUND OR NOT v_plan.price_per_seat OR coalesce(p_seats, 0) < v_plan.min_seats THEN
    RAISE EXCEPTION 'Plan ou sièges invalides' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('plan_sub:' || p_stripe_subscription_id, 0));
  IF EXISTS (SELECT 1 FROM entity_subscriptions WHERE stripe_subscription_id = p_stripe_subscription_id) THEN
    RETURN jsonb_build_object('status', 'already');
  END IF;

  INSERT INTO entity_subscriptions (entity_type, entity_id, plan_id, seats, billing_interval, status, member_discount,
                                    stripe_subscription_id, stripe_customer_id, valid_until, created_by_user_id)
  VALUES (p_entity_type, p_entity_id, v_plan.id, p_seats, p_interval, 'ACTIVE', coalesce(p_member_discount, false),
          p_stripe_subscription_id, p_stripe_customer_id, p_valid_until, p_buyer)
  RETURNING id INTO v_id;

  IF p_buyer IS NOT NULL AND public.entity_member_of(p_buyer, p_entity_type, p_entity_id) THEN
    SELECT * INTO v_current FROM user_subscriptions WHERE user_id = p_buyer AND is_current ORDER BY started_at DESC LIMIT 1;
    SELECT code INTO v_code FROM subscription_plans WHERE id = v_current.plan_id;
    IF v_current.id IS NULL OR coalesce(v_code, 'FREE') = 'FREE' OR v_current.status NOT IN ('ACTIVE', 'TRIAL') THEN
      UPDATE user_subscriptions SET is_current = false, status = 'CANCELED', canceled_at = now()
      WHERE user_id = p_buyer AND is_current;
      INSERT INTO user_subscriptions (user_id, plan_id, status, is_current, valid_until, entity_subscription_id, billing_interval)
      VALUES (p_buyer, v_plan.id, 'ACTIVE', true, p_valid_until, v_id, p_interval);
      UPDATE profiles SET current_plan_code = v_plan.code WHERE user_id = p_buyer;
    END IF;
  END IF;
  RETURN jsonb_build_object('status', 'recorded', 'entity_subscription_id', v_id);
END $$;
REVOKE ALL ON FUNCTION public.record_entity_subscription(text, uuid, text, text, integer, text, text, timestamptz, boolean, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_entity_subscription(text, uuid, text, text, integer, text, text, timestamptz, boolean, uuid)
  TO service_role;

-- Renouvellement ou changement de sièges (customer.subscription.updated) : nouvelle échéance ; un abonnement personnel
-- expiré entre-temps redevient courant si la personne est sur la base gratuite ; des sièges en trop sont rendus, les
-- derniers attribués d'abord.
CREATE OR REPLACE FUNCTION public.sync_plan_subscription(p_stripe_subscription_id text, p_valid_until timestamptz, p_seats integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_es public.entity_subscriptions;
  v_us public.user_subscriptions;
  v_code text;
  r record;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('plan_sub:' || coalesce(p_stripe_subscription_id, ''), 0));
  SELECT * INTO v_es FROM entity_subscriptions WHERE stripe_subscription_id = p_stripe_subscription_id;
  IF FOUND THEN
    UPDATE entity_subscriptions SET valid_until = coalesce(p_valid_until, valid_until),
      seats = CASE WHEN coalesce(p_seats, 0) >= 1 THEN p_seats ELSE seats END,
      status = CASE WHEN status = 'EXPIRED' THEN 'ACTIVE' ELSE status END
    WHERE id = v_es.id RETURNING * INTO v_es;
    UPDATE user_subscriptions SET valid_until = v_es.valid_until WHERE entity_subscription_id = v_es.id AND is_current;
    FOR r IN SELECT us.id, us.user_id FROM user_subscriptions us
             WHERE us.entity_subscription_id = v_es.id AND us.is_current
             ORDER BY us.started_at, us.id OFFSET v_es.seats LOOP
      UPDATE user_subscriptions SET is_current = false, status = 'CANCELED', canceled_at = now() WHERE id = r.id;
      PERFORM public.plan_revert_to_free(r.user_id);
    END LOOP;
    RETURN jsonb_build_object('status', 'synced', 'kind', 'entity');
  END IF;

  SELECT * INTO v_us FROM user_subscriptions WHERE stripe_subscription_id = p_stripe_subscription_id
  ORDER BY started_at DESC LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'unknown');
  END IF;
  UPDATE user_subscriptions SET valid_until = coalesce(p_valid_until, valid_until) WHERE id = v_us.id;
  IF NOT v_us.is_current AND v_us.status = 'EXPIRED' AND v_us.canceled_at IS NULL THEN
    SELECT sp.code INTO v_code FROM user_subscriptions us JOIN subscription_plans sp ON sp.id = us.plan_id
    WHERE us.user_id = v_us.user_id AND us.is_current LIMIT 1;
    IF coalesce(v_code, 'FREE') = 'FREE' THEN
      UPDATE user_subscriptions SET is_current = false WHERE user_id = v_us.user_id AND is_current;
      UPDATE user_subscriptions SET is_current = true, status = 'ACTIVE' WHERE id = v_us.id;
      UPDATE profiles SET current_plan_code = (SELECT code FROM subscription_plans WHERE id = v_us.plan_id)
      WHERE user_id = v_us.user_id;
    END IF;
  END IF;
  RETURN jsonb_build_object('status', 'synced', 'kind', 'user');
END $$;
REVOKE ALL ON FUNCTION public.sync_plan_subscription(text, timestamptz, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_plan_subscription(text, timestamptz, integer) TO service_role;

-- Fin d'abonnement (customer.subscription.deleted) : la personne ou chaque siège revient à la base gratuite.
CREATE OR REPLACE FUNCTION public.end_plan_subscription(p_stripe_subscription_id text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_es public.entity_subscriptions;
  r record;
  v_n integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('plan_sub:' || coalesce(p_stripe_subscription_id, ''), 0));
  SELECT * INTO v_es FROM entity_subscriptions WHERE stripe_subscription_id = p_stripe_subscription_id;
  IF FOUND THEN
    UPDATE entity_subscriptions SET status = 'CANCELED', canceled_at = coalesce(canceled_at, now()) WHERE id = v_es.id;
    FOR r IN SELECT id, user_id FROM user_subscriptions WHERE entity_subscription_id = v_es.id AND is_current LOOP
      UPDATE user_subscriptions SET is_current = false, status = 'CANCELED', canceled_at = now() WHERE id = r.id;
      PERFORM public.plan_revert_to_free(r.user_id);
      v_n := v_n + 1;
    END LOOP;
    RETURN jsonb_build_object('status', 'ended', 'kind', 'entity', 'seats_released', v_n);
  END IF;

  FOR r IN SELECT id, user_id, is_current FROM user_subscriptions WHERE stripe_subscription_id = p_stripe_subscription_id LOOP
    UPDATE user_subscriptions SET is_current = false, status = 'CANCELED', canceled_at = coalesce(canceled_at, now())
    WHERE id = r.id;
    PERFORM public.plan_revert_to_free(r.user_id);
    v_n := v_n + 1;
  END LOOP;
  RETURN jsonb_build_object('status', CASE WHEN v_n > 0 THEN 'ended' ELSE 'unknown' END, 'kind', 'user');
END $$;
REVOKE ALL ON FUNCTION public.end_plan_subscription(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.end_plan_subscription(text) TO service_role;

-- Renouvellement : le payeur est-il encore sociétaire ? Lu par le webhook avant la facture suivante.
CREATE OR REPLACE FUNCTION public.plan_subscription_member_status(p_stripe_subscription_id text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_es public.entity_subscriptions;
  v_us public.user_subscriptions;
BEGIN
  SELECT * INTO v_es FROM entity_subscriptions WHERE stripe_subscription_id = p_stripe_subscription_id;
  IF FOUND THEN
    RETURN jsonb_build_object('found', true, 'member_discount', v_es.member_discount,
      'is_member', public.subscription_payer_is_member(NULL, v_es.entity_type, v_es.entity_id));
  END IF;
  SELECT * INTO v_us FROM user_subscriptions WHERE stripe_subscription_id = p_stripe_subscription_id
  ORDER BY started_at DESC LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('found', true, 'member_discount', v_us.member_discount,
      'is_member', public.subscription_payer_is_member(v_us.user_id, NULL, NULL));
  END IF;
  RETURN jsonb_build_object('found', false);
END $$;
REVOKE ALL ON FUNCTION public.plan_subscription_member_status(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_subscription_member_status(text) TO service_role;

CREATE OR REPLACE FUNCTION public.set_plan_subscription_discount(p_stripe_subscription_id text, p_member_discount boolean)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.entity_subscriptions SET member_discount = p_member_discount WHERE stripe_subscription_id = p_stripe_subscription_id;
  UPDATE public.user_subscriptions SET member_discount = p_member_discount WHERE stripe_subscription_id = p_stripe_subscription_id;
$$;
REVOKE ALL ON FUNCTION public.set_plan_subscription_discount(text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_plan_subscription_discount(text, boolean) TO service_role;

-- Échéances passées (subscription-enforcement) : abonnement personnel ou Structure expiré, sièges compris.
CREATE OR REPLACE FUNCTION public.expire_lapsed_plan_subscriptions()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  v_users integer := 0;
  v_entities integer := 0;
BEGIN
  FOR r IN SELECT id FROM entity_subscriptions
           WHERE status IN ('ACTIVE', 'TRIAL') AND valid_until IS NOT NULL AND valid_until < now() LOOP
    UPDATE entity_subscriptions SET status = 'EXPIRED' WHERE id = r.id;
    v_entities := v_entities + 1;
  END LOOP;

  FOR r IN SELECT us.id, us.user_id FROM user_subscriptions us
           LEFT JOIN entity_subscriptions es ON es.id = us.entity_subscription_id
           WHERE us.is_current AND us.status IN ('ACTIVE', 'TRIAL')
             AND ((us.entity_subscription_id IS NULL AND us.valid_until IS NOT NULL AND us.valid_until < now())
                  OR (us.entity_subscription_id IS NOT NULL AND es.status NOT IN ('ACTIVE', 'TRIAL'))) LOOP
    UPDATE user_subscriptions SET status = 'EXPIRED', is_current = false WHERE id = r.id;
    PERFORM public.plan_revert_to_free(r.user_id);
    v_users := v_users + 1;
  END LOOP;
  RETURN jsonb_build_object('users', v_users, 'entities', v_entities);
END $$;
REVOKE ALL ON FUNCTION public.expire_lapsed_plan_subscriptions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_lapsed_plan_subscriptions() TO service_role;

-- Fonctions d'aide : aucun compte ne les appelle directement.
REVOKE ALL ON FUNCTION public.plan_limit_value(public.subscription_plans, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_limit_value(public.subscription_plans, text) TO service_role;

-- ─── G. Suppression de compte ──────────────────────────────────────────────────────────────────────────────────
-- Reprise entière de 20270119150000 ; deux lignes ajoutées : les droits achetés au-delà du plan sont effacés, le
-- créateur d'un abonnement Structure est vidé (l'abonnement est celui de la structure, il reste).
CREATE OR REPLACE FUNCTION public.account_deletion_plan()
RETURNS TABLE (step integer, table_name text, column_name text, action text)
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT (row_number() OVER ())::integer, t, c, a FROM (VALUES
    -- Assistant, Pi, agents : conversations et réglages privés
    ('assistant_proposals', 'user_id', 'delete'),
    ('assistant_sessions', 'user_id', 'delete'),
    ('assistant_settings', 'user_id', 'delete'),
    ('assistant_watches', 'user_id', 'delete'),
    ('pi_triggers', 'user_id', 'delete'),
    ('pi_memories', 'user_id', 'delete'),
    ('pi_news_seen', 'user_id', 'delete'),
    ('pi_conversations', 'user_id', 'delete'),
    ('action_cards', 'user_id', 'delete'),
    ('agent_conversations', 'user_id', 'delete'),
    ('agent_hires', 'user_id', 'delete'),
    ('agent_access_consents', 'user_id', 'delete'),
    ('agent_billing_profiles', 'payer_id', 'delete'),
    ('guild_agent_conversations', 'member_user_id', 'delete'),
    ('integration_drafts', 'user_id', 'delete'),
    ('entity_invitations', 'invited_user_id', 'delete'),
    ('entity_invitations', 'created_by', 'delete'),
    ('territory_chat_logs', 'user_id', 'set_null'),
    ('entity_invitations', 'used_by', 'set_null'),
    -- Compétences, CV, signaux
    ('capability_findings', 'owner_id', 'delete'),
    ('capability_runs', 'owner_id', 'delete'),
    ('capability_sector_notes', 'owner_id', 'delete'),
    ('capability_inputs', 'user_id', 'delete'),
    ('capabilities', 'owner_id', 'delete'),
    ('profile_signals', 'user_id', 'delete'),
    ('profile_masked_items', 'user_id', 'delete'),
    ('opportunity_feedback', 'user_id', 'delete'),
    ('opportunity_match_pings', 'user_id', 'delete'),
    ('opportunity_outcomes', 'helper_id', 'delete'),
    -- Disponibilités, agenda, jetons
    ('availability_exceptions', 'provider_user_id', 'delete'),
    ('availability_rules', 'provider_user_id', 'delete'),
    ('unit_availability', 'unit_id', 'delete'),
    ('calendar_busy_events', 'user_id', 'delete'),
    ('calendar_subcalendar_preferences', 'user_id', 'delete'),
    ('calendar_connections', 'user_id', 'delete'),
    ('ics_feeds', 'owner_user_id', 'delete'),
    ('site_codes', 'owner_id', 'delete'),
    ('site_sync_notifications', 'user_id', 'delete'),
    ('guild_mcp_tokens', 'created_by', 'delete'),
    -- Réglages, préférences, traces d'usage
    ('notification_preferences', 'user_id', 'delete'),
    ('notifications', 'user_id', 'delete'),
    -- Les notifications envoyées aux autres portent le nom de la personne dans leur texte : effacées aussi.
    ('notifications', 'sender_user_id', 'delete'),
    ('broadcast_recipients', 'user_id', 'delete'),
    ('digest_read_items', 'user_id', 'delete'),
    ('journey_step_skips', 'user_id', 'delete'),
    ('user_tab_preferences', 'user_id', 'delete'),
    ('user_work_items', 'user_id', 'delete'),
    ('user_pinned_quests', 'user_id', 'delete'),
    ('highlighted_quests', 'user_id', 'delete'),
    ('user_guild_favorites', 'user_id', 'delete'),
    ('quest_visits', 'user_id', 'delete'),
    ('rate_limit_entries', 'user_id', 'delete'),
    ('weekly_usage', 'user_id', 'delete'),
    ('plan_extra_allowances', 'user_id', 'delete'),
    ('personal_tasks', 'user_id', 'delete'),
    ('task_assignees', 'user_id', 'delete'),
    ('giveback_distribution_rules', 'user_id', 'delete'),
    ('referrals', 'owner_user_id', 'delete'),
    ('user_blocks', 'blocker_id', 'delete'),
    ('user_blocks', 'blocked_id', 'delete'),
    -- Profil : langues, territoires, sujets, gamification
    ('user_spoken_languages', 'user_id', 'delete'),
    ('user_territories', 'user_id', 'delete'),
    ('user_topics', 'user_id', 'delete'),
    ('topic_stewards', 'user_id', 'delete'),
    ('achievements', 'user_id', 'delete'),
    ('user_milestones', 'user_id', 'delete'),
    ('leaderboard_scores', 'user_id', 'delete'),
    ('xp_events', 'user_id', 'delete'),
    ('xp_transactions', 'user_id', 'delete'),
    ('activity_log', 'actor_user_id', 'delete'),
    ('websites', 'owner_id', 'delete'),
    ('search_index', 'entity_id', 'delete'),
    ('content_translations', 'entity_id', 'delete'),
    ('trust_edges', 'to_node_id', 'delete'),
    -- Suivis et appartenances
    ('follows', 'follower_id', 'delete'),
    ('follows', 'target_id', 'delete'),
    ('comment_mentions', 'mentioned_user_id', 'delete'),
    ('guild_members', 'user_id', 'delete'),
    ('company_members', 'user_id', 'delete'),
    ('pod_members', 'user_id', 'delete'),
    ('quest_participants', 'user_id', 'delete'),
    ('quest_register_optouts', 'user_id', 'delete'),
    ('quest_access_grants', 'user_id', 'delete'),
    ('quest_access_requests', 'user_id', 'delete'),
    ('quest_hosts', 'entity_id', 'delete'),
    ('quest_resources', 'offered_by', 'delete'),
    ('quest_update_upvotes', 'user_id', 'delete'),
    ('guild_applications', 'applicant_user_id', 'delete'),
    ('pod_applications', 'applicant_user_id', 'delete'),
    ('company_applications', 'applicant_user_id', 'delete'),
    ('guild_role_requests', 'user_id', 'delete'),
    ('guild_claim_requests', 'user_id', 'delete'),
    ('company_claim_requests', 'user_id', 'delete'),
    ('entity_suggestions', 'user_id', 'delete'),
    ('entity_edit_suggestions', 'suggested_by', 'delete'),
    ('guild_quest_proposals', 'proposed_by', 'delete'),
    ('integration_records', 'validated_by', 'delete'),
    ('stewardship_requests', 'requester_user_id', 'delete'),
    ('guild_affiliations', 'user_id', 'delete'),
    ('entity_member_roles', 'user_id', 'delete'),
    ('entity_member_roles_archive', 'user_id', 'delete'),
    ('methodology_practitioners', 'user_id', 'delete'),
    ('methodology_stewards', 'user_id', 'delete'),
    ('cooperative_designations', 'designated_user_id', 'delete'),
    ('college_seats', 'seat_user_id', 'delete'),
    ('college_seats', 'holder_user_id', 'delete'),
    ('course_enrollments', 'user_id', 'delete'),
    ('lesson_completions', 'user_id', 'delete'),
    -- Adhésions : les formules payées par la personne pour d'autres restent, sans payeur
    ('user_guild_plans', 'payer_user_id', 'set_null'),
    ('user_guild_plans', 'user_id', 'delete'),
    ('user_guild_memberships', 'user_id', 'delete'),
    ('user_subscriptions', 'user_id', 'delete'),
    ('user_roles', 'user_id', 'delete'),
    -- Références secondaires vidées
    ('companies', 'contact_user_id', 'set_null'),
    ('guilds', 'created_by_user_id', 'set_null'),
    ('entity_subscriptions', 'created_by_user_id', 'set_null'),
    ('feature_suggestions', 'user_id', 'set_null'),
    ('biopoints_budgets', 'allocated_by_user_id', 'set_null'),
    ('natural_systems', 'created_by_user_id', 'set_null'),
    ('quests', 'payout_user_id', 'set_null'),
    ('stewardship_requests', 'reviewed_by_user_id', 'set_null'),
    ('quest_campaigns', 'dispatched_by', 'set_null'),
    -- Gardé : d'autres en dépendent
    ('feed_posts', 'author_user_id', 'keep'),
    ('comments', 'author_id', 'keep'),
    ('quest_updates', 'author_id', 'keep'),
    ('direct_messages', 'sender_id', 'keep'),
    ('conversation_participants', 'user_id', 'keep'),
    ('conversations', 'created_by', 'keep'),
    ('broadcast_messages', 'sender_user_id', 'keep'),
    ('unit_chat_messages', 'sender_user_id', 'keep'),
    ('attachments', 'uploaded_by_user_id', 'keep'),
    ('post_upvotes', 'user_id', 'keep'),
    ('comment_upvotes', 'user_id', 'keep'),
    ('attachment_upvotes', 'user_id', 'keep'),
    ('quest_proposal_upvotes', 'user_id', 'keep'),
    ('starred_excerpts', 'created_by_user_id', 'keep'),
    ('starred_excerpt_upvotes', 'user_id', 'keep'),
    ('territory_excerpt_upvotes', 'user_id', 'keep'),
    ('trust_edge_useful_marks', 'user_id', 'keep'),
    ('trust_edges', 'from_node_id', 'keep'),
    ('contribution_logs', 'user_id', 'keep'),
    ('contribution_compensations', 'user_id', 'keep'),
    ('contribution_review_votes', 'reviewer_user_id', 'keep'),
    ('contributor_exits', 'user_id', 'keep'),
    ('exit_votes', 'voter_user_id', 'keep'),
    ('quest_value_pie_log', 'contributor_id', 'keep'),
    ('quest_distributions', 'distributed_by', 'keep'),
    ('quest_funding', 'funder_user_id', 'keep'),
    ('quest_funding_contributions', 'funder_user_id', 'keep'),
    ('mission_agreements', 'owner_user_id', 'keep'),
    ('contract_signatories', 'user_id', 'keep'),
    ('amendment_votes', 'user_id', 'keep'),
    ('decision_poll_votes', 'user_id', 'keep'),
    ('ritual_attendees', 'user_id', 'keep'),
    ('bookings', 'requester_id', 'keep'),
    ('bookings', 'provider_user_id', 'keep'),
    ('guild_event_attendees', 'user_id', 'keep'),
    ('coin_transactions', 'user_id', 'keep'),
    ('coin_withdrawal_requests', 'user_id', 'keep'),
    ('credit_transactions', 'user_id', 'keep'),
    ('ctg_transactions', 'user_id', 'keep'),
    ('ctg_wallets', 'user_id', 'keep'),
    ('ctg_bounty_claims', 'user_id', 'keep'),
    ('demurrage_log', 'user_id', 'keep'),
    ('biopoints_transactions', 'user_id', 'keep'),
    ('gratitude_donations', 'from_user_id', 'keep'),
    ('agent_transactions', 'user_id', 'keep'),
    ('guild_credit_transactions', 'user_id', 'keep'),
    ('guild_credit_purchases', 'user_id', 'keep'),
    ('guild_credit_uses', 'user_id', 'keep'),
    ('guild_solidarity_code_uses', 'user_id', 'keep'),
    ('course_purchases', 'user_id', 'keep'),
    ('shareholdings', 'user_id', 'keep'),
    ('guild_affiliation_events', 'user_id', 'keep'),
    ('guild_seat_events', 'user_id', 'keep'),
    ('distribution_unfairness_reports', 'reporter_user_id', 'keep'),
    ('reports', 'reporter_id', 'keep'),
    ('vision_bank', 'user_id', 'keep'),
    ('opportunity_requests', 'requester_id', 'keep'),
    ('quests', 'created_by_user_id', 'keep'),
    ('pods', 'creator_id', 'keep'),
    ('courses', 'owner_user_id', 'keep'),
    ('agents', 'creator_user_id', 'keep'),
    ('quest_needs', 'created_by_user_id', 'keep'),
    ('rituals', 'created_by_user_id', 'keep'),
    ('guild_events', 'created_by_user_id', 'keep'),
    ('guild_docs', 'created_by_user_id', 'keep'),
    ('decision_polls', 'created_by', 'keep'),
    ('discussion_rooms', 'created_by_user_id', 'keep'),
    ('territory_excerpts', 'created_by_user_id', 'keep'),
    ('territory_memory', 'created_by_user_id', 'keep'),
    ('partnerships', 'created_by_user_id', 'keep'),
    ('quest_contracts', 'created_by', 'keep'),
    ('job_positions', 'created_by_user_id', 'keep'),
    ('actor_company_origins', 'user_id', 'keep')
  ) AS v(t, c, a)
$$;

REVOKE ALL ON FUNCTION public.account_deletion_plan() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_deletion_plan() TO service_role;
