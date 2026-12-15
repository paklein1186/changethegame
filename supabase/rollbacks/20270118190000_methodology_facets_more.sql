-- Annule 20270118190000_methodology_facets_more.sql : les valeurs posées sur des fiches partent avec leur facette.
DELETE FROM public.methodology_facets WHERE kind IN ('approach', 'usage');
ALTER TABLE public.methodology_facets DROP CONSTRAINT IF EXISTS methodology_facets_kind_check;
ALTER TABLE public.methodology_facets ADD CONSTRAINT methodology_facets_kind_check
  CHECK (kind IN ('hazard', 'scale', 'duration'));
