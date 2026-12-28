-- Annule 20270119520000_quest_masked_rows.sql : les lignes liées aux brouillons et aux quêtes supprimées redeviennent lisibles.
DROP POLICY IF EXISTS "Quest access: topics" ON public.quest_topics;
DROP POLICY IF EXISTS "Quest access: hosts" ON public.quest_hosts;
DROP POLICY IF EXISTS "Quest access: affiliations" ON public.quest_affiliations;
DROP POLICY IF EXISTS "Quest access: campaigns" ON public.quest_campaigns;
DROP POLICY IF EXISTS "Quest access: funding" ON public.quest_funding;
DROP POLICY IF EXISTS "Quest access: funding contributions" ON public.quest_funding_contributions;
DROP POLICY IF EXISTS "Quest access: distributions" ON public.quest_distributions;
DROP POLICY IF EXISTS "Quest access: external spendings" ON public.quest_external_spendings;
DROP POLICY IF EXISTS "Quest access: value pie" ON public.quest_value_pie_log;
DROP POLICY IF EXISTS "Quest access: exits" ON public.contributor_exits;
DROP POLICY IF EXISTS "Quest access: compensations" ON public.contribution_compensations;
DROP POLICY IF EXISTS "Quest access: highlights" ON public.highlighted_quests;
DROP POLICY IF EXISTS "Quest access: achievements" ON public.achievements;
DROP POLICY IF EXISTS "Quest access: eco rules" ON public.eco_impact_rules;
DROP POLICY IF EXISTS "Quest access: eco events" ON public.eco_impact_events;
DROP POLICY IF EXISTS "Quest access: eco narratives" ON public.eco_narratives;
DROP POLICY IF EXISTS "Quest access: territory token flows" ON public.territory_token_flows;
CREATE OR REPLACE FUNCTION public.quest_access_level(_quest_id uuid, _user_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_eff jsonb := public.quest_effective_access(_quest_id);
  v_mode text;
  v_guild uuid;
  v_need int;
  v_level int;
  v_grant boolean;
BEGIN
  IF v_eff IS NULL THEN RETURN 'none'; END IF;
  v_mode := v_eff->>'mode';
  IF v_mode = 'public' THEN RETURN 'full'; END IF;
  IF _user_id IS NULL THEN RETURN 'none'; END IF;
  IF public.is_platform_superadmin(_user_id) OR public.is_quest_admin(_quest_id, _user_id) THEN RETURN 'full'; END IF;
  -- Accès personnel accordé par un responsable : le contenu, même pour une quête réservée à l'équipe.
  v_grant := EXISTS (SELECT 1 FROM quest_access_grants ag WHERE ag.quest_id = _quest_id AND ag.user_id = _user_id
                       AND ag.revoked_at IS NULL AND (ag.expires_at IS NULL OR ag.expires_at > now()));
  IF v_grant THEN RETURN 'full'; END IF;
  v_level := public.quest_register_level(_quest_id, _user_id);
  -- Réservée à l'équipe : invisible pour les autres, contributeurs compris.
  IF v_mode = 'hidden' THEN RETURN CASE WHEN v_level >= 4 THEN 'full' ELSE 'none' END; END IF;
  -- Semi-sensible : le contenu à partir de contributeur ; la face pour le suivi et les membres de la guilde.
  IF v_level >= 3 THEN RETURN 'full'; END IF;
  IF v_level = 2 THEN RETURN 'teaser'; END IF;
  v_guild := nullif(v_eff->>'guild_id', '')::uuid;
  IF v_guild IS NULL THEN
    RETURN CASE WHEN public.is_quest_circle_member(_quest_id, NULL, _user_id) THEN 'teaser' ELSE 'none' END;
  END IF;
  v_need := coalesce(substring(coalesce(v_eff->>'min_level', 'N2') from 'N([1-5])')::int, 2);
  RETURN CASE WHEN public.guild_member_level(v_guild, _user_id) >= v_need THEN 'teaser' ELSE 'none' END;
END;
$$;
