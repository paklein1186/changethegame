-- Vérification en LECTURE SEULE après la migration 20270119150000_join_server_side.sql.
-- Rien n'est écrit : uniquement des SELECT. À lancer dans l'éditeur SQL de Supabase (rôle postgres), une requête
-- à la fois. Les sections 1 et 4 lisent entity_invitations, qui n'existe qu'une fois la migration appliquée.

-- 0. Les règles d'écriture restantes. Attendu : en INSERT seulement « Guild admins add members »,
--    « Company admins add members », « Pod hosts add members » ; en UPDATE seulement « Guild admins update members »
--    (plus d'éventuelles règles RESTRICTIVE, qui ne font que fermer). Aucune règle INSERT/UPDATE/ALL sur les
--    trois tables de candidatures.
SELECT tablename, policyname, permissive, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND cmd IN ('INSERT', 'UPDATE', 'ALL')
  AND tablename IN ('guild_members', 'company_members', 'pod_members',
                    'guild_applications', 'company_applications', 'pod_applications')
ORDER BY tablename, cmd, policyname;

-- 0 bis. Droits de table sur les candidatures. Attendu : aucune ligne INSERT ou UPDATE pour anon ou authenticated.
SELECT table_name, grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('guild_applications', 'company_applications', 'pod_applications')
  AND grantee IN ('anon', 'authenticated')
  AND privilege_type IN ('INSERT', 'UPDATE');

-- 1. Membres de guildes sur invitation ou sur validation sans candidature acceptée ni invitation utilisée.
--    Ce ne sont pas forcément des erreurs : créateur, admins, sièges payés (code utilisé), ajout par un admin
--    ou entrées d'avant la règle. Les colonnes d'indice aident à trier ; à regarder au cas par cas.
SELECT g.id AS guild_id, g.name AS guild, g.join_policy, gm.user_id, gm.role, gm.joined_at,
       (g.created_by_user_id = gm.user_id) AS est_createur,
       EXISTS (SELECT 1 FROM public.guild_membership_codes c
               WHERE c.guild_id = g.id AND c.redeemed_by_user_id = gm.user_id) AS siege_utilise,
       EXISTS (SELECT 1 FROM public.user_guild_plans p
               WHERE p.guild_id = g.id AND p.user_id = gm.user_id) AS formule
FROM public.guild_members gm
JOIN public.guilds g ON g.id = gm.guild_id
WHERE g.join_policy IN ('INVITE_ONLY', 'APPROVAL_REQUIRED')
  AND coalesce(g.is_deleted, false) = false
  AND NOT EXISTS (SELECT 1 FROM public.guild_applications a
                  WHERE a.guild_id = g.id AND a.applicant_user_id = gm.user_id AND a.status = 'APPROVED')
  AND NOT EXISTS (SELECT 1 FROM public.entity_invitations i
                  WHERE i.entity_type = 'GUILD' AND i.entity_id = g.id AND i.used_by = gm.user_id)
ORDER BY g.join_policy, g.name, gm.joined_at;

-- 1 bis. Le même décompte par guilde.
SELECT g.id, g.name, g.join_policy, count(*) AS membres_sans_trace
FROM public.guild_members gm
JOIN public.guilds g ON g.id = gm.guild_id
WHERE g.join_policy IN ('INVITE_ONLY', 'APPROVAL_REQUIRED')
  AND coalesce(g.is_deleted, false) = false
  AND gm.role <> 'ADMIN'
  AND g.created_by_user_id IS DISTINCT FROM gm.user_id
  AND NOT EXISTS (SELECT 1 FROM public.guild_applications a
                  WHERE a.guild_id = g.id AND a.applicant_user_id = gm.user_id AND a.status = 'APPROVED')
  AND NOT EXISTS (SELECT 1 FROM public.entity_invitations i
                  WHERE i.entity_type = 'GUILD' AND i.entity_id = g.id AND i.used_by = gm.user_id)
GROUP BY g.id, g.name, g.join_policy
ORDER BY membres_sans_trace DESC;

-- 2. Hôtes de pod qui n'en sont pas le créateur (avant la migration, n'importe qui pouvait s'inscrire HOST).
SELECT p.id AS pod_id, p.name AS pod, p.creator_id, pm.user_id AS hote, pm.joined_at
FROM public.pod_members pm
JOIN public.pods p ON p.id = pm.pod_id
WHERE pm.role = 'HOST'
  AND pm.user_id IS DISTINCT FROM p.creator_id
ORDER BY pm.joined_at DESC;

-- 3. Candidatures APPROVED sans personne qui les a validées (avant la migration, une candidature pouvait être
--    écrite directement « APPROVED » par la personne elle-même).
SELECT 'guild' AS type, a.id, a.guild_id AS entity_id, a.applicant_user_id, a.created_at, a.reviewed_at
FROM public.guild_applications a
WHERE a.status = 'APPROVED' AND a.reviewed_by_user_id IS NULL
UNION ALL
SELECT 'pod', a.id, a.pod_id, a.applicant_user_id, a.created_at, a.reviewed_at
FROM public.pod_applications a
WHERE a.status = 'APPROVED' AND a.reviewed_by_user_id IS NULL
UNION ALL
SELECT 'company', a.id, a.company_id, a.applicant_user_id, a.created_at, a.reviewed_at
FROM public.company_applications a
WHERE a.status = 'APPROVED' AND a.reviewed_by_user_id IS NULL
ORDER BY created_at DESC;

-- 4. Invitations : combien, de quel genre, combien utilisées (doit être vide juste après la migration).
SELECT entity_type,
       count(*) FILTER (WHERE token_hash IS NOT NULL) AS liens,
       count(*) FILTER (WHERE invited_user_id IS NOT NULL) AS nominatives,
       count(*) FILTER (WHERE used_at IS NOT NULL) AS utilisees,
       count(*) FILTER (WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > now()) AS en_cours
FROM public.entity_invitations
GROUP BY entity_type;
