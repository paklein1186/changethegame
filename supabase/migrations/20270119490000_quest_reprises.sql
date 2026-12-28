-- Reprendre une quête ailleurs, lot 1 (décisions de PA, 2026-12-28).
--
-- Toute quête publique est reprenable, sauf refus d'un de ses responsables. On reprend la démarche, jamais les
-- personnes, l'argent ni l'historique ; la reprise est une quête indépendante qui garde un lien vers l'originale.
--
--   1. quests.reprise_open (vrai par défaut), réglé par les responsables (set_quest_reprise_open). Fermer n'annule pas
--      les reprises déjà faites.
--   2. quest_reprises : une ligne par quête née d'une reprise (l'originale, ce qui change). Aucun compte ne lit la table :
--      quest_lineage ne montre l'originale qu'à qui peut la voir, et ne compte que les reprises publiques.
--   3. quest_reprise_form : ce qu'on peut choisir de garder. quest_reprise_snapshot : le contenu choisi, relu par la base
--      (jamais une tâche interne, une personne, une date, une récompense, un budget, un lien) ; adresses e-mail et numéros
--      de téléphone retirés des textes. L'image et le site ne suivent pas : leurs droits sont inconnus.
--   4. reprise_quest : pour soi, une organisation ou une guilde qu'on administre, crée la quête en brouillon ; pour une
--      guilde dont on est seulement membre, passe par propose_guild_quest et la coordination décide. Le contenu choisi est
--      gardé dans la proposition : l'originale peut fermer ou changer entre-temps.
--   5. Cinq reprises par jour ; la limite de quêtes du plan s'applique ; aucune récompense de création.
-- Les ressources du projet d'origine deviennent des besoins : elles sont à trouver sur place.
--
-- Fonction reprise en entier : activate_guild_quest_proposal (20270119100000).
-- Retour en arrière : supabase/rollbacks/20270119490000_quest_reprises.sql. Test : supabase/tests/quest_reprises_rls.sql.

-- ─── 1. Réglage et filiation ─────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.quests ADD COLUMN IF NOT EXISTS reprise_open boolean NOT NULL DEFAULT true;
ALTER TABLE public.guild_quest_proposals ADD COLUMN IF NOT EXISTS reprise jsonb;

CREATE TABLE IF NOT EXISTS public.quest_reprises (
  quest_id uuid PRIMARY KEY REFERENCES public.quests(id) ON DELETE CASCADE,
  source_quest_id uuid REFERENCES public.quests(id) ON DELETE SET NULL,
  what_changes text NOT NULL CHECK (length(btrim(what_changes)) BETWEEN 1 AND 1000),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (source_quest_id IS DISTINCT FROM quest_id)
);
CREATE INDEX IF NOT EXISTS quest_reprises_source_idx ON public.quest_reprises (source_quest_id);
CREATE INDEX IF NOT EXISTS quest_reprises_author_idx ON public.quest_reprises (created_by, created_at DESC);
ALTER TABLE public.quest_reprises ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quest_reprises FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.quest_reprises TO service_role;
COMMENT ON TABLE public.quest_reprises IS
  'Quêtes nées de la reprise d''une autre. Écrite seulement par reprise_quest et activate_guild_quest_proposal, lue seulement par quest_lineage.';

CREATE OR REPLACE FUNCTION public.set_quest_reprise_open(p_quest_id uuid, p_open boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_open IS NULL THEN RAISE EXCEPTION 'Choix attendu' USING ERRCODE = '22023'; END IF;
  IF NOT coalesce(public.is_quest_admin(p_quest_id, auth.uid()) OR public.is_platform_superadmin(auth.uid()), false) THEN
    RAISE EXCEPTION 'Seuls les responsables de la quête règlent sa reprise' USING ERRCODE = '42501';
  END IF;
  UPDATE quests SET reprise_open = p_open WHERE id = p_quest_id;
END $$;

-- Publique (accès effectif, après classe et guilde), publiée, et pas refusée par ses responsables.
CREATE OR REPLACE FUNCTION public.quest_is_reprisable(p_quest_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM quests q WHERE q.id = p_quest_id AND q.reprise_open
                   AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false))
     AND coalesce(public.quest_effective_access(p_quest_id)->>'mode', '') = 'public'
$$;

-- ─── 2. Ce qui est copié ─────────────────────────────────────────────────────────────────────────────────────────
-- Retire adresses e-mail et numéros de téléphone (français, ou internationaux avec +).
CREATE OR REPLACE FUNCTION public.quest_reprise_clean(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT nullif(btrim(regexp_replace(regexp_replace(coalesce(p, ''),
    '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}', '', 'g'),
    '(\+[0-9]{1,3}[ .-]?(\(0\)[ .-]?)?[0-9]([ .-]?[0-9]{2,3}){3,4}|\m0[1-9]([ .-]?[0-9]{2}){4}\M)', '', 'g')), '')
$$;

CREATE OR REPLACE FUNCTION public.quest_reprise_form(p_quest_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  IF NOT public.quest_is_reprisable(p_quest_id) THEN
    RAISE EXCEPTION 'quest_reprise.not_open' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'title', (SELECT title FROM quests WHERE id = p_quest_id),
    'tasks', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title) ORDER BY s.order_index, s.created_at), '[]'::jsonb)
              FROM quest_subtasks s WHERE s.quest_id = p_quest_id AND s.visibility IS DISTINCT FROM 'interne'),
    'needs', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title) ORDER BY n.created_at), '[]'::jsonb)
              FROM quest_needs n WHERE n.quest_id = p_quest_id),
    'resources', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title) ORDER BY r.created_at), '[]'::jsonb)
                  FROM quest_resources r WHERE r.quest_id = p_quest_id AND r.offered_by IS NULL),
    'has_cadre', EXISTS (SELECT 1 FROM quest_cadres c WHERE c.quest_id = p_quest_id));
END $$;

-- Le contenu choisi, tel qu'il sera écrit. Les identifiants reçus ne font que choisir : la base relit les lignes et
-- applique les mêmes exclusions que le formulaire.
CREATE OR REPLACE FUNCTION public.quest_reprise_snapshot(p_quest_id uuid, p_tasks uuid[], p_needs uuid[], p_resources uuid[], p_cadre boolean)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'source', q.id,
    'source_title', q.title,
    'description', public.quest_reprise_clean(q.description),
    'nature', q.quest_nature,
    'topics', (SELECT coalesce(jsonb_agg(qt.topic_id), '[]'::jsonb) FROM quest_topics qt WHERE qt.quest_id = q.id),
    'tasks', (SELECT coalesce(jsonb_agg(jsonb_build_object('title', coalesce(public.quest_reprise_clean(s.title), '–'),
                'description', public.quest_reprise_clean(s.description), 'minutes', s.estimated_minutes, 'visibility', s.visibility)
                ORDER BY s.order_index, s.created_at), '[]'::jsonb)
              FROM quest_subtasks s WHERE s.quest_id = q.id AND s.id = ANY (coalesce(p_tasks, '{}'))
                AND s.visibility IS DISTINCT FROM 'interne'),
    'needs', (SELECT coalesce(jsonb_agg(x.need ORDER BY x.rank, x.created_at), '[]'::jsonb) FROM (
        SELECT 1 AS rank, n.created_at, jsonb_build_object('title', coalesce(public.quest_reprise_clean(n.title), '–'),
          'description', public.quest_reprise_clean(n.description), 'category', n.category, 'is_public', n.is_public) AS need
        FROM quest_needs n WHERE n.quest_id = q.id AND n.id = ANY (coalesce(p_needs, '{}'))
        UNION ALL
        SELECT 2, r.created_at, jsonb_build_object('title', coalesce(public.quest_reprise_clean(r.title), '–'),
          'description', public.quest_reprise_clean(r.description),
          'category', CASE r.kind WHEN 'lieu' THEN 'PLACE' WHEN 'materiel' THEN 'TOOLS' WHEN 'savoir_faire' THEN 'SKILLS'
            WHEN 'competence' THEN 'SKILLS' WHEN 'financement' THEN 'FUNDING' WHEN 'reseau' THEN 'PARTNERSHIPS'
            WHEN 'temps' THEN 'VOLUNTEER' ELSE 'GENERAL' END, 'is_public', false)
        FROM quest_resources r WHERE r.quest_id = q.id AND r.offered_by IS NULL AND r.id = ANY (coalesce(p_resources, '{}'))) x),
    -- Sans les personnes pressenties ni l'enveloppe.
    'cadre', CASE WHEN p_cadre THEN (SELECT jsonb_build_object('intention', coalesce(public.quest_reprise_clean(c.intention), ''),
                'modalites', (SELECT coalesce(jsonb_object_agg(m.key, public.quest_reprise_clean(m.value)), '{}'::jsonb)
                              FROM jsonb_each_text(c.modalites) m WHERE m.key <> 'enveloppe')) FROM quest_cadres c WHERE c.quest_id = q.id ORDER BY c.version DESC LIMIT 1) END)
  FROM quests q WHERE q.id = p_quest_id
$$;

-- Écrit le contenu choisi dans une quête qui vient d'être créée au nom de p_by, avec sa filiation.
CREATE OR REPLACE FUNCTION public.quest_reprise_apply(p_quest_id uuid, p_snapshot jsonb, p_by uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_territory uuid := (p_snapshot->>'territory')::uuid;
BEGIN
  UPDATE quests SET description = p_snapshot->>'description', quest_nature = p_snapshot->>'nature' WHERE id = p_quest_id;
  INSERT INTO quest_topics (quest_id, topic_id)
    SELECT p_quest_id, t.id FROM jsonb_array_elements_text(p_snapshot->'topics') x JOIN topics t ON t.id = x::uuid;
  IF EXISTS (SELECT 1 FROM territories WHERE id = v_territory AND NOT coalesce(is_deleted, false)) THEN
    INSERT INTO quest_territories (quest_id, territory_id) VALUES (p_quest_id, v_territory);
  END IF;
  -- À faire, sans personne, date, preuve ni récompense.
  INSERT INTO quest_subtasks (quest_id, title, description, order_index, status, estimated_minutes, visibility, ctg_reward)
    SELECT p_quest_id, x.v->>'title', x.v->>'description', x.n::int - 1, 'TODO', (x.v->>'minutes')::int, x.v->>'visibility', 0
    FROM jsonb_array_elements(p_snapshot->'tasks') WITH ORDINALITY x(v, n);
  INSERT INTO quest_needs (quest_id, title, description, category, status, is_public, created_by_user_id)
    SELECT p_quest_id, v->>'title', v->>'description', v->>'category', 'OPEN', coalesce((v->>'is_public')::boolean, false), p_by
    FROM jsonb_array_elements(p_snapshot->'needs') v;
  IF jsonb_typeof(p_snapshot->'cadre') = 'object' AND length(btrim(p_snapshot->'cadre'->>'intention')) > 0 THEN
    INSERT INTO quest_cadres (quest_id, version, intention, modalites, published_by, source)
    VALUES (p_quest_id, 1, p_snapshot->'cadre'->>'intention', coalesce(p_snapshot->'cadre'->'modalites', '{}'::jsonb), p_by, 'ctg');
  END IF;
  INSERT INTO quest_reprises (quest_id, source_quest_id, what_changes, created_by)
  VALUES (p_quest_id, (SELECT id FROM quests WHERE id = (p_snapshot->>'source')::uuid), p_snapshot->>'what_changes', p_by);
  -- Copier ne rapporte rien : la clé du gain « quête créée » est déjà prise, à zéro (pay_xp_reward ne paie qu'une fois).
  INSERT INTO xp_reward_claims (claim_key, kind, entity_id, user_id, actor_id, reward_type, xp, credits)
  VALUES (format('QUEST_CREATED:%s:%s', p_quest_id, p_by), 'quest_created', p_quest_id, p_by, p_by, 'QUEST_CREATED', 0, 0)
  ON CONFLICT (claim_key) DO NOTHING;
END $$;

-- ─── 3. Reprendre ────────────────────────────────────────────────────────────────────────────────────────────────
-- Rend {quest_id} (brouillon créé) ou {proposal_id} (la coordination de la guilde décide).
CREATE OR REPLACE FUNCTION public.reprise_quest(
  p_source_id uuid, p_title text, p_territory_id uuid, p_what_changes text,
  p_carrier_type text DEFAULT NULL, p_carrier_id uuid DEFAULT NULL,
  p_task_ids uuid[] DEFAULT '{}', p_need_ids uuid[] DEFAULT '{}', p_resource_ids uuid[] DEFAULT '{}', p_cadre boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''));
  v_what text := btrim(coalesce(p_what_changes, ''));
  v_type text := upper(coalesce(p_carrier_type, 'USER'));
  v_snapshot jsonb;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  IF NOT public.quest_is_reprisable(p_source_id) THEN RAISE EXCEPTION 'quest_reprise.not_open' USING ERRCODE = '42501'; END IF;
  IF char_length(v_title) NOT BETWEEN 3 AND 200 THEN RAISE EXCEPTION 'quest_reprise.title' USING ERRCODE = '22023'; END IF;
  IF char_length(v_what) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'quest_reprise.what_changes' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM territories WHERE id = p_territory_id AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'quest_reprise.territory' USING ERRCODE = '22023';
  END IF;
  IF v_type NOT IN ('USER', 'GUILD', 'COMPANY') OR (v_type <> 'USER' AND p_carrier_id IS NULL) THEN
    RAISE EXCEPTION 'quest_reprise.carrier' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('quest_reprise:' || v_uid::text, 0));
  IF (SELECT count(*) FROM quest_reprises WHERE created_by = v_uid AND created_at > now() - interval '1 day')
     + (SELECT count(*) FROM guild_quest_proposals WHERE proposed_by = v_uid AND reprise IS NOT NULL AND status = 'pending'
          AND created_at > now() - interval '1 day') >= 5 THEN
    RAISE EXCEPTION 'quest_reprise.daily_limit' USING ERRCODE = '54000';
  END IF;

  v_snapshot := public.quest_reprise_snapshot(p_source_id, p_task_ids, p_need_ids, p_resource_ids, coalesce(p_cadre, false))
    || jsonb_build_object('territory', p_territory_id, 'what_changes', v_what);

  -- Une quête naît dans une guilde par l'activation de sa coordination (processus du 8/12) : un membre propose.
  IF v_type = 'GUILD' AND NOT public.is_guild_admin(p_carrier_id, v_uid) THEN
    v_id := public.propose_guild_quest(p_carrier_id, v_title, left(v_snapshot->>'description', 5000), v_what);
    UPDATE guild_quest_proposals SET reprise = v_snapshot WHERE id = v_id;
    RETURN jsonb_build_object('proposal_id', v_id);
  END IF;
  IF v_type = 'GUILD' AND NOT EXISTS (SELECT 1 FROM guilds WHERE id = p_carrier_id AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'quest_reprise.carrier' USING ERRCODE = '22023';
  END IF;
  IF v_type = 'COMPANY' AND NOT (public.is_company_admin(p_carrier_id, v_uid)
       AND EXISTS (SELECT 1 FROM companies WHERE id = p_carrier_id AND NOT coalesce(is_deleted, false))) THEN
    RAISE EXCEPTION 'quest_reprise.carrier' USING ERRCODE = '42501';
  END IF;

  -- L'hôte principal est posé par la base (sync_quest_primary_host).
  INSERT INTO quests (title, status, is_draft, monetization_type, reward_xp, is_featured, created_by_user_id, guild_id, company_id,
                      payout_user_id, price_currency)
  VALUES (v_title, 'DRAFT', true, 'FREE', 100, false, v_uid, CASE WHEN v_type = 'GUILD' THEN p_carrier_id END,
          CASE WHEN v_type = 'COMPANY' THEN p_carrier_id END, v_uid, 'EUR')
  RETURNING id INTO v_id;
  -- Le déclencheur de limite ne voit que les écritures directes d'un compte.
  PERFORM public.plan_limit_admit('quest', v_id);
  INSERT INTO quest_participants (quest_id, user_id, role, status, access_level) VALUES (v_id, v_uid, 'OWNER', 'ACTIVE', 'lead');
  PERFORM public.quest_reprise_apply(v_id, v_snapshot, v_uid);
  RETURN jsonb_build_object('quest_id', v_id);
END $$;

CREATE OR REPLACE FUNCTION public.activate_guild_quest_proposal(p_proposal_id uuid, p_decided_by uuid, p_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p guild_quest_proposals%ROWTYPE;
  v_quest uuid;
BEGIN
  SELECT * INTO p FROM guild_quest_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Proposition introuvable' USING ERRCODE = 'P0002'; END IF;
  IF p.status <> 'pending' THEN RAISE EXCEPTION 'Cette proposition a déjà été traitée' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM guilds WHERE id = p.guild_id AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'Guilde introuvable' USING ERRCODE = 'P0002';
  END IF;

  -- Les mêmes écritures qu'une création à la main (QuestCreate), au nom de la personne qui a proposé.
  INSERT INTO quests (title, description, status, monetization_type, reward_xp, is_featured, created_by_user_id,
                      guild_id, is_draft, payout_user_id, price_currency)
  VALUES (p.title, p.description, 'OPEN', 'FREE', 100, false, p.proposed_by, p.guild_id, false, p.proposed_by, 'EUR')
  RETURNING id INTO v_quest;
  INSERT INTO quest_hosts (quest_id, entity_type, entity_id, role, created_by_user_id)
  VALUES (v_quest, 'GUILD', p.guild_id, 'PRIMARY', p_decided_by);
  INSERT INTO quest_affiliations (quest_id, entity_type, entity_id, created_by_user_id)
  VALUES (v_quest, 'GUILD', p.guild_id, p_decided_by);
  INSERT INTO quest_participants (quest_id, user_id, role, status, access_level)
  VALUES (v_quest, p.proposed_by, 'OWNER', 'ACTIVE', 'lead');
  -- Reprise d'une autre quête : le contenu choisi au moment de la proposition.
  IF p.reprise IS NOT NULL THEN PERFORM public.quest_reprise_apply(v_quest, p.reprise, p.proposed_by); END IF;

  UPDATE guild_quest_proposals
    SET status = 'accepted', decided_by = p_decided_by, decided_at = now(),
        decision_note = nullif(btrim(coalesce(p_note, '')), ''), quest_id = v_quest
    WHERE id = p.id;
  RETURN v_quest;
END $$;

-- ─── 4. Filiation affichée ───────────────────────────────────────────────────────────────────────────────────────
-- NULL si la personne ne voit pas la quête. source : NULL quand l'originale n'existe plus ou n'est pas visible pour elle.
-- count et reprises : reprises publiques et publiées seulement, le même nombre pour tout le monde, responsables compris.
CREATE OR REPLACE FUNCTION public.quest_lineage(p_quest_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  r quest_reprises%ROWTYPE;
  v_source jsonb;
  v_list jsonb;
  v_count int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM quests WHERE id = p_quest_id AND NOT coalesce(is_deleted, false)
                   AND (NOT coalesce(is_draft, false) OR public.is_quest_admin(p_quest_id, v_uid)))
     OR NOT public.can_view_quest(p_quest_id) THEN
    RETURN NULL;
  END IF;
  SELECT * INTO r FROM quest_reprises WHERE quest_id = p_quest_id;
  IF r.source_quest_id IS NOT NULL AND public.can_view_quest(r.source_quest_id) THEN
    SELECT jsonb_build_object('id', q.id, 'title', q.title) INTO v_source FROM quests q
    WHERE q.id = r.source_quest_id AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false);
  END IF;
  WITH shown AS (
    SELECT q.id, q.title, x.what_changes, x.created_at,
           (SELECT jsonb_build_object('id', t.id, 'name', t.name, 'name_i18n', t.name_i18n) FROM quest_territories qt
              JOIN territories t ON t.id = qt.territory_id AND NOT coalesce(t.is_deleted, false)
             WHERE qt.quest_id = q.id ORDER BY t.name LIMIT 1) AS territory
    FROM quest_reprises x JOIN quests q ON q.id = x.quest_id
    WHERE x.source_quest_id = p_quest_id AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)
      AND public.quest_effective_access(q.id)->>'mode' = 'public')
  SELECT (SELECT count(*) FROM shown),
         (SELECT coalesce(jsonb_agg(to_jsonb(s) - 'created_at' ORDER BY s.created_at DESC), '[]'::jsonb)
          FROM (SELECT * FROM shown ORDER BY created_at DESC LIMIT 20) s)
  INTO v_count, v_list;
  RETURN jsonb_build_object('can_reprise', public.quest_is_reprisable(p_quest_id), 'is_reprise', r.quest_id IS NOT NULL,
    'what_changes', r.what_changes, 'source', v_source, 'count', v_count, 'reprises', v_list);
END $$;

-- ─── 5. Droits d'exécution ───────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.set_quest_reprise_open(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quest_reprise_form(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reprise_quest(uuid, text, uuid, text, text, uuid, uuid[], uuid[], uuid[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_quest_reprise_open(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quest_reprise_form(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reprise_quest(uuid, text, uuid, text, text, uuid, uuid[], uuid[], uuid[], boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.quest_lineage(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.quest_lineage(uuid) TO anon, authenticated;
-- Internes : appelées seulement par les fonctions ci-dessus.
REVOKE ALL ON FUNCTION public.quest_is_reprisable(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quest_reprise_clean(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quest_reprise_snapshot(uuid, uuid[], uuid[], uuid[], boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quest_reprise_apply(uuid, jsonb, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.activate_guild_quest_proposal(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_guild_quest_proposal(uuid, uuid, text) TO service_role;

NOTIFY pgrst, 'reload schema';
