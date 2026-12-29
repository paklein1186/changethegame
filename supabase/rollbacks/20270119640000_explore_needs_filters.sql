-- Retour arrière de 20270119640000_explore_needs_filters : retire les deux fonctions nouvelles (l'écran revient seul à
-- explore_open_needs quand elles manquent).
SET LOCAL lock_timeout = '5s';
DROP FUNCTION IF EXISTS public.explore_needs_filtered(text, uuid, text, text, integer, integer, uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public.explore_needs_filter_options();
