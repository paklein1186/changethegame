-- Annule 20270118170000_structure_needs.sql : aucune donnée n'a été écrite ni déplacée (job_positions est inchangée).
-- Seules les deux lectures disparaissent. L'onglet Besoins les appelle : republier le code d'avant en même temps
-- (lecture d'explore_needs et d'explore_needs_territories, tableau /jobs).
DROP FUNCTION IF EXISTS public.explore_open_needs(text, uuid, text, text, integer, integer);
DROP FUNCTION IF EXISTS public.explore_open_needs_territories();
