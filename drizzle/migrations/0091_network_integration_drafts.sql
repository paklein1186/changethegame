-- Intégration d'un réseau par son IA, lot 1 (docs/integration-reseau.md).
-- L'assistant de la personne dépose un dossier (format ctg-integration/0.1) par le connecteur MCP ;
-- la personne le vérifie sur /integrer/<id> et la page crée la guilde, ses quêtes et leurs besoins
-- avec les mêmes écritures qu'une création à la main. Décisions de PA du 2026-12-10 :
--   · un brouillon n'est lu que par la personne qui l'a déposé, 30 jours au plus, supprimé à la validation ;
--   · une guilde créée ainsi reste « intégrée par un membre » jusqu'à ce qu'une deuxième personne du réseau confirme
--     (integration_records.confirmed_by, confirmé dans un lot suivant) ;
--   · un réseau qui existe déjà n'est complété que par ses administrateurs.

-- ── Brouillons ────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.integration_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  org_key text NOT NULL,
  format text NOT NULL,
  assistant text,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
  CONSTRAINT integration_drafts_payload_object CHECK (jsonb_typeof(payload) = 'object'),
  CONSTRAINT integration_drafts_payload_size CHECK (octet_length(payload::text) <= 200000),
  CONSTRAINT integration_drafts_format CHECK (format ~ '^ctg-integration/0\.[0-9]+$'),
  CONSTRAINT integration_drafts_one_per_org UNIQUE (user_id, org_key)
);
COMMENT ON TABLE public.integration_drafts IS
  'Dossiers d''intégration déposés par l''assistant IA d''une personne. Lus et modifiés par elle seule, 30 jours au plus ; supprimés à la validation (finish_integration). Contiennent des extraits de documents internes : ne jamais les ouvrir à d''autres.';

ALTER TABLE public.integration_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.integration_drafts FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.integration_drafts TO authenticated;
-- La page de vérification ne réécrit que le contenu (corrections, avancement) : ni le propriétaire ni l'échéance.
GRANT UPDATE (payload, updated_at) ON public.integration_drafts TO authenticated;
GRANT ALL ON public.integration_drafts TO service_role;

DROP POLICY IF EXISTS "Integration drafts: owner reads" ON public.integration_drafts;
CREATE POLICY "Integration drafts: owner reads" ON public.integration_drafts FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND expires_at > now());
DROP POLICY IF EXISTS "Integration drafts: owner updates" ON public.integration_drafts;
CREATE POLICY "Integration drafts: owner updates" ON public.integration_drafts FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND expires_at > now()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Integration drafts: owner deletes" ON public.integration_drafts;
CREATE POLICY "Integration drafts: owner deletes" ON public.integration_drafts FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- Dépôt d'un dossier par l'assistant (outil MCP propose_integration). Un nouveau dossier pour la même
-- organisation remplace le précédent tant qu'il n'est pas validé. Le contrôle détaillé du format est fait
-- par l'outil (src/lib/integration/format.ts) ; la base refuse ce qui ne peut pas être un dossier.
CREATE OR REPLACE FUNCTION public.save_integration_draft(p_payload jsonb, p_assistant text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_payload #>> '{organisation,nom}', ''));
  v_key text;
  v_id uuid;
  v_quest jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'The dossier must be a JSON object' USING ERRCODE = '22023'; END IF;
  IF coalesce(p_payload ->> 'format', '') !~ '^ctg-integration/0\.[0-9]+$' THEN
    RAISE EXCEPTION 'Unknown format: call describe_integration_format' USING ERRCODE = '22023';
  END IF;
  IF v_name = '' OR length(v_name) > 200 THEN RAISE EXCEPTION 'organisation.nom is required (200 characters at most)' USING ERRCODE = '22023'; END IF;
  IF p_payload ? 'quetes' THEN
    IF jsonb_typeof(p_payload -> 'quetes') <> 'array' OR jsonb_array_length(p_payload -> 'quetes') > 30 THEN
      RAISE EXCEPTION 'quetes must be a list of 30 quests at most' USING ERRCODE = '22023';
    END IF;
    FOR v_quest IN SELECT * FROM jsonb_array_elements(p_payload -> 'quetes') LOOP
      IF btrim(coalesce(v_quest ->> 'titre', '')) = '' THEN RAISE EXCEPTION 'Every quest needs a titre' USING ERRCODE = '22023'; END IF;
      IF v_quest ? 'besoins' AND (jsonb_typeof(v_quest -> 'besoins') <> 'array' OR jsonb_array_length(v_quest -> 'besoins') > 20) THEN
        RAISE EXCEPTION 'besoins must be a list of 20 needs at most per quest' USING ERRCODE = '22023';
      END IF;
    END LOOP;
  END IF;
  IF octet_length(p_payload::text) > 200000 THEN RAISE EXCEPTION 'The dossier is larger than 200 KB' USING ERRCODE = '22023'; END IF;

  v_key := public.norm_entity_name(v_name);
  IF (SELECT count(*) FROM integration_drafts d WHERE d.user_id = v_uid AND d.org_key <> v_key AND d.expires_at > now()) >= 5 THEN
    RAISE EXCEPTION 'Five dossiers are already waiting for review: validate or delete one first' USING ERRCODE = '22023';
  END IF;

  INSERT INTO integration_drafts (user_id, org_key, format, assistant, payload)
  VALUES (v_uid, v_key, p_payload ->> 'format', left(nullif(btrim(p_assistant), ''), 60), p_payload - '_progress')
  ON CONFLICT (user_id, org_key) DO UPDATE
    SET format = EXCLUDED.format, assistant = coalesce(EXCLUDED.assistant, integration_drafts.assistant), payload = EXCLUDED.payload,
        updated_at = now(), expires_at = now() + interval '30 days'
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.save_integration_draft(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_integration_draft(jsonb, text) TO authenticated;

-- Guildes qui pourraient être ce réseau : même nom (sans accents ni casse) ou même site ; sinon des noms proches.
-- Lue avec les droits de la personne (les guildes en brouillon ou supprimées n'apparaissent pas).
CREATE OR REPLACE FUNCTION public.find_integration_matches(p_name text, p_website text DEFAULT NULL)
RETURNS TABLE (id uuid, name text, website_url text, town text, same boolean, i_am_admin boolean, claimable boolean)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH q AS (SELECT public.norm_entity_name(p_name) AS n, public.site_host(p_website) AS host),
  scored AS (
    SELECT g.id, g.name, g.website_url, g.auto_created_by_agent_id, g.claimed_at,
      (SELECT t.name FROM guild_territories gt JOIN territories t ON t.id = gt.territory_id
        WHERE gt.guild_id = g.id ORDER BY gt.is_primary DESC LIMIT 1) AS town,
      ((q.n <> '' AND public.norm_entity_name(g.name) = q.n) OR public.site_host(g.website_url) = q.host) IS TRUE AS same,
      length(q.n) >= 3 AND NOT EXISTS (
        SELECT 1 FROM unnest(string_to_array(q.n, ' ')) w WHERE length(w) > 2 AND position(w IN public.norm_entity_name(g.name)) = 0) AS alike
    FROM guilds g, q
    WHERE NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
  )
  SELECT s.id, s.name, s.website_url, s.town, s.same,
    public.is_guild_admin(s.id, auth.uid()),
    s.auto_created_by_agent_id IS NOT NULL AND s.claimed_at IS NULL
  FROM scored s WHERE s.same OR s.alike
  ORDER BY s.same DESC, length(s.name), s.name LIMIT 8
$$;
REVOKE ALL ON FUNCTION public.find_integration_matches(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_integration_matches(text, text) TO authenticated;

-- ── Traces d'intégration ──────────────────────────────────────────────────────────────────────
-- Ce qui a été créé à partir d'un dossier, par qui, avec quel assistant : jamais le contenu du dossier.
CREATE TABLE IF NOT EXISTS public.integration_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id uuid NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  validated_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  validated_at timestamptz NOT NULL DEFAULT now(),
  assistant text,
  format text NOT NULL,
  guild_created boolean NOT NULL DEFAULT false,
  created jsonb NOT NULL DEFAULT '{}'::jsonb,
  confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  confirmed_at timestamptz,
  CONSTRAINT integration_records_created_object CHECK (jsonb_typeof(created) = 'object')
);
COMMENT ON TABLE public.integration_records IS
  'Trace de chaque intégration validée : ids créés et leurs sources, assistant, personne qui a validé. Une guilde créée (guild_created) reste « intégrée par un membre » tant que confirmed_by est vide.';
CREATE INDEX IF NOT EXISTS integration_records_guild_idx ON public.integration_records (guild_id);

ALTER TABLE public.integration_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.integration_records FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.integration_records TO authenticated;
GRANT ALL ON public.integration_records TO service_role;
DROP POLICY IF EXISTS "Integration records: validator and guild admins read" ON public.integration_records;
CREATE POLICY "Integration records: validator and guild admins read" ON public.integration_records FOR SELECT TO authenticated
  USING (validated_by = auth.uid() OR public.is_guild_admin(guild_id, auth.uid()));

-- Fin de la validation : garde la trace et supprime le brouillon. Appelée par la page une fois tout créé.
CREATE OR REPLACE FUNCTION public.finish_integration(p_draft_id uuid, p_guild_id uuid, p_created jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  d integration_drafts%ROWTYPE;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO d FROM integration_drafts WHERE id = p_draft_id AND user_id = v_uid AND expires_at > now() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dossier introuvable' USING ERRCODE = '22023'; END IF;
  IF NOT public.is_guild_admin(p_guild_id, v_uid) THEN RAISE EXCEPTION 'Seuls les administrateurs de la guilde valident une intégration' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(coalesce(p_created, '{}'::jsonb)) <> 'object' OR octet_length(coalesce(p_created, '{}'::jsonb)::text) > 50000 THEN
    RAISE EXCEPTION 'Liste des créations invalide' USING ERRCODE = '22023';
  END IF;

  INSERT INTO integration_records (guild_id, validated_by, assistant, format, guild_created, created)
  VALUES (p_guild_id, v_uid, d.assistant, d.format,
    EXISTS (SELECT 1 FROM guilds g WHERE g.id = p_guild_id AND g.created_by_user_id = v_uid AND g.created_at >= d.created_at),
    coalesce(p_created, '{}'::jsonb))
  RETURNING id INTO v_id;
  DELETE FROM integration_drafts WHERE id = d.id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.finish_integration(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finish_integration(uuid, uuid, jsonb) TO authenticated;

-- ── Nettoyage quotidien des brouillons échus ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.purge_integration_drafts()
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH gone AS (DELETE FROM integration_drafts WHERE expires_at <= now() RETURNING 1) SELECT count(*)::int FROM gone
$$;
REVOKE ALL ON FUNCTION public.purge_integration_drafts() FROM PUBLIC, anon, authenticated;

-- CREATE EXTENSION IF NOT EXISTS pg_cron;  -- omise : l'extension est déjà installée et la réinstaller est refusée (2BP01)
DO $$
BEGIN
  PERFORM cron.unschedule('integration-drafts-purge-daily');
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
SELECT cron.schedule('integration-drafts-purge-daily', '30 3 * * *', $cron$SELECT public.purge_integration_drafts();$cron$);