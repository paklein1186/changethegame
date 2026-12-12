-- Fusion des compétences en double (décision de PA, 2026-12-12). Le moteur reformule une même compétence d'une
-- analyse à l'autre ; la personne choisit celle qu'elle garde. Les autres sont écartées (status 'dismissed'),
-- ce qui met leur service gratuit en pause (trg_capabilities_service_sync), sans le supprimer, et marquées
-- merged_into : la fusion se défait avec unmerge_capability. Le moteur les reconnaît encore à leur libellé et
-- ne les recrée pas.

ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS merged_into uuid REFERENCES public.capabilities(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS capabilities_merged_into_idx ON public.capabilities (merged_into) WHERE merged_into IS NOT NULL;

CREATE OR REPLACE FUNCTION public.merge_capabilities(p_keep uuid, p_merge uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k capabilities%ROWTYPE;
  v_ids uuid[];
  v_evidence jsonb;
  v_count int;
BEGIN
  SELECT * INTO k FROM capabilities WHERE id = p_keep;
  IF auth.uid() IS NULL OR NOT FOUND OR NOT public.can_manage_capability_owner(k.owner_type, k.owner_id, auth.uid()) THEN
    RAISE EXCEPTION 'Compétence introuvable' USING ERRCODE = '42501';
  END IF;
  SELECT array_agg(id) INTO v_ids FROM capabilities
    WHERE id = ANY(coalesce(p_merge, '{}')) AND id <> p_keep AND owner_type = k.owner_type AND owner_id = k.owner_id;
  IF v_ids IS NULL OR cardinality(v_ids) <> cardinality(array(SELECT DISTINCT unnest(p_merge) EXCEPT SELECT p_keep)) THEN
    RAISE EXCEPTION 'Ces compétences n''appartiennent pas toutes au même titulaire' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_ids) > 30 THEN RAISE EXCEPTION '30 compétences au plus par fusion' USING ERRCODE = '22023'; END IF;

  -- Les preuves des compétences fusionnées rejoignent celle qu'on garde (sans leurs services, qui se mettent en pause).
  SELECT coalesce(jsonb_agg(e ORDER BY n), '[]'::jsonb) INTO v_evidence FROM (
    SELECT DISTINCT ON (coalesce(e->>'url', e->>'title')) e, n FROM (
      SELECT e, ord AS n FROM jsonb_array_elements(coalesce(k.evidence, '[]'::jsonb)) WITH ORDINALITY AS t(e, ord)
      UNION ALL
      SELECT e, 1000 + ord FROM capabilities c, jsonb_array_elements(coalesce(c.evidence, '[]'::jsonb)) WITH ORDINALITY AS t(e, ord)
        WHERE c.id = ANY(v_ids) AND coalesce(e->>'kind', '') <> 'service'
    ) x ORDER BY coalesce(e->>'url', e->>'title'), n
  ) y;

  UPDATE capabilities SET status = 'dismissed', merged_into = p_keep WHERE id = ANY(v_ids);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  -- Garder une compétence, c'est la confirmer : elle reste (ou devient) un service.
  UPDATE capabilities SET status = 'confirmed', evidence = (SELECT jsonb_agg(e) FROM (SELECT e FROM jsonb_array_elements(v_evidence) e LIMIT 12) z)
    WHERE id = p_keep;
  RETURN v_count;
END $$;

-- Défaire : la compétence redevient confirmée, et son service reprend.
CREATE OR REPLACE FUNCTION public.unmerge_capability(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c capabilities%ROWTYPE;
BEGIN
  SELECT * INTO c FROM capabilities WHERE id = p_id AND merged_into IS NOT NULL;
  IF auth.uid() IS NULL OR NOT FOUND OR NOT public.can_manage_capability_owner(c.owner_type, c.owner_id, auth.uid()) THEN
    RAISE EXCEPTION 'Compétence introuvable' USING ERRCODE = '42501';
  END IF;
  UPDATE capabilities SET status = 'confirmed', merged_into = NULL WHERE id = p_id;
END $$;

REVOKE ALL ON FUNCTION public.merge_capabilities(uuid, uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.unmerge_capability(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_capabilities(uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unmerge_capability(uuid) TO authenticated;
