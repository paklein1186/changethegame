-- Une seule structure porteuse par quête ; des co-hôtes qui acceptent (décisions de PA, 2026-12-15).
--
-- La structure qui porte une quête avait cinq représentations (audit de l'architecture d'appartenance) :
-- quests.guild_id / company_id, owner_type / owner_id, quest_hosts, quest_affiliations, guild_entity_links. Les
-- écrans écrivaient l'hôte principal et les co-hôtes directement dans quest_hosts, sans l'accord de la structure
-- nommée, alors qu'un hôte rend ses admins administrateurs de la quête (is_quest_admin) ; ils écrivaient en même
-- temps une demande d'affiliation, qui restait en attente même pour la porteuse.
--
-- Décisions de PA : une quête n'a qu'une porteuse, sa guilde OU son organisation ; les autres structures sont des
-- co-hôtes, qui comptent seulement une fois acceptés, avec les mêmes droits qu'aujourd'hui (leurs admins
-- administrent la quête) ; les co-hôtes existants sont tous gardés.
--
-- 1. quests_single_carrier : jamais guilde et organisation à la fois (NOT VALID : les lignes existantes ne sont pas
--    revérifiées ; aucune n'a les deux parmi les quêtes publiques).
-- 2. L'hôte principal (quest_hosts PRIMARY) suit la porteuse, posé par la base (sync_quest_primary_host) ; une
--    ancienne principale d'une autre structure devient co-hôte et garde ses droits.
-- 3. guard_quest_host : depuis un compte, un hôte principal est la porteuse et rien d'autre ; un co-hôte n'est
--    écrit tout de suite que si la personne gère aussi la structure (accord implicite) ; sinon la base en fait une
--    demande (quest_affiliations, en attente) et n'écrit pas l'hôte. Une ligne déjà là est ignorée, parce que les
--    écrans réécrivent l'hôte principal que la base vient de poser.
-- 4. guard_quest_affiliation : une demande vers la porteuse ou vers une structure que la personne gère est acceptée
--    d'office (et l'hôte écrit) ; toute autre part en attente, quel que soit le statut envoyé.
-- 5. approve_quest_affiliation / reject_quest_affiliation : les admins de la structure (is_my_entity, qui couvre le
--    créateur et les entités co-admin) ou un admin de la plateforme ; textes des notifications par notif.* au lieu de
--    phrases anglaises écrites dans la table.
-- 6. « À traiter » : les demandes de co-organisation en attente, pour les admins de la structure (sorte quest_cohost).
-- 7. Rattrapage : hôte principal posé pour chaque quête portée qui n'en avait pas ; demandes en attente acceptées
--    quand elles visent la porteuse, un co-hôte déjà en place (« tout garder ») ou une structure que leur auteur gère.
-- owner_type / owner_id ne sont plus écrits pour porter une quête : is_quest_admin les lit encore, inchangé.
-- Annulation : supabase/rollbacks/20270119330000_quest_single_carrier.sql

-- ---------------------------------------------------------------------------
-- 1. Une seule porteuse
-- ---------------------------------------------------------------------------
ALTER TABLE public.quests DROP CONSTRAINT IF EXISTS quests_single_carrier;
ALTER TABLE public.quests ADD CONSTRAINT quests_single_carrier CHECK (guild_id IS NULL OR company_id IS NULL) NOT VALID;

-- ---------------------------------------------------------------------------
-- 2. L'hôte principal suit la porteuse
-- ---------------------------------------------------------------------------
-- Appelée seulement par la base (déclencheur, rattrapage) : le drapeau ctg.quest_host_sync laisse passer ses
-- écritures dans les gardes ci-dessous ; un compte ne peut pas le poser (set_config n'est pas exposé).
CREATE OR REPLACE FUNCTION public.set_quest_primary_host(p_quest uuid, p_type text, p_id uuid, p_by uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM set_config('ctg.quest_host_sync', 'on', true);
  UPDATE quest_hosts SET role = 'CO_HOST'
  WHERE quest_id = p_quest AND role = 'PRIMARY' AND NOT (entity_type = p_type AND entity_id = p_id);
  INSERT INTO quest_hosts (quest_id, entity_type, entity_id, role, created_by_user_id)
  VALUES (p_quest, p_type, p_id, 'PRIMARY', p_by)
  ON CONFLICT (quest_id, entity_type, entity_id) DO UPDATE SET role = 'PRIMARY';
  UPDATE quest_affiliations SET status = 'APPROVED', reviewed_at = coalesce(reviewed_at, now())
  WHERE quest_id = p_quest AND entity_type = p_type AND entity_id = p_id AND status = 'PENDING';
  PERFORM set_config('ctg.quest_host_sync', 'off', true);
END $$;
REVOKE ALL ON FUNCTION public.set_quest_primary_host(uuid, text, uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_quest_primary_host()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.guild_id IS NOT NULL THEN
    PERFORM public.set_quest_primary_host(NEW.id, 'GUILD', NEW.guild_id, coalesce(auth.uid(), NEW.created_by_user_id));
  ELSIF NEW.company_id IS NOT NULL THEN
    PERFORM public.set_quest_primary_host(NEW.id, 'COMPANY', NEW.company_id, coalesce(auth.uid(), NEW.created_by_user_id));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_sync_quest_primary_host ON public.quests;
CREATE TRIGGER trg_sync_quest_primary_host AFTER INSERT OR UPDATE OF guild_id, company_id ON public.quests
  FOR EACH ROW EXECUTE FUNCTION public.sync_quest_primary_host();

-- ---------------------------------------------------------------------------
-- 3. Hôtes écrits depuis un compte
-- ---------------------------------------------------------------------------
-- La porteuse d'une quête (type, id), pour ses responsables seulement : une quête cachée ne se révèle pas.
CREATE OR REPLACE FUNCTION public.quest_carrier(p_quest uuid, OUT entity_type text, OUT entity_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN q.guild_id IS NOT NULL THEN 'GUILD' WHEN q.company_id IS NOT NULL THEN 'COMPANY' END,
         coalesce(q.guild_id, q.company_id)
  FROM quests q WHERE q.id = p_quest AND public.is_quest_admin(p_quest, auth.uid())
$$;
REVOKE ALL ON FUNCTION public.quest_carrier(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quest_carrier(uuid) TO authenticated;

-- La demande de co-organisation qui remplace un co-hôte écrit sans l'accord de la structure : seulement par un
-- responsable de la quête (la règle d'écriture des hôtes ne s'applique pas à une ligne que la garde écarte).
CREATE OR REPLACE FUNCTION public.quest_host_request(p_quest uuid, p_type text, p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_quest_admin(p_quest, auth.uid()) THEN
    RAISE EXCEPTION 'Seuls les responsables d''une quête proposent de la co-organiser' USING ERRCODE = '42501';
  END IF;
  IF upper(p_type) NOT IN ('GUILD', 'COMPANY') THEN RAISE EXCEPTION 'Type d''entité inconnu' USING ERRCODE = '22023'; END IF;
  INSERT INTO quest_affiliations (quest_id, entity_type, entity_id, created_by_user_id)
  VALUES (p_quest, upper(p_type), p_id, auth.uid())
  ON CONFLICT (quest_id, entity_type, entity_id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.quest_host_request(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quest_host_request(uuid, text, uuid) TO authenticated;

-- SECURITY INVOKER : current_user dit qui écrit. 'authenticated' (ou 'anon') pour une écriture faite directement
-- depuis un compte ; le propriétaire pour une écriture faite par une fonction de la base (transformation d'une
-- organisation en guilde, activation d'une quête proposée…), qui garde son comportement.
CREATE OR REPLACE FUNCTION public.guard_quest_host()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_type text;
  v_id uuid;
BEGIN
  IF current_setting('ctg.quest_host_sync', true) = 'on' THEN RETURN NEW; END IF;
  NEW.entity_type := upper(NEW.entity_type);
  -- Déjà là (un écran ou une fonction serveur réécrit l'hôte principal que la base vient de poser) : rien à refaire,
  -- pour tous les appelants, sans erreur de doublon.
  IF EXISTS (SELECT 1 FROM quest_hosts h
             WHERE h.quest_id = NEW.quest_id AND h.entity_type = NEW.entity_type AND h.entity_id = NEW.entity_id) THEN
    RETURN NULL;
  END IF;
  -- Le serveur et les fonctions de la base écrivent comme avant ; les règles qui suivent valent pour les comptes.
  IF current_user NOT IN ('anon', 'authenticated') OR auth.uid() IS NULL THEN RETURN NEW; END IF;
  SELECT c.entity_type, c.entity_id INTO v_type, v_id FROM public.quest_carrier(NEW.quest_id) c;

  IF NEW.role = 'PRIMARY' THEN
    IF v_id IS NOT NULL AND NOT (NEW.entity_type = v_type AND NEW.entity_id = v_id) THEN
      RAISE EXCEPTION 'La structure porteuse d''une quête est sa guilde ou son organisation' USING ERRCODE = '42501';
    END IF;
    IF v_id IS NULL AND NOT public.is_my_entity(NEW.entity_type, NEW.entity_id) THEN
      RAISE EXCEPTION 'Seuls ses admins font d''une structure la porteuse d''une quête' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- Co-hôte : jamais la porteuse en double ; d'office si la personne gère aussi la structure ; sinon une demande.
  IF v_id IS NOT NULL AND NEW.entity_type = v_type AND NEW.entity_id = v_id THEN RETURN NULL; END IF;
  IF public.is_my_entity(NEW.entity_type, NEW.entity_id) THEN RETURN NEW; END IF;
  PERFORM public.quest_host_request(NEW.quest_id, NEW.entity_type, NEW.entity_id);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_guard_quest_host ON public.quest_hosts;
CREATE TRIGGER trg_guard_quest_host BEFORE INSERT ON public.quest_hosts
  FOR EACH ROW EXECUTE FUNCTION public.guard_quest_host();

-- ---------------------------------------------------------------------------
-- 4. Demandes de co-organisation écrites depuis un compte
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER, comme guard_quest_host : une demande écrite par une fonction de la base garde son statut ; la
-- demande que guard_quest_host fait écrire (quest_host_request) part donc en attente par défaut.
CREATE OR REPLACE FUNCTION public.guard_quest_affiliation()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_type text;
  v_id uuid;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') OR auth.uid() IS NULL THEN RETURN NEW; END IF;
  NEW.entity_type := upper(NEW.entity_type);
  SELECT c.entity_type, c.entity_id INTO v_type, v_id FROM public.quest_carrier(NEW.quest_id) c;
  IF (NEW.entity_type = v_type AND NEW.entity_id = v_id) OR public.is_my_entity(NEW.entity_type, NEW.entity_id) THEN
    NEW.status := 'APPROVED';
    NEW.reviewed_at := now();
    NEW.reviewed_by_user_id := auth.uid();
  ELSE
    NEW.status := 'PENDING';
    NEW.reviewed_at := NULL;
    NEW.reviewed_by_user_id := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_quest_affiliation ON public.quest_affiliations;
CREATE TRIGGER trg_guard_quest_affiliation BEFORE INSERT ON public.quest_affiliations
  FOR EACH ROW EXECUTE FUNCTION public.guard_quest_affiliation();

-- Acceptée d'office et pas la porteuse : l'hôte est écrit tout de suite.
CREATE OR REPLACE FUNCTION public.quest_affiliation_after_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_guild uuid;
  v_company uuid;
BEGIN
  IF NEW.status <> 'APPROVED' THEN RETURN NEW; END IF;
  SELECT q.guild_id, q.company_id INTO v_guild, v_company FROM quests q WHERE q.id = NEW.quest_id;
  IF (NEW.entity_type = 'GUILD' AND NEW.entity_id = v_guild) OR (NEW.entity_type = 'COMPANY' AND NEW.entity_id = v_company) THEN
    RETURN NEW;
  END IF;
  PERFORM set_config('ctg.quest_host_sync', 'on', true);
  INSERT INTO quest_hosts (quest_id, entity_type, entity_id, role, created_by_user_id)
  VALUES (NEW.quest_id, NEW.entity_type, NEW.entity_id, 'CO_HOST', NEW.created_by_user_id)
  ON CONFLICT (quest_id, entity_type, entity_id) DO NOTHING;
  PERFORM set_config('ctg.quest_host_sync', 'off', true);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_quest_affiliation_after_insert ON public.quest_affiliations;
CREATE TRIGGER trg_quest_affiliation_after_insert AFTER INSERT ON public.quest_affiliations
  FOR EACH ROW EXECUTE FUNCTION public.quest_affiliation_after_insert();

-- Les admins de la structure sollicitée : prévenus dans leur langue (notif.questCohostRequested).
CREATE OR REPLACE FUNCTION public.quest_affiliation_admin_ids(p_entity_type text, p_entity_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT gm.user_id FROM guild_members gm
  WHERE p_entity_type = 'GUILD' AND gm.guild_id = p_entity_id AND gm.role = 'ADMIN'::guild_member_role
  UNION
  SELECT g.created_by_user_id FROM guilds g WHERE p_entity_type = 'GUILD' AND g.id = p_entity_id AND g.created_by_user_id IS NOT NULL
  UNION
  SELECT cm.user_id FROM company_members cm
  WHERE p_entity_type = 'COMPANY' AND cm.company_id = p_entity_id AND upper(cm.role) IN ('ADMIN', 'OWNER')
$$;
REVOKE ALL ON FUNCTION public.quest_affiliation_admin_ids(text, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_quest_affiliation_requested()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_quest text;
  v_entity text;
  v_actor text;
  v_link text;
  v_admin uuid;
BEGIN
  IF NEW.status <> 'PENDING' THEN RETURN NEW; END IF;
  SELECT title INTO v_quest FROM quests WHERE id = NEW.quest_id;
  v_entity := CASE WHEN NEW.entity_type = 'GUILD' THEN (SELECT name FROM guilds WHERE id = NEW.entity_id)
                   ELSE (SELECT name FROM companies WHERE id = NEW.entity_id) END;
  SELECT coalesce(name, '') INTO v_actor FROM profiles WHERE user_id = NEW.created_by_user_id;
  v_link := CASE WHEN NEW.entity_type = 'GUILD' THEN '/guilds/' ELSE '/companies/' END || NEW.entity_id::text || '?tab=quests';
  FOR v_admin IN SELECT * FROM public.quest_affiliation_admin_ids(NEW.entity_type, NEW.entity_id) LOOP
    PERFORM public.notification_write(NEW.created_by_user_id, v_admin, 'QUEST_AFFILIATION_REQUEST', 'questCohostRequested',
      jsonb_build_object('actor', coalesce(v_actor, ''), 'entity', coalesce(v_entity, ''), 'quest', coalesce(v_quest, '')),
      NEW.entity_type, NEW.entity_id::text, v_link, jsonb_build_object('sourceId', NEW.id::text));
  END LOOP;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_notify_quest_affiliation ON public.quest_affiliations;
CREATE TRIGGER trg_notify_quest_affiliation AFTER INSERT ON public.quest_affiliations
  FOR EACH ROW EXECUTE FUNCTION public.notify_quest_affiliation_requested();

-- ---------------------------------------------------------------------------
-- 5. Accepter ou refuser
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_quest_affiliation(_affiliation_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_aff quest_affiliations%ROWTYPE;
  v_uid uuid := auth.uid();
  v_entity text;
  v_quest text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_aff FROM quest_affiliations WHERE id = _affiliation_id FOR UPDATE;
  IF v_aff.id IS NULL THEN RAISE EXCEPTION 'Affiliation not found' USING ERRCODE = 'P0002'; END IF;
  IF v_aff.status <> 'PENDING' THEN RAISE EXCEPTION 'Affiliation is not pending' USING ERRCODE = '22023'; END IF;
  IF NOT (public.is_my_entity(v_aff.entity_type, v_aff.entity_id)
          OR public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
    RAISE EXCEPTION 'Not authorized to approve this affiliation' USING ERRCODE = '42501';
  END IF;

  UPDATE quest_affiliations SET status = 'APPROVED', reviewed_at = now(), reviewed_by_user_id = v_uid WHERE id = v_aff.id;
  PERFORM set_config('ctg.quest_host_sync', 'on', true);
  INSERT INTO quest_hosts (quest_id, entity_type, entity_id, role, created_by_user_id)
  VALUES (v_aff.quest_id, v_aff.entity_type, v_aff.entity_id, 'CO_HOST', v_uid)
  ON CONFLICT (quest_id, entity_type, entity_id) DO NOTHING;
  PERFORM set_config('ctg.quest_host_sync', 'off', true);

  SELECT title INTO v_quest FROM quests WHERE id = v_aff.quest_id;
  v_entity := CASE WHEN v_aff.entity_type = 'GUILD' THEN (SELECT name FROM guilds WHERE id = v_aff.entity_id)
                   ELSE (SELECT name FROM companies WHERE id = v_aff.entity_id) END;
  PERFORM public.notification_write(v_uid, v_aff.created_by_user_id, 'QUEST_AFFILIATION_APPROVED', 'questCohostAccepted',
    jsonb_build_object('entity', coalesce(v_entity, ''), 'quest', coalesce(v_quest, '')),
    'QUEST', v_aff.quest_id::text, '/quests/' || v_aff.quest_id::text, jsonb_build_object('sourceId', v_aff.id::text));
END $$;
REVOKE ALL ON FUNCTION public.approve_quest_affiliation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_quest_affiliation(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.reject_quest_affiliation(_affiliation_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_aff quest_affiliations%ROWTYPE;
  v_uid uuid := auth.uid();
  v_entity text;
  v_quest text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_aff FROM quest_affiliations WHERE id = _affiliation_id FOR UPDATE;
  IF v_aff.id IS NULL THEN RAISE EXCEPTION 'Affiliation not found' USING ERRCODE = 'P0002'; END IF;
  IF v_aff.status <> 'PENDING' THEN RAISE EXCEPTION 'Affiliation is not pending' USING ERRCODE = '22023'; END IF;
  IF NOT (public.is_my_entity(v_aff.entity_type, v_aff.entity_id)
          OR public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
    RAISE EXCEPTION 'Not authorized to reject this affiliation' USING ERRCODE = '42501';
  END IF;

  UPDATE quest_affiliations SET status = 'REJECTED', reviewed_at = now(), reviewed_by_user_id = v_uid WHERE id = v_aff.id;

  SELECT title INTO v_quest FROM quests WHERE id = v_aff.quest_id;
  v_entity := CASE WHEN v_aff.entity_type = 'GUILD' THEN (SELECT name FROM guilds WHERE id = v_aff.entity_id)
                   ELSE (SELECT name FROM companies WHERE id = v_aff.entity_id) END;
  PERFORM public.notification_write(v_uid, v_aff.created_by_user_id, 'QUEST_AFFILIATION_REJECTED', 'questCohostDeclined',
    jsonb_build_object('entity', coalesce(v_entity, ''), 'quest', coalesce(v_quest, '')),
    'QUEST', v_aff.quest_id::text, '/quests/' || v_aff.quest_id::text, jsonb_build_object('sourceId', v_aff.id::text));
END $$;
REVOKE ALL ON FUNCTION public.reject_quest_affiliation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_quest_affiliation(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. « À traiter » (home_pending_actions repris en entier de 20270119200000, une branche ajoutée) et textes des
--    notifications (notification_fr_text repris en entier de 20270119230000, trois clés ajoutées à la fin)
-- ---------------------------------------------------------------------------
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

    -- Quêtes qui proposent à une guilde ou une organisation de les co-organiser (20270119330000) : ses admins
    -- acceptent ou refusent (onglet Quêtes de la fiche, PendingAffiliationRequests).
    UNION ALL
    SELECT 'quest_cohost', a.entity_type, a.entity_id, a.id, a.created_at
    FROM quest_affiliations a, me
    WHERE a.status = 'PENDING' AND a.created_by_user_id <> me.uid AND public.is_my_entity(a.entity_type, a.entity_id)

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
    ('questNeedMet', 'Besoin pourvu : « {{need}} »', '{{actor}} indique que ce besoin de « {{quest}} » est pourvu. Merci pour votre apport'),
    ('coinWithdrawalRequested', 'Retrait de Coins à décider', '{{name}} demande un retrait de Coins : à approuver ou refuser'),
    ('questEscrowRemainderOpen', 'Reste du séquestre de « {{quest}} »', '{{credits}} crédits restent au séquestre : distribuez-les aux contributeur·ices ou rendez-les avant le {{date}}. Sans choix, ils seront rendus aux financeurs.'),
    ('questEscrowRemainderReminder', 'Plus que 5 jours pour le séquestre de « {{quest}} »', '{{credits}} crédits restent au séquestre : sans choix avant le {{date}}, ils seront rendus aux financeurs.'),
    ('questEscrowRefunded', 'Crédits rendus', '« {{quest}} » : {{credits}} crédits vous sont rendus depuis le séquestre de la quête'),
    ('questEscrowCreditsDistributed', 'Crédits reçus', '« {{quest}} » : {{credits}} crédits vous sont versés depuis le séquestre de la quête'),
    -- co-hôtes d'une quête (20270119330000)
    ('questCohostRequested', 'Co-organiser « {{quest}} » ?', '{{actor}} propose à {{entity}} de co-organiser la quête « {{quest}} » : à accepter ou refuser'),
    ('questCohostAccepted', 'Co-organisation acceptée', '{{entity}} co-organise maintenant la quête « {{quest}} »'),
    ('questCohostDeclined', 'Co-organisation refusée', '{{entity}} ne co-organise pas la quête « {{quest}} »')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 7. Rattrapage
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  r record;
  v_primary int := 0;
  v_carrier int;
  v_kept int;
  v_managed int := 0;
BEGIN
  -- Hôte principal posé pour chaque quête portée qui n'a pas le bon.
  FOR r IN
    SELECT q.id, q.guild_id, q.company_id, q.created_by_user_id FROM quests q
    WHERE (q.guild_id IS NOT NULL OR q.company_id IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM quest_hosts h WHERE h.quest_id = q.id AND h.role = 'PRIMARY'
                        AND h.entity_type = CASE WHEN q.guild_id IS NOT NULL THEN 'GUILD' ELSE 'COMPANY' END
                        AND h.entity_id = coalesce(q.guild_id, q.company_id))
  LOOP
    PERFORM public.set_quest_primary_host(r.id, CASE WHEN r.guild_id IS NOT NULL THEN 'GUILD' ELSE 'COMPANY' END,
      coalesce(r.guild_id, r.company_id), r.created_by_user_id);
    v_primary := v_primary + 1;
  END LOOP;

  -- Demandes en attente vers la porteuse : sans objet, acceptées.
  UPDATE quest_affiliations a SET status = 'APPROVED', reviewed_at = now()
  FROM quests q
  WHERE a.quest_id = q.id AND a.status = 'PENDING'
    AND ((a.entity_type = 'GUILD' AND a.entity_id = q.guild_id) OR (a.entity_type = 'COMPANY' AND a.entity_id = q.company_id));
  GET DIAGNOSTICS v_carrier = ROW_COUNT;

  -- Co-hôte déjà en place : gardé (décision de PA), sa demande est acceptée.
  UPDATE quest_affiliations a SET status = 'APPROVED', reviewed_at = now()
  WHERE a.status = 'PENDING'
    AND EXISTS (SELECT 1 FROM quest_hosts h WHERE h.quest_id = a.quest_id AND h.entity_type = a.entity_type AND h.entity_id = a.entity_id);
  GET DIAGNOSTICS v_kept = ROW_COUNT;

  -- Demande d'une personne qui gère aussi la structure : accord implicite, l'hôte est écrit.
  FOR r IN
    SELECT a.* FROM quest_affiliations a
    WHERE a.status = 'PENDING'
      AND ((a.entity_type = 'GUILD' AND public.is_guild_admin(a.entity_id, a.created_by_user_id))
        OR (a.entity_type = 'COMPANY' AND public.is_company_admin(a.entity_id, a.created_by_user_id)))
  LOOP
    UPDATE quest_affiliations SET status = 'APPROVED', reviewed_at = now(), reviewed_by_user_id = r.created_by_user_id WHERE id = r.id;
    INSERT INTO quest_hosts (quest_id, entity_type, entity_id, role, created_by_user_id)
    VALUES (r.quest_id, r.entity_type, r.entity_id, 'CO_HOST', r.created_by_user_id)
    ON CONFLICT (quest_id, entity_type, entity_id) DO NOTHING;
    v_managed := v_managed + 1;
  END LOOP;

  RAISE NOTICE 'Porteuse unique : % hôtes principaux posés ; demandes acceptées : % vers la porteuse, % co-hôtes déjà en place, % par une personne qui gère la structure ; % demandes restent en attente',
    v_primary, v_carrier, v_kept, v_managed, (SELECT count(*) FROM quest_affiliations WHERE status = 'PENDING');
END $$;
