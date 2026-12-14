-- Transformer une organisation qui a des membres en guilde échouait (compte rendu de Lovable, 2026-12-14) :
-- admin_company_to_guild vide les claims de l'appelant (comme la fusion d'organisations) pour passer les gardes
-- réservées au code serveur, puis ajoute les membres à guild_members ; le déclencheur xp_on_guild_join appelait alors
-- grant_user_xp, qui refuse sans personne connectée (« Not authenticated »), et toute la transformation était annulée.
-- Ces personnes n'ont pas rejoint la guilde (la transformation n'écrit déjà pas d'entrée « a rejoint » dans les fils) :
-- pas d'XP d'arrivée quand les claims ont été vidés exprès (chaîne vide, posée par set_config). Les autres cas ne
-- changent pas : une personne connectée reçoit ses XP, le code serveur (claims service_role) et l'éditeur SQL
-- (claims absents, NULL) se comportent comme avant.
-- L'aperçu n'annonce plus org_type = 'other', valeur par défaut, comme un champ perdu.
-- Annulation : supabase/rollbacks/20270118200000_company_to_guild_member_xp.sql.

CREATE OR REPLACE FUNCTION public.xp_on_guild_join()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF current_setting('request.jwt.claims', true) = '' AND coalesce(current_setting('request.jwt.claim.sub', true), '') = '' THEN
    RETURN NEW;
  END IF;
  PERFORM public.grant_user_xp(NEW.user_id, 'GUILD_JOINED', 2, NULL, NULL, 'guild', NEW.guild_id::text);
  RETURN NEW;
END;
$$;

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
  -- 'other' est la valeur par défaut de la colonne : ce n'est pas une information perdue.
  IF nullif(btrim(c.org_type), '') IS NOT NULL AND c.org_type <> 'other' THEN v_fields := v_fields || 'org_type'::text; END IF;
  IF nullif(btrim(c.scale_category), '') IS NOT NULL THEN v_fields := v_fields || 'scale_category'::text; END IF;
  IF coalesce(cardinality(c.collaboration_interests), 0) > 0 THEN v_fields := v_fields || 'collaboration_interests'::text; END IF;
  IF c.contact_user_id IS NOT NULL THEN v_fields := v_fields || 'contact_user_id'::text; END IF;
  IF coalesce(c.is_verified, false) THEN v_fields := v_fields || 'is_verified'::text; END IF;
  IF c.added_by_guild_id IS NOT NULL THEN v_fields := v_fields || 'added_by_guild_id'::text; END IF;

  RETURN jsonb_build_object('moves', v_moves, 'stays', v_stays, 'unmapped_fields', to_jsonb(v_fields));
END $$;
REVOKE ALL ON FUNCTION public.company_to_guild_inventory(uuid) FROM PUBLIC, anon, authenticated;
