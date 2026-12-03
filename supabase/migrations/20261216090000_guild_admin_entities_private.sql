-- Entités administratrices d'une guilde : lisibles par les admins de la guilde (et les super-admins) seulement.
-- Alerte de sécurité Lovable (2026-12-03) : la table était lisible par tout le monde, y compris anonymement
-- (politique USING (true)), avec added_by, l'identifiant de la personne qui a ajouté l'entité.
-- Aucun écran public ne la lit : seule la page Réglages → « Qui peut… » des admins (GuildAccessSettings).
-- Les fonctions qui s'en servent (is_guild_admin, request_guild_link) sont SECURITY DEFINER : elles la lisent toujours.
-- Retour en arrière : supabase/rollbacks/20261216090000_guild_admin_entities_private.sql.
REVOKE ALL ON public.guild_admin_entities FROM anon;
DROP POLICY IF EXISTS "Guild admin entities are readable" ON public.guild_admin_entities;
DROP POLICY IF EXISTS "Guild admins read admin entities" ON public.guild_admin_entities;
CREATE POLICY "Guild admins read admin entities" ON public.guild_admin_entities FOR SELECT TO authenticated
  USING (public.is_guild_admin(guild_id, auth.uid()) OR public.is_platform_superadmin(auth.uid()));
NOTIFY pgrst, 'reload schema';
