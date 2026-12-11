-- Distribution du séquestre d'une quête : une seule fonction de base, dans une seule transaction.
--
-- Avant, l'écran Work → Distribution faisait tout depuis le navigateur, sans transaction ni contrôle
-- d'erreur : la ligne quest_distributions était refusée (aucune règle d'insertion), les transactions au
-- nom d'autrui aussi (user_id = auth.uid()), le solde d'autrui ne s'écrivait pas, la compensation
-- pointait vers une contribution inexistante… mais le séquestre de la quête, lui, était bien diminué.
-- Les bénéficiaires n'étaient donc pas crédités, sauf le responsable qui se distribuait à lui-même.
--
-- Le séquestre lui-même n'était qu'un nombre : tout responsable pouvait l'écrire directement (règle
-- « Quest admins can update quests »), et la mise en séquestre de $CTG ne débitait aucun portefeuille.
-- Une distribution qui crédite vraiment aurait transformé ce nombre en argent. Désormais :
--   - fund_quest_escrow(quête, monnaie, montant, demande) : un responsable met en séquestre depuis son
--     propre portefeuille (Coins : profiles.coins_balance ; $CTG : ctg_wallets), débit conditionnel au
--     solde, transaction et ligne quest_funding_contributions écrites dans la même transaction ;
--   - distribute_quest_escrow(quête, mode, monnaie, bénéficiaires, demande) : un responsable distribue au
--     plus le séquestre lu en base (ligne verrouillée), à des membres de la quête ; chaque bénéficiaire
--     est crédité (Coins : profiles.coins_balance ; $CTG : ctg_wallets, que trg_sync_ctg_balance recopie
--     dans profiles.ctg_balance) avec sa transaction, puis quest_distributions et activity_log sont
--     écrits et le séquestre diminué. Ce n'est pas une émission de $CTG : c'est un transfert de jetons
--     déjà débités d'un portefeuille au moment de la mise en séquestre ;
--   - les deux sont idempotentes : la même demande (p_request_id, tiré une fois par l'écran) rend le
--     résultat déjà écrit au lieu de débiter ou de créditer une seconde fois ;
--   - guard_quest_escrow refuse toute autre écriture du séquestre par un compte connecté.
--   - backfill_quest_ctg_escrow (lancée une fois à la fin) débite les financeurs des $CTG que l'ancien
--     écran avait mis en séquestre sans débit, et ramène chaque séquestre à ce qui est adossé
--     (décision de PA du 2026-12-11).
--   - restore_quest_coins_escrow (lancée une fois à la fin) remet dans le séquestre les Coins que l'ancien
--     écran en avait fait sortir sans les verser à personne (décision de PA du 2026-12-11).
-- contribution_compensations n'est pas écrite : personne ne la lit, et la ligne de l'écran était
-- toujours refusée (contribution_id doit désigner une contribution, pas une quête). La distribution et
-- ses transactions sont la trace.
-- Bénéficiaires admis (décision de PA du 2026-12-11, responsable compris s'il se distribue à lui-même) : membre du registre au niveau contributeur ou plus
-- (contributeur, équipe, responsable), ou personne ayant une contribution vérifiée dans la quête, ou
-- présente dans la part de valeur figée (pie_snapshot) ; c'est la liste que l'écran propose.

-- 1. Colonnes et contraintes.
ALTER TABLE public.quest_distributions ADD COLUMN IF NOT EXISTS request_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS quest_distributions_request_unique
  ON public.quest_distributions (quest_id, request_id) WHERE request_id IS NOT NULL;
ALTER TABLE public.quest_funding_contributions ADD COLUMN IF NOT EXISTS request_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS quest_funding_contributions_request_unique
  ON public.quest_funding_contributions (quest_id, funder_user_id, request_id) WHERE request_id IS NOT NULL;
-- Déjà présente en production (drizzle 0072) ; sans effet là-bas.
ALTER TABLE public.ctg_transactions ADD COLUMN IF NOT EXISTS reward_key text;

-- Une distribution peut porter sur les deux monnaies à la fois (l'écran le proposait, la contrainte le refusait).
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'public.quest_distributions'::regclass AND contype = 'c'
             AND pg_get_constraintdef(oid) LIKE '%currency%'
  LOOP
    EXECUTE format('ALTER TABLE public.quest_distributions DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE public.quest_distributions ADD CONSTRAINT quest_distributions_currency_check
  CHECK (currency IN ('coins', 'ctg', 'both'));

-- Les types de transaction $CTG de la distribution et de la mise en séquestre (lus par notify_quest_distribution).
-- La liste de production est reprise telle quelle, on n'y ajoute que ces deux types.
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
    UNION SELECT unnest(ARRAY['QUEST_DISTRIBUTION', 'QUEST_BUDGET_ALLOCATED'])
  ) x;
  IF coalesce(array_length(v_types, 1), 0) < 3 THEN
    RAISE EXCEPTION 'ctg_transactions_type_check illisible : %', v_def;
  END IF;
  ALTER TABLE public.ctg_transactions DROP CONSTRAINT ctg_transactions_type_check;
  EXECUTE format('ALTER TABLE public.ctg_transactions ADD CONSTRAINT ctg_transactions_type_check CHECK (type = ANY (ARRAY[%s]))',
    (SELECT string_agg(quote_literal(t) || '::text', ', ') FROM unnest(v_types) t));
END $$;

-- 2. Le séquestre ne s'écrit que par les deux fonctions ci-dessous (ou le serveur, sans compte connecté).
CREATE OR REPLACE FUNCTION public.guard_quest_escrow()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR coalesce(current_setting('ctg.quest_escrow_rpc', true), '') = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF coalesce(NEW.coins_escrow, 0) <> 0 OR coalesce(NEW.ctg_escrow, 0) <> 0 THEN
      RAISE EXCEPTION 'quest_escrow.direct_write' USING ERRCODE = '42501',
        DETAIL = 'Le séquestre d''une quête se remplit par fund_quest_escrow, après sa création';
    END IF;
    NEW.coins_escrow_status := 'idle';
    NEW.ctg_escrow_status := 'idle';
  ELSIF (NEW.coins_escrow, NEW.ctg_escrow, NEW.coins_escrow_status, NEW.ctg_escrow_status)
        IS DISTINCT FROM (OLD.coins_escrow, OLD.ctg_escrow, OLD.coins_escrow_status, OLD.ctg_escrow_status) THEN
    RAISE EXCEPTION 'quest_escrow.direct_write' USING ERRCODE = '42501',
      DETAIL = 'Le séquestre d''une quête change par fund_quest_escrow ou distribute_quest_escrow';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_guard_quest_escrow ON public.quests;
CREATE TRIGGER trg_guard_quest_escrow
  BEFORE INSERT OR UPDATE OF coins_escrow, ctg_escrow, coins_escrow_status, ctg_escrow_status ON public.quests
  FOR EACH ROW EXECUTE FUNCTION public.guard_quest_escrow();

-- 3. Qui peut recevoir une distribution (décision de PA du 2026-12-11, voir l'en-tête).
CREATE OR REPLACE FUNCTION public.quest_distribution_recipient_ok(p_quest_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_user_id IS NOT NULL AND (
    public.quest_register_level(p_quest_id, p_user_id) >= 3
    OR EXISTS (SELECT 1 FROM contribution_logs c
               WHERE c.quest_id = p_quest_id AND c.user_id = p_user_id AND c.status = 'verified')
    OR EXISTS (SELECT 1 FROM quests q
               CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(q.pie_snapshot->'contributors') = 'array'
                                                            THEN q.pie_snapshot->'contributors' ELSE '[]'::jsonb END) x
               WHERE q.id = p_quest_id AND q.pie_frozen_at IS NOT NULL AND x->>'user_id' = p_user_id::text)
  )
$$;

-- Un montant de l'écran : nombre positif ou nul, au centime ; NULL s'il est invalide.
CREATE OR REPLACE FUNCTION public.quest_escrow_amount(p jsonb)
RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p IS NULL OR jsonb_typeof(p) = 'null' THEN 0
    WHEN jsonb_typeof(p) = 'number' AND (p::text)::numeric >= 0 AND (p::text)::numeric < 1e9
         AND (p::text)::numeric = round((p::text)::numeric, 2) THEN (p::text)::numeric
    ELSE NULL END
$$;

-- 4. Mise en séquestre depuis son propre portefeuille.
CREATE OR REPLACE FUNCTION public.fund_quest_escrow(p_quest_id uuid, p_currency text, p_amount numeric, p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_existing uuid;
  v_fid uuid := gen_random_uuid();
  v_balance numeric;
  v_escrow numeric;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'quest_escrow.sign_in' USING ERRCODE = '42501'; END IF;
  IF p_request_id IS NULL OR p_currency IS NULL OR p_currency NOT IN ('coins', 'ctg') THEN
    RAISE EXCEPTION 'quest_escrow.invalid_request' USING ERRCODE = '22023';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount >= 1e9 OR p_amount <> round(p_amount, 2) THEN
    RAISE EXCEPTION 'quest_escrow.invalid_amount' USING ERRCODE = '22023';
  END IF;
  IF NOT public.is_quest_admin(p_quest_id, v_caller) OR NOT public.quest_accepts_writes(p_quest_id, v_caller) THEN
    RAISE EXCEPTION 'quest_escrow.not_lead' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM quests WHERE id = p_quest_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'quest_escrow.not_lead' USING ERRCODE = '42501'; END IF;

  SELECT id INTO v_existing FROM quest_funding_contributions
  WHERE quest_id = p_quest_id AND funder_user_id = v_caller AND request_id = p_request_id;
  IF FOUND THEN
    RETURN jsonb_build_object('funding_id', v_existing, 'already_done', true);
  END IF;

  IF p_currency = 'coins' THEN
    UPDATE profiles SET coins_balance = coins_balance - p_amount
    WHERE user_id = v_caller AND coins_balance >= p_amount
    RETURNING coins_balance INTO v_balance;
    IF NOT FOUND THEN RAISE EXCEPTION 'quest_escrow.balance_insufficient' USING ERRCODE = '22023'; END IF;
    INSERT INTO coin_transactions (user_id, amount, type, quest_id, source)
    VALUES (v_caller, -p_amount, 'QUEST_BUDGET_ALLOCATED', p_quest_id, 'quest_escrow:' || v_fid);
  ELSE
    UPDATE ctg_wallets SET balance = balance - p_amount, lifetime_spent = lifetime_spent + p_amount, updated_at = now()
    WHERE user_id = v_caller AND balance >= p_amount
    RETURNING balance INTO v_balance;
    IF NOT FOUND THEN RAISE EXCEPTION 'quest_escrow.balance_insufficient' USING ERRCODE = '22023'; END IF;
    INSERT INTO ctg_transactions (user_id, amount, balance_after, type, related_entity_type, related_entity_id, note, reward_key)
    VALUES (v_caller, -p_amount, v_balance, 'QUEST_BUDGET_ALLOCATED', 'quest', p_quest_id::text,
            'Mise en séquestre de la quête', 'quest_escrow:' || v_fid);
  END IF;

  INSERT INTO quest_funding_contributions (id, quest_id, funder_user_id, currency, amount, note, request_id)
  VALUES (v_fid, p_quest_id, v_caller, p_currency, p_amount, 'Mise en séquestre', p_request_id);

  PERFORM set_config('ctg.quest_escrow_rpc', 'on', true);
  IF p_currency = 'coins' THEN
    UPDATE quests SET coins_escrow = coins_escrow + p_amount, coins_budget = coins_budget + p_amount,
      coins_escrow_status = 'active'
    WHERE id = p_quest_id RETURNING coins_escrow INTO v_escrow;
  ELSE
    UPDATE quests SET ctg_escrow = ctg_escrow + p_amount, ctg_budget = ctg_budget + p_amount,
      ctg_escrow_status = 'active', ctg_escrow_frozen_at = now()
    WHERE id = p_quest_id RETURNING ctg_escrow INTO v_escrow;
  END IF;
  PERFORM set_config('ctg.quest_escrow_rpc', '', true);

  RETURN jsonb_build_object('funding_id', v_fid, 'escrow', v_escrow, 'balance', v_balance, 'already_done', false);
END $$;

-- 5. Distribution du séquestre.
CREATE OR REPLACE FUNCTION public.distribute_quest_escrow(
  p_quest_id uuid, p_mode text, p_currency text, p_recipients jsonb, p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  q record;
  v_existing uuid;
  v_dist uuid := gen_random_uuid();
  v_rows jsonb := '[]'::jsonb;
  v_seen uuid[] := '{}';
  v_total_coins numeric := 0;
  v_total_ctg numeric := 0;
  v_currency text;
  v_balance numeric;
  e jsonb;
  r jsonb;
  v_user uuid;
  v_coins numeric;
  v_ctg numeric;
  v_name text;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'quest_escrow.sign_in' USING ERRCODE = '42501'; END IF;
  IF p_request_id IS NULL OR p_mode IS NULL OR p_mode NOT IN ('manual', 'equal', 'ocu_pie')
     OR p_currency IS NULL OR p_currency NOT IN ('coins', 'ctg', 'both') THEN
    RAISE EXCEPTION 'quest_escrow.invalid_request' USING ERRCODE = '22023';
  END IF;
  IF NOT public.is_quest_admin(p_quest_id, v_caller) OR NOT public.quest_accepts_writes(p_quest_id, v_caller) THEN
    RAISE EXCEPTION 'quest_escrow.not_lead' USING ERRCODE = '42501';
  END IF;
  -- Le séquestre est lu ici, ligne verrouillée : jamais celui que l'écran affiche.
  SELECT id, title, coins_escrow, ctg_escrow INTO q FROM quests WHERE id = p_quest_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'quest_escrow.not_lead' USING ERRCODE = '42501'; END IF;

  -- Même demande (double clic, rappel) : on rend la distribution déjà écrite, sans rien créditer.
  SELECT id INTO v_existing FROM quest_distributions WHERE quest_id = p_quest_id AND request_id = p_request_id;
  IF FOUND THEN
    RETURN jsonb_build_object('distribution_id', v_existing, 'already_done', true);
  END IF;

  IF p_recipients IS NULL OR jsonb_typeof(p_recipients) <> 'array'
     OR jsonb_array_length(p_recipients) = 0 OR jsonb_array_length(p_recipients) > 500 THEN
    RAISE EXCEPTION 'quest_escrow.invalid_recipients' USING ERRCODE = '22023';
  END IF;

  -- Tout est vérifié avant la première écriture.
  FOR e IN SELECT value FROM jsonb_array_elements(p_recipients) LOOP
    IF jsonb_typeof(e) <> 'object'
       OR coalesce(e->>'user_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'quest_escrow.invalid_recipients' USING ERRCODE = '22023';
    END IF;
    v_user := (e->>'user_id')::uuid;
    v_coins := public.quest_escrow_amount(e->'coins');
    v_ctg := public.quest_escrow_amount(e->'ctg');
    IF v_coins IS NULL OR v_ctg IS NULL
       OR (v_coins > 0 AND p_currency = 'ctg') OR (v_ctg > 0 AND p_currency = 'coins') THEN
      RAISE EXCEPTION 'quest_escrow.invalid_amount' USING ERRCODE = '22023';
    END IF;
    CONTINUE WHEN v_coins = 0 AND v_ctg = 0;
    IF v_user = ANY (v_seen) THEN
      RAISE EXCEPTION 'quest_escrow.duplicate_recipient' USING ERRCODE = '22023';
    END IF;
    v_seen := v_seen || v_user;
    SELECT name INTO v_name FROM profiles WHERE user_id = v_user;
    IF NOT FOUND OR NOT public.quest_distribution_recipient_ok(p_quest_id, v_user) THEN
      RAISE EXCEPTION 'quest_escrow.not_member' USING ERRCODE = '42501', DETAIL = v_user::text;
    END IF;
    v_total_coins := v_total_coins + v_coins;
    v_total_ctg := v_total_ctg + v_ctg;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('user_id', v_user, 'name', v_name,
      'amount_coins', v_coins, 'amount_ctg', v_ctg, 'basis', p_mode));
  END LOOP;

  IF v_total_coins = 0 AND v_total_ctg = 0 THEN
    RAISE EXCEPTION 'quest_escrow.invalid_amount' USING ERRCODE = '22023';
  END IF;
  IF v_total_coins > q.coins_escrow OR v_total_ctg > q.ctg_escrow THEN
    RAISE EXCEPTION 'quest_escrow.escrow_insufficient' USING ERRCODE = '22023',
      DETAIL = format('Séquestre : %s Coins, %s $CTG', q.coins_escrow, q.ctg_escrow);
  END IF;
  v_currency := CASE WHEN v_total_coins > 0 AND v_total_ctg > 0 THEN 'both'
                     WHEN v_total_coins > 0 THEN 'coins' ELSE 'ctg' END;

  INSERT INTO quest_distributions (id, quest_id, currency, total_amount, distribution_mode, distributed_by,
                                   recipient_snapshot, request_id)
  VALUES (v_dist, p_quest_id, v_currency, v_total_coins + v_total_ctg, p_mode, v_caller,
          jsonb_build_object('recipients', v_rows), p_request_id);

  -- Chaque bénéficiaire : son portefeuille et sa transaction, sous la forme que notify_quest_distribution relit.
  FOR r IN SELECT value FROM jsonb_array_elements(v_rows) LOOP
    v_user := (r->>'user_id')::uuid;
    v_coins := (r->>'amount_coins')::numeric;
    v_ctg := (r->>'amount_ctg')::numeric;
    IF v_coins > 0 THEN
      UPDATE profiles SET coins_balance = coins_balance + v_coins WHERE user_id = v_user;
      INSERT INTO coin_transactions (user_id, amount, type, quest_id, source)
      VALUES (v_user, v_coins, 'QUEST_DISTRIBUTION', p_quest_id, 'quest_distribution:' || v_dist);
    END IF;
    IF v_ctg > 0 THEN
      INSERT INTO ctg_wallets (user_id, balance, lifetime_earned) VALUES (v_user, v_ctg, v_ctg)
      ON CONFLICT (user_id) DO UPDATE SET balance = ctg_wallets.balance + EXCLUDED.balance,
        lifetime_earned = ctg_wallets.lifetime_earned + EXCLUDED.lifetime_earned, updated_at = now()
      RETURNING balance INTO v_balance;
      INSERT INTO ctg_transactions (user_id, amount, balance_after, type, related_entity_type, related_entity_id,
                                    counterpart_user_id, note, reward_key)
      VALUES (v_user, v_ctg, v_balance, 'QUEST_DISTRIBUTION', 'quest', p_quest_id::text, v_caller,
              'Distribution de la quête', 'quest_distribution:' || v_dist);
    END IF;
  END LOOP;

  PERFORM set_config('ctg.quest_escrow_rpc', 'on', true);
  UPDATE quests SET
    coins_escrow = coins_escrow - v_total_coins,
    coins_escrow_status = CASE WHEN v_total_coins > 0 AND coins_escrow = v_total_coins THEN 'released' ELSE coins_escrow_status END,
    ctg_escrow = ctg_escrow - v_total_ctg,
    ctg_escrow_status = CASE WHEN v_total_ctg > 0 AND ctg_escrow = v_total_ctg THEN 'released' ELSE ctg_escrow_status END
  WHERE id = p_quest_id;
  PERFORM set_config('ctg.quest_escrow_rpc', '', true);

  INSERT INTO activity_log (actor_user_id, action_type, target_type, target_id, target_name, metadata)
  VALUES (v_caller, 'quest_distribution', 'quest', p_quest_id, q.title,
          jsonb_build_object('distribution_id', v_dist, 'mode', p_mode, 'total_coins', v_total_coins,
                             'total_ctg', v_total_ctg, 'recipients', jsonb_array_length(v_rows)));

  RETURN jsonb_build_object('distribution_id', v_dist, 'recipients', jsonb_array_length(v_rows),
    'coins', v_total_coins, 'ctg', v_total_ctg, 'already_done', false);
END $$;

-- 6. notify_quest_distribution (lot 4) : les $CTG d'une distribution se reconnaissent désormais à leur
-- clé (reward_key = 'quest_distribution:<id>'), plus seulement à la fenêtre de 15 minutes, pour que deux
-- distributions rapprochées de la même quête ne s'additionnent pas dans l'annonce. Le reste est inchangé.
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
        AND (reward_key = 'quest_distribution:' || d.id
             OR (reward_key IS NULL
                 AND created_at BETWEEN d.distributed_at - interval '1 minute' AND d.distributed_at + interval '15 minutes'));
    CONTINUE WHEN v_coins <= 0 AND v_ctg <= 0;
    IF public.notification_write(v_caller, r.user_id, 'quest_distribution', 'questDistribution',
         jsonb_build_object('amount', public.notification_amount(v_coins, v_ctg), 'quest', v_quest),
         'QUEST', d.quest_id::text, '/quests/' || d.quest_id, jsonb_build_object('sourceId', d.id)) THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('inserted', v_n);
END $$;

-- 7. Droits : les deux actions pour les comptes connectés seulement ; les aides restent internes.
REVOKE ALL ON FUNCTION public.guard_quest_escrow() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quest_distribution_recipient_ok(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quest_escrow_amount(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fund_quest_escrow(uuid, text, numeric, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.distribute_quest_escrow(uuid, text, text, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fund_quest_escrow(uuid, text, numeric, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.distribute_quest_escrow(uuid, text, text, jsonb, uuid) TO authenticated;

-- 8. Rattrapage des $CTG mis en séquestre sans débit (décision de PA du 2026-12-11 : débiter le financeur).
-- L'ancien écran remplissait ctg_escrow sans toucher au portefeuille. Pour chaque financement $CTG sans
-- débit inscrit, le financeur est débité de sa part de ce que le séquestre contient encore (au prorata
-- des financements non débités ; rien pour ce que l'ancien écran a déjà fait sortir du séquestre sans
-- créditer personne), dans la limite de son solde. Le séquestre est ramené à ce qui est réellement
-- débité : un séquestre sans financeur, ou dont le financeur n'a plus le solde, perd la part non adossée.
-- Chaque financement traité reçoit une transaction 'quest_escrow_backfill:<financement>' (montant 0 si
-- rien n'est débité), ce qui rend le rattrapage idempotent. Les Coins ne sont pas concernés : leur
-- mise en séquestre débitait déjà le solde.
CREATE OR REPLACE FUNCTION public.backfill_quest_ctg_escrow()
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q record;
  f record;
  v_su numeric;
  v_eu numeric;
  v_backed numeric;
  v_share numeric;
  v_debit numeric;
  v_balance numeric;
  v_total numeric;
  v_new numeric;
  v_quests int := 0;
  v_debited numeric := 0;
  v_removed numeric := 0;
BEGIN
  FOR q IN
    SELECT qq.id, qq.ctg_escrow FROM quests qq
    WHERE qq.ctg_escrow > 0 OR EXISTS (
      SELECT 1 FROM quest_funding_contributions fc
      WHERE fc.quest_id = qq.id AND fc.currency = 'ctg' AND fc.refunded_at IS NULL AND fc.amount > 0
        AND NOT EXISTS (SELECT 1 FROM ctg_transactions t WHERE t.user_id = fc.funder_user_id
                          AND t.reward_key IN ('quest_escrow:' || fc.id, 'quest_escrow_backfill:' || fc.id)))
    ORDER BY qq.id
    FOR UPDATE
  LOOP
    -- Financements déjà débités (nouvelle fonction ou rattrapage précédent) : leur part reste adossée.
    SELECT coalesce(sum(fc.amount), 0) INTO v_backed FROM quest_funding_contributions fc
    WHERE fc.quest_id = q.id AND fc.currency = 'ctg' AND fc.refunded_at IS NULL
      AND EXISTS (SELECT 1 FROM ctg_transactions t WHERE t.user_id = fc.funder_user_id
                    AND t.reward_key IN ('quest_escrow:' || fc.id, 'quest_escrow_backfill:' || fc.id));
    SELECT coalesce(sum(fc.amount), 0) INTO v_su FROM quest_funding_contributions fc
    WHERE fc.quest_id = q.id AND fc.currency = 'ctg' AND fc.refunded_at IS NULL AND fc.amount > 0
      AND NOT EXISTS (SELECT 1 FROM ctg_transactions t WHERE t.user_id = fc.funder_user_id
                        AND t.reward_key IN ('quest_escrow:' || fc.id, 'quest_escrow_backfill:' || fc.id));
    v_eu := least(greatest(q.ctg_escrow - v_backed, 0), v_su);
    v_total := 0;
    FOR f IN
      SELECT fc.id, fc.funder_user_id, fc.amount, fc.created_at FROM quest_funding_contributions fc
      WHERE fc.quest_id = q.id AND fc.currency = 'ctg' AND fc.refunded_at IS NULL AND fc.amount > 0
        AND NOT EXISTS (SELECT 1 FROM ctg_transactions t WHERE t.user_id = fc.funder_user_id
                          AND t.reward_key IN ('quest_escrow:' || fc.id, 'quest_escrow_backfill:' || fc.id))
      ORDER BY fc.created_at, fc.id
    LOOP
      v_share := CASE WHEN v_su > 0 THEN floor(f.amount * v_eu / v_su * 100) / 100 ELSE 0 END;
      SELECT balance INTO v_balance FROM ctg_wallets WHERE user_id = f.funder_user_id FOR UPDATE;
      v_debit := least(v_share, coalesce(v_balance, 0));
      IF v_debit > 0 THEN
        UPDATE ctg_wallets SET balance = balance - v_debit, lifetime_spent = lifetime_spent + v_debit, updated_at = now()
        WHERE user_id = f.funder_user_id RETURNING balance INTO v_balance;
      END IF;
      INSERT INTO ctg_transactions (user_id, amount, balance_after, type, related_entity_type, related_entity_id, note, reward_key)
      VALUES (f.funder_user_id, -v_debit, coalesce(v_balance, 0), 'QUEST_BUDGET_ALLOCATED', 'quest', q.id::text,
              format('Rattrapage de la mise en séquestre du %s : %s $CTG débités (part du séquestre : %s, financé : %s)',
                     to_char(f.created_at, 'YYYY-MM-DD'), trim_scale(v_debit), trim_scale(v_share), trim_scale(f.amount)),
              'quest_escrow_backfill:' || f.id);
      v_total := v_total + v_debit;
    END LOOP;
    v_new := least(q.ctg_escrow, v_backed + v_total);
    IF v_new <> q.ctg_escrow THEN
      PERFORM set_config('ctg.quest_escrow_rpc', 'on', true);
      UPDATE quests SET ctg_escrow = v_new,
        ctg_escrow_status = CASE WHEN v_new = 0 THEN 'idle' ELSE ctg_escrow_status END
      WHERE id = q.id;
      PERFORM set_config('ctg.quest_escrow_rpc', '', true);
    END IF;
    v_quests := v_quests + 1;
    v_debited := v_debited + v_total;
    v_removed := v_removed + (q.ctg_escrow - v_new);
  END LOOP;
  RETURN jsonb_build_object('quests', v_quests, 'debited', v_debited, 'removed_from_escrow', v_removed);
END $$;
REVOKE ALL ON FUNCTION public.backfill_quest_ctg_escrow() FROM PUBLIC, anon, authenticated;
SELECT public.backfill_quest_ctg_escrow() AS rattrapage_ctg;

-- 9. Remise dans le séquestre des Coins que l'ancien écran a fait sortir sans les verser
-- (décision de PA du 2026-12-11 : les remettre). L'ancien écran baissait coins_escrow du total distribué,
-- mais ne créditait personne, sauf le responsable qui se distribuait à lui-même. Ses lignes
-- quest_distributions et contribution_compensations étaient toujours refusées (aucune règle
-- d'insertion ; contribution_id pointait vers une quête) : ce qui est sorti du séquestre se lit dans
-- activity_log (total_coins de chaque distribution), ce qui a été versé dans coin_transactions
-- (QUEST_DISTRIBUTION de la quête). Pour chaque quête :
--   perdu   = somme des total_coins des distributions de l'ancien écran ;
--   versé   = somme des Coins QUEST_DISTRIBUTION inscrits par l'ancien écran (hors nouvelle fonction) ;
--   remis   = perdu - versé, plafonné pour que le séquestre ne dépasse jamais ce que les financeurs
--             ont réellement été débités pour cette quête (QUEST_BUDGET_ALLOCATED) moins tout ce qui en
--             a été versé : on remet des Coins débités, on n'en crée pas.
-- Chaque quête traitée est inscrite dans quest_escrow_restorations (même quand rien n'est remis) et n'est
-- plus jamais retraitée : une seconde exécution ne remet rien, même si un écran resté ouvert sur l'ancienne
-- version écrit encore une ligne activity_log (le séquestre, lui, lui est désormais fermé).
CREATE TABLE IF NOT EXISTS public.quest_escrow_restorations (
  quest_id uuid PRIMARY KEY REFERENCES public.quests(id) ON DELETE CASCADE,
  distributions int NOT NULL,
  coins_lost numeric NOT NULL,
  coins_paid numeric NOT NULL,
  coins_debited numeric NOT NULL,
  coins_restored numeric NOT NULL,
  escrow_before numeric NOT NULL,
  escrow_after numeric NOT NULL,
  restored_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.quest_escrow_restorations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quest_escrow_restorations FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.restore_quest_coins_escrow()
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q record;
  v_n int;
  v_lost numeric;
  v_paid numeric;
  v_paid_all numeric;
  v_debited numeric;
  v_restored numeric;
  v_quests int := 0;
  v_total numeric := 0;
BEGIN
  FOR q IN
    SELECT qq.id, qq.coins_escrow FROM quests qq
    WHERE NOT EXISTS (SELECT 1 FROM quest_escrow_restorations r WHERE r.quest_id = qq.id)
      AND EXISTS (
        SELECT 1 FROM activity_log a
        WHERE a.action_type = 'quest_distribution' AND a.target_id::text = qq.id::text
          AND coalesce(nullif(a.metadata->>'total_coins', '')::numeric, 0) > 0
          AND NOT EXISTS (SELECT 1 FROM quest_distributions d
                          WHERE d.id::text = a.metadata->>'distribution_id' AND d.request_id IS NOT NULL))
    ORDER BY qq.id
    FOR UPDATE
  LOOP
    -- Sorti du séquestre par l'ancien écran.
    SELECT count(*), coalesce(sum(coalesce(nullif(a.metadata->>'total_coins', '')::numeric, 0)), 0)
      INTO v_n, v_lost
    FROM activity_log a
    WHERE a.action_type = 'quest_distribution' AND a.target_id::text = q.id::text
      AND coalesce(nullif(a.metadata->>'total_coins', '')::numeric, 0) > 0
      AND NOT EXISTS (SELECT 1 FROM quest_distributions d
                      WHERE d.id::text = a.metadata->>'distribution_id' AND d.request_id IS NOT NULL);
    -- Réellement versé : par l'ancien écran, puis en tout (nouvelle fonction comprise).
    SELECT coalesce(sum(c.amount) FILTER (WHERE NOT EXISTS (
             SELECT 1 FROM quest_distributions d
             WHERE d.request_id IS NOT NULL AND c.source = 'quest_distribution:' || d.id)), 0),
           coalesce(sum(c.amount), 0)
      INTO v_paid, v_paid_all
    FROM coin_transactions c
    WHERE c.quest_id = q.id AND c.type = 'QUEST_DISTRIBUTION' AND c.amount > 0;
    -- Réellement débité des financeurs pour cette quête.
    SELECT coalesce(-sum(c.amount), 0) INTO v_debited
    FROM coin_transactions c
    WHERE c.quest_id = q.id AND c.type = 'QUEST_BUDGET_ALLOCATED' AND c.amount < 0;

    v_restored := least(greatest(v_lost - v_paid, 0),
                        greatest(v_debited - v_paid_all - q.coins_escrow, 0));
    IF v_restored > 0 THEN
      PERFORM set_config('ctg.quest_escrow_rpc', 'on', true);
      UPDATE quests SET coins_escrow = coins_escrow + v_restored, coins_escrow_status = 'active'
      WHERE id = q.id;
      PERFORM set_config('ctg.quest_escrow_rpc', '', true);
    END IF;
    INSERT INTO quest_escrow_restorations (quest_id, distributions, coins_lost, coins_paid, coins_debited,
                                           coins_restored, escrow_before, escrow_after)
    VALUES (q.id, v_n, v_lost, v_paid, v_debited, v_restored, q.coins_escrow, q.coins_escrow + v_restored);
    v_quests := v_quests + 1;
    v_total := v_total + v_restored;
  END LOOP;
  RETURN jsonb_build_object('quests', v_quests, 'coins_restored', trim_scale(v_total));
END $$;
REVOKE ALL ON FUNCTION public.restore_quest_coins_escrow() FROM PUBLIC, anon, authenticated;
SELECT public.restore_quest_coins_escrow() AS remise_coins;
