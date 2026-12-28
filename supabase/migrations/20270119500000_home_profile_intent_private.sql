-- Correctif de 20270119480000 (signalé par Lovable le 28/12) : `profiles` s'ouvre colonne par colonne, et
-- `onboarding_intent` n'a pas été ouvert en lecture, donc my_home_profile() répondait 42501 (permission denied for table
-- profiles) et l'accueil gardait son ordre de base. La réponse reste privée : on ne l'ouvre pas aux autres comptes,
-- une fonction rend à chacun la sienne seulement.

CREATE OR REPLACE FUNCTION public.my_onboarding_intent()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.onboarding_intent FROM public.profiles p WHERE p.user_id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.my_onboarding_intent() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_onboarding_intent() TO authenticated;

CREATE OR REPLACE FUNCTION public.my_home_profile()
RETURNS TABLE (leads_quests integer, admin_guilds integer, admin_companies integer, stewarded_territories integer,
  active_services integer, intent text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid)
  SELECT
    (SELECT count(*)::integer FROM quests q
       WHERE NOT coalesce(q.is_deleted, false)
         AND (q.created_by_user_id = me.uid OR q.id IN (SELECT qp.quest_id FROM quest_participants qp WHERE qp.user_id = me.uid))
         AND public.is_quest_admin(q.id, me.uid)),
    (SELECT count(*)::integer FROM guild_members gm JOIN guilds g ON g.id = gm.guild_id
       WHERE gm.user_id = me.uid AND gm.role::text = 'ADMIN' AND NOT coalesce(g.is_deleted, false)),
    (SELECT count(*)::integer FROM company_members cm WHERE cm.user_id = me.uid AND upper(cm.role) IN ('ADMIN', 'OWNER')),
    (SELECT count(*)::integer FROM trust_edges te
       WHERE te.from_node_type = 'profile' AND te.from_node_id = me.uid AND te.to_node_type = 'territory'
         AND te.edge_type = 'stewardship' AND te.status = 'active'),
    (SELECT count(*)::integer FROM services s
       WHERE s.provider_user_id = me.uid AND s.is_active AND NOT s.is_deleted AND NOT s.is_draft),
    public.my_onboarding_intent()
  FROM me
  WHERE me.uid IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.my_home_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_home_profile() TO authenticated;
