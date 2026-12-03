-- Annule 20261208090000_join_onboarding.sql. À lancer à la main, avant le retour en arrière de 20261207090000.
-- Perdus : textes de la page « Rejoindre », numéros d'entreprise, natures et territoires proposés. Gardés : les fiches créées et les badges.
BEGIN;
DROP TRIGGER IF EXISTS notify_affiliation_new ON public.guild_affiliations;
DROP TRIGGER IF EXISTS notify_affiliation_again ON public.guild_affiliations;
DROP FUNCTION IF EXISTS public.notify_affiliation();
DROP FUNCTION IF EXISTS public.entity_requests(uuid);
DROP FUNCTION IF EXISTS public.decide_entity_suggestion(uuid, boolean);
DROP FUNCTION IF EXISTS public.suggest_entity_details(uuid, text, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.fill_entity(text, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.entity_missing(text, uuid);
DROP FUNCTION IF EXISTS public.can_decide_suggestion(uuid, text, uuid);
DROP TABLE IF EXISTS public.entity_suggestions;
DROP FUNCTION IF EXISTS public.name_seat_entity(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.my_seat_tokens(uuid);
DROP FUNCTION IF EXISTS public.my_occupied_seats(uuid);
DROP FUNCTION IF EXISTS public.find_manual_place(text, text, uuid);
DROP FUNCTION IF EXISTS public.create_join_entity(uuid, jsonb, boolean);
DROP FUNCTION IF EXISTS public.org_type_of_kind(text);
DROP FUNCTION IF EXISTS public.search_join_entities(uuid, text, text, text);
DROP FUNCTION IF EXISTS public.i_can_order_for(uuid, text, uuid);
-- Règle de commande de 20261206150000_seat_orders.sql, à l'identique (les droits d'exécution restent).
CREATE OR REPLACE FUNCTION public.can_order_seats(p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN NOT coalesce(CASE p_entity_type
      WHEN 'GUILD' THEN p_entity_id <> p_guild_id AND EXISTS (SELECT 1 FROM guilds WHERE id = p_entity_id AND NOT coalesce(is_deleted, false))
      WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM companies WHERE id = p_entity_id AND NOT coalesce(is_deleted, false)) END, false) THEN 'not_found'
    WHEN coalesce(public.entity_referent(p_guild_id, p_entity_type, p_entity_id), p_user_id) = p_user_id THEN 'ok'
    WHEN CASE p_entity_type WHEN 'GUILD' THEN public.is_guild_admin(p_entity_id, p_user_id)
      ELSE public.is_company_admin(p_entity_id, p_user_id) END THEN 'ok'
    ELSE 'referent_exists' END
$$;
-- Référent nommé au paiement : règle de 20261206090000_entity_affiliations.sql, à l'identique.
CREATE OR REPLACE FUNCTION public.referent_from_payment(p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_user_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_referent uuid; v_rows int;
BEGIN
  -- Une décision à la fois par entité : deux paiements simultanés ne nomment pas deux référents.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guild_id::text || p_entity_type || p_entity_id::text, 0));
  v_referent := public.entity_referent(p_guild_id, p_entity_type, p_entity_id);
  IF v_referent = p_user_id THEN RETURN v_referent; END IF;

  INSERT INTO guild_affiliations (guild_id, user_id, entity_type, entity_id, status, source, confirmed_at)
  VALUES (p_guild_id, p_user_id, p_entity_type, p_entity_id, CASE WHEN v_referent IS NULL THEN 'validated' ELSE 'pending' END,
    CASE WHEN v_referent IS NULL THEN 'order' ELSE 'request' END, CASE WHEN v_referent IS NULL THEN now() END)
  ON CONFLICT (guild_id, user_id, entity_type, entity_id, role) DO UPDATE SET status = EXCLUDED.status, source = EXCLUDED.source,
    confirmed_by = NULL, confirmed_at = EXCLUDED.confirmed_at, ends_at = NULL
  -- Une appartenance en cours n'est pas remise en attente, une demande refusée n'est pas relancée par un paiement.
  WHERE v_referent IS NULL AND NOT (guild_affiliations.status = 'validated' AND guild_affiliations.ends_at IS NULL);
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_referent IS NOT NULL THEN
    IF v_rows > 0 THEN
      INSERT INTO guild_affiliation_events (guild_id, entity_type, entity_id, action, user_id, actor_user_id)
      VALUES (p_guild_id, p_entity_type, p_entity_id, 'requested', p_user_id, p_user_id);
    END IF;
    RETURN v_referent;
  END IF;

  INSERT INTO guild_affiliations (guild_id, user_id, entity_type, entity_id, role, status, source, confirmed_at)
  VALUES (p_guild_id, p_user_id, p_entity_type, p_entity_id, 'referent', 'validated', 'order', now());
  INSERT INTO guild_affiliation_events (guild_id, entity_type, entity_id, action, user_id, actor_user_id, reason)
  VALUES (p_guild_id, p_entity_type, p_entity_id, 'referent_set', p_user_id, p_user_id, 'Paiement');
  RETURN p_user_id;
END $$;
DROP FUNCTION IF EXISTS public.entity_has_seats(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.norm_registration_number(text);
DROP FUNCTION IF EXISTS public.site_host(text);
DROP FUNCTION IF EXISTS public.norm_entity_name(text);
ALTER TABLE public.companies DROP COLUMN IF EXISTS registration_number;
ALTER TABLE public.guilds DROP COLUMN IF EXISTS join_page;
NOTIFY pgrst, 'reload schema';
COMMIT;
