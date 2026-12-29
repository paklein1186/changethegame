-- Retour en arrière de 20270119680000_contribution_logs_guard.sql : rend aux comptes les droits INSERT et UPDATE sur
-- toute la table (la personne qui contribue peut de nouveau se vérifier et changer sa valeur) et retire les fonctions.

SET LOCAL lock_timeout = '5s';

REVOKE INSERT ON public.contribution_logs FROM authenticated;
GRANT INSERT, UPDATE ON public.contribution_logs TO anon, authenticated;

DROP FUNCTION IF EXISTS public.verify_contribution(uuid);
DROP FUNCTION IF EXISTS public.apply_contribution_review(uuid);
DROP FUNCTION IF EXISTS public.submit_quest_contribution(jsonb);

NOTIFY pgrst, 'reload schema';
