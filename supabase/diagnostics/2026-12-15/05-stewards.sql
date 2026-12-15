-- Vérification de 20270119160000_territory_stewards_validated.sql (stewards validés) — LECTURE SEULE.
-- Aucune écriture : uniquement des SELECT. Pas d'e-mail, seulement des identifiants et des noms affichés.

-- 1. La migration est-elle appliquée ? (attendu : 9 fonctions, 1 déclencheur, colonnes motivation, kind et
--    invited_by_user_id, 0 règle d'écriture sur les demandes, upsert_stewardship_edge et create_eco_quest_otg_edges
--    non exécutables par les comptes)
SELECT 'fonctions (attendu 9)' AS controle, count(*)::text AS valeur
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('is_territory_steward', 'territory_has_steward', 'can_manage_territory_stewards',
                    'territory_stewardship_grant', 'request_territory_stewardship', 'decide_territory_stewardship',
                    'assign_territory_steward', 'invite_territory_steward', 'respond_territory_stewardship_invitation')
UNION ALL
SELECT 'declencheur garde', count(*)::text FROM pg_trigger
WHERE tgname = 'trg_trust_edges_territory_stewardship_guard' AND NOT tgisinternal
UNION ALL
SELECT 'colonnes motivation, kind, invited_by_user_id (attendu 3)', count(*)::text FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'stewardship_requests'
  AND column_name IN ('motivation', 'kind', 'invited_by_user_id')
UNION ALL
SELECT 'regles ecriture demandes (attendu 0)', count(*)::text FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'stewardship_requests' AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
UNION ALL
SELECT 'upsert_stewardship_edge executable par authenticated (attendu false)',
  coalesce((SELECT has_function_privilege('authenticated', p.oid, 'EXECUTE')::text FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'upsert_stewardship_edge' LIMIT 1), 'absente')
UNION ALL
SELECT 'create_eco_quest_otg_edges executable par authenticated (attendu false)',
  coalesce((SELECT has_function_privilege('authenticated', p.oid, 'EXECUTE')::text FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'create_eco_quest_otg_edges' LIMIT 1), 'absente')
UNION ALL
SELECT 'regles trust_edges (pour mémoire)', string_agg(policyname || ' [' || cmd || ']', ' ; ' ORDER BY policyname)
FROM pg_policies WHERE schemaname = 'public' AND tablename = 'trust_edges';

-- 2. Stewards actuels par territoire, et d'où vient leur statut :
--    createur          : la personne a créé le territoire (déclencheur, ou rattrapage 20261127180000) ;
--    demande_acceptee  : une demande de stewardship acceptée existe pour cette personne et ce territoire ;
--    auto_proclame     : ni l'un ni l'autre (écran « pionnier », approbation sans demande, nomination admin
--                        d'avant cette migration, insertion directe…). Ils restent stewards (décision de PA du
--                        2026-12-15 : « ok au début ») ; la liste ne sert qu'à les connaître.
WITH stewards AS (
  SELECT te.id AS edge_id, te.to_node_id AS territory_id, te.from_node_id AS user_id, te.created_by,
         te.tags, te.note, te.score, te.created_at
  FROM public.trust_edges te
  WHERE te.edge_type::text = 'stewardship' AND te.status::text = 'active'
    AND (te.to_node_type::text = 'territory' OR EXISTS (SELECT 1 FROM public.territories t WHERE t.id = te.to_node_id))
)
SELECT
  t.id AS territory_id,
  t.name AS territoire,
  t.level AS niveau,
  coalesce(t.is_deleted, false) AS territoire_supprime,
  s.user_id AS steward_id,
  p.name AS steward_nom,
  coalesce(p.is_agent, false) AS compte_agent,
  CASE
    WHEN t.created_by_user_id = s.user_id THEN 'createur'
    WHEN EXISTS (SELECT 1 FROM public.stewardship_requests r
                 WHERE r.territory_id = s.territory_id AND r.requester_user_id = s.user_id AND r.status = 'approved')
      THEN 'demande_acceptee'
    ELSE 'auto_proclame'
  END AS origine,
  s.tags AS etiquettes,              -- founder, pioneer, steward-approved, admin-assigned, co-steward…
  (s.created_by = s.user_id) AS lien_ecrit_par_le_steward,
  s.created_by AS lien_ecrit_par,
  s.note,
  s.created_at AS steward_depuis,
  s.edge_id
FROM stewards s
LEFT JOIN public.territories t ON t.id = s.territory_id
LEFT JOIN public.profiles p ON p.user_id = s.user_id
ORDER BY origine DESC, t.name, s.created_at;

-- 3. Résumé par origine.
WITH stewards AS (
  SELECT te.to_node_id AS territory_id, te.from_node_id AS user_id
  FROM public.trust_edges te
  WHERE te.edge_type::text = 'stewardship' AND te.status::text = 'active'
    AND (te.to_node_type::text = 'territory' OR EXISTS (SELECT 1 FROM public.territories t WHERE t.id = te.to_node_id))
)
SELECT
  CASE
    WHEN t.created_by_user_id = s.user_id THEN 'createur'
    WHEN EXISTS (SELECT 1 FROM public.stewardship_requests r
                 WHERE r.territory_id = s.territory_id AND r.requester_user_id = s.user_id AND r.status = 'approved')
      THEN 'demande_acceptee'
    ELSE 'auto_proclame'
  END AS origine,
  count(*) AS stewards,
  count(DISTINCT s.territory_id) AS territoires
FROM stewards s
LEFT JOIN public.territories t ON t.id = s.territory_id
GROUP BY 1
ORDER BY 1;

-- 4. Demandes en attente : qui doit décider (stewards du territoire, ou la plateforme s'il n'en a aucun).
SELECT r.id AS demande_id, r.territory_id, t.name AS territoire, r.requester_user_id, p.name AS demandeur_nom,
       r.created_at,
       CASE WHEN EXISTS (SELECT 1 FROM public.trust_edges te
                         WHERE te.to_node_id = r.territory_id AND te.to_node_type::text = 'territory'
                           AND te.edge_type::text = 'stewardship' AND te.status::text = 'active')
            THEN 'stewards du territoire' ELSE 'admins de la plateforme' END AS decide
FROM public.stewardship_requests r
LEFT JOIN public.territories t ON t.id = r.territory_id
LEFT JOIN public.profiles p ON p.user_id = r.requester_user_id
WHERE r.status = 'pending' AND r.kind = 'request'
ORDER BY r.created_at;

-- 5. Invitations en attente : la personne invitée répond ; elle ne vaut plus si l'inviteur n'est plus steward.
SELECT r.id AS invitation_id, r.territory_id, t.name AS territoire, r.requester_user_id AS invite_id, pi.name AS invite_nom,
       r.invited_by_user_id AS inviteur_id, pb.name AS inviteur_nom, r.created_at,
       public.can_manage_territory_stewards(r.territory_id, r.invited_by_user_id) AS invitation_valable
FROM public.stewardship_requests r
LEFT JOIN public.territories t ON t.id = r.territory_id
LEFT JOIN public.profiles pi ON pi.user_id = r.requester_user_id
LEFT JOIN public.profiles pb ON pb.user_id = r.invited_by_user_id
WHERE r.status = 'pending' AND r.kind = 'invitation'
ORDER BY r.created_at;

-- 6. Stewardships de territoire déjà passées en « outdated » par trust-renewal-cron avant cette migration (le cron
--    ne le fait plus). Elles ne se réactivent pas seules : PA décide s'il faut les rétablir.
SELECT te.to_node_id AS territory_id, t.name AS territoire, te.from_node_id AS steward_id, p.name AS steward_nom,
       te.renewal_notified_at, te.updated_at AS passee_outdated_le, te.id AS edge_id
FROM public.trust_edges te
LEFT JOIN public.territories t ON t.id = te.to_node_id
LEFT JOIN public.profiles p ON p.user_id = te.from_node_id
WHERE te.edge_type::text = 'stewardship' AND te.status::text = 'outdated'
  AND (te.to_node_type::text = 'territory' OR t.id IS NOT NULL)
ORDER BY te.updated_at DESC;
