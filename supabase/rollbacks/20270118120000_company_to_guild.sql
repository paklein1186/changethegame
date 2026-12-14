-- Retour en arrière de 20270118120000_company_to_guild.sql : retire la transformation des organisations en guildes.
-- Les transformations déjà faites ne se défont pas ici : les guildes créées restent, les références déplacées restent
-- sur la guilde et les organisations transformées restent supprimées. company_guild_conversions (gardée par défaut
-- ci-dessous) dit lesquelles, avec les membres tels qu'ils étaient et ce qui a bougé, pour défaire à la main.
DROP FUNCTION IF EXISTS public.admin_company_to_guild(uuid, text);
DROP FUNCTION IF EXISTS public.admin_company_to_guild_preview(uuid);
DROP FUNCTION IF EXISTS public.company_converted_to_guild(uuid);
DROP FUNCTION IF EXISTS public.company_to_guild_inventory(uuid);
DROP FUNCTION IF EXISTS public.company_to_guild_creator(uuid);
DROP FUNCTION IF EXISTS public.company_to_guild_move_refs(text, text, text, uuid, uuid, text[]);
DROP FUNCTION IF EXISTS public.company_to_guild_ref_key(text, text);
DROP FUNCTION IF EXISTS public.company_to_guild_ref_plan();
DROP FUNCTION IF EXISTS public.company_to_guild_blockers(uuid);
DROP FUNCTION IF EXISTS public.company_ref_count(text, text, text, uuid, text);
-- Décommenter pour retirer aussi la trace et la redirection (les anciennes pages ne mèneront plus à la guilde) :
-- DROP TABLE IF EXISTS public.company_guild_conversions;
-- DROP INDEX IF EXISTS public.companies_converted_to_guild_idx;
-- ALTER TABLE public.companies DROP COLUMN IF EXISTS converted_to_guild_id;
NOTIFY pgrst, 'reload schema';
