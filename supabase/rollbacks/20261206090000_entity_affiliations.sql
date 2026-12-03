-- Annule 20261206090000_entity_affiliations.sql. À lancer à la main (jamais dans supabase/migrations).
-- Perdus : les appartenances, les référents, leur journal, et l'entité notée sur les sièges. Gardés : les sièges eux-mêmes.
-- payer_user_id reste facultatif : le rendre obligatoire échouerait ou effacerait les sièges d'un compte supprimé.
-- Le retrait des droits d'écriture sur guild_membership_codes est gardé : l'application n'y écrit jamais.
BEGIN;
DROP POLICY IF EXISTS "Seat manager reads membership codes" ON public.guild_membership_codes;
DROP POLICY IF EXISTS "Payer reads own membership codes" ON public.guild_membership_codes;
CREATE POLICY "Payer reads own membership codes" ON public.guild_membership_codes FOR SELECT TO authenticated USING (payer_user_id = auth.uid());
ALTER TABLE public.guild_membership_codes DROP CONSTRAINT IF EXISTS guild_membership_codes_entities;
ALTER TABLE public.guild_membership_codes
  DROP COLUMN IF EXISTS payer_entity_type, DROP COLUMN IF EXISTS payer_entity_id, DROP COLUMN IF EXISTS destination,
  DROP COLUMN IF EXISTS occupant_entity_type, DROP COLUMN IF EXISTS occupant_entity_id;
DROP FUNCTION IF EXISTS public.entity_kind(text, uuid);
DROP FUNCTION IF EXISTS public.end_affiliation(uuid, text);
DROP FUNCTION IF EXISTS public.set_referent(uuid, text, uuid, uuid, text, boolean);
DROP FUNCTION IF EXISTS public.decide_affiliation(uuid, boolean, text);
DROP FUNCTION IF EXISTS public.referent_from_payment(uuid, text, uuid, uuid);
DROP FUNCTION IF EXISTS public.request_affiliation(uuid, text, uuid);
DROP TABLE IF EXISTS public.guild_affiliation_events;
DROP TABLE IF EXISTS public.guild_affiliations;
DROP FUNCTION IF EXISTS public.manages_seat(uuid, uuid, text, uuid);
DROP FUNCTION IF EXISTS public.oversees_entity(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.entity_referent(uuid, text, uuid);
NOTIFY pgrst, 'reload schema';
COMMIT;
