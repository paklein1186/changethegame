-- Transformer une organisation en guilde (admin de la plateforme, PA 2026-12-14). Des réseaux, des lieux et des
-- collectifs ont une fiche d'organisation (companies) alors qu'ils devraient être des guildes : fiches créées par
-- l'assistant ou par un import avant la règle « lieux et collectifs → guildes ».
-- Retour en arrière : supabase/rollbacks/20270118120000_company_to_guild.sql (retire les fonctions ; les
-- transformations déjà faites restent faites, leur trace est dans company_guild_conversions).
--
--   admin_company_to_guild_preview(_company)       ce qui bougerait, ce qui resterait, ce qui bloque (lecture seule).
--   admin_company_to_guild(_company, _kind)        crée la guilde (réseau, lieu, collectif ou guilde), y copie les
--                                                   champs qui ont un équivalent, les territoires, les thèmes et les
--                                                   membres (responsables → admins), re-pointe les liens, quêtes,
--                                                   services, formations, méthodologies…, puis marque l'organisation
--                                                   supprimée avec converted_to_guild_id. Refuse tout s'il y a de
--                                                   l'argent ou un engagement (company_to_guild_blockers).
--   company_converted_to_guild(_id)                la guilde qu'est devenue une organisation : sa page y mène.
--
-- Une organisation sans propriétaire ni admin (fiche d'acteur awaiting_claim) devient une guilde à revendiquer
-- (PA, 2026-12-14) : sans créateur (created_by_user_id vide, personne n'a le niveau 5 ni de ligne
-- user_guild_memberships, pas même l'admin qui transforme), claim_origin_company_id pour repère d'origine,
-- claimed_at vide. claim_auto_guild l'accepte comme une fiche importée, les admins de la plateforme décident
-- (decide_guild_claim, inchangée : elle donne la fiche et le titre de créateur à la personne acceptée).
--
-- Comme admin_merge_companies (20270117210000) : les types d'entité s'écrivent 'COMPANY' ou 'company' selon les
-- tables, on compare upper(type) = 'COMPANY' et on écrit 'GUILD' ou 'guild' dans la même casse.

ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS converted_to_guild_id uuid NULL REFERENCES public.guilds(id);
COMMENT ON COLUMN public.companies.converted_to_guild_id IS
  'Organisation transformée en cette guilde par admin_company_to_guild : la page redirige vers la guilde.';
CREATE INDEX IF NOT EXISTS companies_converted_to_guild_idx ON public.companies (converted_to_guild_id)
  WHERE converted_to_guild_id IS NOT NULL;

-- Une guilde issue d'une organisation sans responsable n'a pas de créateur tant que personne ne l'a revendiquée.
-- Les écritures du navigateur restent refusées sans créateur (règle d'insertion auth.uid() = created_by_user_id).
ALTER TABLE public.guilds ALTER COLUMN created_by_user_id DROP NOT NULL;
ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS claim_origin_company_id uuid NULL REFERENCES public.companies(id);
COMMENT ON COLUMN public.guilds.claim_origin_company_id IS
  'Guilde issue d''une organisation sans responsable (admin_company_to_guild) : à revendiquer tant que claimed_at est vide.';

-- Trace, pour la plateforme seulement : les membres tels qu'ils étaient (pour défaire à la main) et les comptes.
CREATE TABLE IF NOT EXISTS public.company_guild_conversions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  guild_id uuid NOT NULL REFERENCES public.guilds(id),
  company_name text,
  guild_kind text,
  converted_by uuid,
  members jsonb NOT NULL DEFAULT '[]'::jsonb,
  counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  converted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.company_guild_conversions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_guild_conversions FROM anon, authenticated;
GRANT SELECT ON public.company_guild_conversions TO authenticated;
GRANT ALL ON public.company_guild_conversions TO service_role;
DROP POLICY IF EXISTS "Platform admins read company conversions" ON public.company_guild_conversions;
CREATE POLICY "Platform admins read company conversions" ON public.company_guild_conversions FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin'));

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Nombre de lignes d'une table qui désignent l'organisation (NULL si la table ou une colonne n'existe pas).
--    _cond : condition de plus, écrite ici seulement (jamais reçue du navigateur).
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.company_ref_count(_table text, _id_col text, _type_col text, _id uuid, _cond text DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE
  v_rel regclass := to_regclass('public.' || quote_ident(_table));
  v_idtype text;
  n bigint;
BEGIN
  IF v_rel IS NULL THEN RETURN NULL; END IF;
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_idtype FROM pg_attribute a
  WHERE a.attrelid = v_rel AND a.attname = _id_col AND a.attnum > 0 AND NOT a.attisdropped;
  IF v_idtype IS NULL THEN RETURN NULL; END IF;
  IF _type_col IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_attribute a
      WHERE a.attrelid = v_rel AND a.attname = _type_col AND a.attnum > 0 AND NOT a.attisdropped) THEN
    RETURN NULL;
  END IF;
  EXECUTE format('SELECT count(*) FROM public.%I t WHERE t.%I = $1::text::%s%s%s', _table, _id_col, v_idtype,
    CASE WHEN _type_col IS NULL THEN '' ELSE format(' AND upper(t.%I::text) = ''COMPANY''', _type_col) END,
    CASE WHEN _cond IS NULL THEN '' ELSE ' AND (' || _cond || ')' END)
    INTO n USING _id;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.company_ref_count(text, text, text, uuid, text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Ce qui empêche la transformation : argent et sièges (la liste de company_money_ref, toutes les tables et pas
--    seulement la première), engagements (sièges de collège, désignation à la coopérative, structure porteuse d'une
--    guilde, qu'une guilde ne peut pas être) et revendication en attente (à décider d'abord). Un code par cause.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.company_to_guild_blockers(_id uuid)
RETURNS text[] LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE
  v text[] := '{}'::text[];
  v_key text;
  v_money text;
  n bigint;
  r record;
BEGIN
  FOR v_key IN
    SELECT j.key FROM companies c, jsonb_each_text(to_jsonb(c)) j
    WHERE c.id = _id AND j.key LIKE '%balance%'
      AND CASE WHEN j.value ~ '^-?[0-9]+(\.[0-9]+)?$' THEN j.value::numeric <> 0 ELSE false END
    ORDER BY j.key
  LOOP
    v := v || ('companies.' || v_key);
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
    ('bookings', 'company_id', NULL, NULL, 'bookings.company_id'),
    ('coin_transactions', 'related_entity_id', 'related_entity_type', NULL, 'coin_transactions'),
    ('credit_transactions', 'related_entity_id', 'related_entity_type', NULL, 'credit_transactions'),
    ('ctg_transactions', 'related_entity_id', 'related_entity_type', NULL, 'ctg_transactions'),
    ('unit_credit_transactions', 'unit_id', 'unit_type', NULL, 'unit_credit_transactions'),
    ('guild_membership_codes', 'payer_entity_id', 'payer_entity_type', NULL, 'guild_membership_codes.payer'),
    ('guild_membership_codes', 'occupant_entity_id', 'occupant_entity_type', NULL, 'guild_membership_codes.occupant'),
    ('guild_seat_orders', 'payer_entity_id', 'payer_entity_type', NULL, 'guild_seat_orders'),
    ('guild_affiliations', 'entity_id', 'entity_type', NULL, 'guild_affiliations'),
    ('guild_affiliation_events', 'entity_id', 'entity_type', NULL, 'guild_affiliation_events'),
    ('guild_seat_events', 'entity_id', 'entity_type', NULL, 'guild_seat_events'),
    ('shareholdings', 'company_id', NULL, NULL, 'shareholdings'),
    ('revenue_share_records', 'beneficiary_id', 'beneficiary_type', NULL, 'revenue_share_records'),
    ('gratitude_donations', 'company_id', NULL, NULL, 'gratitude_donations'),
    ('agent_billing_profiles', 'payer_id', 'payer_type', NULL, 'agent_billing_profiles'),
    ('agent_usage_records', 'payer_id', 'payer_type', NULL, 'agent_usage_records.payer'),
    ('agent_usage_records', 'creator_id', 'creator_type', NULL, 'agent_usage_records.creator'),
    ('college_seats', 'holder_company_id', NULL, 'ended_at IS NULL', 'college_seats'),
    ('cooperative_designations', 'company_id', NULL, NULL, 'cooperative_designations'),
    ('guild_entity_links', 'entity_id', 'entity_type', 'link_type = ''holder''', 'guild_entity_links.holder'),
    ('company_claim_requests', 'company_id', NULL, 'status = ''pending''', 'company_claim_requests.pending')
  ) AS t(tbl, id_col, type_col, cond, code) LOOP
    n := public.company_ref_count(r.tbl, r.id_col, r.type_col, _id, r.cond);
    IF coalesce(n, 0) > 0 AND NOT r.code = ANY(v) THEN v := v || r.code; END IF;
  END LOOP;

  -- Une table ajoutée plus tard à la liste de la fusion compte aussi.
  v_money := public.company_money_ref(_id);
  IF v_money IS NOT NULL AND NOT EXISTS (SELECT 1 FROM unnest(v) x WHERE x = v_money OR x LIKE split_part(v_money, '.', 1) || '%') THEN
    v := v || v_money;
  END IF;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.company_to_guild_blockers(uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Les références (type, id) qui passent telles quelles de l'organisation à la guilde : table, colonne de l'id,
--    colonne du type, dédoublonnage (NULL = aucun ; '{}' = une ligne par entité ; '{a}' = la ligne de
--    l'organisation part si la guilde en a déjà une au même a).
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.company_to_guild_ref_plan()
RETURNS TABLE (tbl text, id_col text, type_col text, dedupe text[]) LANGUAGE sql IMMUTABLE AS $$
  VALUES
    ('agent_external_refs'::text, 'entity_id'::text, 'entity_type'::text, NULL::text[]),
    ('agents', 'owner_id', 'owner_type', NULL),
    ('assistant_sessions', 'context_id', 'context_type', NULL),
    ('attachments', 'target_id', 'target_type', NULL),
    ('capabilities', 'owner_id', 'owner_type', NULL),
    ('capability_runs', 'owner_id', 'owner_type', '{}'),
    ('capability_sector_notes', 'owner_id', 'owner_type', '{topic_id}'),
    ('comments', 'target_id', 'target_type', NULL),
    ('content_translations', 'entity_id', 'entity_type', '{field_name,language_code}'),
    ('decision_polls', 'entity_id', 'entity_type', NULL),
    ('discussion_rooms', 'scope_id', 'scope_type', NULL),
    ('entity_suggestions', 'entity_id', 'entity_type', NULL),
    ('feed_posts', 'posted_as_entity_id', 'posted_as_entity_type', NULL),
    ('feed_posts', 'context_id', 'context_type', NULL),
    ('follows', 'target_id', 'target_type', '{follower_id}'),
    ('guild_admin_entities', 'entity_id', 'entity_type', '{guild_id}'),
    ('guild_entity_links', 'entity_id', 'entity_type', NULL),
    ('integration_origins', 'entity_id', 'entity_type', NULL),
    ('methodology_entity_uses', 'entity_id', 'entity_type', '{methodology_id}'),
    ('natural_system_links', 'linked_id', 'linked_type', '{natural_system_id}'),
    ('opportunity_outcomes', 'helper_id', 'helper_type', NULL),
    ('partnerships', 'from_entity_id', 'from_entity_type', NULL),
    ('partnerships', 'to_entity_id', 'to_entity_type', NULL),
    ('pi_conversations', 'context_id', 'context_type', NULL),
    ('profile_masked_items', 'target_id', 'target_type', '{user_id}'),
    ('quest_affiliations', 'entity_id', 'entity_type', '{quest_id}'),
    ('quest_hosts', 'entity_id', 'entity_type', '{quest_id}'),
    ('quest_proposals', 'proposer_id', 'proposer_type', NULL),
    ('quest_updates', 'posted_as_entity_id', 'posted_as_entity_type', NULL),
    ('quests', 'owner_id', 'owner_type', NULL),
    ('reports', 'target_id', 'target_type', NULL),
    ('services', 'owner_id', 'owner_type', NULL),
    ('site_codes', 'owner_id', 'owner_type', NULL),
    ('topic_features', 'target_id', 'target_type', '{topic_id}'),
    ('unit_agents', 'unit_id', 'unit_type', '{agent_id}'),
    ('unit_availability', 'unit_id', 'unit_type', '{}'),
    ('unit_chat_threads', 'entity_id', 'entity_type', '{}'),
    ('user_work_items', 'entity_id', 'entity_type', '{user_id}'),
    ('websites', 'owner_id', 'owner_type', NULL)
$$;
REVOKE ALL ON FUNCTION public.company_to_guild_ref_plan() FROM PUBLIC, anon, authenticated;

-- Clé d'affichage : la table, ou table.colonne quand une table a deux colonnes dans le plan.
CREATE OR REPLACE FUNCTION public.company_to_guild_ref_key(_tbl text, _id_col text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN _tbl IN ('feed_posts', 'partnerships', 'quests') THEN _tbl || '.' || _id_col ELSE _tbl END
$$;
REVOKE ALL ON FUNCTION public.company_to_guild_ref_key(text, text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Faire passer les lignes d'une table de l'organisation à la guilde : l'id devient celui de la guilde, le type
--    'GUILD' dans la casse de la table. Rend {déplacées, retirées (doublons), laissées}, NULL si la table ou une
--    colonne manque. Une ligne qu'une contrainte, un déclencheur ou une valeur de type refuse reste sur
--    l'organisation (comptée « laissée ») : rien n'est effacé en cascade.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.company_to_guild_move_refs(
  _table text, _id_col text, _type_col text, _from uuid, _to uuid, _dedupe text[])
RETURNS integer[] LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_rel regclass := to_regclass('public.' || quote_ident(_table));
  v_idtype text;
  v_typetype text;
  v_match text;
  v_set text;
  v_eq text := '';
  v_col text;
  v_ok boolean := true;
  n integer;
  v_moved integer := 0;
  v_removed integer := 0;
  v_left integer := 0;
  r record;
BEGIN
  IF v_rel IS NULL THEN RETURN NULL; END IF;
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_idtype FROM pg_attribute a
  WHERE a.attrelid = v_rel AND a.attname = _id_col AND a.attnum > 0 AND NOT a.attisdropped;
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_typetype FROM pg_attribute a
  WHERE a.attrelid = v_rel AND a.attname = _type_col AND a.attnum > 0 AND NOT a.attisdropped;
  IF v_idtype IS NULL OR v_typetype IS NULL THEN RETURN NULL; END IF;

  v_match := format('t.%I = $1::text::%s AND upper(t.%I::text) = ''COMPANY''', _id_col, v_idtype, _type_col);
  v_set := format('%I = $2::text::%s, %I = (CASE t.%I::text WHEN ''company'' THEN ''guild'' WHEN ''Company'' THEN ''Guild'' ELSE ''GUILD'' END)::text::%s',
    _id_col, v_idtype, _type_col, _type_col, v_typetype);

  IF _dedupe IS NOT NULL THEN
    FOREACH v_col IN ARRAY _dedupe LOOP
      IF NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = v_rel AND a.attname = v_col AND a.attnum > 0 AND NOT a.attisdropped) THEN
        v_ok := false;
      END IF;
      v_eq := v_eq || format(' AND k.%I IS NOT DISTINCT FROM t.%I', v_col, v_col);
    END LOOP;
    IF v_ok THEN
      EXECUTE format('DELETE FROM public.%I t WHERE %s AND EXISTS (SELECT 1 FROM public.%I k WHERE k.%I = $2::text::%s AND upper(k.%I::text) = ''GUILD''%s)',
        _table, v_match, _table, _id_col, v_idtype, _type_col, v_eq) USING _from, _to;
      GET DIAGNOSTICS n = ROW_COUNT;
      v_removed := n;
    END IF;
  END IF;

  BEGIN
    EXECUTE format('UPDATE public.%I t SET %s WHERE %s', _table, v_set, v_match) USING _from, _to;
    GET DIAGNOSTICS n = ROW_COUNT;
    v_moved := n;
  EXCEPTION WHEN OTHERS THEN
    -- Une ligne au moins est refusée : une par une, la ligne refusée reste.
    FOR r IN EXECUTE format('SELECT t.ctid AS row_ref FROM public.%I t WHERE %s', _table, v_match) USING _from LOOP
      BEGIN
        EXECUTE format('UPDATE public.%I t SET %s WHERE t.ctid = $1', _table, v_set) USING r.row_ref, _to;
        v_moved := v_moved + 1;
      EXCEPTION WHEN OTHERS THEN
        v_left := v_left + 1;
      END;
    END LOOP;
  END;
  RETURN ARRAY[v_moved, v_removed, v_left];
END $$;
REVOKE ALL ON FUNCTION public.company_to_guild_move_refs(text, text, text, uuid, uuid, text[]) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Qui crée la guilde : la personne propriétaire, sinon le premier admin de l'organisation ; NULL si elle n'a
--    pas de responsable : la guilde reste alors sans créateur, à revendiquer.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.company_to_guild_creator(_id uuid)
RETURNS uuid LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT m.user_id FROM company_members m
  WHERE m.company_id = _id AND upper(m.role::text) IN ('OWNER', 'ADMIN')
  ORDER BY (upper(m.role::text) = 'OWNER') DESC, m.joined_at, m.user_id
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.company_to_guild_creator(uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 6. Inventaire : ce qui passerait à la guilde (moves), ce qui resterait sur l'organisation (stays) et les champs
--    remplis qui n'ont pas d'équivalent dans une guilde (unmapped_fields). Seuls les comptes non nuls sont rendus.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.company_to_guild_inventory(_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE
  c companies%ROWTYPE;
  v_moves jsonb := '{}'::jsonb;
  v_stays jsonb := '{}'::jsonb;
  v_fields text[] := '{}'::text[];
  v_key text;
  n bigint;
  r record;
BEGIN
  SELECT * INTO c FROM companies WHERE id = _id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  FOR r IN SELECT * FROM (VALUES
    ('company_members.admins', 'company_members', 'company_id', NULL, 'upper(role::text) IN (''OWNER'', ''ADMIN'')'),
    ('company_members.members', 'company_members', 'company_id', NULL, 'upper(role::text) NOT IN (''OWNER'', ''ADMIN'')'),
    ('company_territories', 'company_territories', 'company_id', NULL, NULL),
    ('company_topics', 'company_topics', 'company_id', NULL, NULL),
    ('company_service_visibility', 'company_service_visibility', 'company_id', NULL, NULL),
    ('company_applications.pending', 'company_applications', 'company_id', NULL, 'status::text = ''PENDING'''),
    ('quests.company_id', 'quests', 'company_id', NULL, 'guild_id IS NULL'),
    ('quests.co_hosted', 'quests', 'company_id', NULL, 'guild_id IS NOT NULL'),
    ('courses', 'courses', 'owner_company_id', NULL, 'owner_guild_id IS NULL'),
    ('methodologies', 'methodologies', 'publisher_company_id', NULL, NULL),
    ('integration_records', 'integration_records', 'company_id', NULL, 'guild_id IS NULL')
  ) AS t(k, tbl, id_col, type_col, cond) LOOP
    n := public.company_ref_count(r.tbl, r.id_col, r.type_col, _id, r.cond);
    IF coalesce(n, 0) > 0 THEN v_moves := v_moves || jsonb_build_object(r.k, n); END IF;
  END LOOP;
  FOR r IN SELECT * FROM public.company_to_guild_ref_plan() LOOP
    n := public.company_ref_count(r.tbl, r.id_col, r.type_col, _id, NULL);
    IF coalesce(n, 0) > 0 THEN
      v_key := public.company_to_guild_ref_key(r.tbl, r.id_col);
      v_moves := v_moves || jsonb_build_object(v_key, n);
    END IF;
  END LOOP;

  -- Ce qui reste : l'histoire de l'organisation, ses badges (une guilde a son propre catalogue), ce qu'une guilde
  -- n'a pas (offres d'emploi), les demandes déjà décidées et les suggestions de modification de fiche.
  FOR r IN SELECT * FROM (VALUES
    ('activity_log', 'activity_log', 'target_id', 'target_type', NULL),
    ('entity_roles', 'entity_roles', 'entity_id', 'entity_type', NULL),
    ('entity_member_roles', 'entity_member_roles', 'scope_id', 'scope_type', NULL),
    ('entity_edit_suggestions', 'entity_edit_suggestions', 'entity_id', 'entity_type', NULL),
    ('xp_events', 'xp_events', 'related_entity_id', 'related_entity_type', NULL),
    ('xp_transactions', 'xp_transactions', 'related_entity_id', 'related_entity_type', NULL),
    ('job_positions', 'job_positions', 'company_id', NULL, NULL),
    ('actor_company_origins', 'actor_company_origins', 'company_id', NULL, NULL),
    ('company_claim_requests', 'company_claim_requests', 'company_id', NULL, 'status <> ''pending'''),
    ('company_applications.decided', 'company_applications', 'company_id', NULL, 'status::text <> ''PENDING'''),
    ('courses.co_owned', 'courses', 'owner_company_id', NULL, 'owner_guild_id IS NOT NULL'),
    ('integration_records.with_guild', 'integration_records', 'company_id', NULL, 'guild_id IS NOT NULL')
  ) AS t(k, tbl, id_col, type_col, cond) LOOP
    n := public.company_ref_count(r.tbl, r.id_col, r.type_col, _id, r.cond);
    IF coalesce(n, 0) > 0 THEN v_stays := v_stays || jsonb_build_object(r.k, n); END IF;
  END LOOP;

  -- Champs sans équivalent : la mission devient la description seulement si la description est vide.
  IF nullif(btrim(c.mission_statement), '') IS NOT NULL AND nullif(btrim(c.description), '') IS NOT NULL THEN
    v_fields := v_fields || 'mission_statement'::text;
  END IF;
  IF nullif(btrim(c.sector), '') IS NOT NULL THEN v_fields := v_fields || 'sector'::text; END IF;
  IF nullif(btrim(c.size), '') IS NOT NULL THEN v_fields := v_fields || 'size'::text; END IF;
  IF nullif(btrim(c.registration_number), '') IS NOT NULL THEN v_fields := v_fields || 'registration_number'::text; END IF;
  IF nullif(btrim(c.org_type), '') IS NOT NULL THEN v_fields := v_fields || 'org_type'::text; END IF;
  IF nullif(btrim(c.scale_category), '') IS NOT NULL THEN v_fields := v_fields || 'scale_category'::text; END IF;
  IF coalesce(cardinality(c.collaboration_interests), 0) > 0 THEN v_fields := v_fields || 'collaboration_interests'::text; END IF;
  IF c.contact_user_id IS NOT NULL THEN v_fields := v_fields || 'contact_user_id'::text; END IF;
  IF coalesce(c.is_verified, false) THEN v_fields := v_fields || 'is_verified'::text; END IF;
  IF c.added_by_guild_id IS NOT NULL THEN v_fields := v_fields || 'added_by_guild_id'::text; END IF;

  RETURN jsonb_build_object('moves', v_moves, 'stays', v_stays, 'unmapped_fields', to_jsonb(v_fields));
END $$;
REVOKE ALL ON FUNCTION public.company_to_guild_inventory(uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 7. Aperçu, pour le bouton de l'admin : rien n'est écrit.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_company_to_guild_preview(_company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  c companies%ROWTYPE;
  v_creator uuid;
  v_inv jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs de la plateforme' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO c FROM companies WHERE id = _company;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation introuvable' USING ERRCODE = '22023'; END IF;
  v_creator := public.company_to_guild_creator(_company);
  v_inv := public.company_to_guild_inventory(_company);
  RETURN jsonb_build_object(
    'company', jsonb_build_object('id', c.id, 'name', c.name, 'is_deleted', coalesce(c.is_deleted, false),
      'merged_into_id', c.merged_into_id, 'converted_to_guild_id', c.converted_to_guild_id,
      'awaiting_claim', coalesce(c.awaiting_claim, false)),
    'blockers', to_jsonb(public.company_to_guild_blockers(_company)),
    'creator', jsonb_build_object('user_id', v_creator, 'awaiting_claim', v_creator IS NULL,
      'name', (SELECT p.name FROM profiles p WHERE p.user_id = v_creator)),
    'moves', v_inv -> 'moves',
    'stays', v_inv -> 'stays',
    'unmapped_fields', v_inv -> 'unmapped_fields');
END $$;
REVOKE ALL ON FUNCTION public.admin_company_to_guild_preview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_company_to_guild_preview(uuid) TO authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 8. La transformation, en une transaction.
--    _kind : 'network' (réseau), 'place' (lieu : guilde, lieu physique), 'collective' (collectif) ou 'guild'.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_company_to_guild(_company uuid, _kind text DEFAULT 'network')
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_kind text := lower(btrim(coalesce(_kind, '')));
  v_claims text;
  v_claim_sub text;
  c companies%ROWTYPE;
  v_blockers text[];
  v_creator uuid;
  v_guild uuid;
  v_members jsonb;
  v_counts jsonb := '{}'::jsonb;
  v_res integer[];
  v_key text;
  v_primary uuid;
  n integer;
  v_own integer := 0;
  v_cohost integer := 0;
  v_left integer := 0;
  r record;
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs de la plateforme' USING ERRCODE = '42501';
  END IF;
  IF v_kind NOT IN ('network', 'place', 'collective', 'guild') THEN
    RAISE EXCEPTION 'Choisissez ce que devient l''organisation : réseau, lieu, collectif ou guilde' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO c FROM companies WHERE id = _company FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation introuvable' USING ERRCODE = '22023'; END IF;
  IF c.converted_to_guild_id IS NOT NULL THEN
    RAISE EXCEPTION 'L''organisation « % » est déjà devenue une guilde', c.name USING ERRCODE = '22023';
  END IF;
  IF c.merged_into_id IS NOT NULL OR coalesce(c.is_deleted, false) THEN
    RAISE EXCEPTION 'L''organisation « % » est supprimée ou fusionnée', c.name USING ERRCODE = '22023';
  END IF;
  v_blockers := public.company_to_guild_blockers(_company);
  IF cardinality(v_blockers) > 0 THEN
    RAISE EXCEPTION 'Transformation refusée : « % » a de l''argent ou un engagement (%). À traiter d''abord.',
      c.name, array_to_string(v_blockers, ', ') USING ERRCODE = '22023';
  END IF;
  -- NULL sans responsable : ni l'admin qui transforme ni personne d'autre ne reçoit les droits du créateur.
  v_creator := public.company_to_guild_creator(_company);

  -- Comme la fusion : les gardes qui refusent au navigateur de changer un côté (partenariats, liens…) laissent
  -- passer le code serveur, quand auth.uid() est vide. Le rôle a été vérifié plus haut ; les claims sont remis à la fin.
  v_claims := current_setting('request.jwt.claims', true);
  v_claim_sub := current_setting('request.jwt.claim.sub', true);
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  -- a. La guilde : les champs qui ont un équivalent, jamais de texte de remplacement. Approbation et politique
  --    d'entrée comme toute guilde créée (non approuvée, valeur par défaut de la table).
  INSERT INTO guilds (name, description, logo_url, banner_url, website_url, linkedin_url, instagram_url, twitter_url,
    type, is_physical_place, created_by_user_id, is_draft, is_approved, public_visibility, universe_visibility,
    web_scopes, web_tags, web_visibility_override, allow_agent_crawling, allow_agent_subscription,
    feedpoint_default_guilds, feedpoint_default_partner_entities, feedpoint_default_posts, feedpoint_default_quests,
    feedpoint_default_services, featured_order, created_at, claim_origin_company_id)
  VALUES (c.name,
    coalesce(nullif(btrim(c.description), ''), nullif(btrim(c.mission_statement), '')),
    nullif(btrim(c.logo_url), ''), nullif(btrim(c.banner_url), ''), nullif(btrim(c.website_url), ''),
    nullif(btrim(c.linkedin_url), ''), nullif(btrim(c.instagram_url), ''), nullif(btrim(c.twitter_url), ''),
    (CASE v_kind WHEN 'network' THEN 'NETWORK' WHEN 'collective' THEN 'COLLECTIVE' ELSE 'GUILD' END)::guild_type,
    v_kind = 'place', v_creator, false, false, c.public_visibility, c.universe_visibility,
    c.web_scopes, c.web_tags, c.web_visibility_override, c.allow_agent_crawling, c.allow_agent_subscription,
    c.feedpoint_default_guilds, c.feedpoint_default_partner_entities, c.feedpoint_default_posts,
    c.feedpoint_default_quests, c.feedpoint_default_services, c.featured_order, c.created_at,
    CASE WHEN v_creator IS NULL THEN _company END)
  RETURNING id INTO v_guild;

  -- b. Territoires et thèmes : copiés (ceux de l'organisation restent, elle est masquée).
  SELECT ct.territory_id INTO v_primary FROM company_territories ct
  WHERE ct.company_id = _company ORDER BY ct.is_primary DESC, ct.territory_id LIMIT 1;
  INSERT INTO guild_territories (guild_id, territory_id, is_primary, relation_type)
  SELECT DISTINCT ON (ct.territory_id) v_guild, ct.territory_id, ct.territory_id = v_primary AND ct.is_primary, ct.relation_type
  FROM company_territories ct WHERE ct.company_id = _company
  ORDER BY ct.territory_id, ct.is_primary DESC;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN v_counts := v_counts || jsonb_build_object('guild_territories', n); END IF;
  INSERT INTO guild_topics (guild_id, topic_id)
  SELECT DISTINCT v_guild, ct.topic_id FROM company_topics ct WHERE ct.company_id = _company;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN v_counts := v_counts || jsonb_build_object('guild_topics', n); END IF;
  INSERT INTO guild_service_visibility (guild_id, service_id, is_visible)
  SELECT DISTINCT ON (v.service_id) v_guild, v.service_id, v.is_visible
  FROM company_service_visibility v WHERE v.company_id = _company ORDER BY v.service_id, v.updated_at DESC;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN v_counts := v_counts || jsonb_build_object('guild_service_visibility', n); END IF;

  -- c. Demandes d'adhésion en attente, puis membres, puis responsables : dans cet ordre, les déclencheurs qui
  --    préviennent les admins d'une guilde d'une arrivée ne trouvent encore personne à prévenir.
  INSERT INTO guild_applications (guild_id, applicant_user_id, answers, status, created_at)
  SELECT DISTINCT ON (a.applicant_user_id) v_guild, a.applicant_user_id, a.answers, a.status, a.created_at
  FROM company_applications a
  WHERE a.company_id = _company AND a.status::text = 'PENDING'
    AND NOT EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = _company AND m.user_id = a.applicant_user_id)
  ORDER BY a.applicant_user_id, a.created_at DESC;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN
    DELETE FROM company_applications a
    WHERE a.company_id = _company AND a.status::text = 'PENDING'
      AND NOT EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = _company AND m.user_id = a.applicant_user_id);
    v_counts := v_counts || jsonb_build_object('guild_applications', n);
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'role', m.role) ORDER BY m.joined_at), '[]'::jsonb)
  INTO v_members FROM company_members m WHERE m.company_id = _company;
  INSERT INTO guild_members (guild_id, user_id, role)
  SELECT DISTINCT v_guild, m.user_id, 'MEMBER'::guild_member_role FROM company_members m
  WHERE m.company_id = _company
    AND NOT EXISTS (SELECT 1 FROM company_members a WHERE a.company_id = _company AND a.user_id = m.user_id
                    AND upper(a.role::text) IN ('OWNER', 'ADMIN'));
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN v_counts := v_counts || jsonb_build_object('guild_members.members', n); END IF;
  INSERT INTO guild_members (guild_id, user_id, role)
  SELECT DISTINCT v_guild, m.user_id, 'ADMIN'::guild_member_role FROM company_members m
  WHERE m.company_id = _company AND upper(m.role::text) IN ('OWNER', 'ADMIN');
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN v_counts := v_counts || jsonb_build_object('guild_members.admins', n); END IF;
  -- Ces personnes n'ont pas « rejoint » la guilde : pas d'entrée dans les fils d'activité.
  DELETE FROM activity_log l WHERE l.action_type = 'guild_joined' AND l.target_id::text = v_guild::text;

  -- d. Quêtes portées par l'organisation : sans guilde, elles passent dans la guilde ; dans une autre guilde, la
  --    nouvelle guilde en devient co-hôte. Une quête refusée (classe d'une autre guilde…) reste telle quelle.
  FOR r IN SELECT q.id, q.guild_id FROM quests q WHERE q.company_id = _company LOOP
    BEGIN
      IF r.guild_id IS NULL THEN
        UPDATE quests SET guild_id = v_guild, company_id = NULL WHERE id = r.id;
        v_own := v_own + 1;
      ELSE
        INSERT INTO quest_hosts (quest_id, entity_type, entity_id, role, created_by_user_id)
        SELECT r.id, 'GUILD', v_guild, 'CO_HOST', v_uid
        WHERE NOT EXISTS (SELECT 1 FROM quest_hosts h WHERE h.quest_id = r.id AND upper(h.entity_type) = 'GUILD' AND h.entity_id = v_guild);
        UPDATE quests SET company_id = NULL WHERE id = r.id;
        v_cohost := v_cohost + 1;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_left := v_left + 1;
    END;
  END LOOP;
  IF v_own + v_cohost + v_left > 0 THEN
    v_counts := v_counts || jsonb_build_object('quests.company_id',
      jsonb_build_object('moved', v_own, 'co_hosted', v_cohost, 'left', v_left));
  END IF;

  -- e. Formations, méthodologies et dossiers d'intégration : l'organisation cède sa place à la guilde.
  BEGIN
    UPDATE courses SET owner_guild_id = v_guild, owner_company_id = NULL,
      owner_type = CASE WHEN owner_type = 'company' THEN 'guild' WHEN upper(owner_type) = 'COMPANY' THEN 'GUILD' ELSE owner_type END
    WHERE owner_company_id = _company AND owner_guild_id IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN v_counts := v_counts || jsonb_build_object('courses', n); END IF;
  EXCEPTION WHEN OTHERS THEN
    v_counts := v_counts || jsonb_build_object('courses.left', public.company_ref_count('courses', 'owner_company_id', NULL, _company, NULL));
  END;
  BEGIN
    UPDATE methodologies SET publisher_guild_id = v_guild, publisher_company_id = NULL WHERE publisher_company_id = _company;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN v_counts := v_counts || jsonb_build_object('methodologies', n); END IF;
  EXCEPTION WHEN OTHERS THEN
    v_counts := v_counts || jsonb_build_object('methodologies.left', public.company_ref_count('methodologies', 'publisher_company_id', NULL, _company, NULL));
  END;
  BEGIN
    UPDATE integration_records SET guild_id = v_guild, company_id = NULL WHERE company_id = _company AND guild_id IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN v_counts := v_counts || jsonb_build_object('integration_records', n); END IF;
  EXCEPTION WHEN OTHERS THEN
    v_counts := v_counts || jsonb_build_object('integration_records.left', public.company_ref_count('integration_records', 'company_id', NULL, _company, NULL));
  END;

  -- f. Toutes les références (type, id) : liens de guilde, partenariats, abonnements, services, publications…
  FOR r IN SELECT * FROM public.company_to_guild_ref_plan() LOOP
    BEGIN
      v_res := public.company_to_guild_move_refs(r.tbl, r.id_col, r.type_col, _company, v_guild, r.dedupe);
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Transformation impossible sur la table % (%) : %', r.tbl, r.id_col, SQLERRM USING ERRCODE = SQLSTATE;
    END;
    CONTINUE WHEN v_res IS NULL OR (v_res[1] = 0 AND v_res[2] = 0 AND v_res[3] = 0);
    v_key := public.company_to_guild_ref_key(r.tbl, r.id_col);
    v_counts := v_counts || jsonb_build_object(v_key, jsonb_build_object('moved', v_res[1], 'removed', v_res[2], 'left', v_res[3]));
  END LOOP;
  -- Un service de guilde porte aussi provider_guild_id.
  UPDATE services s SET provider_guild_id = v_guild
  WHERE upper(s.owner_type::text) = 'GUILD' AND s.owner_id::text = v_guild::text AND s.provider_guild_id IS NULL;
  -- Une relation de la guilde avec elle-même n'a pas de sens.
  DELETE FROM partnerships p WHERE upper(p.from_entity_type::text) = 'GUILD' AND upper(p.to_entity_type::text) = 'GUILD'
    AND p.from_entity_id::text = v_guild::text AND p.to_entity_id::text = v_guild::text;

  -- g. Index de recherche : l'organisation en sort.
  DELETE FROM search_index s WHERE upper(s.entity_type::text) = 'COMPANY' AND s.entity_id::text = _company::text;

  -- h. L'organisation : supprimée, et sa page mène à la guilde.
  UPDATE companies SET is_deleted = true, deleted_at = coalesce(deleted_at, now()), converted_to_guild_id = v_guild
  WHERE id = _company;
  INSERT INTO company_guild_conversions (company_id, guild_id, company_name, guild_kind, converted_by, members, counts)
  VALUES (_company, v_guild, c.name, v_kind, v_uid, v_members, v_counts);

  PERFORM set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  PERFORM set_config('request.jwt.claim.sub', coalesce(v_claim_sub, ''), true);

  RETURN jsonb_build_object('company_id', _company, 'guild_id', v_guild, 'kind', v_kind,
    'awaiting_claim', v_creator IS NULL, 'counts', v_counts);
END $$;
REVOKE ALL ON FUNCTION public.admin_company_to_guild(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_company_to_guild(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 9. La guilde qu'est devenue une organisation, NULL sinon. Ne dit rien d'autre qu'un identifiant de guilde :
--    lisible sans compte, pour la redirection de l'ancienne page.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.company_converted_to_guild(_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.converted_to_guild_id FROM companies c WHERE c.id = _id
$$;
REVOKE ALL ON FUNCTION public.company_converted_to_guild(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.company_converted_to_guild(uuid) TO anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 10. Revendiquer une guilde issue d'une organisation sans responsable : repris de 20261206120000, une condition en
--     plus. Sans agent, personne d'autre n'est prévenu : la demande attend les admins de la plateforme dans
--     « À traiter » (platform_pending_actions, sorte claim), qui la décident par decide_guild_claim.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_auto_guild(p_guild_id uuid, p_message text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g guilds%ROWTYPE; v_rows int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO g FROM guilds WHERE id = p_guild_id;
  IF g.id IS NULL OR (g.auto_created_by_agent_id IS NULL AND g.claim_origin_company_id IS NULL)
     OR g.claimed_at IS NOT NULL OR g.is_deleted THEN
    RAISE EXCEPTION 'guild is not claimable' USING ERRCODE = '22023';
  END IF;
  INSERT INTO guild_claim_requests (guild_id, user_id, message)
  VALUES (p_guild_id, auth.uid(), nullif(btrim(left(p_message, 1000)), ''))
  ON CONFLICT (guild_id, user_id) WHERE status = 'pending' DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 OR g.auto_created_by_agent_id IS NULL THEN RETURN; END IF;
  INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id, deep_link_url)
  SELECT DISTINCT x.user_id, 'GUILD_CLAIM_REQUESTED', 'Fiche revendiquée', 'Une personne demande à gérer « ' || g.name || ' ».',
    'GUILD', g.id::text, '/guilds/' || g.id
  FROM (SELECT a.creator_user_id AS user_id FROM agents a WHERE a.id = g.auto_created_by_agent_id
        UNION SELECT m.user_id FROM agents a JOIN guild_members m ON a.owner_type = 'guild' AND m.guild_id = a.owner_id AND m.role = 'ADMIN'
        WHERE a.id = g.auto_created_by_agent_id) x
  WHERE x.user_id IS NOT NULL AND x.user_id <> auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.claim_auto_guild(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_auto_guild(uuid, text) TO authenticated;

-- Les liens de quête vers l'organisation passent à la guilde : tant qu'elle attend d'être revendiquée, ils restent
-- « non confirmés » comme avant (repris de 20270118110000, la condition guilde élargie).
CREATE OR REPLACE FUNCTION public.entity_awaiting_claim(p_entity_type text, p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE upper(coalesce(p_entity_type, ''))
    WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM companies c WHERE c.id = p_entity_id
      AND coalesce(c.awaiting_claim, false) AND NOT coalesce(c.is_deleted, false))
    WHEN 'GUILD' THEN EXISTS (SELECT 1 FROM guilds g WHERE g.id = p_entity_id
      AND (g.auto_created_by_agent_id IS NOT NULL OR g.claim_origin_company_id IS NOT NULL)
      AND g.claimed_at IS NULL AND NOT coalesce(g.is_deleted, false))
    ELSE false
  END
$$;
REVOKE ALL ON FUNCTION public.entity_awaiting_claim(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.entity_awaiting_claim(text, uuid) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
