-- Vérification en LECTURE SEULE : la faille des XP et crédits (audit du 2026-12-15) a-t-elle été exploitée ?
-- À lancer en production (SQL editor). Aucune écriture : que des SELECT, dans une transaction en lecture seule.
-- Limites : credit_transactions et xp_events ne gardent pas qui a déclenché l'écriture ; on cherche donc des traces
-- (types qu'aucun chemin serveur n'écrit, montants hors barème, doublons, montants énormes, bénéficiaire = auteur du fait).
-- Note : protect_profile_sensitive_fields remet credits_balance et xp quand la personne connectée est aussi la
-- bénéficiaire. Un compte qui s'est crédité lui-même laisse donc une ligne dans credit_transactions sans que son solde
-- bouge ; un visiteur sans compte (auth.uid() nul) faisait bouger le solde ET le journal.

BEGIN TRANSACTION READ ONLY;

-- 0. Contexte : droits actuels et règles d'écriture directes sur les journaux (doivent être vides / « non » après la migration).
SELECT p.oid::regprocedure AS fonction,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS visiteur,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS compte_connecte
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('grant_user_xp', 'grant_user_credits', 'grant_credits_admin', 'claim_xp_reward', 'pay_xp_reward')
ORDER BY 1;

SELECT tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('credit_transactions', 'xp_events', 'xp_transactions', 'trust_edges')
  AND cmd IN ('INSERT', 'UPDATE', 'ALL')
ORDER BY tablename, policyname;

-- 1. Crédits par type (positifs) : repérer les types qu'aucun chemin serveur n'écrit aujourd'hui.
--    Attendus : PURCHASE (paiement Stripe, id cs_…), QUEST_REWARD (proposition acceptée), QUEST_REWARD_EARNED (quête,
--    tâche), TRUST_RENEWAL, ECO_QUEST_REWARD, CTG_EXCHANGE, QUEST_FUNDING_REFUND, GUILD_MEMBERSHIP, crédits de guilde.
--    Suspects : ADMIN_GRANT, INITIAL_GRANT, REFERRAL_BONUS, ACHIEVEMENT_REWARD, MILESTONE_REWARD, SUBSCRIPTION_MONTHLY_CREDIT,
--    et TRUST_EDGE_* après le 2026-03-09 (leurs déclencheurs ont été supprimés ce jour-là).
SELECT type, count(*) AS lignes, count(DISTINCT user_id) AS personnes, sum(amount) AS total, max(amount) AS max,
       min(created_at) AS premiere, max(created_at) AS derniere
FROM public.credit_transactions
WHERE amount > 0
GROUP BY type
ORDER BY total DESC;

-- 2. Types suspects, ligne par ligne (avec le solde actuel de la personne).
SELECT ct.created_at, ct.user_id, pr.name, ct.type, ct.amount, ct.source, ct.related_entity_type, ct.related_entity_id,
       pr.credits_balance
FROM public.credit_transactions ct
LEFT JOIN public.profiles pr ON pr.user_id = ct.user_id
WHERE ct.amount > 0
  AND (ct.type IN ('ADMIN_GRANT', 'INITIAL_GRANT', 'REFERRAL_BONUS', 'ACHIEVEMENT_REWARD', 'MILESTONE_REWARD',
                   'SUBSCRIPTION_MONTHLY_CREDIT')
       OR (ct.type LIKE 'TRUST_EDGE_%' AND ct.created_at >= '2026-03-09')
       OR (ct.type = 'PURCHASE' AND coalesce(ct.related_entity_id, '') NOT LIKE 'cs\_%'))
ORDER BY ct.created_at DESC
LIMIT 500;

-- 3. Gains de quête et de tâche anormaux : montant différent de la quête ou de la tâche, quête pas close, doublons,
--    ou bénéficiaire qui a créé la quête lui-même.
WITH r AS (
  SELECT ct.*,
         CASE WHEN ct.related_entity_type = 'quest' THEN ct.related_entity_id END AS quest_ref,
         CASE WHEN ct.related_entity_type = 'quest_subtask' THEN ct.related_entity_id END AS task_ref
  FROM public.credit_transactions ct
  WHERE ct.type IN ('QUEST_REWARD', 'QUEST_REWARD_EARNED', 'ECO_QUEST_REWARD') AND ct.amount > 0
)
SELECT r.created_at, r.user_id, r.type, r.amount, r.source, r.related_entity_type, r.related_entity_id,
       coalesce(q.title, tq.title) AS quete, coalesce(q.status::text, tq.status::text) AS statut_quete,
       coalesce(q.credit_reward, t.credit_reward) AS montant_prevu,
       (coalesce(q.created_by_user_id, tq.created_by_user_id) = r.user_id) AS beneficiaire_createur,
       count(*) OVER (PARTITION BY r.user_id, r.type, r.related_entity_id) AS fois
FROM r
LEFT JOIN public.quests q ON q.id::text = r.quest_ref
LEFT JOIN public.quest_subtasks t ON t.id::text = r.task_ref
LEFT JOIN public.quests tq ON tq.id = t.quest_id
WHERE r.amount > 100
   OR (r.type = 'QUEST_REWARD_EARNED' AND r.amount IS DISTINCT FROM coalesce(q.credit_reward, t.credit_reward))
   OR (r.type = 'QUEST_REWARD_EARNED' AND coalesce(q.status::text, tq.status::text) IS DISTINCT FROM 'COMPLETED')
   OR coalesce(q.created_by_user_id, tq.created_by_user_id) = r.user_id
   OR (r.related_entity_id IS NOT NULL AND (SELECT count(*) FROM r r2 WHERE r2.user_id = r.user_id AND r2.type = r.type
                                            AND r2.related_entity_id = r.related_entity_id) > 1)
ORDER BY r.created_at DESC
LIMIT 500;

-- 4. Renouvellements d'attestation payés plus d'une fois pour la même attestation (la boucle +2).
SELECT ct.related_entity_id AS attestation, ct.user_id, pr.name, count(*) AS renouvellements_payes, sum(ct.amount) AS total,
       min(ct.created_at) AS premier, max(ct.created_at) AS dernier, te.created_at AS attestation_creee
FROM public.credit_transactions ct
LEFT JOIN public.profiles pr ON pr.user_id = ct.user_id
LEFT JOIN public.trust_edges te ON te.id::text = ct.related_entity_id
WHERE ct.type = 'TRUST_RENEWAL'
GROUP BY ct.related_entity_id, ct.user_id, pr.name, te.created_at
HAVING count(*) > 1 OR min(ct.created_at) < te.created_at + interval '12 months'
ORDER BY renouvellements_payes DESC, total DESC;

-- 5. XP hors barème : montant différent de celui que le code fixait pour ce type.
WITH bareme(type, attendu) AS (VALUES
  ('QUEST_CREATED', 5), ('QUEST_PUBLISHED', 5), ('QUEST_COMPLETED_USER', 30), ('QUEST_COMPLETED_CREATOR', 40),
  ('POD_HOSTED', 20), ('POD_PARTICIPATED', 10), ('SERVICE_DELIVERED', 15), ('SERVICE_RATED_5', 5),
  ('COURSE_COMPLETED_LEARNER', 10), ('COURSE_TEACHER_COMPLETED', 25), ('ENDORSEMENT_RECEIVED', 3), ('COMMENT_UPVOTED', 1),
  ('STEWARDSHIP_HOUSE_MONTH', 25), ('STEWARDSHIP_TERRITORY_MONTH', 15), ('MODERATION_RESOLVED', 10),
  ('QUEST_UPDATE_CREATED', 5), ('ACHIEVEMENT_RECEIVED', 20), ('BOOKING_COMPLETED_PAID', 15), ('BOOKING_COMPLETED_FREE', 10),
  ('BOOKING_ATTENDED', 2), ('REFERRAL_REWARD', 50), ('PROPOSAL_SUBMITTED', 3), ('PROPOSAL_ACCEPTED', 20),
  ('TERRITORY_MEMORY_CONTRIBUTED', 3), ('TERRITORY_EXCERPT_UPVOTE_AUTHOR', 5), ('TERRITORY_EXCERPT_UPVOTE_CURATOR', 1),
  ('TERRITORY_EXCERPT_CREATED', 3), ('TERRITORY_CHAT_KNOWLEDGE', 10), ('RITUAL_ATTENDED', 5), ('RITUAL_FACILITATED', 15),
  ('POST_CREATED', 2), ('SERVICE_CREATED', 5), ('COURSE_CREATED', 8), ('EVENT_CREATED', 5), ('GUILD_JOINED', 2),
  ('COMPANY_JOINED', 2), ('POD_JOINED', 2), ('EVENT_REGISTERED', 1), ('COURSE_ENROLLED', 2), ('SUBTASK_COMPLETED', 5),
  ('CONTRIBUTION_LOGGED', 2), ('GOVERNANCE_VOTE_CAST', 3), ('REVIEW_GIVEN', 3), ('DOCUMENTATION_WRITTEN', 5),
  ('ECOLOGICAL_ANNOTATION', 3), ('GIVE_BACK', 2))
SELECT e.type, b.attendu, e.amount, count(*) AS lignes, count(DISTINCT e.user_id) AS personnes, max(e.created_at) AS derniere
FROM public.xp_events e JOIN bareme b ON b.type = e.type
WHERE e.amount <> b.attendu
GROUP BY e.type, b.attendu, e.amount
ORDER BY lignes DESC;

-- 6. Types d'XP inconnus (ni dans le barème, ni écrits par les fonctions serveur connues).
SELECT e.type, count(*) AS lignes, count(DISTINCT e.user_id) AS personnes, sum(e.amount) AS total, max(e.amount) AS max
FROM public.xp_events e
WHERE e.type NOT IN (
  'QUEST_CREATED', 'QUEST_PUBLISHED', 'QUEST_COMPLETED_USER', 'QUEST_COMPLETED_CREATOR', 'POD_HOSTED', 'POD_PARTICIPATED',
  'SERVICE_DELIVERED', 'SERVICE_RATED_5', 'COURSE_COMPLETED_LEARNER', 'COURSE_TEACHER_COMPLETED', 'ENDORSEMENT_RECEIVED',
  'COMMENT_UPVOTED', 'STEWARDSHIP_HOUSE_MONTH', 'STEWARDSHIP_TERRITORY_MONTH', 'MODERATION_RESOLVED', 'QUEST_UPDATE_CREATED',
  'ACHIEVEMENT_RECEIVED', 'BOOKING_COMPLETED_PAID', 'BOOKING_COMPLETED_FREE', 'BOOKING_ATTENDED', 'REFERRAL_REWARD',
  'PROPOSAL_SUBMITTED', 'PROPOSAL_ACCEPTED', 'TERRITORY_MEMORY_CONTRIBUTED', 'TERRITORY_EXCERPT_UPVOTE_AUTHOR',
  'TERRITORY_EXCERPT_UPVOTE_CURATOR', 'TERRITORY_EXCERPT_CREATED', 'TERRITORY_CHAT_KNOWLEDGE', 'RITUAL_ATTENDED',
  'RITUAL_FACILITATED', 'POST_CREATED', 'SERVICE_CREATED', 'COURSE_CREATED', 'EVENT_CREATED', 'GUILD_JOINED',
  'COMPANY_JOINED', 'POD_JOINED', 'EVENT_REGISTERED', 'COURSE_ENROLLED', 'SUBTASK_COMPLETED', 'CONTRIBUTION_LOGGED',
  'GOVERNANCE_VOTE_CAST', 'REVIEW_GIVEN', 'DOCUMENTATION_WRITTEN', 'ECOLOGICAL_ANNOTATION', 'GIVE_BACK',
  'TRUST_EDGE_RECEIVED', 'TRUST_XP_PENDING_RELEASE')
GROUP BY e.type
ORDER BY total DESC;

-- 7. Montants d'XP énormes (une ligne > 100, ou plus de 500 XP en un jour pour une personne).
SELECT e.created_at, e.user_id, pr.name, e.type, e.amount, e.related_entity_type, e.related_entity_id
FROM public.xp_events e LEFT JOIN public.profiles pr ON pr.user_id = e.user_id
WHERE e.amount > 100
ORDER BY e.amount DESC
LIMIT 200;

SELECT e.user_id, pr.name, date_trunc('day', e.created_at) AS jour, sum(e.amount) AS xp_du_jour, count(*) AS lignes,
       array_agg(DISTINCT e.type) AS types
FROM public.xp_events e LEFT JOIN public.profiles pr ON pr.user_id = e.user_id
GROUP BY e.user_id, pr.name, date_trunc('day', e.created_at)
HAVING sum(e.amount) > 500
ORDER BY xp_du_jour DESC
LIMIT 200;

-- 8. Gains d'XP « une fois par fait » versés plusieurs fois pour le même fait (votes répétés, retrait-remise d'un vote…).
SELECT e.user_id, pr.name, e.type, e.related_entity_id, count(*) AS fois, sum(e.amount) AS total
FROM public.xp_events e LEFT JOIN public.profiles pr ON pr.user_id = e.user_id
WHERE e.related_entity_id IS NOT NULL
  AND e.type IN ('QUEST_CREATED', 'QUEST_COMPLETED_USER', 'QUEST_COMPLETED_CREATOR', 'SUBTASK_COMPLETED',
                 'GOVERNANCE_VOTE_CAST', 'TERRITORY_MEMORY_CONTRIBUTED', 'TERRITORY_CHAT_KNOWLEDGE',
                 'TERRITORY_EXCERPT_CREATED', 'TERRITORY_EXCERPT_UPVOTE_CURATOR')
GROUP BY e.user_id, pr.name, e.type, e.related_entity_id
HAVING count(*) > 1
ORDER BY fois DESC
LIMIT 200;

-- 9. Comptes qui se sont crédités eux-mêmes : lignes de crédits sans contrepartie dans le solde.
--    Un auto-crédit écrit la ligne mais le solde est remis par protect_profile_sensitive_fields ; un visiteur sans
--    compte, lui, faisait bouger les deux. On compare le solde au journal pour les personnes qui ont des lignes suspectes
--    (section 2) : solde > somme du journal = crédit arrivé par un chemin sans personne connectée (visiteur ou serveur) ;
--    solde < somme = lignes écrites sans effet (auto-crédit, ou dépense jamais débitée, voir le rapport).
WITH suspects AS (
  SELECT DISTINCT ct.user_id FROM public.credit_transactions ct
  WHERE ct.amount > 0
    AND (ct.type IN ('ADMIN_GRANT', 'INITIAL_GRANT', 'REFERRAL_BONUS', 'ACHIEVEMENT_REWARD', 'MILESTONE_REWARD',
                     'SUBSCRIPTION_MONTHLY_CREDIT')
         OR (ct.type = 'PURCHASE' AND coalesce(ct.related_entity_id, '') NOT LIKE 'cs\_%')
         OR ct.amount > 1000)
)
SELECT s.user_id, pr.name, pr.credits_balance AS solde,
       (SELECT coalesce(sum(amount), 0) FROM public.credit_transactions c WHERE c.user_id = s.user_id) AS somme_journal,
       (SELECT coalesce(sum(amount), 0) FROM public.credit_transactions c WHERE c.user_id = s.user_id AND c.amount > 0
          AND (c.type IN ('ADMIN_GRANT', 'INITIAL_GRANT', 'REFERRAL_BONUS', 'ACHIEVEMENT_REWARD', 'MILESTONE_REWARD',
                          'SUBSCRIPTION_MONTHLY_CREDIT')
               OR (c.type = 'PURCHASE' AND coalesce(c.related_entity_id, '') NOT LIKE 'cs\_%'))) AS somme_suspecte,
       EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = s.user_id AND ur.role IN ('admin', 'superadmin')) AS est_admin
FROM suspects s LEFT JOIN public.profiles pr ON pr.user_id = s.user_id
ORDER BY somme_suspecte DESC;

-- 10. Plus gros soldes de crédits et d'XP, pour comparaison.
SELECT user_id, name, credits_balance, xp, xp_level FROM public.profiles ORDER BY credits_balance DESC NULLS LAST LIMIT 30;
SELECT user_id, name, credits_balance, xp, xp_level FROM public.profiles ORDER BY xp DESC NULLS LAST LIMIT 30;

-- 11. Attestations de confiance au renouvellement remis à faux par leur créateur (renouvellement payé mais drapeau faux).
SELECT te.id, te.created_by, te.created_at, te.last_confirmed_at, te.renewal_credit_granted,
       (SELECT count(*) FROM public.credit_transactions c WHERE c.type = 'TRUST_RENEWAL' AND c.related_entity_id = te.id::text) AS renouvellements_payes
FROM public.trust_edges te
WHERE NOT te.renewal_credit_granted
  AND EXISTS (SELECT 1 FROM public.credit_transactions c WHERE c.type = 'TRUST_RENEWAL' AND c.related_entity_id = te.id::text)
ORDER BY renouvellements_payes DESC;

-- 12. Quêtes dont les crédits promis dépassent le séquestre (décision de PA du 2026-12-15 : ils se prennent sur
--     quests.escrow_credits). Promis = credit_reward × participants acceptés (hors personne qui a créé la quête, comme
--     la clôture : qui clôt ne se paie pas) + credit_reward des tâches qui ont au moins un porteur. Après la fusion, ce
--     que le séquestre ne couvre pas ne sera pas versé : ce sont les quêtes où l'écran dira « crédits non versés ».
--     deja_verse : crédits de quête et de tâche déjà versés par l'ancien chemin (sans séquestre).
WITH promis AS (
  SELECT q.id, q.title, q.status::text AS statut, q.is_draft, q.funding_type, q.credit_budget,
         coalesce(q.escrow_credits, 0) AS sequestre, coalesce(q.credit_reward, 0) AS par_participant,
         (SELECT count(DISTINCT p.user_id) FROM public.quest_participants p
          WHERE p.quest_id = q.id AND p.status = 'ACCEPTED' AND p.user_id IS DISTINCT FROM q.created_by_user_id) AS participants,
         (SELECT coalesce(sum(greatest(coalesce(t.credit_reward, 0), 0)), 0) FROM public.quest_subtasks t
          WHERE t.quest_id = q.id AND (t.assignee_user_id IS NOT NULL OR coalesce(array_length(t.assignee_user_ids, 1), 0) > 0)) AS taches
  FROM public.quests q
  WHERE NOT coalesce(q.is_deleted, false)
)
SELECT p.*, p.par_participant * p.participants + p.taches AS total_promis,
       p.par_participant * p.participants + p.taches - p.sequestre AS non_couvert,
       (SELECT coalesce(sum(c.amount), 0) FROM public.credit_transactions c
        WHERE c.type = 'QUEST_REWARD_EARNED' AND c.amount > 0
          AND ((c.related_entity_type = 'quest' AND c.related_entity_id = p.id::text)
               OR (c.related_entity_type = 'quest_subtask'
                   AND c.related_entity_id IN (SELECT t.id::text FROM public.quest_subtasks t WHERE t.quest_id = p.id)))) AS deja_verse
FROM promis p
WHERE p.par_participant * p.participants + p.taches > p.sequestre
ORDER BY non_couvert DESC
LIMIT 500;

-- 13. Propositions acceptées par leur propre auteur : la personne qui a proposé est aussi celle qui a créé la quête
--     (seule décideuse possible avec les admins de la guilde hôte et de la plateforme, que la base ne trace pas).
--     credits_verses : crédits versés pour cette quête à l'auteur par decide_quest_proposal (type QUEST_REWARD).
SELECT qp.id AS proposition, qp.created_at, qp.updated_at AS decidee_le, qp.quest_id, q.title AS quete,
       qp.proposer_id AS auteur, pr.name, qp.requested_credits, qp.requested_fiat,
       (SELECT coalesce(sum(c.amount), 0) FROM public.credit_transactions c
        WHERE c.type = 'QUEST_REWARD' AND c.source = 'QUEST_PROPOSAL_ACCEPTED'
          AND c.user_id::text = qp.proposer_id AND c.related_entity_id = qp.quest_id::text) AS credits_verses
FROM public.quest_proposals qp
JOIN public.quests q ON q.id = qp.quest_id
LEFT JOIN public.profiles pr ON pr.user_id::text = qp.proposer_id
WHERE qp.status = 'ACCEPTED' AND qp.proposer_type = 'USER' AND qp.proposer_id = q.created_by_user_id::text
ORDER BY qp.requested_credits DESC, qp.updated_at DESC;

-- 14. Séquestres en crédits sans mise en séquestre correspondante : escrow_credits plus grand que les budgets débités
--     pour la quête (QUEST_BUDGET_SPENT, écrit par validate_quest_credit_budget). L'écart a été écrit directement par un
--     responsable (la règle UPDATE le permettait jusqu'à cette migration) ; après la fusion il paierait des crédits.
--     Rappel : jusqu'à cette migration, quand la personne qui a créé la quête la publiait elle-même, la ligne
--     QUEST_BUDGET_SPENT était écrite sans que son solde baisse (protect_profile_sensitive_fields). L'ancienne clôture
--     écrivait aussi un QUEST_BUDGET_SPENT pour la quête (spend_user_credits) : budgets_debites peut donc être gonflé,
--     et une quête absente de cette liste n'est pas forcément saine.
SELECT q.id, q.title, q.status::text AS statut, q.created_by_user_id, coalesce(q.escrow_credits, 0) AS sequestre,
       (SELECT coalesce(-sum(c.amount), 0) FROM public.credit_transactions c
        WHERE c.type = 'QUEST_BUDGET_SPENT' AND c.related_entity_id = q.id::text) AS budgets_debites
FROM public.quests q
WHERE coalesce(q.escrow_credits, 0) > (SELECT coalesce(-sum(c.amount), 0) FROM public.credit_transactions c
                                        WHERE c.type = 'QUEST_BUDGET_SPENT' AND c.related_entity_id = q.id::text)
ORDER BY sequestre DESC
LIMIT 200;

ROLLBACK;
