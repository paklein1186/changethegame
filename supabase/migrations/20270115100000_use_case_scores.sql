-- Signaux et cas d'usage, lot A (note « Signaux et collèges », 11/12) : reconnaître à quel cas d'usage
-- correspond un compte à partir de ce que la base sait déjà, sans aucun nouveau signal collecté.
--
-- use_case_signals(personne)  les signaux de la plateforme, par cas d'usage (serveur seulement) ;
-- use_case_scores()           les cas d'usage probables de la personne connectée, leur score et les signaux
--                             qui les portent (rien sur les autres) ;
-- use_case_coverage()         pour les admins de la plateforme : combien de comptes sont reconnus, par cas,
--                             en totaux seulement (jamais le détail d'une personne).
--
-- Un signal vaut son poids (3 fort, 2 moyen, 1 faible) dès qu'il est présent, un point de plus à partir de
-- trois occurrences. Un compte est « reconnu » quand son meilleur cas atteint 3. Rien n'est écrit : le cas
-- reste une hypothèse tant que la personne ne l'a pas confirmé (lot B).
-- Les douze cas (codes) sont listés dans src/lib/useCases.ts ; gardez les deux listes alignées.

CREATE OR REPLACE FUNCTION public.use_case_signals(p_user uuid)
RETURNS TABLE(use_case text, signal text, n integer, points integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH
  my_companies AS (
    SELECT c.id, lower(coalesce(c.org_type::text, 'other')) AS org_type,
           bool_or(lower(coalesce(cm.role::text, '')) IN ('admin', 'owner')) AS is_admin
    FROM company_members cm
    JOIN companies c ON c.id = cm.company_id AND NOT coalesce(c.is_deleted, false)
    WHERE cm.user_id = p_user
    GROUP BY c.id, c.org_type
  ),
  my_guilds AS (
    SELECT g.id, g.type::text AS type, coalesce(g.is_physical_place, false) AS is_place,
           bool_or(gm.role::text = 'ADMIN' OR g.created_by_user_id = p_user) AS is_admin
    FROM guild_members gm
    JOIN guilds g ON g.id = gm.guild_id AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
    WHERE gm.user_id = p_user
    GROUP BY g.id, g.type, g.is_physical_place
  ),
  my_quests AS (
    SELECT q.id, upper(coalesce(q.quest_nature::text, '')) AS nature
    FROM quests q
    WHERE q.created_by_user_id = p_user AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
  ),
  my_profile AS (
    SELECT coalesce(p.persona_type::text, '') AS persona, coalesce(p.is_cooperative_member, false) AS coop
    FROM profiles p WHERE p.user_id = p_user
  ),
  raw(use_case, signal, n, weight) AS (
    -- Porteur de projet
    SELECT 'porteur_projet', 'quetes_creees', (SELECT count(*) FROM my_quests WHERE nature NOT IN ('METHODOLOGY', 'LEARNING'))::int, 3
    UNION ALL SELECT 'porteur_projet', 'quetes_menees', (
      SELECT count(*) FROM quest_participants qp
      WHERE qp.user_id = p_user AND coalesce(qp.status::text, 'ACTIVE') NOT IN ('LEFT', 'REMOVED')
        AND (qp.access_level::text = 'lead' OR qp.role::text IN ('OWNER', 'ADMIN', 'HOST', 'CO_HOST'))
        AND qp.quest_id NOT IN (SELECT id FROM my_quests))::int, 2
    -- Entrepreneur social, start-up
    UNION ALL SELECT 'entrepreneur', 'structure_entrepreneuriale',
      (SELECT count(*) FROM my_companies WHERE is_admin AND org_type IN ('startup', 'social_enterprise', 'cooperative'))::int, 3
    UNION ALL SELECT 'entrepreneur', 'services_payants', (
      SELECT count(*) FROM services s
      WHERE s.provider_user_id = p_user AND coalesce(s.is_active, false) AND NOT coalesce(s.is_deleted, false) AND coalesce(s.price_amount, 0) > 0)::int, 1
    -- Organisation, PME, RSE
    UNION ALL SELECT 'organisation', 'organisation_administree',
      (SELECT count(*) FROM my_companies WHERE is_admin AND org_type IN ('corporation', 'ngo', 'other', 'sme', 'company'))::int, 3
    UNION ALL SELECT 'organisation', 'membre_organisation', (SELECT count(*) FROM my_companies WHERE NOT is_admin)::int, 1
    -- Fondation, philanthrope, financeur
    UNION ALL SELECT 'financeur', 'fondation', (SELECT count(*) FROM my_companies WHERE org_type = 'foundation')::int, 3
    UNION ALL SELECT 'financeur', 'quetes_financees', (
      SELECT count(DISTINCT f.quest_id) FROM quest_funding_contributions f
      WHERE f.funder_user_id = p_user AND f.refunded_at IS NULL)::int, 2
    UNION ALL SELECT 'financeur', 'maison_philanthropie', (
      SELECT count(*) FROM user_topics ut JOIN topics t ON t.id = ut.topic_id
      WHERE ut.user_id = p_user AND t.name ILIKE '%philanthrop%')::int, 1
    -- Investisseur à impact
    UNION ALL SELECT 'investisseur', 'structure_d_investissement',
      (SELECT count(*) FROM my_companies WHERE org_type IN ('investor', 'fund', 'investment_fund'))::int, 3
    UNION ALL SELECT 'investisseur', 'maison_investissement', (
      SELECT count(*) FROM user_topics ut JOIN topics t ON t.id = ut.topic_id
      WHERE ut.user_id = p_user AND t.name ILIKE '%invest%')::int, 1
    -- Réseau, catalyseur, communauté
    UNION ALL SELECT 'reseau', 'reseau_anime',
      (SELECT count(*) FROM my_guilds WHERE is_admin AND NOT is_place AND type IN ('NETWORK', 'COLLECTIVE'))::int, 3
    UNION ALL SELECT 'reseau', 'guilde_animee', (SELECT count(*) FROM my_guilds WHERE is_admin AND NOT is_place AND type = 'GUILD')::int, 2
    UNION ALL SELECT 'reseau', 'guildes_rejointes', CASE WHEN (SELECT count(*) FROM my_guilds) >= 3 THEN 1 ELSE 0 END, 1
    -- Lieu, tiers-lieu
    UNION ALL SELECT 'lieu', 'lieu_anime', (SELECT count(*) FROM my_guilds WHERE is_admin AND is_place)::int, 3
    -- Gestionnaire de territoire, collectivité
    UNION ALL SELECT 'territoire', 'territoire_garde', (
      SELECT count(*) FROM trust_edges te
      WHERE te.from_node_type::text = 'profile' AND te.from_node_id::text = p_user::text
        AND te.to_node_type::text = 'territory' AND te.edge_type::text = 'stewardship' AND te.status::text = 'active')::int, 3
    UNION ALL SELECT 'territoire', 'collectivite', (SELECT count(*) FROM my_companies WHERE org_type = 'public_sector')::int, 3
    UNION ALL SELECT 'territoire', 'garde_demandee', (
      SELECT count(*) FROM stewardship_requests sr WHERE sr.requester_user_id = p_user AND sr.status::text = 'pending')::int, 1
    -- Contributeur, freelance, expert
    UNION ALL SELECT 'contributeur', 'services_actifs', (
      SELECT count(*) FROM services s
      WHERE s.provider_user_id = p_user AND coalesce(s.is_active, false) AND NOT coalesce(s.is_deleted, false) AND NOT coalesce(s.is_draft, false))::int, 3
    UNION ALL SELECT 'contributeur', 'competences_confirmees', (
      SELECT count(*) FROM capabilities c
      WHERE c.owner_type::text = 'profile' AND c.owner_id::text = p_user::text AND c.status::text = 'confirmed')::int, 2
    UNION ALL SELECT 'contributeur', 'reservations_recues', (
      SELECT count(*) FROM bookings b WHERE b.provider_user_id = p_user AND NOT coalesce(b.is_deleted, false))::int, 2
    UNION ALL SELECT 'contributeur', 'contributions_de_quete', (
      SELECT count(*) FROM quest_participants qp
      WHERE qp.user_id = p_user AND qp.access_level::text IN ('contributeur', 'equipe'))::int, 1
    -- Chercheur, formateur
    UNION ALL SELECT 'formateur', 'cours_publies', (
      SELECT count(*) FROM courses c WHERE c.owner_user_id = p_user AND coalesce(c.is_published, false) AND NOT coalesce(c.is_deleted, false))::int, 3
    UNION ALL SELECT 'formateur', 'quetes_de_methode', (SELECT count(*) FROM my_quests WHERE nature IN ('METHODOLOGY', 'LEARNING'))::int, 2
    UNION ALL SELECT 'formateur', 'structure_academique', (SELECT count(*) FROM my_companies WHERE org_type = 'academic')::int, 2
    -- Créatif, artiste
    UNION ALL SELECT 'creatif', 'profil_creatif', (SELECT count(*) FROM my_profile WHERE persona = 'CREATIVE')::int, 2
    UNION ALL SELECT 'creatif', 'maisons_d_art', (
      SELECT count(*) FROM user_topics ut JOIN topics t ON t.id = ut.topic_id
      WHERE ut.user_id = p_user AND t.universe_type::text = 'creative')::int, 1
    -- Steward thématique, sociétaire
    UNION ALL SELECT 'steward', 'parts_detenues', (
      SELECT CASE WHEN coalesce(sum(sh.number_of_shares), 0) > 0 THEN 1 ELSE 0 END FROM shareholdings sh WHERE sh.user_id = p_user)::int, 3
    UNION ALL SELECT 'steward', 'steward_de_maison', (SELECT count(*) FROM topic_stewards ts WHERE ts.user_id = p_user)::int, 3
    UNION ALL SELECT 'steward', 'societaire', (SELECT count(*) FROM my_profile WHERE coop)::int, 2
  )
  SELECT r.use_case, r.signal, r.n, CASE WHEN r.n >= 3 THEN r.weight + 1 ELSE r.weight END
  FROM raw r
  WHERE r.n > 0;
$$;

CREATE OR REPLACE FUNCTION public.use_case_scores()
RETURNS TABLE(use_case text, score integer, signals jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.use_case,
         sum(s.points)::int,
         jsonb_agg(jsonb_build_object('signal', s.signal, 'n', s.n, 'points', s.points) ORDER BY s.points DESC, s.signal)
  FROM public.use_case_signals(auth.uid()) s
  WHERE auth.uid() IS NOT NULL
  GROUP BY s.use_case
  ORDER BY sum(s.points) DESC, s.use_case;
$$;

CREATE OR REPLACE FUNCTION public.use_case_coverage()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role IN ('admin', 'superadmin')
  ) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;

  WITH people AS (
    SELECT p.user_id FROM profiles p WHERE NOT coalesce(p.is_agent, false)
  ),
  scores AS (
    SELECT pe.user_id, s.use_case, sum(s.points)::int AS score
    FROM people pe CROSS JOIN LATERAL public.use_case_signals(pe.user_id) s
    GROUP BY pe.user_id, s.use_case
  ),
  best AS (
    SELECT DISTINCT ON (user_id) user_id, use_case, score
    FROM scores ORDER BY user_id, score DESC, use_case
  )
  SELECT jsonb_build_object(
    'accounts', (SELECT count(*) FROM people),
    'recognized', (SELECT count(*) FROM best WHERE score >= 3),
    'weak', (SELECT count(*) FROM best WHERE score < 3),
    'unknown', (SELECT count(*) FROM people) - (SELECT count(*) FROM best),
    'by_case', coalesce((
      SELECT jsonb_agg(jsonb_build_object('use_case', c.use_case, 'top', c.top, 'any', c.anyone) ORDER BY c.top DESC, c.use_case)
      FROM (
        SELECT s.use_case,
               count(*) FILTER (WHERE b.user_id IS NOT NULL AND b.score >= 3) AS top,
               count(*) AS anyone
        FROM scores s
        LEFT JOIN best b ON b.user_id = s.user_id AND b.use_case = s.use_case
        GROUP BY s.use_case
      ) c
    ), '[]'::jsonb)
  ) INTO v;
  RETURN v;
END;
$$;

REVOKE ALL ON FUNCTION public.use_case_signals(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.use_case_signals(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.use_case_scores() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.use_case_coverage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.use_case_scores() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.use_case_coverage() TO authenticated, service_role;
