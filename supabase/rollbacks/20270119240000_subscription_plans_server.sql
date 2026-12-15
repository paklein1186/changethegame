-- Annule 20270119240000_subscription_plans_server.sql. À n'appliquer qu'avec le code d'avant (usePlanLimits qui compte
-- dans le navigateur, create-checkout qui prend un identifiant de prix Stripe, webhook sans Structure).
-- Ce retour arrière ROUVRE les trous corrigés : une personne peut de nouveau écrire sa propre ligne user_subscriptions
-- (donc se donner un plan payant), et les limites du plan ne sont plus contrôlées que dans le navigateur.
--
-- Restent, avec leur contenu, parce qu'ils sont la seule trace de paiements réels faits entre-temps :
-- • plan_extra_allowances (créations payées en crédits ; le débit est dans credit_transactions) ;
-- • entity_subscriptions et user_subscriptions.entity_subscription_id (abonnements Structure payés sur Stripe) ;
-- • les colonnes ajoutées à subscription_plans et user_subscriptions ; la ligne STRUCTURE (sortie de l'offre).
-- account_deletion_plan() garde ses deux lignes : plan_extra_allowances reste et porte un user_id.
--
-- Les valeurs des plans remises ci-dessous sont celles des migrations d'avant (20260211003036, 20260217212136) : si
-- Lovable les avait changées en production, les remettre à la main.

-- Limites : déclencheurs et fonctions.
DROP TRIGGER IF EXISTS plan_creation_limit ON public.quests;
DROP TRIGGER IF EXISTS plan_creation_limit ON public.guilds;
DROP TRIGGER IF EXISTS plan_creation_limit ON public.courses;
DROP TRIGGER IF EXISTS plan_creation_stamp ON public.quests;
DROP TRIGGER IF EXISTS plan_creation_stamp ON public.guilds;
DROP TRIGGER IF EXISTS plan_creation_stamp ON public.courses;
DROP FUNCTION IF EXISTS public.plan_creation_limit();
DROP FUNCTION IF EXISTS public.plan_creation_stamp();
DROP FUNCTION IF EXISTS public.plan_limit_admit(text, uuid);
DROP FUNCTION IF EXISTS public.buy_plan_extra(text, uuid);
DROP FUNCTION IF EXISTS public.my_plan_usage();
DROP FUNCTION IF EXISTS public.plan_creation_used(uuid, text);
DROP FUNCTION IF EXISTS public.plan_limits_waived(uuid);
DROP FUNCTION IF EXISTS public.plan_limit_value(public.subscription_plans, text);
DROP FUNCTION IF EXISTS public.plan_of_user(uuid);
DROP FUNCTION IF EXISTS public.plan_week_start();
DROP FUNCTION IF EXISTS public.plan_extra_cost(text);

-- Sièges et fonctions du serveur.
DROP FUNCTION IF EXISTS public.my_structure_payers();
DROP FUNCTION IF EXISTS public.structure_seat_members(uuid);
DROP FUNCTION IF EXISTS public.assign_structure_seat(uuid, uuid);
DROP FUNCTION IF EXISTS public.release_structure_seat(uuid, uuid);
DROP FUNCTION IF EXISTS public.can_pay_structure_plan(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.record_plan_subscription(uuid, text, text, text, timestamptz, boolean);
DROP FUNCTION IF EXISTS public.record_entity_subscription(text, uuid, text, text, integer, text, text, timestamptz, boolean, uuid);
DROP FUNCTION IF EXISTS public.sync_plan_subscription(text, timestamptz, integer);
DROP FUNCTION IF EXISTS public.end_plan_subscription(text);
DROP FUNCTION IF EXISTS public.plan_subscription_member_status(text);
DROP FUNCTION IF EXISTS public.set_plan_subscription_discount(text, boolean);
DROP FUNCTION IF EXISTS public.expire_lapsed_plan_subscriptions();
DROP FUNCTION IF EXISTS public.plan_revert_to_free(uuid);
DROP FUNCTION IF EXISTS public.subscription_payer_is_member(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.company_holds_shares(uuid);
DROP FUNCTION IF EXISTS public.entity_member_of(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.entity_admin_of(uuid, text, uuid);

-- user_subscriptions : les règles d'écriture d'origine (20260210000121).
GRANT INSERT, UPDATE ON public.user_subscriptions TO authenticated;
DROP POLICY IF EXISTS "Users can insert their own subscription" ON public.user_subscriptions;
CREATE POLICY "Users can insert their own subscription" ON public.user_subscriptions FOR INSERT
  WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update their own subscription" ON public.user_subscriptions;
CREATE POLICY "Users can update their own subscription" ON public.user_subscriptions FOR UPDATE
  USING (auth.uid() = user_id);

-- Offre d'avant.
UPDATE public.subscription_plans SET
  free_quests_per_week = 3, max_guild_memberships = 5, max_services_active = 2, max_courses = 1
WHERE code = 'FREE';
UPDATE public.subscription_plans SET name = 'Territory Builder' WHERE code = 'TERRITORY_BUILDER';
UPDATE public.subscription_plans SET is_public = false WHERE code = 'STRUCTURE';
