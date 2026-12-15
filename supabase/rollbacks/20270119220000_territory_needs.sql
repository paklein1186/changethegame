-- Retire l'onglet « Besoins » des territoires (20270119220000_territory_needs.sql) : la fonction n'écrit rien,
-- l'écran affiche alors une liste vide et le Résumé cache son aperçu.
DROP FUNCTION IF EXISTS public.territory_needs(uuid, integer, integer, text, uuid);
