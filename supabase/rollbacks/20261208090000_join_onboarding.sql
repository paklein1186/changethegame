-- Annule 20261208090000_join_onboarding.sql. À lancer à la main, avant le retour en arrière de 20261207090000.
-- Perdus : textes de la page « Rejoindre », numéros d'entreprise, natures et territoires proposés. Gardés : les fiches créées et les badges.
BEGIN;
DROP TRIGGER IF EXISTS notify_affiliation_new ON public.guild_affiliations;
DROP TRIGGER IF EXISTS notify_affiliation_again ON public.guild_affiliations;
DROP FUNCTION IF EXISTS public.notify_affiliation();
DROP FUNCTION IF EXISTS public.entity_requests(uuid);
DROP FUNCTION IF EXISTS public.decide_entity_suggestion(uuid, boolean);
DROP FUNCTION IF EXISTS public.suggest_entity_details(uuid, text, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.fill_entity(text, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.entity_missing(text, uuid);
DROP FUNCTION IF EXISTS public.can_decide_suggestion(uuid, text, uuid);
DROP TABLE IF EXISTS public.entity_suggestions;
DROP FUNCTION IF EXISTS public.name_seat_entity(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.my_seat_tokens(uuid);
DROP FUNCTION IF EXISTS public.my_occupied_seats(uuid);
DROP FUNCTION IF EXISTS public.find_manual_place(text, text, uuid);
DROP FUNCTION IF EXISTS public.create_join_entity(uuid, jsonb, boolean);
DROP FUNCTION IF EXISTS public.org_type_of_kind(text);
DROP FUNCTION IF EXISTS public.search_join_entities(uuid, text, text, text);
DROP FUNCTION IF EXISTS public.i_can_order_for(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.norm_registration_number(text);
DROP FUNCTION IF EXISTS public.site_host(text);
DROP FUNCTION IF EXISTS public.norm_entity_name(text);
ALTER TABLE public.companies DROP COLUMN IF EXISTS registration_number;
ALTER TABLE public.guilds DROP COLUMN IF EXISTS join_page;
NOTIFY pgrst, 'reload schema';
COMMIT;
