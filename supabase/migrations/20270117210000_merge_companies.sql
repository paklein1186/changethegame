-- Fusion des organisations en double (admin de la plateforme). Exemple en production : trois fiches « makesense »
-- créées à 18 secondes d'écart le 13/12 par une validation d'intégration rejouée.
-- Retour en arrière : supabase/rollbacks/20270117210000_merge_companies.sql (retire les fonctions et la colonne ;
-- les fusions déjà faites restent faites, leur trace est dans company_merges).
--
--   admin_merge_companies(_keep, _drop[])  déplace vers _keep toute référence aux fiches de _drop, dédoublonne quand
--                                           une contrainte d'unicité le demande (la ligne de la fiche fusionnée part),
--                                           complète les champs vides de _keep, marque les autres supprimées avec
--                                           merged_into_id. Refuse tout s'il y a de l'argent ou des sièges : à la main.
--   admin_company_duplicates()             groupes de fiches non supprimées au même nom normalisé ou au même site.
--   company_merged_into(_id)               où mène une fiche fusionnée (la page d'une fiche supprimée est cachée).
--
-- Les types d'entité s'écrivent 'COMPANY' ou 'company' selon les tables : on compare toujours upper(type) = 'COMPANY'.

ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS merged_into_id uuid NULL REFERENCES public.companies(id);
COMMENT ON COLUMN public.companies.merged_into_id IS 'Fiche fusionnée dans celle-ci par admin_merge_companies : la page redirige.';
CREATE INDEX IF NOT EXISTS companies_merged_into_idx ON public.companies (merged_into_id) WHERE merged_into_id IS NOT NULL;

-- Trace des fusions, pour la plateforme seulement (activity_log est lisible par tous et alimente les fils d'activité).
CREATE TABLE IF NOT EXISTS public.company_merges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kept_company_id uuid NOT NULL REFERENCES public.companies(id),
  dropped_company_id uuid NOT NULL REFERENCES public.companies(id),
  dropped_name text,
  merged_by uuid,
  counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  merged_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.company_merges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_merges FROM anon, authenticated;
GRANT SELECT ON public.company_merges TO authenticated;
GRANT ALL ON public.company_merges TO service_role;
DROP POLICY IF EXISTS "Platform admins read company merges" ON public.company_merges;
CREATE POLICY "Platform admins read company merges" ON public.company_merges FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin'));

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Argent et sièges : la première référence trouvée ('table.colonne'), sinon NULL. Une table ou une colonne
--    absente est ignorée.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.company_money_ref(_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE
  r record;
  v_rel regclass;
  v_idtype text;
  v_found boolean;
  v_key text;
BEGIN
  -- Soldes de la fiche elle-même (coins_balance, credits_balance, et toute colonne *balance* ajoutée plus tard).
  SELECT j.key INTO v_key
  FROM companies c, jsonb_each_text(to_jsonb(c)) j
  WHERE c.id = _id
    AND CASE WHEN j.key LIKE '%balance%' AND j.value ~ '^-?[0-9]+(\.[0-9]+)?$' THEN j.value::numeric <> 0 ELSE false END
  LIMIT 1;
  IF v_key IS NOT NULL THEN RETURN 'companies.' || v_key; END IF;

  FOR r IN SELECT * FROM (VALUES
    ('bookings', 'company_id', NULL),
    ('coin_transactions', 'related_entity_id', 'related_entity_type'),
    ('credit_transactions', 'related_entity_id', 'related_entity_type'),
    ('ctg_transactions', 'related_entity_id', 'related_entity_type'),
    ('unit_credit_transactions', 'unit_id', 'unit_type'),
    ('guild_membership_codes', 'payer_entity_id', 'payer_entity_type'),
    ('guild_membership_codes', 'occupant_entity_id', 'occupant_entity_type'),
    ('guild_seat_orders', 'payer_entity_id', 'payer_entity_type'),
    ('guild_affiliations', 'entity_id', 'entity_type'),
    ('guild_affiliation_events', 'entity_id', 'entity_type'),
    ('guild_seat_events', 'entity_id', 'entity_type'),
    ('shareholdings', 'company_id', NULL),
    ('revenue_share_records', 'beneficiary_id', 'beneficiary_type'),
    ('gratitude_donations', 'company_id', NULL),
    ('agent_billing_profiles', 'payer_id', 'payer_type'),
    ('agent_usage_records', 'payer_id', 'payer_type'),
    ('agent_usage_records', 'creator_id', 'creator_type')
  ) AS t(tbl, id_col, type_col) LOOP
    v_rel := to_regclass('public.' || quote_ident(r.tbl));
    CONTINUE WHEN v_rel IS NULL;
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_idtype FROM pg_attribute a
    WHERE a.attrelid = v_rel AND a.attname = r.id_col AND a.attnum > 0 AND NOT a.attisdropped;
    CONTINUE WHEN v_idtype IS NULL;
    IF r.type_col IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_attribute a
        WHERE a.attrelid = v_rel AND a.attname = r.type_col AND a.attnum > 0 AND NOT a.attisdropped) THEN
      CONTINUE;
    END IF;
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I t WHERE t.%I = $1::text::%s%s)', r.tbl, r.id_col, v_idtype,
      CASE WHEN r.type_col IS NULL THEN '' ELSE format(' AND upper(t.%I::text) = ''COMPANY''', r.type_col) END)
      INTO v_found USING _id;
    IF v_found THEN RETURN r.tbl || '.' || r.id_col; END IF;
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.company_money_ref(uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Déplacer les lignes d'une table d'une fiche vers une autre. Rend {déplacées, supprimées, laissées}, NULL si la
--    table ou la colonne n'existe pas.
--    _dedupe : NULL = pas de dédoublonnage préalable ; '{}' = une seule ligne par fiche (celle de _to reste) ;
--              '{a,b}' = la ligne de _from part si _to a déjà une ligne aux mêmes a, b.
--    _on_conflict : ce qu'on fait d'une ligne qu'une contrainte d'unicité empêche de déplacer ('delete' : elle part,
--              celle de _to reste ; 'leave' : elle reste sur la fiche fusionnée, pour ne rien effacer en cascade).
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.merge_company_move_refs(
  _table text, _id_col text, _type_col text, _from uuid, _to uuid, _dedupe text[], _on_conflict text)
RETURNS integer[] LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_rel regclass := to_regclass('public.' || quote_ident(_table));
  v_idtype text;
  v_match text;
  v_ktype text := '';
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
  IF v_idtype IS NULL THEN RETURN NULL; END IF;
  v_match := format('t.%I = $1::text::%s', _id_col, v_idtype);
  IF _type_col IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = v_rel AND a.attname = _type_col AND a.attnum > 0 AND NOT a.attisdropped) THEN
      RETURN NULL;
    END IF;
    v_match := v_match || format(' AND upper(t.%I::text) = ''COMPANY''', _type_col);
    v_ktype := format(' AND upper(k.%I::text) = ''COMPANY''', _type_col);
  END IF;

  IF _dedupe IS NOT NULL THEN
    FOREACH v_col IN ARRAY _dedupe LOOP
      IF NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = v_rel AND a.attname = v_col AND a.attnum > 0 AND NOT a.attisdropped) THEN
        v_ok := false;
      END IF;
      v_eq := v_eq || format(' AND k.%I IS NOT DISTINCT FROM t.%I', v_col, v_col);
    END LOOP;
    -- Une colonne de dédoublonnage absente : on ne supprime rien d'avance, les contraintes décideront.
    IF v_ok THEN
      EXECUTE format('DELETE FROM public.%I t WHERE %s AND EXISTS (SELECT 1 FROM public.%I k WHERE k.%I = $2::text::%s%s%s)',
        _table, v_match, _table, _id_col, v_idtype, v_ktype, v_eq) USING _from, _to;
      GET DIAGNOSTICS n = ROW_COUNT;
      v_removed := v_removed + n;
    END IF;
  END IF;

  BEGIN
    EXECUTE format('UPDATE public.%I t SET %I = $2::text::%s WHERE %s', _table, _id_col, v_idtype, v_match) USING _from, _to;
    GET DIAGNOSTICS n = ROW_COUNT;
    v_moved := n;
  EXCEPTION WHEN unique_violation OR exclusion_violation THEN
    -- Une ligne au moins se heurte à une ligne de _to : une par une.
    FOR r IN EXECUTE format('SELECT t.ctid AS row_ref FROM public.%I t WHERE %s', _table, v_match) USING _from LOOP
      BEGIN
        EXECUTE format('UPDATE public.%I t SET %I = $1::text::%s WHERE t.ctid = $2', _table, _id_col, v_idtype) USING _to, r.row_ref;
        v_moved := v_moved + 1;
      EXCEPTION WHEN unique_violation OR exclusion_violation THEN
        IF _on_conflict = 'delete' THEN
          EXECUTE format('DELETE FROM public.%I t WHERE t.ctid = $1', _table) USING r.row_ref;
          v_removed := v_removed + 1;
        ELSE
          v_left := v_left + 1;
        END IF;
      END;
    END LOOP;
  END;
  RETURN ARRAY[v_moved, v_removed, v_left];
END $$;
REVOKE ALL ON FUNCTION public.merge_company_move_refs(text, text, text, uuid, uuid, text[], text) FROM PUBLIC, anon, authenticated;

-- Les lignes qui pointent vers une ligne parente (clé étrangère à une colonne, schéma public) passent à une autre.
CREATE OR REPLACE FUNCTION public.merge_company_repoint_children(_parent regclass, _from uuid, _to uuid)
RETURNS integer LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  r record;
  v_res integer[];
  v_total integer := 0;
BEGIN
  FOR r IN
    SELECT cl.relname::text AS tbl, a.attname::text AS col
    FROM pg_constraint c
    JOIN pg_class cl ON cl.oid = c.conrelid
    JOIN pg_namespace ns ON ns.oid = cl.relnamespace AND ns.nspname = 'public'
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = _parent AND array_length(c.conkey, 1) = 1
  LOOP
    v_res := public.merge_company_move_refs(r.tbl, r.col, NULL, _from, _to, NULL, 'delete');
    v_total := v_total + coalesce(v_res[1], 0);
  END LOOP;
  RETURN v_total;
END $$;
REVOKE ALL ON FUNCTION public.merge_company_repoint_children(regclass, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. La fusion.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_merge_companies(_keep uuid, _drop uuid[])
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_claims text;
  v_claim_sub text;
  v_drops uuid[];
  v_drop uuid;
  v_keep companies%ROWTYPE;
  d companies%ROWTYPE;
  v_money text;
  v_counts jsonb;
  v_all jsonb := '{}'::jsonb;
  v_res integer[];
  v_key text;
  n integer;
  r record;
  v_thread_old uuid;
  v_thread_new uuid;
  v_holder_target uuid;
  v_moved integer;
  gl guild_entity_links%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs de la plateforme' USING ERRCODE = '42501';
  END IF;
  SELECT array_agg(DISTINCT x) INTO v_drops FROM unnest(coalesce(_drop, '{}'::uuid[])) x WHERE x IS NOT NULL;
  IF _keep IS NULL OR v_drops IS NULL OR cardinality(v_drops) = 0 THEN
    RAISE EXCEPTION 'Choisissez la fiche à garder et au moins une fiche à fusionner' USING ERRCODE = '22023';
  END IF;
  IF _keep = ANY(v_drops) THEN
    RAISE EXCEPTION 'La fiche gardée ne peut pas être aussi fusionnée' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_drops) > 20 THEN
    RAISE EXCEPTION 'Vingt fiches au plus par fusion' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_keep FROM companies WHERE id = _keep FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fiche gardée introuvable' USING ERRCODE = '22023'; END IF;
  IF v_keep.is_deleted OR v_keep.merged_into_id IS NOT NULL THEN
    RAISE EXCEPTION 'La fiche gardée « % » est supprimée ou déjà fusionnée', v_keep.name USING ERRCODE = '22023';
  END IF;

  FOREACH v_drop IN ARRAY v_drops LOOP
    SELECT * INTO d FROM companies WHERE id = v_drop FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Fiche à fusionner introuvable (%)', v_drop USING ERRCODE = '22023'; END IF;
    IF d.merged_into_id IS NOT NULL THEN
      RAISE EXCEPTION 'La fiche « % » est déjà fusionnée', d.name USING ERRCODE = '22023';
    END IF;
    v_money := public.company_money_ref(v_drop);
    IF v_money IS NOT NULL THEN
      RAISE EXCEPTION 'Fusion refusée : la fiche « % » a de l''argent ou des sièges (table %). À traiter à la main.', d.name, v_money
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  -- Les déplacements se font comme du code serveur : les gardes qui refusent au navigateur de changer un côté
  -- (partenariats, liens, liens de confiance…) laissent passer quand auth.uid() est vide. Le rôle a été vérifié
  -- plus haut ; les claims sont remis à la fin.
  v_claims := current_setting('request.jwt.claims', true);
  v_claim_sub := current_setting('request.jwt.claim.sub', true);
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  FOREACH v_drop IN ARRAY v_drops LOOP
    SELECT * INTO d FROM companies WHERE id = v_drop;
    v_counts := '{}'::jsonb;

    -- a. Champs vides de la fiche gardée, jamais une valeur déjà remplie.
    UPDATE companies k SET
      description = coalesce(nullif(btrim(k.description), ''), nullif(btrim(d.description), '')),
      logo_url = coalesce(nullif(btrim(k.logo_url), ''), nullif(btrim(d.logo_url), '')),
      banner_url = coalesce(nullif(btrim(k.banner_url), ''), nullif(btrim(d.banner_url), '')),
      website_url = coalesce(nullif(btrim(k.website_url), ''), nullif(btrim(d.website_url), '')),
      mission_statement = coalesce(nullif(btrim(k.mission_statement), ''), nullif(btrim(d.mission_statement), '')),
      sector = coalesce(nullif(btrim(k.sector), ''), nullif(btrim(d.sector), '')),
      size = coalesce(nullif(btrim(k.size), ''), nullif(btrim(d.size), '')),
      linkedin_url = coalesce(nullif(btrim(k.linkedin_url), ''), nullif(btrim(d.linkedin_url), '')),
      instagram_url = coalesce(nullif(btrim(k.instagram_url), ''), nullif(btrim(d.instagram_url), '')),
      twitter_url = coalesce(nullif(btrim(k.twitter_url), ''), nullif(btrim(d.twitter_url), '')),
      registration_number = coalesce(nullif(btrim(k.registration_number), ''), nullif(btrim(d.registration_number), '')),
      scale_category = coalesce(nullif(btrim(k.scale_category), ''), nullif(btrim(d.scale_category), '')),
      contact_user_id = coalesce(k.contact_user_id, d.contact_user_id),
      collaboration_interests = CASE WHEN coalesce(cardinality(k.collaboration_interests), 0) = 0
        THEN d.collaboration_interests ELSE k.collaboration_interests END,
      is_verified = coalesce(k.is_verified, false) OR coalesce(d.is_verified, false)
    WHERE k.id = _keep;

    -- b. Membres : une personne dans les deux garde le rôle le plus haut, sa ligne de la fiche fusionnée part.
    n := 0;
    FOR r IN
      SELECT dm.id AS d_id, dm.role AS d_role, km.id AS k_id, km.role AS k_role
      FROM company_members dm JOIN company_members km ON km.company_id = _keep AND km.user_id = dm.user_id
      WHERE dm.company_id = v_drop
    LOOP
      IF (CASE upper(r.d_role::text) WHEN 'OWNER' THEN 3 WHEN 'ADMIN' THEN 2 ELSE 1 END)
         > (CASE upper(r.k_role::text) WHEN 'OWNER' THEN 3 WHEN 'ADMIN' THEN 2 ELSE 1 END) THEN
        UPDATE company_members SET role = r.d_role WHERE id = r.k_id;
      END IF;
      DELETE FROM company_members WHERE id = r.d_id;
      n := n + 1;
    END LOOP;
    UPDATE company_members SET company_id = _keep WHERE company_id = v_drop;
    GET DIAGNOSTICS v_moved = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('company_members', jsonb_build_object('moved', v_moved, 'removed', n, 'left', 0));

    -- c. Rôles de la fiche : un rôle au même code que celui de la fiche gardée lui passe ses titulaires.
    n := 0;
    FOR r IN
      SELECT dr.id AS d_id, kr.id AS k_id FROM entity_roles dr
      JOIN entity_roles kr ON upper(kr.entity_type::text) = 'COMPANY' AND kr.entity_id = _keep AND kr.code = dr.code
      WHERE upper(dr.entity_type::text) = 'COMPANY' AND dr.entity_id = v_drop AND dr.code IS NOT NULL
    LOOP
      PERFORM public.merge_company_repoint_children('public.entity_roles'::regclass, r.d_id, r.k_id);
      DELETE FROM entity_roles WHERE id = r.d_id;
      n := n + 1;
    END LOOP;
    IF n > 0 THEN v_counts := v_counts || jsonb_build_object('entity_roles.merged', n); END IF;

    -- d. Compétences : celle qui a le même libellé qu'une compétence de la fiche gardée y est fusionnée (comme
    --    merge_capabilities : écartée, merged_into), sans rien effacer ; les autres changent de fiche.
    UPDATE capabilities dc SET status = 'dismissed', merged_into = kc.id
    FROM capabilities kc
    WHERE upper(dc.owner_type::text) = 'COMPANY' AND dc.owner_id = v_drop AND dc.merged_into IS NULL
      AND upper(kc.owner_type::text) = 'COMPANY' AND kc.owner_id = _keep AND lower(kc.label) = lower(dc.label);
    GET DIAGNOSTICS n = ROW_COUNT;
    UPDATE capabilities dc SET owner_id = _keep
    WHERE upper(dc.owner_type::text) = 'COMPANY' AND dc.owner_id = v_drop
      AND NOT EXISTS (SELECT 1 FROM capabilities kc WHERE upper(kc.owner_type::text) = 'COMPANY' AND kc.owner_id = _keep
        AND lower(kc.label) = lower(dc.label));
    GET DIAGNOSTICS v_moved = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('capabilities', jsonb_build_object('moved', v_moved, 'removed', 0, 'left', n));

    -- e. Fil de discussion de la fiche (un par fiche) : ses messages rejoignent celui de la fiche gardée.
    SELECT id INTO v_thread_old FROM unit_chat_threads WHERE upper(entity_type::text) = 'COMPANY' AND entity_id = v_drop LIMIT 1;
    IF v_thread_old IS NOT NULL THEN
      SELECT id INTO v_thread_new FROM unit_chat_threads WHERE upper(entity_type::text) = 'COMPANY' AND entity_id = _keep LIMIT 1;
      IF v_thread_new IS NULL THEN
        UPDATE unit_chat_threads SET entity_id = _keep WHERE id = v_thread_old;
      ELSE
        PERFORM public.merge_company_repoint_children('public.unit_chat_threads'::regclass, v_thread_old, v_thread_new);
        DELETE FROM unit_chat_threads WHERE id = v_thread_old;
      END IF;
      v_counts := v_counts || jsonb_build_object('unit_chat_threads', jsonb_build_object('moved', 1, 'removed', 0, 'left', 0));
    END IF;

    -- f. Liens de guilde : si la fiche gardée a déjà un lien avec la même guilde (même quête, NULL compris), quel
    --    qu'en soit le type, celui de la fiche fusionnée part ; s'il était « holder » (structure porteuse, le lien le
    --    plus fort, un seul par guilde), la fiche gardée le devient.
    n := 0;
    FOR r IN
      SELECT dl.id, dl.guild_id, dl.quest_id, dl.link_type FROM guild_entity_links dl
      WHERE upper(dl.entity_type::text) = 'COMPANY' AND dl.entity_id = v_drop
        AND EXISTS (SELECT 1 FROM guild_entity_links kl WHERE upper(kl.entity_type::text) = 'COMPANY' AND kl.entity_id = _keep
          AND kl.guild_id = dl.guild_id AND kl.quest_id IS NOT DISTINCT FROM dl.quest_id)
    LOOP
      DELETE FROM guild_entity_links WHERE id = r.id;
      n := n + 1;
      IF r.link_type = 'holder' AND NOT EXISTS (SELECT 1 FROM guild_entity_links kl WHERE upper(kl.entity_type::text) = 'COMPANY'
          AND kl.entity_id = _keep AND kl.guild_id = r.guild_id AND kl.quest_id IS NOT DISTINCT FROM r.quest_id AND kl.link_type = 'holder') THEN
        SELECT kl.id INTO v_holder_target FROM guild_entity_links kl
        WHERE upper(kl.entity_type::text) = 'COMPANY' AND kl.entity_id = _keep AND kl.guild_id = r.guild_id
          AND kl.quest_id IS NOT DISTINCT FROM r.quest_id
        ORDER BY (kl.link_type = 'member') DESC, kl.created_at
        LIMIT 1;
        UPDATE guild_entity_links SET link_type = 'holder' WHERE id = v_holder_target;
      END IF;
    END LOOP;
    -- Un lien « holder » que la fiche gardée n'a pas : guard_guild_holder_link verrait, à la mise à jour, l'ancienne
    -- version de la ligne comme une autre structure porteuse ; la ligne est donc recréée telle quelle pour _keep.
    v_moved := 0;
    FOR gl IN
      SELECT * FROM guild_entity_links l
      WHERE upper(l.entity_type::text) = 'COMPANY' AND l.entity_id = v_drop AND l.link_type = 'holder'
    LOOP
      DELETE FROM guild_entity_links WHERE id = gl.id;
      gl.entity_id := _keep;
      INSERT INTO guild_entity_links VALUES (gl.*);
      v_moved := v_moved + 1;
    END LOOP;
    v_res := public.merge_company_move_refs('guild_entity_links', 'entity_id', 'entity_type', v_drop, _keep, NULL, 'delete');
    v_counts := v_counts || jsonb_build_object('guild_entity_links', jsonb_build_object('moved', coalesce(v_res[1], 0) + v_moved, 'removed', coalesce(v_res[2], 0) + n, 'left', coalesce(v_res[3], 0)));

    -- g. Toutes les autres références : table, colonne de la fiche, colonne du type (NULL = clé étrangère),
    --    dédoublonnage, conduite en cas de conflit.
    FOR r IN SELECT * FROM (VALUES
      ('actor_company_origins', 'company_id', NULL, '{}'::text[], 'delete'),
      ('company_applications', 'company_id', NULL, NULL, 'delete'),
      ('company_claim_requests', 'company_id', NULL, NULL, 'delete'),
      ('company_service_visibility', 'company_id', NULL, '{service_id}', 'delete'),
      ('company_territories', 'company_id', NULL, '{territory_id}', 'delete'),
      ('company_topics', 'company_id', NULL, '{topic_id}', 'delete'),
      ('courses', 'owner_company_id', NULL, NULL, 'leave'),
      ('integration_records', 'company_id', NULL, NULL, 'leave'),
      ('job_positions', 'company_id', NULL, NULL, 'leave'),
      ('quests', 'company_id', NULL, NULL, 'leave'),
      ('quests', 'owner_id', 'owner_type', NULL, 'leave'),
      ('activity_log', 'target_id', 'target_type', NULL, 'delete'),
      ('agent_external_refs', 'entity_id', 'entity_type', NULL, 'delete'),
      ('agents', 'owner_id', 'owner_type', NULL, 'leave'),
      ('attachments', 'target_id', 'target_type', NULL, 'delete'),
      ('capability_runs', 'owner_id', 'owner_type', '{}', 'delete'),
      ('capability_sector_notes', 'owner_id', 'owner_type', '{topic_id}', 'delete'),
      ('comments', 'target_id', 'target_type', NULL, 'leave'),
      ('content_translations', 'entity_id', 'entity_type', '{field_name,language_code}', 'delete'),
      ('decision_polls', 'entity_id', 'entity_type', NULL, 'leave'),
      ('discussion_rooms', 'scope_id', 'scope_type', NULL, 'leave'),
      ('entity_edit_suggestions', 'entity_id', 'entity_type', NULL, 'delete'),
      ('entity_suggestions', 'entity_id', 'entity_type', NULL, 'delete'),
      ('entity_roles', 'entity_id', 'entity_type', NULL, 'leave'),
      ('entity_roles_archive', 'entity_id', 'entity_type', NULL, 'leave'),
      ('entity_member_roles', 'scope_id', 'scope_type', NULL, 'delete'),
      ('entity_member_roles_archive', 'scope_id', 'scope_type', NULL, 'leave'),
      ('feed_posts', 'posted_as_entity_id', 'posted_as_entity_type', NULL, 'leave'),
      ('feed_posts', 'context_id', 'context_type', NULL, 'leave'),
      ('follows', 'target_id', 'target_type', '{follower_id}', 'delete'),
      ('guild_admin_entities', 'entity_id', 'entity_type', '{guild_id}', 'delete'),
      ('integration_origins', 'entity_id', 'entity_type', NULL, 'delete'),
      ('natural_system_links', 'linked_id', 'linked_type', '{natural_system_id}', 'delete'),
      ('opportunity_outcomes', 'helper_id', 'helper_type', NULL, 'delete'),
      ('partnerships', 'from_entity_id', 'from_entity_type', NULL, 'delete'),
      ('partnerships', 'to_entity_id', 'to_entity_type', NULL, 'delete'),
      ('pi_conversations', 'context_id', 'context_type', NULL, 'leave'),
      ('assistant_sessions', 'context_id', 'context_type', NULL, 'leave'),
      ('profile_masked_items', 'target_id', 'target_type', '{user_id}', 'delete'),
      ('quest_affiliations', 'entity_id', 'entity_type', '{quest_id}', 'delete'),
      ('quest_hosts', 'entity_id', 'entity_type', '{quest_id}', 'delete'),
      ('quest_proposals', 'proposer_id', 'proposer_type', NULL, 'leave'),
      ('quest_updates', 'posted_as_entity_id', 'posted_as_entity_type', NULL, 'leave'),
      ('reports', 'target_id', 'target_type', NULL, 'leave'),
      ('services', 'owner_id', 'owner_type', NULL, 'leave'),
      ('site_codes', 'owner_id', 'owner_type', NULL, 'leave'),
      ('websites', 'owner_id', 'owner_type', NULL, 'leave'),
      ('topic_features', 'target_id', 'target_type', '{topic_id}', 'delete'),
      ('trust_edges', 'from_node_id', 'from_node_type', NULL, 'delete'),
      ('trust_edges', 'to_node_id', 'to_node_type', NULL, 'delete'),
      ('unit_agents', 'unit_id', 'unit_type', '{agent_id}', 'delete'),
      ('unit_availability', 'unit_id', 'unit_type', '{}', 'delete'),
      ('user_work_items', 'entity_id', 'entity_type', '{user_id}', 'delete'),
      ('xp_events', 'related_entity_id', 'related_entity_type', NULL, 'leave'),
      ('xp_transactions', 'related_entity_id', 'related_entity_type', NULL, 'leave')
    ) AS t(tbl, id_col, type_col, dedupe, on_conflict) LOOP
      BEGIN
        v_res := public.merge_company_move_refs(r.tbl, r.id_col, r.type_col, v_drop, _keep, r.dedupe, r.on_conflict);
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Fusion impossible sur la table % (%) : %', r.tbl, r.id_col, SQLERRM USING ERRCODE = SQLSTATE;
      END;
      CONTINUE WHEN v_res IS NULL OR (v_res[1] = 0 AND v_res[2] = 0 AND v_res[3] = 0);
      v_key := CASE WHEN r.tbl IN ('quests', 'feed_posts', 'partnerships', 'trust_edges') THEN r.tbl || '.' || r.id_col ELSE r.tbl END;
      v_counts := v_counts || jsonb_build_object(v_key, jsonb_build_object('moved', v_res[1], 'removed', v_res[2], 'left', v_res[3]));
    END LOOP;

    -- h. Une relation de la fiche gardée avec elle-même n'a pas de sens.
    DELETE FROM partnerships p WHERE upper(p.from_entity_type::text) = 'COMPANY' AND upper(p.to_entity_type::text) = 'COMPANY'
      AND p.from_entity_id::text = _keep::text AND p.to_entity_id::text = _keep::text;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN v_counts := v_counts || jsonb_build_object('partnerships.self_removed', n); END IF;
    DELETE FROM trust_edges e WHERE upper(e.from_node_type::text) = 'COMPANY' AND upper(e.to_node_type::text) = 'COMPANY'
      AND e.from_node_id::text = _keep::text AND e.to_node_id::text = _keep::text;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN v_counts := v_counts || jsonb_build_object('trust_edges.self_removed', n); END IF;

    -- i. Index de recherche : la fiche fusionnée en sort (la fiche gardée y est déjà).
    DELETE FROM search_index s WHERE upper(s.entity_type::text) = 'COMPANY' AND s.entity_id::text = v_drop::text;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN v_counts := v_counts || jsonb_build_object('search_index.removed', n); END IF;

    -- j. La fiche fusionnée : supprimée, et sa page mène à la fiche gardée.
    UPDATE companies SET is_deleted = true, deleted_at = coalesce(deleted_at, now()), merged_into_id = _keep
    WHERE id = v_drop;
    INSERT INTO company_merges (kept_company_id, dropped_company_id, dropped_name, merged_by, counts)
    VALUES (_keep, v_drop, d.name, v_uid, v_counts);
    v_all := v_all || jsonb_build_object(v_drop::text, v_counts);
  END LOOP;

  -- Une fiche sans gestionnaire qui reçoit un responsable n'attend plus d'être revendiquée.
  UPDATE companies k SET awaiting_claim = false
  WHERE k.id = _keep AND k.awaiting_claim
    AND EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = _keep AND upper(m.role::text) IN ('ADMIN', 'OWNER'));

  PERFORM set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  PERFORM set_config('request.jwt.claim.sub', coalesce(v_claim_sub, ''), true);

  RETURN jsonb_build_object('kept', _keep, 'dropped', to_jsonb(v_drops), 'counts', v_all);
END $$;
REVOKE ALL ON FUNCTION public.admin_merge_companies(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_merge_companies(uuid, uuid[]) TO authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Les doublons probables : même nom normalisé (norm_entity_name : minuscules, sans accents ni ponctuation) ou
--    même site (site_host, qui ignore les réseaux sociaux). Un même ensemble trouvé par les deux n'apparaît qu'une fois.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_company_duplicates()
RETURNS TABLE (group_key text, reason text, id uuid, name text, created_at timestamptz, logo_url text,
  website_url text, member_count integer, topic_count integer, has_money_refs boolean, money_ref text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs de la plateforme' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH live AS (
    SELECT c.id AS cid, c.name AS cname, c.created_at AS ccreated, c.logo_url AS clogo, c.website_url AS csite,
      public.norm_entity_name(c.name) AS n, public.site_host(c.website_url) AS h
    FROM companies c
    WHERE NOT c.is_deleted AND c.merged_into_id IS NULL
  ),
  keys AS (
    SELECT 'name:' || l.n AS k, 'name'::text AS why, l.cid FROM live l WHERE length(l.n) >= 2
    UNION ALL
    SELECT 'site:' || l.h, 'site'::text, l.cid FROM live l WHERE l.h IS NOT NULL
  ),
  groups AS (
    SELECT ks.k, min(ks.why) AS why, array_agg(ks.cid ORDER BY ks.cid) AS ids
    FROM keys ks GROUP BY ks.k HAVING count(*) > 1
  ),
  uniq AS (
    SELECT DISTINCT ON (g.ids) g.k, g.why, g.ids FROM groups g ORDER BY g.ids, g.why, g.k
  ),
  picked AS (SELECT u.k, u.why, u.ids FROM uniq u ORDER BY u.k LIMIT 200)
  SELECT p.k, p.why, l.cid, l.cname::text, l.ccreated, l.clogo::text, l.csite::text,
    (SELECT count(*) FROM company_members m WHERE m.company_id = l.cid)::integer,
    (SELECT count(*) FROM company_topics t WHERE t.company_id = l.cid)::integer,
    mr.ref IS NOT NULL, mr.ref
  FROM picked p
  CROSS JOIN LATERAL unnest(p.ids) AS x(cid)
  JOIN live l ON l.cid = x.cid
  CROSS JOIN LATERAL (SELECT public.company_money_ref(l.cid) AS ref) mr
  ORDER BY p.k, l.ccreated;
END $$;
REVOKE ALL ON FUNCTION public.admin_company_duplicates() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_company_duplicates() TO authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Où mène une fiche fusionnée : la fiche gardée au bout de la chaîne (5 étapes au plus), NULL sinon. Ne dit
--    rien d'autre qu'un identifiant de fiche publique : lisible sans compte, pour la redirection de la page.
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.company_merged_into(_id uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cur uuid := _id;
  v_next uuid;
  i integer := 0;
BEGIN
  LOOP
    SELECT c.merged_into_id INTO v_next FROM companies c WHERE c.id = v_cur;
    EXIT WHEN v_next IS NULL OR i >= 5;
    v_cur := v_next;
    i := i + 1;
  END LOOP;
  IF v_cur = _id THEN RETURN NULL; END IF;
  RETURN v_cur;
END $$;
REVOKE ALL ON FUNCTION public.company_merged_into(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.company_merged_into(uuid) TO anon, authenticated;
