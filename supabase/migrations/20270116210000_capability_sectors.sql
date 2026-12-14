-- Secteurs de compétences (PA, 2026-12-13 : « des catégories proposées… diviser en secteur puis compétences
-- précises ») : chaque compétence (ou domaine) est rangée dans un thème du site (topics), le même référentiel que les
-- centres d'intérêt. Le moteur propose un secteur (sector_confirmed = false) ; la personne le valide ou le change, et
-- le moteur ne touche plus jamais un secteur validé. Un visiteur ne voit le regroupement que par secteurs validés.
-- sector_checked_at : le moteur a déjà proposé (ou n'a trouvé aucun thème) ; il ne repropose pas à chaque passage.
-- Annulation : supabase/rollbacks/20270116210000_capability_sectors.sql.

ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS sector_topic_id uuid REFERENCES public.topics(id) ON DELETE SET NULL;
ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS sector_confirmed boolean NOT NULL DEFAULT false;
ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS sector_checked_at timestamptz;
CREATE INDEX IF NOT EXISTS capabilities_sector_idx ON public.capabilities (sector_topic_id) WHERE sector_topic_id IS NOT NULL;

GRANT SELECT (sector_topic_id, sector_confirmed) ON public.capabilities TO authenticated;
