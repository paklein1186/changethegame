-- Retour en arrière de 20270118120000_company_to_guild.sql : retire la transformation des organisations en guildes.
-- Les transformations déjà faites ne se défont pas ici : les guildes créées restent, les références déplacées restent
-- sur la guilde et les organisations transformées restent supprimées. company_guild_conversions (gardée par défaut
-- ci-dessous) dit lesquelles, avec les membres tels qu'ils étaient et ce qui a bougé, pour défaire à la main.
DROP FUNCTION IF EXISTS public.admin_company_to_guild(uuid, text);
DROP FUNCTION IF EXISTS public.admin_company_to_guild_preview(uuid);
DROP FUNCTION IF EXISTS public.company_converted_to_guild(uuid);
DROP FUNCTION IF EXISTS public.company_to_guild_inventory(uuid);
DROP FUNCTION IF EXISTS public.company_to_guild_creator(uuid);
DROP FUNCTION IF EXISTS public.company_to_guild_move_refs(text, text, text, uuid, uuid, text[]);
DROP FUNCTION IF EXISTS public.company_to_guild_ref_key(text, text);
DROP FUNCTION IF EXISTS public.company_to_guild_ref_plan();
DROP FUNCTION IF EXISTS public.company_to_guild_blockers(uuid);
DROP FUNCTION IF EXISTS public.company_ref_count(text, text, text, uuid, text);
-- Revendications : seules les fiches importées par un agent redeviennent revendicables (définitions de
-- 20261206120000 et 20270118110000). Une guilde déjà transformée sans responsable et pas encore revendiquée reste
-- alors sans créateur : un admin de la plateforme lui en donne un à la main avant de remettre NOT NULL.
CREATE OR REPLACE FUNCTION public.claim_auto_guild(p_guild_id uuid, p_message text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g guilds%ROWTYPE; v_rows int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO g FROM guilds WHERE id = p_guild_id;
  IF g.id IS NULL OR g.auto_created_by_agent_id IS NULL OR g.claimed_at IS NOT NULL OR g.is_deleted THEN
    RAISE EXCEPTION 'guild is not claimable' USING ERRCODE = '22023';
  END IF;
  INSERT INTO guild_claim_requests (guild_id, user_id, message)
  VALUES (p_guild_id, auth.uid(), nullif(btrim(left(p_message, 1000)), ''))
  ON CONFLICT (guild_id, user_id) WHERE status = 'pending' DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN RETURN; END IF;
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT DISTINCT x.user_id, 'GUILD_CLAIM_REQUESTED', 'Fiche revendiquée', 'Une personne demande à gérer « ' || g.name || ' ».',
    'GUILD', g.id::text, '/guilds/' || g.id
  FROM (SELECT a.creator_user_id AS user_id FROM agents a WHERE a.id = g.auto_created_by_agent_id
        UNION SELECT m.user_id FROM agents a JOIN guild_members m ON a.owner_type = 'guild' AND m.guild_id = a.owner_id AND m.role = 'ADMIN'
        WHERE a.id = g.auto_created_by_agent_id) x
  WHERE x.user_id IS NOT NULL AND x.user_id <> auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.claim_auto_guild(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_auto_guild(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.entity_awaiting_claim(p_entity_type text, p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE upper(coalesce(p_entity_type, ''))
    WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM companies c WHERE c.id = p_entity_id
      AND coalesce(c.awaiting_claim, false) AND NOT coalesce(c.is_deleted, false))
    WHEN 'GUILD' THEN EXISTS (SELECT 1 FROM guilds g WHERE g.id = p_entity_id
      AND g.auto_created_by_agent_id IS NOT NULL AND g.claimed_at IS NULL AND NOT coalesce(g.is_deleted, false))
    ELSE false
  END
$$;
REVOKE ALL ON FUNCTION public.entity_awaiting_claim(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.entity_awaiting_claim(text, uuid) TO anon, authenticated, service_role;

-- Décommenter pour retirer aussi la trace et la redirection (les anciennes pages ne mèneront plus à la guilde) :
-- DROP TABLE IF EXISTS public.company_guild_conversions;
-- DROP INDEX IF EXISTS public.companies_converted_to_guild_idx;
-- ALTER TABLE public.companies DROP COLUMN IF EXISTS converted_to_guild_id;
-- ALTER TABLE public.guilds DROP COLUMN IF EXISTS claim_origin_company_id;
-- Seulement quand plus aucune guilde n'est sans créateur (SELECT id FROM guilds WHERE created_by_user_id IS NULL) :
-- ALTER TABLE public.guilds ALTER COLUMN created_by_user_id SET NOT NULL;
NOTIFY pgrst, 'reload schema';
