-- Messagerie de guilde (décision de PA, 2026-12-04) : une personne écrit à la guilde, par exemple depuis /rejoindre
-- pour demander un badge ou une correction. Tous les admins de la guilde lisent et répondent : les admins actuels et
-- futurs voient tout l'historique, un admin qui perd ce rôle perd l'accès. La personne retrouve l'échange dans sa
-- messagerie habituelle (/inbox) : c'est une conversation ordinaire, marquée guild_inbox_id.
-- Une conversation par personne et par guilde. Les participants ne s'écrivent que par ces fonctions.

ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS guild_inbox_id uuid REFERENCES public.guilds(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS conversations_guild_inbox_person_idx
  ON public.conversations (guild_inbox_id, created_by) WHERE guild_inbox_id IS NOT NULL;

-- Qui lit pour la guilde : ses admins et la personne qui l'a créée (même règle que notify_guild_deciders).
CREATE OR REPLACE FUNCTION public.guild_inbox_readers(p_guild_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT gm.user_id FROM guild_members gm WHERE gm.guild_id = p_guild_id AND gm.role::text = 'ADMIN' AND gm.user_id IS NOT NULL
  UNION
  SELECT g.created_by_user_id FROM guilds g WHERE g.id = p_guild_id AND g.created_by_user_id IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.guild_inbox_readers(uuid) FROM PUBLIC, anon, authenticated;

-- Une conversation de guilde ne se crée, ne se rattache et ne s'élargit que par message_guild et le déclencheur
-- ci-dessous : sans cela, un participant pourrait y inviter n'importe qui (cp_insert_restricted le permet ailleurs).
-- Lue sans tenir compte de ce que la personne voit : la règle ne dépend pas des politiques de lecture.
CREATE OR REPLACE FUNCTION public.is_guild_inbox(p_conversation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM conversations c WHERE c.id = p_conversation_id AND c.guild_inbox_id IS NOT NULL);
$$;
REVOKE ALL ON FUNCTION public.is_guild_inbox(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_guild_inbox(uuid) TO authenticated;

DROP POLICY IF EXISTS "conv_insert_not_guild_inbox" ON public.conversations;
CREATE POLICY "conv_insert_not_guild_inbox" ON public.conversations AS RESTRICTIVE FOR INSERT TO authenticated, anon
  WITH CHECK (guild_inbox_id IS NULL);
DROP POLICY IF EXISTS "cp_insert_not_guild_inbox" ON public.conversation_participants;
CREATE POLICY "cp_insert_not_guild_inbox" ON public.conversation_participants AS RESTRICTIVE FOR INSERT TO authenticated, anon
  WITH CHECK (NOT public.is_guild_inbox(conversation_id));

CREATE OR REPLACE FUNCTION public.keep_guild_inbox_id()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.guild_inbox_id IS DISTINCT FROM OLD.guild_inbox_id AND coalesce(auth.role(), '') IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'guild_inbox_locked' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_keep_guild_inbox_id ON public.conversations;
CREATE TRIGGER trg_keep_guild_inbox_id BEFORE UPDATE OF guild_inbox_id ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.keep_guild_inbox_id();

-- Écrire à une guilde. Renvoie la conversation (la même à chaque message de cette personne à cette guilde).
-- Erreurs : not_authenticated, invalid_message (vide ou plus de 4000 caractères), unknown_guild, too_many_messages.
CREATE OR REPLACE FUNCTION public.message_guild(p_guild_id uuid, p_body text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_guild_name text;
  v_conv uuid;
  v_name text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF length(v_body) = 0 OR length(v_body) > 4000 THEN RAISE EXCEPTION 'invalid_message' USING ERRCODE = '22023'; END IF;
  SELECT g.name INTO v_guild_name FROM guilds g WHERE g.id = p_guild_id AND NOT coalesce(g.is_deleted, false);
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown_guild' USING ERRCODE = '22023'; END IF;
  -- Contre l'abus : 20 messages par heure au plus, toutes guildes confondues.
  IF (SELECT count(*) FROM direct_messages dm JOIN conversations c ON c.id = dm.conversation_id
      WHERE c.guild_inbox_id IS NOT NULL AND c.created_by = v_uid AND dm.sender_id = v_uid
        AND dm.created_at > now() - interval '1 hour') >= 20 THEN
    RAISE EXCEPTION 'too_many_messages' USING ERRCODE = '22023';
  END IF;

  SELECT c.id INTO v_conv FROM conversations c WHERE c.guild_inbox_id = p_guild_id AND c.created_by = v_uid;
  IF v_conv IS NULL THEN
    INSERT INTO conversations (title, is_group, created_by, sender_label, sender_entity_type, sender_entity_id, guild_inbox_id)
    VALUES (v_guild_name, false, v_uid, v_guild_name, 'guild', p_guild_id::text, p_guild_id)
    RETURNING id INTO v_conv;
  END IF;
  -- La personne et les lecteurs actuels de la guilde (un admin nommé depuis le dernier message y est ajouté).
  INSERT INTO conversation_participants (conversation_id, user_id)
  SELECT v_conv, u FROM (SELECT v_uid AS u UNION SELECT public.guild_inbox_readers(p_guild_id)) s
  ON CONFLICT (conversation_id, user_id) DO NOTHING;
  INSERT INTO direct_messages (conversation_id, sender_id, content) VALUES (v_conv, v_uid, v_body);
  UPDATE conversations SET updated_at = now() WHERE id = v_conv;

  SELECT p.name INTO v_name FROM profiles p WHERE p.user_id = v_uid;
  PERFORM public.notify_guild_deciders(p_guild_id, v_uid, 'GUILD_INBOX_MESSAGE', 'Message à ' || v_guild_name,
    coalesce(v_name, 'Quelqu''un') || ' : « ' || left(v_body, 140) || CASE WHEN length(v_body) > 140 THEN '…' ELSE '' END || ' »',
    '/inbox?c=' || v_conv);
  RETURN v_conv;
END $$;
REVOKE ALL ON FUNCTION public.message_guild(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.message_guild(uuid, text) TO authenticated;

-- Un admin nommé rejoint tous les échanges de la guilde ; un admin qui perd ce rôle (ou quitte la guilde) en sort,
-- sauf de sa propre conversation et sauf la personne qui a créé la guilde.
CREATE OR REPLACE FUNCTION public.sync_guild_inbox_readers()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_guild uuid := coalesce(NEW.guild_id, OLD.guild_id);
  v_user uuid := coalesce(NEW.user_id, OLD.user_id);
BEGIN
  IF TG_OP <> 'DELETE' AND NEW.role::text = 'ADMIN' THEN
    INSERT INTO conversation_participants (conversation_id, user_id)
    SELECT c.id, NEW.user_id FROM conversations c WHERE c.guild_inbox_id = NEW.guild_id
    ON CONFLICT (conversation_id, user_id) DO NOTHING;
  ELSIF (TG_OP = 'DELETE' AND OLD.role::text = 'ADMIN') OR (TG_OP = 'UPDATE' AND OLD.role::text = 'ADMIN') THEN
    IF NOT EXISTS (SELECT 1 FROM guilds g WHERE g.id = v_guild AND g.created_by_user_id = v_user) THEN
      DELETE FROM conversation_participants cp USING conversations c
      WHERE cp.conversation_id = c.id AND c.guild_inbox_id = v_guild AND cp.user_id = v_user AND c.created_by <> v_user;
    END IF;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_sync_guild_inbox_readers ON public.guild_members;
CREATE TRIGGER trg_sync_guild_inbox_readers AFTER INSERT OR UPDATE OF role OR DELETE ON public.guild_members
  FOR EACH ROW EXECUTE FUNCTION public.sync_guild_inbox_readers();
