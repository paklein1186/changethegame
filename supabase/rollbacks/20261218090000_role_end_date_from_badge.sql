-- Retour en arrière de 20261218090000_role_end_date_from_badge.sql, à lancer à la main : « Actif » exige de nouveau une date de fin.
CREATE OR REPLACE FUNCTION public.enforce_role_dues()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' OR NEW.expires_at <= now() THEN RETURN NEW; END IF;
  SELECT entity_type, entity_id, code, requires_dues INTO r FROM entity_roles WHERE id = NEW.entity_role_id;
  IF r.entity_type <> 'guild' THEN RETURN NEW; END IF;
  IF r.code = 'actif' AND NEW.expires_at IS NULL THEN
    RAISE EXCEPTION 'Le rôle Actif exige une date de fin' USING ERRCODE = '23514';
  END IF;
  IF r.requires_dues AND NOT public.guild_dues_in_order(r.entity_id, NEW.user_id) THEN
    RAISE EXCEPTION 'Cotisation requise : cette personne n''a pas de cotisation en ordre' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;
