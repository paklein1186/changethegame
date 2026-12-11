-- Diagnostic des distributions de quête passées : LECTURE SEULE, ne répare rien (le rattrapage $CTG et
-- la remise des Coins décidés par PA sont faits par la migration ; les requêtes 4 et 5 en donnent l'aperçu).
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
--    jetons. Avant la fusion, les $CTG mis en séquestre par l'écran n'ont jamais été débités (ctg_debites
--    reste à 0) : la requête 4 montre le rattrapage que la migration fera.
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

-- 4. Aperçu du rattrapage $CTG que la migration fera à la fusion (décision de PA : débiter le financeur).
--    Pour chaque financement $CTG jamais débité : sa part de ce que le séquestre contient encore, le
--    solde actuel du financeur, ce qui sera débité, et le séquestre de la quête après le rattrapage.
--    Les chiffres réels sont ceux du moment de la fusion (un solde peut bouger d'ici là).
WITH u AS (
  SELECT fc.*, (SELECT coalesce(sum(b.amount), 0) FROM quest_funding_contributions b
                WHERE b.quest_id = fc.quest_id AND b.currency = 'ctg' AND b.refunded_at IS NULL
                  AND EXISTS (SELECT 1 FROM ctg_transactions t WHERE t.user_id = b.funder_user_id
                                AND t.reward_key IN ('quest_escrow:' || b.id, 'quest_escrow_backfill:' || b.id))) AS deja_adosse
  FROM quest_funding_contributions fc
  WHERE fc.currency = 'ctg' AND fc.refunded_at IS NULL AND fc.amount > 0
    AND NOT EXISTS (SELECT 1 FROM ctg_transactions t WHERE t.user_id = fc.funder_user_id
                      AND t.reward_key IN ('quest_escrow:' || fc.id, 'quest_escrow_backfill:' || fc.id))
), s AS (
  SELECT quest_id, sum(amount) AS su, max(deja_adosse) AS deja_adosse FROM u GROUP BY quest_id
), d AS (
  SELECT u.quest_id, u.id AS financement, u.funder_user_id, u.created_at, u.amount,
    CASE WHEN s.su > 0 THEN round(floor(u.amount * least(greatest(q.ctg_escrow - s.deja_adosse, 0), s.su) / s.su * 100) / 100, 2) ELSE 0 END AS part,
    coalesce(w.balance, 0) AS solde
  FROM u JOIN s ON s.quest_id = u.quest_id JOIN quests q ON q.id = u.quest_id
  LEFT JOIN ctg_wallets w ON w.user_id = u.funder_user_id
)
SELECT q.title AS quete, p.name AS financeur, d.created_at::date AS finance_le, d.amount AS ctg_finances,
  d.part AS part_du_sequestre, d.solde AS solde_actuel, least(d.part, d.solde) AS sera_debite,
  d.part - least(d.part, d.solde) AS manque, q.ctg_escrow AS sequestre_avant,
  least(q.ctg_escrow, s.deja_adosse + sum(least(d.part, d.solde)) OVER (PARTITION BY d.quest_id)) AS sequestre_apres
FROM d JOIN quests q ON q.id = d.quest_id JOIN s ON s.quest_id = d.quest_id
LEFT JOIN profiles p ON p.user_id = d.funder_user_id
UNION ALL
-- Séquestres $CTG sans aucun financement : remis à zéro.
SELECT q.title, NULL, NULL, 0, 0, 0, 0, 0, q.ctg_escrow, 0
FROM quests q
WHERE q.ctg_escrow > 0 AND NOT EXISTS (SELECT 1 FROM quest_funding_contributions fc
                                       WHERE fc.quest_id = q.id AND fc.currency = 'ctg' AND fc.refunded_at IS NULL)
ORDER BY 1, 3;

-- 5. Aperçu de la remise des Coins que la migration fera à la fusion (décision de PA : remettre dans le
--    séquestre les Coins débités du financeur, sortis du séquestre et versés à personne). Par quête :
--    ce que l'ancien écran a fait sortir (journal), ce qu'il a réellement versé (coin_transactions), les
--    compensations inscrites (toujours 0 : la ligne était refusée ; elles ne versent d'ailleurs aucun
--    Coin), ce que les financeurs ont été débités, et le séquestre avant et après. « sera_remis » est
--    plafonné pour que le séquestre ne dépasse jamais les Coins débités moins ceux déjà versés : une
--    quête dont le séquestre ne vient d'aucun débit inscrit (ancien budget) ne reçoit rien.
--    Valable avant la fusion seulement (après, la table quest_escrow_restorations dit ce qui a été fait).
WITH a AS (
  SELECT target_id::text AS quest_id, count(*) AS n,
    sum(coalesce(nullif(metadata->>'total_coins', '')::numeric, 0)) AS perdu
  FROM activity_log
  WHERE action_type = 'quest_distribution' AND coalesce(nullif(metadata->>'total_coins', '')::numeric, 0) > 0
  GROUP BY 1
), c AS (
  SELECT quest_id::text AS quest_id,
    coalesce(sum(amount) FILTER (WHERE type = 'QUEST_DISTRIBUTION' AND amount > 0), 0) AS verse,
    coalesce(-sum(amount) FILTER (WHERE type = 'QUEST_BUDGET_ALLOCATED' AND amount < 0), 0) AS debite
  FROM coin_transactions WHERE quest_id IS NOT NULL GROUP BY 1
), k AS (
  SELECT quest_id::text AS quest_id, count(*) AS n, sum(amount_coins) AS coins
  FROM contribution_compensations WHERE quest_id IS NOT NULL GROUP BY 1
), r AS (
  SELECT q.title, q.id, a.n, a.perdu, coalesce(c.verse, 0) AS verse, coalesce(k.n, 0) AS compensations,
    coalesce(k.coins, 0) AS coins_compenses, coalesce(c.debite, 0) AS debite, q.coins_escrow, q.coins_escrow_status
  FROM a JOIN quests q ON q.id::text = a.quest_id
  LEFT JOIN c ON c.quest_id = a.quest_id
  LEFT JOIN k ON k.quest_id = a.quest_id
)
SELECT title AS quete, id AS quete_id, n AS distributions, perdu AS coins_sortis_du_sequestre,
  verse AS coins_verses, compensations AS compensations_inscrites, coins_compenses,
  greatest(perdu - verse, 0) AS jamais_verses, debite AS coins_debites_des_financeurs,
  coins_escrow AS sequestre_avant, coins_escrow_status AS etat_avant,
  least(greatest(perdu - verse, 0), greatest(debite - verse - coins_escrow, 0)) AS sera_remis,
  coins_escrow + least(greatest(perdu - verse, 0), greatest(debite - verse - coins_escrow, 0)) AS sequestre_apres
FROM r
ORDER BY title;
