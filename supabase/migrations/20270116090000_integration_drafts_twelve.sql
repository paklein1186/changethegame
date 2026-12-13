-- Douze dossiers d'intégration en attente par personne au lieu de cinq (décision de PA du 2026-12-13).
-- Un dossier validé ou supprimé libère sa place (finish_integration et la suppression l'effacent) ; un dossier mis
-- en attente (held_at) la garde, parce qu'il contient toujours des extraits de documents internes. Seul le seuil et
-- son message changent ; le reste de la fonction est celui de 20270107090000_network_integration_drafts.sql.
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
  IF (SELECT count(*) FROM integration_drafts d WHERE d.user_id = v_uid AND d.org_key <> v_key AND d.expires_at > now()) >= 12 THEN
    RAISE EXCEPTION 'Twelve dossiers are already waiting for review: validate or delete one first (a dossier on hold still counts)' USING ERRCODE = '22023';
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
