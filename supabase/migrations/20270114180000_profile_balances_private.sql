-- Soldes des profils : lisibles par la personne seule (audit du 14/11, suite de S4).
--
-- Jusqu'ici n'importe quel visiteur, même sans compte, lisait les crédits, Coins, $CTG et biopoints
-- de tous les profils (colonne par colonne, la politique de lecture des profils ouvre toutes les lignes).
-- Ces colonnes ne sont plus lisibles par les comptes ni les visiteurs ; on les lit par :
--   my_profile_balances()        ses propres soldes ;
--   admin_profile_balances(n)    les plus gros soldes de crédits et le nombre de détenteurs (admins) ;
--   ctg_leaderboard(n)           le classement public des $CTG, comme l'écran le montrait déjà ;
--   guild_members_ctg_total(id)  le total des $CTG des membres d'une guilde (comptes connectés).
-- L'XP, les parts et le poids de gouvernance restent publics (réputation et transparence coopérative).
-- La vue economy_stats, qui ne donne que des totaux, lit désormais avec les droits de son propriétaire.

CREATE OR REPLACE FUNCTION public.my_profile_balances()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'credits_balance', coalesce(p.credits_balance, 0),
    'coins_balance', coalesce(p.coins_balance, 0),
    'ctg_balance', coalesce(p.ctg_balance, 0),
    'biopoints_balance', coalesce(p.biopoints_balance, 0)
  )
  FROM profiles p
  WHERE p.user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.admin_profile_balances(p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role IN ('admin', 'superadmin')
  ) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'holders', (SELECT count(*) FROM profiles WHERE credits_balance > 0),
    'rows', coalesce((
      SELECT jsonb_agg(r ORDER BY r.credits_balance DESC NULLS LAST)
      FROM (
        SELECT user_id, name, avatar_url, credits_balance
        FROM profiles
        ORDER BY credits_balance DESC NULLS LAST
        LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)
      ) r
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ctg_leaderboard(p_limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(r ORDER BY r.ctg_balance DESC), '[]'::jsonb)
  FROM (
    SELECT user_id, name, avatar_url, headline, ctg_balance
    FROM profiles
    WHERE ctg_balance > 0
    ORDER BY ctg_balance DESC
    LIMIT least(greatest(coalesce(p_limit, 20), 1), 100)
  ) r;
$$;

CREATE OR REPLACE FUNCTION public.guild_members_ctg_total(p_guild_id uuid)
RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN auth.uid() IS NULL THEN NULL ELSE (
    SELECT coalesce(sum(p.ctg_balance), 0)::numeric
    FROM profiles p
    WHERE p.user_id IN (SELECT gm.user_id FROM guild_members gm WHERE gm.guild_id = p_guild_id)
  ) END;
$$;

REVOKE ALL ON FUNCTION public.my_profile_balances() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_profile_balances(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guild_members_ctg_total(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ctg_leaderboard(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_profile_balances() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_profile_balances(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guild_members_ctg_total(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ctg_leaderboard(integer) TO anon, authenticated, service_role;

-- Totaux de l'économie : la vue lisait les soldes avec les droits du lecteur.
DO $$
BEGIN
  IF to_regclass('public.economy_stats') IS NOT NULL THEN
    EXECUTE 'ALTER VIEW public.economy_stats SET (security_invoker = false)';
  END IF;
END $$;

-- Les colonnes elles-mêmes.
DO $$
DECLARE c text;
BEGIN
  FOREACH c IN ARRAY ARRAY['credits_balance', 'coins_balance', 'ctg_balance', 'biopoints_balance',
                           'lifetime_credits_earned', 'lifetime_credits_spent', 'lifetime_credits_faded'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = c) THEN
      EXECUTE format('REVOKE SELECT (%I) ON public.profiles FROM PUBLIC, anon, authenticated', c);
    END IF;
  END LOOP;
END $$;
