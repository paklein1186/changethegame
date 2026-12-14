-- Fiches d'acteurs complétées par la lecture de leur site (demande de PA, 2026-12-14) : une fiche d'organisation
-- sans gestionnaire, ajoutée d'un clic depuis l'assistant (add_assistant_actor) ou importée (AGORA), reçoit de son
-- propre site une brève description, un logo et ses thèmes (company_topics, parmi les thèmes existants).
--
-- La lecture se fait côté serveur (fonction enrich-actor-company, _shared/site-reading.ts) ; la base décide qui la
-- déclenche et ce qui s'écrit :
--   - begin_company_site_reading : la personne qui vient d'ajouter la fiche (actor_company_origins, ou proposition
--     d'acteur publiée avec cette fiche, dans les 24 heures) ou un admin de la plateforme (ou la clé de service, pour
--     un import) ; seulement une fiche sans gestionnaire (awaiting_claim, aucun admin ni propriétaire) qui a un site
--     et à qui il manque quelque chose. L'adresse lue est toujours celle de la fiche, jamais une adresse envoyée par
--     le navigateur : personne ne fait lire une adresse arbitraire au nom de la plateforme. Une fiche n'est relue
--     qu'une fois par jour, sauf par un admin.
--   - apply_company_site_reading (clé de service seulement, après une lecture ouverte par la précédente) : ne remplit
--     que les champs vides (description vide, logo vide ou généré, aucun thème), n'écrit jamais d'image générée ni
--     d'adresse non https pour le logo, et ne prend que des thèmes existants, non supprimés, trois au plus.
--   - company_site_readings garde la trace (qui, quand, ce qui a été rempli), fermée au navigateur.
-- Annulation : supabase/rollbacks/20270118130000_actor_enrichment.sql

CREATE TABLE IF NOT EXISTS public.company_site_readings (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  website_url text NOT NULL,
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  filled text[] NOT NULL DEFAULT '{}'
);
ALTER TABLE public.company_site_readings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_site_readings FROM anon, authenticated;
GRANT ALL ON public.company_site_readings TO service_role;

-- Une fiche sans gestionnaire : en attente de revendication, ni supprimée ni fusionnée, sans admin ni propriétaire.
CREATE OR REPLACE FUNCTION public.company_awaits_manager(p_company_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM companies c
    WHERE c.id = p_company_id AND c.awaiting_claim AND NOT coalesce(c.is_deleted, false) AND c.merged_into_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM company_members cm WHERE cm.company_id = c.id AND upper(cm.role) IN ('ADMIN', 'OWNER')))
$$;
REVOKE ALL ON FUNCTION public.company_awaits_manager(uuid) FROM PUBLIC, anon, authenticated;

-- Ce qui manque à une fiche : description, logo (vide ou image générée), thèmes.
CREATE OR REPLACE FUNCTION public.company_site_needs(p_company_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'description', btrim(coalesce(c.description, '')) = '',
    'logo', btrim(coalesce(c.logo_url, '')) = '' OR c.logo_url ~* '(dicebear|ui-avatars\.com|robohash|placehold|via\.placeholder)',
    'topics', NOT EXISTS (SELECT 1 FROM company_topics ct WHERE ct.company_id = c.id))
  FROM companies c WHERE c.id = p_company_id
$$;
REVOKE ALL ON FUNCTION public.company_site_needs(uuid) FROM PUBLIC, anon, authenticated;

-- Ouvre la lecture du site d'une fiche. Rend l'adresse à lire et ce qui manque, ou NULL s'il n'y a rien à faire
-- (pas de site, rien ne manque, lecture déjà faite aujourd'hui ou en cours).
CREATE OR REPLACE FUNCTION public.begin_company_site_reading(p_company_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_service boolean := coalesce(auth.role(), '') = 'service_role';
  v_admin boolean;
  v_site text;
  v_needs jsonb;
  r company_site_readings%ROWTYPE;
BEGIN
  IF v_uid IS NULL AND NOT v_service THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  v_admin := v_service OR public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin');
  IF NOT v_admin
     AND NOT EXISTS (SELECT 1 FROM actor_company_origins o
                     WHERE o.company_id = p_company_id AND o.user_id = v_uid AND o.created_at > now() - interval '1 day')
     AND NOT EXISTS (SELECT 1 FROM assistant_proposals p
                     WHERE p.user_id = v_uid AND p.kind = 'acteur' AND p.applied_id = p_company_id
                       AND p.decided_at > now() - interval '1 day') THEN
    RAISE EXCEPTION 'Seule la personne qui vient d''ajouter la fiche, ou un admin de la plateforme, la complète depuis son site'
      USING ERRCODE = '42501';
  END IF;

  SELECT c.website_url INTO v_site FROM companies c WHERE c.id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fiche introuvable' USING ERRCODE = 'P0002'; END IF;
  IF NOT public.company_awaits_manager(p_company_id) THEN
    RAISE EXCEPTION 'Seule une fiche sans gestionnaire se complète depuis son site ; une fiche gérée l''est par ses gestionnaires'
      USING ERRCODE = '22023';
  END IF;
  v_site := btrim(coalesce(v_site, ''));
  IF v_site !~* '^https?://[^\s/]+' OR length(v_site) > 500 THEN RETURN NULL; END IF;
  v_needs := public.company_site_needs(p_company_id);
  IF NOT ((v_needs->>'description')::boolean OR (v_needs->>'logo')::boolean OR (v_needs->>'topics')::boolean) THEN
    RETURN NULL;
  END IF;

  SELECT * INTO r FROM company_site_readings WHERE company_id = p_company_id FOR UPDATE;
  IF r.company_id IS NOT NULL AND (
       (NOT v_admin AND r.requested_at > now() - interval '1 day')
    OR (r.read_at IS NULL AND r.requested_at > now() - interval '5 minutes')) THEN
    RETURN NULL;
  END IF;
  INSERT INTO company_site_readings (company_id, website_url, requested_by, requested_at, read_at, filled)
  VALUES (p_company_id, v_site, v_uid, now(), NULL, '{}')
  ON CONFLICT (company_id) DO UPDATE SET website_url = EXCLUDED.website_url, requested_by = EXCLUDED.requested_by,
    requested_at = EXCLUDED.requested_at, read_at = NULL, filled = '{}';
  RETURN v_needs || jsonb_build_object('url', v_site);
END $$;
REVOKE ALL ON FUNCTION public.begin_company_site_reading(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.begin_company_site_reading(uuid) TO authenticated, service_role;

-- Écrit ce que la lecture a trouvé, champ vide par champ vide. Clé de service seulement, et seulement pour une
-- lecture ouverte depuis moins de quinze minutes sur la même adresse. Rend les champs remplis.
CREATE OR REPLACE FUNCTION public.apply_company_site_reading(
  p_company_id uuid, p_url text, p_description text DEFAULT NULL, p_logo_url text DEFAULT NULL, p_topic_ids uuid[] DEFAULT NULL)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r company_site_readings%ROWTYPE;
  c companies%ROWTYPE;
  v_desc text;
  v_logo text;
  v_filled text[] := '{}';
  v_rows int;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Réservé à la lecture des sites par le serveur' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO r FROM company_site_readings
  WHERE company_id = p_company_id AND website_url = p_url AND read_at IS NULL AND requested_at > now() - interval '15 minutes'
  FOR UPDATE;
  IF r.company_id IS NULL THEN RAISE EXCEPTION 'Aucune lecture en cours pour cette fiche' USING ERRCODE = '22023'; END IF;

  SELECT * INTO c FROM companies WHERE id = p_company_id FOR UPDATE;
  -- La fiche a trouvé un gestionnaire ou changé de site entre-temps : rien n'est écrit.
  IF c.id IS NOT NULL AND public.company_awaits_manager(p_company_id) AND btrim(coalesce(c.website_url, '')) = p_url THEN
    v_desc := nullif(btrim(regexp_replace(left(coalesce(p_description, ''), 600), '\s+', ' ', 'g')), '');
    IF v_desc IS NOT NULL AND length(v_desc) >= 25 AND btrim(coalesce(c.description, '')) = '' THEN
      UPDATE companies SET description = v_desc WHERE id = p_company_id;
      v_filled := array_append(v_filled, 'description');
    END IF;

    v_logo := btrim(coalesce(p_logo_url, ''));
    IF v_logo ~* '^https://[^\s/]+' AND length(v_logo) <= 1000
       AND v_logo !~* '(dicebear|ui-avatars\.com|robohash|placehold|via\.placeholder)'
       AND (btrim(coalesce(c.logo_url, '')) = '' OR c.logo_url ~* '(dicebear|ui-avatars\.com|robohash|placehold|via\.placeholder)') THEN
      UPDATE companies SET logo_url = v_logo WHERE id = p_company_id;
      v_filled := array_append(v_filled, 'logo');
    END IF;

    IF coalesce(array_length(p_topic_ids, 1), 0) > 0
       AND NOT EXISTS (SELECT 1 FROM company_topics ct WHERE ct.company_id = p_company_id) THEN
      INSERT INTO company_topics (company_id, topic_id)
      SELECT p_company_id, t.id FROM topics t
      WHERE t.id = ANY (p_topic_ids[1:3]) AND NOT coalesce(t.is_deleted, false)
      ON CONFLICT (company_id, topic_id) DO NOTHING;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      IF v_rows > 0 THEN v_filled := array_append(v_filled, 'topics'); END IF;
    END IF;
  END IF;

  UPDATE company_site_readings SET read_at = now(), filled = v_filled WHERE company_id = p_company_id;
  RETURN v_filled;
END $$;
REVOKE ALL ON FUNCTION public.apply_company_site_reading(uuid, text, text, text, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_company_site_reading(uuid, text, text, text, uuid[]) TO service_role;

NOTIFY pgrst, 'reload schema';
