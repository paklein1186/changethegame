-- Retour en arrière de 20261216090000_guild_admin_entities_private.sql, à lancer à la main.
-- La table redevient lisible par tout le monde, comme avant.
DROP POLICY IF EXISTS "Guild admins read admin entities" ON public.guild_admin_entities;
DROP POLICY IF EXISTS "Guild admin entities are readable" ON public.guild_admin_entities;
CREATE POLICY "Guild admin entities are readable" ON public.guild_admin_entities FOR SELECT USING (true);
GRANT SELECT ON public.guild_admin_entities TO anon;
NOTIFY pgrst, 'reload schema';
