-- Diagnostic des distributions de quête passées : LECTURE SEULE, ne répare rien.
-- À lancer en production AVANT de fusionner 20270113200000_quest_distribution.sql (il ne lit que des
-- tables et colonnes qui existent déjà), une requête à la fois.
--
-- L'ancien écran (Work → Distribution) faisait, depuis le navigateur et sans contrôle d'erreur :
-- 1. une ligne quest_distributions (aucune règle d'insertion : probablement toujours refusée) ;
-- 2. une transaction et une écriture du solde pour chaque bénéficiaire (refusées pour autrui,
--    acceptées quand le responsable se distribuait à lui-même ; les $CTG toujours refusés) ;
-- 3. la baisse du séquestre de la quête (acceptée) ;
-- 4. une ligne activity_log avec les totaux (acceptée).
-- Le journal d'activité (requête 2) est donc la trace la plus sûre de ce que le séquestre a perdu.

-- 1. Distributions enregistrées : pour chaque bénéficiaire du tableau, ce qui a été réellement inscrit.
SELECT d.distributed_at, q.title AS quete, d.id AS distribution, d.distribution_mode AS mode, d.currency AS monnaie,
  r->>'user_id' AS beneficiaire, p.name AS nom,
  coalesce(nullif(r->>'amount_coins', '')::numeric, 0) AS coins_prevus,
  (SELECT coalesce(sum(c.amount), 0) FROM coin_transactions c
   WHERE c.user_id::text = r->>'user_id' AND c.source = 'quest_distribution:' || d.id) AS coins_inscrits,
  coalesce(nullif(r->>'amount_ctg', '')::numeric, 0) AS ctg_prevus,
  (SELECT coalesce(sum(t.amount), 0) FROM ctg_transactions t
   WHERE t.user_id::text = r->>'user_id' AND t.type = 'QUEST_DISTRIBUTION' AND t.related_entity_id = d.quest_id::text
     AND t.created_at BETWEEN d.distributed_at - interval '1 minute' AND d.distributed_at + interval '15 minutes') AS ctg_inscrits
FROM quest_distributions d
JOIN quests q ON q.id = d.quest_id
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.recipient_snapshot->'recipients') = 'array'
                                             THEN d.recipient_snapshot->'recipients' ELSE '[]'::jsonb END) r
LEFT JOIN profiles p ON p.user_id::text = r->>'user_id'
ORDER BY d.distributed_at, p.name;

-- 2. Chaque distribution lancée depuis l'écran (journal d'activité) : ce que le séquestre a perdu,
--    et ce qui a été réellement inscrit dans les transactions de la quête autour de ce moment.
SELECT a.created_at AS date, q.title AS quete, a.target_id AS quete_id, pa.name AS lancee_par,
  a.metadata->>'distribution_id' AS distribution, a.metadata->>'mode' AS mode,
  coalesce(nullif(a.metadata->>'total_coins', '')::numeric, 0) AS coins_retires_du_sequestre,
  coalesce(nullif(a.metadata->>'total_ctg', '')::numeric, 0) AS ctg_retires_du_sequestre,
  (SELECT coalesce(sum(c.amount), 0) FROM coin_transactions c
   WHERE c.quest_id::text = a.target_id::text AND c.type = 'QUEST_DISTRIBUTION'
     AND c.created_at BETWEEN a.created_at - interval '5 minutes' AND a.created_at + interval '1 minute') AS coins_inscrits,
  (SELECT string_agg(coalesce(pc.name, c.user_id::text) || ' : ' || c.amount, ', ' ORDER BY c.created_at)
   FROM coin_transactions c LEFT JOIN profiles pc ON pc.user_id = c.user_id
   WHERE c.quest_id::text = a.target_id::text AND c.type = 'QUEST_DISTRIBUTION'
     AND c.created_at BETWEEN a.created_at - interval '5 minutes' AND a.created_at + interval '1 minute') AS coins_inscrits_au_nom_de,
  (SELECT coalesce(sum(t.amount), 0) FROM ctg_transactions t
   WHERE t.related_entity_id = a.target_id::text AND t.type = 'QUEST_DISTRIBUTION'
     AND t.created_at BETWEEN a.created_at - interval '5 minutes' AND a.created_at + interval '1 minute') AS ctg_inscrits
FROM activity_log a
LEFT JOIN quests q ON q.id::text = a.target_id::text
LEFT JOIN profiles pa ON pa.user_id = a.actor_user_id
WHERE a.action_type = 'quest_distribution'
ORDER BY a.created_at;

-- 3. Le séquestre de chaque quête concernée : ce qu'il contient, ce qui a été financé (et débité d'un
--    portefeuille), ce qui en est sorti selon le journal. Un séquestre plus grand que les débits inscrits
--    n'est adossé à aucun portefeuille : la nouvelle fonction de distribution le transformerait en vrais
--    jetons. Les $CTG mis en séquestre par l'écran n'ont jamais été débités (ctg_debites reste à 0).
WITH f AS (
  SELECT quest_id, sum(amount) FILTER (WHERE currency = 'coins') AS coins, sum(amount) FILTER (WHERE currency = 'ctg') AS ctg
  FROM quest_funding_contributions WHERE refunded_at IS NULL GROUP BY quest_id
), dc AS (
  SELECT quest_id, -sum(amount) AS coins FROM coin_transactions WHERE type = 'QUEST_BUDGET_ALLOCATED' GROUP BY quest_id
), dt AS (
  SELECT related_entity_id AS quest_id, -sum(amount) AS ctg FROM ctg_transactions WHERE type = 'QUEST_BUDGET_ALLOCATED' GROUP BY related_entity_id
), a AS (
  SELECT target_id::text AS quest_id, count(*) AS n,
    sum(coalesce(nullif(metadata->>'total_coins', '')::numeric, 0)) AS coins,
    sum(coalesce(nullif(metadata->>'total_ctg', '')::numeric, 0)) AS ctg
  FROM activity_log WHERE action_type = 'quest_distribution' GROUP BY 1
)
SELECT q.title AS quete, q.id AS quete_id,
  q.coins_escrow AS coins_en_sequestre, q.coins_escrow_status AS etat_coins,
  coalesce(f.coins, 0) AS coins_finances, coalesce(dc.coins, 0) AS coins_debites, coalesce(a.coins, 0) AS coins_sortis_selon_journal,
  q.ctg_escrow AS ctg_en_sequestre, q.ctg_escrow_status AS etat_ctg,
  coalesce(f.ctg, 0) AS ctg_finances, coalesce(dt.ctg, 0) AS ctg_debites, coalesce(a.ctg, 0) AS ctg_sortis_selon_journal,
  coalesce(a.n, 0) AS distributions_lancees
FROM quests q
LEFT JOIN f ON f.quest_id = q.id
LEFT JOIN dc ON dc.quest_id = q.id
LEFT JOIN dt ON dt.quest_id = q.id::text
LEFT JOIN a ON a.quest_id = q.id::text
WHERE q.coins_escrow <> 0 OR q.ctg_escrow <> 0 OR f.quest_id IS NOT NULL OR dc.quest_id IS NOT NULL OR a.quest_id IS NOT NULL
ORDER BY q.title;
