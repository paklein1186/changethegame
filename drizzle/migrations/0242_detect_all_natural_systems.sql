-- Tous les systèmes naturels nommés autour d'une localité (PA, 2027-01-02 : « toute forêt, marécage, arbres remarquables »).
--
-- La première version (20270119740000) ne gardait que six systèmes ayant un article Wikipédia, reconnus par Wikidata seul.
-- Un bois de l'IGN ou un arbre remarquable wallon n'a pas d'identité Wikidata : chaque système garde donc ses identifiants
-- d'origine, et c'est par eux que deux localités voisines retrouvent la même fiche.

CREATE TABLE IF NOT EXISTS public.natural_system_ids (
  external_id text PRIMARY KEY CHECK (external_id ~ '^[a-z-]+:.+$'),
  natural_system_id uuid NOT NULL REFERENCES public.natural_systems(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS natural_system_ids_system ON public.natural_system_ids (natural_system_id);
ALTER TABLE public.natural_system_ids ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.natural_system_ids FROM anon, authenticated;
GRANT ALL ON public.natural_system_ids TO service_role;

-- p_error : une source n'a pas répondu. Ce qui a été trouvé est gardé et la localité reste en file pour le reste.
DROP FUNCTION IF EXISTS public.save_natural_scan(uuid, jsonb);
CREATE OR REPLACE FUNCTION public.save_natural_scan(p_territory uuid, p_systems jsonb, p_error text DEFAULT NULL) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s record;
  v_ids text[];
  v_id uuid;
  v_deleted boolean;
  v_count int := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.territories WHERE id = p_territory AND NOT is_deleted) THEN RETURN 0; END IF;
  -- Deux localités voisines enregistrées au même instant créeraient deux fois le même bois.
  PERFORM pg_advisory_xact_lock(hashtext('save_natural_scan'));
  FOR s IN SELECT * FROM jsonb_to_recordset(coalesce(p_systems, '[]'::jsonb))
    AS x(ids jsonb, wikidata_id text, name text, kingdom text, system_type text, description text, source_url text, picture_url text)
  LOOP
    v_id := NULL; v_deleted := NULL;
    v_ids := ARRAY(SELECT jsonb_array_elements_text(coalesce(s.ids, '[]'::jsonb)));
    IF s.wikidata_id IS NOT NULL THEN
      v_ids := array_append(v_ids, 'wikidata:' || s.wikidata_id);
      SELECT n.id, n.is_deleted INTO v_id, v_deleted FROM public.natural_systems n WHERE n.wikidata_id = s.wikidata_id;
    END IF;
    IF v_id IS NULL THEN
      SELECT n.id, n.is_deleted INTO v_id, v_deleted FROM public.natural_system_ids i JOIN public.natural_systems n ON n.id = i.natural_system_id
      WHERE i.external_id = ANY (v_ids) ORDER BY n.is_deleted DESC, n.created_at LIMIT 1;
    END IF;
    IF v_id IS NULL THEN
      -- Une fiche écrite par une personne : même article, ou même nom déjà rattaché à ce lieu. Une fiche détectée a déjà
      -- ses identifiants : deux « Petit Bois » de l'IGN sont deux bois.
      SELECT n.id, n.is_deleted INTO v_id, v_deleted FROM public.natural_systems n
      WHERE n.wikidata_id IS NULL AND NOT EXISTS (SELECT 1 FROM public.natural_system_ids i WHERE i.natural_system_id = n.id) AND (
        (s.source_url LIKE 'https://__.wikipedia.org/%' AND replace(replace(replace(n.source_url, '(', '%28'), ')', '%29'), '''', '%27')
          = replace(replace(replace(s.source_url, '(', '%28'), ')', '%29'), '''', '%27'))
        OR (lower(btrim(n.name)) = lower(btrim(s.name)) AND EXISTS (
          SELECT 1 FROM public.natural_system_links l WHERE l.natural_system_id = n.id AND l.linked_type = 'territory' AND l.linked_id = p_territory)))
      ORDER BY n.is_deleted, n.created_at LIMIT 1;
    END IF;
    IF v_id IS NULL THEN
      INSERT INTO public.natural_systems (name, kingdom, system_type, description, source_url, picture_url, wikidata_id,
                                          health_index, resilience_index, regenerative_potential)
      -- Aucun indice : rien n'a été mesuré.
      VALUES (s.name, coalesce(s.kingdom, 'ecosystem')::public.natural_system_kingdom, s.system_type::public.natural_system_type_v2, s.description, s.source_url, s.picture_url, s.wikidata_id,
              NULL, NULL, NULL)
      RETURNING id, is_deleted INTO v_id, v_deleted;
    ELSIF s.wikidata_id IS NOT NULL THEN
      UPDATE public.natural_systems SET wikidata_id = s.wikidata_id WHERE id = v_id AND wikidata_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.natural_systems o WHERE o.wikidata_id = s.wikidata_id);
    END IF;
    INSERT INTO public.natural_system_ids (external_id, natural_system_id) SELECT DISTINCT e, v_id FROM unnest(v_ids) e ON CONFLICT (external_id) DO NOTHING;
    CONTINUE WHEN v_deleted;
    -- Le déclencheur existant rattache aussi les territoires qui contiennent la localité.
    INSERT INTO public.natural_system_links (natural_system_id, linked_type, linked_id, linked_via)
    VALUES (v_id, 'territory', p_territory, 'detected')
    ON CONFLICT (natural_system_id, linked_type, linked_id) DO NOTHING;
    v_count := v_count + 1;
  END LOOP;
  UPDATE public.territory_natural_scans SET found = v_count, last_error = left(p_error, 300), updated_at = now(),
    status = CASE WHEN p_error IS NULL THEN 'done' WHEN attempts >= 8 THEN 'failed' ELSE 'pending' END
  WHERE territory_id = p_territory;
  RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.save_natural_scan(uuid, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_natural_scan(uuid, jsonb, text) TO service_role;

-- Les systèmes d'un territoire et de tout ce qu'il contient, groupés par type : les premiers de chaque groupe et leur total.
-- Une région en réunit des milliers, le navigateur ne peut pas tout lire (et l'API s'arrête à 1 000 lignes).
CREATE OR REPLACE FUNCTION public.territory_natural_systems(p_territory_id uuid, p_group text DEFAULT NULL, p_limit int DEFAULT 6)
RETURNS TABLE (id uuid, name text, kingdom text, system_type text, health_index int, picture_url text, description text, group_key text, group_total int)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH area AS (
    SELECT p_territory_id AS id
    UNION SELECT tc.descendant_id FROM public.territory_closure tc WHERE tc.ancestor_id = p_territory_id
  ), ids AS (
    SELECT l.natural_system_id AS id FROM public.natural_system_links l WHERE l.linked_type = 'territory' AND l.linked_id IN (SELECT a.id FROM area a)
    UNION SELECT n.id FROM public.natural_systems n WHERE n.territory_id IN (SELECT a.id FROM area a)
  ), grouped AS (
    SELECT n.*, CASE WHEN n.kingdom::text = 'plants' AND n.system_type::text = 'other' THEN 'plants' ELSE n.system_type::text END AS g
    FROM public.natural_systems n WHERE n.id IN (SELECT i.id FROM ids i) AND NOT n.is_deleted
  ), ranked AS (
    SELECT x.*, row_number() OVER (PARTITION BY x.g ORDER BY (x.description IS NOT NULL) DESC, (x.picture_url IS NOT NULL) DESC, lower(x.name), x.id) AS r,
           count(*) OVER (PARTITION BY x.g)::int AS total
    FROM grouped x WHERE p_group IS NULL OR x.g = p_group
  )
  SELECT r.id, r.name, r.kingdom::text, r.system_type::text, r.health_index, r.picture_url, left(r.description, 300), r.g, r.total
  FROM ranked r WHERE r.r <= least(greatest(p_limit, 1), 300) ORDER BY r.total DESC, r.g, r.r;
$$;
GRANT EXECUTE ON FUNCTION public.territory_natural_systems(uuid, text, int) TO anon, authenticated, service_role;

-- Toutes les localités repassent, par lots, avec la recherche élargie.
UPDATE public.territory_natural_scans SET status = 'pending', attempts = 0, next_try_at = now(), last_error = NULL, updated_at = now();

NOTIFY pgrst, 'reload schema';
