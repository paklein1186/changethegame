-- Une quête en brouillon ou supprimée ne laisse plus rien lire autour d'elle.
--
-- La table quests masquait déjà ces quêtes, mais pas les lignes qui en dépendent : besoins, thèmes, territoires,
-- participants, nouvelles, réunions… se lisaient sans compte dès que le mode d'accès était « public » (constat du
-- 2026-12-28). Deux causes, deux corrections :
--   1. quest_access_level, que lisent presque toutes les politiques et fonctions des quêtes, ne regardait ni is_draft
--      ni is_deleted. Une telle quête n'est plus ouverte qu'à ses responsables (is_quest_admin, dont son auteur) et à
--      l'administration de la plateforme.
--   2. Des tables portant un quest_id n'avaient aucune règle d'accès : elles suivent maintenant la fiche de la quête
--      (can_view_quest), par une politique restrictive qui s'ajoute aux règles en place. Les quêtes réservées ou
--      cachées y gagnent aussi : leurs thèmes et leurs porteurs se lisaient sans compte.
-- Chacun garde les lignes qui le concernent (son financement, sa récompense, sa sortie…). Rien ne change pour une
-- quête publiée et publique. can_view_quest est SECURITY DEFINER : aucune politique ne se rappelle elle-même.
-- Test : supabase/tests/quest_masked_rows_rls.sql. Retour arrière : supabase/rollbacks/20270119520000_quest_masked_rows.sql.

-- 1. Le niveau d'accès
CREATE OR REPLACE FUNCTION public.quest_access_level(_quest_id uuid, _user_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_eff jsonb := public.quest_effective_access(_quest_id);
  v_mode text;
  v_guild uuid;
  v_need int;
  v_level int;
  v_grant boolean;
  v_masked boolean;
BEGIN
  -- Brouillon ou supprimée : ses responsables (auteur compris) et la plateforme, quel que soit le mode d'accès.
  SELECT coalesce(q.is_draft, false) OR coalesce(q.is_deleted, false) INTO v_masked FROM quests q WHERE q.id = _quest_id;
  IF v_masked THEN
    RETURN CASE WHEN _user_id IS NOT NULL AND (public.is_quest_admin(_quest_id, _user_id) OR public.is_platform_superadmin(_user_id))
                THEN 'full' ELSE 'none' END;
  END IF;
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

-- 2. Les tables sans règle d'accès
DROP POLICY IF EXISTS "Quest access: topics" ON public.quest_topics;
CREATE POLICY "Quest access: topics" ON public.quest_topics AS RESTRICTIVE FOR SELECT
  USING (public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: hosts" ON public.quest_hosts;
CREATE POLICY "Quest access: hosts" ON public.quest_hosts AS RESTRICTIVE FOR SELECT
  USING (public.can_view_quest(quest_id));
-- L'entité à qui la quête demande un rattachement lit la demande pour y répondre.
DROP POLICY IF EXISTS "Quest access: affiliations" ON public.quest_affiliations;
CREATE POLICY "Quest access: affiliations" ON public.quest_affiliations AS RESTRICTIVE FOR SELECT
  USING (created_by_user_id = (SELECT auth.uid()) OR public.can_view_quest(quest_id)
         OR public.is_my_entity(upper(entity_type), entity_id));
DROP POLICY IF EXISTS "Quest access: campaigns" ON public.quest_campaigns;
CREATE POLICY "Quest access: campaigns" ON public.quest_campaigns AS RESTRICTIVE FOR SELECT
  USING (created_by_user_id = (SELECT auth.uid()) OR public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: funding" ON public.quest_funding;
CREATE POLICY "Quest access: funding" ON public.quest_funding AS RESTRICTIVE FOR SELECT
  USING (funder_user_id = (SELECT auth.uid()) OR public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: funding contributions" ON public.quest_funding_contributions;
CREATE POLICY "Quest access: funding contributions" ON public.quest_funding_contributions AS RESTRICTIVE FOR SELECT
  USING (funder_user_id = (SELECT auth.uid()) OR public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: distributions" ON public.quest_distributions;
CREATE POLICY "Quest access: distributions" ON public.quest_distributions AS RESTRICTIVE FOR SELECT
  USING (distributed_by = (SELECT auth.uid()) OR public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: external spendings" ON public.quest_external_spendings;
CREATE POLICY "Quest access: external spendings" ON public.quest_external_spendings AS RESTRICTIVE FOR SELECT
  USING (created_by = (SELECT auth.uid()) OR public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: value pie" ON public.quest_value_pie_log;
CREATE POLICY "Quest access: value pie" ON public.quest_value_pie_log AS RESTRICTIVE FOR SELECT
  USING (contributor_id = (SELECT auth.uid()) OR public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: exits" ON public.contributor_exits;
CREATE POLICY "Quest access: exits" ON public.contributor_exits AS RESTRICTIVE FOR SELECT
  USING (user_id = (SELECT auth.uid()) OR exit_initiated_by = (SELECT auth.uid()) OR public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: compensations" ON public.contribution_compensations;
CREATE POLICY "Quest access: compensations" ON public.contribution_compensations AS RESTRICTIVE FOR SELECT
  USING (user_id = (SELECT auth.uid()) OR compensated_by = (SELECT auth.uid()) OR public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: highlights" ON public.highlighted_quests;
CREATE POLICY "Quest access: highlights" ON public.highlighted_quests AS RESTRICTIVE FOR SELECT
  USING (user_id = (SELECT auth.uid()) OR public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: achievements" ON public.achievements;
CREATE POLICY "Quest access: achievements" ON public.achievements AS RESTRICTIVE FOR SELECT
  USING (quest_id IS NULL OR user_id = (SELECT auth.uid()) OR public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: eco rules" ON public.eco_impact_rules;
CREATE POLICY "Quest access: eco rules" ON public.eco_impact_rules AS RESTRICTIVE FOR SELECT
  USING (created_by_user_id = (SELECT auth.uid()) OR public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: eco events" ON public.eco_impact_events;
CREATE POLICY "Quest access: eco events" ON public.eco_impact_events AS RESTRICTIVE FOR SELECT
  USING (public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: eco narratives" ON public.eco_narratives;
CREATE POLICY "Quest access: eco narratives" ON public.eco_narratives AS RESTRICTIVE FOR SELECT
  USING (quest_id IS NULL OR public.can_view_quest(quest_id));
DROP POLICY IF EXISTS "Quest access: territory token flows" ON public.territory_token_flows;
CREATE POLICY "Quest access: territory token flows" ON public.territory_token_flows AS RESTRICTIVE FOR SELECT
  USING (quest_id IS NULL OR public.can_view_quest(quest_id));
