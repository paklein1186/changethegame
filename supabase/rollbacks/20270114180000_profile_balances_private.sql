-- Annule 20270114180000_profile_balances_private.sql. ATTENTION : rend les soldes de tous lisibles par tous,
-- visiteurs compris. À n'utiliser qu'avec le retour du code client d'avant (lecture directe des colonnes).
GRANT SELECT (credits_balance, coins_balance, ctg_balance, biopoints_balance,
              lifetime_credits_earned, lifetime_credits_spent, lifetime_credits_faded)
  ON public.profiles TO anon, authenticated;
ALTER VIEW public.economy_stats SET (security_invoker = true);
DROP FUNCTION IF EXISTS public.my_profile_balances();
DROP FUNCTION IF EXISTS public.admin_profile_balances(integer);
DROP FUNCTION IF EXISTS public.ctg_leaderboard(integer);
DROP FUNCTION IF EXISTS public.guild_members_ctg_total(uuid);
