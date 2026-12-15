-- Journaux de gains et portefeuilles écrits par la base et le serveur seulement (2026-12-15).
--
-- Les jalons (useMilestones.completeMilestone) et l'ancienne distribution du value pie (useValuePieActions)
-- écrivaient depuis le navigateur des gains de crédits et d'XP, des parts de guilde et de territoire et le
-- partage d'une quête. Les soldes n'en bougeaient plus (protect_profile_sensitive_fields), mais un compte pouvait
-- toujours inscrire lui-même ces lignes : faux gains dans son historique et dans les chiffres de l'économie
-- (economy_stats additionne credit_transactions), Coins d'une guilde réécrits par ses admins (guild_wallets),
-- partage de quête inventé (quest_value_pie_log). Ce code est retiré, et ces tables ne s'écrivent plus que par les
-- fonctions de la base (SECURITY DEFINER), les déclencheurs et le serveur (clé de service). La lecture ne change pas.
--
-- Garde : si une fonction exécutée avec les droits de l'appelant (SECURITY INVOKER, déclencheurs compris) écrit
-- l'une de ces tables, la migration s'arrête sans rien changer et la nomme, car retirer le droit la casserait.

DO $$
DECLARE
  v_tables text[] := ARRAY['credit_transactions', 'xp_events', 'ctg_transactions', 'guild_wallets',
                           'territory_token_flows', 'quest_value_pie_log'];
  v_found text;
BEGIN
  SELECT string_agg(DISTINCT p.proname || ' → ' || t, ', ')
  INTO v_found
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace AND n.nspname = 'public'
  CROSS JOIN unnest(v_tables) AS t
  WHERE NOT p.prosecdef
    AND p.prosrc ~* ('(insert\s+into|update|delete\s+from)\s+(public\.)?' || t || '\M');
  IF v_found IS NOT NULL THEN
    RAISE EXCEPTION 'Fonctions SECURITY INVOKER qui écrivent un journal de gains : %', v_found
      USING HINT = 'Les passer en SECURITY DEFINER (avec contrôle de l''appelant) avant cette migration.';
  END IF;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['credit_transactions', 'xp_events', 'ctg_transactions', 'guild_wallets',
                           'territory_token_flows', 'quest_value_pie_log'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.%I FROM PUBLIC, anon, authenticated', t);
    END IF;
  END LOOP;
END $$;
