-- Projets Trois-Tiers devenus quêtes de guilde : classes, registre d'accès, liens d'entités et tâches
-- (décision de PA du 2026-12-04). Générique : chaque guilde règle ses classes.
--
-- Rien de nouveau dans les modes d'accès : ils couvrent déjà les trois cas.
--   public  : transparent, tout le monde voit tout ;
--   members : semi-sensible ; les membres de la guilde (niveau minimum N2 ou N3) voient la FACE de la quête, son équipe
--             voit le CONTENU ;
--   hidden  : réservée à l'équipe ; invisible pour les autres.
-- Ce qui change :
--   1. Classes de quêtes par guilde (guild_quest_classes) : une quête « inherit » prend le mode de sa classe, sinon
--      celui de sa guilde.
--   2. Registre : quest_participants.access_level (suivi, contributeur, equipe, lead) et ends_at. Un participant sans
--      niveau garde ce qu'il avait (équipe). suivi : la face et les nouvelles publiques ; contributeur : le contenu ;
--      equipe : aussi les tâches internes et une quête réservée à l'équipe ; lead : responsable de la quête.
--      Un niveau donné au registre s'éteint à sa date de fin, et trois mois après la clôture de la quête.
--      Seuls les responsables de la quête (ou le serveur) écrivent rôle, niveau et date de fin : jusqu'ici, n'importe
--      qui pouvait rejoindre une quête publique avec le rôle ADMIN, ou se donner ce rôle, et l'administrer.
--   3. Face d'une quête semi-sensible : sa fiche, ses besoins publics (quest_needs.is_public), ses tâches ouvertes ;
--      les nouvelles publiques à partir du suivi.
--   4. Contenu réservé au niveau « tout » partout où il manquait : réponses et pièces jointes des messages de quête,
--      salons de quête, décisions de quête, contributions (heures) d'une quête.
--   5. Tâches : visibilité interne (équipe) ou ouverte (la face), référence externe ; une tâche ouverte se prend
--      (take_quest_task), ses heures se déclarent (log_task_hours) et alimentent les contributions.
--   6. Entités liées à une quête (lieu concerné, partenaire, financeur, commanditaire) dans guild_entity_links,
--      avec quest_id : l'entité donne son accord, comme pour un lien de guilde.

-- ---------------------------------------------------------------------------
-- 1. Classes de quêtes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.guild_quest_classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  code text NOT NULL CHECK (code ~ '^[a-z0-9_]{2,40}$'),
  label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 80),
  description text CHECK (length(description) <= 1000),
  -- Vide : la quête suit le réglage par défaut de la guilde.
  access_mode text CHECK (access_mode IN ('public', 'members', 'hidden')),
  access_min_level text NOT NULL DEFAULT 'N2' CHECK (access_min_level IN ('N2', 'N3')),
  long_running boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  -- Une classe retirée reste sur ses quêtes ; on ne la propose plus.
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (guild_id, code)
);
DROP TRIGGER IF EXISTS update_guild_quest_classes_updated_at ON public.guild_quest_classes;
CREATE TRIGGER update_guild_quest_classes_updated_at BEFORE UPDATE ON public.guild_quest_classes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.guild_quest_classes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Quest classes are readable" ON public.guild_quest_classes;
CREATE POLICY "Quest classes are readable" ON public.guild_quest_classes FOR SELECT USING (true);
DROP POLICY IF EXISTS "Guild admins manage quest classes" ON public.guild_quest_classes;
CREATE POLICY "Guild admins manage quest classes" ON public.guild_quest_classes FOR ALL TO authenticated
  USING (public.is_guild_admin(guild_id, auth.uid())) WITH CHECK (public.is_guild_admin(guild_id, auth.uid()));
GRANT SELECT ON public.guild_quest_classes TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.guild_quest_classes TO authenticated;

-- Une classe utilisée ne s'efface pas : on la retire (archived_at).
ALTER TABLE public.quests ADD COLUMN IF NOT EXISTS class_id uuid REFERENCES public.guild_quest_classes(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_quests_class ON public.quests (class_id) WHERE class_id IS NOT NULL;
-- Date de clôture : point de départ des trois mois de lecture laissés au registre.
ALTER TABLE public.quests ADD COLUMN IF NOT EXISTS closed_at timestamptz;

CREATE OR REPLACE FUNCTION public.quests_class_and_closure()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.class_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.class_id IS DISTINCT FROM OLD.class_id
                                   OR NEW.guild_id IS DISTINCT FROM OLD.guild_id) THEN
    IF NOT EXISTS (SELECT 1 FROM guild_quest_classes c WHERE c.id = NEW.class_id
                   AND c.guild_id = public.quest_primary_guild_of(NEW.guild_id, NEW.owner_type, NEW.owner_id)
                   AND (c.archived_at IS NULL OR (TG_OP = 'UPDATE' AND NEW.class_id = OLD.class_id))) THEN
      RAISE EXCEPTION 'Cette classe n''appartient pas à la guilde de la quête' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF NEW.status::text IN ('COMPLETED', 'CANCELLED') THEN
    IF TG_OP = 'INSERT' OR OLD.status::text NOT IN ('COMPLETED', 'CANCELLED') THEN NEW.closed_at := now(); END IF;
  ELSE
    NEW.closed_at := NULL;
  END IF;
  RETURN NEW;
END $$;

-- Guilde d'une quête d'après ses colonnes (avant écriture ; les co-hôtes ne portent pas de classe).
CREATE OR REPLACE FUNCTION public.quest_primary_guild_of(_guild_id uuid, _owner_type text, _owner_id text)
RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(_guild_id, CASE WHEN upper(coalesce(_owner_type, '')) = 'GUILD'
                                   AND _owner_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                  THEN _owner_id::uuid END)
$$;

DROP TRIGGER IF EXISTS trg_quests_class_and_closure ON public.quests;
CREATE TRIGGER trg_quests_class_and_closure BEFORE INSERT OR UPDATE OF class_id, guild_id, status ON public.quests
  FOR EACH ROW EXECUTE FUNCTION public.quests_class_and_closure();

-- Trois-Tiers : ses quatre classes (décision de PA du 2026-12-04), créées si elles manquent.
INSERT INTO public.guild_quest_classes (guild_id, code, label, description, access_mode, access_min_level, long_running, sort_order)
SELECT g.id, c.code, c.label, c.description, c.access_mode, 'N2', c.long_running, c.sort_order
FROM public.guilds g
CROSS JOIN (VALUES
  ('missions', 'Missions en cours', 'Une quête par mission ou par lieu accompagné, avec l''accord du lieu.', 'members', false, 10),
  ('projet_structurant', 'Projet structurant', 'Les projets qui structurent la communauté.', 'members', false, 20),
  ('groupe_de_travail', 'Groupe de travail', 'Une quête au long cours, souvent transparente.', 'public', true, 30),
  ('socle', 'Opérationnel du socle', 'Gouvernance, finances, communication interne : réservé à l''équipe.', 'hidden', false, 40)
) AS c(code, label, description, access_mode, long_running, sort_order)
WHERE g.id = '4964c699-4684-43a9-b508-cee21c77e24e'
ON CONFLICT (guild_id, code) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Réglage effectif : la quête, sinon sa classe, sinon sa guilde
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.quest_effective_access(_quest_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q record;
  c record;
  g record;
  v_guild uuid := public.quest_primary_guild(_quest_id);
BEGIN
  SELECT access_mode, access_min_level, class_id INTO q FROM quests WHERE id = _quest_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF q.access_mode <> 'inherit' THEN
    RETURN jsonb_build_object('mode', q.access_mode, 'min_level', q.access_min_level, 'inherited', false, 'guild_id', v_guild);
  END IF;
  IF q.class_id IS NOT NULL THEN
    SELECT access_mode, access_min_level INTO c FROM guild_quest_classes WHERE id = q.class_id;
    IF FOUND AND c.access_mode IS NOT NULL THEN
      RETURN jsonb_build_object('mode', c.access_mode, 'min_level', c.access_min_level, 'inherited', true,
                                'from_class', q.class_id, 'guild_id', v_guild);
    END IF;
  END IF;
  IF v_guild IS NOT NULL THEN
    SELECT quest_access_default, quest_access_min_level INTO g FROM guilds WHERE id = v_guild;
    IF FOUND THEN
      RETURN jsonb_build_object('mode', g.quest_access_default, 'min_level', g.quest_access_min_level, 'inherited', true, 'guild_id', v_guild);
    END IF;
  END IF;
  RETURN jsonb_build_object('mode', 'public', 'min_level', 'N2', 'inherited', true, 'guild_id', v_guild);
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Registre de la quête
-- ---------------------------------------------------------------------------
ALTER TABLE public.quest_participants
  ADD COLUMN IF NOT EXISTS access_level text CHECK (access_level IN ('suivi', 'contributeur', 'equipe', 'lead')),
  ADD COLUMN IF NOT EXISTS ends_at timestamptz;

-- Niveau d'une personne au registre : 0 (absente), 2 suivi, 3 contributeur, 4 équipe, 5 lead.
-- Sans niveau (participants d'avant le registre) : équipe, ou lead pour les rôles d'administration.
CREATE OR REPLACE FUNCTION public.quest_register_level(_quest_id uuid, _user_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(max(CASE
      WHEN p.access_level = 'lead' OR (p.access_level IS NULL AND upper(coalesce(p.role::text, '')) IN ('ADMIN', 'OWNER', 'HOST', 'CO_HOST')) THEN 5
      WHEN p.access_level IS NULL OR p.access_level = 'equipe' THEN 4
      WHEN p.access_level = 'contributeur' THEN 3
      ELSE 2 END), 0)
  FROM quest_participants p JOIN quests q ON q.id = p.quest_id
  WHERE p.quest_id = _quest_id AND p.user_id = _user_id AND _user_id IS NOT NULL
    AND upper(coalesce(p.status, 'ACTIVE')) IN ('ACTIVE', 'ACCEPTED', 'APPROVED', 'COMPLETED', 'INVITED')
    AND (p.ends_at IS NULL OR p.ends_at > now())
    -- Après la clôture, trois mois de lecture ; le lead reste responsable.
    AND (p.access_level IS NULL OR p.access_level = 'lead' OR q.closed_at IS NULL OR q.closed_at + interval '3 months' > now())
$$;

-- Responsables : en plus des précédents, le lead du registre (jusqu'à sa date de fin).
CREATE OR REPLACE FUNCTION public.is_quest_admin(_quest_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user_id IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.quests q WHERE q.id = _quest_id AND q.created_by_user_id = _user_id)
    OR EXISTS (SELECT 1 FROM public.quest_participants p
               WHERE p.quest_id = _quest_id AND p.user_id = _user_id
                 AND (p.ends_at IS NULL OR p.ends_at > now())
                 AND (p.access_level = 'lead' OR (coalesce(p.access_level, 'lead') = 'lead'
                      AND upper(coalesce(p.role::text, '')) IN ('ADMIN', 'OWNER', 'HOST', 'CO_HOST'))))
    OR EXISTS (SELECT 1 FROM public.quests q WHERE q.id = _quest_id AND (
         (q.guild_id IS NOT NULL AND public.is_guild_admin(q.guild_id, _user_id))
         OR (upper(coalesce(q.owner_type, '')) = 'GUILD' AND q.owner_id IS NOT NULL AND public.is_guild_admin(q.owner_id::uuid, _user_id))
         OR (upper(coalesce(q.owner_type, '')) = 'COMPANY' AND q.owner_id IS NOT NULL AND public.is_company_admin(q.owner_id::uuid, _user_id))))
    OR EXISTS (SELECT 1 FROM public.quest_hosts h WHERE h.quest_id = _quest_id AND (
         (upper(h.entity_type) = 'GUILD' AND public.is_guild_admin(h.entity_id, _user_id))
         OR (upper(h.entity_type) = 'COMPANY' AND public.is_company_admin(h.entity_id, _user_id))
         OR (upper(h.entity_type) IN ('USER', 'PROFILE') AND h.entity_id = _user_id)))
  )
$$;

-- Niveau d'une personne dans la quête, tous chemins confondus : 5 responsable, puis le registre ; un accès personnel
-- accordé par un responsable vaut contributeur.
CREATE OR REPLACE FUNCTION public.quest_member_level(_quest_id uuid, _user_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN _user_id IS NULL THEN 0
    WHEN public.is_platform_superadmin(_user_id) OR public.is_quest_admin(_quest_id, _user_id) THEN 5
    ELSE greatest(public.quest_register_level(_quest_id, _user_id),
      CASE WHEN EXISTS (SELECT 1 FROM quest_access_grants ag WHERE ag.quest_id = _quest_id AND ag.user_id = _user_id
                          AND ag.revoked_at IS NULL AND (ag.expires_at IS NULL OR ag.expires_at > now())) THEN 3 ELSE 0 END)
  END
$$;

-- Ce que voit une personne : 'full' (le contenu), 'teaser' (la face), 'none'.
CREATE OR REPLACE FUNCTION public.quest_access_level(_quest_id uuid, _user_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_eff jsonb := public.quest_effective_access(_quest_id);
  v_mode text;
  v_guild uuid;
  v_need int;
  v_level int;
  v_grant boolean;
BEGIN
  IF v_eff IS NULL THEN RETURN 'none'; END IF;
  v_mode := v_eff->>'mode';
  IF v_mode = 'public' THEN RETURN 'full'; END IF;
  IF _user_id IS NULL THEN RETURN 'none'; END IF;
  IF public.is_platform_superadmin(_user_id) OR public.is_quest_admin(_quest_id, _user_id) THEN RETURN 'full'; END IF;
  -- Accès personnel accordé par un responsable : le contenu, même pour une quête réservée à l'équipe.
  v_grant := EXISTS (SELECT 1 FROM quest_access_grants ag WHERE ag.quest_id = _quest_id AND ag.user_id = _user_id
                       AND ag.revoked_at IS NULL AND (ag.expires_at IS NULL OR ag.expires_at > now()));
  IF v_grant THEN RETURN 'full'; END IF;
  v_level := public.quest_register_level(_quest_id, _user_id);
  -- Réservée à l'équipe : invisible pour les autres, contributeurs compris.
  IF v_mode = 'hidden' THEN RETURN CASE WHEN v_level >= 4 THEN 'full' ELSE 'none' END; END IF;
  -- Semi-sensible : le contenu à partir de contributeur ; la face pour le suivi et les membres de la guilde.
  IF v_level >= 3 THEN RETURN 'full'; END IF;
  IF v_level = 2 THEN RETURN 'teaser'; END IF;
  v_guild := nullif(v_eff->>'guild_id', '')::uuid;
  IF v_guild IS NULL THEN
    RETURN CASE WHEN public.is_quest_circle_member(_quest_id, NULL, _user_id) THEN 'teaser' ELSE 'none' END;
  END IF;
  v_need := coalesce(substring(coalesce(v_eff->>'min_level', 'N2') from 'N([1-5])')::int, 2);
  RETURN CASE WHEN public.guild_member_level(v_guild, _user_id) >= v_need THEN 'teaser' ELSE 'none' END;
END;
$$;

-- Garde du registre : rôle, niveau, date de fin, quête et personne ne s'écrivent que par un responsable de la quête
-- (ou par le serveur). Rejoindre seul une quête donne le niveau contributeur, jamais un rôle d'administration.
CREATE OR REPLACE FUNCTION public.guard_quest_participant()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR public.is_platform_superadmin(v_uid) OR public.is_quest_admin(NEW.quest_id, v_uid) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF upper(coalesce(NEW.role::text, '')) IN ('ADMIN', 'OWNER', 'HOST', 'CO_HOST') THEN
      RAISE EXCEPTION 'Seuls les responsables de la quête donnent un rôle d''administration' USING ERRCODE = '42501';
    END IF;
    -- Rejoindre seul : contributeur (ou suivi) ; inviter quelqu'un sans être responsable : même chose.
    NEW.access_level := CASE WHEN NEW.access_level = 'suivi' THEN 'suivi' ELSE 'contributeur' END;
    NEW.ends_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.quest_id, NEW.user_id, NEW.role, NEW.access_level, NEW.ends_at)
     IS DISTINCT FROM (OLD.quest_id, OLD.user_id, OLD.role, OLD.access_level, OLD.ends_at) THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête changent le rôle, le niveau ou la date de fin' USING ERRCODE = '42501';
  END IF;
  -- Une candidature ne s'accepte pas elle-même ; on peut seulement se retirer.
  IF NEW.status IS DISTINCT FROM OLD.status
     AND upper(coalesce(NEW.status, 'ACTIVE')) IN ('ACTIVE', 'ACCEPTED', 'APPROVED', 'COMPLETED', 'INVITED') THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête acceptent une participation' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_quest_participant ON public.quest_participants;
CREATE TRIGGER trg_guard_quest_participant BEFORE INSERT OR UPDATE ON public.quest_participants
  FOR EACH ROW EXECUTE FUNCTION public.guard_quest_participant();

-- Écrire le registre (responsables de la quête).
CREATE OR REPLACE FUNCTION public.set_quest_register_entry(p_quest_id uuid, p_user_id uuid, p_level text, p_ends_at timestamptz DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_quest_admin(p_quest_id, auth.uid()) OR public.is_platform_superadmin(auth.uid())) THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête tiennent son registre' USING ERRCODE = '42501';
  END IF;
  IF p_level IS NOT NULL AND p_level NOT IN ('suivi', 'contributeur', 'equipe', 'lead') THEN
    RAISE EXCEPTION 'Niveau inconnu' USING ERRCODE = '22023';
  END IF;
  IF p_level IS NULL THEN
    DELETE FROM quest_participants WHERE quest_id = p_quest_id AND user_id = p_user_id;
    RETURN;
  END IF;
  UPDATE quest_participants SET access_level = p_level, ends_at = p_ends_at
    WHERE quest_id = p_quest_id AND user_id = p_user_id;
  IF NOT FOUND THEN
    INSERT INTO quest_participants (quest_id, user_id, role, status, access_level, ends_at)
    VALUES (p_quest_id, p_user_id, 'COLLABORATOR', 'ACCEPTED', p_level, p_ends_at);
  END IF;
END $$;

-- Ce que l'écran sait de la personne connectée : en plus, son niveau dans la quête.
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
                         WHERE g.quest_id = p_quest_id AND g.user_id = auth.uid() AND g.revoked_at IS NULL))
$$;

-- Accès propres à une personne sur les quêtes d'un site : le niveau du registre en plus (suivi, contributeur).
CREATE OR REPLACE FUNCTION public.external_quest_access(p_user_id uuid, p_guild_id uuid, p_source text)
RETURNS TABLE (quest_id uuid, niveau text, accorde_par uuid, accorde_le timestamptz, expire_le timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH linked AS (
    SELECT l.quest_id FROM quest_external_links l JOIN quests q ON q.id = l.quest_id
    WHERE l.source = p_source AND q.guild_id = p_guild_id AND q.is_deleted = false
  ),
  rows AS (
    SELECT p.quest_id,
           CASE WHEN p.access_level = 'lead' OR (p.access_level IS NULL AND upper(coalesce(p.role::text, '')) IN ('ADMIN', 'OWNER', 'HOST', 'CO_HOST')) THEN 'admin'
                WHEN p.access_level IS NULL OR p.access_level = 'equipe' THEN 'equipe'
                ELSE p.access_level END AS niveau,
           NULL::uuid AS accorde_par, p.created_at AS accorde_le, NULL::timestamptz AS expire_le
    FROM quest_participants p
    WHERE p.user_id = p_user_id AND p.quest_id IN (SELECT quest_id FROM linked)
      AND upper(coalesce(p.status, 'ACTIVE')) IN ('ACTIVE', 'ACCEPTED', 'APPROVED', 'COMPLETED')
      AND public.quest_register_level(p.quest_id, p.user_id) > 0
    UNION ALL
    SELECT g.quest_id, 'lecture', g.granted_by, g.created_at, g.expires_at
    FROM quest_access_grants g
    WHERE g.user_id = p_user_id AND g.quest_id IN (SELECT quest_id FROM linked)
      AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at > now())
  )
  SELECT DISTINCT ON (r.quest_id) r.quest_id, r.niveau, r.accorde_par, r.accorde_le, r.expire_le
  FROM rows r
  ORDER BY r.quest_id, CASE r.niveau WHEN 'admin' THEN 0 WHEN 'equipe' THEN 1 WHEN 'contributeur' THEN 2 WHEN 'lecture' THEN 3 ELSE 4 END
$$;

-- ---------------------------------------------------------------------------
-- 4. La face d'une quête semi-sensible
-- ---------------------------------------------------------------------------
-- Besoins publics : les seuls besoins visibles depuis la face (le site n'envoie que ceux-là).
ALTER TABLE public.quest_needs ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false;
DROP POLICY IF EXISTS "Quest access: needs" ON public.quest_needs;
CREATE POLICY "Quest access: needs" ON public.quest_needs AS RESTRICTIVE FOR SELECT
  USING (public.can_access_quest(quest_id) OR (is_public AND public.can_view_quest(quest_id)));

-- Nouvelles : le contenu, ou une nouvelle publique pour qui suit la quête au registre.
DROP POLICY IF EXISTS "Quest access: updates" ON public.quest_updates;
CREATE POLICY "Quest access: updates" ON public.quest_updates AS RESTRICTIVE FOR SELECT
  USING (author_id = auth.uid() OR public.can_access_quest(quest_id)
         OR (upper(coalesce(visibility, '')) = 'PUBLIC' AND NOT is_draft AND public.quest_member_level(quest_id, auth.uid()) >= 2
             AND public.can_view_quest(quest_id)));

-- ---------------------------------------------------------------------------
-- 5. Tâches : interne (équipe), ouverte (la face) ; sans réglage, le contenu comme avant
-- ---------------------------------------------------------------------------
ALTER TABLE public.quest_subtasks
  ADD COLUMN IF NOT EXISTS visibility text CHECK (visibility IN ('interne', 'ouverte')),
  -- Tâche venue d'un outil externe (base Trois-Tiers) : sa référence, pour ne jamais la créer deux fois.
  ADD COLUMN IF NOT EXISTS external_source text,
  ADD COLUMN IF NOT EXISTS external_ref text;
CREATE UNIQUE INDEX IF NOT EXISTS uq_quest_subtasks_external ON public.quest_subtasks (quest_id, external_source, external_ref)
  WHERE external_ref IS NOT NULL;

CREATE OR REPLACE FUNCTION public.can_read_quest_task(_quest_id uuid, _visibility text, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE _visibility
    WHEN 'ouverte' THEN public.quest_access_level(_quest_id, _user_id) <> 'none'
    WHEN 'interne' THEN public.quest_access_level(_quest_id, _user_id) = 'full' AND public.quest_member_level(_quest_id, _user_id) >= 4
    ELSE public.quest_access_level(_quest_id, _user_id) = 'full'
  END
$$;

DROP POLICY IF EXISTS "Quest access: subtasks" ON public.quest_subtasks;
CREATE POLICY "Quest access: subtasks" ON public.quest_subtasks AS RESTRICTIVE FOR SELECT
  USING (assignee_user_id = auth.uid() OR auth.uid()::text = ANY (coalesce(assignee_user_ids::text[], '{}'))
         OR public.can_read_quest_task(quest_id, visibility, auth.uid()));

-- Prendre une tâche ouverte : toute personne qui voit la quête, tant que la tâche n'est pas faite et la quête ouverte.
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
  IF v_uid::text = ANY (coalesce(t.assignee_user_ids::text[], '{}')) THEN RETURN; END IF;
  UPDATE quest_subtasks
    SET assignee_user_ids = array_append(coalesce(assignee_user_ids, '{}'), v_uid::text),
        assignee_user_id = coalesce(assignee_user_id, v_uid),
        updated_at = now()
    WHERE id = p_subtask_id;
END $$;

-- Déclarer des heures sur une tâche : la personne assignée. Elles entrent dans les contributions de la quête,
-- en attente de validation, comme une contribution déclarée à la main (une demi-journée = 4 h).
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
-- 6. Le contenu, réservé au niveau « tout » partout
-- ---------------------------------------------------------------------------
-- Contributions (heures) d'une quête : comme le reste de son contenu ; chacun garde les siennes.
DROP POLICY IF EXISTS "Quest access: contributions" ON public.contribution_logs;
CREATE POLICY "Quest access: contributions" ON public.contribution_logs AS RESTRICTIVE FOR SELECT
  USING (quest_id IS NULL OR user_id = auth.uid() OR public.can_access_quest(quest_id));

-- Une quête close se lit encore (trois mois pour le registre) mais ne reçoit plus de messages, de réponses ni de
-- décisions, sauf de ses responsables (référence du 4/12 : « lecture trois mois après la clôture »).
CREATE OR REPLACE FUNCTION public.quest_accepts_writes(_quest_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.quests q WHERE q.id = _quest_id AND q.closed_at IS NULL)
      OR public.is_quest_admin(_quest_id, _user_id)
      OR public.is_platform_superadmin(_user_id)
$$;

-- Écrire dans la discussion d'une quête demande d'en voir le contenu, et que la quête soit ouverte.
DROP POLICY IF EXISTS "Quest access: write discussions" ON public.feed_posts;
CREATE POLICY "Quest access: write discussions" ON public.feed_posts AS RESTRICTIVE FOR INSERT
  WITH CHECK (upper(coalesce(context_type, '')) NOT IN ('QUEST', 'QUEST_DISCUSSION') OR context_id IS NULL
              OR (public.can_access_quest(context_id) AND public.quest_accepts_writes(context_id, auth.uid())));

-- Créer une décision sur une quête : même règle.
DROP POLICY IF EXISTS "Quest access: create decisions" ON public.decision_polls;
CREATE POLICY "Quest access: create decisions" ON public.decision_polls AS RESTRICTIVE FOR INSERT
  WITH CHECK (upper(entity_type) <> 'QUEST'
              OR (public.can_access_quest(entity_id) AND public.quest_accepts_writes(entity_id, auth.uid())));

-- Commenter une quête, une nouvelle ou une proposition : même règle.
DROP POLICY IF EXISTS "Quest access: write comments" ON public.comments;
CREATE POLICY "Quest access: write comments" ON public.comments AS RESTRICTIVE FOR INSERT
  WITH CHECK (upper(target_type) NOT IN ('QUEST', 'QUEST_UPDATE', 'QUEST_PROPOSAL')
              OR (public.can_access_quest(public.comment_target_quest(target_type, target_id))
                  AND public.quest_accepts_writes(public.comment_target_quest(target_type, target_id), auth.uid())));

-- Salons de quête : visibles (et ouverts aux messages) pour qui voit le contenu de la quête.
CREATE OR REPLACE FUNCTION public.room_allows(p_room_id uuid, p_user_id uuid, p_action text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
BEGIN
  SELECT * INTO r FROM public.discussion_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF r.scope_type = 'QUEST' THEN
    RETURN public.quest_access_level(r.scope_id, p_user_id) = 'full'
      AND (p_action = 'view' OR public.quest_accepts_writes(r.scope_id, p_user_id));
  END IF;
  IF r.scope_type <> 'GUILD' THEN
    RETURN true;
  END IF;
  -- Comme l'écran : pour écrire ou répondre, il faut aussi pouvoir voir le salon.
  IF NOT public.guild_audience_allows(r.scope_id, p_user_id, r.audience_type, r.allowed_role_ids) THEN
    RETURN false;
  END IF;
  RETURN CASE p_action
    WHEN 'view' THEN true
    WHEN 'post' THEN public.guild_audience_allows(r.scope_id, p_user_id, r.can_post_audience_type, r.allowed_role_ids)
    WHEN 'reply' THEN public.guild_audience_allows(r.scope_id, p_user_id, r.can_reply_audience_type, r.allowed_role_ids)
    ELSE false
  END;
END;
$$;

-- Messages de quête : le contenu de la quête. Les réponses et les pièces jointes suivent le message (feed_post_allows).
CREATE OR REPLACE FUNCTION public.feed_post_readable(
  p_room_id uuid, p_context_type text, p_context_id uuid, p_visibility text, p_user_id uuid
) RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ctx text := upper(COALESCE(p_context_type, ''));
  v_guild uuid;
  v_default record;
  v_member_role text;
BEGIN
  IF v_ctx IN ('QUEST', 'QUEST_DISCUSSION') AND p_context_id IS NOT NULL
     AND public.quest_access_level(p_context_id, p_user_id) <> 'full' THEN
    RETURN false;
  END IF;
  IF p_room_id IS NOT NULL THEN
    IF NOT public.room_allows(p_room_id, p_user_id, 'view') THEN
      RETURN false;
    END IF;
  ELSIF v_ctx = 'GUILD_DISCUSSION' AND p_context_id IS NOT NULL THEN
    -- Ancien message sans salon : affiché dans le salon par défaut, il en suit la règle.
    SELECT * INTO v_default FROM public.discussion_rooms
    WHERE scope_type = 'GUILD' AND scope_id = p_context_id AND is_default
    ORDER BY created_at LIMIT 1;
    IF FOUND AND NOT public.guild_audience_allows(p_context_id, p_user_id, v_default.audience_type, v_default.allowed_role_ids) THEN
      RETURN false;
    END IF;
  END IF;

  IF COALESCE(p_visibility, 'public') = 'public' THEN
    RETURN true;
  END IF;

  -- Visibilité « members » / « admins » : choisie dans les discussions de guilde et de quête.
  IF v_ctx IN ('GUILD', 'GUILD_DISCUSSION') THEN
    v_guild := p_context_id;
  ELSIF v_ctx IN ('QUEST', 'QUEST_DISCUSSION') THEN
    SELECT q.guild_id INTO v_guild FROM public.quests q WHERE q.id = p_context_id;
  END IF;
  IF v_guild IS NULL THEN
    -- Pas de guilde de référence : « membres » = personne connectée, « admins » = admin de la plateforme.
    RETURN CASE p_visibility
      WHEN 'members' THEN p_user_id IS NOT NULL
      ELSE COALESCE(public.has_role(p_user_id, 'admin'::app_role), false)
    END;
  END IF;
  SELECT gm.role INTO v_member_role FROM public.guild_members gm
  WHERE gm.guild_id = v_guild AND gm.user_id = p_user_id LIMIT 1;
  RETURN CASE p_visibility
    WHEN 'members' THEN v_member_role IS NOT NULL
    WHEN 'admins' THEN v_member_role = 'ADMIN'
    ELSE false
  END;
END;
$$;

-- Répondre à un message de quête : seulement tant que la quête est ouverte (ou par ses responsables).
CREATE OR REPLACE FUNCTION public.feed_post_allows(p_post_id text, p_user_id uuid, p_action text DEFAULT 'view')
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  fp record;
BEGIN
  IF p_post_id IS NULL OR p_post_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;
  SELECT id, room_id, context_type, context_id, visibility, is_deleted, author_user_id
    INTO fp FROM public.feed_posts WHERE id = p_post_id::uuid;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF NOT ((NOT fp.is_deleted AND public.feed_post_readable(fp.room_id, fp.context_type, fp.context_id, fp.visibility, p_user_id))
          OR (p_user_id IS NOT NULL AND fp.author_user_id = p_user_id)) THEN
    RETURN false;
  END IF;
  IF p_action = 'reply' AND upper(coalesce(fp.context_type, '')) IN ('QUEST', 'QUEST_DISCUSSION') AND fp.context_id IS NOT NULL
     AND NOT public.quest_accepts_writes(fp.context_id, p_user_id) THEN
    RETURN false;
  END IF;
  IF p_action = 'reply' AND fp.room_id IS NOT NULL THEN
    RETURN public.room_allows(fp.room_id, p_user_id, 'reply');
  END IF;
  RETURN true;
END;
$$;

-- Décisions de quête : en plus de la règle d'origine (participants, créateur), le contenu de la quête.
CREATE OR REPLACE FUNCTION public.decision_poll_allows(p_poll_id uuid, p_user_id uuid, p_action text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p record;
  v_member_role text;
  v_ok boolean;
BEGIN
  SELECT * INTO p FROM public.decision_polls WHERE id = p_poll_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF p.entity_type = 'GUILD' THEN
    SELECT gm.role INTO v_member_role FROM public.guild_members gm
    WHERE gm.guild_id = p.entity_id AND gm.user_id = p_user_id LIMIT 1;
    -- Voir
    IF p.status = 'DRAFT' THEN
      -- IS TRUE : sans compte, les comparaisons valent NULL, qui doit compter comme « non ».
      IF NOT ((p.created_by = p_user_id) IS TRUE OR (v_member_role = 'ADMIN') IS TRUE) THEN
        RETURN false;
      END IF;
    ELSIF NOT ((p.created_by = p_user_id) IS TRUE
               OR public.guild_audience_allows(p.entity_id, p_user_id, p.visibility_audience_type, p.allowed_visibility_role_ids)) THEN
      RETURN false;
    END IF;
    IF p_action = 'view' THEN
      RETURN true;
    END IF;
    -- Voter
    IF NOT public.guild_audience_allows(p.entity_id, p_user_id, p.can_vote_audience_type, p.allowed_vote_role_ids) THEN
      RETURN false;
    END IF;
  ELSE
    -- Autres entités : règle de lecture d'origine (membres de l'entité).
    v_ok := CASE p.entity_type
      WHEN 'QUEST' THEN public.quest_access_level(p.entity_id, p_user_id) = 'full'
                     AND (EXISTS (SELECT 1 FROM public.quest_participants WHERE quest_id = p.entity_id AND user_id = p_user_id)
                          OR EXISTS (SELECT 1 FROM public.quests WHERE id = p.entity_id AND created_by_user_id = p_user_id)
                          OR public.quest_member_level(p.entity_id, p_user_id) >= 3)
      WHEN 'POD' THEN EXISTS (SELECT 1 FROM public.pod_members WHERE pod_id = p.entity_id AND user_id = p_user_id)
      WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM public.company_members WHERE company_id = p.entity_id AND user_id = p_user_id)
      ELSE true
    END;
    IF v_ok IS NOT TRUE THEN
      RETURN false;
    END IF;
    IF p_action = 'view' THEN
      RETURN true;
    END IF;
  END IF;

  -- Voter ou changer son vote : décision ouverte.
  IF p.status <> 'OPEN' OR (p.opens_at IS NOT NULL AND p.opens_at > now())
     OR (p.closes_at IS NOT NULL AND p.closes_at <= now()) THEN
    RETURN false;
  END IF;
  IF p_action = 'change_vote' AND NOT p.allow_vote_change THEN
    RETURN false;
  END IF;
  RETURN p_action IN ('vote', 'change_vote');
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Entités liées à une quête, dans la table des liens de guilde
-- ---------------------------------------------------------------------------
ALTER TABLE public.guild_entity_links ADD COLUMN IF NOT EXISTS quest_id uuid REFERENCES public.quests(id) ON DELETE CASCADE;
ALTER TABLE public.guild_entity_links DROP CONSTRAINT IF EXISTS guild_entity_links_link_type_check;
ALTER TABLE public.guild_entity_links ADD CONSTRAINT guild_entity_links_link_type_check CHECK (
  (quest_id IS NULL AND link_type IN ('member', 'territorial_support', 'network_place'))
  OR (quest_id IS NOT NULL AND link_type IN ('place_concerned', 'partner', 'funder', 'sponsor')));
-- Un lien de guilde reste unique ; un lien de quête l'est par quête.
ALTER TABLE public.guild_entity_links DROP CONSTRAINT IF EXISTS guild_entity_links_guild_id_entity_type_entity_id_link_type_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_guild_entity_links_guild ON public.guild_entity_links (guild_id, entity_type, entity_id, link_type)
  WHERE quest_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_guild_entity_links_quest ON public.guild_entity_links (quest_id, entity_type, entity_id, link_type)
  WHERE quest_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_guild_entity_links_quest ON public.guild_entity_links (quest_id) WHERE quest_id IS NOT NULL;
GRANT SELECT (quest_id) ON public.guild_entity_links TO anon, authenticated;

-- Lecture : un lien de quête validé se lit avec le contenu de la quête ; ses deux côtés le lisent toujours.
DROP POLICY IF EXISTS "Guild entity links are readable" ON public.guild_entity_links;
CREATE POLICY "Guild entity links are readable" ON public.guild_entity_links FOR SELECT USING (
  (status = 'validated' AND (ends_at IS NULL OR ends_at > now())
    AND EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND coalesce(g.is_deleted, false) = false)
    AND (quest_id IS NULL OR public.can_access_quest(quest_id)))
  OR (quest_id IS NULL AND public.is_guild_admin(guild_id, auth.uid()))
  OR (quest_id IS NOT NULL AND public.is_quest_admin(quest_id, auth.uid()))
  OR public.is_my_entity(entity_type, entity_id)
);

-- Relier une entité à une quête (ses responsables) : en attente tant que l'entité n'a pas accepté, sauf si la
-- personne en est aussi responsable. Une entité sans responsable ne peut pas donner son accord : le lien attend.
CREATE OR REPLACE FUNCTION public.request_quest_link(p_quest_id uuid, p_entity_type text, p_entity_id uuid, p_link_type text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_guild uuid := public.quest_primary_guild(p_quest_id);
  v_status text;
  v_link guild_entity_links%ROWTYPE;
  v_title text;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_quest_admin(p_quest_id, auth.uid()) OR public.is_platform_superadmin(auth.uid())) THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête relient une entité' USING ERRCODE = '42501';
  END IF;
  IF v_guild IS NULL THEN RAISE EXCEPTION 'Cette quête n''appartient à aucune guilde' USING ERRCODE = '22023'; END IF;
  IF p_entity_type NOT IN ('GUILD', 'COMPANY') THEN RAISE EXCEPTION 'Type d''entité inconnu' USING ERRCODE = '22023'; END IF;
  IF p_link_type NOT IN ('place_concerned', 'partner', 'funder', 'sponsor') THEN RAISE EXCEPTION 'Rôle inconnu' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM guilds WHERE p_entity_type = 'GUILD' AND id = p_entity_id AND coalesce(is_deleted, false) = false)
     AND NOT EXISTS (SELECT 1 FROM companies WHERE p_entity_type = 'COMPANY' AND id = p_entity_id AND coalesce(is_deleted, false) = false) THEN
    RAISE EXCEPTION 'Entité introuvable' USING ERRCODE = 'P0002';
  END IF;
  v_status := CASE WHEN public.is_my_entity(p_entity_type, p_entity_id) THEN 'validated' ELSE 'pending' END;
  INSERT INTO guild_entity_links (guild_id, quest_id, entity_type, entity_id, link_type, status, requested_by, created_by)
  VALUES (v_guild, p_quest_id, p_entity_type, p_entity_id, p_link_type, v_status, 'guild', auth.uid())
  ON CONFLICT (quest_id, entity_type, entity_id, link_type) WHERE quest_id IS NOT NULL DO NOTHING
  RETURNING * INTO v_link;
  IF v_link.id IS NULL THEN
    SELECT * INTO v_link FROM guild_entity_links
      WHERE quest_id = p_quest_id AND entity_type = p_entity_type AND entity_id = p_entity_id AND link_type = p_link_type;
    RETURN v_link.status;
  END IF;
  IF v_status = 'pending' THEN
    SELECT title INTO v_title FROM quests WHERE id = p_quest_id;
    PERFORM notify_entity_admins(p_entity_type, p_entity_id, 'QUEST_LINK_REQUESTED', 'Demande de lien',
      'La quête « ' || coalesce(v_title, '?') || ' » propose de vous y relier.');
  END IF;
  RETURN v_status;
END $$;

-- Liens de guilde : inchangés, sans les liens de quête.
CREATE OR REPLACE FUNCTION public.request_guild_link(
  p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_link_type text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_guild_side boolean := public.is_guild_admin(p_guild_id, auth.uid());
  v_entity_side boolean := public.is_my_entity(p_entity_type, p_entity_id);
  v_guild_name text;
  v_entity_name text;
  v_has_responsible boolean := false;
  v_side text;
  v_status text;
  v_link guild_entity_links%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT (v_guild_side OR v_entity_side) THEN
    RAISE EXCEPTION 'Only an admin of the guild or of the entity can link them' USING ERRCODE = '42501';
  END IF;

  SELECT name INTO v_guild_name FROM guilds WHERE id = p_guild_id AND coalesce(is_deleted, false) = false;
  IF v_guild_name IS NULL THEN RAISE EXCEPTION 'Guild not found'; END IF;

  IF p_entity_type = 'GUILD' THEN
    SELECT g.name, g.created_by_user_id IS NOT NULL
        OR EXISTS (SELECT 1 FROM guild_members gm WHERE gm.guild_id = g.id AND gm.role = 'ADMIN'::guild_member_role)
        OR EXISTS (SELECT 1 FROM guild_admin_entities e WHERE e.guild_id = g.id)
      INTO v_entity_name, v_has_responsible
      FROM guilds g WHERE g.id = p_entity_id AND coalesce(g.is_deleted, false) = false;
  ELSIF p_entity_type = 'COMPANY' THEN
    SELECT c.name, EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id = c.id AND upper(cm.role) IN ('ADMIN', 'OWNER'))
      INTO v_entity_name, v_has_responsible
      FROM companies c WHERE c.id = p_entity_id AND coalesce(c.is_deleted, false) = false;
  ELSIF p_entity_type = 'TERRITORY' THEN
    SELECT name INTO v_entity_name FROM territories WHERE id = p_entity_id AND coalesce(is_deleted, false) = false;
  END IF;
  IF v_entity_name IS NULL THEN RAISE EXCEPTION 'Entity not found'; END IF;

  v_side := CASE WHEN v_guild_side THEN 'guild' ELSE 'entity' END;
  -- Validé tout de suite si la personne est responsable des deux côtés, ou si l'entité n'a pas de responsable.
  v_status := CASE WHEN v_guild_side AND (v_entity_side OR NOT v_has_responsible) THEN 'validated' ELSE 'pending' END;

  INSERT INTO guild_entity_links (guild_id, entity_type, entity_id, link_type, status, requested_by, created_by)
  VALUES (p_guild_id, p_entity_type, p_entity_id, p_link_type, v_status, v_side, auth.uid())
  ON CONFLICT (guild_id, entity_type, entity_id, link_type) WHERE quest_id IS NULL DO NOTHING
  RETURNING * INTO v_link;

  IF v_link.id IS NULL THEN
    SELECT * INTO v_link FROM guild_entity_links
      WHERE guild_id = p_guild_id AND entity_type = p_entity_type AND entity_id = p_entity_id AND link_type = p_link_type
        AND quest_id IS NULL
      FOR UPDATE;
    -- Suspendu par la guilde : seul un admin de la guilde peut le rétablir (decide_guild_link).
    IF v_link.status = 'suspended' THEN RAISE EXCEPTION 'This link is suspended' USING ERRCODE = '42501'; END IF;
    IF v_link.status = 'validated' AND (v_link.ends_at IS NULL OR v_link.ends_at > now()) THEN RETURN 'validated'; END IF;
    IF v_link.status = 'pending' THEN
      -- L'autre côté avait déjà demandé ce lien : les deux sont d'accord.
      IF v_status <> 'validated' AND v_link.requested_by = v_side THEN RETURN 'pending'; END IF;
      UPDATE guild_entity_links SET status = 'validated' WHERE id = v_link.id;
      v_status := 'validated';
    ELSE
      -- Lien arrivé à sa fin : nouvelle demande, détachée du pack d'origine.
      UPDATE guild_entity_links
        SET status = v_status, requested_by = v_side, created_by = auth.uid(), ends_at = NULL,
            source_user_id = NULL, source_plan_code = NULL
        WHERE id = v_link.id;
    END IF;
  END IF;

  IF v_side = 'guild' THEN
    PERFORM notify_entity_admins(p_entity_type, p_entity_id,
      CASE WHEN v_status = 'pending' THEN 'GUILD_LINK_REQUESTED' ELSE 'GUILD_LINK_VALIDATED' END,
      CASE WHEN v_status = 'pending' THEN 'Demande de lien' ELSE 'Lien validé' END,
      CASE WHEN v_status = 'pending' THEN '« ' || v_guild_name || ' » propose de relier « ' || v_entity_name || ' » à sa communauté.'
           ELSE '« ' || v_entity_name || ' » est maintenant reliée à « ' || v_guild_name || ' ».' END);
  ELSE
    PERFORM notify_entity_admins('GUILD', p_guild_id,
      CASE WHEN v_status = 'pending' THEN 'GUILD_LINK_REQUESTED' ELSE 'GUILD_LINK_VALIDATED' END,
      CASE WHEN v_status = 'pending' THEN 'Demande de lien' ELSE 'Lien validé' END,
      CASE WHEN v_status = 'pending' THEN '« ' || v_entity_name || ' » demande à être reliée à « ' || v_guild_name || ' ».'
           ELSE '« ' || v_entity_name || ' » est maintenant reliée à « ' || v_guild_name || ' ».' END);
  END IF;
  RETURN v_status;
END $$;

-- Décider d'un lien : pour un lien de quête, ses responsables tiennent le côté guilde.
CREATE OR REPLACE FUNCTION public.decide_guild_link(p_link_id uuid, p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_link guild_entity_links%ROWTYPE;
  v_guild_side boolean;
  v_entity_side boolean;
  v_allowed boolean;
BEGIN
  SELECT * INTO v_link FROM guild_entity_links WHERE id = p_link_id FOR UPDATE;
  v_guild_side := v_link.id IS NOT NULL AND (public.is_guild_admin(v_link.guild_id, auth.uid())
    OR (v_link.quest_id IS NOT NULL AND public.is_quest_admin(v_link.quest_id, auth.uid())));
  v_entity_side := v_link.id IS NOT NULL AND public.is_my_entity(v_link.entity_type, v_link.entity_id);
  IF auth.uid() IS NULL OR NOT (v_guild_side OR v_entity_side) THEN
    RAISE EXCEPTION 'Link not found' USING ERRCODE = '42501';
  END IF;

  v_allowed := CASE p_action
    WHEN 'accept' THEN v_link.status = 'pending'
      AND CASE v_link.requested_by WHEN 'guild' THEN v_entity_side ELSE v_guild_side END
    WHEN 'suspend' THEN v_guild_side AND v_link.status = 'validated'
    WHEN 'resume' THEN v_guild_side AND v_link.status = 'suspended'
    -- Une entité suspendue ne peut pas effacer son lien pour en redemander un neuf.
    WHEN 'remove' THEN NOT v_link.from_pack AND (v_guild_side OR v_link.status <> 'suspended')
    ELSE false
  END;
  IF NOT v_allowed THEN RAISE EXCEPTION 'This action is not allowed on this link' USING ERRCODE = '42501'; END IF;

  IF p_action = 'remove' THEN
    DELETE FROM guild_entity_links WHERE id = p_link_id;
    RETURN;
  END IF;
  UPDATE guild_entity_links SET status = CASE WHEN p_action = 'suspend' THEN 'suspended' ELSE 'validated' END WHERE id = p_link_id;

  IF p_action = 'accept' THEN
    IF v_link.requested_by = 'guild' THEN
      PERFORM notify_entity_admins('GUILD', v_link.guild_id, 'GUILD_LINK_VALIDATED', 'Lien validé', 'Votre demande de lien a été acceptée.');
    ELSE
      PERFORM notify_entity_admins(v_link.entity_type, v_link.entity_id, 'GUILD_LINK_VALIDATED', 'Lien validé', 'Votre demande de lien a été acceptée.');
    END IF;
  END IF;
END $$;

-- Fiches à compléter : seul un lien de guilde donne voix aux admins de la guilde.
CREATE OR REPLACE FUNCTION public.can_decide_suggestion(p_guild_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND coalesce(public.is_my_entity(p_entity_type, p_entity_id) OR public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM guilds g WHERE p_entity_type = 'GUILD' AND g.id = p_entity_id AND g.auto_created_by_agent_id IS NOT NULL
               AND g.claimed_at IS NULL AND public.can_manage_agent(g.auto_created_by_agent_id, auth.uid()))
    OR (public.is_guild_admin(p_guild_id, auth.uid()) AND EXISTS (
        SELECT 1 FROM guild_entity_links l WHERE l.guild_id = p_guild_id AND l.entity_type = p_entity_type AND l.entity_id = p_entity_id
          AND l.quest_id IS NULL AND l.status = 'validated' AND (l.ends_at IS NULL OR l.ends_at > now()))), false)
$$;

CREATE OR REPLACE FUNCTION public.suggest_entity_details(
  p_guild_id uuid, p_entity_type text, p_entity_id uuid, p_territory_id uuid DEFAULT NULL, p_kind text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_territory uuid := p_territory_id; v_kind text := p_kind; m record; v_known boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;
  IF public.entity_kind(p_entity_type, p_entity_id) IS NULL
     OR (v_territory IS NOT NULL AND NOT EXISTS (SELECT 1 FROM territories WHERE id = v_territory AND NOT coalesce(is_deleted, false)))
     OR (v_kind IS NOT NULL AND (org_type_of_kind(v_kind) IS NULL OR v_kind = 'autre')) THEN
    RAISE EXCEPTION 'Entity not found' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO m FROM public.entity_missing(p_entity_type, p_entity_id);
  IF NOT m.territory THEN v_territory := NULL; END IF;
  IF NOT m.kind THEN v_kind := NULL; END IF;
  IF v_territory IS NULL AND v_kind IS NULL THEN RETURN 'known'; END IF;
  IF public.is_my_entity(p_entity_type, p_entity_id) THEN
    PERFORM public.fill_entity(p_entity_type, p_entity_id, v_territory, v_kind);
    RETURN 'saved';
  END IF;
  v_known := EXISTS (SELECT 1 FROM entity_suggestions WHERE entity_type = p_entity_type AND entity_id = p_entity_id AND user_id = v_uid AND status = 'pending');
  INSERT INTO entity_suggestions (guild_id, entity_type, entity_id, user_id, territory_id, org_kind)
  VALUES (p_guild_id, p_entity_type, p_entity_id, v_uid, v_territory, v_kind)
  ON CONFLICT (entity_type, entity_id, user_id) WHERE status = 'pending' DO UPDATE SET
    territory_id = EXCLUDED.territory_id, org_kind = EXCLUDED.org_kind, guild_id = EXCLUDED.guild_id;
  IF v_known THEN RETURN 'pending'; END IF; -- déjà prévenus
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT x.user_id, 'ENTITY_DETAILS_SUGGESTED', 'Fiche à compléter', 'Une personne propose de compléter la fiche « ' || coalesce(
      (SELECT name FROM guilds WHERE p_entity_type = 'GUILD' AND id = p_entity_id), (SELECT name FROM companies WHERE p_entity_type = 'COMPANY' AND id = p_entity_id), '?') || ' ».',
    'GUILD', p_guild_id::text, '/rejoindre/' || p_guild_id
  FROM (
    SELECT gm.user_id FROM guild_members gm WHERE gm.role = 'ADMIN' AND ((p_entity_type = 'GUILD' AND gm.guild_id = p_entity_id)
      OR (gm.guild_id = p_guild_id AND EXISTS (SELECT 1 FROM guild_entity_links l WHERE l.guild_id = p_guild_id AND l.entity_type = p_entity_type
          AND l.entity_id = p_entity_id AND l.quest_id IS NULL AND l.status = 'validated' AND (l.ends_at IS NULL OR l.ends_at > now()))))
    UNION
    SELECT cm.user_id FROM company_members cm WHERE p_entity_type = 'COMPANY' AND cm.company_id = p_entity_id AND upper(cm.role) IN ('ADMIN', 'OWNER')
  ) x WHERE x.user_id <> v_uid;
  RETURN 'pending';
END $$;

-- ---------------------------------------------------------------------------
-- 8. Droits
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.quest_register_level(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.quest_member_level(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_read_quest_task(uuid, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_quest_register_entry(uuid, uuid, text, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.take_quest_task(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.log_task_hours(uuid, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_quest_link(uuid, text, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quests_class_and_closure() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_quest_participant() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.quest_register_level(uuid, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.quest_member_level(uuid, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_read_quest_task(uuid, text, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.quest_accepts_writes(uuid, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_quest_register_entry(uuid, uuid, text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.take_quest_task(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_task_hours(uuid, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_quest_link(uuid, text, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_quest_access(uuid) TO anon, authenticated;
