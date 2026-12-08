-- Cadre pour rejoindre une quête (décisions de PA du 8/12, « option B » : le cadre sert à entrer, le contrat de
-- quête vient ensuite pour partager de l'argent ou de la valeur).
--
-- Le site troistiers.space tient le cadre avant la quête ; à l'activation, il le verse une seule fois ici (clé de
-- service, source 'site', avec son numéro de version) ; ensuite le cadre vit dans ChangeTheGame.
--   1. quest_cadres : une ligne par version publiée (intention, modalités, personnes pressenties). L'historique ne
--      se réécrit pas. Lecture : qui voit le contenu de la quête ; la face reçoit le cadre sans les personnes
--      pressenties (quest_cadre).
--   2. Mode d'entrée par quête (quests.entry_mode) : ouvert (membre dès que le cadre est validé), sous_validation
--      (un responsable accepte ou refuse), ferme (invitations seulement). Vide : comme avant (une quête publique se
--      rejoint directement, les autres sur demande).
--   3. Registre : intention de la personne (300 caractères au plus, la base le vérifie ; affichée sous son nom),
--      droit d'édition réglé par un responsable, version du cadre acceptée et date.
--   4. Nouvelle version du cadre : les membres sont prévenus ; tant qu'un membre ne l'a pas acceptée, il lit sans
--      écrire, sauf si un responsable lui rend l'édition pour cette version (edit_waiver_version).
--   5. Lecture seule appliquée par la base : quest_accepts_writes (discussions, réponses, décisions, salons) refuse
--      aussi les membres en lecture seule ; de même les tâches, les votes et les heures.
-- Administration : les responsables de la quête (référent, lead) et la coordination (admins de la guilde), par
-- is_quest_admin ; personne d'autre.
-- Retour en arrière : supabase/rollbacks/20261230090000_quest_cadre.sql.

-- ---------------------------------------------------------------------------
-- 1. Le cadre, versionné
-- ---------------------------------------------------------------------------
-- Rubriques telles que le site les verse ; une clé inconnue ou une valeur hors liste est refusée.
CREATE OR REPLACE FUNCTION public.quest_cadre_modalites_ok(m jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT m IS NOT NULL AND jsonb_typeof(m) = 'object'
    AND NOT EXISTS (SELECT 1 FROM jsonb_each(m) e
                     WHERE e.key NOT IN ('reunions', 'reunions_note', 'enveloppe', 'attentes', 'confidentialite_niveau',
                                        'confidentialite', 'type_groupe', 'qui_peut_entrer', 'duree', 'sortie')
                       OR jsonb_typeof(e.value) NOT IN ('string', 'null')
                       OR length(e.value #>> '{}') > 2000)
    AND coalesce(m->>'reunions', 'aucune') IN ('aucune', 'ponctuelles', 'regulieres')
    AND coalesce(m->>'enveloppe', 'absente') IN ('absente', 'prevue')
    AND coalesce(m->>'confidentialite_niveau', 'ouverte') IN ('ouverte', 'interne', 'intime')
    AND coalesce(m->>'type_groupe', 'transparent') IN ('transparent', 'semi_transparent', 'ferme')
$$;

CREATE OR REPLACE FUNCTION public.quest_cadre_names_ok(n text[])
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT n IS NOT NULL AND cardinality(n) <= 100
    AND NOT EXISTS (SELECT 1 FROM unnest(n) x WHERE x IS NULL OR length(btrim(x)) NOT BETWEEN 1 AND 200)
$$;

CREATE TABLE IF NOT EXISTS public.quest_cadres (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quest_id uuid NOT NULL REFERENCES public.quests(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version >= 1),
  intention text NOT NULL DEFAULT '' CHECK (length(intention) <= 2000),
  modalites jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (public.quest_cadre_modalites_ok(modalites)),
  pressenties text[] NOT NULL DEFAULT '{}' CHECK (public.quest_cadre_names_ok(pressenties)),
  published_at timestamptz NOT NULL DEFAULT now(),
  published_by uuid,
  source text NOT NULL DEFAULT 'ctg' CHECK (source IN ('ctg', 'site')),
  UNIQUE (quest_id, version)
);

-- Une version nouvelle dépasse toujours la dernière ; une version publiée ne change plus.
CREATE OR REPLACE FUNCTION public.guard_quest_cadre()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM pg_advisory_xact_lock(hashtext('quest_cadre:' || NEW.quest_id::text));
    IF NEW.version <= coalesce((SELECT max(version) FROM quest_cadres WHERE quest_id = NEW.quest_id), 0) THEN
      RAISE EXCEPTION 'Cadre périmé : une version plus récente existe déjà' USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Une version publiée du cadre ne se modifie pas : on en publie une nouvelle' USING ERRCODE = '42501';
END $$;
DROP TRIGGER IF EXISTS trg_guard_quest_cadre ON public.quest_cadres;
CREATE TRIGGER trg_guard_quest_cadre BEFORE INSERT OR UPDATE ON public.quest_cadres
  FOR EACH ROW EXECUTE FUNCTION public.guard_quest_cadre();

ALTER TABLE public.quest_cadres ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Quest cadres: quest content" ON public.quest_cadres;
CREATE POLICY "Quest cadres: quest content" ON public.quest_cadres FOR SELECT
  USING (public.can_access_quest(quest_id) OR public.is_quest_admin(quest_id, auth.uid()));
-- Écriture : publish_quest_cadre, ou la clé de service pour le versement du site.
REVOKE INSERT, UPDATE, DELETE ON public.quest_cadres FROM anon, authenticated;
GRANT SELECT ON public.quest_cadres TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.quest_current_cadre_version(_quest_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT max(version) FROM quest_cadres WHERE quest_id = _quest_id
$$;

-- ---------------------------------------------------------------------------
-- 2. Mode d'entrée
-- ---------------------------------------------------------------------------
ALTER TABLE public.quests ADD COLUMN IF NOT EXISTS entry_mode text
  CHECK (entry_mode IN ('ouvert', 'sous_validation', 'ferme'));

-- Mode effectif : celui de la quête ; vide, comme avant (publique : ouverte ; sinon sur demande).
CREATE OR REPLACE FUNCTION public.quest_entry_mode(_quest_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(q.entry_mode,
    CASE WHEN public.quest_effective_access(q.id)->>'mode' = 'public' THEN 'ouvert' ELSE 'sous_validation' END)
  FROM quests q WHERE q.id = _quest_id
$$;

-- ---------------------------------------------------------------------------
-- 3. Registre : intention, édition, cadre accepté
-- ---------------------------------------------------------------------------
ALTER TABLE public.quest_participants
  ADD COLUMN IF NOT EXISTS intention text CHECK (length(intention) <= 300),
  ADD COLUMN IF NOT EXISTS can_edit boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS cadre_version integer,
  ADD COLUMN IF NOT EXISTS cadre_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS edit_waiver_version integer;

ALTER TABLE public.quest_access_requests
  ADD COLUMN IF NOT EXISTS intention text CHECK (length(intention) <= 300),
  ADD COLUMN IF NOT EXISTS cadre_version integer;

-- Un membre lit sans écrire : édition retirée par un responsable, ou cadre en vigueur pas encore accepté (sauf
-- édition rendue pour cette version).
CREATE OR REPLACE FUNCTION public.quest_member_read_only(_quest_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH cur AS (SELECT public.quest_current_cadre_version(_quest_id) AS v)
  SELECT _user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM quest_participants p, cur
    WHERE p.quest_id = _quest_id AND p.user_id = _user_id
      AND upper(coalesce(p.status, 'ACTIVE')) IN ('ACTIVE', 'ACCEPTED', 'APPROVED', 'COMPLETED', 'INVITED')
      AND (NOT p.can_edit
           OR (cur.v IS NOT NULL AND coalesce(p.cadre_version, 0) < cur.v AND coalesce(p.edit_waiver_version, 0) < cur.v)))
$$;

-- Écrire dans une quête : ouverte et pas en lecture seule ; ses responsables toujours.
CREATE OR REPLACE FUNCTION public.quest_accepts_writes(_quest_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_quest_admin(_quest_id, _user_id)
      OR public.is_platform_superadmin(_user_id)
      OR (EXISTS (SELECT 1 FROM public.quests q WHERE q.id = _quest_id AND q.closed_at IS NULL)
          AND NOT public.quest_member_read_only(_quest_id, _user_id))
$$;

-- Garde du registre, complétée : l'intention ne s'écrit que par la personne ; l'acceptation du cadre, l'édition et
-- l'entrée dans une quête à cadre ou à entrée réglée passent par les fonctions ci-dessous.
CREATE OR REPLACE FUNCTION public.guard_quest_participant()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rpc boolean := coalesce(current_setting('ctg.quest_cadre_rpc', true), '') = 'on';
  v_mode text;
BEGIN
  IF v_uid IS NULL OR v_rpc THEN
    RETURN NEW;
  END IF;
  -- Ce que seules les fonctions écrivent, même pour un responsable : l'acceptation du cadre et l'intention d'autrui.
  IF TG_OP = 'INSERT' THEN
    NEW.cadre_version := NULL;
    NEW.cadre_accepted_at := NULL;
    IF NEW.user_id IS DISTINCT FROM v_uid THEN NEW.intention := NULL; END IF;
  ELSE
    IF (NEW.cadre_version, NEW.cadre_accepted_at) IS DISTINCT FROM (OLD.cadre_version, OLD.cadre_accepted_at) THEN
      RAISE EXCEPTION 'Le cadre s''accepte par la personne elle-même (accept_quest_cadre)' USING ERRCODE = '42501';
    END IF;
    IF NEW.intention IS DISTINCT FROM OLD.intention AND NEW.user_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'Seule la personne écrit son intention' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF public.is_platform_superadmin(v_uid) OR public.is_quest_admin(NEW.quest_id, v_uid) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF upper(coalesce(NEW.role::text, '')) IN ('ADMIN', 'OWNER', 'HOST', 'CO_HOST') THEN
      RAISE EXCEPTION 'Seuls les responsables de la quête donnent un rôle d''administration' USING ERRCODE = '42501';
    END IF;
    -- Quête à cadre ou à entrée réglée : on la rejoint par join_quest (cadre validé, intention).
    SELECT entry_mode INTO v_mode FROM quests WHERE id = NEW.quest_id;
    IF v_mode IN ('sous_validation', 'ferme') OR public.quest_current_cadre_version(NEW.quest_id) IS NOT NULL THEN
      RAISE EXCEPTION 'Cette quête se rejoint par son formulaire (cadre, modalités, intention)' USING ERRCODE = '42501';
    END IF;
    -- Rejoindre seul : contributeur (ou suivi) ; inviter quelqu'un sans être responsable : même chose.
    NEW.access_level := CASE WHEN NEW.access_level = 'suivi' THEN 'suivi' ELSE 'contributeur' END;
    NEW.ends_at := NULL;
    NEW.can_edit := true;
    NEW.edit_waiver_version := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.quest_id, NEW.user_id, NEW.role, NEW.access_level, NEW.ends_at, NEW.can_edit, NEW.edit_waiver_version)
     IS DISTINCT FROM (OLD.quest_id, OLD.user_id, OLD.role, OLD.access_level, OLD.ends_at, OLD.can_edit, OLD.edit_waiver_version) THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête changent le rôle, le niveau, l''édition ou la date de fin' USING ERRCODE = '42501';
  END IF;
  -- Une candidature ne s'accepte pas elle-même ; on peut seulement se retirer.
  IF NEW.status IS DISTINCT FROM OLD.status
     AND upper(coalesce(NEW.status, 'ACTIVE')) IN ('ACTIVE', 'ACCEPTED', 'APPROVED', 'COMPLETED', 'INVITED') THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête acceptent une participation' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Lecture seule appliquée aux tâches, aux votes et aux heures
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Quest access: write subtasks" ON public.quest_subtasks;
CREATE POLICY "Quest access: write subtasks" ON public.quest_subtasks AS RESTRICTIVE FOR INSERT
  WITH CHECK (public.quest_accepts_writes(quest_id, auth.uid()));
DROP POLICY IF EXISTS "Quest access: update subtasks" ON public.quest_subtasks;
CREATE POLICY "Quest access: update subtasks" ON public.quest_subtasks AS RESTRICTIVE FOR UPDATE
  USING (public.quest_accepts_writes(quest_id, auth.uid()))
  WITH CHECK (public.quest_accepts_writes(quest_id, auth.uid()));

CREATE OR REPLACE FUNCTION public.decision_poll_quest_id(_poll_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT entity_id FROM decision_polls WHERE id = _poll_id AND upper(entity_type) = 'QUEST'
$$;
DROP POLICY IF EXISTS "Quest access: vote" ON public.decision_poll_votes;
CREATE POLICY "Quest access: vote" ON public.decision_poll_votes AS RESTRICTIVE FOR INSERT
  WITH CHECK (public.decision_poll_quest_id(poll_id) IS NULL
              OR public.quest_accepts_writes(public.decision_poll_quest_id(poll_id), auth.uid()));
DROP POLICY IF EXISTS "Quest access: change vote" ON public.decision_poll_votes;
CREATE POLICY "Quest access: change vote" ON public.decision_poll_votes AS RESTRICTIVE FOR UPDATE
  USING (public.decision_poll_quest_id(poll_id) IS NULL
         OR public.quest_accepts_writes(public.decision_poll_quest_id(poll_id), auth.uid()));
DROP POLICY IF EXISTS "Quest access: withdraw vote" ON public.decision_poll_votes;
CREATE POLICY "Quest access: withdraw vote" ON public.decision_poll_votes AS RESTRICTIVE FOR DELETE
  USING (public.decision_poll_quest_id(poll_id) IS NULL
         OR public.quest_accepts_writes(public.decision_poll_quest_id(poll_id), auth.uid()));

-- Prendre une tâche ouverte : toute personne qui voit la quête, tant que la tâche n'est pas faite, la quête ouverte
-- et la personne pas en lecture seule.
CREATE OR REPLACE FUNCTION public.take_quest_task(p_subtask_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  t record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  SELECT s.*, q.closed_at, q.is_deleted AS quest_deleted INTO t
  FROM quest_subtasks s JOIN quests q ON q.id = s.quest_id WHERE s.id = p_subtask_id FOR UPDATE OF s;
  IF NOT FOUND OR t.quest_deleted OR NOT public.can_read_quest_task(t.quest_id, t.visibility, v_uid) THEN
    RAISE EXCEPTION 'Tâche introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(t.visibility, '') <> 'ouverte' THEN RAISE EXCEPTION 'Cette tâche n''est pas ouverte' USING ERRCODE = '42501'; END IF;
  IF t.status = 'DONE' OR t.closed_at IS NOT NULL THEN RAISE EXCEPTION 'Cette tâche est close' USING ERRCODE = '22023'; END IF;
  IF public.quest_member_read_only(t.quest_id, v_uid) THEN
    RAISE EXCEPTION 'Lecture seule : acceptez le cadre en vigueur pour participer' USING ERRCODE = '42501';
  END IF;
  IF v_uid::text = ANY (coalesce(t.assignee_user_ids::text[], '{}')) THEN RETURN; END IF;
  UPDATE quest_subtasks
    SET assignee_user_ids = array_append(coalesce(assignee_user_ids, '{}'), v_uid::text),
        assignee_user_id = coalesce(assignee_user_id, v_uid),
        updated_at = now()
    WHERE id = p_subtask_id;
END $$;

-- Déclarer des heures sur une tâche : la personne assignée, pas en lecture seule.
CREATE OR REPLACE FUNCTION public.log_task_hours(p_subtask_id uuid, p_hours numeric, p_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  t record;
  v_half numeric;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  IF p_hours IS NULL OR p_hours <= 0 OR p_hours > 24 THEN RAISE EXCEPTION 'Entre 0 et 24 heures' USING ERRCODE = '22023'; END IF;
  SELECT s.*, q.guild_id AS quest_guild INTO t FROM quest_subtasks s JOIN quests q ON q.id = s.quest_id
  WHERE s.id = p_subtask_id AND NOT q.is_deleted;
  IF NOT FOUND OR NOT (t.assignee_user_id = v_uid OR v_uid::text = ANY (coalesce(t.assignee_user_ids::text[], '{}'))) THEN
    RAISE EXCEPTION 'Seule une personne assignée à la tâche y déclare des heures' USING ERRCODE = '42501';
  END IF;
  IF public.quest_member_read_only(t.quest_id, v_uid) THEN
    RAISE EXCEPTION 'Lecture seule : acceptez le cadre en vigueur pour participer' USING ERRCODE = '42501';
  END IF;
  v_half := round(p_hours / 4, 2);
  INSERT INTO contribution_logs (user_id, quest_id, guild_id, subtask_id, contribution_type, title, description,
                                 task_type, hours_logged, half_days, base_units, weight_factor, weighted_units, status, ip_licence)
  VALUES (v_uid, t.quest_id, t.quest_guild, t.id, 'TIME', left(t.title, 200), nullif(btrim(coalesce(p_note, '')), ''),
          'general', p_hours, v_half, v_half, coalesce(nullif(t.contribution_weight, 0), 1),
          v_half * coalesce(nullif(t.contribution_weight, 0), 1), 'pending', 'CC-BY-SA')
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- ---------------------------------------------------------------------------
-- 5. Fonctions
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.quest_cadre_require_admin(_quest_id uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_quest_admin(_quest_id, auth.uid()) OR public.is_platform_superadmin(auth.uid())) THEN
    RAISE EXCEPTION 'Seuls le référent de la quête et la coordination règlent son cadre' USING ERRCODE = '42501';
  END IF;
END $$;

-- Régler le mode d'entrée (vide : comme avant).
CREATE OR REPLACE FUNCTION public.set_quest_entry_mode(p_quest_id uuid, p_mode text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.quest_cadre_require_admin(p_quest_id);
  IF p_mode IS NOT NULL AND p_mode NOT IN ('ouvert', 'sous_validation', 'ferme') THEN
    RAISE EXCEPTION 'Mode d''entrée inconnu' USING ERRCODE = '22023';
  END IF;
  UPDATE quests SET entry_mode = p_mode WHERE id = p_quest_id;
END $$;

-- Publier une nouvelle version du cadre. p_base_version : la version que l'auteur avait sous les yeux (vide s'il n'y
-- en avait pas) ; si une autre a été publiée entre-temps, refus « Cadre périmé ». Les membres sont prévenus.
CREATE OR REPLACE FUNCTION public.publish_quest_cadre(p_quest_id uuid, p_intention text, p_modalites jsonb,
                                                      p_pressenties text[] DEFAULT '{}', p_base_version integer DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cur integer;
  v_title text;
  v_members uuid[];
BEGIN
  PERFORM public.quest_cadre_require_admin(p_quest_id);
  PERFORM pg_advisory_xact_lock(hashtext('quest_cadre:' || p_quest_id::text));
  IF length(btrim(coalesce(p_intention, ''))) = 0 THEN RAISE EXCEPTION 'L''intention du cadre est requise' USING ERRCODE = '22023'; END IF;
  v_cur := public.quest_current_cadre_version(p_quest_id);
  IF v_cur IS DISTINCT FROM p_base_version THEN
    RAISE EXCEPTION 'Cadre périmé : la version % a été publiée entre-temps', v_cur USING ERRCODE = '22023';
  END IF;
  INSERT INTO quest_cadres (quest_id, version, intention, modalites, pressenties, published_by, source)
  VALUES (p_quest_id, coalesce(v_cur, 0) + 1, btrim(p_intention), coalesce(p_modalites, '{}'::jsonb),
          coalesce((SELECT array_agg(btrim(x)) FROM unnest(p_pressenties) x WHERE length(btrim(x)) > 0), '{}'),
          auth.uid(), 'ctg');
  SELECT title INTO v_title FROM quests WHERE id = p_quest_id;
  SELECT coalesce(array_agg(DISTINCT p.user_id), '{}') INTO v_members FROM quest_participants p
  WHERE p.quest_id = p_quest_id AND public.quest_register_level(p_quest_id, p.user_id) > 0
    AND NOT public.is_quest_admin(p_quest_id, p.user_id);
  -- Premier cadre ou nouvelle version : les membres lisent sans écrire jusqu'à l'accepter, donc ils sont prévenus.
  PERFORM public.notify_quest_access(v_members, 'QUEST_CADRE_VERSION',
    CASE WHEN v_cur IS NULL THEN 'Un cadre pour la quête' ELSE 'Nouvelle version du cadre' END,
    'Le cadre de « ' || coalesce(v_title, 'la quête') || ' » '
      || CASE WHEN v_cur IS NULL THEN 'est publié' ELSE 'a changé' END
      || ' : acceptez la version ' || (coalesce(v_cur, 0) + 1) || ' pour continuer à participer.',
    p_quest_id, '/quests/' || p_quest_id || '?tab=cadre');
  RETURN coalesce(v_cur, 0) + 1;
END $$;

-- Ce que l'écran (et le site, au nom de la personne) sait du cadre : mode d'entrée, cadre en vigueur (sans les
-- personnes pressenties pour qui ne voit que la face), et la situation de la personne connectée.
CREATE OR REPLACE FUNCTION public.quest_cadre(p_quest_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_level text := public.quest_access_level(p_quest_id, auth.uid());
  c record;
  p record;
BEGIN
  IF v_level IS NULL OR v_level = 'none' THEN RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO c FROM quest_cadres WHERE quest_id = p_quest_id ORDER BY version DESC LIMIT 1;
  SELECT * INTO p FROM quest_participants WHERE quest_id = p_quest_id AND user_id = v_uid AND v_uid IS NOT NULL
  ORDER BY (upper(coalesce(status, 'ACTIVE')) IN ('ACTIVE', 'ACCEPTED', 'APPROVED', 'COMPLETED', 'INVITED')) DESC LIMIT 1;
  RETURN jsonb_build_object(
    'entry_mode', public.quest_entry_mode(p_quest_id),
    'entry_mode_set', (SELECT entry_mode FROM quests WHERE id = p_quest_id),
    'cadre', CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object(
      'version', c.version, 'intention', c.intention, 'modalites', c.modalites,
      'pressenties', CASE WHEN v_level = 'full' THEN to_jsonb(c.pressenties) ELSE NULL END,
      'published_at', c.published_at, 'source', c.source) END,
    'me', CASE WHEN v_uid IS NULL THEN NULL ELSE jsonb_build_object(
      'member', public.quest_register_level(p_quest_id, v_uid) > 0,
      'intention', p.intention, 'cadre_version', p.cadre_version, 'cadre_accepted_at', p.cadre_accepted_at,
      'can_edit', coalesce(p.can_edit, true),
      'read_only', public.quest_member_read_only(p_quest_id, v_uid),
      'pending_request', EXISTS (SELECT 1 FROM quest_access_requests r
                                 WHERE r.quest_id = p_quest_id AND r.user_id = v_uid AND r.status = 'pending')) END);
END $$;

CREATE OR REPLACE FUNCTION public.quest_cadre_check_intention(p_intention text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
BEGIN
  IF length(btrim(coalesce(p_intention, ''))) = 0 THEN
    RAISE EXCEPTION 'Dites votre intention en une phrase' USING ERRCODE = '22023';
  END IF;
  IF length(btrim(p_intention)) > 300 THEN
    RAISE EXCEPTION 'Intention : 300 caractères au plus' USING ERRCODE = '22023';
  END IF;
  RETURN btrim(p_intention);
END $$;

-- Rejoindre : cadre en vigueur validé (p_cadre_version, vide s'il n'y a pas de cadre), modalités acceptées (elles font
-- partie de la même version), intention en une phrase. Ouvert : membre (contributeur) aussitôt ; sous validation :
-- une demande aux responsables ; fermé : refus (invitations seulement).
CREATE OR REPLACE FUNCTION public.join_quest(p_quest_id uuid, p_cadre_version integer, p_intention text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_intention text := public.quest_cadre_check_intention(p_intention);
  v_title text;
  v_level text;
  v_mode text;
  v_cur integer;
  v_row record;
  v_id uuid;
  v_admins uuid[];
  v_name text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  SELECT title INTO v_title FROM quests WHERE id = p_quest_id AND is_deleted = false AND coalesce(is_draft, false) = false;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002'; END IF;
  v_level := public.quest_access_level(p_quest_id, v_uid);
  IF v_level = 'none' THEN RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002'; END IF;
  v_cur := public.quest_current_cadre_version(p_quest_id);
  IF v_cur IS DISTINCT FROM p_cadre_version THEN
    RAISE EXCEPTION 'Cadre périmé : la version en vigueur est la %', coalesce(v_cur::text, 'absence de cadre') USING ERRCODE = '22023';
  END IF;
  PERFORM set_config('ctg.quest_cadre_rpc', 'on', true);

  SELECT * INTO v_row FROM quest_participants WHERE quest_id = p_quest_id AND user_id = v_uid
  ORDER BY (upper(coalesce(status, 'ACTIVE')) IN ('ACTIVE', 'ACCEPTED', 'APPROVED', 'COMPLETED', 'INVITED')) DESC LIMIT 1;
  -- Déjà membre (contributeur ou plus) : c'est une acceptation du cadre en vigueur. Le suivi, lui, rejoint.
  IF v_row.id IS NOT NULL AND public.quest_register_level(p_quest_id, v_uid) >= 3 THEN
    UPDATE quest_participants SET intention = v_intention, cadre_version = v_cur,
      cadre_accepted_at = CASE WHEN v_cur IS NULL THEN cadre_accepted_at ELSE now() END
      WHERE quest_id = p_quest_id AND user_id = v_uid;
    PERFORM set_config('ctg.quest_cadre_rpc', 'off', true);
    RETURN jsonb_build_object('etat', 'deja_membre', 'cadre_version', v_cur);
  END IF;

  v_mode := public.quest_entry_mode(p_quest_id);
  IF v_mode = 'ferme' THEN
    PERFORM set_config('ctg.quest_cadre_rpc', 'off', true);
    RAISE EXCEPTION 'Cette quête s''ouvre sur invitation seulement' USING ERRCODE = '42501';
  END IF;

  IF v_mode = 'ouvert' THEN
    IF v_row.id IS NOT NULL THEN
      UPDATE quest_participants SET status = 'ACCEPTED', access_level = 'contributeur', ends_at = NULL, can_edit = true,
        intention = v_intention, cadre_version = v_cur, cadre_accepted_at = CASE WHEN v_cur IS NULL THEN NULL ELSE now() END
        WHERE id = v_row.id;
    ELSE
      INSERT INTO quest_participants (quest_id, user_id, role, status, access_level, intention, cadre_version, cadre_accepted_at)
      VALUES (p_quest_id, v_uid, 'COLLABORATOR', 'ACCEPTED', 'contributeur', v_intention, v_cur,
              CASE WHEN v_cur IS NULL THEN NULL ELSE now() END);
    END IF;
    PERFORM set_config('ctg.quest_cadre_rpc', 'off', true);
    RETURN jsonb_build_object('etat', 'membre', 'cadre_version', v_cur);
  END IF;

  -- Sous validation : une demande (la même si elle attend déjà), avec l'intention et la version validée.
  PERFORM set_config('ctg.quest_cadre_rpc', 'off', true);
  SELECT id INTO v_id FROM quest_access_requests WHERE quest_id = p_quest_id AND user_id = v_uid AND status = 'pending';
  IF v_id IS NOT NULL THEN
    UPDATE quest_access_requests SET intention = v_intention, cadre_version = v_cur, message = v_intention WHERE id = v_id;
    RETURN jsonb_build_object('etat', 'demande', 'request_id', v_id, 'cadre_version', v_cur, 'updated', true);
  END IF;
  INSERT INTO quest_access_requests (quest_id, user_id, message, intention, cadre_version)
  VALUES (p_quest_id, v_uid, v_intention, v_intention, v_cur) RETURNING id INTO v_id;
  v_admins := public.quest_admin_user_ids(p_quest_id);
  SELECT name INTO v_name FROM profiles WHERE user_id = v_uid;
  PERFORM public.notify_quest_access(v_admins, 'QUEST_ACCESS_REQUEST', 'Demande pour rejoindre votre quête',
    coalesce(v_name, 'Quelqu''un') || ' souhaite rejoindre « ' || v_title || ' » : ' || left(v_intention, 200),
    p_quest_id, '/quests/' || p_quest_id || '/settings?tab=access');
  RETURN jsonb_build_object('etat', 'demande', 'request_id', v_id, 'cadre_version', v_cur, 'updated', false);
END $$;

-- Accepter le cadre en vigueur (membre déjà inscrit).
CREATE OR REPLACE FUNCTION public.accept_quest_cadre(p_quest_id uuid, p_version integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cur integer := public.quest_current_cadre_version(p_quest_id);
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  IF public.quest_register_level(p_quest_id, v_uid) = 0 THEN
    RAISE EXCEPTION 'Vous n''êtes pas membre de cette quête' USING ERRCODE = '42501';
  END IF;
  IF v_cur IS NULL OR v_cur IS DISTINCT FROM p_version THEN
    RAISE EXCEPTION 'Cadre périmé : la version en vigueur est la %', coalesce(v_cur::text, 'absence de cadre') USING ERRCODE = '22023';
  END IF;
  PERFORM set_config('ctg.quest_cadre_rpc', 'on', true);
  UPDATE quest_participants SET cadre_version = v_cur, cadre_accepted_at = now()
    WHERE quest_id = p_quest_id AND user_id = v_uid;
  PERFORM set_config('ctg.quest_cadre_rpc', 'off', true);
END $$;

-- Changer son intention (la personne seule).
CREATE OR REPLACE FUNCTION public.set_quest_intention(p_quest_id uuid, p_intention text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_intention text := public.quest_cadre_check_intention(p_intention);
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  UPDATE quest_participants SET intention = v_intention WHERE quest_id = p_quest_id AND user_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vous n''êtes pas membre de cette quête' USING ERRCODE = '42501'; END IF;
END $$;

-- Répondre à une demande pour rejoindre (référent ou coordination). Acceptée : contributeur, avec l'intention et la
-- version du cadre validées dans la demande (si le cadre a changé depuis, la personne lit jusqu'à l'accepter).
CREATE OR REPLACE FUNCTION public.decide_quest_join(p_request_id uuid, p_accept boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  v_title text;
BEGIN
  SELECT * INTO r FROM quest_access_requests WHERE id = p_request_id AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable ou déjà traitée' USING ERRCODE = 'P0002'; END IF;
  PERFORM public.quest_cadre_require_admin(r.quest_id);
  SELECT title INTO v_title FROM quests WHERE id = r.quest_id;
  IF NOT coalesce(p_accept, false) THEN
    UPDATE quest_access_requests SET status = 'declined', decided_at = now(), decided_by = auth.uid() WHERE id = p_request_id;
    PERFORM public.notify_quest_access(ARRAY[r.user_id], 'QUEST_ACCESS_DECLINED', 'Demande non retenue',
      'Votre demande pour rejoindre « ' || coalesce(v_title, 'la quête') || ' » n''a pas été retenue pour l''instant.',
      r.quest_id, '/quests/' || r.quest_id);
    RETURN;
  END IF;
  PERFORM set_config('ctg.quest_cadre_rpc', 'on', true);
  -- Une ligne déjà active garde son niveau (s'il dépasse le suivi) et sa version acceptée la plus récente.
  UPDATE quest_participants SET
    access_level = CASE WHEN public.quest_register_level(r.quest_id, r.user_id) >= 3 THEN access_level ELSE 'contributeur' END,
    ends_at = CASE WHEN public.quest_register_level(r.quest_id, r.user_id) >= 3 THEN ends_at END,
    status = 'ACCEPTED',
    intention = coalesce(r.intention, intention),
    cadre_accepted_at = CASE WHEN coalesce(r.cadre_version, 0) > coalesce(cadre_version, 0) THEN r.created_at ELSE cadre_accepted_at END,
    cadre_version = CASE WHEN coalesce(r.cadre_version, 0) > coalesce(cadre_version, 0) THEN r.cadre_version ELSE cadre_version END
    WHERE quest_id = r.quest_id AND user_id = r.user_id;
  IF NOT FOUND THEN
    INSERT INTO quest_participants (quest_id, user_id, role, status, access_level, intention, cadre_version, cadre_accepted_at)
    VALUES (r.quest_id, r.user_id, 'COLLABORATOR', 'ACCEPTED', 'contributeur', r.intention, r.cadre_version,
            CASE WHEN r.cadre_version IS NULL THEN NULL ELSE r.created_at END);
  END IF;
  PERFORM set_config('ctg.quest_cadre_rpc', 'off', true);
  UPDATE quest_access_requests SET status = 'approved', decided_at = now(), decided_by = auth.uid() WHERE id = p_request_id;
  PERFORM public.notify_quest_access(ARRAY[r.user_id], 'QUEST_ACCESS_GRANTED', 'Bienvenue dans la quête',
    'Vous êtes maintenant membre de « ' || coalesce(v_title, 'la quête') || ' ».', r.quest_id, '/quests/' || r.quest_id);
END $$;

-- Droit d'un membre (référent ou coordination) : édition, ou lecture. Rendre l'édition à quelqu'un qui n'a pas
-- accepté le cadre en vigueur vaut pour cette version seulement.
CREATE OR REPLACE FUNCTION public.set_quest_member_edit(p_quest_id uuid, p_user_id uuid, p_can_edit boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.quest_cadre_require_admin(p_quest_id);
  IF p_can_edit IS NULL THEN RAISE EXCEPTION 'Édition ou lecture ?' USING ERRCODE = '22023'; END IF;
  UPDATE quest_participants
    SET can_edit = p_can_edit,
        edit_waiver_version = CASE WHEN p_can_edit THEN public.quest_current_cadre_version(p_quest_id) ELSE edit_waiver_version END
    WHERE quest_id = p_quest_id AND user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cette personne n''est pas membre de la quête' USING ERRCODE = 'P0002'; END IF;
END $$;

-- Membres et cadre (référent ou coordination) : qui a accepté quelle version, qui lit seulement. Le tableau de
-- coordination en tire la liste de celles et ceux qui n'ont pas accepté le cadre en vigueur.
CREATE OR REPLACE FUNCTION public.quest_cadre_members(p_quest_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cur integer := public.quest_current_cadre_version(p_quest_id);
BEGIN
  PERFORM public.quest_cadre_require_admin(p_quest_id);
  RETURN jsonb_build_object('cadre_version', v_cur, 'members', coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'user_id', p.user_id, 'name', pr.name, 'avatar_url', pr.avatar_url, 'access_level', p.access_level,
      'intention', p.intention, 'can_edit', p.can_edit, 'cadre_version', p.cadre_version,
      'cadre_accepted_at', p.cadre_accepted_at, 'edit_waiver_version', p.edit_waiver_version,
      'up_to_date', v_cur IS NULL OR coalesce(p.cadre_version, 0) >= v_cur,
      'read_only', public.quest_member_read_only(p_quest_id, p.user_id),
      'is_admin', public.is_quest_admin(p_quest_id, p.user_id)) ORDER BY pr.name)
    FROM quest_participants p LEFT JOIN profiles pr ON pr.user_id = p.user_id
    WHERE p.quest_id = p_quest_id AND public.quest_register_level(p_quest_id, p.user_id) > 0), '[]'::jsonb));
END $$;

-- La demande d'accès d'avant reste pour les quêtes sans cadre ; une quête à cadre se rejoint par join_quest, une
-- quête fermée sur invitation seulement.
CREATE OR REPLACE FUNCTION public.request_quest_access(p_quest_id uuid, p_message text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_level text;
  v_mode text;
  v_title text;
  v_name text;
  v_id uuid;
  v_admins uuid[];
  v_relay boolean := false;
  v_n integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF length(coalesce(p_message, '')) > 1000 THEN RAISE EXCEPTION 'Message too long'; END IF;
  SELECT title INTO v_title FROM quests WHERE id = p_quest_id AND is_deleted = false AND coalesce(is_draft, false) = false;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quest not found'; END IF;
  v_level := public.quest_access_level(p_quest_id, v_uid);
  IF v_level = 'full' THEN RETURN jsonb_build_object('already', true); END IF;
  v_mode := public.quest_effective_access(p_quest_id)->>'mode';
  IF v_mode = 'hidden' OR v_level = 'none' THEN RAISE EXCEPTION 'Quest not found'; END IF;
  IF public.quest_entry_mode(p_quest_id) = 'ferme' THEN
    RAISE EXCEPTION 'Cette quête s''ouvre sur invitation seulement' USING ERRCODE = '42501';
  END IF;
  IF public.quest_current_cadre_version(p_quest_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Cette quête se rejoint par son formulaire (cadre, modalités, intention)' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_id FROM quest_access_requests WHERE quest_id = p_quest_id AND user_id = v_uid AND status = 'pending';
  IF v_id IS NOT NULL THEN
    UPDATE quest_access_requests SET message = nullif(btrim(coalesce(p_message, '')), '') WHERE id = v_id;
    RETURN jsonb_build_object('request_id', v_id, 'updated', true, 'notified', 0);
  END IF;
  INSERT INTO quest_access_requests (quest_id, user_id, message)
  VALUES (p_quest_id, v_uid, nullif(btrim(coalesce(p_message, '')), ''))
  RETURNING id INTO v_id;

  v_admins := public.quest_admin_user_ids(p_quest_id);
  IF coalesce(cardinality(array_remove(v_admins, v_uid)), 0) = 0 THEN
    v_relay := true;
    SELECT coalesce(array_agg(DISTINCT ur.user_id), '{}') INTO v_admins FROM user_roles ur WHERE ur.role::text IN ('admin', 'superadmin');
  END IF;
  SELECT name INTO v_name FROM profiles WHERE user_id = v_uid;
  v_n := public.notify_quest_access(v_admins, 'QUEST_ACCESS_REQUEST',
    CASE WHEN v_relay THEN 'Demande d''accès à une quête sans admin' ELSE 'Demande d''accès à votre quête' END,
    coalesce(v_name, 'Quelqu''un') || ' demande l''accès à « ' || v_title || ' »'
      || CASE WHEN nullif(btrim(coalesce(p_message, '')), '') IS NOT NULL THEN ' : ' || left(btrim(p_message), 200) ELSE '' END,
    p_quest_id, '/quests/' || p_quest_id || '/settings?tab=access');
  RETURN jsonb_build_object('request_id', v_id, 'updated', false, 'notified', v_n, 'relayed_to_platform', v_relay);
END;
$$;

-- Demandes en attente (avec l'intention et la version du cadre validée) et permissions actives d'une quête.
CREATE OR REPLACE FUNCTION public.quest_access_admin_view(p_quest_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_quest_admin(p_quest_id, auth.uid()) OR public.is_platform_superadmin(auth.uid())) THEN
    RAISE EXCEPTION 'Only the quest admins can see this' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'requests', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'user_id', r.user_id, 'name', p.name,
                  'avatar_url', p.avatar_url, 'message', r.message, 'intention', r.intention,
                  'cadre_version', r.cadre_version, 'created_at', r.created_at) ORDER BY r.created_at)
                FROM quest_access_requests r LEFT JOIN profiles p ON p.user_id = r.user_id
                WHERE r.quest_id = p_quest_id AND r.status = 'pending'), '[]'::jsonb),
    'grants', coalesce((SELECT jsonb_agg(jsonb_build_object('id', g.id, 'user_id', g.user_id, 'name', p.name,
                  'avatar_url', p.avatar_url, 'note', g.note, 'created_at', g.created_at, 'expires_at', g.expires_at)
                  ORDER BY g.created_at DESC)
                 FROM quest_access_grants g LEFT JOIN profiles p ON p.user_id = g.user_id
                WHERE g.quest_id = p_quest_id AND g.revoked_at IS NULL
                  AND (g.expires_at IS NULL OR g.expires_at > now())), '[]'::jsonb));
END;
$$;

-- Ce que l'écran sait de la personne connectée : en plus, lecture seule et mode d'entrée.
CREATE OR REPLACE FUNCTION public.my_quest_access(p_quest_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'level', public.quest_access_level(p_quest_id, auth.uid()),
    'quest_level', public.quest_member_level(p_quest_id, auth.uid()),
    'is_admin', public.is_quest_admin(p_quest_id, auth.uid()) OR public.is_platform_superadmin(auth.uid()),
    'effective', public.quest_effective_access(p_quest_id),
    'access_mode', (SELECT q.access_mode FROM public.quests q WHERE q.id = p_quest_id),
    'pending_request', EXISTS (SELECT 1 FROM public.quest_access_requests r
                               WHERE r.quest_id = p_quest_id AND r.user_id = auth.uid() AND r.status = 'pending'),
    'has_grant', EXISTS (SELECT 1 FROM public.quest_access_grants g
                         WHERE g.quest_id = p_quest_id AND g.user_id = auth.uid() AND g.revoked_at IS NULL),
    'read_only', public.quest_member_read_only(p_quest_id, auth.uid()),
    'can_write', public.quest_accepts_writes(p_quest_id, auth.uid()),
    'entry_mode', public.quest_entry_mode(p_quest_id),
    'cadre_version', public.quest_current_cadre_version(p_quest_id))
$$;

-- ---------------------------------------------------------------------------
-- 6. Droits
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.guard_quest_cadre() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quest_cadre_require_admin(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_quest_entry_mode(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.publish_quest_cadre(uuid, text, jsonb, text[], integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.join_quest(uuid, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accept_quest_cadre(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_quest_intention(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.decide_quest_join(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_quest_member_edit(uuid, uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quest_cadre_members(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quest_cadre_modalites_ok(jsonb) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.quest_cadre_names_ok(text[]) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.quest_cadre_check_intention(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.quest_current_cadre_version(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.quest_entry_mode(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.quest_member_read_only(uuid, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.decision_poll_quest_id(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.quest_cadre(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_quest_entry_mode(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.publish_quest_cadre(uuid, text, jsonb, text[], integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.join_quest(uuid, integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.accept_quest_cadre(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_quest_intention(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.decide_quest_join(uuid, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_quest_member_edit(uuid, uuid, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.quest_cadre_members(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
