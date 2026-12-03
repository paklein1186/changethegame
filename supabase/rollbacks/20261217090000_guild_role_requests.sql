-- Retour en arrière de 20261217090000_guild_role_requests.sql, à lancer à la main.
-- Les demandes en cours sont perdues ; les badges déjà accordés restent (entity_member_roles).
DROP FUNCTION IF EXISTS public.cancel_guild_role_request(uuid);
DROP FUNCTION IF EXISTS public.decide_guild_role_request(uuid, boolean, timestamptz);
DROP FUNCTION IF EXISTS public.request_guild_role(uuid, text);
DROP FUNCTION IF EXISTS public.notify_guild_deciders(uuid, uuid, text, text, text, text);
DROP TABLE IF EXISTS public.guild_role_requests;
ALTER TABLE public.entity_roles DROP COLUMN IF EXISTS requestable;
NOTIFY pgrst, 'reload schema';
