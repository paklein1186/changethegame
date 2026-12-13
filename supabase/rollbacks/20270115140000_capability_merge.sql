-- Annule 20270115140000_capability_merge.sql. Les compétences fusionnées restent écartées (status 'dismissed') :
-- les reconfirmer une à une, ou avant d'annuler : UPDATE capabilities SET status = 'confirmed' WHERE merged_into IS NOT NULL;
DROP FUNCTION IF EXISTS public.unmerge_capability(uuid);
DROP FUNCTION IF EXISTS public.merge_capabilities(uuid, uuid[]);
ALTER TABLE public.capabilities DROP COLUMN IF EXISTS merged_into;
