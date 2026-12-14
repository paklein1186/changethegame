-- Preuve, nuance ou nouveauté (décision de PA, 2026-12-14) : au fil du temps, la veille et l'assistant de la personne
-- poussaient des compétences qu'elle avait déjà sous un autre nom. Désormais chaque trouvaille dit ce qu'elle est :
--   « c'est X » (match same)      → une preuve de plus sur la compétence X, gardée sans rien à valider ;
--   « ça précise X » (refines)    → une nouvelle description proposée pour X, que la personne valide ou écarte ;
--   « c'est nouveau » (new)       → une compétence « à confirmer », comme avant, rangée dans le secteur donné.
-- Preuves et nuances vivent à part (capability_findings), lues par la personne seule : elles peuvent venir de sources
-- internes, alors que les preuves de capabilities.evidence sont lues par tous une fois la compétence confirmée.
-- Annulation : supabase/rollbacks/20270117120000_skill_findings.sql.

CREATE TABLE IF NOT EXISTS public.capability_findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  capability_id uuid NOT NULL REFERENCES public.capabilities(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('proof', 'nuance')),
  -- Preuve : ce qui a été trouvé, en une ligne. Nuance : la description proposée.
  line text NOT NULL CHECK (length(btrim(line)) BETWEEN 2 AND 300),
  line_i18n jsonb NOT NULL DEFAULT '{}'::jsonb,
  origin text NOT NULL CHECK (origin IN ('cv', 'linkedin', 'conversation', 'document', 'veille')),
  url text CHECK (url IS NULL OR url ~ '^https://'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS capability_findings_capability_idx ON public.capability_findings (capability_id, kind);
CREATE INDEX IF NOT EXISTS capability_findings_owner_idx ON public.capability_findings (owner_id, kind);
-- Une même preuve n'est gardée qu'une fois ; une seule nuance attend par compétence.
CREATE UNIQUE INDEX IF NOT EXISTS capability_findings_proof_once ON public.capability_findings (capability_id, lower(line)) WHERE kind = 'proof';
CREATE UNIQUE INDEX IF NOT EXISTS capability_findings_one_nuance ON public.capability_findings (capability_id) WHERE kind = 'nuance';
ALTER TABLE public.capability_findings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.capability_findings FROM anon;
GRANT SELECT, DELETE ON public.capability_findings TO authenticated;
GRANT ALL ON public.capability_findings TO service_role;
DROP POLICY IF EXISTS "Skill findings: own" ON public.capability_findings;
CREATE POLICY "Skill findings: own" ON public.capability_findings FOR SELECT TO authenticated USING (owner_id = auth.uid());
DROP POLICY IF EXISTS "Skill findings: own delete" ON public.capability_findings;
CREATE POLICY "Skill findings: own delete" ON public.capability_findings FOR DELETE TO authenticated USING (owner_id = auth.uid());

-- Valider une nuance : elle devient la description de la compétence (dans les langues fournies).
CREATE OR REPLACE FUNCTION public.accept_skill_nuance(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f capability_findings%ROWTYPE;
BEGIN
  SELECT * INTO f FROM capability_findings WHERE id = p_id AND kind = 'nuance' AND owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  UPDATE capabilities
  SET description = f.line,
      description_i18n = coalesce(description_i18n, '{}'::jsonb) || f.line_i18n,
      updated_at = now()
  WHERE id = f.capability_id AND owner_type = 'profile' AND owner_id = f.owner_id;
  DELETE FROM capability_findings WHERE id = p_id;
END $$;
REVOKE ALL ON FUNCTION public.accept_skill_nuance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_skill_nuance(uuid) TO authenticated;

-- propose_my_skills : chaque élément porte match (new par défaut, same, refines) et skill_id pour same/refines ;
-- evidence (une ligne, dans les mots de l'assistant) et url (https, publique) pour une preuve ; sector_id (un thème
-- du site) pour une nouvelle compétence. Origine « veille » ajoutée.
CREATE OR REPLACE FUNCTION public.propose_my_skills(p_skills jsonb, p_origin text DEFAULT 'cv')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_match text; v_target uuid; v_target_row record;
  v_label text; v_fr text; v_en text; v_category text; v_description text; v_desc_fr text; v_desc_en text;
  v_line text; v_url text; v_sector uuid;
  v_names text[];
  v_existing record;
  v_waiting integer;
  v_id uuid;
  v_added jsonb := '[]'::jsonb;
  v_proofs jsonb := '[]'::jsonb;
  v_nuances jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF p_origin IS NULL OR p_origin NOT IN ('cv', 'linkedin', 'conversation', 'document', 'veille') THEN
    RAISE EXCEPTION 'Unknown origin' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_skills) IS DISTINCT FROM 'array' OR jsonb_array_length(p_skills) = 0 OR jsonb_array_length(p_skills) > 30 THEN
    RAISE EXCEPTION 'Send between 1 and 30 skills' USING ERRCODE = '22023';
  END IF;

  SELECT count(*) INTO v_waiting FROM capabilities
  WHERE owner_type = 'profile' AND owner_id = v_uid AND status = 'inferred' AND source = 'assistant';

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_skills) LOOP
    v_match := lower(coalesce(nullif(btrim(v_item->>'match'), ''), 'new'));
    v_label := btrim(coalesce(v_item->>'label', ''));
    v_fr := nullif(left(btrim(coalesce(v_item->>'label_fr', '')), 80), '');
    v_en := nullif(left(btrim(coalesce(v_item->>'label_en', '')), 80), '');
    v_description := nullif(left(btrim(coalesce(v_item->>'description', '')), 300), '');
    v_desc_fr := nullif(left(btrim(coalesce(v_item->>'description_fr', '')), 300), '');
    v_desc_en := nullif(left(btrim(coalesce(v_item->>'description_en', '')), 300), '');
    v_line := nullif(left(btrim(coalesce(v_item->>'evidence', '')), 300), '');
    v_url := nullif(btrim(coalesce(v_item->>'url', '')), '');
    IF v_url IS NOT NULL AND v_url !~ '^https://' THEN v_url := NULL; END IF;

    IF v_match IN ('same', 'refines') THEN
      BEGIN v_target := (v_item->>'skill_id')::uuid; EXCEPTION WHEN OTHERS THEN v_target := NULL; END;
      SELECT id, label, status INTO v_target_row FROM capabilities
      WHERE id = v_target AND owner_type = 'profile' AND owner_id = v_uid AND NOT coalesce(is_domain, false);
      IF NOT FOUND THEN
        v_skipped := v_skipped || jsonb_build_object('label', left(coalesce(nullif(v_label, ''), v_line, '?'), 80), 'reason', 'unknown_skill_id');
        CONTINUE;
      END IF;
      IF v_target_row.status = 'dismissed' THEN
        v_skipped := v_skipped || jsonb_build_object('label', v_target_row.label, 'reason', 'removed_before');
        CONTINUE;
      END IF;
      IF v_match = 'same' THEN
        -- Une preuve : ce qui a été trouvé, en une ligne. Sans ligne, rien à garder.
        IF v_line IS NULL OR length(v_line) < 2 THEN
          v_skipped := v_skipped || jsonb_build_object('label', v_target_row.label, 'reason', 'proof_needs_evidence');
          CONTINUE;
        END IF;
        IF (SELECT count(*) FROM capability_findings WHERE capability_id = v_target AND kind = 'proof') >= 50 THEN
          v_skipped := v_skipped || jsonb_build_object('label', v_target_row.label, 'reason', 'enough_proofs');
          CONTINUE;
        END IF;
        INSERT INTO capability_findings (capability_id, owner_id, kind, line, origin, url)
        VALUES (v_target, v_uid, 'proof', v_line, p_origin, v_url)
        ON CONFLICT DO NOTHING;
        IF FOUND THEN v_proofs := v_proofs || jsonb_build_object('skill', v_target_row.label, 'evidence', v_line);
        ELSE v_skipped := v_skipped || jsonb_build_object('label', v_target_row.label, 'reason', 'proof_already_kept');
        END IF;
      ELSE
        -- Une nuance : la description proposée, qui remplace celle qui attendait déjà.
        IF coalesce(v_desc_fr, v_desc_en, v_description) IS NULL THEN
          v_skipped := v_skipped || jsonb_build_object('label', v_target_row.label, 'reason', 'nuance_needs_description');
          CONTINUE;
        END IF;
        DELETE FROM capability_findings WHERE capability_id = v_target AND kind = 'nuance';
        INSERT INTO capability_findings (capability_id, owner_id, kind, line, line_i18n, origin, url)
        VALUES (v_target, v_uid, 'nuance', coalesce(v_desc_fr, v_description, v_desc_en),
          jsonb_strip_nulls(jsonb_build_object('fr', v_desc_fr, 'en', v_desc_en)), p_origin, v_url);
        v_nuances := v_nuances || jsonb_build_object('skill', v_target_row.label);
      END IF;
      CONTINUE;
    END IF;

    IF v_match <> 'new' THEN
      v_skipped := v_skipped || jsonb_build_object('label', left(v_label, 80), 'reason', 'unknown_match');
      CONTINUE;
    END IF;
    IF length(v_label) < 2 OR length(v_label) > 80 THEN
      v_skipped := v_skipped || jsonb_build_object('label', left(v_label, 80), 'reason', 'invalid');
      CONTINUE;
    END IF;
    v_category := upper(coalesce(nullif(btrim(v_item->>'category'), ''), 'SKILLS'));
    IF v_category NOT IN ('SKILLS', 'TOOLS', 'MENTORSHIP', 'VOLUNTEER') THEN v_category := 'SKILLS'; END IF;
    v_names := ARRAY(SELECT DISTINCT lower(n) FROM unnest(ARRAY[v_label, v_fr, v_en]) n WHERE n IS NOT NULL);

    SELECT c.id, c.label, c.status INTO v_existing FROM capabilities c
    WHERE c.owner_type = 'profile' AND c.owner_id = v_uid
      AND (lower(c.label) = ANY (v_names) OR lower(c.label_i18n->>'fr') = ANY (v_names) OR lower(c.label_i18n->>'en') = ANY (v_names))
    ORDER BY (c.status = 'confirmed') DESC LIMIT 1;
    IF FOUND THEN
      v_skipped := v_skipped || jsonb_build_object('label', v_label, 'existing', v_existing.label, 'skill_id', v_existing.id,
        'reason', CASE v_existing.status WHEN 'confirmed' THEN 'already_confirmed' WHEN 'inferred' THEN 'already_to_confirm' ELSE 'removed_before' END);
      CONTINUE;
    END IF;
    IF v_waiting >= 60 THEN
      v_skipped := v_skipped || jsonb_build_object('label', v_label, 'reason', 'too_many_waiting');
      CONTINUE;
    END IF;
    BEGIN v_sector := (v_item->>'sector_id')::uuid; EXCEPTION WHEN OTHERS THEN v_sector := NULL; END;
    IF v_sector IS NOT NULL AND NOT EXISTS (SELECT 1 FROM topics WHERE id = v_sector) THEN v_sector := NULL; END IF;

    INSERT INTO capabilities (owner_type, owner_id, label, label_i18n, description, description_i18n, category, confidence, status, source,
      evidence, sector_topic_id, sector_confirmed, sector_checked_at)
    VALUES ('profile', v_uid, v_label, jsonb_strip_nulls(jsonb_build_object('fr', v_fr, 'en', v_en)),
      coalesce(v_description, v_desc_fr, v_desc_en), jsonb_strip_nulls(jsonb_build_object('fr', v_desc_fr, 'en', v_desc_en)), v_category,
      0.6, 'inferred', 'assistant',
      -- « cv » : une preuve que seule la personne voit (capability_has_public_evidence), sans extrait.
      jsonb_build_array(jsonb_build_object('kind', 'cv', 'url', NULL, 'origin', p_origin,
        'title', CASE p_origin WHEN 'conversation' THEN 'Conversation avec l''assistant' WHEN 'document' THEN 'Document'
                                WHEN 'veille' THEN 'Veille de l''assistant' ELSE 'CV / LinkedIn' END)),
      -- Le secteur donné par l'assistant reste une proposition : la personne le valide sur son profil.
      v_sector, false, CASE WHEN v_sector IS NULL THEN NULL ELSE now() END)
    RETURNING id INTO v_id;
    -- Sa trouvaille devient sa première preuve.
    IF v_line IS NOT NULL AND length(v_line) >= 2 THEN
      INSERT INTO capability_findings (capability_id, owner_id, kind, line, origin, url) VALUES (v_id, v_uid, 'proof', v_line, p_origin, v_url)
      ON CONFLICT DO NOTHING;
    END IF;
    v_waiting := v_waiting + 1;
    v_added := v_added || jsonb_build_object('id', v_id, 'label', v_label);
  END LOOP;

  RETURN jsonb_build_object('added', v_added, 'proofs', v_proofs, 'nuances', v_nuances, 'skipped', v_skipped,
    'waiting_for_confirmation', v_waiting);
END $$;
REVOKE ALL ON FUNCTION public.propose_my_skills(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.propose_my_skills(jsonb, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
