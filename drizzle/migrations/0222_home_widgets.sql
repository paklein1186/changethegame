-- Accueil en tableau de bord (décision de PA, 2026-12-28) : chacun ajoute, retire, déplace et élargit ses widgets, et
-- retrouve le même arrangement sur tous ses appareils. Une ligne par personne, lue et écrite par elle seule.

CREATE TABLE IF NOT EXISTS public.user_home_widgets (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  -- [{ "id": "quests", "size": "full" }, …] ; l'écran ignore un widget qu'il ne connaît pas.
  widgets jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(widgets) = 'array' AND jsonb_array_length(widgets) <= 40),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.user_home_widgets IS
  'Arrangement des widgets de l''accueil connecté (src/lib/homeWidgets.ts) ; seule la personne le lit et l''écrit.';

ALTER TABLE public.user_home_widgets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_home_widgets FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_home_widgets TO authenticated;

DROP POLICY IF EXISTS "Home widgets: own row" ON public.user_home_widgets;
CREATE POLICY "Home widgets: own row" ON public.user_home_widgets FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
