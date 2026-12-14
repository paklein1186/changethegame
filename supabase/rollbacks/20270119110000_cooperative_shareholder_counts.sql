-- Annule 20270119110000_cooperative_shareholder_counts.sql : le nombre de sociétaires par classe n'est plus lisible.
-- L'onglet À propos › Coopérative et /shares n'affichent alors plus ces chiffres (la requête échoue sans bloquer la
-- page). shareholdings n'a pas été touchée.
DROP FUNCTION IF EXISTS public.cooperative_shareholder_counts();
