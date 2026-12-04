DROP FUNCTION IF EXISTS public.guild_member_organisation(uuid, uuid);
DROP FUNCTION IF EXISTS public.guild_member_organisations(uuid);
DROP FUNCTION IF EXISTS public.public_entity_card(text, uuid);
DROP FUNCTION IF EXISTS public.guild_member_org_people(uuid);
NOTIFY pgrst, 'reload schema';
