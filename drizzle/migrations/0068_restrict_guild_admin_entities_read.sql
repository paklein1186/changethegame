DROP POLICY IF EXISTS "Guild admin entities are readable" ON public.guild_admin_entities;
CREATE POLICY "Guild and entity admins read admin entities" ON public.guild_admin_entities
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_guild_admin(guild_id, (SELECT auth.uid())))
    OR (entity_type = 'GUILD' AND (SELECT public.is_direct_guild_admin(entity_id, (SELECT auth.uid()))))
    OR (entity_type = 'COMPANY' AND (SELECT public.is_company_admin(entity_id, (SELECT auth.uid()))))
  );
REVOKE SELECT ON public.guild_admin_entities FROM anon;