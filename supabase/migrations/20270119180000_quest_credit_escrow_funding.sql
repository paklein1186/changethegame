-- Séquestre en crédits d'une quête : rempli par un vrai débit, remboursé de ce qui a été débité, une fois.
--
-- Depuis 20270119130000 (PR #269), quests.escrow_credits paie les crédits des tâches, de la clôture et des propositions
-- acceptées (décision de PA du 2026-12-15 : jamais de crédits créés de rien). Trois trous restaient :
-- 1. « Contribuer » à une campagne en crédits (onglet Contributions de la quête) appelait spend_user_credits, puis
--    insérait une ligne quest_funding depuis le navigateur : rien n'arrivait dans escrow_credits, et la mise à jour de
--    quest_campaigns.raised_amount était refusée à tout autre que la personne qui a créé la quête.
-- 2. spend_user_credits ne débitait pas : protect_profile_sensitive_fields remet credits_balance quand la personne
--    connectée est la titulaire du solde, même dans une fonction de la base. Les lignes quest_funding s'inséraient en
--    plus librement (règle « Users can fund quests »), et refund_quest_funding remboursait ces lignes : un compte
--    finançait sans rien perdre, ou déclarait un financement qu'il n'avait jamais fait, puis était remboursé à
--    l'annulation. À l'inverse, le budget débité au créateur à la publication n'était jamais rendu : le séquestre
--    était remis à 0.
-- 3. 20270119140000 (retraits de Coins), fusionnée après #269, a repris protect_profile_sensitive_fields sans
--    l'exception ctg.quest_budget_escrow : la mise en séquestre du budget à la publication ne débitait de nouveau rien
--    quand la personne qui a créé la quête publie elle-même.
--
-- Ce que fait cette migration :
-- • fund_quest_credits(quête, campagne, montant, demande) : la base lit l'appelant, vérifie la campagne (active, en
--   crédits, de cette quête ; quête ni supprimée, ni annulée, ni à collecte close), débite son solde sous condition,
--   inscrit la transaction (source QUEST_FUNDING, celle que notify_quest_funded relit), la ligne quest_funding (avec
--   l'identifiant de la transaction de débit), la somme levée par la campagne et le séquestre, d'un bloc. La même
--   demande rend le résultat déjà écrit. Qui peut financer ne change pas : tout compte connecté, sur une campagne en
--   crédits active (la règle de l'écran ; fund_quest_escrow, pour les Coins et le $CTG, est réservée aux responsables).
--   La ligne va dans quest_funding et non dans quest_funding_contributions : tout ce qui lit un financement en crédits
--   (liste des financeurs, notify_quest_funded, remboursement, profil) lit quest_funding, et quest_funding_contributions
--   n'admet que coins et ctg, que ses lecteurs additionnent.
-- • quest_funding ne s'écrit plus depuis un compte : ses règles d'écriture tombent.
-- • spend_user_credits débite vraiment : solde qui peut baisser, jamais monter, montant positif, débit conditionnel.
-- • protect_profile_sensitive_fields (reprise entière de 20270119140000) : sur son propre profil, le solde en crédits
--   peut baisser pendant un débit d'une fonction de la base (réglage local ctg.credits_debit, ou ctg.quest_budget_escrow
--   de #269) et monter pendant un remboursement (ctg.credits_refund), seulement sous le rôle d'une fonction de la base.
-- • validate_quest_credit_budget inscrit ce qu'elle débite vraiment dans quests.credit_budget_debited.
-- • refund_quest_funding (reprise de 20260217184121, signature de retour changée) : quête annulée seulement ; rend aux
--   financeurs ce que fund_quest_credits leur a débité (ligne de débit liée), puis à la personne qui a créé la quête le
--   budget débité à la publication et pas encore réglé, au plus ce que contient le séquestre ; ne traite jamais deux
--   fois une ligne ni un budget ; ne diminue le séquestre que de ce qui est rendu.
-- Les financements et budgets antérieurs n'ont aucune preuve de débit (voir 2.) : ils ne sont pas remboursés, et
-- aucune donnée n'est corrigée (décision non prise par PA). Ils se lisent avec le script en lecture seule joint à la PR.
-- Retour en arrière : supabase/rollbacks/20270119180000_quest_credit_escrow_funding.sql.
-- Test : supabase/tests/quest_credit_escrow_rls.sql.

-- ---------------------------------------------------------------------------
-- 1. Colonnes
-- ---------------------------------------------------------------------------
ALTER TABLE public.quest_funding
  ADD COLUMN IF NOT EXISTS request_id uuid,
  ADD COLUMN IF NOT EXISTS campaign_id uuid REFERENCES public.quest_campaigns(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS debit_transaction_id uuid,
  ADD COLUMN IF NOT EXISTS refund_transaction_id uuid,
  ADD COLUMN IF NOT EXISTS refunded_amount integer;
CREATE UNIQUE INDEX IF NOT EXISTS quest_funding_request_unique
  ON public.quest_funding (quest_id, funder_user_id, request_id) WHERE request_id IS NOT NULL;

-- credit_budget_debited : le budget réellement débité à la personne qui a créé la quête, à chaque publication.
-- credit_budget_settled : la part de ce budget déjà traitée par un remboursement (rendue, ou que le séquestre ne
-- couvrait plus) ; jamais traitée deux fois.
ALTER TABLE public.quests
  ADD COLUMN IF NOT EXISTS credit_budget_debited integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS credit_budget_settled integer NOT NULL DEFAULT 0;

-- ---------------------------------------------------------------------------
-- 2. quest_funding : plus d'écriture depuis un compte
-- ---------------------------------------------------------------------------
-- Toutes les règles d'écriture, y compris celles que Lovable aurait ajoutées sous un autre nom (pg_policies). La
-- lecture reste ouverte.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT policyname FROM pg_policies
           WHERE schemaname = 'public' AND tablename = 'quest_funding' AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  LOOP
    EXECUTE format('DROP POLICY %I ON public.quest_funding', r.policyname);
  END LOOP;
END $$;
REVOKE INSERT, UPDATE, DELETE ON public.quest_funding FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Garde des profils : débit et remboursement sur son propre solde en crédits
-- ---------------------------------------------------------------------------
-- Reprise entière de 20270119140000. Seul change le solde en crédits de la liste A : il peut baisser pendant un débit
-- et monter pendant un remboursement, quand une fonction de la base (rôle autre que anon / authenticated) a posé le
-- réglage local correspondant le temps de sa seule écriture.
CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_fields()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY INVOKER
  SET search_path TO 'public'
AS $$
BEGIN
  -- B. Écriture directe d'un compte (navigateur, PostgREST) : soldes et Stripe ne bougent pas. Une fonction
  --    de la base (SECURITY DEFINER) ou le serveur écrit sous un autre rôle et passe.
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.coins_balance := 0;
      NEW.ctg_balance := 0;
      NEW.biopoints_balance := 0;
      NEW.last_ctg_demurrage_at := NULL;
      NEW.stripe_account_id := NULL;
      NEW.stripe_connect_account_id := NULL;
      NEW.stripe_connect_onboarded := false;
      NEW.stripe_onboarding_complete := false;
    ELSE
      NEW.coins_balance := OLD.coins_balance;
      NEW.ctg_balance := OLD.ctg_balance;
      NEW.biopoints_balance := OLD.biopoints_balance;
      NEW.last_ctg_demurrage_at := OLD.last_ctg_demurrage_at;
      NEW.stripe_account_id := OLD.stripe_account_id;
      NEW.stripe_connect_account_id := OLD.stripe_connect_account_id;
      NEW.stripe_connect_onboarded := OLD.stripe_connect_onboarded;
      NEW.stripe_onboarding_complete := OLD.stripe_onboarding_complete;
    END IF;
  END IF;

  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  -- A. Son propre profil, quel que soit le chemin (règle d'avant).
  IF auth.uid() IS NOT NULL AND auth.uid() = NEW.user_id THEN
    IF NOT (
      current_user NOT IN ('anon', 'authenticated') AND NEW.credits_balance IS NOT NULL AND (
        (NEW.credits_balance < coalesce(OLD.credits_balance, 0)
         AND (coalesce(current_setting('ctg.credits_debit', true), '') = 'on'
              OR coalesce(current_setting('ctg.quest_budget_escrow', true), '') = 'on'))
        OR (NEW.credits_balance > coalesce(OLD.credits_balance, 0)
            AND coalesce(current_setting('ctg.credits_refund', true), '') = 'on'))
    ) THEN
      NEW.credits_balance := OLD.credits_balance;
    END IF;
    NEW.xp := OLD.xp;
    NEW.xp_level := OLD.xp_level;
    NEW.xp_recent_12m := OLD.xp_recent_12m;
    NEW.contribution_index := OLD.contribution_index;
    IF coalesce(current_setting('ctg.governance_weight_sync', true), '') <> 'on' THEN
      NEW.total_shares_a := OLD.total_shares_a;
      NEW.total_shares_b := OLD.total_shares_b;
      NEW.governance_weight := OLD.governance_weight;
      NEW.is_cooperative_member := OLD.is_cooperative_member;
    END IF;
    NEW.lifetime_credits_earned := OLD.lifetime_credits_earned;
    NEW.lifetime_credits_spent := OLD.lifetime_credits_spent;
    NEW.lifetime_credits_faded := OLD.lifetime_credits_faded;
    NEW.demurrage_exempt := OLD.demurrage_exempt;
    NEW.last_demurrage_at := OLD.last_demurrage_at;
    -- Trust XP fields
    NEW.stewardship_xp := OLD.stewardship_xp;
    NEW.maker_xp := OLD.maker_xp;
    NEW.resource_catalyst_xp := OLD.resource_catalyst_xp;
    NEW.community_xp := OLD.community_xp;
    NEW.tech_commons_xp := OLD.tech_commons_xp;
    NEW.xp_pending := OLD.xp_pending;
    NEW.trust_xp_granted_this_month := OLD.trust_xp_granted_this_month;
    NEW.trust_xp_month_key := OLD.trust_xp_month_key;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS protect_profile_sensitive_fields_trigger ON public.profiles;
CREATE TRIGGER protect_profile_sensitive_fields_trigger
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_fields();

-- ---------------------------------------------------------------------------
-- 4. Garde du séquestre en crédits : aussi le budget débité et réglé
-- ---------------------------------------------------------------------------
-- Reprise de 20270119130000 ; s'ajoutent credit_budget_debited et credit_budget_settled, que le remboursement lit.
CREATE OR REPLACE FUNCTION public.guard_quest_escrow_credits()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon')
     OR coalesce(current_setting('ctg.quest_escrow_rpc', true), '') = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.escrow_credits := 0;
    NEW.credit_budget_debited := 0;
    NEW.credit_budget_settled := 0;
    RETURN NEW;
  END IF;
  IF (NEW.escrow_credits, NEW.credit_budget_debited, NEW.credit_budget_settled)
     IS DISTINCT FROM (OLD.escrow_credits, OLD.credit_budget_debited, OLD.credit_budget_settled) THEN
    RAISE EXCEPTION 'quest_escrow.direct_write' USING ERRCODE = '42501',
      DETAIL = 'Le séquestre en crédits d''une quête ne s''écrit pas depuis le navigateur';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_quest_escrow_credits ON public.quests;
-- Nommé pour passer avant trg_validate_quest_credit_budget (ordre alphabétique) : il compare ce que le navigateur
-- envoie, avant que la publication n'ajoute le budget.
CREATE TRIGGER trg_guard_quest_escrow_credits
  BEFORE INSERT OR UPDATE OF escrow_credits, credit_budget_debited, credit_budget_settled ON public.quests
  FOR EACH ROW EXECUTE FUNCTION public.guard_quest_escrow_credits();

-- ---------------------------------------------------------------------------
-- 5. Mise en séquestre du budget à la publication : débit conditionnel, inscrit sur la quête
-- ---------------------------------------------------------------------------
-- Reprise de 20270119130000. Changent : le débit est conditionnel (jamais de solde négatif), le réglage local est
-- ctg.credits_debit, et le montant débité s'ajoute à credit_budget_debited pour que le remboursement le rende.
CREATE OR REPLACE FUNCTION public.validate_quest_credit_budget()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _creator_balance integer;
  _rows integer;
BEGIN
  -- Only check when a quest is published (draft -> non-draft transition)
  IF COALESCE(OLD.is_draft, true) = true AND COALESCE(NEW.is_draft, false) = false THEN
    -- Only enforce for credit-funded quests with a budget > 0
    IF NEW.funding_type = 'CREDITS' AND COALESCE(NEW.credit_budget, 0) > 0 THEN
      SELECT COALESCE(credits_balance, 0)
      INTO _creator_balance
      FROM profiles
      WHERE user_id = NEW.created_by_user_id
      FOR UPDATE;

      IF COALESCE(_creator_balance, 0) < NEW.credit_budget THEN
        RAISE EXCEPTION 'Insufficient credits to fund this quest. You have % credits but need %.', COALESCE(_creator_balance, 0), NEW.credit_budget;
      END IF;

      -- Escrow the credits (a real debit, even when the creator is the one publishing)
      PERFORM set_config('ctg.credits_debit', 'on', true);
      UPDATE profiles
      SET credits_balance = credits_balance - NEW.credit_budget
      WHERE user_id = NEW.created_by_user_id AND COALESCE(credits_balance, 0) >= NEW.credit_budget;
      GET DIAGNOSTICS _rows = ROW_COUNT;
      PERFORM set_config('ctg.credits_debit', '', true);
      IF _rows = 0 THEN
        RAISE EXCEPTION 'Insufficient credits to fund this quest. You have % credits but need %.', COALESCE(_creator_balance, 0), NEW.credit_budget;
      END IF;

      INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
      VALUES (NEW.created_by_user_id, 'QUEST_BUDGET_SPENT', -NEW.credit_budget, 'Quest budget escrowed', 'quest', NEW.id::text);

      NEW.escrow_credits := COALESCE(NEW.escrow_credits, 0) + NEW.credit_budget;
      NEW.credit_budget_debited := COALESCE(NEW.credit_budget_debited, 0) + NEW.credit_budget;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 6. spend_user_credits : un vrai débit
-- ---------------------------------------------------------------------------
-- Reprise de 20260223154330 (contrôle des montants connus compris). Changent : montant nul refusé, débit conditionnel
-- au solde, sous le réglage local ctg.credits_debit pour que la garde des profils laisse baisser le solde de la
-- personne connectée. Le solde ne peut que baisser : le montant est positif.
CREATE OR REPLACE FUNCTION public.spend_user_credits(
  _amount integer,
  _type text,
  _source text DEFAULT NULL,
  _related_entity_type text DEFAULT NULL,
  _related_entity_id text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _expected_cost integer;
  _rows integer;
BEGIN
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF _amount IS NULL OR _amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be positive' USING ERRCODE = '22023';
  END IF;

  -- Server-side cost validation: verify amount matches expected cost for known types
  _expected_cost := CASE _type
    WHEN 'EXTRA_QUEST_CREATION' THEN 10
    WHEN 'EXTRA_POD_CREATION' THEN 5
    WHEN 'BOOST_QUEST_VISIBILITY' THEN 15
    WHEN 'BOOST_SERVICE_VISIBILITY' THEN 15
    WHEN 'FEATURE_QUEST_7D' THEN 40
    WHEN 'BOOST_GUILD_EXPLORE' THEN 12
    WHEN 'BOOST_COURSE' THEN 8
    WHEN 'ENABLE_AI_PRO_SESSION' THEN 5
    WHEN 'REDUCE_COMMISSION_BY_1_PERCENT' THEN 25
    ELSE NULL -- unknown types pass through (for future extensibility)
  END;

  IF _expected_cost IS NOT NULL AND _amount != _expected_cost THEN
    RAISE EXCEPTION 'Invalid amount for type %. Expected %', _type, _expected_cost;
  END IF;

  PERFORM set_config('ctg.credits_debit', 'on', true);
  UPDATE profiles
  SET credits_balance = credits_balance - _amount
  WHERE user_id = _user_id AND COALESCE(credits_balance, 0) >= _amount;
  GET DIAGNOSTICS _rows = ROW_COUNT;
  PERFORM set_config('ctg.credits_debit', '', true);

  IF _rows = 0 THEN
    RAISE EXCEPTION 'Insufficient credits';
  END IF;

  INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
  VALUES (_user_id, _type, -_amount, _source, _related_entity_type, _related_entity_id);
END;
$$;
REVOKE ALL ON FUNCTION public.spend_user_credits(integer, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.spend_user_credits(integer, text, text, text, text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. Financer une quête en crédits
-- ---------------------------------------------------------------------------
-- Sur le modèle de fund_quest_escrow (20270114150000). Erreurs nommées quest_escrow.<cas> (src/lib/questEscrow.ts).
CREATE OR REPLACE FUNCTION public.fund_quest_credits(p_quest_id uuid, p_campaign_id uuid, p_amount integer, p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  q record;
  v_existing uuid;
  v_fid uuid := gen_random_uuid();
  v_tx uuid;
  v_balance integer;
  v_escrow integer;
  v_rows integer;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'quest_escrow.sign_in' USING ERRCODE = '42501'; END IF;
  IF p_quest_id IS NULL OR p_campaign_id IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'quest_escrow.invalid_request' USING ERRCODE = '22023';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount >= 1000000000 THEN
    RAISE EXCEPTION 'quest_escrow.invalid_amount' USING ERRCODE = '22023';
  END IF;

  -- Ligne de la quête verrouillée : deux appels de la même demande, ou un financement et un remboursement, se suivent.
  SELECT id, status::text AS status, coalesce(is_deleted, false) AS is_deleted,
         coalesce(fundraising_cancelled, false) AS fundraising_cancelled
  INTO q FROM quests WHERE id = p_quest_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'quest_escrow.campaign_closed' USING ERRCODE = '22023'; END IF;

  -- Même demande (double clic, nouvel essai après une coupure) : le financement déjà écrit, sans second débit.
  SELECT id INTO v_existing FROM quest_funding
  WHERE quest_id = p_quest_id AND funder_user_id = v_caller AND request_id = p_request_id;
  IF FOUND THEN
    RETURN jsonb_build_object('funding_id', v_existing, 'already_done', true);
  END IF;

  IF q.is_deleted OR q.fundraising_cancelled OR q.status = 'CANCELLED' OR NOT EXISTS (
       SELECT 1 FROM quest_campaigns c
       WHERE c.id = p_campaign_id AND c.quest_id = p_quest_id AND c.status = 'ACTIVE' AND c.type = 'CREDITS') THEN
    RAISE EXCEPTION 'quest_escrow.campaign_closed' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('ctg.credits_debit', 'on', true);
  UPDATE profiles SET credits_balance = credits_balance - p_amount
  WHERE user_id = v_caller AND coalesce(credits_balance, 0) >= p_amount
  RETURNING credits_balance INTO v_balance;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  PERFORM set_config('ctg.credits_debit', '', true);
  IF v_rows = 0 THEN RAISE EXCEPTION 'quest_escrow.balance_insufficient' USING ERRCODE = '22023'; END IF;

  -- Source QUEST_FUNDING : celle que notify_quest_funded relit pour annoncer le financement.
  INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
  VALUES (v_caller, 'SPENT_FEATURE', -p_amount, 'QUEST_FUNDING', 'Quest', p_quest_id::text)
  RETURNING id INTO v_tx;

  INSERT INTO quest_funding (id, quest_id, funder_user_id, type, amount, status, request_id, campaign_id, debit_transaction_id)
  VALUES (v_fid, p_quest_id, v_caller, 'CREDITS', p_amount, 'PAID', p_request_id, p_campaign_id, v_tx);

  UPDATE quest_campaigns SET raised_amount = coalesce(raised_amount, 0) + p_amount WHERE id = p_campaign_id;

  PERFORM set_config('ctg.quest_escrow_rpc', 'on', true);
  UPDATE quests SET escrow_credits = coalesce(escrow_credits, 0) + p_amount
  WHERE id = p_quest_id RETURNING escrow_credits INTO v_escrow;
  PERFORM set_config('ctg.quest_escrow_rpc', '', true);

  RETURN jsonb_build_object('funding_id', v_fid, 'escrow_credits', v_escrow, 'balance', v_balance, 'already_done', false);
END $$;
REVOKE ALL ON FUNCTION public.fund_quest_credits(uuid, uuid, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fund_quest_credits(uuid, uuid, integer, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 8. Rembourser une quête annulée : seulement ce qui a été débité, une seule fois
-- ---------------------------------------------------------------------------
-- Reprise de 20260217184121. Qui peut rembourser ne change pas : la personne qui a créé la quête, ou un·e admin de la
-- plateforme. Changent :
-- • la quête doit être annulée (avant, tout appel vidait le séquestre et rouvrait le remboursement) ;
-- • seules les lignes quest_funding liées à leur transaction de débit (fund_quest_credits) sont rendues : une ligne
--   sans débit inscrit (ancien écran, insertion directe) ne l'est pas ;
-- • le budget débité à la publication (credit_budget_debited) et pas encore réglé revient à la personne qui a créé la
--   quête, après les financeurs ;
-- • au plus ce que contient le séquestre (ce qui en est déjà sorti a payé des tâches ou des propositions), dans
--   l'ordre : financeurs du plus ancien au plus récent, puis le budget ; ce qui n'est plus couvert est rendu dans
--   not_covered et n'est jamais redemandé ;
-- • chaque ligne et chaque budget n'est traité qu'une fois (refunded_at, credit_budget_settled) : un second appel ne
--   rend rien ;
-- • le séquestre ne diminue que de ce qui est rendu ; ce qui reste (séquestre sans débit inscrit) y reste.
-- La signature de retour change (jsonb au lieu d'une table) : l'ancienne fonction est supprimée.
DROP FUNCTION IF EXISTS public.refund_quest_funding(uuid);
CREATE FUNCTION public.refund_quest_funding(_quest_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _actor_id uuid := auth.uid();
  _quest record;
  _funding record;
  _left integer;
  _part integer;
  _tx uuid;
  _count integer := 0;
  _funders_total integer := 0;
  _creator_total integer := 0;
  _not_covered integer := 0;
  _budget_due integer;
  _handled integer := 0;
BEGIN
  IF _actor_id IS NULL THEN
    RAISE EXCEPTION 'quest_escrow.sign_in' USING ERRCODE = '42501';
  END IF;

  SELECT id, created_by_user_id, coalesce(escrow_credits, 0) AS escrow_credits, status::text AS status,
         coalesce(credit_budget_debited, 0) AS budget_debited, coalesce(credit_budget_settled, 0) AS budget_settled
  INTO _quest FROM public.quests WHERE id = _quest_id FOR UPDATE;
  IF NOT FOUND OR (_quest.created_by_user_id IS DISTINCT FROM _actor_id AND NOT public.has_role(_actor_id, 'admin')) THEN
    RAISE EXCEPTION 'quest_escrow.not_owner' USING ERRCODE = '42501';
  END IF;
  IF _quest.status <> 'CANCELLED' THEN
    RAISE EXCEPTION 'quest_escrow.not_cancelled' USING ERRCODE = '22023';
  END IF;

  _left := greatest(_quest.escrow_credits, 0);

  -- Financeurs : seulement les lignes dont le débit est inscrit (même personne, même montant).
  FOR _funding IN
    SELECT qf.id, qf.funder_user_id, qf.amount
    FROM public.quest_funding qf
    JOIN public.credit_transactions ct ON ct.id = qf.debit_transaction_id
      AND ct.user_id = qf.funder_user_id AND ct.amount = -qf.amount
    WHERE qf.quest_id = _quest_id
      AND qf.type = 'CREDITS'
      AND qf.refunded_at IS NULL
      AND qf.funder_user_id IS NOT NULL
      AND qf.amount > 0
    ORDER BY qf.created_at, qf.id
    FOR UPDATE OF qf
  LOOP
    _part := least(_funding.amount, _left);
    _tx := NULL;
    IF _part > 0 THEN
      PERFORM set_config('ctg.credits_refund', 'on', true);
      UPDATE public.profiles SET credits_balance = coalesce(credits_balance, 0) + _part
      WHERE user_id = _funding.funder_user_id;
      PERFORM set_config('ctg.credits_refund', '', true);

      INSERT INTO public.credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
      VALUES (_funding.funder_user_id, 'QUEST_FUNDING_REFUND', _part, 'Quest funding refunded', 'quest', _quest_id::text)
      RETURNING id INTO _tx;

      _left := _left - _part;
      _funders_total := _funders_total + _part;
      _count := _count + 1;
    END IF;
    _not_covered := _not_covered + (_funding.amount - _part);
    _handled := _handled + 1;

    UPDATE public.quest_funding
    SET refunded_at = now(), status = 'REFUNDED', refunded_amount = _part, refund_transaction_id = _tx, updated_at = now()
    WHERE id = _funding.id;
  END LOOP;

  -- Budget débité à la personne qui a créé la quête, pas encore réglé.
  _budget_due := greatest(_quest.budget_debited - _quest.budget_settled, 0);
  IF _budget_due > 0 THEN
    _part := least(_budget_due, _left);
    IF _part > 0 AND _quest.created_by_user_id IS NOT NULL THEN
      PERFORM set_config('ctg.credits_refund', 'on', true);
      UPDATE public.profiles SET credits_balance = coalesce(credits_balance, 0) + _part
      WHERE user_id = _quest.created_by_user_id;
      PERFORM set_config('ctg.credits_refund', '', true);

      INSERT INTO public.credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
      VALUES (_quest.created_by_user_id, 'QUEST_FUNDING_REFUND', _part, 'Quest budget refunded', 'quest', _quest_id::text);

      _left := _left - _part;
      _creator_total := _part;
    ELSE
      _part := 0;
    END IF;
    _not_covered := _not_covered + (_budget_due - _part);
    _handled := _handled + 1;
  END IF;

  PERFORM set_config('ctg.quest_escrow_rpc', 'on', true);
  UPDATE public.quests
  SET escrow_credits = coalesce(escrow_credits, 0) - (_funders_total + _creator_total),
      credit_budget_settled = coalesce(credit_budget_settled, 0) + _budget_due,
      fundraising_cancelled = true,
      updated_at = now()
  WHERE id = _quest_id;
  PERFORM set_config('ctg.quest_escrow_rpc', '', true);

  RETURN jsonb_build_object(
    'refunded_count', _count,
    'refunded_total', _funders_total,
    'creator_refunded', _creator_total,
    'not_covered', _not_covered,
    'escrow_left', _left,
    'already_done', _handled = 0);
END;
$function$;
REVOKE ALL ON FUNCTION public.refund_quest_funding(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refund_quest_funding(uuid) TO authenticated;
