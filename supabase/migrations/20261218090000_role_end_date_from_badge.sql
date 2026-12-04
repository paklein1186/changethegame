-- La date de fin d'un badge suit sa durée réglée dans Réglages → Badges, plus son code.
-- Avant : enforce_role_dues exigeait toujours une date de fin pour le code 'actif' (règle du catalogue de novembre).
-- Depuis 20261212090000_guild_badges.sql, chaque badge a sa durée (sans limite, en mois, ou date choisie à l'attribution),
-- vérifiée par apply_role_duration. Une guilde qui passait « Actif » à « sans limite » ne pouvait plus l'attribuer :
-- la base redemandait une date de fin. Seule la règle de cotisation reste ici.
-- Retour en arrière : supabase/rollbacks/20261218090000_role_end_date_from_badge.sql.
CREATE OR REPLACE FUNCTION public.enforce_role_dues()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' OR NEW.expires_at <= now() THEN RETURN NEW; END IF;
  SELECT entity_type, entity_id, code, requires_dues INTO r FROM entity_roles WHERE id = NEW.entity_role_id;
  IF r.entity_type <> 'guild' THEN RETURN NEW; END IF;
  IF r.requires_dues AND NOT public.guild_dues_in_order(r.entity_id, NEW.user_id) THEN
    RAISE EXCEPTION 'Cotisation requise : cette personne n''a pas de cotisation en ordre' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;
