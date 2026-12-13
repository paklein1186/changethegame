-- Un seul classement des compétences : les secteurs (décision de PA, 2026-12-13). Les domaines personnels
-- (20270116150000) doublaient les secteurs du site (« AI and digital tools » ≈ AI, « Regenerative territorial
-- strategy » ≈ Territorial Innovation), avec deux classements à corriger au lieu d'un. Désormais :
--   secteur (thème commun du site) → compétences précises (les mots de la personne) → une phrase par secteur
--   (« ce que je propose dans ce secteur »), que la personne écrit ou que son assistant propose et qu'elle valide.
-- Rien n'est perdu : la description d'un domaine confirmé devient la phrase de son secteur, ses compétences restent
-- confirmées et retrouvent leur réservation (échange découverte sur leur sujet, ou leur offre à part).
-- Annulation : supabase/rollbacks/20270117110000_capability_sectors_only.sql (recrée les rattachements).

CREATE TABLE IF NOT EXISTS public.capability_sector_notes (
  owner_type text NOT NULL CHECK (owner_type IN ('profile', 'guild', 'company')),
  owner_id uuid NOT NULL,
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 2 AND 400),
  description_i18n jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'proposed')),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'assistant', 'domain')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_type, owner_id, topic_id)
);
ALTER TABLE public.capability_sector_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.capability_sector_notes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.capability_sector_notes TO authenticated;
GRANT ALL ON public.capability_sector_notes TO service_role;
-- Lue comme les compétences : confirmée, par tout compte ; proposée, par la personne (ou les admins) seulement.
DROP POLICY IF EXISTS "Sector notes: confirmed or own" ON public.capability_sector_notes;
CREATE POLICY "Sector notes: confirmed or own" ON public.capability_sector_notes FOR SELECT TO authenticated
  USING (status = 'confirmed' OR public.can_manage_capability_owner(owner_type, owner_id, auth.uid()));
-- La personne écrit sa phrase elle-même (confirmée) ; une proposition ne vient que de propose_sector_note.
DROP POLICY IF EXISTS "Sector notes: owner writes" ON public.capability_sector_notes;
CREATE POLICY "Sector notes: owner writes" ON public.capability_sector_notes FOR INSERT TO authenticated
  WITH CHECK (status = 'confirmed' AND source = 'manual' AND public.can_manage_capability_owner(owner_type, owner_id, auth.uid()));
DROP POLICY IF EXISTS "Sector notes: owner edits" ON public.capability_sector_notes;
CREATE POLICY "Sector notes: owner edits" ON public.capability_sector_notes FOR UPDATE TO authenticated
  USING (public.can_manage_capability_owner(owner_type, owner_id, auth.uid()))
  WITH CHECK (status = 'confirmed' AND public.can_manage_capability_owner(owner_type, owner_id, auth.uid()));
DROP POLICY IF EXISTS "Sector notes: owner deletes" ON public.capability_sector_notes;
CREATE POLICY "Sector notes: owner deletes" ON public.capability_sector_notes FOR DELETE TO authenticated
  USING (public.can_manage_capability_owner(owner_type, owner_id, auth.uid()));

-- L'assistant de la personne propose la phrase d'un de ses secteurs (connecteur) : elle arrive « à valider » et ne
-- remplace jamais une phrase confirmée. Le secteur doit être celui d'une de ses compétences.
CREATE OR REPLACE FUNCTION public.propose_sector_note(p_topic_id uuid, p_description_fr text, p_description_en text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_fr text := nullif(left(btrim(coalesce(p_description_fr, '')), 400), '');
  v_en text := nullif(left(btrim(coalesce(p_description_en, '')), 400), '');
  v_status text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF coalesce(v_fr, v_en) IS NULL OR length(coalesce(v_fr, v_en)) < 2 THEN
    RAISE EXCEPTION 'Write one sentence' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM capabilities c WHERE c.owner_type = 'profile' AND c.owner_id = v_uid
                   AND c.sector_topic_id = p_topic_id AND c.status IN ('confirmed', 'inferred')) THEN
    RAISE EXCEPTION 'The sector must be one of the user''s skill sectors (list_my_skills)' USING ERRCODE = '22023';
  END IF;
  SELECT status INTO v_status FROM capability_sector_notes
    WHERE owner_type = 'profile' AND owner_id = v_uid AND topic_id = p_topic_id;
  IF v_status = 'confirmed' THEN RETURN jsonb_build_object('skipped', true, 'reason', 'already written'); END IF;
  INSERT INTO capability_sector_notes (owner_type, owner_id, topic_id, description, description_i18n, status, source, updated_at)
  VALUES ('profile', v_uid, p_topic_id, coalesce(v_fr, v_en), jsonb_strip_nulls(jsonb_build_object('fr', v_fr, 'en', v_en)),
    'proposed', 'assistant', now())
  ON CONFLICT (owner_type, owner_id, topic_id) DO UPDATE
    SET description = EXCLUDED.description, description_i18n = EXCLUDED.description_i18n, updated_at = now()
    WHERE capability_sector_notes.status = 'proposed';
  RETURN jsonb_build_object('topic_id', p_topic_id, 'status', 'proposed');
END $$;
REVOKE ALL ON FUNCTION public.propose_sector_note(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.propose_sector_note(uuid, text, text) TO authenticated;

-- Valider une proposition (la personne) : elle devient sa phrase.
CREATE OR REPLACE FUNCTION public.confirm_sector_note(p_owner_type text, p_owner_id uuid, p_topic_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_manage_capability_owner(p_owner_type, p_owner_id, auth.uid()) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE capability_sector_notes SET status = 'confirmed', updated_at = now()
  WHERE owner_type = p_owner_type AND owner_id = p_owner_id AND topic_id = p_topic_id;
END $$;
REVOKE ALL ON FUNCTION public.confirm_sector_note(text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_sector_note(text, uuid, uuid) TO authenticated;

-- ── Retrait des domaines ──────────────────────────────────────────────────────────────────────────────────────
-- 1. La description d'un domaine confirmé devient la phrase de son secteur (le sien, sinon celui de la plupart de
--    ses compétences), sans écraser une phrase existante.
INSERT INTO public.capability_sector_notes (owner_type, owner_id, topic_id, description, description_i18n, status, source)
SELECT DISTINCT ON (d.owner_type, d.owner_id, s.topic_id)
  d.owner_type, d.owner_id, s.topic_id, btrim(d.description), coalesce(d.description_i18n, '{}'::jsonb), 'confirmed', 'domain'
FROM public.capabilities d
CROSS JOIN LATERAL (
  SELECT coalesce(d.sector_topic_id, (
    SELECT m.sector_topic_id FROM public.capabilities m
    WHERE m.domain_id = d.id AND m.sector_topic_id IS NOT NULL
    GROUP BY m.sector_topic_id ORDER BY count(*) DESC LIMIT 1)) AS topic_id
) s
WHERE d.is_domain AND d.status = 'confirmed' AND s.topic_id IS NOT NULL
  AND length(btrim(coalesce(d.description, ''))) BETWEEN 2 AND 400
ORDER BY d.owner_type, d.owner_id, s.topic_id, d.updated_at DESC
ON CONFLICT (owner_type, owner_id, topic_id) DO NOTHING;

-- 2. Les compétences sortent de leur domaine (le déclencheur rétablit leur réservation), puis les domaines, confirmés
--    ou proposés, sont écartés (leur service éventuel se met en pause).
UPDATE public.capabilities SET domain_id = NULL WHERE domain_id IS NOT NULL;
UPDATE public.capabilities SET status = 'dismissed', proposed_members = NULL, updated_at = now()
WHERE is_domain AND status <> 'dismissed';

-- 3. Plus de nouveau domaine : ranger et proposer répondent que les secteurs les remplacent.
CREATE OR REPLACE FUNCTION public.propose_skill_domain(
  p_label_fr text, p_label_en text, p_member_ids uuid[], p_description_fr text DEFAULT NULL, p_description_en text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Domains were replaced by sectors: propose one sentence per sector instead (propose_sector_descriptions)'
    USING ERRCODE = '0A000';
END $$;
CREATE OR REPLACE FUNCTION public.group_capabilities(
  p_ids uuid[], p_label text DEFAULT NULL, p_lang text DEFAULT 'fr', p_domain uuid DEFAULT NULL, p_description text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Domains were replaced by sectors' USING ERRCODE = '0A000';
END $$;

NOTIFY pgrst, 'reload schema';
