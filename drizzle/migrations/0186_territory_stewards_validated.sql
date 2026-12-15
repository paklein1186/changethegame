-- Stewards validés (décisions de PA, 2026-12-15) : on ne devient steward d'un territoire que sur une demande acceptée
-- par un steward déjà en place ou par un admin de la plateforme, ou en acceptant l'invitation de l'un d'eux. Personne
-- ne peut plus se proclamer steward.
--
-- Avant : être steward, c'est avoir un lien trust_edges « stewardship » actif profil → territoire, et la seule règle
-- d'écriture était created_by = auth.uid(). N'importe qui pouvait donc s'insérer ce lien (l'écran « pionnier » le
-- faisait), ou transformer une de ses attestations en stewardship (type, cible ou statut). Ce lien donne le droit de
-- modifier le territoire et de décider des demandes de stewardship, validées jusqu'ici par l'écran seulement. La
-- fonction edge invite-territory-steward écrivait le lien avec la clé de service, sans l'accord de la personne.
--
--   1. is_territory_steward / territory_has_steward / can_manage_territory_stewards : qui est steward, et qui décide
--      (un steward du territoire ou un admin de la plateforme), lus partout de la même façon.
--   2. Garde trg_trust_edges_territory_stewardship_guard (INSERT et UPDATE, déclencheur à part pour se combiner avec
--      les autres gardes de trust_edges) : un lien stewardship vers un territoire ne naît, ni ne s'obtient par une
--      modification (type, cible, origine, réactivation), que par le déclencheur du créateur du territoire, la clé de
--      service ou les fonctions de décision ci-dessous (réglage local ctg.stewardship_grant). Le retrait (statut
--      retracted/outdated) et la suppression de sa propre stewardship restent libres : démissionner reste possible.
--   3. Le créateur d'un territoire en devient toujours steward (même déclencheur, ouvert par le réglage local).
--   4. stewardship_requests est réutilisée : plus d'INSERT ni d'UPDATE directs. request_territory_stewardship crée
--      une demande en attente (une seule à la fois par personne et territoire) et prévient les stewards du territoire
--      ou, s'il n'en a aucun, les admins de la plateforme ; decide_territory_stewardship (steward du territoire ou
--      admin de la plateforme, jamais sur sa propre demande sauf un admin de la plateforme) crée le lien si elle est
--      acceptée et prévient la personne. assign_territory_steward garde la nomination de la page d'administration,
--      comme une demande acceptée par l'admin, qui peut s'y nommer lui-même. Pas de règle de territoire parent : les
--      règles existantes ne regardent que le territoire lui-même.
--   5. Invitations (kind = 'invitation') : invite_territory_steward (un steward du territoire ou un admin de la
--      plateforme) dépose une invitation en attente au nom de la personne invitée et la prévient ; elle l'accepte ou
--      la refuse par respond_territory_stewardship_invitation, qui crée le lien par le même chemin que la décision et
--      prévient l'inviteur. La fonction edge ne fait plus que retrouver le compte par son e-mail.
--   6. upsert_stewardship_edge et create_eco_quest_otg_edges, appelés seulement par le déclencheur des quêtes
--      écologiques, ne sont plus exécutables par les comptes (created_by était libre).
--   7. « À traiter » : home_pending_actions (territory_steward pour les stewards du territoire,
--      territory_steward_invitation pour la personne invitée) et platform_pending_actions (territory_steward,
--      territoires sans steward).
--   8. Textes des notifications (repli français, en phase avec src/i18n/fr.json).
--
-- Aucun steward en place n'est retiré, auto-proclamés compris (décision de PA du 2026-12-15 : « ok au début »). Les
-- stewardships ne passent plus en « outdated » faute de renouvellement (trust-renewal-cron les exclut).
-- Retour arrière : supabase/rollbacks/20270119160000_territory_stewards_validated.sql.
-- Test : supabase/tests/territory_stewards_rls.sql.

-- ─── 1. Qui est steward ───────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_territory_steward(p_territory uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_territory IS NOT NULL AND p_user IS NOT NULL AND EXISTS (
    SELECT 1 FROM trust_edges te
    WHERE te.to_node_id = p_territory AND te.to_node_type = 'territory'
      AND te.from_node_type = 'profile' AND te.from_node_id = p_user
      AND te.edge_type = 'stewardship' AND te.status = 'active')
$$;
REVOKE ALL ON FUNCTION public.is_territory_steward(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_territory_steward(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.territory_has_steward(p_territory uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM trust_edges te
    WHERE te.to_node_id = p_territory AND te.to_node_type = 'territory'
      AND te.from_node_type = 'profile' AND te.edge_type = 'stewardship' AND te.status = 'active')
$$;
REVOKE ALL ON FUNCTION public.territory_has_steward(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.territory_has_steward(uuid) TO authenticated, service_role;

-- Qui décide des demandes et invite : un steward du territoire ou un admin de la plateforme.
CREATE OR REPLACE FUNCTION public.can_manage_territory_stewards(p_territory uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_territory IS NOT NULL AND p_user IS NOT NULL AND (
    public.is_territory_steward(p_territory, p_user)
    OR EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = p_user AND ur.role::text IN ('admin', 'superadmin')))
$$;
REVOKE ALL ON FUNCTION public.can_manage_territory_stewards(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_territory_stewards(uuid, uuid) TO authenticated, service_role;

-- ─── 2. Garde des liens stewardship vers un territoire ────────────────────────────────────────────────────────────
-- Un lien compte comme stewardship d'un territoire s'il vise le type « territory » ou l'identifiant d'un territoire :
-- certaines lectures (demandes, portail) ne regardent que to_node_id.
CREATE OR REPLACE FUNCTION public.guard_territory_stewardship_edge()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role text := coalesce(auth.role(), '');
BEGIN
  IF NEW.edge_type::text <> 'stewardship' THEN RETURN NEW; END IF;
  IF NEW.to_node_type::text <> 'territory' AND NOT EXISTS (SELECT 1 FROM territories t WHERE t.id = NEW.to_node_id) THEN
    RETURN NEW;
  END IF;
  -- La même intendance qui reste ou cesse d'être active (score, note, confirmation, retrait) : rien n'est obtenu.
  IF TG_OP = 'UPDATE' AND OLD.edge_type::text = 'stewardship'
     AND OLD.from_node_type = NEW.from_node_type AND OLD.from_node_id = NEW.from_node_id
     AND OLD.to_node_type = NEW.to_node_type AND OLD.to_node_id = NEW.to_node_id
     AND (OLD.status::text = 'active' OR NEW.status::text <> 'active') THEN
    RETURN NEW;
  END IF;
  -- Fonctions de décision et déclencheur du créateur (réglage local), clé de service, session directe (migrations).
  IF coalesce(current_setting('ctg.stewardship_grant', true), '') = 'on'
     OR v_role = 'service_role'
     OR (auth.uid() IS NULL AND v_role = '') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Territory stewardship is granted only on a request accepted by a steward or a platform admin'
    USING ERRCODE = '42501', HINT = 'Use request_territory_stewardship.';
END $$;
REVOKE ALL ON FUNCTION public.guard_territory_stewardship_edge() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_trust_edges_territory_stewardship_guard ON public.trust_edges;
CREATE TRIGGER trg_trust_edges_territory_stewardship_guard
  BEFORE INSERT OR UPDATE OF edge_type, from_node_type, from_node_id, to_node_type, to_node_id, status ON public.trust_edges
  FOR EACH ROW EXECUTE FUNCTION public.guard_territory_stewardship_edge();

-- ─── 3. Le créateur d'un territoire en devient steward ────────────────────────────────────────────────────────────
-- Repris de 20261127190000 ; seule l'ouverture du réglage local autour de l'insertion change.
CREATE OR REPLACE FUNCTION public.territory_creator_becomes_steward()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev text := coalesce(current_setting('ctg.stewardship_grant', true), '');
BEGIN
  IF NEW.created_by_user_id IS NULL
     OR NOT EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = NEW.created_by_user_id AND coalesce(p.is_agent, false) = false)
     OR EXISTS (SELECT 1 FROM trust_edges te
                WHERE te.from_node_type = 'profile' AND te.from_node_id::text = NEW.created_by_user_id::text
                  AND te.to_node_type = 'territory' AND te.to_node_id::text = NEW.id::text
                  AND te.edge_type = 'stewardship' AND te.status = 'active') THEN
    RETURN NEW;
  END IF;

  BEGIN
    PERFORM set_config('ctg.stewardship_grant', 'on', true);
    INSERT INTO trust_edges (
      from_node_type, from_node_id, to_node_type, to_node_id, edge_type,
      score, status, visibility, created_by, context_territory_id, tags, note, last_confirmed_at
    ) VALUES (
      'profile', NEW.created_by_user_id, 'territory', NEW.id, 'stewardship',
      3, 'active', 'public', NEW.created_by_user_id, NEW.id, ARRAY['founder'], 'Créateur du territoire', now()
    );
    PERFORM set_config('ctg.stewardship_grant', v_prev, true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('ctg.stewardship_grant', v_prev, true);
    RAISE WARNING 'territory % : steward du créateur non ajouté (%)', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.territory_creator_becomes_steward() FROM PUBLIC, anon, authenticated;

-- ─── 4. Demandes ──────────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.stewardship_requests ADD COLUMN IF NOT EXISTS motivation text;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stewardship_requests_motivation_length') THEN
    ALTER TABLE public.stewardship_requests
      ADD CONSTRAINT stewardship_requests_motivation_length CHECK (motivation IS NULL OR char_length(motivation) <= 1000);
  END IF;
END $$;
COMMENT ON COLUMN public.stewardship_requests.motivation IS
  'Ce que la personne dit en demandant (1 000 caractères au plus), lu par qui décide.';
CREATE INDEX IF NOT EXISTS idx_stewardship_requests_pending
  ON public.stewardship_requests (territory_id) WHERE status = 'pending';

-- Plus d'écriture directe : une demande naît par request_territory_stewardship et se décide par
-- decide_territory_stewardship (l'ancien UPDATE laissait un steward approuver sans lien, ou un lien sans demande).
DROP POLICY IF EXISTS "Users can create requests" ON public.stewardship_requests;
DROP POLICY IF EXISTS "Stewards can update requests" ON public.stewardship_requests;
REVOKE INSERT, UPDATE, DELETE ON public.stewardship_requests FROM anon, authenticated;
GRANT SELECT ON public.stewardship_requests TO authenticated;
GRANT ALL ON public.stewardship_requests TO service_role;
DROP POLICY IF EXISTS "Stewards can view territory requests" ON public.stewardship_requests;
CREATE POLICY "Stewards can view territory requests" ON public.stewardship_requests FOR SELECT TO authenticated
  USING (public.is_territory_steward(territory_id, auth.uid())
         OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin'));

-- Demande (kind = 'request') : la personne demande, un steward ou un admin de la plateforme décide.
-- Invitation (kind = 'invitation') : un steward ou un admin de la plateforme invite (invited_by_user_id), la personne
-- invitée (requester_user_id) accepte ou refuse. Une seule ligne en attente à la fois par personne et territoire.
ALTER TABLE public.stewardship_requests ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'request';
ALTER TABLE public.stewardship_requests
  ADD COLUMN IF NOT EXISTS invited_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stewardship_requests_kind_check') THEN
    ALTER TABLE public.stewardship_requests
      ADD CONSTRAINT stewardship_requests_kind_check CHECK (kind IN ('request', 'invitation'));
  END IF;
END $$;
COMMENT ON COLUMN public.stewardship_requests.kind IS
  'request : la personne demande, un steward ou un admin décide ; invitation : un steward ou un admin invite, la personne répond.';
COMMENT ON COLUMN public.stewardship_requests.invited_by_user_id IS
  'Qui a invité (invitations seulement). Vidé si son compte est supprimé : l''invitation n''est alors plus valable.';
CREATE INDEX IF NOT EXISTS idx_stewardship_requests_invited_by
  ON public.stewardship_requests (invited_by_user_id, created_at) WHERE kind = 'invitation';

-- Le seul chemin qui crée le lien après une demande acceptée ou une invitation acceptée (réglage local), au nom de la
-- personne (created_by), qui peut donc le retirer ou le supprimer elle-même. Les autres lignes en attente de la même
-- personne sur le même territoire n'ont plus d'objet. Jamais appelée par un compte.
CREATE OR REPLACE FUNCTION public.territory_stewardship_grant(p_request_id uuid, p_territory uuid, p_user uuid, p_tag text, p_note text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_prev text := coalesce(current_setting('ctg.stewardship_grant', true), '');
BEGIN
  IF NOT public.is_territory_steward(p_territory, p_user) THEN
    PERFORM set_config('ctg.stewardship_grant', 'on', true);
    INSERT INTO trust_edges (
      from_node_type, from_node_id, to_node_type, to_node_id, edge_type,
      score, status, visibility, created_by, context_territory_id, tags, note, last_confirmed_at
    ) VALUES (
      'profile', p_user, 'territory', p_territory, 'stewardship',
      3, 'active', 'public', p_user, p_territory, ARRAY[p_tag], p_note, now()
    );
    PERFORM set_config('ctg.stewardship_grant', v_prev, true);
  END IF;
  UPDATE stewardship_requests SET status = 'superseded', updated_at = now()
  WHERE territory_id = p_territory AND requester_user_id = p_user AND status = 'pending' AND id <> p_request_id;
END $$;
REVOKE ALL ON FUNCTION public.territory_stewardship_grant(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.request_territory_stewardship(p_territory_id uuid, p_motivation text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  t territories%ROWTYPE;
  v_id uuid;
  v_actor text;
  r record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM territories WHERE id = p_territory_id;
  IF t.id IS NULL OR coalesce(t.is_deleted, false) THEN RAISE EXCEPTION 'Territory not found' USING ERRCODE = '22023'; END IF;
  IF public.is_territory_steward(t.id, v_uid) THEN RAISE EXCEPTION 'already_steward' USING ERRCODE = '22023'; END IF;

  -- Une seule demande en attente par personne et territoire, même sur deux clics simultanés.
  PERFORM pg_advisory_xact_lock(hashtextextended('stewardship_request:' || t.id::text || ':' || v_uid::text, 0));
  -- Une invitation attend déjà la personne : elle y répond plutôt que de demander.
  IF EXISTS (SELECT 1 FROM stewardship_requests s WHERE s.territory_id = t.id AND s.requester_user_id = v_uid
             AND s.status = 'pending' AND s.kind = 'invitation') THEN
    RAISE EXCEPTION 'invitation_pending' USING ERRCODE = '22023';
  END IF;
  SELECT s.id INTO v_id FROM stewardship_requests s
  WHERE s.territory_id = t.id AND s.requester_user_id = v_uid AND s.status = 'pending' AND s.kind = 'request'
  ORDER BY s.created_at LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  INSERT INTO stewardship_requests (territory_id, requester_user_id, motivation, kind)
  VALUES (t.id, v_uid, nullif(btrim(left(p_motivation, 1000)), ''), 'request')
  RETURNING id INTO v_id;

  v_actor := public.notification_actor_name(v_uid);
  IF public.territory_has_steward(t.id) THEN
    -- Les stewards en place décident, depuis l'onglet d'administration du territoire.
    FOR r IN
      SELECT DISTINCT te.from_node_id AS user_id FROM trust_edges te
      WHERE te.to_node_id = t.id AND te.to_node_type = 'territory' AND te.from_node_type = 'profile'
        AND te.edge_type = 'stewardship' AND te.status = 'active' AND te.from_node_id <> v_uid
    LOOP
      PERFORM public.notification_write(v_uid, r.user_id, 'TERRITORY_STEWARD_REQUESTED', 'territoryStewardRequested',
        jsonb_build_object('actor', v_actor, 'territory', t.name), 'TERRITORY', t.id::text,
        '/territories/' || t.id::text || '?tab=admin', jsonb_build_object('sourceId', v_id::text));
    END LOOP;
  ELSE
    -- Territoire sans steward (« pionnier ») : les admins de la plateforme décident depuis leur « À traiter ».
    FOR r IN SELECT DISTINCT ur.user_id FROM user_roles ur WHERE ur.role::text IN ('admin', 'superadmin') AND ur.user_id <> v_uid LOOP
      PERFORM public.notification_write(v_uid, r.user_id, 'TERRITORY_STEWARD_REQUESTED', 'territoryPioneerRequested',
        jsonb_build_object('actor', v_actor, 'territory', t.name), 'TERRITORY', t.id::text, '/admin',
        jsonb_build_object('sourceId', v_id::text));
    END LOOP;
  END IF;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.request_territory_stewardship(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_territory_stewardship(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.decide_territory_stewardship(p_request_id uuid, p_approve boolean)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  r stewardship_requests%ROWTYPE;
  t territories%ROWTYPE;
  v_status text;
  v_platform boolean;
BEGIN
  IF v_uid IS NULL OR p_approve IS NULL THEN RAISE EXCEPTION 'Request not found' USING ERRCODE = '42501'; END IF;
  -- Une invitation se décide par la personne invitée (respond_territory_stewardship_invitation), jamais ici.
  SELECT * INTO r FROM stewardship_requests WHERE id = p_request_id AND kind = 'request';
  -- Ni demande inconnue ni droit absent ne se distinguent : rien n'apprend qu'une demande existe.
  IF r.id IS NULL OR NOT public.can_manage_territory_stewards(r.territory_id, v_uid) THEN
    RAISE EXCEPTION 'Request not found' USING ERRCODE = '42501';
  END IF;
  -- Personne ne décide sa propre demande, sauf un admin de la plateforme, qui peut se nommer lui-même (décision de PA
  -- du 2026-12-15).
  v_platform := EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = v_uid AND ur.role::text IN ('admin', 'superadmin'));
  IF r.requester_user_id = v_uid AND NOT v_platform THEN
    RAISE EXCEPTION 'Nobody decides their own stewardship request' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO r FROM stewardship_requests WHERE id = p_request_id AND status = 'pending' FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'already_decided' USING ERRCODE = '22023'; END IF;
  SELECT * INTO t FROM territories WHERE id = r.territory_id;

  IF p_approve THEN
    IF t.id IS NULL OR coalesce(t.is_deleted, false) THEN RAISE EXCEPTION 'Territory not found' USING ERRCODE = '22023'; END IF;
    PERFORM public.territory_stewardship_grant(r.id, t.id, r.requester_user_id, 'steward-approved', 'Demande acceptée');
  END IF;

  v_status := CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END;
  UPDATE stewardship_requests
  SET status = v_status, reviewed_by_user_id = v_uid, reviewed_at = now(), updated_at = now()
  WHERE id = r.id;

  PERFORM public.notification_write(v_uid, r.requester_user_id, 'TERRITORY_STEWARD_DECIDED',
    CASE WHEN p_approve THEN 'territoryStewardAccepted' ELSE 'territoryStewardRefused' END,
    jsonb_build_object('territory', coalesce(t.name, '')), 'TERRITORY', r.territory_id::text,
    '/territories/' || r.territory_id::text || CASE WHEN p_approve THEN '?tab=admin' ELSE '' END,
    jsonb_build_object('sourceId', r.id::text));
  RETURN v_status;
END $$;
REVOKE ALL ON FUNCTION public.decide_territory_stewardship(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_territory_stewardship(uuid, boolean) TO authenticated;

-- Nomination depuis Admin › Stewards : une demande au nom de la personne, acceptée aussitôt par l'admin, pour que
-- chaque steward ait une trace (demande acceptée). Un admin de la plateforme peut s'y nommer lui-même (décision de PA
-- du 2026-12-15) ; personne d'autre ne nomme qui que ce soit.
CREATE OR REPLACE FUNCTION public.assign_territory_steward(p_territory_id uuid, p_user_id uuid)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = p_user_id) THEN
    RAISE EXCEPTION 'Profile not found' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM territories WHERE id = p_territory_id AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'Territory not found' USING ERRCODE = '22023';
  END IF;
  IF public.is_territory_steward(p_territory_id, p_user_id) THEN RAISE EXCEPTION 'already_steward' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('stewardship_request:' || p_territory_id::text || ':' || p_user_id::text, 0));
  SELECT s.id INTO v_id FROM stewardship_requests s
  WHERE s.territory_id = p_territory_id AND s.requester_user_id = p_user_id AND s.status = 'pending' AND s.kind = 'request'
  ORDER BY s.created_at LIMIT 1;
  IF v_id IS NULL THEN
    INSERT INTO stewardship_requests (territory_id, requester_user_id, note, kind)
    VALUES (p_territory_id, p_user_id, 'admin_assigned', 'request') RETURNING id INTO v_id;
  END IF;
  RETURN public.decide_territory_stewardship(v_id, true);
END $$;
REVOKE ALL ON FUNCTION public.assign_territory_steward(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_territory_steward(uuid, uuid) TO authenticated;

-- ─── 5. Invitations ───────────────────────────────────────────────────────────────────────────────────────────────
-- Un steward du territoire (ou un admin de la plateforme) invite une personne : une invitation en attente à son nom,
-- et elle est prévenue. Si elle avait déjà demandé, l'invitation vaut acceptation de sa demande (l'inviteur peut la
-- décider). Rend 'invited' ou 'approved'. 20 invitations par jour et par inviteur au plus.
CREATE OR REPLACE FUNCTION public.invite_territory_steward(p_territory_id uuid, p_user_id uuid)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  t territories%ROWTYPE;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM territories WHERE id = p_territory_id;
  IF t.id IS NULL OR coalesce(t.is_deleted, false) THEN RAISE EXCEPTION 'Territory not found' USING ERRCODE = '22023'; END IF;
  IF NOT public.can_manage_territory_stewards(t.id, v_uid) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
  IF p_user_id IS NULL OR p_user_id = v_uid THEN RAISE EXCEPTION 'own_invitation' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = p_user_id AND NOT coalesce(p.is_agent, false)) THEN
    RAISE EXCEPTION 'Profile not found' USING ERRCODE = '22023';
  END IF;
  IF public.is_territory_steward(t.id, p_user_id) THEN RAISE EXCEPTION 'already_steward' USING ERRCODE = '22023'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('stewardship_request:' || t.id::text || ':' || p_user_id::text, 0));
  SELECT s.id INTO v_id FROM stewardship_requests s
  WHERE s.territory_id = t.id AND s.requester_user_id = p_user_id AND s.status = 'pending' AND s.kind = 'request'
  ORDER BY s.created_at LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN public.decide_territory_stewardship(v_id, true); END IF;
  -- Une invitation attend déjà : la même, sans nouvelle notification.
  IF EXISTS (SELECT 1 FROM stewardship_requests s WHERE s.territory_id = t.id AND s.requester_user_id = p_user_id
             AND s.status = 'pending' AND s.kind = 'invitation') THEN
    RETURN 'invited';
  END IF;
  IF (SELECT count(*) FROM stewardship_requests s WHERE s.invited_by_user_id = v_uid AND s.kind = 'invitation'
        AND s.created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'too_many_invitations' USING ERRCODE = '54000';
  END IF;

  INSERT INTO stewardship_requests (territory_id, requester_user_id, kind, invited_by_user_id, note)
  VALUES (t.id, p_user_id, 'invitation', v_uid, 'invitation') RETURNING id INTO v_id;
  PERFORM public.notification_write(v_uid, p_user_id, 'TERRITORY_STEWARD_INVITED', 'territoryStewardInvited',
    jsonb_build_object('actor', public.notification_actor_name(v_uid), 'territory', t.name), 'TERRITORY', t.id::text,
    '/territories/' || t.id::text, jsonb_build_object('sourceId', v_id::text));
  RETURN 'invited';
END $$;
REVOKE ALL ON FUNCTION public.invite_territory_steward(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_territory_steward(uuid, uuid) TO authenticated;

-- La personne invitée, et elle seule, accepte ou refuse. L'acceptation crée le lien par le même chemin que
-- decide_territory_stewardship, tant que l'inviteur est encore steward du territoire ou admin de la plateforme ; sinon
-- l'invitation n'est plus valable ('withdrawn'). L'inviteur est prévenu de la réponse. Rend 'approved', 'rejected'
-- ou 'withdrawn'.
CREATE OR REPLACE FUNCTION public.respond_territory_stewardship_invitation(p_request_id uuid, p_accept boolean)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  r stewardship_requests%ROWTYPE;
  t territories%ROWTYPE;
  v_status text;
BEGIN
  IF v_uid IS NULL OR p_accept IS NULL THEN RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM stewardship_requests WHERE id = p_request_id AND kind = 'invitation' AND requester_user_id = v_uid;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM stewardship_requests WHERE id = p_request_id AND status = 'pending' FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'already_decided' USING ERRCODE = '22023'; END IF;
  SELECT * INTO t FROM territories WHERE id = r.territory_id;

  IF p_accept THEN
    IF t.id IS NULL OR coalesce(t.is_deleted, false) THEN RAISE EXCEPTION 'Territory not found' USING ERRCODE = '22023'; END IF;
    IF NOT public.can_manage_territory_stewards(t.id, r.invited_by_user_id) THEN
      UPDATE stewardship_requests SET status = 'withdrawn', reviewed_by_user_id = v_uid, reviewed_at = now(), updated_at = now()
      WHERE id = r.id;
      RETURN 'withdrawn';
    END IF;
    PERFORM public.territory_stewardship_grant(r.id, t.id, v_uid, 'co-steward', 'Invitation acceptée');
  END IF;

  v_status := CASE WHEN p_accept THEN 'approved' ELSE 'rejected' END;
  UPDATE stewardship_requests SET status = v_status, reviewed_by_user_id = v_uid, reviewed_at = now(), updated_at = now()
  WHERE id = r.id;

  PERFORM public.notification_write(v_uid, r.invited_by_user_id, 'TERRITORY_STEWARD_INVITATION_ANSWERED',
    CASE WHEN p_accept THEN 'territoryStewardInvitationAccepted' ELSE 'territoryStewardInvitationDeclined' END,
    jsonb_build_object('actor', public.notification_actor_name(v_uid), 'territory', coalesce(t.name, '')),
    'TERRITORY', r.territory_id::text, '/territories/' || r.territory_id::text, jsonb_build_object('sourceId', r.id::text));
  RETURN v_status;
END $$;
REVOKE ALL ON FUNCTION public.respond_territory_stewardship_invitation(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_territory_stewardship_invitation(uuid, boolean) TO authenticated;

-- ─── 6. Liens de stewardship des quêtes écologiques ───────────────────────────────────────────────────────────────
-- upsert_stewardship_edge prenait un created_by libre et restait exécutable par tout compte ; seul
-- create_eco_quest_otg_edges l'appelle, depuis le déclencheur des quêtes écologiques (SECURITY DEFINER), et aucun
-- écran ne les appelle. Les deux sont réservées au serveur ; le déclencheur continue de les appeler.
DO $$
DECLARE
  v_sig text;
BEGIN
  FOREACH v_sig IN ARRAY ARRAY[
    'public.upsert_stewardship_edge(public.trust_node_type, uuid, public.trust_node_type, uuid, public.trust_edge_type, numeric, uuid, uuid, uuid, uuid, text[])',
    'public.create_eco_quest_otg_edges(uuid)']
  LOOP
    IF to_regprocedure(v_sig) IS NULL THEN
      RAISE NOTICE 'territory_stewards_validated : fonction absente, ignorée (%)', v_sig;
      CONTINUE;
    END IF;
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_sig);
  END LOOP;
END $$;

-- ─── 7. « À traiter » ─────────────────────────────────────────────────────────────────────────────────────────────
-- home_pending_actions repris de 20270117170000, deux branches ajoutées à la fin.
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

-- platform_pending_actions repris de 20270116160000, une branche ajoutée après les fiches d'acteurs.
CREATE OR REPLACE FUNCTION public.platform_pending_actions()
RETURNS TABLE (kind text, item_id uuid, entity_id uuid, title text, detail text, severity text,
  created_at timestamptz, link text, total integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_super boolean;
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  v_super := public.has_role(v_uid, 'superadmin');

  RETURN QUERY
  WITH items AS (
    SELECT 'claim'::text AS kind, c.id AS item_id, c.guild_id AS entity_id, g.name::text AS title,
      concat_ws(' — ', p.name, nullif(left(btrim(c.message), 160), ''))::text AS detail, NULL::text AS severity,
      c.created_at, ('/guilds/' || c.guild_id)::text AS link
    FROM guild_claim_requests c
    JOIN guilds g ON g.id = c.guild_id
    LEFT JOIN profiles p ON p.user_id = c.user_id
    WHERE c.status = 'pending'

    UNION ALL
    SELECT 'company_claim', cc.id, cc.company_id, co.name::text,
      concat_ws(' — ', p.name, nullif(left(btrim(cc.message), 160), ''))::text, NULL, cc.created_at,
      ('/companies/' || cc.company_id)::text
    FROM company_claim_requests cc
    JOIN companies co ON co.id = cc.company_id
    LEFT JOIN profiles p ON p.user_id = cc.user_id
    WHERE cc.status = 'pending'

    -- Demandes de stewardship d'un territoire qui n'a aucun steward (« pionnier ») : la plateforme décide
    -- (20270119160000). Celles d'un territoire qui en a vont dans l'« À traiter » de ses stewards.
    UNION ALL
    SELECT 'territory_steward', sr.id, sr.territory_id, t.name::text,
      concat_ws(' — ', p.name, nullif(left(btrim(sr.motivation), 160), ''))::text, NULL, sr.created_at,
      ('/territories/' || sr.territory_id)::text
    FROM stewardship_requests sr
    JOIN territories t ON t.id = sr.territory_id
    LEFT JOIN profiles p ON p.user_id = sr.requester_user_id
    WHERE sr.status = 'pending' AND sr.kind = 'request' AND NOT coalesce(t.is_deleted, false)
      AND NOT public.territory_has_steward(sr.territory_id)

    UNION ALL
    SELECT 'report', r.id,
      CASE WHEN r.target_id::text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN r.target_id::text::uuid END,
      coalesce(nullif(left(btrim(r.reason), 160), ''), lower(r.target_type)), lower(r.target_type), NULL, r.created_at,
      '/admin/content/reports'
    FROM reports r
    WHERE upper(r.status) = 'PENDING'

    UNION ALL
    SELECT 'excerpt_report', er.id, er.excerpt_id, coalesce(nullif(left(btrim(e.excerpt_text), 160), ''), er.reason),
      concat_ws(' — ', er.reason, nullif(left(btrim(er.custom_reason), 120), '')), NULL, er.created_at,
      '/admin/content/excerpt-reports'
    FROM starred_excerpt_reports er
    LEFT JOIN starred_excerpts e ON e.id = er.excerpt_id
    WHERE er.status = 'PENDING'

    UNION ALL
    SELECT 'distribution_concern', d.id, d.quest_id, coalesce(q.title, '—')::text, left(btrim(d.reason), 160), d.severity,
      d.created_at, '/admin/economy/distribution-concerns'
    FROM distribution_unfairness_reports d
    LEFT JOIN quests q ON q.id = d.quest_id
    WHERE v_super AND d.status IN ('open', 'reviewing')

    UNION ALL
    SELECT 'idea', f.id, NULL, left(btrim(f.original_text), 160), NULL, NULL, f.created_at, '/admin/content/feature-suggestions'
    FROM feature_suggestions f
    WHERE f.status = 'NEW'

    UNION ALL
    SELECT 'payment_failed', g.id, g.id, g.name::text, x.n::text, NULL, x.since, ('/guilds/' || g.id)::text
    FROM (
      SELECT y.guild_id, count(*)::int AS n, min(y.at) AS since FROM (
        SELECT pl.guild_id, pl.updated_at AS at FROM user_guild_plans pl WHERE pl.status = 'past_due'
        UNION ALL
        SELECT o.guild_id, o.created_at FROM guild_seat_orders o WHERE o.status = 'past_due'
      ) y GROUP BY y.guild_id
    ) x
    JOIN guilds g ON g.id = x.guild_id

    UNION ALL
    SELECT 'new_user', p.user_id, p.user_id, coalesce(nullif(btrim(p.name), ''), '—')::text, NULL, NULL, p.created_at,
      '/admin/community/users'
    FROM profiles p
    LEFT JOIN auth.users u ON u.id = p.user_id
    WHERE p.created_at >= now() - interval '7 days'
      AND coalesce(u.email, '') NOT LIKE 'demo+%@changethegame.xyz'
  ),
  ranked AS (
    SELECT i.*, row_number() OVER (PARTITION BY i.kind ORDER BY i.created_at DESC) AS rn,
      count(*) OVER (PARTITION BY i.kind)::int AS total
    FROM items i
  )
  SELECT r.kind, r.item_id, r.entity_id, r.title, r.detail, r.severity, r.created_at, r.link, r.total
  FROM ranked r
  WHERE r.rn <= 5
  ORDER BY r.kind, r.created_at DESC;
END $$;

REVOKE ALL ON FUNCTION public.platform_pending_actions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_pending_actions() TO authenticated;

-- ─── 8. Textes des notifications (repli français, en phase avec src/i18n/fr.json) ─────────────────────────────────
-- Repris tel quel de 20270117230000 ; sept clés ajoutées à la fin.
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
    ('territoryStewardInvitationDeclined', 'Invitation déclinée : {{territory}}', '{{actor}} a décliné votre invitation à rejoindre les stewards de {{territory}}')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;


NOTIFY pgrst, 'reload schema';

-- ── Renouvellement : une stewardship ne se renouvelle pas ───────────────────────────────────────────────────
-- Repris de 20270119130000 ; seul le refus des stewardships est ajouté (le cron ne les fait plus expirer).
CREATE OR REPLACE FUNCTION public.process_trust_renewal(p_edge_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _edge RECORD;
  _target_name TEXT;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND (auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  -- Verify the edge belongs to the user (row locked: two renewals at once wait for each other)
  SELECT * INTO _edge FROM trust_edges WHERE id = p_edge_id AND created_by = p_user_id AND status = 'active' FOR UPDATE;
  IF _edge IS NULL THEN
    RETURN jsonb_build_object('error', 'Edge not found or not owned by you');
  END IF;
  -- Une stewardship ne se renouvelle pas (décision de PA du 2026-12-15) : ni confirmation ni crédits.
  IF _edge.edge_type::text = 'stewardship' THEN
    RETURN jsonb_build_object('error', 'Une stewardship ne se renouvelle pas');
  END IF;
  IF _edge.last_confirmed_at IS NOT NULL AND _edge.last_confirmed_at > now() - interval '12 months' THEN
    RAISE EXCEPTION 'Une attestation se renouvelle 12 mois après sa dernière confirmation' USING ERRCODE = '22023';
  END IF;

  UPDATE trust_edges
  SET last_confirmed_at = now(),
      updated_at = now(),
      renewal_notified_at = NULL,
      renewal_credit_granted = true
  WHERE id = p_edge_id;

  -- Grant +2 credits for renewal, once per attestation
  IF NOT coalesce(_edge.renewal_credit_granted, false) THEN
    INSERT INTO credit_transactions (user_id, amount, type, source, related_entity_type, related_entity_id)
    VALUES (p_user_id, 2, 'TRUST_RENEWAL', 'Trust attestation renewed', 'trust_edge', p_edge_id::text);

    UPDATE profiles SET credits_balance = credits_balance + 2 WHERE user_id = p_user_id;
  END IF;

  IF _edge.to_node_type = 'profile' THEN
    SELECT name INTO _target_name FROM profiles WHERE user_id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'guild' THEN
    SELECT name INTO _target_name FROM guilds WHERE id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'quest' THEN
    SELECT title INTO _target_name FROM quests WHERE id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'service' THEN
    SELECT title INTO _target_name FROM services WHERE id = _edge.to_node_id::uuid;
  ELSIF _edge.to_node_type = 'partner_entity' THEN
    SELECT name INTO _target_name FROM companies WHERE id = _edge.to_node_id::uuid;
  END IF;

  RETURN jsonb_build_object('success', true, 'target_name', COALESCE(_target_name, 'Unknown'));
END;
$function$;
