-- Annule 20270119210000_platform_commission.sql.
-- À redéployer AVANT avec les anciennes versions de booking-checkout, course-checkout et event-checkout (10 % en
-- dur) et de l'estimateur : les nouvelles versions appellent platform_commission et refusent le paiement sans elle.
-- Les colonnes platform_fee_cents / platform_fee_rate restent (elles portent la commission retenue sur des paiements
-- passés) ; seul leur garde disparaît. Pour les supprimer aussi, décommenter la fin.
-- Le barème commission_rules redevient sans règle d'écriture (l'écran admin échoue de nouveau sans le dire).

DROP TRIGGER IF EXISTS trg_guard_platform_fee ON public.bookings;
DROP TRIGGER IF EXISTS trg_guard_platform_fee ON public.course_purchases;
DROP TRIGGER IF EXISTS trg_guard_platform_fee ON public.guild_event_attendees;
DROP FUNCTION IF EXISTS public.guard_platform_fee_columns();

DROP POLICY IF EXISTS commission_rules_superadmin_insert ON public.commission_rules;
DROP POLICY IF EXISTS commission_rules_superadmin_update ON public.commission_rules;
DROP POLICY IF EXISTS commission_rules_superadmin_delete ON public.commission_rules;

DROP FUNCTION IF EXISTS public.set_plan_commission_discount(uuid, numeric);
DROP FUNCTION IF EXISTS public.set_platform_commission_settings(text, numeric, boolean, numeric, text, numeric);
DROP FUNCTION IF EXISTS public.simulate_platform_commission(bigint, numeric, boolean, jsonb);
DROP FUNCTION IF EXISTS public.my_platform_commission(bigint, text);
DROP FUNCTION IF EXISTS public.platform_commission(uuid, bigint, text);
DROP FUNCTION IF EXISTS public.is_cooperative_member(uuid);
DROP FUNCTION IF EXISTS public.platform_commission_compute(bigint, text, numeric, numeric, numeric, numeric, text);

DROP TABLE IF EXISTS public.platform_commission_settings;

-- ALTER TABLE public.bookings DROP COLUMN IF EXISTS platform_fee_cents, DROP COLUMN IF EXISTS platform_fee_rate;
-- ALTER TABLE public.course_purchases DROP COLUMN IF EXISTS platform_fee_cents, DROP COLUMN IF EXISTS platform_fee_rate;
-- ALTER TABLE public.guild_event_attendees DROP COLUMN IF EXISTS platform_fee_cents, DROP COLUMN IF EXISTS platform_fee_rate;
