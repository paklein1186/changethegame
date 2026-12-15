-- Rejoindre une guilde, une organisation ou un pod : la base décide, plus seulement l'écran (décision de PA du 2026-12-15).
--
-- Avant : « Users can join guilds » (auth.uid() = user_id), « Users can join companies or admins can invite » et
-- « Users can join pods or hosts can invite » laissaient chacun s'inscrire où il voulait, même dans une guilde
-- INVITE_ONLY ou APPROVAL_REQUIRED, et en HOST dans un pod (pod_members n'a pas de garde de rôle). Les candidatures
-- (« Users can submit … applications ») ne fixaient pas le statut : une candidature créée directement en APPROVED
-- ouvrait aussi la cotisation des guildes qui valident les adhésions (guild-euro-order, guild-membership-pay).
--
-- Après :
--   - join_entity(type, id, réponses, jeton) est le seul chemin pour rejoindre soi-même ; elle lit l'appelant avec
--     auth.uid() et applique la règle d'entrée : OPEN inscrit en MEMBER, APPROVAL_REQUIRED (et une guilde à cotisation
--     qui exige une candidature avant paiement) crée une candidature PENDING, INVITE_ONLY demande une invitation ;
--     une organisation n'a pas de règle d'entrée : candidature, comme ses écrans le faisaient déjà. Une entité
--     supprimée ou en brouillon est refusée ; le rôle n'est jamais choisi par l'appelant ;
--   - entity_invitations : invitation nominative (un admin choisit une personne) ou jeton à usage unique (lien),
--     avec expiration ; écrite seulement par create_entity_invitation (admins, hôte pour un pod), consommée par
--     join_entity. Seul le condensé du jeton est gardé ;
--   - decide_join_application : seuls les admins (hôte pour un pod) décident ; l'acceptation inscrit la personne ;
--   - plus aucune insertion directe de soi-même dans guild_members, company_members, pod_members, ni de candidature
--     ou de décision directe : les admins ajoutent toujours un membre (l'hôte pour un pod), sans rôle au-dessus du
--     leur, et chacun peut toujours quitter (règles DELETE inchangées).
-- Les paiements (clé de service), create_join_entity, decide_guild_claim, decide_company_claim, admin_company_to_guild
-- et les autres fonctions SECURITY DEFINER ne passent pas par ces règles et ne changent pas.

-- ---------------------------------------------------------------------------
-- 1. Qui administre une entité, du point de vue de « rejoindre »
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_pod_host(_pod_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user_id IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.pods p WHERE p.id = _pod_id AND p.creator_id = _user_id)
    OR EXISTS (SELECT 1 FROM public.pod_members pm
               WHERE pm.pod_id = _pod_id AND pm.user_id = _user_id AND upper(pm.role::text) = 'HOST')
  )
$$;

-- Admin d'une guilde (créateur et entités administratrices compris), d'une organisation, hôte ou créateur d'un pod.
CREATE OR REPLACE FUNCTION public.entity_join_admin(p_type text, p_id uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_id IS NOT NULL AND p_user IS NOT NULL AND coalesce(CASE upper(coalesce(p_type, ''))
    WHEN 'GUILD' THEN public.is_guild_admin(p_id, p_user)
    WHEN 'COMPANY' THEN public.is_company_admin(p_id, p_user)
    WHEN 'POD' THEN public.is_pod_host(p_id, p_user)
    ELSE false END, false)
$$;

REVOKE ALL ON FUNCTION public.is_pod_host(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.entity_join_admin(text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_pod_host(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.entity_join_admin(text, uuid, uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Invitations
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.entity_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('GUILD', 'COMPANY', 'POD')),
  entity_id uuid NOT NULL,
  -- Soit une personne choisie par un admin, soit un lien : jamais les deux.
  invited_user_id uuid,
  token_hash text UNIQUE,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  used_by uuid,
  revoked_at timestamptz,
  CONSTRAINT entity_invitations_one_target CHECK ((invited_user_id IS NULL) <> (token_hash IS NULL))
);
CREATE INDEX IF NOT EXISTS entity_invitations_entity_idx ON public.entity_invitations (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS entity_invitations_invitee_idx ON public.entity_invitations (invited_user_id) WHERE invited_user_id IS NOT NULL;

ALTER TABLE public.entity_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.entity_invitations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.entity_invitations TO authenticated;
GRANT ALL ON public.entity_invitations TO service_role;
DROP POLICY IF EXISTS "Invitees and entity admins read invitations" ON public.entity_invitations;
CREATE POLICY "Invitees and entity admins read invitations" ON public.entity_invitations FOR SELECT TO authenticated
  USING (invited_user_id = auth.uid() OR public.entity_join_admin(entity_type, entity_id, auth.uid()));

-- Le jeton n'est rendu qu'une fois, à sa création ; la table n'en garde que le condensé.
CREATE OR REPLACE FUNCTION public.entity_invitation_hash(p_token text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT encode(sha256(convert_to(btrim(coalesce(p_token, '')), 'UTF8')), 'hex')
$$;
REVOKE ALL ON FUNCTION public.entity_invitation_hash(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.entity_invitation_hash(text) TO service_role;

-- Inviter : p_user_id pour une personne (son invitation en cours est prolongée), sinon un lien à usage unique.
CREATE OR REPLACE FUNCTION public.create_entity_invitation(p_entity_type text, p_entity_id uuid, p_user_id uuid DEFAULT NULL, p_days integer DEFAULT 14)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_type text := upper(coalesce(p_entity_type, ''));
  v_expires timestamptz := now() + make_interval(days => least(greatest(coalesce(p_days, 14), 1), 30));
  v_token text;
  v_id uuid;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'sign_in' USING ERRCODE = '42501'; END IF;
  IF v_type NOT IN ('GUILD', 'COMPANY', 'POD') THEN RAISE EXCEPTION 'unknown_entity' USING ERRCODE = '22023'; END IF;
  IF NOT public.entity_join_admin(v_type, p_entity_id, v_caller) THEN
    RAISE EXCEPTION 'not_admin' USING ERRCODE = '42501', HINT = 'Seuls les admins (l''hôte pour un pod) invitent.';
  END IF;

  IF p_user_id IS NOT NULL THEN
    IF p_user_id = v_caller THEN RAISE EXCEPTION 'invite_self' USING ERRCODE = '22023'; END IF;
    UPDATE entity_invitations SET expires_at = v_expires, created_by = v_caller
    WHERE entity_type = v_type AND entity_id = p_entity_id AND invited_user_id = p_user_id AND used_at IS NULL AND revoked_at IS NULL
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      INSERT INTO entity_invitations (entity_type, entity_id, invited_user_id, created_by, expires_at)
      VALUES (v_type, p_entity_id, p_user_id, v_caller, v_expires) RETURNING id INTO v_id;
    END IF;
    RETURN jsonb_build_object('id', v_id, 'expires_at', v_expires);
  END IF;

  IF (SELECT count(*) FROM entity_invitations WHERE entity_type = v_type AND entity_id = p_entity_id
        AND token_hash IS NOT NULL AND created_at > now() - interval '1 day') >= 100 THEN
    RAISE EXCEPTION 'too_many_invitations' USING ERRCODE = '54000';
  END IF;
  -- 2 × 122 bits tirés par gen_random_uuid (générateur cryptographique de PostgreSQL), sans extension.
  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  INSERT INTO entity_invitations (entity_type, entity_id, token_hash, created_by, expires_at)
  VALUES (v_type, p_entity_id, public.entity_invitation_hash(v_token), v_caller, v_expires) RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'token', v_token, 'expires_at', v_expires);
END $$;

REVOKE ALL ON FUNCTION public.create_entity_invitation(text, uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_entity_invitation(text, uuid, uuid, integer) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Inscrire (usage interne : jamais appelée par un compte)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.entity_join_add_member(p_type text, p_id uuid, p_user uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_type = 'GUILD' THEN
    INSERT INTO guild_members (guild_id, user_id, role) SELECT p_id, p_user, 'MEMBER'
    WHERE NOT EXISTS (SELECT 1 FROM guild_members WHERE guild_id = p_id AND user_id = p_user);
  ELSIF p_type = 'COMPANY' THEN
    INSERT INTO company_members (company_id, user_id) SELECT p_id, p_user
    WHERE NOT EXISTS (SELECT 1 FROM company_members WHERE company_id = p_id AND user_id = p_user);
  ELSIF p_type = 'POD' THEN
    INSERT INTO pod_members (pod_id, user_id, role) SELECT p_id, p_user, 'MEMBER'
    WHERE NOT EXISTS (SELECT 1 FROM pod_members WHERE pod_id = p_id AND user_id = p_user);
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.entity_join_add_member(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.entity_join_add_member(text, uuid, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- 4. Rejoindre
-- ---------------------------------------------------------------------------
-- Rend { status } : member (inscrit), already_member, applied (candidature créée, admins prévenus) ou pending
-- (candidature déjà en attente). Refus par exception, message stable que l'écran traduit : sign_in, not_found,
-- invite_required, invite_invalid, answers_invalid.
CREATE OR REPLACE FUNCTION public.join_entity(p_entity_type text, p_entity_id uuid, p_answers jsonb DEFAULT NULL, p_invite_token text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_type text := upper(coalesce(p_entity_type, ''));
  v_found boolean;
  v_gone boolean;
  v_policy text;
  v_filtered boolean := false;
  v_answers jsonb := coalesce(p_answers, '[]'::jsonb);
  v_token text := nullif(btrim(coalesce(p_invite_token, '')), '');
  v_inv entity_invitations%ROWTYPE;
  v_app uuid;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'sign_in' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(v_answers) <> 'array' OR jsonb_array_length(v_answers) > 30 OR octet_length(v_answers::text) > 30000 THEN
    RAISE EXCEPTION 'answers_invalid' USING ERRCODE = '22023';
  END IF;

  IF v_type = 'GUILD' THEN
    -- Une guilde à cotisation qui exige une candidature avant paiement filtre ses entrées même si elle est OPEN.
    SELECT true, coalesce(g.is_deleted, false) OR coalesce(g.is_draft, false), g.join_policy::text,
           coalesce(g.requires_application_before_payment, false)
             AND (coalesce(g.euro_membership_enabled, false) OR coalesce(g.enable_membership, false))
      INTO v_found, v_gone, v_policy, v_filtered
    FROM guilds g WHERE g.id = p_entity_id;
  ELSIF v_type = 'POD' THEN
    SELECT true, coalesce(p.is_deleted, false) OR coalesce(p.is_draft, false), p.join_policy::text INTO v_found, v_gone, v_policy
    FROM pods p WHERE p.id = p_entity_id;
  ELSIF v_type = 'COMPANY' THEN
    -- Une organisation n'a pas de règle d'entrée : toujours une candidature, sauf invitation.
    SELECT true, coalesce(c.is_deleted, false), 'APPROVAL_REQUIRED' INTO v_found, v_gone, v_policy
    FROM companies c WHERE c.id = p_entity_id;
  ELSE
    RAISE EXCEPTION 'unknown_entity' USING ERRCODE = '22023';
  END IF;
  IF NOT coalesce(v_found, false) OR coalesce(v_gone, false) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  IF (v_type = 'GUILD' AND EXISTS (SELECT 1 FROM guild_members WHERE guild_id = p_entity_id AND user_id = v_caller))
     OR (v_type = 'COMPANY' AND EXISTS (SELECT 1 FROM company_members WHERE company_id = p_entity_id AND user_id = v_caller))
     OR (v_type = 'POD' AND EXISTS (SELECT 1 FROM pod_members WHERE pod_id = p_entity_id AND user_id = v_caller)) THEN
    RETURN jsonb_build_object('status', 'already_member');
  END IF;

  -- Une invitation valide : lien (jeton) ou invitation nominative de la personne. Elle ne vaut que si celui qui l'a
  -- faite administre encore l'entité.
  IF v_token IS NOT NULL THEN
    SELECT * INTO v_inv FROM entity_invitations
    WHERE token_hash = public.entity_invitation_hash(v_token) AND entity_type = v_type AND entity_id = p_entity_id
      AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
    FOR UPDATE;
    IF v_inv.id IS NULL OR NOT public.entity_join_admin(v_type, p_entity_id, v_inv.created_by) THEN
      RAISE EXCEPTION 'invite_invalid' USING ERRCODE = '42501', HINT = 'Lien d''invitation expiré, déjà utilisé ou inconnu.';
    END IF;
  ELSE
    SELECT * INTO v_inv FROM entity_invitations
    WHERE invited_user_id = v_caller AND entity_type = v_type AND entity_id = p_entity_id
      AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
      AND public.entity_join_admin(v_type, p_entity_id, created_by)
    ORDER BY created_at DESC LIMIT 1
    FOR UPDATE;
  END IF;

  IF v_inv.id IS NOT NULL THEN
    UPDATE entity_invitations SET used_at = now(), used_by = v_caller WHERE id = v_inv.id;
    PERFORM public.entity_join_add_member(v_type, p_entity_id, v_caller);
    -- L'invitation vaut acceptation : une candidature en attente est close, et une guilde qui valide les adhésions
    -- garde une candidature acceptée (par qui a invité), pour que la cotisation reste possible.
    IF v_type = 'GUILD' THEN
      UPDATE guild_applications SET status = 'APPROVED', reviewed_at = now(), reviewed_by_user_id = v_inv.created_by
      WHERE guild_id = p_entity_id AND applicant_user_id = v_caller AND status = 'PENDING';
      IF NOT FOUND AND (v_policy = 'APPROVAL_REQUIRED' OR v_filtered) THEN
        INSERT INTO guild_applications (guild_id, applicant_user_id, answers, status, reviewed_at, reviewed_by_user_id)
        VALUES (p_entity_id, v_caller, v_answers, 'APPROVED', now(), v_inv.created_by);
      END IF;
    ELSIF v_type = 'COMPANY' THEN
      UPDATE company_applications SET status = 'APPROVED', reviewed_at = now(), reviewed_by_user_id = v_inv.created_by
      WHERE company_id = p_entity_id AND applicant_user_id = v_caller AND status = 'PENDING';
    ELSE
      UPDATE pod_applications SET status = 'APPROVED', reviewed_at = now(), reviewed_by_user_id = v_inv.created_by
      WHERE pod_id = p_entity_id AND applicant_user_id = v_caller AND status = 'PENDING';
    END IF;
    RETURN jsonb_build_object('status', 'member', 'invited', true);
  END IF;

  IF v_policy = 'INVITE_ONLY' THEN
    RAISE EXCEPTION 'invite_required' USING ERRCODE = '42501', HINT = 'On rejoint seulement sur invitation.';
  END IF;

  IF v_policy = 'OPEN' AND NOT v_filtered THEN
    PERFORM public.entity_join_add_member(v_type, p_entity_id, v_caller);
    RETURN jsonb_build_object('status', 'member');
  END IF;

  -- Candidature : une seule en attente par personne et entité (index unique partiel).
  v_app := CASE v_type
    WHEN 'GUILD' THEN (SELECT id FROM guild_applications WHERE guild_id = p_entity_id AND applicant_user_id = v_caller AND status = 'PENDING' LIMIT 1)
    WHEN 'COMPANY' THEN (SELECT id FROM company_applications WHERE company_id = p_entity_id AND applicant_user_id = v_caller AND status = 'PENDING' LIMIT 1)
    ELSE (SELECT id FROM pod_applications WHERE pod_id = p_entity_id AND applicant_user_id = v_caller AND status = 'PENDING' LIMIT 1) END;
  IF v_app IS NOT NULL THEN RETURN jsonb_build_object('status', 'pending', 'application_id', v_app); END IF;

  BEGIN
    IF v_type = 'GUILD' THEN
      INSERT INTO guild_applications (guild_id, applicant_user_id, answers, status) VALUES (p_entity_id, v_caller, v_answers, 'PENDING') RETURNING id INTO v_app;
    ELSIF v_type = 'COMPANY' THEN
      INSERT INTO company_applications (company_id, applicant_user_id, answers, status) VALUES (p_entity_id, v_caller, v_answers, 'PENDING') RETURNING id INTO v_app;
    ELSE
      INSERT INTO pod_applications (pod_id, applicant_user_id, answers, status) VALUES (p_entity_id, v_caller, v_answers, 'PENDING') RETURNING id INTO v_app;
    END IF;
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('status', 'pending');
  END;

  -- Les admins (hôtes pour un pod) sont prévenus par la notification prouvée existante ; un échec ne bloque pas.
  BEGIN
    PERFORM public.notify_join_request(lower(v_type), p_entity_id);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'join_entity: notify_join_request failed: %', SQLERRM;
  END;
  RETURN jsonb_build_object('status', 'applied', 'application_id', v_app);
END $$;

REVOKE ALL ON FUNCTION public.join_entity(text, uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_entity(text, uuid, jsonb, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Décider d'une candidature
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.decide_join_application(p_entity_type text, p_application_id uuid, p_approve boolean, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_type text := upper(coalesce(p_entity_type, ''));
  v_entity uuid;
  v_applicant uuid;
  v_status text;
  v_new public.guild_application_status := CASE WHEN p_approve THEN 'APPROVED' ELSE 'REJECTED' END;
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 2000);
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'sign_in' USING ERRCODE = '42501'; END IF;
  IF p_approve IS NULL THEN RAISE EXCEPTION 'decision_missing' USING ERRCODE = '22023'; END IF;
  IF v_type = 'GUILD' THEN
    SELECT guild_id, applicant_user_id, status::text INTO v_entity, v_applicant, v_status FROM guild_applications WHERE id = p_application_id FOR UPDATE;
  ELSIF v_type = 'COMPANY' THEN
    SELECT company_id, applicant_user_id, status::text INTO v_entity, v_applicant, v_status FROM company_applications WHERE id = p_application_id FOR UPDATE;
  ELSIF v_type = 'POD' THEN
    SELECT pod_id, applicant_user_id, status::text INTO v_entity, v_applicant, v_status FROM pod_applications WHERE id = p_application_id FOR UPDATE;
  ELSE
    RAISE EXCEPTION 'unknown_entity' USING ERRCODE = '22023';
  END IF;
  IF v_entity IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF NOT public.entity_join_admin(v_type, v_entity, v_caller) THEN
    RAISE EXCEPTION 'not_admin' USING ERRCODE = '42501', HINT = 'Seuls les admins (l''hôte pour un pod) décident.';
  END IF;
  IF v_status <> 'PENDING' THEN RAISE EXCEPTION 'already_decided' USING ERRCODE = '22023'; END IF;

  IF v_type = 'GUILD' THEN
    UPDATE guild_applications SET status = v_new, reviewed_at = now(), reviewed_by_user_id = v_caller, admin_note = v_note WHERE id = p_application_id;
  ELSIF v_type = 'COMPANY' THEN
    UPDATE company_applications SET status = v_new, reviewed_at = now(), reviewed_by_user_id = v_caller, admin_note = v_note WHERE id = p_application_id;
  ELSE
    UPDATE pod_applications SET status = v_new, reviewed_at = now(), reviewed_by_user_id = v_caller, admin_note = v_note WHERE id = p_application_id;
  END IF;
  IF p_approve THEN PERFORM public.entity_join_add_member(v_type, v_entity, v_applicant); END IF;

  BEGIN
    PERFORM public.notify_application_decision(lower(v_type), p_application_id);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'decide_join_application: notify_application_decision failed: %', SQLERRM;
  END;
  RETURN jsonb_build_object('status', lower(v_new::text));
END $$;

REVOKE ALL ON FUNCTION public.decide_join_application(text, uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_join_application(text, uuid, boolean, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Rôles : un admin d'organisation ne nomme pas un propriétaire (OWNER est au-dessus de ADMIN)
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER voulu (comme dans 20261204100000) : current_user vaut « authenticated » pour un appel direct de
-- l'application, et le propriétaire pour les fonctions de la base, qui font leurs propres contrôles.
CREATE OR REPLACE FUNCTION public.guard_member_role()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_allowed boolean;
  v_company uuid;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR upper(NEW.role::text) NOT IN ('ADMIN', 'OWNER') THEN RETURN NEW; END IF;
  -- Modifier autre chose que le rôle d'un responsable en place.
  IF TG_OP = 'UPDATE' AND NEW.role::text = OLD.role::text AND NEW.user_id = OLD.user_id
     AND to_jsonb(NEW) -> TG_ARGV[0] = to_jsonb(OLD) -> TG_ARGV[0] THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'guild_members' THEN
    -- Comprend la personne qui a créé la guilde.
    v_allowed := public.is_guild_admin((to_jsonb(NEW) ->> 'guild_id')::uuid, auth.uid());
  ELSE
    v_company := (to_jsonb(NEW) ->> 'company_id')::uuid;
    v_allowed := EXISTS (SELECT 1 FROM public.companies c WHERE c.id = v_company AND c.contact_user_id = auth.uid())
      OR CASE WHEN upper(NEW.role::text) = 'OWNER'
           THEN EXISTS (SELECT 1 FROM public.company_members cm
                        WHERE cm.company_id = v_company AND cm.user_id = auth.uid() AND upper(cm.role) = 'OWNER')
           ELSE public.is_company_admin(v_company, auth.uid()) END;
  END IF;
  IF NOT (coalesce(v_allowed, false) OR public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Only an admin can name an admin' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------------
-- 7. Règles d'accès
-- ---------------------------------------------------------------------------
-- Noms trouvés dans supabase/migrations et drizzle/migrations (INSERT ou ALL sur les tables d'appartenance, INSERT
-- et UPDATE sur les candidatures) :
DROP POLICY IF EXISTS "Users can join guilds" ON public.guild_members;
DROP POLICY IF EXISTS "Users can join or admins can add members" ON public.guild_members;
DROP POLICY IF EXISTS "Guild admins manage members" ON public.guild_members;
DROP POLICY IF EXISTS "Users can join companies" ON public.company_members;
DROP POLICY IF EXISTS "Users can join companies or admins can invite" ON public.company_members;
DROP POLICY IF EXISTS "Users can join pods" ON public.pod_members;
DROP POLICY IF EXISTS "Users can join pods or hosts can invite" ON public.pod_members;
DROP POLICY IF EXISTS "Users can submit applications" ON public.guild_applications;
DROP POLICY IF EXISTS "Guild admins can update applications" ON public.guild_applications;
DROP POLICY IF EXISTS "Users can submit pod applications" ON public.pod_applications;
DROP POLICY IF EXISTS "Pod admins can update pod applications" ON public.pod_applications;
DROP POLICY IF EXISTS "Users can submit company applications" ON public.company_applications;
DROP POLICY IF EXISTS "Company admins can update company applications" ON public.company_applications;

-- Et toute autre règle permissive du même genre ajoutée sous un autre nom (Lovable en ajoute) : la migration les
-- nomme dans ses NOTICE. Les règles restrictives restent : elles ne font que fermer.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT tablename, policyname, cmd FROM pg_policies
    WHERE schemaname = 'public' AND permissive = 'PERMISSIVE'
      AND (   (tablename IN ('guild_members', 'company_members', 'pod_members') AND cmd IN ('INSERT', 'ALL'))
           OR (tablename IN ('guild_applications', 'company_applications', 'pod_applications') AND cmd IN ('INSERT', 'UPDATE', 'ALL')))
  LOOP
    RAISE NOTICE 'join_server_side: règle retirée « % » sur % (%)', r.policyname, r.tablename, r.cmd;
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;

-- Ajouter un membre : les admins de la guilde (créateur compris, pour s'inscrire admin à la création) ; les admins
-- de l'organisation, ou la personne de contact pour s'inscrire elle-même à la création ; l'hôte ou le créateur
-- du pod. guard_member_role empêche toujours de nommer un rôle au-dessus du sien.
DROP POLICY IF EXISTS "Guild admins add members" ON public.guild_members;
CREATE POLICY "Guild admins add members" ON public.guild_members FOR INSERT TO authenticated
  WITH CHECK (public.is_guild_admin(guild_id, auth.uid()));
-- « Guild admins manage members » (ALL) donnait aussi la modification et le retrait aux admins : gardés à part.
DROP POLICY IF EXISTS "Guild admins update members" ON public.guild_members;
CREATE POLICY "Guild admins update members" ON public.guild_members FOR UPDATE TO authenticated
  USING (public.is_guild_admin(guild_id, auth.uid())) WITH CHECK (public.is_guild_admin(guild_id, auth.uid()));
DROP POLICY IF EXISTS "Guild admins remove members" ON public.guild_members;
CREATE POLICY "Guild admins remove members" ON public.guild_members FOR DELETE TO authenticated
  USING (public.is_guild_admin(guild_id, auth.uid()));

DROP POLICY IF EXISTS "Company admins add members" ON public.company_members;
CREATE POLICY "Company admins add members" ON public.company_members FOR INSERT TO authenticated
  WITH CHECK (public.is_company_admin(company_id, auth.uid())
    OR (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.companies c WHERE c.id = company_id AND c.contact_user_id = auth.uid())));

DROP POLICY IF EXISTS "Pod hosts add members" ON public.pod_members;
CREATE POLICY "Pod hosts add members" ON public.pod_members FOR INSERT TO authenticated
  WITH CHECK (public.is_pod_host(pod_id, auth.uid()));

-- Candidatures : plus d'écriture directe, même si une règle revenait.
REVOKE INSERT, UPDATE ON public.guild_applications, public.company_applications, public.pod_applications FROM anon, authenticated;

-- Vérification (Lovable) : ces trois règles seules doivent rester en INSERT ou ALL.
--   SELECT tablename, policyname, permissive, cmd, with_check FROM pg_policies
--   WHERE schemaname = 'public' AND cmd IN ('INSERT', 'ALL', 'UPDATE')
--     AND tablename IN ('guild_members', 'company_members', 'pod_members', 'guild_applications', 'company_applications', 'pod_applications')
--   ORDER BY tablename, cmd, policyname;
