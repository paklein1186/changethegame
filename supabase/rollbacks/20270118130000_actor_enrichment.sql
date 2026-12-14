-- Annule 20270118130000_actor_enrichment.sql : ce que les lectures ont déjà écrit sur les fiches (description, logo,
-- thèmes) reste, ce sont des contenus pris sur le site de chaque structure ; seules les fonctions et la trace des
-- lectures disparaissent. La fonction enrich-actor-company échoue alors proprement (fonctions absentes).

DROP FUNCTION IF EXISTS public.apply_company_site_reading(uuid, text, text, text, uuid[]);
DROP FUNCTION IF EXISTS public.begin_company_site_reading(uuid);
DROP FUNCTION IF EXISTS public.company_site_needs(uuid);
DROP FUNCTION IF EXISTS public.company_awaits_manager(uuid);
DROP TABLE IF EXISTS public.company_site_readings;

NOTIFY pgrst, 'reload schema';
