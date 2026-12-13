-- Retour arrière de 20270116130000_guild_holder_link.sql. Les liens « structure porteuse » redeviennent « member »
-- (sauf si l'organisation est déjà membre de la même guilde : ce lien-là est retiré, l'autre reste).
DROP TRIGGER IF EXISTS trg_guard_guild_holder_link ON public.guild_entity_links;
DROP FUNCTION IF EXISTS public.guard_guild_holder_link();
DROP INDEX IF EXISTS public.uq_guild_entity_links_holder;
DELETE FROM public.guild_entity_links h WHERE h.link_type = 'holder' AND EXISTS (
  SELECT 1 FROM public.guild_entity_links m WHERE m.guild_id = h.guild_id AND m.entity_type = h.entity_type
    AND m.entity_id = h.entity_id AND m.link_type = 'member' AND m.quest_id IS NULL);
UPDATE public.guild_entity_links SET link_type = 'member' WHERE link_type = 'holder';
ALTER TABLE public.guild_entity_links DROP CONSTRAINT IF EXISTS guild_entity_links_holder_company_check;
ALTER TABLE public.guild_entity_links DROP CONSTRAINT IF EXISTS guild_entity_links_link_type_check;
ALTER TABLE public.guild_entity_links ADD CONSTRAINT guild_entity_links_link_type_check CHECK (
  (quest_id IS NULL AND link_type IN ('member', 'territorial_support', 'network_place'))
  OR (quest_id IS NOT NULL AND link_type IN ('place_concerned', 'partner', 'funder', 'sponsor')));
