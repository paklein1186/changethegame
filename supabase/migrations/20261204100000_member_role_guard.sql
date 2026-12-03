-- Rôles des membres : seule une personne déjà responsable peut nommer un responsable.
-- Rejoindre une guilde ou une organisation reste possible pour soi-même, comme simple membre.

-- SECURITY INVOKER voulu : current_user vaut « authenticated » pour un appel direct de l'application, et le propriétaire
-- pour les fonctions de la base (réclamer une fiche, création de guilde), qui font leurs propres contrôles.
CREATE OR REPLACE FUNCTION public.guard_member_role()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_allowed boolean;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR upper(NEW.role::text) NOT IN ('ADMIN', 'OWNER') THEN RETURN NEW; END IF;
  -- Modifier autre chose que le rôle d'un responsable en place.
  IF TG_OP = 'UPDATE' AND NEW.role::text = OLD.role::text AND NEW.user_id = OLD.user_id
     AND to_jsonb(NEW) -> TG_ARGV[0] = to_jsonb(OLD) -> TG_ARGV[0] THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'guild_members' THEN
    -- Comprend la personne qui a créé la guilde.
    v_allowed := public.is_guild_admin((to_jsonb(NEW) ->> 'guild_id')::uuid, auth.uid());
  ELSE
    v_allowed := public.is_company_admin((to_jsonb(NEW) ->> 'company_id')::uuid, auth.uid())
      OR EXISTS (SELECT 1 FROM public.companies c
                 WHERE c.id = (to_jsonb(NEW) ->> 'company_id')::uuid AND c.contact_user_id = auth.uid());
  END IF;
  IF NOT (coalesce(v_allowed, false) OR public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Only an admin can name an admin' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_guard_guild_member_role ON public.guild_members;
CREATE TRIGGER trg_guard_guild_member_role BEFORE INSERT OR UPDATE ON public.guild_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_member_role('guild_id');
DROP TRIGGER IF EXISTS trg_guard_company_member_role ON public.company_members;
CREATE TRIGGER trg_guard_company_member_role BEFORE INSERT OR UPDATE ON public.company_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_member_role('company_id');
