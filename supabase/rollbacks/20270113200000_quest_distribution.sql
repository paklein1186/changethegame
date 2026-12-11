-- Annule 20270113200000_quest_distribution.sql : retire les fonctions de mise en séquestre et de
-- distribution et le garde du séquestre, remet notify_quest_distribution du lot 4 et les anciennes
-- contraintes. À n'utiliser qu'avec le retour en arrière du code client (l'ancien écran écrit le
-- séquestre directement).
-- Les distributions, mises en séquestre, transactions, débits du rattrapage $CTG et Coins remis dans
-- les séquestres restent : ce sont des mouvements réels. La table quest_escrow_restorations reste aussi,
-- exprès : elle dit quelles quêtes ont déjà reçu leurs Coins, pour qu'une réapplication ne les remette
-- pas une seconde fois. Les contraintes remises sont NOT VALID pour ne pas refuser ces lignes ; seules les nouvelles
-- écritures retrouvent l'ancienne règle. La colonne ctg_transactions.reward_key reste (elle existait
-- déjà en production).

DROP FUNCTION IF EXISTS public.restore_quest_coins_escrow();
DROP FUNCTION IF EXISTS public.backfill_quest_ctg_escrow();
DROP FUNCTION IF EXISTS public.distribute_quest_escrow(uuid, text, text, jsonb, uuid);
DROP FUNCTION IF EXISTS public.fund_quest_escrow(uuid, text, numeric, uuid);
DROP FUNCTION IF EXISTS public.quest_escrow_amount(jsonb);
DROP FUNCTION IF EXISTS public.quest_distribution_recipient_ok(uuid, uuid);
DROP TRIGGER IF EXISTS trg_guard_quest_escrow ON public.quests;
DROP FUNCTION IF EXISTS public.guard_quest_escrow();

DROP INDEX IF EXISTS public.quest_funding_contributions_request_unique;
ALTER TABLE public.quest_funding_contributions DROP COLUMN IF EXISTS request_id;
DROP INDEX IF EXISTS public.quest_distributions_request_unique;
ALTER TABLE public.quest_distributions DROP COLUMN IF EXISTS request_id;

ALTER TABLE public.quest_distributions DROP CONSTRAINT IF EXISTS quest_distributions_currency_check;
ALTER TABLE public.quest_distributions ADD CONSTRAINT quest_distributions_currency_check
  CHECK (currency IN ('coins', 'ctg')) NOT VALID;

DO $$
DECLARE
  v_def text;
  v_types text[];
BEGIN
  SELECT pg_get_constraintdef(oid) INTO v_def FROM pg_constraint
  WHERE conrelid = 'public.ctg_transactions'::regclass AND conname = 'ctg_transactions_type_check';
  IF v_def IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT t ORDER BY t) INTO v_types FROM (
    SELECT m[1] AS t FROM regexp_matches(v_def, '''([A-Za-z0-9_]+)''', 'g') m
    UNION SELECT trim(both '"' from unnest(string_to_array(substring(v_def from '\{([^}]*)\}'), ',')))
  ) x
  WHERE t NOT IN ('QUEST_DISTRIBUTION', 'QUEST_BUDGET_ALLOCATED');
  IF coalesce(array_length(v_types, 1), 0) < 3 THEN
    RAISE EXCEPTION 'ctg_transactions_type_check illisible : %', v_def;
  END IF;
  ALTER TABLE public.ctg_transactions DROP CONSTRAINT ctg_transactions_type_check;
  EXECUTE format('ALTER TABLE public.ctg_transactions ADD CONSTRAINT ctg_transactions_type_check CHECK (type = ANY (ARRAY[%s])) NOT VALID',
    (SELECT string_agg(quote_literal(t) || '::text', ', ') FROM unnest(v_types) t));
END $$;

-- notify_quest_distribution telle que le lot 4 (20270113170000_notify_economy.sql) l'a écrite.
CREATE OR REPLACE FUNCTION public.notify_quest_distribution(p_distribution_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  d record;
  v_quest text;
  v_coins numeric;
  v_ctg numeric;
  v_n int := 0;
  r record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT * INTO d FROM quest_distributions WHERE id = p_distribution_id;
  IF NOT FOUND OR NOT coalesce(public.notification_entity_admin('QUEST', d.quest_id, v_caller), false) THEN
    RAISE EXCEPTION 'Not allowed to announce this distribution' USING ERRCODE = '42501';
  END IF;
  IF d.distributed_at < now() - interval '15 minutes' THEN
    RAISE EXCEPTION 'Distribution too old to announce' USING ERRCODE = '22023';
  END IF;
  v_quest := public.notification_entity_label('QUEST', d.quest_id);
  FOR r IN
    SELECT DISTINCT public.notification_uuid(x->>'user_id') AS user_id
    FROM jsonb_array_elements(coalesce(d.recipient_snapshot->'recipients', '[]'::jsonb)) x
  LOOP
    CONTINUE WHEN r.user_id IS NULL OR EXISTS (SELECT 1 FROM notifications WHERE user_id = r.user_id
      AND type = 'quest_distribution' AND data->>'sourceId' = d.id::text);
    SELECT coalesce(sum(amount), 0) INTO v_coins FROM coin_transactions
      WHERE user_id = r.user_id AND source = 'quest_distribution:' || d.id AND amount > 0;
    SELECT coalesce(sum(amount), 0) INTO v_ctg FROM ctg_transactions
      WHERE user_id = r.user_id AND type = 'QUEST_DISTRIBUTION' AND related_entity_id = d.quest_id::text AND amount > 0
        AND created_at BETWEEN d.distributed_at - interval '1 minute' AND d.distributed_at + interval '15 minutes';
    CONTINUE WHEN v_coins <= 0 AND v_ctg <= 0;
    IF public.notification_write(v_caller, r.user_id, 'quest_distribution', 'questDistribution',
         jsonb_build_object('amount', public.notification_amount(v_coins, v_ctg), 'quest', v_quest),
         'QUEST', d.quest_id::text, '/quests/' || d.quest_id, jsonb_build_object('sourceId', d.id)) THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('inserted', v_n);
END $$;
