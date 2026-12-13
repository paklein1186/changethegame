-- Annule 20270115100000_use_case_scores.sql (rien d'autre n'en dépend côté base).
DROP FUNCTION IF EXISTS public.use_case_coverage();
DROP FUNCTION IF EXISTS public.use_case_scores();
DROP FUNCTION IF EXISTS public.use_case_signals(uuid);
