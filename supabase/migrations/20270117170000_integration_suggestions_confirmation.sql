-- Suggestions aux responsables d'une fiche, confirmation des guildes intégrées et origine IA (décisions de PA du
-- 2026-12-10, demande du 2026-12-14).
--
-- 1. Suggestions de modification. Une personne (ou son assistant, par le MCP) propose de changer la fiche publique
--    d'une guilde, d'une organisation ou d'une quête qu'elle ne gère pas : un assistant voulait compléter la page d'un
--    département qu'il n'administre pas, et ne pouvait qu'échouer. Les champs sont ceux que update_entity modifie
--    (src/lib/mcp/entityProfiles.ts), avec les mêmes refus : jamais les soldes, les rôles, la visibilité, du texte de
--    remplissage ni une image générée. La suggestion arrive dans « À traiter » des responsables de la fiche ; une
--    suggestion acceptée s'écrit avec les droits de la personne qui accepte (decide_entity_edit est SECURITY INVOKER :
--    la base refuse ce que sa propre modification refuserait).
-- 2. Confirmation par une deuxième personne. Une guilde créée par un dossier d'intégration reste « intégrée par un
--    membre, à confirmer » jusqu'à ce qu'un autre membre de la guilde ou un admin de la plateforme confirme, jamais la
--    personne qui l'a intégrée. Elle reste visible et ouverte pendant ce temps (décision du 2026-12-10).
-- 3. Origine IA. Une guilde, une organisation ou une quête créée par un dossier porte la mention « Préparé avec un
--    assistant IA ». integration_records n'est lu que par la personne qui a validé et les admins : integration_origins
--    n'en garde que le type et l'id de chaque fiche créée, lisibles par qui voit la fiche.

-- ── 3. Fiches créées par un dossier ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.integration_origins (
  entity_type text NOT NULL CHECK (entity_type IN ('GUILD', 'COMPANY', 'QUEST')),
  entity_id uuid NOT NULL,
  record_id uuid NOT NULL REFERENCES public.integration_records(id) ON DELETE CASCADE,
  -- Guildes seulement : à confirmer par une deuxième personne.
  awaiting_confirmation boolean NOT NULL DEFAULT false,
  confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, entity_id)
);
COMMENT ON TABLE public.integration_origins IS
  'Fiches créées par un dossier d''intégration (mention « Préparé avec un assistant IA »), tirées de integration_records par déclencheur. Lisibles par qui voit la fiche : type, id, attente de confirmation et date seulement.';
CREATE INDEX IF NOT EXISTS integration_origins_record_idx ON public.integration_origins (record_id);

ALTER TABLE public.integration_origins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.integration_origins FROM PUBLIC, anon, authenticated;
-- Jamais record_id ni confirmed_by : la trace et les personnes restent dans integration_records.
GRANT SELECT (entity_type, entity_id, awaiting_confirmation, created_at) ON public.integration_origins TO anon, authenticated;
GRANT ALL ON public.integration_origins TO service_role;
-- La sous-requête lit la fiche avec les droits de la personne : une quête cachée ou une guilde supprimée reste cachée.
DROP POLICY IF EXISTS "Integration origins: whoever sees the entity" ON public.integration_origins;
CREATE POLICY "Integration origins: whoever sees the entity" ON public.integration_origins FOR SELECT TO anon, authenticated
  USING (CASE integration_origins.entity_type
    WHEN 'GUILD' THEN EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = integration_origins.entity_id)
    WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM public.companies c WHERE c.id = integration_origins.entity_id)
    WHEN 'QUEST' THEN EXISTS (SELECT 1 FROM public.quests q WHERE q.id = integration_origins.entity_id)
    ELSE false END);

-- Un id lu dans la liste des créations (écrite par la page) : texte d'uuid valide, sinon NULL.
CREATE OR REPLACE FUNCTION public.integration_uuid(p text)
RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p::uuid END
$$;

-- Ce qu'un dossier a créé. La liste vient de la page : on ne garde que les fiches créées par la personne qui valide,
-- dans les 31 jours qui précèdent (durée de vie d'un dossier), pour qu'on ne puisse pas marquer la fiche d'un autre.
CREATE OR REPLACE FUNCTION public.integration_record_origins(r public.integration_records)
RETURNS TABLE (entity_type text, entity_id uuid, awaiting boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH c AS (
    -- La guilde porteuse, créée par ce dossier.
    SELECT 'GUILD'::text AS t, r.guild_id AS id WHERE r.guild_created AND r.guild_id IS NOT NULL
    -- Lieux et collectifs du dossier devenus des guildes.
    UNION SELECT 'GUILD', public.integration_uuid(pg.v->>'id')
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.created->'project_guilds') = 'array' THEN r.created->'project_guilds' ELSE '[]'::jsonb END) AS pg(v)
    -- L'organisation porteuse, créée (et non reliée) par ce dossier.
    UNION SELECT 'COMPANY', public.integration_uuid(r.created->'company'->>'id')
      WHERE jsonb_typeof(r.created->'company') = 'object' AND r.created->'company'->>'created' = 'true'
    -- Fiches d'acteurs créées sans gestionnaire.
    UNION SELECT 'COMPANY', public.integration_uuid(a.v->>'created')
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.created->'actors') = 'array' THEN r.created->'actors' ELSE '[]'::jsonb END) AS a(v)
      WHERE jsonb_typeof(a.v->'created') = 'string'
    -- Quêtes créées (les quêtes seulement reliées sont dans « linked »).
    UNION SELECT 'QUEST', public.integration_uuid(q.v->>'id')
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.created->'quests') = 'array' THEN r.created->'quests' ELSE '[]'::jsonb END) AS q(v)
  )
  SELECT c.t, c.id, c.t = 'GUILD'
  FROM c
  WHERE c.id IS NOT NULL AND CASE c.t
    WHEN 'GUILD' THEN EXISTS (SELECT 1 FROM guilds g WHERE g.id = c.id AND g.created_by_user_id = r.validated_by
                                AND g.created_at BETWEEN r.validated_at - interval '31 days' AND r.validated_at + interval '5 minutes')
    WHEN 'QUEST' THEN EXISTS (SELECT 1 FROM quests qu WHERE qu.id = c.id AND qu.created_by_user_id = r.validated_by
                                AND qu.created_at BETWEEN r.validated_at - interval '31 days' AND r.validated_at + interval '5 minutes')
    -- Une organisation n'a pas d'auteur : la personne l'administre, ou l'a ajoutée comme fiche d'acteur.
    WHEN 'COMPANY' THEN EXISTS (SELECT 1 FROM companies co WHERE co.id = c.id
                                AND co.created_at BETWEEN r.validated_at - interval '31 days' AND r.validated_at + interval '5 minutes'
                                AND (public.is_company_admin(co.id, r.validated_by)
                                     OR EXISTS (SELECT 1 FROM actor_company_origins o WHERE o.company_id = co.id AND o.user_id = r.validated_by)))
    ELSE false END
$$;
REVOKE ALL ON FUNCTION public.integration_record_origins(public.integration_records) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.integration_records_origins_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Une erreur ici ne doit jamais faire échouer une validation : la mention n'est qu'une indication.
  BEGIN
    INSERT INTO integration_origins (entity_type, entity_id, record_id, awaiting_confirmation)
    SELECT o.entity_type, o.entity_id, NEW.id, o.awaiting FROM public.integration_record_origins(NEW) o
    ON CONFLICT (entity_type, entity_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'integration_origins non remplie pour % : %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.integration_records_origins_trigger() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS integration_records_origins ON public.integration_records;
CREATE TRIGGER integration_records_origins AFTER INSERT ON public.integration_records
  FOR EACH ROW EXECUTE FUNCTION public.integration_records_origins_trigger();

-- Les intégrations déjà validées. Une guilde porteuse déjà confirmée (integration_records.confirmed_by) le reste.
INSERT INTO public.integration_origins (entity_type, entity_id, record_id, awaiting_confirmation, confirmed_by, confirmed_at, created_at)
SELECT o.entity_type, o.entity_id, r.id,
  o.awaiting AND NOT (r.confirmed_by IS NOT NULL AND o.entity_id = r.guild_id),
  CASE WHEN o.entity_id = r.guild_id THEN r.confirmed_by END,
  CASE WHEN o.entity_id = r.guild_id THEN r.confirmed_at END,
  r.validated_at
FROM public.integration_records r
CROSS JOIN LATERAL public.integration_record_origins(r) o
ORDER BY r.validated_at
ON CONFLICT (entity_type, entity_id) DO NOTHING;

-- ── 2. Confirmer une guilde intégrée ─────────────────────────────────────────────────────────────────────────
-- Un autre membre de la guilde (inscrit, ou niveau 2 et plus) ou un admin de la plateforme ; jamais qui l'a intégrée.
CREATE OR REPLACE FUNCTION public.confirm_integrated_guild(p_guild_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  o integration_origins%ROWTYPE;
  v_validator uuid;
  v_creator uuid;
  v_guild text;
  v_actor text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO o FROM integration_origins WHERE entity_type = 'GUILD' AND entity_id = p_guild_id FOR UPDATE;
  IF o.entity_id IS NULL THEN RAISE EXCEPTION 'Cette guilde n''attend pas de confirmation' USING ERRCODE = 'P0002'; END IF;
  IF NOT o.awaiting_confirmation THEN RETURN false; END IF;
  SELECT g.name, g.created_by_user_id INTO v_guild, v_creator FROM guilds g WHERE g.id = p_guild_id AND NOT coalesce(g.is_deleted, false);
  IF v_guild IS NULL THEN RAISE EXCEPTION 'Guilde introuvable' USING ERRCODE = 'P0002'; END IF;
  SELECT r.validated_by INTO v_validator FROM integration_records r WHERE r.id = o.record_id;
  IF v_uid = v_validator OR v_uid = v_creator THEN
    RAISE EXCEPTION 'Une deuxième personne confirme la guilde, pas celle qui l''a intégrée' USING ERRCODE = '42501';
  END IF;
  IF NOT (EXISTS (SELECT 1 FROM guild_members gm WHERE gm.guild_id = p_guild_id AND gm.user_id = v_uid)
          OR public.guild_member_level(p_guild_id, v_uid) >= 2
          OR public.is_platform_superadmin(v_uid)) THEN
    RAISE EXCEPTION 'Seuls les membres de la guilde la confirment' USING ERRCODE = '42501';
  END IF;

  UPDATE integration_origins SET awaiting_confirmation = false, confirmed_by = v_uid, confirmed_at = now()
    WHERE entity_type = 'GUILD' AND entity_id = p_guild_id;
  UPDATE integration_records SET confirmed_by = v_uid, confirmed_at = now()
    WHERE id = o.record_id AND guild_id = p_guild_id AND confirmed_by IS NULL;

  SELECT coalesce(nullif(btrim(name), ''), 'Un membre') INTO v_actor FROM profiles WHERE user_id = v_uid;
  PERFORM public.notification_write(v_uid, coalesce(v_validator, v_creator), 'INTEGRATED_GUILD_CONFIRMED', 'integratedGuildConfirmed',
    jsonb_build_object('actor', coalesce(v_actor, 'Un membre'), 'guild', v_guild),
    'GUILD', p_guild_id::text, '/guilds/' || p_guild_id::text, jsonb_build_object('sourceId', p_guild_id));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.confirm_integrated_guild(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_integrated_guild(uuid) TO authenticated;

-- ── 1. Suggestions de modification ───────────────────────────────────────────────────────────────────────────
-- Table et champs modifiables : ceux de ENTITY_SPECS (src/lib/mcp/entityProfiles.ts), comparés par un test.
CREATE OR REPLACE FUNCTION public.entity_edit_table(p_type text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_type WHEN 'GUILD' THEN 'guilds' WHEN 'COMPANY' THEN 'companies' WHEN 'QUEST' THEN 'quests' END
$$;

CREATE OR REPLACE FUNCTION public.entity_edit_fields(p_type text)
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_type
    WHEN 'GUILD' THEN ARRAY['name', 'description', 'logo_url', 'banner_url', 'website_url', 'linkedin_url', 'twitter_url', 'instagram_url']
    WHEN 'COMPANY' THEN ARRAY['name', 'description', 'mission_statement', 'sector', 'logo_url', 'banner_url', 'website_url', 'linkedin_url', 'twitter_url', 'instagram_url']
    WHEN 'QUEST' THEN ARRAY['title', 'description', 'cover_image_url', 'website_url']
  END
$$;

CREATE OR REPLACE FUNCTION public.entity_edit_link(p_type text, p_id uuid)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_type WHEN 'GUILD' THEN '/guilds/' WHEN 'COMPANY' THEN '/companies/' ELSE '/quests/' END || p_id::text
$$;

GRANT EXECUTE ON FUNCTION public.entity_edit_table(text), public.entity_edit_fields(text), public.entity_edit_link(text, uuid)
  TO authenticated, service_role;

-- Ce qui ne va pas dans des changements déjà nettoyés (texte rogné, vide → null), ou NULL : les règles de
-- valueProblem / pickPatch côté MCP.
CREATE OR REPLACE FUNCTION public.entity_edit_problem(p_type text, p_changes jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  kv record;
  v text;
BEGIN
  IF public.entity_edit_fields(p_type) IS NULL THEN RETURN 'Type de fiche inconnu'; END IF;
  IF p_changes IS NULL OR jsonb_typeof(p_changes) <> 'object' OR p_changes = '{}'::jsonb THEN RETURN 'Aucun changement proposé'; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each(p_changes) e LOOP
    IF NOT kv.key = ANY (public.entity_edit_fields(p_type)) THEN
      RETURN kv.key || ' : champ non modifiable (' || array_to_string(public.entity_edit_fields(p_type), ', ') || ')';
    END IF;
    IF jsonb_typeof(kv.value) = 'null' THEN
      IF kv.key IN ('name', 'title') THEN RETURN kv.key || ' : ne peut pas être vide'; END IF;
      CONTINUE;
    END IF;
    IF jsonb_typeof(kv.value) <> 'string' THEN RETURN kv.key || ' : texte ou null attendu'; END IF;
    v := kv.value #>> '{}';
    IF char_length(v) > 10000 THEN RETURN kv.key || ' : plus de 10 000 caractères'; END IF;
    -- Texte de remplissage et images générées : recopiés dans chaque carte, recherche et flux (AGENTS.md).
    IF v ~* '(en cours de compl[ée]tion|fiche en cours|lorem ipsum|à compléter|a completer|to be completed|coming soon|placeholder)' THEN
      RETURN kv.key || ' : texte de remplissage, laisser vide plutôt';
    END IF;
    IF kv.key LIKE '%\_url' THEN
      IF v !~* '^https://[^[:space:]]+$' THEN RETURN kv.key || ' : adresse https:// attendue'; END IF;
      IF v ~* '(dicebear|ui-avatars\.com|robohash|placehold|via\.placeholder)' THEN RETURN kv.key || ' : image générée, laisser vide plutôt'; END IF;
    END IF;
  END LOOP;
  RETURN NULL;
END $$;

GRANT EXECUTE ON FUNCTION public.entity_edit_problem(text, jsonb) TO authenticated, service_role;

-- Qui décide d'une suggestion : les admins de la guilde, de l'organisation, les responsables de la quête. Pas les
-- admins de la plateforme, qui ne reçoivent pas toutes les suggestions du site.
CREATE OR REPLACE FUNCTION public.entity_edit_can_decide(p_type text, p_id uuid, p_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_uid IS NOT NULL AND coalesce(CASE p_type
    WHEN 'GUILD' THEN public.is_guild_admin(p_id, p_uid)
    WHEN 'COMPANY' THEN public.is_company_admin(p_id, p_uid)
    WHEN 'QUEST' THEN public.is_quest_admin(p_id, p_uid)
  END, false)
$$;
REVOKE ALL ON FUNCTION public.entity_edit_can_decide(text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entity_edit_can_decide(text, uuid, uuid) TO authenticated;

-- Qui prévenir : les responsables directs (admins de la guilde ou de ses entités administratrices, admins de
-- l'organisation, créateur et leads de la quête) ; pour une quête sans responsable direct, les admins de sa guilde.
CREATE OR REPLACE FUNCTION public.entity_edit_recipients(p_type text, p_id uuid)
RETURNS uuid[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid[];
BEGIN
  SELECT array_agg(DISTINCT c.uid) INTO v FROM (
    SELECT gm.user_id AS uid FROM guild_members gm
      WHERE p_type = 'GUILD' AND gm.guild_id = p_id AND upper(gm.role::text) = 'ADMIN'
    UNION SELECT gm.user_id FROM guild_admin_entities e JOIN guild_members gm ON gm.guild_id = e.entity_id
      WHERE p_type = 'GUILD' AND e.guild_id = p_id AND e.entity_type = 'GUILD' AND upper(gm.role::text) = 'ADMIN'
    UNION SELECT cm.user_id FROM guild_admin_entities e JOIN company_members cm ON cm.company_id = e.entity_id
      WHERE p_type = 'GUILD' AND e.guild_id = p_id AND e.entity_type = 'COMPANY' AND upper(cm.role::text) IN ('ADMIN', 'OWNER')
    UNION SELECT cm.user_id FROM company_members cm
      WHERE p_type = 'COMPANY' AND cm.company_id = p_id AND upper(cm.role::text) IN ('ADMIN', 'OWNER')
    UNION SELECT q.created_by_user_id FROM quests q WHERE p_type = 'QUEST' AND q.id = p_id
    UNION SELECT qp.user_id FROM quest_participants qp WHERE p_type = 'QUEST' AND qp.quest_id = p_id
  ) c
  WHERE c.uid IS NOT NULL AND public.entity_edit_can_decide(p_type, p_id, c.uid);
  IF v IS NULL AND p_type = 'QUEST' THEN
    SELECT array_agg(DISTINCT gm.user_id) INTO v
    FROM guild_members gm
    WHERE gm.guild_id = public.quest_primary_guild(p_id) AND upper(gm.role::text) = 'ADMIN'
      AND public.entity_edit_can_decide('QUEST', p_id, gm.user_id);
  END IF;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.entity_edit_recipients(text, uuid) FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.entity_edit_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('GUILD', 'COMPANY', 'QUEST')),
  entity_id uuid NOT NULL,
  suggested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  changes jsonb NOT NULL CHECK (jsonb_typeof(changes) = 'object' AND octet_length(changes::text) <= 60000),
  reason text CHECK (reason IS NULL OR char_length(reason) <= 1000),
  assistant text CHECK (assistant IS NULL OR char_length(assistant) <= 80),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  decision_note text CHECK (decision_note IS NULL OR char_length(decision_note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.entity_edit_suggestions IS
  'Modifications de fiche publique (guilde, organisation, quête) proposées à ses responsables par quelqu''un qui ne la gère pas. Écrites seulement par suggest_entity_edit et decide_entity_edit (entity_edit_close).';
CREATE INDEX IF NOT EXISTS entity_edit_suggestions_entity_idx ON public.entity_edit_suggestions (entity_type, entity_id, status);
CREATE INDEX IF NOT EXISTS entity_edit_suggestions_author_idx ON public.entity_edit_suggestions (suggested_by, created_at DESC);

ALTER TABLE public.entity_edit_suggestions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.entity_edit_suggestions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.entity_edit_suggestions TO authenticated;
GRANT ALL ON public.entity_edit_suggestions TO service_role;
DROP POLICY IF EXISTS "Edit suggestions: author and entity admins read" ON public.entity_edit_suggestions;
CREATE POLICY "Edit suggestions: author and entity admins read" ON public.entity_edit_suggestions FOR SELECT TO authenticated
  USING (suggested_by = (SELECT auth.uid()) OR public.entity_edit_can_decide(entity_type, entity_id, (SELECT auth.uid())));

-- Suggérer : la personne voit la fiche et ne la gère pas ; 5 suggestions en attente au plus par fiche, 20 par jour.
CREATE OR REPLACE FUNCTION public.suggest_entity_edit(
  p_entity_type text, p_entity_id uuid, p_changes jsonb, p_reason text DEFAULT NULL, p_assistant text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_type text := CASE upper(btrim(coalesce(p_entity_type, ''))) WHEN 'ORGANISATION' THEN 'COMPANY' WHEN 'ORGANIZATION' THEN 'COMPANY'
                   ELSE upper(btrim(coalesce(p_entity_type, ''))) END;
  v_clean jsonb := '{}'::jsonb;
  v_problem text;
  v_row jsonb;
  v_actor text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_recipients uuid[];
  v_id uuid;
  kv record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF public.entity_edit_table(v_type) IS NULL THEN RAISE EXCEPTION 'Type de fiche inconnu (guild, organisation, quest)' USING ERRCODE = '22023'; END IF;
  IF p_changes IS NULL OR jsonb_typeof(p_changes) <> 'object' THEN RAISE EXCEPTION 'Aucun changement proposé' USING ERRCODE = '22023'; END IF;
  -- Comme pickPatch : texte rogné, chaîne vide → null.
  FOR kv IN SELECT e.key, e.value FROM jsonb_each(p_changes) e LOOP
    v_clean := v_clean || jsonb_build_object(kv.key, CASE
      WHEN jsonb_typeof(kv.value) = 'string' THEN to_jsonb(nullif(btrim(kv.value #>> '{}'), ''))
      ELSE kv.value END);
  END LOOP;
  v_problem := public.entity_edit_problem(v_type, v_clean);
  IF v_problem IS NOT NULL THEN RAISE EXCEPTION '%', v_problem USING ERRCODE = '22023'; END IF;
  IF v_reason IS NOT NULL AND char_length(v_reason) > 1000 THEN RAISE EXCEPTION 'Raison trop longue (1 000 caractères au plus)' USING ERRCODE = '22023'; END IF;

  -- La fiche, encore en ligne, et visible pour la personne quand c'est une quête.
  EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE t.id = $1 AND NOT coalesce(t.is_deleted, false)', public.entity_edit_table(v_type))
    INTO v_row USING p_entity_id;
  IF v_row IS NULL
     OR coalesce((v_row->>'is_draft')::boolean, false)
     OR (v_type = 'QUEST' AND public.quest_access_level(p_entity_id, v_uid) = 'none') THEN
    RAISE EXCEPTION 'Fiche introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF public.entity_edit_can_decide(v_type, p_entity_id, v_uid) THEN
    RAISE EXCEPTION 'Vous gérez cette fiche : modifiez-la directement' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_each(v_clean) e WHERE (v_row->>e.key) IS DISTINCT FROM (v_clean->>e.key)) THEN
    RAISE EXCEPTION 'La fiche porte déjà ces valeurs' USING ERRCODE = '22023';
  END IF;
  v_recipients := public.entity_edit_recipients(v_type, p_entity_id);
  IF v_recipients IS NULL THEN
    RAISE EXCEPTION 'Cette fiche n''a pas encore de responsable à qui suggérer une modification' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM entity_edit_suggestions WHERE suggested_by = v_uid AND entity_type = v_type
      AND entity_id = p_entity_id AND status = 'pending') >= 5 THEN
    RAISE EXCEPTION 'Cinq suggestions attendent déjà la décision des responsables de cette fiche' USING ERRCODE = '54000';
  END IF;
  IF (SELECT count(*) FROM entity_edit_suggestions WHERE suggested_by = v_uid AND created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'Vingt suggestions aujourd''hui : reprenez demain' USING ERRCODE = '54000';
  END IF;
  IF EXISTS (SELECT 1 FROM entity_edit_suggestions WHERE suggested_by = v_uid AND entity_type = v_type
             AND entity_id = p_entity_id AND status = 'pending' AND changes = v_clean) THEN
    RAISE EXCEPTION 'Cette suggestion attend déjà leur décision' USING ERRCODE = '23505';
  END IF;

  INSERT INTO entity_edit_suggestions (entity_type, entity_id, suggested_by, changes, reason, assistant)
  VALUES (v_type, p_entity_id, v_uid, v_clean, v_reason, nullif(left(btrim(coalesce(p_assistant, '')), 80), ''))
  RETURNING id INTO v_id;

  SELECT coalesce(nullif(btrim(name), ''), 'Un membre') INTO v_actor FROM profiles WHERE user_id = v_uid;
  PERFORM public.notification_broadcast(v_uid, v_recipients, 'ENTITY_EDIT_SUGGESTED', 'entityEditSuggested',
    jsonb_build_object('actor', coalesce(v_actor, 'Un membre'), 'entity', coalesce(v_row->>'name', v_row->>'title', '')),
    v_type, p_entity_id::text, public.entity_edit_link(v_type, p_entity_id) || '#suggestions', jsonb_build_object('sourceId', v_id));
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.suggest_entity_edit(text, uuid, jsonb, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.suggest_entity_edit(text, uuid, jsonb, text, text) TO authenticated;

-- Clore une suggestion : un responsable de la fiche. Acceptée seulement si la fiche porte déjà les valeurs proposées
-- (decide_entity_edit vient de les écrire avec les droits de ce responsable) ; prévient l'auteur.
CREATE OR REPLACE FUNCTION public.entity_edit_close(p_suggestion_id uuid, p_accept boolean, p_note text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  s entity_edit_suggestions%ROWTYPE;
  v_row jsonb;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_accept boolean := coalesce(p_accept, false);
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO s FROM entity_edit_suggestions WHERE id = p_suggestion_id FOR UPDATE;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Suggestion introuvable' USING ERRCODE = 'P0002'; END IF;
  IF s.status <> 'pending' THEN RAISE EXCEPTION 'Cette suggestion a déjà été traitée' USING ERRCODE = '22023'; END IF;
  IF NOT public.entity_edit_can_decide(s.entity_type, s.entity_id, v_uid) THEN
    RAISE EXCEPTION 'Seuls les responsables de la fiche décident d''une suggestion' USING ERRCODE = '42501';
  END IF;
  IF v_note IS NOT NULL AND char_length(v_note) > 1000 THEN RAISE EXCEPTION 'Message trop long' USING ERRCODE = '22023'; END IF;
  EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE t.id = $1', public.entity_edit_table(s.entity_type)) INTO v_row USING s.entity_id;
  IF v_row IS NULL THEN RAISE EXCEPTION 'Fiche introuvable' USING ERRCODE = 'P0002'; END IF;
  IF v_accept AND EXISTS (SELECT 1 FROM jsonb_each(s.changes) e WHERE (v_row->>e.key) IS DISTINCT FROM (s.changes->>e.key)) THEN
    RAISE EXCEPTION 'La fiche ne porte pas les valeurs proposées : accepter passe par decide_entity_edit' USING ERRCODE = '22023';
  END IF;

  UPDATE entity_edit_suggestions
    SET status = CASE WHEN v_accept THEN 'accepted' ELSE 'declined' END, decided_by = v_uid, decided_at = now(), decision_note = v_note
    WHERE id = s.id;
  PERFORM public.notification_write(v_uid, s.suggested_by,
    CASE WHEN v_accept THEN 'ENTITY_EDIT_ACCEPTED' ELSE 'ENTITY_EDIT_DECLINED' END,
    CASE WHEN v_accept THEN 'entityEditAccepted' ELSE 'entityEditDeclined' END,
    jsonb_build_object('entity', coalesce(v_row->>'name', v_row->>'title', ''), 'note', coalesce(v_note, '')),
    s.entity_type, s.entity_id::text, public.entity_edit_link(s.entity_type, s.entity_id), jsonb_build_object('sourceId', s.id));
  RETURN CASE WHEN v_accept THEN 'accepted' ELSE 'declined' END;
END $$;
REVOKE ALL ON FUNCTION public.entity_edit_close(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entity_edit_close(uuid, boolean, text) TO authenticated;

-- Décider : SECURITY INVOKER, pour qu'une suggestion acceptée s'écrive avec les droits de la personne qui l'accepte,
-- politiques de mise à jour et gardes comprises ; une ligne non modifiée est un refus, jamais un succès.
CREATE OR REPLACE FUNCTION public.decide_entity_edit(p_suggestion_id uuid, p_accept boolean, p_note text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  s record;
  v_problem text;
  v_sets text;
  v_n integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT es.id, es.entity_type, es.entity_id, es.changes, es.status INTO s
    FROM entity_edit_suggestions es WHERE es.id = p_suggestion_id;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Suggestion introuvable' USING ERRCODE = 'P0002'; END IF;
  IF s.status <> 'pending' THEN RAISE EXCEPTION 'Cette suggestion a déjà été traitée' USING ERRCODE = '22023'; END IF;
  IF coalesce(p_accept, false) THEN
    IF NOT public.entity_edit_can_decide(s.entity_type, s.entity_id, auth.uid()) THEN
      RAISE EXCEPTION 'Seuls les responsables de la fiche décident d''une suggestion' USING ERRCODE = '42501';
    END IF;
    -- Revérifiée : la liste des champs a pu changer depuis la suggestion.
    v_problem := public.entity_edit_problem(s.entity_type, s.changes);
    IF v_problem IS NOT NULL THEN RAISE EXCEPTION '%', v_problem USING ERRCODE = '22023'; END IF;
    SELECT string_agg(format('%I = %L', e.key, e.value), ', ') INTO v_sets FROM jsonb_each_text(s.changes) e;
    EXECUTE format('UPDATE public.%I SET %s WHERE id = $1', public.entity_edit_table(s.entity_type), v_sets) USING s.entity_id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n = 0 THEN
      RAISE EXCEPTION 'Vos droits ne permettent pas de modifier cette fiche' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN public.entity_edit_close(p_suggestion_id, p_accept, p_note);
END $$;
REVOKE ALL ON FUNCTION public.decide_entity_edit(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_entity_edit(uuid, boolean, text) TO authenticated;

-- ── Textes des notifications (repli français, en phase avec src/i18n/fr.json) ────────────────────────────────
-- Repris de 20270117090000 ; quatre clés ajoutées à la fin.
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
    ('integratedGuildConfirmed', 'Guilde confirmée', '{{actor}} confirme « {{guild}} », que vous avez intégrée')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

-- ── « À traiter » : les suggestions de modification, pour les responsables de la fiche ───────────────────────
-- Repris de 20270115200000 ; une branche ajoutée à la fin.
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
NOTIFY pgrst, 'reload schema';
