-- Annule 20270112100000_notifications_send_barrier.sql : rouvre l'insertion directe
-- (la faille revient) ; à n'utiliser qu'avec le retour en arrière du code client.
CREATE POLICY "Authenticated users can create notifications"
  ON public.notifications FOR INSERT TO authenticated WITH CHECK (true);
DROP FUNCTION IF EXISTS public.send_notifications(jsonb);
DROP FUNCTION IF EXISTS public.notification_link_ok(uuid, uuid, text, text, text);
DROP FUNCTION IF EXISTS public.notification_entity_admin(text, uuid, uuid);
DROP FUNCTION IF EXISTS public.notification_in_entity(text, uuid, uuid);
DROP FUNCTION IF EXISTS public.notification_client_types();
DROP FUNCTION IF EXISTS public.notification_report_types();
DROP FUNCTION IF EXISTS public.notification_uuid(text);
DROP INDEX IF EXISTS public.notifications_sender_recent_idx;
ALTER TABLE public.notifications DROP COLUMN IF EXISTS sender_user_id;
-- Remettre l'ancien déclencheur de partenariat (comparaison stricte role = 'ADMIN').
CREATE OR REPLACE FUNCTION public.notify_partnership_proposed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _admin RECORD;
  _from_name TEXT;
  _to_name TEXT;
  _deep_link TEXT;
BEGIN
  IF NEW.status != 'PENDING' THEN RETURN NEW; END IF;

  -- Resolve from-entity name
  IF NEW.from_entity_type = 'GUILD' THEN
    SELECT name INTO _from_name FROM guilds WHERE id = NEW.from_entity_id;
  ELSIF NEW.from_entity_type = 'COMPANY' THEN
    SELECT name INTO _from_name FROM companies WHERE id = NEW.from_entity_id;
  END IF;

  -- Resolve to-entity name and admins
  IF NEW.to_entity_type = 'GUILD' THEN
    SELECT name INTO _to_name FROM guilds WHERE id = NEW.to_entity_id;
    _deep_link := '/guilds/' || NEW.to_entity_id;

    FOR _admin IN
      SELECT user_id FROM guild_members
      WHERE guild_id = NEW.to_entity_id AND role = 'ADMIN'
    LOOP
      INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
      VALUES (
        _admin.user_id,
        'PARTNERSHIP_PROPOSED',
        'New partnership proposal',
        '"' || COALESCE(_from_name, 'An entity') || '" wants to partner with "' || COALESCE(_to_name, 'your guild') || '"',
        NEW.to_entity_type,
        NEW.to_entity_id::text,
        _deep_link
      );
    END LOOP;

  ELSIF NEW.to_entity_type = 'COMPANY' THEN
    SELECT name INTO _to_name FROM companies WHERE id = NEW.to_entity_id;
    _deep_link := '/companies/' || NEW.to_entity_id;

    FOR _admin IN
      SELECT user_id FROM company_members
      WHERE company_id = NEW.to_entity_id AND role = 'ADMIN'
    LOOP
      INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
      VALUES (
        _admin.user_id,
        'PARTNERSHIP_PROPOSED',
        'New partnership proposal',
        '"' || COALESCE(_from_name, 'An entity') || '" wants to partner with "' || COALESCE(_to_name, 'your organization') || '"',
        NEW.to_entity_type,
        NEW.to_entity_id::text,
        _deep_link
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;
