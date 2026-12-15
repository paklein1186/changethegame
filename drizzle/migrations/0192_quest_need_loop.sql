-- Boucle du besoin (décisions de PA du 2026-12-15) : répondre au besoin d'une quête, seul ou à plusieurs, se parler,
-- être accepté par les responsables, réaliser, être reconnu, et le besoin passe à « pourvu ».
--
-- La fiche d'apport reste une ligne de quest_proposals liée au besoin (need_id) : elle porte déjà la proposition,
-- son statut, les crédits demandés (séquestre, decide_quest_proposal) et elle est lue partout (page de la quête,
-- Explorer, sites partenaires). Rien n'est recréé à côté ; on y ajoute :
--   1. Réglages du besoin (quest_needs) : échange découverte exigé, conversation ou salon de la quête, et la trace de
--      « pourvu » (status 'MET', déjà connu des écrans) : quand, par qui, grâce à quel apport.
--   2. Co-répondants (quest_proposal_responders) : la porteuse (celle qui a lancé la réponse) invite qui elle veut ;
--      chaque personne accepte ou refuse, personne n'est engagé sans son accord. La porteuse propose les parts en
--      pourcentages (total 100) ; chacun accepte la sienne en acceptant l'invitation, et tout changement de parts
--      remet chaque co-répondant engagé en attente de sa réponse (décision de PA du 2026-12-15).
--   3. Conversation : par défaut un message de groupe privé (conversations.quest_proposal_id), dont les participants
--      ne s'écrivent que par open_need_response_conversation et la synchronisation de la base ; au choix du
--      commanditaire, un salon de la quête (discussion_rooms, portée QUEST).
--   4. Échange découverte : une visio Jitsi dont le lien (https://meet.jit.si/ctg-<64 caractères aléatoires>) est
--      tiré par la base et lu seulement par les parties (quest_need_calls) ; les réservations confirmées d'un service
--      en ligne reçoivent le même genre de lien quand bookings.call_url est vide.
--   5. Accepter : decide_quest_proposal (mêmes personnes, même séquestre, même total) répartit les crédits demandés
--      selon les parts acceptées ; les euros ne passent pas par ce chemin. Un déclencheur refuse l'acceptation
--      tant qu'une invitation attend, qu'une répartition déclarée ne fait pas 100 ou que l'échange exigé n'a pas eu
--      lieu ; après l'acceptation, la porteuse et les co-répondants qui ont accepté entrent au registre au niveau
--      contributeur (jamais rétrogradés), sans accepter le cadre à leur place : s'il y en a un, ils lisent jusqu'à
--      l'accepter, comme tout membre.
--   6. Réaliser (la porteuse ou un co-répondant), reconnaître et marquer le besoin pourvu (le commanditaire ou les
--      responsables de la quête).
--   7. Notifications : une fonction notify_* par étape, qui ne reçoit que l'identifiant de la ligne.
--   8. « À traiter » : invitation à répondre à plusieurs, réponse à décider.
-- Le statut d'une proposition ne s'écrit plus depuis le navigateur (decide_quest_proposal seule l'accepte ou la
-- refuse) : les politiques d'origine laissaient l'auteur marquer sa proposition acceptée, et le propriétaire la
-- remettre en attente pour la payer deux fois.
--
-- Fonctions reprises en entier : propose_need_contribution (20261127210000), decide_quest_proposal (20270119130000),
-- home_pending_actions (20270119160000) et notification_fr_text (20270119170000).
-- Retour en arrière : supabase/rollbacks/20270119200000_quest_need_loop.sql. Test : supabase/tests/quest_need_loop_rls.sql.

-- ─── 1. Réglages et état du besoin ───────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.quest_needs
  ADD COLUMN IF NOT EXISTS requires_discovery_call boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS response_channel text NOT NULL DEFAULT 'conversation',
  ADD COLUMN IF NOT EXISTS response_room_id uuid REFERENCES public.discussion_rooms(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS met_at timestamptz,
  ADD COLUMN IF NOT EXISTS met_by uuid,
  ADD COLUMN IF NOT EXISTS met_proposal_id uuid REFERENCES public.quest_proposals(id) ON DELETE SET NULL;
ALTER TABLE public.quest_needs DROP CONSTRAINT IF EXISTS quest_needs_response_channel_check;
ALTER TABLE public.quest_needs ADD CONSTRAINT quest_needs_response_channel_check
  CHECK (response_channel IN ('conversation', 'room'));

-- Un salon choisi est un salon de cette quête ; « pourvu » note quand et par qui (quel que soit l'écran qui l'écrit),
-- et l'apport cité est une réponse acceptée à ce besoin.
CREATE OR REPLACE FUNCTION public.guard_quest_need_loop()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.response_channel = 'room' THEN
    IF NEW.response_room_id IS NULL OR NOT EXISTS (
         SELECT 1 FROM discussion_rooms r
         WHERE r.id = NEW.response_room_id AND upper(r.scope_type) = 'QUEST' AND r.scope_id = NEW.quest_id) THEN
      RAISE EXCEPTION 'quest_need.room_not_in_quest' USING ERRCODE = '22023',
        DETAIL = 'Choisissez un salon de cette quête';
    END IF;
  ELSE
    NEW.response_room_id := NULL;
  END IF;

  IF upper(coalesce(NEW.status, '')) = 'MET' THEN
    IF TG_OP = 'INSERT' OR upper(coalesce(OLD.status, '')) <> 'MET' THEN
      NEW.met_at := now();
      NEW.met_by := auth.uid();
    ELSE
      NEW.met_at := OLD.met_at;
      NEW.met_by := OLD.met_by;
    END IF;
  ELSE
    NEW.met_at := NULL;
    NEW.met_by := NULL;
    NEW.met_proposal_id := NULL;
  END IF;
  IF NEW.met_proposal_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.met_proposal_id IS DISTINCT FROM OLD.met_proposal_id)
     AND NOT EXISTS (SELECT 1 FROM quest_proposals p WHERE p.id = NEW.met_proposal_id AND p.need_id = NEW.id
                     AND p.status = 'ACCEPTED') THEN
    RAISE EXCEPTION 'quest_need.met_proposal_invalid' USING ERRCODE = '22023',
      DETAIL = 'L''apport cité doit être une réponse acceptée à ce besoin';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_quest_need_loop ON public.quest_needs;
CREATE TRIGGER trg_guard_quest_need_loop BEFORE INSERT OR UPDATE ON public.quest_needs
  FOR EACH ROW EXECUTE FUNCTION public.guard_quest_need_loop();

-- ─── 2. La fiche d'apport : réaliser, reconnaître ────────────────────────────────────────────────────────────────
ALTER TABLE public.quest_proposals
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivered_by uuid,
  ADD COLUMN IF NOT EXISTS recognized_at timestamptz,
  ADD COLUMN IF NOT EXISTS recognized_by uuid;

-- Ce que le navigateur ne décide pas sur une proposition : son statut une fois décidée (seule decide_quest_proposal
-- l'accepte ou la refuse), sa quête, son auteur, et les traces de réalisation et de reconnaissance. Une proposition
-- créée depuis l'écran part en attente. Les fonctions de la base (propriétaire) et le serveur ne sont pas concernés.
CREATE OR REPLACE FUNCTION public.guard_quest_proposal_writes()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'PENDING';
    NEW.delivered_at := NULL; NEW.delivered_by := NULL; NEW.recognized_at := NULL; NEW.recognized_by := NULL;
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status
     AND (upper(coalesce(NEW.status, '')) IN ('ACCEPTED', 'REJECTED') OR upper(coalesce(OLD.status, '')) <> 'PENDING') THEN
    RAISE EXCEPTION 'quest_proposal.decide_via_rpc' USING ERRCODE = '42501',
      DETAIL = 'Une proposition s''accepte ou se refuse par decide_quest_proposal, et ne revient pas en attente';
  END IF;
  IF (NEW.quest_id, NEW.proposer_type, NEW.proposer_id) IS DISTINCT FROM (OLD.quest_id, OLD.proposer_type, OLD.proposer_id)
     OR (NEW.delivered_at, NEW.delivered_by, NEW.recognized_at, NEW.recognized_by)
        IS DISTINCT FROM (OLD.delivered_at, OLD.delivered_by, OLD.recognized_at, OLD.recognized_by) THEN
    RAISE EXCEPTION 'quest_proposal.locked_fields' USING ERRCODE = '42501',
      DETAIL = 'La quête, l''auteur, la réalisation et la reconnaissance d''une proposition ne s''écrivent pas ici';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_quest_proposal_writes ON public.quest_proposals;
CREATE TRIGGER trg_guard_quest_proposal_writes BEFORE INSERT OR UPDATE ON public.quest_proposals
  FOR EACH ROW EXECUTE FUNCTION public.guard_quest_proposal_writes();

-- ─── 3. Co-répondants ────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.quest_proposal_responders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL REFERENCES public.quest_proposals(id) ON DELETE CASCADE,
  quest_id uuid NOT NULL REFERENCES public.quests(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'co' CHECK (role IN ('porteuse', 'co')),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'accepted', 'declined', 'withdrawn', 'expired')),
  -- Répartition déclarée (pourcentage), sans effet sur aucun versement.
  share_pct numeric(5,2) CHECK (share_pct IS NULL OR (share_pct >= 0 AND share_pct <= 100)),
  invited_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  UNIQUE (proposal_id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS quest_proposal_responders_one_porteuse
  ON public.quest_proposal_responders (proposal_id) WHERE role = 'porteuse';
CREATE INDEX IF NOT EXISTS quest_proposal_responders_user ON public.quest_proposal_responders (user_id, status);
ALTER TABLE public.quest_proposal_responders ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.quest_proposal_responders FROM PUBLIC, anon, authenticated;

-- ─── 4. Échange découverte ───────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.quest_need_calls (
  proposal_id uuid PRIMARY KEY REFERENCES public.quest_proposals(id) ON DELETE CASCADE,
  call_url text NOT NULL,
  scheduled_at timestamptz NOT NULL,
  scheduled_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.quest_need_calls ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.quest_need_calls FROM PUBLIC, anon, authenticated;

-- Un lien de visio Jitsi impossible à deviner : 64 caractères hexadécimaux tirés de deux UUID v4 (244 bits aléatoires).
CREATE OR REPLACE FUNCTION public.jitsi_room_url()
RETURNS text LANGUAGE sql VOLATILE SET search_path = public AS $$
  SELECT 'https://meet.jit.si/ctg-' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
$$;

-- ─── 5. Qui est qui autour d'une réponse ─────────────────────────────────────────────────────────────────────────
-- Qui décide d'une proposition : exactement la règle de decide_quest_proposal (la personne qui a créé la quête, un·e
-- admin de la plateforme, un·e admin de la guilde hôte). Sert à l'« À traiter » et aux écrans, jamais à décider.
CREATE OR REPLACE FUNCTION public.quest_proposal_decider(_quest_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND EXISTS (
    SELECT 1 FROM quests q WHERE q.id = _quest_id AND (
      q.created_by_user_id = _uid
      OR public.has_role(_uid, 'admin')
      OR EXISTS (SELECT 1 FROM guild_members gm
                 WHERE gm.user_id = _uid AND upper(gm.role::text) = 'ADMIN'
                   AND gm.guild_id = coalesce(q.guild_id, (SELECT h.entity_id FROM quest_hosts h
                                                           WHERE h.quest_id = q.id AND upper(h.entity_type::text) = 'GUILD' LIMIT 1)))))
$$;

-- La porteuse : l'autrice d'une proposition faite en son nom propre.
CREATE OR REPLACE FUNCTION public.need_response_porteuse(_proposal_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN upper(p.proposer_type) = 'USER' THEN public.notification_uuid(p.proposer_id) END
  FROM quest_proposals p WHERE p.id = _proposal_id
$$;

-- Responsables de la réponse : les responsables de la quête (créatrice, leads du registre, admins des entités qui la
-- portent), qui décide, et le commanditaire (la personne qui a exprimé le besoin).
CREATE OR REPLACE FUNCTION public.need_response_is_manager(_proposal_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND EXISTS (
    SELECT 1 FROM quest_proposals p
    WHERE p.id = _proposal_id AND (
      public.is_quest_admin(p.quest_id, _uid)
      OR public.quest_proposal_decider(p.quest_id, _uid)
      OR EXISTS (SELECT 1 FROM quest_needs n WHERE n.id = p.need_id AND n.created_by_user_id = _uid)))
$$;

-- Les mêmes, en liste (comptes d'agent exclus), pour la conversation et les notifications.
CREATE OR REPLACE FUNCTION public.need_response_managers(_proposal_id uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(DISTINCT s.u), '{}')
  FROM (
    SELECT unnest(public.quest_admin_user_ids(p.quest_id)) AS u FROM quest_proposals p WHERE p.id = _proposal_id
    UNION
    SELECT qp.user_id FROM quest_proposals p JOIN quest_participants qp ON qp.quest_id = p.quest_id
    WHERE p.id = _proposal_id AND qp.access_level = 'lead' AND (qp.ends_at IS NULL OR qp.ends_at > now())
    UNION
    SELECT n.created_by_user_id FROM quest_proposals p JOIN quest_needs n ON n.id = p.need_id WHERE p.id = _proposal_id
  ) s
  JOIN profiles pr ON pr.user_id = s.u
  WHERE s.u IS NOT NULL AND NOT coalesce(pr.is_agent, false)
$$;

-- Les personnes engagées dans la réponse : la porteuse et les co-répondants qui ont accepté.
CREATE OR REPLACE FUNCTION public.need_response_engaged(_proposal_id uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(DISTINCT s.u), '{}')
  FROM (
    SELECT public.need_response_porteuse(_proposal_id) AS u
    UNION
    SELECT r.user_id FROM quest_proposal_responders r
    WHERE r.proposal_id = _proposal_id AND r.role = 'co' AND r.status = 'accepted'
  ) s
  WHERE s.u IS NOT NULL
$$;

-- Place d'une personne : porteuse, co-répondant (accepté), invité·e (pas encore répondu), responsable, ou rien.
CREATE OR REPLACE FUNCTION public.need_response_role(_proposal_id uuid, _uid uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN _uid IS NULL THEN NULL
    WHEN public.need_response_porteuse(_proposal_id) = _uid THEN 'porteuse'
    WHEN EXISTS (SELECT 1 FROM quest_proposal_responders r WHERE r.proposal_id = _proposal_id AND r.user_id = _uid
                   AND r.role = 'co' AND r.status = 'accepted') THEN 'co'
    WHEN EXISTS (SELECT 1 FROM quest_proposal_responders r WHERE r.proposal_id = _proposal_id AND r.user_id = _uid
                   AND r.role = 'co' AND r.status = 'invited') THEN 'invited'
    WHEN public.need_response_is_manager(_proposal_id, _uid) THEN 'manager'
  END
$$;

DROP POLICY IF EXISTS "Co-répondants : parties de la réponse" ON public.quest_proposal_responders;
CREATE POLICY "Co-répondants : parties de la réponse" ON public.quest_proposal_responders FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.need_response_role(proposal_id, auth.uid()) IN ('porteuse', 'co', 'manager'));

DROP POLICY IF EXISTS "Échange découverte : parties engagées" ON public.quest_need_calls;
CREATE POLICY "Échange découverte : parties engagées" ON public.quest_need_calls FOR SELECT TO authenticated
  USING (public.need_response_role(proposal_id, auth.uid()) IN ('porteuse', 'co', 'manager'));

-- ─── 6. Conversation de la réponse ───────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS quest_proposal_id uuid REFERENCES public.quest_proposals(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS conversations_quest_proposal_idx
  ON public.conversations (quest_proposal_id) WHERE quest_proposal_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.is_need_response_conversation(p_conversation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM conversations c WHERE c.id = p_conversation_id AND c.quest_proposal_id IS NOT NULL);
$$;

-- Ni création ni ajout de participants depuis l'écran : seulement par les fonctions ci-dessous (cp_insert_restricted
-- laisserait sinon un participant y inviter n'importe qui).
DROP POLICY IF EXISTS "conv_insert_not_need_response" ON public.conversations;
CREATE POLICY "conv_insert_not_need_response" ON public.conversations AS RESTRICTIVE FOR INSERT TO authenticated, anon
  WITH CHECK (quest_proposal_id IS NULL);
DROP POLICY IF EXISTS "cp_insert_not_need_response" ON public.conversation_participants;
-- Pour les comptes : is_need_response_conversation n'est exécutable que par authenticated.
CREATE POLICY "cp_insert_not_need_response" ON public.conversation_participants AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT public.is_need_response_conversation(conversation_id));
-- Pour anon, sans appel de fonction (Postgres vérifie EXECUTE avant de lire la ligne) : aucun ajout de participant.
DROP POLICY IF EXISTS "cp_insert_anon_refused" ON public.conversation_participants;
CREATE POLICY "cp_insert_anon_refused" ON public.conversation_participants AS RESTRICTIVE FOR INSERT TO anon
  WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.keep_conversation_quest_proposal()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.quest_proposal_id IS DISTINCT FROM OLD.quest_proposal_id AND current_user IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'need_response.conversation_locked' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_keep_conversation_quest_proposal ON public.conversations;
CREATE TRIGGER trg_keep_conversation_quest_proposal BEFORE UPDATE OF quest_proposal_id ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.keep_conversation_quest_proposal();

-- Participants : les personnes engagées et les responsables, ni plus ni moins (un co-répondant qui se retire, un lead
-- qui ne l'est plus en sortent).
CREATE OR REPLACE FUNCTION public.need_response_sync_conversation(_proposal_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_conv uuid;
  v_people uuid[];
BEGIN
  SELECT c.id INTO v_conv FROM conversations c WHERE c.quest_proposal_id = _proposal_id;
  IF v_conv IS NULL THEN RETURN NULL; END IF;
  v_people := ARRAY(SELECT DISTINCT u FROM unnest(public.need_response_engaged(_proposal_id) || public.need_response_managers(_proposal_id)) u
                    WHERE u IS NOT NULL);
  INSERT INTO conversation_participants (conversation_id, user_id)
  SELECT v_conv, u FROM unnest(v_people) u
  ON CONFLICT (conversation_id, user_id) DO NOTHING;
  DELETE FROM conversation_participants cp WHERE cp.conversation_id = v_conv AND NOT (cp.user_id = ANY (v_people));
  RETURN v_conv;
END $$;

-- Ouvrir l'échange d'une réponse (porteuse, co-répondant, responsable). Le commanditaire a pu choisir un salon de la
-- quête : on renvoie alors le salon, sans rien créer ni ouvrir à personne (le salon garde ses propres règles).
CREATE OR REPLACE FUNCTION public.open_need_response_conversation(p_proposal_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  p record;
  v_conv uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT pr.id, pr.quest_id, pr.title, n.title AS need_title, coalesce(n.response_channel, 'conversation') AS channel,
         n.response_room_id
    INTO p
    FROM quest_proposals pr LEFT JOIN quest_needs n ON n.id = pr.need_id
    WHERE pr.id = p_proposal_id;
  IF NOT FOUND OR coalesce(public.need_response_role(p_proposal_id, v_uid), 'invited') = 'invited' THEN
    RAISE EXCEPTION 'need_response.not_party' USING ERRCODE = '42501';
  END IF;
  IF p.channel = 'room' AND p.response_room_id IS NOT NULL THEN
    RETURN jsonb_build_object('channel', 'room', 'quest_id', p.quest_id, 'room_id', p.response_room_id);
  END IF;
  SELECT c.id INTO v_conv FROM conversations c WHERE c.quest_proposal_id = p.id;
  IF v_conv IS NULL THEN
    INSERT INTO conversations (title, is_group, created_by, quest_proposal_id)
    VALUES (left(coalesce(p.need_title, p.title), 120), true, v_uid, p.id)
    ON CONFLICT (quest_proposal_id) WHERE quest_proposal_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_conv;
    IF v_conv IS NULL THEN SELECT c.id INTO v_conv FROM conversations c WHERE c.quest_proposal_id = p.id; END IF;
  END IF;
  PERFORM public.need_response_sync_conversation(p.id);
  RETURN jsonb_build_object('channel', 'conversation', 'conversation_id', v_conv);
END $$;

-- ─── 7. Répondre, seul ou à plusieurs ────────────────────────────────────────────────────────────────────────────
-- propose_need_contribution repris en entier de 20261127210000 : un besoin que l'on voit (contenu de la quête, ou
-- besoin public sur sa face) ; la notification passe par notify_need_response (clés notif.*), plus par une phrase
-- écrite ici.
CREATE OR REPLACE FUNCTION public.propose_need_contribution(
  p_need_id uuid,
  p_title text,
  p_description text DEFAULT NULL,
  p_currency text DEFAULT 'CREDITS',
  p_requested_credits numeric DEFAULT 0,
  p_requested_fiat numeric DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_need record;
  v_quest record;
  v_id uuid;
  v_sent jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF coalesce(btrim(p_title), '') = '' OR length(p_title) > 160 THEN RAISE EXCEPTION 'Invalid title'; END IF;
  IF length(coalesce(p_description, '')) > 2000 THEN RAISE EXCEPTION 'Description too long'; END IF;
  IF p_currency NOT IN ('CREDITS', 'FIAT', 'BOTH') THEN RAISE EXCEPTION 'Invalid currency'; END IF;
  IF coalesce(p_requested_credits, 0) < 0 OR coalesce(p_requested_fiat, 0) < 0 THEN RAISE EXCEPTION 'Invalid amount'; END IF;

  SELECT * INTO v_need FROM quest_needs WHERE id = p_need_id;
  IF NOT FOUND OR upper(coalesce(v_need.status, 'OPEN')) NOT IN ('OPEN', 'ACTIVE', 'IN_PROGRESS') THEN
    RAISE EXCEPTION 'This need is no longer open';
  END IF;
  SELECT id, title, created_by_user_id, guild_id INTO v_quest FROM quests
   WHERE id = v_need.quest_id AND is_deleted = false AND coalesce(is_draft, false) = false;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quest not found'; END IF;
  -- Un besoin que l'on ne voit pas n'existe pas (quête réservée : demande d'accès depuis sa fiche).
  IF NOT (public.can_access_quest(v_quest.id) OR (v_need.is_public AND public.can_view_quest(v_quest.id))) THEN
    RAISE EXCEPTION 'Quest not found';
  END IF;

  SELECT id INTO v_id FROM quest_proposals
   WHERE need_id = p_need_id AND proposer_id = v_uid::text AND proposer_type = 'USER' AND status = 'PENDING' LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE quest_proposals
       SET title = btrim(p_title), description = nullif(btrim(coalesce(p_description, '')), ''),
           requested_currency = p_currency,
           requested_credits = CASE WHEN p_currency <> 'FIAT' THEN coalesce(p_requested_credits, 0) ELSE 0 END,
           requested_fiat = CASE WHEN p_currency <> 'CREDITS' THEN coalesce(p_requested_fiat, 0) ELSE 0 END,
           updated_at = now()
     WHERE id = v_id;
    RETURN jsonb_build_object('proposal_id', v_id, 'notified', 0, 'relayed_to_platform', false, 'updated', true);
  END IF;

  INSERT INTO quest_proposals (quest_id, proposer_type, proposer_id, title, description, requested_currency,
                               requested_credits, requested_fiat, need_id, status)
  VALUES (v_quest.id, 'USER', v_uid::text, btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''), p_currency,
          CASE WHEN p_currency <> 'FIAT' THEN coalesce(p_requested_credits, 0) ELSE 0 END,
          CASE WHEN p_currency <> 'CREDITS' THEN coalesce(p_requested_fiat, 0) ELSE 0 END,
          p_need_id, 'PENDING')
  RETURNING id INTO v_id;

  v_sent := public.notify_need_response(v_id);
  RETURN jsonb_build_object('proposal_id', v_id, 'notified', coalesce((v_sent->>'inserted')::int, 0),
                            'relayed_to_platform', coalesce((v_sent->>'relayed')::boolean, false), 'updated', false);
END;
$$;

-- La porteuse invite un co-répondant (n'importe quel compte, freelance compris). Personne n'est engagé avant d'avoir
-- accepté. Une quête réservée à son équipe ne se montre pas à quelqu'un qui ne la voit pas. Dix co-répondants au plus.
CREATE OR REPLACE FUNCTION public.invite_need_coresponder(p_proposal_id uuid, p_user_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  p record;
  r record;
  v_id uuid;
  v_exists boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM quest_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND OR public.need_response_porteuse(p_proposal_id) IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'need_response.porteuse_only' USING ERRCODE = '42501';
  END IF;
  IF p.status <> 'PENDING' THEN RAISE EXCEPTION 'need_response.closed' USING ERRCODE = '22023'; END IF;
  IF p_user_id IS NULL OR p_user_id = v_uid
     OR NOT EXISTS (SELECT 1 FROM profiles pr WHERE pr.user_id = p_user_id AND NOT coalesce(pr.is_agent, false)) THEN
    RAISE EXCEPTION 'need_response.invalid_person' USING ERRCODE = '22023';
  END IF;
  IF public.quest_effective_access(p.quest_id)->>'mode' = 'hidden' AND public.quest_access_level(p.quest_id, p_user_id) = 'none' THEN
    RAISE EXCEPTION 'need_response.hidden_quest' USING ERRCODE = '42501';
  END IF;

  INSERT INTO quest_proposal_responders (proposal_id, quest_id, user_id, role, status, invited_by, responded_at)
  VALUES (p.id, p.quest_id, v_uid, 'porteuse', 'accepted', v_uid, now())
  ON CONFLICT (proposal_id, user_id) DO NOTHING;

  SELECT * INTO r FROM quest_proposal_responders WHERE proposal_id = p.id AND user_id = p_user_id;
  v_exists := FOUND;
  IF v_exists THEN
    IF r.status IN ('invited', 'accepted') THEN RETURN r.id; END IF;
    IF r.status = 'declined' THEN RAISE EXCEPTION 'need_response.declined' USING ERRCODE = '22023'; END IF;
  END IF;
  IF (SELECT count(*) FROM quest_proposal_responders WHERE proposal_id = p.id AND role = 'co'
        AND status IN ('invited', 'accepted')) >= 10 THEN
    RAISE EXCEPTION 'need_response.too_many' USING ERRCODE = '22023';
  END IF;
  IF v_exists THEN
    UPDATE quest_proposal_responders SET status = 'invited', share_pct = NULL, invited_by = v_uid, created_at = now(),
      responded_at = NULL
      WHERE id = r.id RETURNING id INTO v_id;
  ELSE
    INSERT INTO quest_proposal_responders (proposal_id, quest_id, user_id, role, status, invited_by)
    VALUES (p.id, p.quest_id, p_user_id, 'co', 'invited', v_uid) RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END $$;

-- La personne invitée répond (accepter l'engage dans la réponse et l'ouvre à sa conversation).
CREATE OR REPLACE FUNCTION public.answer_need_coresponder_invitation(p_responder_id uuid, p_accept boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  r record;
  v_status text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF p_accept IS NULL THEN RAISE EXCEPTION 'need_response.answer_required' USING ERRCODE = '22023'; END IF;
  SELECT * INTO r FROM quest_proposal_responders WHERE id = p_responder_id AND user_id = v_uid AND role = 'co' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'need_response.not_found' USING ERRCODE = 'P0002'; END IF;
  IF r.status <> 'invited' THEN RAISE EXCEPTION 'need_response.already_answered' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM quest_proposals p WHERE p.id = r.proposal_id AND p.status = 'PENDING') THEN
    RAISE EXCEPTION 'need_response.closed' USING ERRCODE = '22023';
  END IF;
  v_status := CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END;
  UPDATE quest_proposal_responders
     SET status = v_status, responded_at = now(), share_pct = CASE WHEN p_accept THEN share_pct END
   WHERE id = r.id;
  PERFORM public.need_response_sync_conversation(r.proposal_id);
  RETURN v_status;
END $$;

-- Retirer un co-répondant (la porteuse) ou se retirer soi-même, tant que la réponse attend.
CREATE OR REPLACE FUNCTION public.withdraw_need_coresponder(p_responder_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  r record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM quest_proposal_responders WHERE id = p_responder_id AND role = 'co' FOR UPDATE;
  IF NOT FOUND OR NOT (r.user_id = v_uid OR public.need_response_porteuse(r.proposal_id) = v_uid) THEN
    RAISE EXCEPTION 'need_response.not_found' USING ERRCODE = 'P0002';
  END IF;
  IF r.status NOT IN ('invited', 'accepted')
     OR NOT EXISTS (SELECT 1 FROM quest_proposals p WHERE p.id = r.proposal_id AND p.status = 'PENDING') THEN
    RAISE EXCEPTION 'need_response.closed' USING ERRCODE = '22023';
  END IF;
  UPDATE quest_proposal_responders SET status = 'withdrawn', share_pct = NULL, responded_at = now() WHERE id = r.id;
  PERFORM public.need_response_sync_conversation(r.proposal_id);
END $$;

-- Parts proposées par la porteuse : un pourcentage pour elle et pour chaque co-répondant invité ou engagé, total 100 ;
-- vide efface. Les crédits se répartissent selon elles à l'acceptation (decide_quest_proposal). Une part qui change
-- (ou des parts effacées) remet chaque co-répondant engagé en attente : il réaccepte, avec sa nouvelle part sous les
-- yeux. Rend les invitations à renvoyer (notify_need_response_invitation, une par ligne).
CREATE OR REPLACE FUNCTION public.set_need_response_shares(p_proposal_id uuid, p_shares jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  p record;
  kv record;
  v_pct numeric;
  v_total numeric := 0;
  v_user uuid;
  v_before jsonb;
  v_after jsonb;
  v_reconfirm uuid[] := '{}';
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM quest_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND OR public.need_response_porteuse(p_proposal_id) IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'need_response.porteuse_only' USING ERRCODE = '42501';
  END IF;
  IF p.status <> 'PENDING' THEN RAISE EXCEPTION 'need_response.closed' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(jsonb_object_agg(r.user_id::text, r.share_pct), '{}') INTO v_before
    FROM quest_proposal_responders r WHERE r.proposal_id = p.id AND r.status IN ('invited', 'accepted');
  IF p_shares IS NULL OR p_shares = '{}'::jsonb THEN
    UPDATE quest_proposal_responders SET share_pct = NULL WHERE proposal_id = p.id;
  ELSE
  IF jsonb_typeof(p_shares) <> 'object' THEN RAISE EXCEPTION 'need_response.shares_invalid' USING ERRCODE = '22023'; END IF;

  INSERT INTO quest_proposal_responders (proposal_id, quest_id, user_id, role, status, invited_by, responded_at)
  VALUES (p.id, p.quest_id, v_uid, 'porteuse', 'accepted', v_uid, now())
  ON CONFLICT (proposal_id, user_id) DO NOTHING;

  -- Chaque personne active a une part, et seulement elles.
  IF (SELECT count(*) FROM jsonb_object_keys(p_shares)) <> (SELECT count(*) FROM quest_proposal_responders
        WHERE proposal_id = p.id AND status IN ('invited', 'accepted')) THEN
    RAISE EXCEPTION 'need_response.shares_incomplete' USING ERRCODE = '22023';
  END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each(p_shares) e LOOP
    BEGIN
      v_user := kv.key::uuid;
      v_pct := (kv.value #>> '{}')::numeric;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'need_response.shares_invalid' USING ERRCODE = '22023';
    END;
    IF v_pct IS NULL OR v_pct < 0 OR v_pct > 100 OR NOT EXISTS (SELECT 1 FROM quest_proposal_responders
         WHERE proposal_id = p.id AND user_id = v_user AND status IN ('invited', 'accepted')) THEN
      RAISE EXCEPTION 'need_response.shares_invalid' USING ERRCODE = '22023';
    END IF;
    v_total := v_total + round(v_pct, 2);
  END LOOP;
  IF v_total <> 100 THEN RAISE EXCEPTION 'need_response.shares_total' USING ERRCODE = '22023'; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each(p_shares) e LOOP
    UPDATE quest_proposal_responders SET share_pct = round((kv.value #>> '{}')::numeric, 2)
     WHERE proposal_id = p.id AND user_id = kv.key::uuid;
  END LOOP;
  END IF;

  -- Les parts ont changé : chaque co-répondant engagé réaccepte (sa part acceptée n'est plus celle proposée).
  SELECT coalesce(jsonb_object_agg(r.user_id::text, r.share_pct), '{}') INTO v_after
    FROM quest_proposal_responders r WHERE r.proposal_id = p.id AND r.status IN ('invited', 'accepted');
  IF v_after IS DISTINCT FROM v_before THEN
    WITH back AS (
      UPDATE quest_proposal_responders SET status = 'invited', responded_at = NULL, invited_by = v_uid, created_at = now()
       WHERE proposal_id = p.id AND role = 'co' AND status = 'accepted'
      RETURNING id)
    SELECT coalesce(array_agg(id), '{}') INTO v_reconfirm FROM back;
    PERFORM public.need_response_sync_conversation(p.id);
  END IF;
  RETURN jsonb_build_object('reconfirm', to_jsonb(v_reconfirm));
END $$;

-- ─── 8. Échange découverte ───────────────────────────────────────────────────────────────────────────────────────
-- Programmer (ou déplacer) la visio : la porteuse ou un responsable, tant que la réponse attend. Le lien est tiré une
-- fois par la base et reste le même si la date change.
CREATE OR REPLACE FUNCTION public.schedule_need_discovery_call(p_proposal_id uuid, p_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  c record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  v_role := public.need_response_role(p_proposal_id, v_uid);
  IF v_role IS NULL OR v_role NOT IN ('porteuse', 'manager') THEN
    RAISE EXCEPTION 'need_response.not_party' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM quest_proposals p WHERE p.id = p_proposal_id AND p.status = 'PENDING') THEN
    RAISE EXCEPTION 'need_response.closed' USING ERRCODE = '22023';
  END IF;
  IF p_at IS NULL OR p_at < now() - interval '1 hour' OR p_at > now() + interval '1 year' THEN
    RAISE EXCEPTION 'need_response.call_date_invalid' USING ERRCODE = '22023';
  END IF;
  INSERT INTO quest_need_calls (proposal_id, call_url, scheduled_at, scheduled_by)
  VALUES (p_proposal_id, public.jitsi_room_url(), p_at, v_uid)
  ON CONFLICT (proposal_id) DO UPDATE SET scheduled_at = EXCLUDED.scheduled_at, scheduled_by = EXCLUDED.scheduled_by,
    updated_at = now()
  RETURNING call_url, scheduled_at INTO c;
  RETURN jsonb_build_object('call_url', c.call_url, 'scheduled_at', c.scheduled_at);
END $$;

-- ─── 9. Accepter : conditions, puis inscription au registre ──────────────────────────────────────────────────────
-- Avant que decide_quest_proposal n'accepte (elle reste seule juge de qui décide et de ce qui se paie) : chaque
-- invitation a reçu sa réponse, une répartition déclarée fait 100 entre les personnes engagées, et l'échange
-- découverte exigé par le commanditaire a eu lieu (sa date est passée).
CREATE OR REPLACE FUNCTION public.quest_proposal_accept_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (OLD.status = 'PENDING' AND NEW.status = 'ACCEPTED') THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM quest_proposal_responders WHERE proposal_id = NEW.id AND role = 'co' AND status = 'invited') THEN
    RAISE EXCEPTION 'need_response.invitations_pending' USING ERRCODE = '22023',
      DETAIL = 'Chaque co-répondant invité doit d''abord accepter ou refuser';
  END IF;
  IF EXISTS (SELECT 1 FROM quest_proposal_responders WHERE proposal_id = NEW.id AND share_pct IS NOT NULL)
     AND (EXISTS (SELECT 1 FROM quest_proposal_responders WHERE proposal_id = NEW.id AND status = 'accepted' AND share_pct IS NULL)
          OR (SELECT coalesce(sum(share_pct), 0) FROM quest_proposal_responders
              WHERE proposal_id = NEW.id AND status = 'accepted') <> 100) THEN
    RAISE EXCEPTION 'need_response.shares_incomplete' USING ERRCODE = '22023',
      DETAIL = 'La répartition déclarée ne fait pas 100 % entre les personnes engagées';
  END IF;
  IF NEW.need_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM quest_needs n WHERE n.id = NEW.need_id AND n.requires_discovery_call)
     AND NOT EXISTS (SELECT 1 FROM quest_need_calls c WHERE c.proposal_id = NEW.id AND c.scheduled_at <= now()) THEN
    RAISE EXCEPTION 'need_response.discovery_call_required' USING ERRCODE = '22023',
      DETAIL = 'Ce besoin demande un échange découverte avant d''accepter';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_quest_proposal_accept_gate ON public.quest_proposals;
CREATE TRIGGER trg_quest_proposal_accept_gate BEFORE UPDATE OF status ON public.quest_proposals
  FOR EACH ROW EXECUTE FUNCTION public.quest_proposal_accept_gate();

-- Inscrire une personne au registre au niveau contributeur, comme set_quest_register_entry, sans jamais rétrograder
-- (équipe, lead ou responsable gardent leur niveau). Le cadre n'est pas accepté à sa place : s'il y en a un, elle lit
-- jusqu'à l'accepter (quest_member_read_only).
CREATE OR REPLACE FUNCTION public.need_response_register(_quest_id uuid, _user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _user_id IS NULL OR public.is_quest_admin(_quest_id, _user_id) OR public.quest_register_level(_quest_id, _user_id) >= 3 THEN
    RETURN;
  END IF;
  PERFORM set_config('ctg.quest_cadre_rpc', 'on', true);
  UPDATE quest_participants SET status = 'ACCEPTED', access_level = 'contributeur', ends_at = NULL
   WHERE quest_id = _quest_id AND user_id = _user_id;
  IF NOT FOUND THEN
    INSERT INTO quest_participants (quest_id, user_id, role, status, access_level)
    VALUES (_quest_id, _user_id, 'COLLABORATOR', 'ACCEPTED', 'contributeur');
  END IF;
  PERFORM set_config('ctg.quest_cadre_rpc', 'off', true);
END $$;

-- Après la décision (ou le retrait de la proposition) : les invitations restées sans réponse se ferment ; une réponse
-- acceptée inscrit la porteuse et chaque co-répondant engagé.
CREATE OR REPLACE FUNCTION public.quest_proposal_after_decision()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid;
BEGIN
  IF OLD.status <> 'PENDING' OR NEW.status = 'PENDING' THEN RETURN NULL; END IF;
  UPDATE quest_proposal_responders SET status = 'expired', responded_at = now()
   WHERE proposal_id = NEW.id AND status = 'invited';
  IF NEW.status = 'ACCEPTED' THEN
    FOREACH v_user IN ARRAY public.need_response_engaged(NEW.id) LOOP
      PERFORM public.need_response_register(NEW.quest_id, v_user);
    END LOOP;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_quest_proposal_after_decision ON public.quest_proposals;
CREATE TRIGGER trg_quest_proposal_after_decision AFTER UPDATE OF status ON public.quest_proposals
  FOR EACH ROW EXECUTE FUNCTION public.quest_proposal_after_decision();

-- decide_quest_proposal repris en entier de 20270119130000 : mêmes personnes qui décident, même séquestre, même total,
-- mêmes XP (à la porteuse) ; seuls changent la répartition des crédits d'une réponse à plusieurs selon les parts
-- acceptées, et le refus qu'un co-répondant engagé accepte la réponse dont il fait partie.
CREATE OR REPLACE FUNCTION public.decide_quest_proposal(p_proposal_id uuid, p_decision text, p_actor uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_server boolean := auth.uid() IS NULL AND coalesce(auth.role(), '') = 'service_role';
  v_actor uuid;
  p record;
  q record;
  v_guild uuid;
  v_credits integer := 0;
  v_euros numeric := 0;
  v_escrow integer;
  v_left integer := 0;
  v_part integer;
  v_split jsonb := '{}'::jsonb;
  s record;
BEGIN
  IF p_decision NOT IN ('accept', 'reject') THEN RAISE EXCEPTION 'Invalid decision' USING ERRCODE = '22023'; END IF;
  IF v_uid IS NULL AND NOT v_server THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;

  SELECT * INTO p FROM quest_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Proposal not found' USING ERRCODE = 'P0002'; END IF;
  -- La quête est verrouillée : son séquestre ne bouge pas entre la lecture et le débit.
  SELECT id, title, created_by_user_id, guild_id, coalesce(escrow_credits, 0) AS escrow_credits INTO q
  FROM quests WHERE id = p.quest_id FOR UPDATE;
  v_guild := coalesce(q.guild_id, (SELECT h.entity_id FROM quest_hosts h
                                   WHERE h.quest_id = q.id AND upper(h.entity_type::text) = 'GUILD' LIMIT 1));

  IF v_server THEN
    v_actor := p_actor;
  ELSE
    v_actor := v_uid;
    IF NOT (q.created_by_user_id = v_uid OR public.has_role(v_uid, 'admin')
            OR EXISTS (SELECT 1 FROM guild_members gm WHERE gm.guild_id = v_guild AND gm.user_id = v_uid
                       AND upper(gm.role::text) = 'ADMIN')) THEN
      RAISE EXCEPTION 'Only the quest owner or a guild admin can decide' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF p.status <> 'PENDING' THEN RAISE EXCEPTION 'Proposal already decided' USING ERRCODE = 'P0001'; END IF;

  -- Ni la porteuse ni un co-répondant engagé n'acceptent leur propre réponse (20270119200000).
  IF p_decision = 'accept' AND NOT v_server AND ((p.proposer_type = 'USER' AND p.proposer_id = v_uid::text)
       OR v_uid = ANY (public.need_response_engaged(p.id))) THEN
    RAISE EXCEPTION 'quest_proposal.self_accept' USING ERRCODE = '42501',
      DETAIL = 'Une proposition s''accepte par quelqu''un d''autre que son auteur';
  END IF;

  IF p_decision = 'accept' AND p.proposer_type = 'USER' AND p.proposer_id ~* '^[0-9a-f-]{36}$' THEN
    v_credits := greatest(coalesce(p.requested_credits, 0), 0);
    IF v_credits > q.escrow_credits THEN
      RAISE EXCEPTION 'quest_escrow.credits_insufficient' USING ERRCODE = '22023',
        DETAIL = format('Séquestre de la quête : %s crédits, demandés : %s', q.escrow_credits, v_credits);
    END IF;
  END IF;

  UPDATE quest_proposals SET status = CASE WHEN p_decision = 'accept' THEN 'ACCEPTED' ELSE 'REJECTED' END, updated_at = now()
  WHERE id = p.id;

  IF p.proposer_type = 'USER' AND p.proposer_id ~* '^[0-9a-f-]{36}$' THEN
    IF p_decision = 'accept' THEN
      v_euros := greatest(coalesce(p.requested_fiat, 0), 0);
      IF v_credits > 0 THEN
        PERFORM set_config('ctg.quest_escrow_rpc', 'on', true);
        UPDATE quests SET escrow_credits = escrow_credits - v_credits WHERE id = q.id
        RETURNING escrow_credits INTO v_escrow;
        PERFORM set_config('ctg.quest_escrow_rpc', '', true);
        -- Réponse à plusieurs (20270119200000, décision de PA du 2026-12-15) : les crédits se répartissent selon les
        -- parts que chacun a acceptées (quest_proposal_accept_gate vient de vérifier qu'elles font 100 entre les
        -- personnes engagées). Chaque part est arrondie à l'entier inférieur ; la porteuse reçoit la sienne et le reste
        -- de l'arrondi. Sans répartition déclarée, tout va à la porteuse, comme avant. Même total, même séquestre.
        v_left := v_credits;
        FOR s IN SELECT r.user_id, r.share_pct FROM quest_proposal_responders r
                 WHERE r.proposal_id = p.id AND r.role = 'co' AND r.status = 'accepted' AND r.share_pct IS NOT NULL
                   AND r.user_id <> p.proposer_id::uuid
                 ORDER BY r.created_at, r.user_id LOOP
          v_part := floor(v_credits * s.share_pct / 100)::integer;
          IF v_part > 0 THEN
            INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
            VALUES (s.user_id, 'QUEST_REWARD', v_part, 'QUEST_PROPOSAL_ACCEPTED', 'quest', q.id::text);
            UPDATE profiles SET credits_balance = coalesce(credits_balance, 0) + v_part WHERE user_id = s.user_id;
            v_left := v_left - v_part;
            v_split := v_split || jsonb_build_object(s.user_id::text, v_part);
          END IF;
        END LOOP;
        IF v_left > 0 THEN
          INSERT INTO credit_transactions (user_id, type, amount, source, related_entity_type, related_entity_id)
          VALUES (p.proposer_id::uuid, 'QUEST_REWARD', v_left, 'QUEST_PROPOSAL_ACCEPTED', 'quest', q.id::text);
          UPDATE profiles SET credits_balance = coalesce(credits_balance, 0) + v_left WHERE user_id = p.proposer_id::uuid;
        END IF;
        v_split := v_split || jsonb_build_object(p.proposer_id, v_left);
      END IF;
      -- XP de la personne aidante (20, PROPOSAL_ACCEPTED), comme l'écran.
      IF v_actor IS NOT NULL THEN
        BEGIN
          PERFORM public.grant_user_xp(p.proposer_id::uuid, 'PROPOSAL_ACCEPTED', 20, NULL, NULL, 'Quest', q.id::text);
        EXCEPTION WHEN OTHERS THEN
          RAISE WARNING 'decide_quest_proposal: XP non attribuée (%)', SQLERRM;
        END;
      END IF;
    END IF;
    INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
    VALUES (p.proposer_id::uuid,
            CASE WHEN p_decision = 'accept' THEN 'QUEST_PROPOSAL_ACCEPTED' ELSE 'QUEST_PROPOSAL_REJECTED' END,
            CASE WHEN p_decision = 'accept' THEN 'Proposition acceptée' ELSE 'Proposition non retenue' END,
            '« ' || p.title || ' » (' || q.title || ') '
              || CASE WHEN p_decision = 'accept' THEN 'a été acceptée.' ELSE 'n''a pas été retenue cette fois-ci.' END
              || CASE WHEN v_left > 0 THEN ' ' || v_left || ' crédits vous ont été versés.' ELSE '' END
              || CASE WHEN v_euros > 0 THEN ' Les ' || v_euros || ' € demandés se règlent directement avec l''équipe.' ELSE '' END,
            'QUEST', q.id, '/quests/' || q.id::text);
  END IF;

  RETURN jsonb_build_object('proposal_id', p.id, 'status', CASE WHEN p_decision = 'accept' THEN 'ACCEPTED' ELSE 'REJECTED' END,
                            'credits_granted', v_credits, 'credits_split', v_split, 'fiat_to_follow', v_euros,
                            'escrow_credits', coalesce(v_escrow, q.escrow_credits));
END;
$$;

-- ─── 10. Réaliser, reconnaître, pourvoir ─────────────────────────────────────────────────────────────────────────
-- La porteuse ou un co-répondant engagé indique que l'apport est réalisé.
CREATE OR REPLACE FUNCTION public.mark_need_contribution_delivered(p_proposal_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF coalesce(public.need_response_role(p_proposal_id, v_uid), '') NOT IN ('porteuse', 'co') THEN
    RAISE EXCEPTION 'need_response.not_party' USING ERRCODE = '42501';
  END IF;
  UPDATE quest_proposals SET delivered_at = coalesce(delivered_at, now()), delivered_by = coalesce(delivered_by, v_uid)
   WHERE id = p_proposal_id AND status = 'ACCEPTED';
  IF NOT FOUND THEN RAISE EXCEPTION 'need_response.not_accepted' USING ERRCODE = '22023'; END IF;
END $$;

-- Le commanditaire ou un responsable reconnaît l'apport (jamais la porteuse elle-même). Aucun versement.
CREATE OR REPLACE FUNCTION public.recognize_need_contribution(p_proposal_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF NOT public.need_response_is_manager(p_proposal_id, v_uid) OR public.need_response_porteuse(p_proposal_id) = v_uid THEN
    RAISE EXCEPTION 'need_response.managers_only' USING ERRCODE = '42501';
  END IF;
  UPDATE quest_proposals SET recognized_at = coalesce(recognized_at, now()), recognized_by = coalesce(recognized_by, v_uid)
   WHERE id = p_proposal_id AND status = 'ACCEPTED';
  IF NOT FOUND THEN RAISE EXCEPTION 'need_response.not_accepted' USING ERRCODE = '22023'; END IF;
END $$;

-- Le commanditaire (ou un responsable de la quête) marque le besoin pourvu, en citant au besoin l'apport accepté qui
-- l'a pourvu (il est alors reconnu, sauf par sa propre porteuse).
CREATE OR REPLACE FUNCTION public.mark_quest_need_met(p_need_id uuid, p_proposal_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  n record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO n FROM quest_needs WHERE id = p_need_id FOR UPDATE;
  IF NOT FOUND OR NOT (n.created_by_user_id = v_uid OR public.is_quest_admin(n.quest_id, v_uid)
                       OR public.quest_proposal_decider(n.quest_id, v_uid)) THEN
    RAISE EXCEPTION 'quest_need.managers_only' USING ERRCODE = '42501';
  END IF;
  IF p_proposal_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM quest_proposals p WHERE p.id = p_proposal_id
       AND p.need_id = n.id AND p.status = 'ACCEPTED') THEN
    RAISE EXCEPTION 'quest_need.met_proposal_invalid' USING ERRCODE = '22023';
  END IF;
  UPDATE quest_needs SET status = 'MET', met_proposal_id = coalesce(p_proposal_id, met_proposal_id), updated_at = now()
   WHERE id = n.id;
  IF p_proposal_id IS NOT NULL AND public.need_response_porteuse(p_proposal_id) IS DISTINCT FROM v_uid THEN
    UPDATE quest_proposals SET recognized_at = coalesce(recognized_at, now()), recognized_by = coalesce(recognized_by, v_uid)
     WHERE id = p_proposal_id;
  END IF;
END $$;

-- ─── 11. Lire une réponse ────────────────────────────────────────────────────────────────────────────────────────
-- La fiche d'apport, pour ses parties seulement. Une personne invitée voit ce que la porteuse lui montre (le besoin,
-- la quête, la proposition, l'équipe), pas le lien de la visio ni la conversation avant d'avoir accepté.
CREATE OR REPLACE FUNCTION public.need_response_detail(p_proposal_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := public.need_response_role(p_proposal_id, auth.uid());
  v_engaged boolean;
  p record;
  n record;
  q record;
  v_porteuse uuid;
BEGIN
  IF v_uid IS NULL OR v_role IS NULL THEN RAISE EXCEPTION 'need_response.not_found' USING ERRCODE = 'P0002'; END IF;
  v_engaged := v_role IN ('porteuse', 'co', 'manager');
  SELECT * INTO p FROM quest_proposals WHERE id = p_proposal_id;
  SELECT * INTO n FROM quest_needs WHERE id = p.need_id;
  SELECT id, title, status, closed_at INTO q FROM quests WHERE id = p.quest_id;
  v_porteuse := public.need_response_porteuse(p.id);
  RETURN jsonb_build_object(
    'role', v_role,
    'can_decide', public.quest_proposal_decider(p.quest_id, v_uid) AND v_porteuse IS DISTINCT FROM v_uid,
    'can_manage', public.need_response_is_manager(p.id, v_uid),
    'proposal', jsonb_build_object('id', p.id, 'title', p.title, 'description', p.description, 'status', p.status,
      'requested_currency', p.requested_currency, 'requested_credits', p.requested_credits, 'requested_fiat', p.requested_fiat,
      'created_at', p.created_at, 'updated_at', p.updated_at, 'delivered_at', p.delivered_at, 'recognized_at', p.recognized_at),
    'need', CASE WHEN n.id IS NULL THEN NULL ELSE jsonb_build_object('id', n.id, 'title', n.title, 'description', n.description,
      'status', n.status, 'requires_discovery_call', n.requires_discovery_call, 'response_channel', n.response_channel,
      'response_room_id', n.response_room_id, 'created_by', n.created_by_user_id, 'met_at', n.met_at,
      'met_proposal_id', n.met_proposal_id) END,
    'quest', jsonb_build_object('id', q.id, 'title', q.title, 'status', q.status, 'closed', q.closed_at IS NOT NULL),
    'porteuse', (SELECT jsonb_build_object('user_id', pr.user_id, 'name', pr.name, 'avatar_url', pr.avatar_url)
                 FROM profiles pr WHERE pr.user_id = v_porteuse),
    'responders', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'user_id', r.user_id, 'name', pr.name,
        'avatar_url', pr.avatar_url, 'role', r.role, 'status', r.status, 'share_pct', r.share_pct,
        'responded_at', r.responded_at) ORDER BY (r.role = 'porteuse') DESC, r.created_at)
      FROM quest_proposal_responders r LEFT JOIN profiles pr ON pr.user_id = r.user_id
      WHERE r.proposal_id = p.id AND (v_engaged OR r.status IN ('invited', 'accepted'))), '[]'::jsonb),
    'my_responder_id', (SELECT r.id FROM quest_proposal_responders r WHERE r.proposal_id = p.id AND r.user_id = v_uid),
    'call', CASE WHEN v_engaged THEN (SELECT jsonb_build_object('url', c.call_url, 'scheduled_at', c.scheduled_at)
                                      FROM quest_need_calls c WHERE c.proposal_id = p.id) END,
    'conversation_id', CASE WHEN v_engaged THEN (SELECT c.id FROM conversations c
                                                 JOIN conversation_participants cp ON cp.conversation_id = c.id AND cp.user_id = v_uid
                                                 WHERE c.quest_proposal_id = p.id) END
  );
END $$;

-- « Je peux aider » sur une correspondance : le besoin écrit qu'elle vise, s'il est lisible par la personne (le
-- formulaire de réponse s'ouvre alors sur lui). Un besoin supposé n'a pas de fiche : rien.
CREATE OR REPLACE FUNCTION public.opportunity_quest_need(p_match_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT qn.id
  FROM opportunity_matches m
  JOIN opportunity_needs n ON n.id = m.need_id AND n.source = 'quest_need'
  JOIN quest_needs qn ON qn.id = n.source_id
  WHERE m.id = p_match_id AND auth.uid() IS NOT NULL
    AND (public.can_access_quest(qn.quest_id) OR (qn.is_public AND public.can_view_quest(qn.quest_id)))
$$;

-- ─── 12. Notifications ───────────────────────────────────────────────────────────────────────────────────────────
-- Une réponse que l'appelante vient de lancer : le commanditaire et les responsables de la quête. Personne
-- d'humain à prévenir (quête importée d'un agent) : les admins de la plateforme, pour relayer au lieu.
CREATE OR REPLACE FUNCTION public.notify_need_response(p_proposal_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  pr record;
  v_users uuid[];
  v_relay boolean := false;
  v_params jsonb;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT p.*, n.title AS need_title, q.title AS quest_title INTO pr
    FROM quest_proposals p JOIN quests q ON q.id = p.quest_id LEFT JOIN quest_needs n ON n.id = p.need_id
   WHERE p.id = p_proposal_id AND p.status = 'PENDING' AND p.created_at > now() - interval '15 minutes';
  IF NOT FOUND OR public.need_response_porteuse(p_proposal_id) IS DISTINCT FROM v_caller THEN
    RAISE EXCEPTION 'No recent response to announce' USING ERRCODE = '42501';
  END IF;
  v_users := array_remove(public.need_response_managers(pr.id), v_caller);
  IF coalesce(cardinality(v_users), 0) = 0 THEN
    v_relay := true;
    SELECT coalesce(array_agg(DISTINCT ur.user_id), '{}') INTO v_users FROM user_roles ur
     WHERE ur.role::text = 'admin' AND ur.user_id <> v_caller;
  END IF;
  v_params := jsonb_build_object('actor', public.notification_actor_name(v_caller),
    'need', left(coalesce(pr.need_title, pr.title, ''), 120), 'quest', left(coalesce(pr.quest_title, ''), 120),
    'proposal', left(coalesce(pr.title, ''), 120));
  RETURN jsonb_build_object('relayed', v_relay, 'inserted', public.notification_broadcast(v_caller, v_users,
    'NEED_RESPONSE_RECEIVED', CASE WHEN v_relay THEN 'needResponseRelayed' ELSE 'needResponseReceived' END, v_params,
    'QUEST', pr.quest_id::text, '/apports/' || pr.id, jsonb_build_object('sourceId', pr.id)));
END $$;

-- Une invitation que l'appelante (porteuse) vient d'envoyer : la personne invitée.
CREATE OR REPLACE FUNCTION public.notify_need_response_invitation(p_responder_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  r record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT x.*, p.title AS proposal_title, n.title AS need_title, q.title AS quest_title INTO r
    FROM quest_proposal_responders x JOIN quest_proposals p ON p.id = x.proposal_id JOIN quests q ON q.id = x.quest_id
    LEFT JOIN quest_needs n ON n.id = p.need_id
   WHERE x.id = p_responder_id AND x.role = 'co' AND x.status = 'invited' AND x.invited_by = v_caller
     AND x.created_at > now() - interval '15 minutes';
  IF NOT FOUND OR public.need_response_porteuse(r.proposal_id) IS DISTINCT FROM v_caller THEN
    RAISE EXCEPTION 'No recent invitation to announce' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object('inserted', CASE WHEN public.notification_write(v_caller, r.user_id, 'NEED_RESPONSE_INVITED',
    'needResponseInvited', jsonb_build_object('actor', public.notification_actor_name(v_caller),
      'need', left(coalesce(r.need_title, r.proposal_title, ''), 120), 'quest', left(coalesce(r.quest_title, ''), 120)),
    'QUEST', r.quest_id::text, '/apports/' || r.proposal_id,
    jsonb_build_object('sourceId', r.id::text || ':' || floor(extract(epoch FROM r.created_at))::bigint)) THEN 1 ELSE 0 END);
END $$;

-- Une réponse que l'appelant vient d'accepter ou de refuser : les co-répondants engagés (la porteuse l'apprend déjà
-- par decide_quest_proposal).
CREATE OR REPLACE FUNCTION public.notify_need_response_decided(p_proposal_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  pr record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT p.*, n.title AS need_title, q.title AS quest_title INTO pr
    FROM quest_proposals p JOIN quests q ON q.id = p.quest_id LEFT JOIN quest_needs n ON n.id = p.need_id
   WHERE p.id = p_proposal_id AND p.status IN ('ACCEPTED', 'REJECTED') AND p.updated_at > now() - interval '15 minutes';
  IF NOT FOUND OR NOT public.quest_proposal_decider(pr.quest_id, v_caller) THEN
    RAISE EXCEPTION 'No recent decision to announce' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object('inserted', public.notification_broadcast(v_caller,
    ARRAY(SELECT r.user_id FROM quest_proposal_responders r WHERE r.proposal_id = pr.id AND r.role = 'co' AND r.status = 'accepted'),
    'NEED_RESPONSE_DECIDED', CASE WHEN pr.status = 'ACCEPTED' THEN 'needResponseAccepted' ELSE 'needResponseRejected' END,
    jsonb_build_object('need', left(coalesce(pr.need_title, pr.title, ''), 120), 'quest', left(coalesce(pr.quest_title, ''), 120)),
    'QUEST', pr.quest_id::text, '/apports/' || pr.id, jsonb_build_object('sourceId', pr.id::text || ':' || pr.status)));
END $$;

-- Une visio que l'appelant vient de programmer : les personnes engagées, le commanditaire et la personne qui a créé
-- la quête.
CREATE OR REPLACE FUNCTION public.notify_need_call_scheduled(p_proposal_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  c record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT k.*, p.quest_id, p.title AS proposal_title, p.need_id, n.title AS need_title, n.created_by_user_id AS need_owner,
         q.title AS quest_title, q.created_by_user_id AS quest_owner
    INTO c
    FROM quest_need_calls k JOIN quest_proposals p ON p.id = k.proposal_id JOIN quests q ON q.id = p.quest_id
    LEFT JOIN quest_needs n ON n.id = p.need_id
   WHERE k.proposal_id = p_proposal_id AND k.scheduled_by = v_caller AND k.updated_at > now() - interval '15 minutes';
  IF NOT FOUND OR coalesce(public.need_response_role(p_proposal_id, v_caller), '') NOT IN ('porteuse', 'manager') THEN
    RAISE EXCEPTION 'No recent call to announce' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object('inserted', public.notification_broadcast(v_caller,
    public.need_response_engaged(c.proposal_id) || ARRAY[c.need_owner, c.quest_owner],
    'NEED_CALL_SCHEDULED', 'needCallScheduled',
    jsonb_build_object('need', left(coalesce(c.need_title, c.proposal_title, ''), 120), 'quest', left(coalesce(c.quest_title, ''), 120),
      'date', to_char(c.scheduled_at AT TIME ZONE 'Europe/Brussels', 'DD/MM/YYYY HH24:MI')),
    'QUEST', c.quest_id::text, '/apports/' || c.proposal_id,
    jsonb_build_object('sourceId', c.proposal_id::text || ':' || floor(extract(epoch FROM c.scheduled_at))::bigint)));
END $$;

-- Un besoin que l'appelant vient de marquer pourvu : les personnes engagées dans ses réponses acceptées.
CREATE OR REPLACE FUNCTION public.notify_quest_need_met(p_need_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  n record;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Sign in to send notifications' USING ERRCODE = '42501'; END IF;
  SELECT x.*, q.title AS quest_title INTO n FROM quest_needs x JOIN quests q ON q.id = x.quest_id
   WHERE x.id = p_need_id AND upper(coalesce(x.status, '')) = 'MET' AND x.met_by = v_caller
     AND x.met_at > now() - interval '15 minutes';
  IF NOT FOUND THEN RAISE EXCEPTION 'No recent fulfilled need to announce' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('inserted', public.notification_broadcast(v_caller,
    ARRAY(SELECT DISTINCT u FROM quest_proposals p, unnest(public.need_response_engaged(p.id)) u
          WHERE p.need_id = n.id AND p.status = 'ACCEPTED'),
    'QUEST_NEED_MET', 'questNeedMet',
    jsonb_build_object('actor', public.notification_actor_name(v_caller), 'need', left(coalesce(n.title, ''), 120),
      'quest', left(coalesce(n.quest_title, ''), 120)),
    'QUEST', n.quest_id::text,
    CASE WHEN n.met_proposal_id IS NOT NULL THEN '/apports/' || n.met_proposal_id ELSE '/quests/' || n.quest_id END,
    jsonb_build_object('sourceId', n.id::text || ':' || floor(extract(epoch FROM n.met_at))::bigint)));
END $$;

-- ─── 13. Réservations : un lien de visio quand il manque ─────────────────────────────────────────────────────────
-- Une réservation acceptée ou confirmée d'un service en ligne ou hybride reçoit un lien Jitsi si le prestataire n'en a
-- pas donné. Nommé pour passer après les gardes (qui vident le lien à la création d'une demande).
CREATE OR REPLACE FUNCTION public.bookings_fill_call_url()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF upper(coalesce(NEW.status, '')) IN ('ACCEPTED', 'CONFIRMED') AND coalesce(btrim(NEW.call_url), '') = ''
     AND NOT EXISTS (SELECT 1 FROM services s WHERE s.id = NEW.service_id
                     AND lower(coalesce(s.location_type, 'online')) = 'in_person') THEN
    NEW.call_url := public.jitsi_room_url();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_bookings_zz_call_url ON public.bookings;
CREATE TRIGGER trg_bookings_zz_call_url BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.bookings_fill_call_url();

-- Les séances à venir déjà confirmées, sans lien.
UPDATE public.bookings b SET call_url = public.jitsi_room_url()
 WHERE upper(coalesce(b.status, '')) IN ('ACCEPTED', 'CONFIRMED') AND coalesce(btrim(b.call_url), '') = ''
   AND b.start_date_time > now() AND NOT coalesce(b.is_deleted, false)
   AND NOT EXISTS (SELECT 1 FROM public.services s WHERE s.id = b.service_id
                   AND lower(coalesce(s.location_type, 'online')) = 'in_person');

-- ─── 14. « À traiter » ───────────────────────────────────────────────────────────────────────────────────────────
-- home_pending_actions repris en entier de 20270119160000, deux branches ajoutées à la fin.
CREATE OR REPLACE FUNCTION public.home_pending_actions()
RETURNS TABLE (kind text, context_type text, context_id uuid, context_name text, total integer, first_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  items AS (
    -- Réservations à accepter ou refuser (prestataire).
    SELECT 'booking'::text AS kind, 'PROFILE'::text AS ctype, me.uid AS cid, b.id AS item_id, b.created_at AS at
    FROM bookings b, me
    WHERE b.provider_user_id = me.uid AND b.status IN ('PENDING', 'REQUESTED') AND NOT coalesce(b.is_deleted, false)

    -- Dossiers d'intégration préparés par l'assistant, à relire puis valider (la validation les supprime).
    UNION ALL
    SELECT 'integration_draft', 'PROFILE', me.uid, d.id, d.updated_at
    FROM integration_drafts d, me
    WHERE d.user_id = me.uid AND d.expires_at > now() AND d.held_at IS NULL

    -- Demandes de badge, pour les admins de la guilde.
    UNION ALL
    SELECT 'role_request', 'GUILD', r.guild_id, r.id, r.created_at
    FROM guild_role_requests r, me
    WHERE r.status = 'pending' AND r.user_id <> me.uid AND public.is_guild_admin(r.guild_id, me.uid)

    -- Candidatures à la guilde.
    UNION ALL
    SELECT 'guild_application', 'GUILD', a.guild_id, a.id, a.created_at
    FROM guild_applications a, me
    WHERE a.status = 'PENDING' AND a.applicant_user_id <> me.uid AND public.is_guild_admin(a.guild_id, me.uid)

    -- Appartenances à confirmer, pour le référent de l'entité ou son responsable. manages_seat sans payeur vaut
    -- « je suis le référent de cette entité dans cette guilde » (entity_referent n'est pas ouvert aux comptes).
    -- Les admins de la guilde ne les voient pas ici : ils ne décident qu'après 14 jours sans réponse.
    UNION ALL
    SELECT 'affiliation', 'GUILD', f.guild_id, f.id, f.created_at
    FROM guild_affiliations f, me
    WHERE f.status = 'pending' AND f.user_id <> me.uid AND (f.ends_at IS NULL OR f.ends_at > now())
      AND (public.manages_seat(f.guild_id, NULL, f.entity_type, f.entity_id) OR public.is_my_entity(f.entity_type, f.entity_id))

    -- Liens proposés par une guilde ou une quête : l'entité nommée accepte.
    UNION ALL
    SELECT 'link_entity', l.entity_type, l.entity_id, l.id, l.created_at
    FROM guild_entity_links l
    WHERE l.status = 'pending' AND l.requested_by = 'guild' AND public.is_my_entity(l.entity_type, l.entity_id)

    -- Liens demandés par une entité : la guilde accepte.
    UNION ALL
    SELECT 'link_guild', 'GUILD', l.guild_id, l.id, l.created_at
    FROM guild_entity_links l, me
    WHERE l.status = 'pending' AND l.requested_by = 'entity' AND l.quest_id IS NULL AND public.is_guild_admin(l.guild_id, me.uid)

    -- … ou la quête, quand le lien la concerne.
    UNION ALL
    SELECT 'link_quest', 'QUEST', l.quest_id, l.id, l.created_at
    FROM guild_entity_links l, me
    WHERE l.status = 'pending' AND l.requested_by = 'entity' AND l.quest_id IS NOT NULL AND public.is_quest_admin(l.quest_id, me.uid)

    -- Revendications de fiches importées, pour qui gère l'agent importateur.
    UNION ALL
    SELECT 'claim', 'GUILD', c.guild_id, c.id, c.created_at
    FROM guild_claim_requests c, me
    WHERE c.status = 'pending' AND c.user_id <> me.uid AND public.can_decide_guild_claim(c.guild_id)

    -- Sièges payés pas encore attribués, pour qui les gère (jamais pour un simple admin de la guilde).
    UNION ALL
    SELECT 'free_seat', 'GUILD', s.guild_id, s.id, s.created_at
    FROM guild_membership_codes s
    WHERE s.redeemed_by_user_id IS NULL AND s.revoked_at IS NULL AND (s.valid_until IS NULL OR s.valid_until > now())
      AND public.manages_seat(s.guild_id, s.payer_user_id, s.payer_entity_type, s.payer_entity_id)

    -- Compétences devinées sur son profil : confirmées, elles deviennent des services réservables.
    UNION ALL
    SELECT 'skill_to_confirm', 'PROFILE', me.uid, k.id, k.created_at
    FROM capabilities k, me
    WHERE k.owner_type = 'profile' AND k.owner_id = me.uid AND k.status = 'inferred'

    -- Quêtes proposées à la guilde par un membre : sa coordination les active ou les refuse.
    UNION ALL
    SELECT 'quest_proposal', 'GUILD', p.guild_id, p.id, p.created_at
    FROM guild_quest_proposals p, me
    WHERE p.status = 'pending' AND public.is_guild_admin(p.guild_id, me.uid)

    -- Propositions de son assistant (conversation ou veille) sur une quête, à publier ou écarter.
    UNION ALL
    SELECT 'assistant_proposal', CASE WHEN p.quest_id IS NOT NULL THEN 'QUEST' ELSE 'GUILD' END, coalesce(p.quest_id, p.guild_id), p.id, p.created_at
    FROM assistant_proposals p, me
    WHERE p.user_id = me.uid AND p.status = 'pending' AND p.expires_at > now()

    -- Modifications de fiche suggérées par quelqu'un qui ne la gère pas : ses responsables les acceptent ou les refusent.
    UNION ALL
    SELECT 'entity_edit', s.entity_type, s.entity_id, s.id, s.created_at
    FROM entity_edit_suggestions s, me
    WHERE s.status = 'pending' AND s.suggested_by <> me.uid AND public.entity_edit_can_decide(s.entity_type, s.entity_id, me.uid)

    -- Demandes de stewardship d'un territoire, pour ses stewards (20270119160000). Personne ne voit la sienne.
    UNION ALL
    SELECT 'territory_steward', 'TERRITORY', sr.territory_id, sr.id, sr.created_at
    FROM stewardship_requests sr, me
    WHERE sr.status = 'pending' AND sr.kind = 'request' AND sr.requester_user_id <> me.uid
      AND public.is_territory_steward(sr.territory_id, me.uid)

    -- Invitations à rejoindre les stewards d'un territoire, pour la personne invitée, tant que l'inviteur peut encore
    -- inviter (20270119160000). Elle répond depuis la page du territoire.
    UNION ALL
    SELECT 'territory_steward_invitation', 'TERRITORY', sr.territory_id, sr.id, sr.created_at
    FROM stewardship_requests sr, me
    WHERE sr.status = 'pending' AND sr.kind = 'invitation' AND sr.requester_user_id = me.uid
      AND public.can_manage_territory_stewards(sr.territory_id, sr.invited_by_user_id)

    -- Invitations à répondre à plusieurs au besoin d'une quête (20270119200000), pour la personne invitée : elle
    -- accepte ou refuse sur la fiche de l'apport (/apports/<proposition>). Une décision ou un retrait les ferme.
    UNION ALL
    SELECT 'need_response_invitation', 'QUEST', r.quest_id, r.proposal_id, r.created_at
    FROM quest_proposal_responders r, me
    WHERE r.user_id = me.uid AND r.role = 'co' AND r.status = 'invited'

    -- Réponses aux besoins à accepter ou refuser (20270119200000), pour qui peut en décider (la règle de
    -- decide_quest_proposal, lue par quest_proposal_decider). Personne ne décide de la sienne.
    UNION ALL
    SELECT 'need_response', 'QUEST', p.quest_id, p.id, p.created_at
    FROM quest_proposals p, me
    WHERE p.status = 'PENDING' AND p.need_id IS NOT NULL AND p.proposer_id <> me.uid::text
      AND public.quest_proposal_decider(p.quest_id, me.uid)
  )
  SELECT i.kind, i.ctype, i.cid,
    CASE i.ctype
      WHEN 'GUILD' THEN (SELECT g.name FROM guilds g WHERE g.id = i.cid)
      WHEN 'COMPANY' THEN (SELECT c.name FROM companies c WHERE c.id = i.cid)
      WHEN 'QUEST' THEN (SELECT q.title FROM quests q WHERE q.id = i.cid)
      WHEN 'TERRITORY' THEN (SELECT t.name FROM territories t WHERE t.id = i.cid)
    END,
    count(*)::integer,
    (array_agg(i.item_id ORDER BY i.at DESC))[1]
  FROM items i
  WHERE (SELECT uid FROM me) IS NOT NULL
  GROUP BY i.kind, i.ctype, i.cid
$$;

REVOKE ALL ON FUNCTION public.home_pending_actions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.home_pending_actions() TO authenticated;

-- ─── 15. Textes des notifications (repli français, en phase avec src/i18n/fr.json) ────────────────────────────────
-- notification_fr_text repris en entier de 20270119170000 ; sept clés ajoutées à la fin.
CREATE OR REPLACE FUNCTION public.notification_fr_text(p_key text, p_params jsonb, OUT title text, OUT body text)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE kv record;
BEGIN
  SELECT v.ti, v.bo INTO title, body FROM (VALUES
    ('comment', 'Nouveau commentaire', '{{actor}} a commenté : « {{snippet}} »'),
    ('commentGuild', 'Nouveau commentaire', '{{actor}} a commenté votre guilde : « {{snippet}} »'),
    ('commentReply', 'Quelqu''un a répondu à votre commentaire', '{{actor}} a répondu : « {{snippet}} »'),
    ('commentUpvoted', 'Commentaire apprécié', '{{actor}} a voté pour votre commentaire : « {{snippet}} »'),
    ('postUpvoted', 'Votre publication plaît', '{{actor}} a voté pour votre publication'),
    ('mentioned', 'On vous a mentionné·e', '{{actor}} vous a mentionné·e : « {{snippet}} »'),
    ('entityMentioned', 'Votre structure a été mentionnée', '{{actor}} a mentionné {{entities}} : « {{snippet}} »'),
    ('mentionMembers', 'Tous les membres ont été mentionnés', '{{actor}} a mentionné @membres : « {{snippet}} »'),
    ('mentionFollowers', 'Tous les abonné·es ont été mentionné·es', '{{actor}} a mentionné @abonnés : « {{snippet}} »'),
    -- lot 3 : adhésions, rôles, invitations, candidatures
    ('joinRequest', 'Nouvelle demande pour {{entity}}', '{{applicant}} demande à rejoindre {{entity}}'),
    ('applicationApproved', 'Candidature acceptée', 'Votre candidature à {{entity}} est acceptée'),
    ('applicationRefused', 'Candidature non retenue', 'Votre candidature à {{entity}} n''a pas été retenue'),
    ('guildMemberAdded', 'Ajout à une guilde', 'Vous avez été ajouté·e à {{guild}}'),
    ('membershipInvite', 'Devenez adhérent de {{guild}}', 'Votre candidature est acceptée. Vous êtes observateur ; l''adhésion avec cotisation ouvre l''accès complet.'),
    ('invitedTo.quest', 'Invitation à une quête', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.guild', 'Invitation à une guilde', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.pod', 'Invitation à un pod', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.company', 'Invitation à une organisation', '{{inviter}} vous invite dans « {{entity}} »'),
    ('guildRoleChanged', 'Rôle modifié', 'Votre rôle dans {{guild}} est maintenant : {{role}}'),
    ('podHostGranted', 'Vous êtes maintenant hôte du pod', 'Vous êtes désormais hôte de « {{pod}} »'),
    ('podHostRemoved', 'Rôle d''hôte du pod mis à jour', 'Votre rôle d''hôte dans « {{pod}} » a changé'),
    ('roleAssigned', 'Nouveau rôle', 'Vous avez reçu le rôle « {{role}} »'),
    ('partnershipAccepted', 'Partenariat accepté', 'Votre partenariat avec {{partner}} est accepté'),
    ('newFollower', 'Nouvel abonné·e', '{{actor}} vous suit'),
    -- lot 4 : économie et contrats des quêtes
    ('contributionLogged', 'Contribution enregistrée', '{{amount}} {{unit}} pour « {{quest}} » dans {{entity}}'),
    ('questFundedCredits', 'Quête financée !', '{{actor}} a ajouté {{amount}} $CTG à votre quête « {{quest}} »'),
    ('questDistribution', 'Vous avez reçu une distribution', '{{amount}} reçus de la quête « {{quest}} »'),
    ('ocuExitStarted', 'Sortie de la quête « {{quest}} »', 'Une procédure de sortie a été ouverte. Le règlement reste à décider.'),
    ('ocuExitSettled', 'Sortie de la quête « {{quest}} »', 'Votre sortie est enregistrée. Règlement : {{amount}} ({{pct}} % de la valeur).'),
    ('contractSignatureRequest', 'Signature de contrat demandée', 'On vous demande de signer le contrat de « {{quest}} »'),
    ('contractDeclined', 'Signature de contrat refusée', '{{actor}} a refusé de signer le contrat de « {{quest}} »'),
    ('amendmentProposed', 'Avenant n° {{number}} proposé', 'Un nouvel avenant est proposé au contrat de « {{quest}} »'),
    -- lot 5 : diffusions et publications
    ('wallPost', 'Nouvelle publication sur votre mur', '{{actor}} a publié sur votre mur'),
    ('entityPostBy', 'Nouvelle publication dans {{entity}}', '{{actor}} a publié dans {{entity}}'),
    ('entityPostInRoom', 'Nouvelle publication dans {{entity}}', '{{actor}} a publié dans #{{room}} — {{entity}}'),
    ('followedUserPost', 'Nouvelle publication d''une personne suivie', '{{actor}} a publié une nouvelle publication'),
    ('questUpdate', 'Nouvelle actualité de quête', '« {{update}} »'),
    ('guildQuestCreated', 'Nouvelle quête dans votre guilde', 'La quête « {{quest}} » vient d''être créée'),
    ('followedUserQuest', 'Nouvelle quête d''une personne suivie', 'La quête « {{quest}} » vient d''être créée'),
    ('questProposalSubmitted', 'Nouvelle proposition sur votre quête', '{{actor}} a proposé : « {{proposal}} »'),
    ('followedUserService', 'Nouveau service de {{actor}}', '« {{service}} » — réserver une séance'),
    ('podMessage', 'Nouveau message dans un pod', '« {{snippet}} »'),
    ('decisionVote', 'Quelqu''un a répondu à votre décision', 'Un membre a répondu à « {{question}} »'),
    -- fiches d'acteurs revendiquées (20270116160000)
    ('companyClaimRequested', 'Fiche revendiquée', '{{actor}} demande à gérer « {{entity}} »'),
    ('companyClaimAccepted', 'Demande acceptée', 'Vous gérez maintenant « {{entity}} »'),
    ('companyClaimRefused', 'Demande non retenue', 'Votre demande pour gérer « {{entity}} » n''a pas été retenue'),
    -- correspondances repérées par le moteur (20270117090000)
    ('opportunityLead', 'Quelqu''un pourrait aider « {{quest}} »', '{{names}} — pour : {{need}}'),
    ('opportunityLeadMany', 'De nouvelles pistes pour vos quêtes', '{{quests}}'),
    ('opportunityHelper', '« {{quest}} » pourrait avoir besoin de vous', 'Besoin : {{need}} — vous proposez : {{offer}}'),
    ('opportunityHelperMany', 'Des quêtes pourraient avoir besoin de vous', '{{quests}}'),
    -- suggestions de modification et guildes intégrées (20270117170000)
    ('entityEditSuggested', 'Modification suggérée pour « {{entity}} »', '{{actor}} propose de compléter la fiche : à accepter ou refuser'),
    ('entityEditAccepted', 'Suggestion acceptée', 'Votre modification de « {{entity}} » est en ligne'),
    ('entityEditDeclined', 'Suggestion non retenue', 'Votre modification de « {{entity}} » n''a pas été retenue. {{note}}'),
    ('integratedGuildConfirmed', 'Guilde confirmée', '{{actor}} confirme « {{guild}} », que vous avez intégrée'),
    -- collèges de la coopérative (20270117200000)
    ('collegeDesignated', 'Siège de collège', '{{company}} vous désigne pour siéger dans ses collèges'),
    ('collegeSeatsEnded', 'Vos sièges de collège prennent fin', 'La part qui les portait a été remboursée ou n''est plus agréée : {{houses}}'),
    -- méthodologies (20270117230000)
    ('methodologyPracticeDeclared', 'Nouvelle pratique de « {{methodology}} »', '{{actor}} dit pratiquer cette méthodologie : à reconnaître si vous l''avez vu·e à l''œuvre'),
    ('methodologyPracticeRecognised', 'Pratique reconnue', '{{actor}} reconnaît votre pratique de « {{methodology}} »'),
    ('methodologyStewardAdded', 'Vous êtes gardien·ne d''une méthodologie', '{{actor}} vous nomme gardien·ne de « {{methodology}} »'),
    -- stewards validés (20270119160000)
    ('territoryStewardRequested', 'Demande de stewardship pour {{territory}}', '{{actor}} demande à devenir steward de {{territory}} : à accepter ou refuser'),
    ('territoryPioneerRequested', 'Territoire sans steward : {{territory}}', '{{actor}} demande à en devenir le premier steward : à accepter ou refuser'),
    ('territoryStewardAccepted', 'Vous êtes steward de {{territory}}', 'Votre demande a été acceptée : l''administration du territoire vous est ouverte'),
    ('territoryStewardRefused', 'Demande de stewardship non retenue', 'Votre demande pour {{territory}} n''a pas été retenue'),
    ('territoryStewardInvited', 'Invitation à devenir steward de {{territory}}', '{{actor}} vous invite à rejoindre les stewards de {{territory}} : à accepter ou refuser'),
    ('territoryStewardInvitationAccepted', 'Invitation acceptée : {{territory}}', '{{actor}} a rejoint les stewards de {{territory}}'),
    ('territoryStewardInvitationDeclined', 'Invitation déclinée : {{territory}}', '{{actor}} a décliné votre invitation à rejoindre les stewards de {{territory}}'),
    -- retraits de Coins (20270119170000)
    ('coinWithdrawalApproved', 'Retrait validé', 'Votre retrait de {{coins}} Coins est validé : le virement va suivre'),
    ('coinWithdrawalRejected', 'Retrait non retenu', 'Votre retrait de {{coins}} Coins n''a pas été retenu : les Coins restent sur votre solde. {{note}}'),
    ('coinWithdrawalCompleted', 'Retrait versé', 'Le virement de votre retrait de {{coins}} Coins est parti vers votre compte Stripe'),
    ('coinWithdrawalFailed', 'Retrait non versé', 'Le virement de votre retrait de {{coins}} Coins n''a pas pu partir : les Coins sont revenus sur votre solde'),
    -- boucle du besoin (20270119200000)
    ('needResponseReceived', 'Réponse à votre besoin « {{need}} »', '{{actor}} propose son aide pour « {{quest}} » : « {{proposal}} »'),
    ('needResponseRelayed', 'Aide proposée sur une quête sans membre', '{{actor}} propose son aide pour « {{need}} » ({{quest}}) : personne n''est joignable sur cette quête, à relayer au lieu'),
    ('needResponseInvited', 'Invitation à répondre ensemble', '{{actor}} vous invite à répondre avec son équipe au besoin « {{need}} » ({{quest}}) : à accepter ou refuser'),
    ('needResponseAccepted', 'Réponse acceptée : « {{need}} »', 'Votre réponse commune pour « {{quest}} » est acceptée : vous voilà contributeur·ice de la quête'),
    ('needResponseRejected', 'Réponse non retenue : « {{need}} »', 'La réponse commune pour « {{quest}} » n''a pas été retenue cette fois-ci'),
    ('needCallScheduled', 'Échange découverte le {{date}}', 'Visio prévue pour « {{need}} » ({{quest}}) : le lien est sur la fiche de l''apport'),
    ('questNeedMet', 'Besoin pourvu : « {{need}} »', '{{actor}} indique que ce besoin de « {{quest}} » est pourvu. Merci pour votre apport')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;


-- ─── 16. Droits ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Internes : appelées par les fonctions et les déclencheurs ci-dessus seulement.
REVOKE ALL ON FUNCTION public.guard_quest_need_loop() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_quest_proposal_writes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.keep_conversation_quest_proposal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quest_proposal_accept_gate() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quest_proposal_after_decision() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bookings_fill_call_url() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.jitsi_room_url() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.need_response_sync_conversation(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.need_response_register(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.need_response_managers(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.need_response_engaged(uuid) FROM PUBLIC, anon, authenticated;
-- Lues par les règles d'accès et « À traiter » (avec les droits de la personne connectée).
REVOKE ALL ON FUNCTION public.quest_proposal_decider(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.need_response_porteuse(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.need_response_is_manager(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.need_response_role(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_need_response_conversation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quest_proposal_decider(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.need_response_porteuse(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.need_response_is_manager(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.need_response_role(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_need_response_conversation(uuid) TO authenticated;
-- Appelées par les écrans : chacune vérifie l'appelant.
DO $$
DECLARE v_sig text;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.propose_need_contribution(uuid, text, text, text, numeric, numeric)',
    'public.invite_need_coresponder(uuid, uuid)',
    'public.answer_need_coresponder_invitation(uuid, boolean)',
    'public.withdraw_need_coresponder(uuid)',
    'public.set_need_response_shares(uuid, jsonb)',
    'public.open_need_response_conversation(uuid)',
    'public.schedule_need_discovery_call(uuid, timestamptz)',
    'public.mark_need_contribution_delivered(uuid)',
    'public.recognize_need_contribution(uuid)',
    'public.mark_quest_need_met(uuid, uuid)',
    'public.need_response_detail(uuid)',
    'public.opportunity_quest_need(uuid)',
    'public.notify_need_response(uuid)',
    'public.notify_need_response_invitation(uuid)',
    'public.notify_need_response_decided(uuid)',
    'public.notify_need_call_scheduled(uuid)',
    'public.notify_quest_need_met(uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', v_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_sig);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
