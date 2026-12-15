-- Annule 20270119300000_reward_journals_server_only.sql. ATTENTION : rend aux comptes l'écriture directe des
-- journaux de gains, des portefeuilles de guilde et du partage des quêtes (faux gains possibles).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['credit_transactions', 'xp_events', 'ctg_transactions', 'guild_wallets',
                           'territory_token_flows', 'quest_value_pie_log'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('GRANT INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    END IF;
  END LOOP;
END $$;
