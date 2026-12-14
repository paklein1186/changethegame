-- Deux facettes de plus pour les méthodologies (PA, 2026-12-14, après la pré-analyse de la grille AGORA) :
-- le rapport au climat (ce que la méthode fait du climat) et les conditions d'usage (qui peut l'animer, à quelles
-- conditions). La seconde sert surtout l'import : une fresque sous licence ou un jeu commercial se liste sans se diffuser.
-- Annulation : supabase/rollbacks/20270118190000_methodology_facets_more.sql.

ALTER TABLE public.methodology_facets DROP CONSTRAINT IF EXISTS methodology_facets_kind_check;
ALTER TABLE public.methodology_facets ADD CONSTRAINT methodology_facets_kind_check
  CHECK (kind IN ('hazard', 'scale', 'duration', 'approach', 'usage'));

INSERT INTO public.methodology_facets (kind, code, label_i18n, sort_order) VALUES
  ('approach', 'comprendre', '{"fr": "Comprendre", "en": "Understand"}', 10),
  ('approach', 'attenuer', '{"fr": "Atténuer", "en": "Mitigate"}', 20),
  ('approach', 'adapter', '{"fr": "S''adapter", "en": "Adapt"}', 30),
  ('approach', 'emotions', '{"fr": "Émotions et sens", "en": "Emotions and meaning"}', 40),
  ('approach', 'decider', '{"fr": "Décider ensemble", "en": "Decide together"}', 50),
  ('usage', 'libre', '{"fr": "Libre d''usage", "en": "Free to use"}', 10),
  ('usage', 'licence', '{"fr": "Sous licence ou animateur certifié", "en": "Licensed or certified facilitator"}', 20),
  ('usage', 'commercial', '{"fr": "Produit commercial", "en": "Commercial product"}', 30),
  ('usage', 'lieu', '{"fr": "Lié à un lieu", "en": "Tied to a place"}', 40)
ON CONFLICT (kind, code) DO NOTHING;
