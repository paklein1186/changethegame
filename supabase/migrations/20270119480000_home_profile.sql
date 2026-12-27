-- Audit UX du 28/12 (décision de PA) : l'accueil s'ordonne d'après ce que la personne porte réellement (quêtes
-- menées, guildes et organisations administrées, territoires tenus, services), et l'intention donnée à l'inscription
-- ne sert qu'aux comptes qui ne portent encore rien. Elle n'était pas gardée : seule une persona en était déduite.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS onboarding_intent text;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_onboarding_intent_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_onboarding_intent_check CHECK (
  onboarding_intent IS NULL
  OR onboarding_intent IN ('join_guild', 'register_org', 'claim', 'network', 'join_quest', 'skills', 'discover')
);
COMMENT ON COLUMN public.profiles.onboarding_intent IS
  'Réponse à « Qu''est-ce qui vous amène ? » à l''inscription (src/lib/onboardingIntent.ts) ; ordonne l''accueil tant que la personne ne porte rien.';

-- Ce que la personne porte, en nombres, avec ses propres droits (SECURITY INVOKER) : rien que des lignes la concernant.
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
    (SELECT p.onboarding_intent FROM profiles p WHERE p.user_id = me.uid)
  FROM me
  WHERE me.uid IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.my_home_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_home_profile() TO authenticated;
