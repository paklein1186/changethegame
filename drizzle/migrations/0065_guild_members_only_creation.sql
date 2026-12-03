-- « Qui peut… » : seuls les adhérents à jour de cotisation créent des quêtes ou des événements dans la guilde.
-- Décision de PA (2026-12-03). Les colonnes members_only_quests et members_only_events existaient sans effet : aucun écran
-- ne les lisait. Elles s'appliquent désormais dans la base, quel que soit l'écran, l'agent ou la clé MCP qui écrit.
-- Comptage en production avant (2026-12-03, lecture anonyme) : une seule guilde les a cochées (cotisation en Coins).
--
-- Règle, la même pour l'écran (guildDuesGate) :
--   * case non cochée, ou guilde sans cotisation (ni euros ni Coins) : rien n'est restreint ;
--   * créateur, admins de la guilde (y compris par entité administratrice) et super-admins passent toujours ;
--   * sinon, il faut une cotisation en ordre (guild_dues_in_order : formules actives, sièges compris, Coins payés).
-- Le serveur (clé de service, sans session) n'est pas restreint. Retour en arrière :
-- supabase/rollbacks/20261214090000_guild_members_only_creation.sql.

CREATE OR REPLACE FUNCTION public.guild_members_only_allows(_guild_id uuid, _user_id uuid, _kind text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE g record;
BEGIN
  SELECT members_only_quests, members_only_events, members_only_voting, euro_membership_enabled, enable_membership, created_by_user_id
    INTO g FROM guilds WHERE id = _guild_id;
  IF NOT FOUND THEN RETURN true; END IF;
  IF NOT coalesce(CASE _kind WHEN 'quest' THEN g.members_only_quests WHEN 'event' THEN g.members_only_events
      WHEN 'vote' THEN g.members_only_voting END, false) THEN
    RETURN true;
  END IF;
  IF NOT (coalesce(g.euro_membership_enabled, false) OR coalesce(g.enable_membership, false)) THEN RETURN true; END IF;
  IF _user_id IS NULL THEN RETURN false; END IF;
  IF g.created_by_user_id = _user_id OR public.is_guild_admin(_guild_id, _user_id) OR public.is_platform_superadmin(_user_id) THEN
    RETURN true;
  END IF;
  RETURN public.guild_dues_in_order(_guild_id, _user_id);
END; $$;
REVOKE EXECUTE ON FUNCTION public.guild_members_only_allows(uuid, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.guild_members_only_allows(uuid, uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.enforce_guild_members_only_creation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_kind text := CASE TG_TABLE_NAME WHEN 'quests' THEN 'quest' ELSE 'event' END;
BEGIN
  IF NEW.guild_id IS NULL OR v_uid IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.guild_id IS NOT DISTINCT FROM OLD.guild_id THEN RETURN NEW; END IF;
  IF NOT public.guild_members_only_allows(NEW.guild_id, v_uid, v_kind) THEN
    RAISE EXCEPTION '%', CASE v_kind WHEN 'quest' THEN 'members_only_quests' ELSE 'members_only_events' END
      USING ERRCODE = '42501', HINT = 'Seuls les adhérents à jour de cotisation peuvent le faire dans cette guilde.';
  END IF;
  RETURN NEW;
END; $$;

-- Une quête rattachée à la guilde après coup compte comme une création dans la guilde.
DROP TRIGGER IF EXISTS quests_guild_members_only ON public.quests;
CREATE TRIGGER quests_guild_members_only BEFORE INSERT OR UPDATE OF guild_id ON public.quests
  FOR EACH ROW EXECUTE FUNCTION public.enforce_guild_members_only_creation();
DROP TRIGGER IF EXISTS guild_events_members_only ON public.guild_events;
CREATE TRIGGER guild_events_members_only BEFORE INSERT OR UPDATE OF guild_id ON public.guild_events
  FOR EACH ROW EXECUTE FUNCTION public.enforce_guild_members_only_creation();

NOTIFY pgrst, 'reload schema';
