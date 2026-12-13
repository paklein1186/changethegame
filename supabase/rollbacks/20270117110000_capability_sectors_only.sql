-- Annule 20270117110000_capability_sectors_only.sql : retire les phrases par secteur et rend les fonctions des
-- domaines (rejouer les définitions de propose_skill_domain et group_capabilities de 20270116150000). Les domaines
-- écartés restent écartés et leurs compétences hors domaine : la personne les recrée depuis son profil si besoin.
DROP FUNCTION IF EXISTS public.confirm_sector_note(text, uuid, uuid);
DROP FUNCTION IF EXISTS public.propose_sector_note(uuid, text, text);
DROP TABLE IF EXISTS public.capability_sector_notes;
-- Puis : \i supabase/migrations/20270116150000_capability_domains.sql (idempotent) pour rendre les deux fonctions.
NOTIFY pgrst, 'reload schema';
