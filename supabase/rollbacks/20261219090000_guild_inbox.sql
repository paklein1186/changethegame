-- Retour en arrière de 20261219090000_guild_inbox.sql.
-- Les conversations de guilde restent lisibles par leurs participants actuels ; seule la marque guild_inbox_id disparaît.
DROP TRIGGER IF EXISTS trg_sync_guild_inbox_readers ON public.guild_members;
DROP FUNCTION IF EXISTS public.sync_guild_inbox_readers();
DROP FUNCTION IF EXISTS public.message_guild(uuid, text);
DROP TRIGGER IF EXISTS trg_keep_guild_inbox_id ON public.conversations;
DROP FUNCTION IF EXISTS public.keep_guild_inbox_id();
DROP POLICY IF EXISTS "cp_insert_not_guild_inbox" ON public.conversation_participants;
DROP POLICY IF EXISTS "conv_insert_not_guild_inbox" ON public.conversations;
DROP FUNCTION IF EXISTS public.is_guild_inbox(uuid);
DROP FUNCTION IF EXISTS public.guild_inbox_readers(uuid);
DROP INDEX IF EXISTS public.conversations_guild_inbox_person_idx;
ALTER TABLE public.conversations DROP COLUMN IF EXISTS guild_inbox_id;
