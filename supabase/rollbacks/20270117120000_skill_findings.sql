-- Annule 20270117120000_skill_findings.sql : retire preuves et nuances, puis rejouer la définition de
-- propose_my_skills de supabase/migrations/20270116140000_assistant_skills_descriptions.sql.
DROP FUNCTION IF EXISTS public.accept_skill_nuance(uuid);
DROP TABLE IF EXISTS public.capability_findings;
NOTIFY pgrst, 'reload schema';
