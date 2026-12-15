-- Retour arrière de 20270119280000 : pay_agent et la règle d'engagement retirées, process_agent_payment rendue aux
-- comptes, spend_user_coins remise comme dans 20270119140000. deep_price reste (colonne attendue par l'écran).
DROP FUNCTION IF EXISTS public.pay_agent(uuid, text, uuid, boolean);
DROP POLICY IF EXISTS "agent_hires_insert_free_only" ON public.agent_hires;
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname = 'process_agent_payment'
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.sig);
  END LOOP;
END $$;
-- Les fonctions de la base sont désormais le seul chemin vers coins_balance : celle-ci, exécutable par tout
-- compte connecté, aurait crédité qui lui passait un montant négatif. Reprise de 20260319113104 à l'identique
-- (y compris la recherche par profiles.id, voir le rapport de la PR), plus le refus d'un montant nul ou négatif.
CREATE OR REPLACE FUNCTION public.spend_user_coins(
  _amount integer,
  _type text,
  _source text DEFAULT NULL,
  _related_entity_type text DEFAULT NULL,
  _related_entity_id text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _user_id uuid;
  _balance numeric;
BEGIN
  _user_id := auth.uid();
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF _amount IS NULL OR _amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be positive' USING ERRCODE = '22023';
  END IF;

  SELECT coins_balance INTO _balance FROM public.profiles WHERE id = _user_id;
  IF _balance IS NULL OR _balance < _amount THEN
    RAISE EXCEPTION 'Insufficient coins balance';
  END IF;

  UPDATE public.profiles SET coins_balance = coins_balance - _amount WHERE id = _user_id;

  INSERT INTO public.coin_transactions (user_id, amount, type, source, related_entity_type, related_entity_id)
  VALUES (_user_id, -_amount, _type, _source, _related_entity_type, _related_entity_id);
END;
$$;

-- Règles d'écriture des journaux de facturation, comme dans 20260226191627.
CREATE POLICY "insert_usage" ON public.agent_usage_records FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "insert_revenue" ON public.revenue_share_records FOR INSERT TO authenticated WITH CHECK (true);
