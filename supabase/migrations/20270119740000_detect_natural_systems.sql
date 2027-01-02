-- Systèmes naturels de chaque localité (demande de PA, 2027-01-02).
--
-- Chaque localité (TOWN, LOCALITY) qui a des coordonnées est mise dans une file ; la fonction detect-natural-systems
-- cherche les rivières, forêts, zones humides, reliefs et réserves proches (OpenStreetMap, Wikidata, Wikipédia) et les
-- rattache. Une localité créée part aussitôt ; celles qui existent déjà sont mises en file ici et passent par lots de 5
-- toutes les 10 minutes, comme les reprises après une source qui n'a pas répondu.
-- Un même système (la Meuse) n'existe qu'une fois, reconnu par son identité Wikidata, et se rattache à plusieurs lieux.

ALTER TABLE public.natural_systems ADD COLUMN IF NOT EXISTS wikidata_id text;
ALTER TABLE public.natural_systems DROP CONSTRAINT IF EXISTS natural_systems_wikidata_id_format;
ALTER TABLE public.natural_systems ADD CONSTRAINT natural_systems_wikidata_id_format CHECK (wikidata_id ~ '^Q[1-9][0-9]*$');
CREATE UNIQUE INDEX IF NOT EXISTS natural_systems_wikidata_id_key ON public.natural_systems (wikidata_id) WHERE wikidata_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.territory_natural_scans (
  territory_id uuid PRIMARY KEY REFERENCES public.territories(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'failed')),
  attempts int NOT NULL DEFAULT 0,
  next_try_at timestamptz NOT NULL DEFAULT now(),
  found int,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS territory_natural_scans_due ON public.territory_natural_scans (next_try_at) WHERE status = 'pending';
ALTER TABLE public.territory_natural_scans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.territory_natural_scans FROM anon, authenticated;
GRANT SELECT ON public.territory_natural_scans TO authenticated;
GRANT ALL ON public.territory_natural_scans TO service_role;
DROP POLICY IF EXISTS "Platform admins read natural scans" ON public.territory_natural_scans;
CREATE POLICY "Platform admins read natural scans" ON public.territory_natural_scans FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin'));

-- Un rattachement détecté à tort se retire par un admin (les membres ne retirent que les liens « manual »).
DROP POLICY IF EXISTS "Admins delete detected natural links" ON public.natural_system_links;
CREATE POLICY "Admins delete detected natural links" ON public.natural_system_links FOR DELETE TO authenticated
  USING (linked_via = 'detected' AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin')));

-- Appelle la fonction serveur, seulement s'il y a des localités à traiter.
CREATE OR REPLACE FUNCTION public.run_natural_scans() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.territory_natural_scans WHERE status = 'pending' AND next_try_at <= now()) THEN RETURN; END IF;
  PERFORM net.http_post(
    url := 'https://anzeimppqytonfxrnqxp.supabase.co/functions/v1/detect-natural-systems',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'CRON_SECRET' LIMIT 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 140000
  );
END $$;
REVOKE ALL ON FUNCTION public.run_natural_scans() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_natural_scans() TO service_role;

-- À la création d'une localité, ou quand elle reçoit ou change ses coordonnées.
CREATE OR REPLACE FUNCTION public.queue_natural_scan() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.is_deleted OR NEW.latitude IS NULL OR NEW.longitude IS NULL OR NEW.level::text NOT IN ('TOWN', 'LOCALITY') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.latitude IS NOT DISTINCT FROM OLD.latitude AND NEW.longitude IS NOT DISTINCT FROM OLD.longitude
     AND NEW.level = OLD.level THEN RETURN NEW; END IF;
  INSERT INTO public.territory_natural_scans (territory_id) VALUES (NEW.id)
  ON CONFLICT (territory_id) DO UPDATE SET status = 'pending', attempts = 0, next_try_at = now(), last_error = NULL, updated_at = now();
  PERFORM public.run_natural_scans();
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- La recherche ne doit jamais empêcher de créer un territoire.
  RAISE WARNING 'queue_natural_scan: %', SQLERRM;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.queue_natural_scan() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_queue_natural_scan ON public.territories;
CREATE TRIGGER trg_queue_natural_scan AFTER INSERT OR UPDATE OF latitude, longitude, level ON public.territories
  FOR EACH ROW EXECUTE FUNCTION public.queue_natural_scan();

-- Prend les localités dues ; deux appels simultanés ne prennent jamais la même. Huit essais sur deux jours et demi environ.
CREATE OR REPLACE FUNCTION public.claim_natural_scans(p_limit int DEFAULT 8)
RETURNS TABLE (territory_id uuid, latitude double precision, longitude double precision)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH due AS (
    SELECT s.territory_id FROM public.territory_natural_scans s
    JOIN public.territories t ON t.id = s.territory_id AND NOT t.is_deleted AND t.latitude IS NOT NULL AND t.longitude IS NOT NULL
    WHERE s.status = 'pending' AND s.next_try_at <= now()
    ORDER BY t.created_at DESC
    LIMIT least(greatest(p_limit, 1), 20)
    FOR UPDATE OF s SKIP LOCKED
  ), taken AS (
    UPDATE public.territory_natural_scans s
    SET attempts = s.attempts + 1, next_try_at = now() + make_interval(mins => 15 * (2 ^ s.attempts)::int), updated_at = now()
    FROM due WHERE s.territory_id = due.territory_id
    RETURNING s.territory_id
  )
  SELECT t.id, t.latitude, t.longitude FROM taken JOIN public.territories t ON t.id = taken.territory_id;
$$;

CREATE OR REPLACE FUNCTION public.fail_natural_scan(p_territory uuid, p_error text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.territory_natural_scans
  SET last_error = left(p_error, 300), updated_at = now(), status = CASE WHEN attempts >= 8 THEN 'failed' ELSE 'pending' END
  WHERE territory_id = p_territory;
$$;

-- Enregistre ce qui a été trouvé. Retrouve d'abord le système existant (identité Wikidata, puis même article, puis même
-- nom déjà rattaché à ce lieu) : il est rattaché tel quel, ses textes ne sont jamais réécrits. Un système supprimé du
-- site n'est ni recréé ni rattaché.
CREATE OR REPLACE FUNCTION public.save_natural_scan(p_territory uuid, p_systems jsonb) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s record;
  v_id uuid;
  v_deleted boolean;
  v_count int := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.territories WHERE id = p_territory AND NOT is_deleted) THEN RETURN 0; END IF;
  FOR s IN SELECT * FROM jsonb_to_recordset(coalesce(p_systems, '[]'::jsonb))
    AS x(wikidata_id text, name text, system_type text, description text, source_url text, picture_url text)
  LOOP
    v_id := NULL;
    SELECT n.id, n.is_deleted INTO v_id, v_deleted FROM public.natural_systems n WHERE n.wikidata_id = s.wikidata_id;
    IF v_id IS NULL THEN
      SELECT n.id, n.is_deleted INTO v_id, v_deleted FROM public.natural_systems n
      WHERE n.wikidata_id IS NULL AND (
        replace(replace(replace(n.source_url, '(', '%28'), ')', '%29'), '''', '%27')
          = replace(replace(replace(s.source_url, '(', '%28'), ')', '%29'), '''', '%27')
        OR (lower(btrim(n.name)) = lower(btrim(s.name)) AND EXISTS (
          SELECT 1 FROM public.natural_system_links l WHERE l.natural_system_id = n.id AND l.linked_type = 'territory' AND l.linked_id = p_territory)))
      ORDER BY n.is_deleted, n.created_at LIMIT 1;
      IF v_id IS NOT NULL THEN UPDATE public.natural_systems SET wikidata_id = s.wikidata_id WHERE id = v_id; END IF;
    END IF;
    IF v_id IS NULL THEN
      INSERT INTO public.natural_systems (name, kingdom, system_type, description, source_url, picture_url, wikidata_id,
                                          health_index, resilience_index, regenerative_potential)
      -- Aucun indice : rien n'a été mesuré (le défaut de 50 s'affichait « sous tension »).
      VALUES (s.name, 'ecosystem', s.system_type::public.natural_system_type_v2, s.description, s.source_url, s.picture_url, s.wikidata_id,
              NULL, NULL, NULL)
      ON CONFLICT (wikidata_id) WHERE wikidata_id IS NOT NULL DO NOTHING
      RETURNING id, is_deleted INTO v_id, v_deleted;
      IF v_id IS NULL THEN -- créé au même instant par une autre localité
        SELECT n.id, n.is_deleted INTO v_id, v_deleted FROM public.natural_systems n WHERE n.wikidata_id = s.wikidata_id;
      END IF;
    END IF;
    CONTINUE WHEN v_deleted;
    -- Le déclencheur existant rattache aussi les territoires qui contiennent la localité.
    INSERT INTO public.natural_system_links (natural_system_id, linked_type, linked_id, linked_via)
    VALUES (v_id, 'territory', p_territory, 'detected')
    ON CONFLICT (natural_system_id, linked_type, linked_id) DO NOTHING;
    v_count := v_count + 1;
  END LOOP;
  UPDATE public.territory_natural_scans SET status = 'done', found = v_count, last_error = NULL, updated_at = now() WHERE territory_id = p_territory;
  RETURN v_count;
END $$;

REVOKE ALL ON FUNCTION public.claim_natural_scans(int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_natural_scan(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_natural_scan(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_natural_scans(int), public.fail_natural_scan(uuid, text), public.save_natural_scan(uuid, jsonb) TO service_role;

-- Les localités existantes.
INSERT INTO public.territory_natural_scans (territory_id)
SELECT id FROM public.territories
WHERE NOT is_deleted AND latitude IS NOT NULL AND longitude IS NOT NULL AND level::text IN ('TOWN', 'LOCALITY')
ON CONFLICT (territory_id) DO NOTHING;

DO $$ BEGIN
  PERFORM cron.unschedule('detect-natural-systems-10min');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
SELECT cron.schedule('detect-natural-systems-10min', '4-59/10 * * * *', 'SELECT public.run_natural_scans()');

NOTIFY pgrst, 'reload schema';
