-- Supprimer une guilde (audit du 11/12) : ses administrateurs et les admins de la plateforme la retirent
-- (is_deleted, restaurable), avec les politiques UPDATE existantes. Une guilde ne disparaît pas tant que des personnes
-- ou des structures y paient une adhésion ou des sièges en cours : leurs abonnements continueraient sur une page
-- disparue. La règle vaut pour tout le monde, serveur compris : on résilie d'abord.
CREATE OR REPLACE FUNCTION public.guard_guild_deletion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_deleted AND NOT coalesce(OLD.is_deleted, false)
     AND (
       EXISTS (SELECT 1 FROM public.user_guild_plans p
               WHERE p.guild_id = NEW.id AND p.status IN ('active', 'past_due', 'grace'))
       OR EXISTS (SELECT 1 FROM public.guild_seat_orders o
                  WHERE o.guild_id = NEW.id AND o.status IN ('active', 'past_due'))
     ) THEN
    RAISE EXCEPTION 'Des adhésions ou des sièges payés sont en cours dans cette guilde : résiliez-les avant de la supprimer'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_guild_deletion ON public.guilds;
CREATE TRIGGER guard_guild_deletion
  BEFORE UPDATE OF is_deleted ON public.guilds
  FOR EACH ROW EXECUTE FUNCTION public.guard_guild_deletion();
