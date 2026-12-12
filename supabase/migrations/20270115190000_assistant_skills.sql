-- Connecteur IA, lot 4 : les compétences d'une personne depuis son CV, son profil LinkedIn ou une conversation
-- (décision de PA du 2026-12-12 : « compétences depuis CV/LinkedIn, avec repérage des doublons »).
--
-- L'assistant lit ce que la personne lui montre et n'envoie que des noms de compétences, dans ses propres mots :
-- jamais le CV ni un extrait. Elles arrivent « à confirmer » (status inferred), lisibles par la personne seule,
-- comme ce que le moteur déduit : rien n'est publié en son nom qu'elle n'a pas choisi (décisions du 2026-12-11).
-- En confirmant, elle les rend réservables par son échange découverte (20270115170000).
--
-- Elles ont leur propre origine, source = 'assistant' : le moteur efface à chaque analyse les compétences déduites
-- (source = 'inferred') qu'il ne retrouve pas, et aurait effacé celles-ci avant que la personne les voie.

-- 1. Une origine de plus
DO $$
DECLARE v_name text;
BEGIN
  FOR v_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.capabilities'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%source%inferred%manual%'
  LOOP
    EXECUTE format('ALTER TABLE public.capabilities DROP CONSTRAINT %I', v_name);
  END LOOP;
END $$;
ALTER TABLE public.capabilities ADD CONSTRAINT capabilities_source_check CHECK (source IN ('inferred', 'manual', 'assistant'));

-- 2. Proposer ses compétences
-- p_skills : [{ label, label_fr?, label_en?, category?, description? }], 30 au plus.
-- Écarte, en le disant, ce que la personne a déjà (confirmé ou à confirmer) et ce qu'elle a retiré : on ne lui
-- repropose pas une compétence qu'elle a écartée. Les noms sont comparés sur le libellé et ses traductions.
-- Au plus 60 compétences de l'assistant en attente par personne, pour qu'une liste à confirmer reste lisible.
CREATE OR REPLACE FUNCTION public.propose_my_skills(p_skills jsonb, p_origin text DEFAULT 'cv')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_label text; v_fr text; v_en text; v_category text; v_description text;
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

    INSERT INTO capabilities (owner_type, owner_id, label, label_i18n, description, category, confidence, status, source, evidence)
    VALUES ('profile', v_uid, v_label, jsonb_strip_nulls(jsonb_build_object('fr', v_fr, 'en', v_en)), v_description, v_category,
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
