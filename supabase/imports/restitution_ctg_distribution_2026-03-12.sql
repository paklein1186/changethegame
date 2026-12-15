-- Restitution des $CTG perdus par une distribution d'avant le correctif (#159). SQL ponctuel, hors migration,
-- à lancer depuis l'éditeur SQL (propriétaire). Décision de PA du 2026-12-15 : rendre au financeur.
--
-- Constat (diagnostic quest_distributions.sql, 2026-12-15) : sur la quête « Pistes de pérennisation financières
-- pour Trois-Tiers », la distribution du 12/03 a retiré 2 $CTG du séquestre sans les inscrire chez personne.
--
-- Ce script ne rend QUE ce qui a réellement quitté un portefeuille : avant #159, l'écran mettait des $CTG en
-- séquestre sans débiter le financeur (« débités 0 » dans le diagnostic). Si aucun débit n'est inscrit, rien n'a
-- été perdu, et rendre créerait des $CTG à partir de rien : le script s'arrête alors sans rien écrire.
-- Idempotent (reward_key), une seule restitution possible.
DO $restitution$
DECLARE
  v_quest uuid;
  v_creator uuid;
  v_funders integer;
  v_funder uuid;
  v_funded numeric;
  v_debited numeric;
  v_credited numeric;
  v_due numeric;
  v_balance numeric;
  v_key text;
BEGIN
  SELECT q.id, q.created_by_user_id INTO v_quest, v_creator FROM public.quests q
  WHERE q.title ILIKE 'Pistes de pérennisation financières%Trois-Tiers%';
  IF v_quest IS NULL THEN RAISE EXCEPTION 'Quête introuvable : rien n''est écrit.'; END IF;
  v_key := 'quest_escrow_restitution:' || v_quest;

  IF EXISTS (SELECT 1 FROM public.ctg_transactions WHERE reward_key = v_key) THEN
    RAISE NOTICE 'Restitution déjà faite : rien n''est écrit.';
    RETURN;
  END IF;

  SELECT count(DISTINCT fc.funder_user_id), min(fc.funder_user_id::text)::uuid, coalesce(sum(fc.amount), 0)
    INTO v_funders, v_funder, v_funded
  FROM public.quest_funding_contributions fc
  WHERE fc.quest_id = v_quest AND fc.currency = 'ctg' AND fc.refunded_at IS NULL AND fc.amount > 0;
  IF v_funders <> 1 THEN
    RAISE EXCEPTION 'Financeurs $CTG trouvés : % (un seul attendu) : rien n''est écrit, renvoyer ce message.', v_funders;
  END IF;
  IF v_funder IS DISTINCT FROM v_creator THEN
    RAISE EXCEPTION 'Le financeur n''est pas le créateur de la quête : rien n''est écrit, renvoyer ce message.';
  END IF;

  -- Ce qui a vraiment quitté son portefeuille pour cette quête, et ce qui lui en est déjà revenu.
  SELECT coalesce(-sum(t.amount) FILTER (WHERE t.amount < 0 AND t.type = 'QUEST_BUDGET_ALLOCATED'), 0),
         coalesce(sum(t.amount) FILTER (WHERE t.amount > 0), 0)
    INTO v_debited, v_credited
  FROM public.ctg_transactions t
  WHERE t.user_id = v_funder AND t.related_entity_id = v_quest::text;

  v_due := least(v_funded, v_debited - v_credited);
  RAISE NOTICE 'Financé : % $CTG ; débité : % ; déjà revenu : % ; à rendre : %.', v_funded, v_debited, v_credited, greatest(v_due, 0);
  IF v_due <= 0 THEN
    RAISE NOTICE 'Aucun débit inscrit : les $CTG n''ont jamais quitté le portefeuille du financeur, rien n''est à rendre ni écrit.';
    RETURN;
  END IF;

  INSERT INTO public.ctg_wallets (user_id, balance, lifetime_earned, updated_at) VALUES (v_funder, v_due, 0, now())
  ON CONFLICT (user_id) DO UPDATE SET balance = public.ctg_wallets.balance + EXCLUDED.balance, updated_at = now()
  RETURNING balance INTO v_balance;
  INSERT INTO public.ctg_transactions (user_id, amount, balance_after, type, related_entity_type, related_entity_id, note, reward_key)
  VALUES (v_funder, v_due, v_balance, 'ADMIN_GRANT', 'quest', v_quest::text,
          'Restitution : distribution du 12/03 sortie du séquestre sans bénéficiaire inscrit', v_key);
  UPDATE public.profiles SET ctg_balance = v_balance WHERE user_id = v_funder;
  RAISE NOTICE 'Rendu : % $CTG ; nouveau solde du financeur : %.', v_due, v_balance;
END $restitution$;
