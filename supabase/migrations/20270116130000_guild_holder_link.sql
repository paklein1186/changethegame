-- « Structure porteuse » (PA, 2026-12-13) : l'organisation qui porte la communauté d'une guilde n'en est pas un simple
-- membre. Un dossier « les deux » créait un lien « member », affiché « Membre » sur la page de la guilde, ce qui faisait
-- croire à une sous-guilde. Nouveau type de lien de guilde, 'holder' :
--   - seulement une organisation (COMPANY), seulement sur une guilde (pas sur une quête) ;
--   - une seule structure porteuse par guilde, refusée en clair si une autre l'est déjà ou le demande ;
--   - mêmes règles que les autres liens : request_guild_link / decide_guild_link, accepté par l'autre côté sauf si la
--     personne administre les deux. Il ne donne aucun droit de plus qu'un lien « member ».
ALTER TABLE public.guild_entity_links DROP CONSTRAINT IF EXISTS guild_entity_links_link_type_check;
ALTER TABLE public.guild_entity_links ADD CONSTRAINT guild_entity_links_link_type_check CHECK (
  (quest_id IS NULL AND link_type IN ('member', 'territorial_support', 'network_place', 'holder'))
  OR (quest_id IS NOT NULL AND link_type IN ('place_concerned', 'partner', 'funder', 'sponsor')));

ALTER TABLE public.guild_entity_links DROP CONSTRAINT IF EXISTS guild_entity_links_holder_company_check;
ALTER TABLE public.guild_entity_links ADD CONSTRAINT guild_entity_links_holder_company_check
  CHECK (link_type <> 'holder' OR entity_type = 'COMPANY');

CREATE UNIQUE INDEX IF NOT EXISTS uq_guild_entity_links_holder ON public.guild_entity_links (guild_id)
  WHERE link_type = 'holder' AND quest_id IS NULL;

-- Le message clair avant l'index : une guilde a déjà sa structure porteuse (validée, en attente ou suspendue).
CREATE OR REPLACE FUNCTION public.guard_guild_holder_link()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.link_type = 'holder' AND NEW.quest_id IS NULL AND EXISTS (
    SELECT 1 FROM guild_entity_links l
    WHERE l.guild_id = NEW.guild_id AND l.link_type = 'holder' AND l.quest_id IS NULL
      AND (l.entity_type, l.entity_id) IS DISTINCT FROM (NEW.entity_type, NEW.entity_id)
  ) THEN
    RAISE EXCEPTION 'This guild already has a carrying organisation' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_guild_holder_link ON public.guild_entity_links;
CREATE TRIGGER trg_guard_guild_holder_link BEFORE INSERT OR UPDATE OF link_type, guild_id, entity_type, entity_id
  ON public.guild_entity_links FOR EACH ROW EXECUTE FUNCTION public.guard_guild_holder_link();
