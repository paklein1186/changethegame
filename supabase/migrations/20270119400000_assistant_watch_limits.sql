-- Veilles de l'assistant : 3 veilles actives par personne, sans limite pour les superadmins (décision de PA,
-- 2026-12-18). Une veille en pause ne compte plus : la mettre en pause libère sa place. Le plafond de 10 veilles
-- enregistrées (actives ou en pause) reste pour les autres comptes, pour que la table ne grossisse pas sans fin.
-- Les veilles actives au-delà de 3 avant cette règle restent actives ; on ne peut simplement plus en ajouter
-- ni en reprendre tant qu'on est au-dessus.

CREATE OR REPLACE FUNCTION public.assistant_watch_active_limit(p_user uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN public.has_role(p_user, 'superadmin') THEN NULL ELSE 3 END
$$;
REVOKE ALL ON FUNCTION public.assistant_watch_active_limit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assistant_watch_active_limit(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_assistant_watch()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_super boolean := public.has_role(NEW.user_id, 'superadmin');
BEGIN
  IF TG_OP = 'INSERT' AND NOT v_super
     AND (SELECT count(*) FROM assistant_watches WHERE user_id = NEW.user_id) >= 10 THEN
    RAISE EXCEPTION '10 veilles enregistrées au plus : supprimez-en une' USING ERRCODE = '54000';
  END IF;
  -- Une veille qui devient active (création active, ou reprise après une pause) prend une des 3 places.
  IF NOT v_super AND NEW.active AND (TG_OP = 'INSERT' OR NOT OLD.active)
     AND (SELECT count(*) FROM assistant_watches
          WHERE user_id = NEW.user_id AND active AND id IS DISTINCT FROM NEW.id) >= 3 THEN
    RAISE EXCEPTION '3 veilles actives au plus : mettez-en une en pause' USING ERRCODE = '54000', HINT = 'active_limit';
  END IF;
  -- On ne suit que ce qu'on voit.
  IF NEW.guild_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM guilds WHERE id = NEW.guild_id AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'Guilde introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(NEW.quest_ids) q WHERE public.quest_access_level(q, NEW.user_id) = 'none') THEN
    RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
