-- Vérification en LECTURE SEULE : séquestres en crédits des quêtes (quests.escrow_credits) et débits qui les adossent.
-- À lancer en production (SQL editor), avant ou après la migration 20270119180000. Aucune écriture : que des SELECT,
-- dans une transaction en lecture seule. Aucune donnée n'est corrigée (décision non prise par PA). Aucun e-mail : les
-- personnes ne sont désignées que par leur identifiant.
--
-- Ce qu'il faut savoir pour lire les chiffres :
-- • Depuis le 2026-02-13 (20260213030232), protect_profile_sensitive_fields remet credits_balance quand la personne
--   connectée est la titulaire du solde, même dans une fonction de la base. Donc :
--   - une ligne de débit « QUEST_FUNDING » écrite par spend_user_credits (ancien bouton « Contribuer » d'une campagne)
--     après cette date n'a rien débité : la personne finançait toujours depuis son propre compte ;
--   - une ligne « QUEST_BUDGET_SPENT » (mise en séquestre du budget à la publication) n'a débité que si quelqu'un d'autre
--     que la personne qui a créé la quête a publié, ou si 20270119130000 était appliquée sans que 20270119140000 l'ait
--     défaite (selon l'ordre dans lequel Lovable les a appliquées) ; la base ne garde pas qui a publié.
-- • Un débit n'est donc PROUVÉ que s'il a été écrit par le nouveau chemin (20270119180000) : ligne quest_funding liée à
--   sa transaction de débit (debit_transaction_id), ou budget inscrit dans quests.credit_budget_debited. Avant la
--   migration, ces colonnes n'existent pas et le prouvé vaut 0 (le script se lit quand même : il passe par to_jsonb).
-- • Les crédits sortis du séquestre pour payer des tâches et des clôtures (depuis 20270119130000) se lisent dans
--   xp_reward_claims ; ceux des propositions acceptées dans credit_transactions (source QUEST_PROPOSAL_ACCEPTED, qui ne
--   sortaient du séquestre que depuis 20270119130000).

BEGIN TRANSACTION READ ONLY;

-- 1. Par quête : séquestre, débits inscrits, débits prouvés, remboursements, versements, écarts.
--    ecart_prouve  = séquestre − (débits prouvés − remboursements de ces débits) : ce qui, dans le séquestre, n'est
--                    adossé à aucun débit prouvé ;
--    ecart_lignes  = séquestre − (toutes les lignes de débit − tous les remboursements) : ce qui n'est adossé à aucune
--                    ligne, même non probante (borne basse de l'argent créé de rien).
--    Un écart positif est du séquestre non adossé ; les versements déjà faits depuis le séquestre l'ont réduit.
WITH q AS (
  SELECT id, title, created_by_user_id, status::text AS status, is_draft, coalesce(escrow_credits, 0) AS escrow_credits,
         coalesce((to_jsonb(quests) ->> 'credit_budget_debited')::int, 0) AS budget_prouve,
         created_at
  FROM public.quests
),
lignes_financeurs AS (
  SELECT related_entity_id AS quest_id,
         sum(-amount) FILTER (WHERE created_at < '2026-02-13') AS avant_garde,
         sum(-amount) FILTER (WHERE created_at >= '2026-02-13') AS apres_garde,
         sum(-amount) AS total
  FROM public.credit_transactions
  WHERE source = 'QUEST_FUNDING' AND amount < 0
  GROUP BY related_entity_id
),
lignes_budget AS (
  SELECT ct.related_entity_id AS quest_id, sum(-ct.amount) AS total
  FROM public.credit_transactions ct
  JOIN q ON q.id::text = ct.related_entity_id AND q.created_by_user_id = ct.user_id
  WHERE ct.type = 'QUEST_BUDGET_SPENT' AND ct.amount < 0
  GROUP BY ct.related_entity_id
),
financeurs_prouves AS (
  SELECT f.quest_id::text AS quest_id,
         sum(f.amount) AS debite,
         sum(coalesce((to_jsonb(f) ->> 'refunded_amount')::int, 0)) AS rembourse
  FROM public.quest_funding f
  JOIN public.credit_transactions ct ON ct.id = (to_jsonb(f) ->> 'debit_transaction_id')::uuid
    AND ct.user_id = f.funder_user_id AND ct.amount = -f.amount
  GROUP BY f.quest_id
),
financements_declares AS (
  SELECT quest_id::text AS quest_id, sum(amount) AS total, count(*) AS lignes
  FROM public.quest_funding
  WHERE upper(type) = 'CREDITS'
  GROUP BY quest_id
),
remboursements AS (
  SELECT related_entity_id AS quest_id,
         sum(amount) AS total,
         sum(amount) FILTER (WHERE source = 'Quest budget refunded') AS budget
  FROM public.credit_transactions
  WHERE type = 'QUEST_FUNDING_REFUND' AND amount > 0
  GROUP BY related_entity_id
),
verse_registre AS (
  SELECT coalesce(s.quest_id, c.entity_id)::text AS quest_id, sum(c.credits) AS total
  FROM public.xp_reward_claims c
  LEFT JOIN public.quest_subtasks s ON c.kind = 'subtask_completed' AND s.id = c.entity_id
  WHERE c.credits > 0 AND c.kind IN ('subtask_completed', 'quest_completed')
  GROUP BY 1
),
verse_propositions AS (
  SELECT related_entity_id AS quest_id, sum(amount) AS total
  FROM public.credit_transactions
  WHERE source = 'QUEST_PROPOSAL_ACCEPTED' AND amount > 0
  GROUP BY related_entity_id
),
par_quete AS (
  SELECT q.id AS quest_id, q.title, q.status, q.is_draft, q.created_by_user_id,
         q.escrow_credits,
         coalesce(lf.total, 0) AS lignes_financeurs,
         coalesce(lf.avant_garde, 0) AS lignes_financeurs_avant_2026_02_13,
         coalesce(lb.total, 0) AS lignes_budget,
         coalesce(fp.debite, 0) + q.budget_prouve AS debite_prouve,
         coalesce(fp.debite, 0) AS financeurs_prouves,
         q.budget_prouve,
         coalesce(fd.total, 0) AS financements_declares,
         coalesce(r.total, 0) AS rembourse_total,
         coalesce(fp.rembourse, 0) + coalesce(r.budget, 0) AS rembourse_prouve,
         coalesce(vr.total, 0) AS verse_taches_clotures,
         coalesce(vp.total, 0) AS verse_propositions
  FROM q
  LEFT JOIN lignes_financeurs lf ON lf.quest_id = q.id::text
  LEFT JOIN lignes_budget lb ON lb.quest_id = q.id::text
  LEFT JOIN financeurs_prouves fp ON fp.quest_id = q.id::text
  LEFT JOIN financements_declares fd ON fd.quest_id = q.id::text
  LEFT JOIN remboursements r ON r.quest_id = q.id::text
  LEFT JOIN verse_registre vr ON vr.quest_id = q.id::text
  LEFT JOIN verse_propositions vp ON vp.quest_id = q.id::text
)
SELECT quest_id, title, status, is_draft, created_by_user_id,
       escrow_credits,
       lignes_financeurs, lignes_financeurs_avant_2026_02_13, lignes_budget,
       debite_prouve, financeurs_prouves, budget_prouve,
       financements_declares, rembourse_total, rembourse_prouve,
       verse_taches_clotures, verse_propositions,
       escrow_credits - (debite_prouve - rembourse_prouve) AS ecart_prouve,
       escrow_credits - (lignes_financeurs + lignes_budget - rembourse_total) AS ecart_lignes
FROM par_quete
WHERE escrow_credits <> 0 OR lignes_financeurs <> 0 OR lignes_budget <> 0 OR financements_declares <> 0
   OR rembourse_total <> 0 OR debite_prouve <> 0
ORDER BY escrow_credits - (debite_prouve - rembourse_prouve) DESC, escrow_credits DESC;

-- 2. Totaux des écarts (seulement les écarts positifs : du séquestre non adossé).
WITH q AS (
  SELECT id, created_by_user_id, coalesce(escrow_credits, 0) AS escrow_credits,
         coalesce((to_jsonb(quests) ->> 'credit_budget_debited')::int, 0) AS budget_prouve
  FROM public.quests
),
x AS (
  SELECT q.id, q.escrow_credits,
         q.budget_prouve + coalesce((SELECT sum(f.amount) FROM public.quest_funding f
            JOIN public.credit_transactions ct ON ct.id = (to_jsonb(f) ->> 'debit_transaction_id')::uuid
              AND ct.user_id = f.funder_user_id AND ct.amount = -f.amount
            WHERE f.quest_id = q.id), 0) AS debite_prouve,
         coalesce((SELECT sum(coalesce((to_jsonb(f) ->> 'refunded_amount')::int, 0)) FROM public.quest_funding f
            WHERE f.quest_id = q.id AND (to_jsonb(f) ->> 'debit_transaction_id') IS NOT NULL), 0)
         + coalesce((SELECT sum(amount) FROM public.credit_transactions
            WHERE type = 'QUEST_FUNDING_REFUND' AND source = 'Quest budget refunded' AND related_entity_id = q.id::text), 0) AS rembourse_prouve,
         coalesce((SELECT sum(-amount) FROM public.credit_transactions
            WHERE source = 'QUEST_FUNDING' AND amount < 0 AND related_entity_id = q.id::text), 0)
         + coalesce((SELECT sum(-amount) FROM public.credit_transactions
            WHERE type = 'QUEST_BUDGET_SPENT' AND amount < 0 AND related_entity_id = q.id::text AND user_id = q.created_by_user_id), 0) AS lignes,
         coalesce((SELECT sum(amount) FROM public.credit_transactions
            WHERE type = 'QUEST_FUNDING_REFUND' AND amount > 0 AND related_entity_id = q.id::text), 0) AS rembourse_total
  FROM q
)
SELECT count(*) FILTER (WHERE escrow_credits <> 0) AS quetes_avec_sequestre,
       coalesce(sum(escrow_credits), 0) AS total_sequestres,
       coalesce(sum(debite_prouve), 0) AS total_debite_prouve,
       count(*) FILTER (WHERE escrow_credits - (debite_prouve - rembourse_prouve) > 0) AS quetes_ecart_prouve,
       coalesce(sum(greatest(escrow_credits - (debite_prouve - rembourse_prouve), 0)), 0) AS total_ecarts_prouve,
       count(*) FILTER (WHERE escrow_credits - (lignes - rembourse_total) > 0) AS quetes_ecart_lignes,
       coalesce(sum(greatest(escrow_credits - (lignes - rembourse_total), 0)), 0) AS total_ecarts_lignes
FROM x;

-- 3. Remboursements passés qui dépassent ce qui avait été débité, par quête et par personne.
--    debit_lignes  : lignes de débit inscrites à son nom pour cette quête (QUEST_FUNDING, et QUEST_BUDGET_SPENT si
--                    c'est la personne qui a créé la quête) — non probantes, voir l'en-tête ;
--    debit_prouve  : débits du nouveau chemin seulement ;
--    depasse_lignes / depasse_prouve : remboursé au-delà de l'un ou de l'autre.
--    L'ancien refund_quest_funding remboursait toute ligne quest_funding « PAID », même insérée sans débit par le
--    navigateur : depasse_lignes > 0 signale un remboursement sans aucune ligne de débit.
WITH rembourse AS (
  SELECT related_entity_id AS quest_id, user_id, sum(amount) AS total, count(*) AS lignes,
         min(created_at) AS premier, max(created_at) AS dernier
  FROM public.credit_transactions
  WHERE type = 'QUEST_FUNDING_REFUND' AND amount > 0
  GROUP BY related_entity_id, user_id
),
debit_lignes AS (
  SELECT ct.related_entity_id AS quest_id, ct.user_id, sum(-ct.amount) AS total
  FROM public.credit_transactions ct
  LEFT JOIN public.quests q ON q.id::text = ct.related_entity_id
  WHERE ct.amount < 0
    AND (ct.source = 'QUEST_FUNDING' OR (ct.type = 'QUEST_BUDGET_SPENT' AND ct.user_id = q.created_by_user_id))
  GROUP BY ct.related_entity_id, ct.user_id
),
debit_prouve AS (
  SELECT f.quest_id::text AS quest_id, f.funder_user_id AS user_id, sum(f.amount) AS total
  FROM public.quest_funding f
  JOIN public.credit_transactions ct ON ct.id = (to_jsonb(f) ->> 'debit_transaction_id')::uuid
    AND ct.user_id = f.funder_user_id AND ct.amount = -f.amount
  GROUP BY f.quest_id, f.funder_user_id
  UNION ALL
  SELECT q.id::text, q.created_by_user_id, coalesce((to_jsonb(q) ->> 'credit_budget_debited')::int, 0)
  FROM public.quests q
  WHERE coalesce((to_jsonb(q) ->> 'credit_budget_debited')::int, 0) > 0
),
debit_prouve_par_personne AS (
  SELECT quest_id, user_id, sum(total) AS total FROM debit_prouve GROUP BY quest_id, user_id
)
SELECT r.quest_id, qq.title, r.user_id, (r.user_id = qq.created_by_user_id) AS est_createur,
       r.total AS rembourse, r.lignes AS lignes_remboursement, r.premier, r.dernier,
       coalesce(dl.total, 0) AS debit_lignes,
       coalesce(dp.total, 0) AS debit_prouve,
       greatest(r.total - coalesce(dl.total, 0), 0) AS depasse_lignes,
       greatest(r.total - coalesce(dp.total, 0), 0) AS depasse_prouve
FROM rembourse r
LEFT JOIN public.quests qq ON qq.id::text = r.quest_id
LEFT JOIN debit_lignes dl ON dl.quest_id = r.quest_id AND dl.user_id = r.user_id
LEFT JOIN debit_prouve_par_personne dp ON dp.quest_id = r.quest_id AND dp.user_id = r.user_id
WHERE r.total > coalesce(dl.total, 0) OR r.total > coalesce(dp.total, 0)
ORDER BY greatest(r.total - coalesce(dl.total, 0), 0) DESC, r.total DESC;

-- 4. Totaux des remboursements qui dépassent.
WITH rembourse AS (
  SELECT related_entity_id AS quest_id, user_id, sum(amount) AS total
  FROM public.credit_transactions
  WHERE type = 'QUEST_FUNDING_REFUND' AND amount > 0
  GROUP BY related_entity_id, user_id
),
debit_lignes AS (
  SELECT ct.related_entity_id AS quest_id, ct.user_id, sum(-ct.amount) AS total
  FROM public.credit_transactions ct
  LEFT JOIN public.quests q ON q.id::text = ct.related_entity_id
  WHERE ct.amount < 0
    AND (ct.source = 'QUEST_FUNDING' OR (ct.type = 'QUEST_BUDGET_SPENT' AND ct.user_id = q.created_by_user_id))
  GROUP BY ct.related_entity_id, ct.user_id
)
SELECT count(*) AS remboursements_personne_quete,
       coalesce(sum(r.total), 0) AS total_rembourse,
       count(*) FILTER (WHERE r.total > coalesce(dl.total, 0)) AS au_dela_des_lignes,
       coalesce(sum(greatest(r.total - coalesce(dl.total, 0), 0)), 0) AS total_au_dela_des_lignes
FROM rembourse r
LEFT JOIN debit_lignes dl ON dl.quest_id = r.quest_id AND dl.user_id = r.user_id;

-- 5. Lignes quest_funding « PAID » sans aucune ligne de débit du même montant (insertions directes probables).
SELECT f.id, f.quest_id, f.funder_user_id, f.amount, f.status, f.created_at, f.refunded_at
FROM public.quest_funding f
WHERE upper(f.type) = 'CREDITS'
  AND NOT EXISTS (
    SELECT 1 FROM public.credit_transactions ct
    WHERE ct.user_id = f.funder_user_id AND ct.source = 'QUEST_FUNDING' AND ct.related_entity_id = f.quest_id::text
      AND ct.amount = -f.amount AND ct.created_at BETWEEN f.created_at - interval '15 minutes' AND f.created_at + interval '1 minute')
ORDER BY f.created_at DESC;

ROLLBACK;
