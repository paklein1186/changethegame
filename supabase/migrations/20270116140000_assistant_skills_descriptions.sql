-- Compétences proposées par l'assistant dans les deux langues (PA, 2026-12-13) : une interface en anglais montrait
-- le libellé anglais et la description française, faute de traduction de la description. propose_my_skills accepte
-- description_fr et description_en et les range dans description_i18n, comme les libellés (label_fr, label_en).
-- p_skills : [{ label, label_fr?, label_en?, category?, description?, description_fr?, description_en? }], 30 au plus.
CREATE OR REPLACE FUNCTION public.propose_my_skills(p_skills jsonb, p_origin text DEFAULT 'cv')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_label text; v_fr text; v_en text; v_category text; v_description text; v_desc_fr text; v_desc_en text;
  v_names text[];
  v_existing record;
  v_waiting integer;
  v_id uuid;
  v_added jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF p_origin IS NULL OR p_origin NOT IN ('cv', 'linkedin', 'conversation', 'document') THEN
    RAISE EXCEPTION 'Unknown origin' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_skills) IS DISTINCT FROM 'array' OR jsonb_array_length(p_skills) = 0 OR jsonb_array_length(p_skills) > 30 THEN
    RAISE EXCEPTION 'Send between 1 and 30 skills' USING ERRCODE = '22023';
  END IF;

  SELECT count(*) INTO v_waiting FROM capabilities
  WHERE owner_type = 'profile' AND owner_id = v_uid AND status = 'inferred' AND source = 'assistant';

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_skills) LOOP
    v_label := btrim(coalesce(v_item->>'label', ''));
    IF length(v_label) < 2 OR length(v_label) > 80 THEN
      v_skipped := v_skipped || jsonb_build_object('label', left(v_label, 80), 'reason', 'invalid');
      CONTINUE;
    END IF;
    v_fr := nullif(left(btrim(coalesce(v_item->>'label_fr', '')), 80), '');
    v_en := nullif(left(btrim(coalesce(v_item->>'label_en', '')), 80), '');
    v_category := upper(coalesce(nullif(btrim(v_item->>'category'), ''), 'SKILLS'));
    IF v_category NOT IN ('SKILLS', 'TOOLS', 'MENTORSHIP', 'VOLUNTEER') THEN v_category := 'SKILLS'; END IF;
    v_description := nullif(left(btrim(coalesce(v_item->>'description', '')), 300), '');
    v_desc_fr := nullif(left(btrim(coalesce(v_item->>'description_fr', '')), 300), '');
    v_desc_en := nullif(left(btrim(coalesce(v_item->>'description_en', '')), 300), '');
    v_names := ARRAY(SELECT DISTINCT lower(n) FROM unnest(ARRAY[v_label, v_fr, v_en]) n WHERE n IS NOT NULL);

    SELECT c.label, c.status INTO v_existing FROM capabilities c
    WHERE c.owner_type = 'profile' AND c.owner_id = v_uid
      AND (lower(c.label) = ANY (v_names) OR lower(c.label_i18n->>'fr') = ANY (v_names) OR lower(c.label_i18n->>'en') = ANY (v_names))
    ORDER BY (c.status = 'confirmed') DESC LIMIT 1;
    IF FOUND THEN
      v_skipped := v_skipped || jsonb_build_object('label', v_label, 'existing', v_existing.label,
        'reason', CASE v_existing.status WHEN 'confirmed' THEN 'already_confirmed' WHEN 'inferred' THEN 'already_to_confirm' ELSE 'removed_before' END);
      CONTINUE;
    END IF;
    IF v_waiting >= 60 THEN
      v_skipped := v_skipped || jsonb_build_object('label', v_label, 'reason', 'too_many_waiting');
      CONTINUE;
    END IF;

    INSERT INTO capabilities (owner_type, owner_id, label, label_i18n, description, description_i18n, category, confidence, status, source, evidence)
    VALUES ('profile', v_uid, v_label, jsonb_strip_nulls(jsonb_build_object('fr', v_fr, 'en', v_en)),
      coalesce(v_description, v_desc_fr, v_desc_en), jsonb_strip_nulls(jsonb_build_object('fr', v_desc_fr, 'en', v_desc_en)), v_category,
      0.6, 'inferred', 'assistant',
      -- « cv » : une preuve que seule la personne voit (capability_has_public_evidence), sans extrait.
      jsonb_build_array(jsonb_build_object('kind', 'cv', 'url', NULL, 'origin', p_origin,
        'title', CASE p_origin WHEN 'conversation' THEN 'Conversation avec l''assistant' WHEN 'document' THEN 'Document' ELSE 'CV / LinkedIn' END)))
    RETURNING id INTO v_id;
    v_waiting := v_waiting + 1;
    v_added := v_added || jsonb_build_object('id', v_id, 'label', v_label);
  END LOOP;

  RETURN jsonb_build_object('added', v_added, 'skipped', v_skipped, 'waiting_for_confirmation', v_waiting);
END $$;
REVOKE ALL ON FUNCTION public.propose_my_skills(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.propose_my_skills(jsonb, text) TO authenticated;
