-- Retour en arrière de 20270117210000_merge_companies.sql : retire la fusion des organisations.
-- Les fusions déjà faites ne se défont pas ici : les références déplacées restent sur la fiche gardée et les fiches
-- fusionnées restent supprimées ; company_merges (gardée par défaut ci-dessous) dit lesquelles et ce qui a bougé.
DROP FUNCTION IF EXISTS public.admin_merge_companies(uuid, uuid[]);
DROP FUNCTION IF EXISTS public.admin_company_duplicates();
DROP FUNCTION IF EXISTS public.company_merged_into(uuid);
DROP FUNCTION IF EXISTS public.merge_company_repoint_children(regclass, uuid, uuid);
DROP FUNCTION IF EXISTS public.merge_company_move_refs(text, text, text, uuid, uuid, text[], text);
DROP FUNCTION IF EXISTS public.company_money_ref(uuid);
-- Décommenter pour retirer aussi la trace et la redirection (les pages des fiches fusionnées ne redirigeront plus) :
-- DROP TABLE IF EXISTS public.company_merges;
-- DROP INDEX IF EXISTS public.companies_merged_into_idx;
-- ALTER TABLE public.companies DROP COLUMN IF EXISTS merged_into_id;
