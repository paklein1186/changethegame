-- Annule 20261222090000_guild_memberships_read.sql : rouvre la lecture à toute personne connectée (fuite).
DROP POLICY IF EXISTS "Payers and guild admins read memberships" ON public.user_guild_memberships;
CREATE POLICY "Signed-in users can read guild memberships" ON public.user_guild_memberships
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
DROP FUNCTION IF EXISTS public.guild_adherent_ids(uuid);
