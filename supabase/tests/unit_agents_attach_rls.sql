-- Rattacher un agent à un espace est réservé à ceux qui le gèrent (20270119470000).
-- À lancer dans une transaction annulée, avec deux comptes de test : un admin de guilde, un simple membre.
BEGIN;
SELECT policyname, cmd, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'unit_agents' AND cmd = 'INSERT';
-- Attendu : une seule règle d'ajout, « Unit managers attach agents ».
SELECT count(*) = 0 AS ancienne_regle_retiree
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'unit_agents' AND policyname = 'Authenticated users can insert unit agents';
ROLLBACK;
