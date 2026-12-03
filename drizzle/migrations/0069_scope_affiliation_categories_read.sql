DROP POLICY IF EXISTS "Anyone reads affiliation categories" ON public.guild_affiliation_categories;
CREATE POLICY "Anyone reads categories of active guilds" ON public.guild_affiliation_categories
  FOR SELECT TO anon, authenticated
  USING (guild_id IN (SELECT g.id FROM public.guilds g WHERE coalesce(g.is_deleted, false) = false));