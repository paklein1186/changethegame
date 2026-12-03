-- Annule 20261207090000_solidarity_codes_and_transfers.sql. À lancer à la main, avant le retour en arrière de 20261206150000.
-- Perdus : codes solidaires et utilisations, adresses de facturation, numéros de facture, demandes de virement en attente
-- (les commandes restent, sans leur mode de paiement). Gardés : les adhésions et les sièges déjà actifs.
BEGIN;
DROP TABLE IF EXISTS public.guild_expiry_reminders;
DROP TABLE IF EXISTS public.guild_transfer_settings;
DROP POLICY IF EXISTS "Buyers read their awaited transfers" ON public.guild_seat_orders;
DROP INDEX IF EXISTS public.guild_seat_orders_one_transfer_person;
DROP INDEX IF EXISTS public.guild_seat_orders_one_transfer_entity;
ALTER TABLE IF EXISTS public.guild_seat_orders
  DROP COLUMN IF EXISTS payment_method, DROP COLUMN IF EXISTS amount_due_cents, DROP COLUMN IF EXISTS billing,
  DROP COLUMN IF EXISTS reference, DROP COLUMN IF EXISTS invoice_number, DROP COLUMN IF EXISTS received_at,
  DROP COLUMN IF EXISTS received_by, DROP COLUMN IF EXISTS solidarity_use_id, DROP COLUMN IF EXISTS renewal_reminder_sent_for;
ALTER TABLE public.guild_membership_plans DROP CONSTRAINT IF EXISTS guild_membership_plans_transfer_check;
ALTER TABLE public.guild_membership_plans DROP COLUMN IF EXISTS transfer_allowed;
DROP FUNCTION IF EXISTS public.use_solidarity_code(uuid, text, uuid, text, boolean, integer);
DROP TABLE IF EXISTS public.guild_solidarity_code_uses;
DROP TABLE IF EXISTS public.guild_solidarity_codes;
NOTIFY pgrst, 'reload schema';
COMMIT;
