-- Annule 20270116200000_my_inspirations.sql : le bloc « Inspirations » de la home n'a plus de source.
DROP FUNCTION IF EXISTS public.my_inspirations(integer);
DROP FUNCTION IF EXISTS public.inspiration_engine_signals();
