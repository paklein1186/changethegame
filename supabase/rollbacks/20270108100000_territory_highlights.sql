-- Annule 20270108100000_territory_highlights.sql (le Résumé n'affiche plus ses sélections tant que le code n'est pas revenu en arrière).
DROP FUNCTION IF EXISTS public.territory_highlights(uuid, integer);
