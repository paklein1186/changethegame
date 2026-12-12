-- Propositions de l'assistant (décisions de PA, 2026-12-12). L'assistant d'une personne (dans une conversation, ou
-- son agent de veille, tâche planifiée qui tourne avec ses droits) propose pour une quête des besoins, des ressources,
-- des nouvelles et des tâches. Par défaut tout attend que la personne publie ou écarte (Mon espace › Mon assistant,
-- « À traiter ») ; elle peut choisir, type par type, de laisser son assistant publier directement
-- (assistant_settings.auto_kinds). Les entités (guildes, quêtes, organisations) ne sont jamais concernées : elles
-- passent par un dossier d'intégration. Publier passe par les écritures habituelles, avec les droits de la personne.

CREATE TABLE IF NOT EXISTS public.assistant_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  auto_kinds text[] NOT NULL DEFAULT '{}' CHECK (auto_kinds <@ ARRAY['besoin', 'ressource', 'nouvelle', 'tache']::text[]),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.assistant_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Assistant settings: own" ON public.assistant_settings;
CREATE POLICY "Assistant settings: own" ON public.assistant_settings FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE ON public.assistant_settings TO authenticated;

CREATE TABLE IF NOT EXISTS public.assistant_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  quest_id uuid NOT NULL REFERENCES public.quests(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('besoin', 'ressource', 'nouvelle', 'tache')),
  -- title, description, et selon le type : category (besoin), resource_kind (ressource).
  payload jsonb NOT NULL,
  source text CHECK (source IS NULL OR length(source) <= 500),
  assistant text CHECK (assistant IS NULL OR length(assistant) <= 60),
  origin text NOT NULL DEFAULT 'conversation' CHECK (origin IN ('conversation', 'veille')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied', 'auto_applied', 'dismissed')),
  applied_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days'
);
CREATE INDEX IF NOT EXISTS assistant_proposals_user_idx ON public.assistant_proposals (user_id, status, created_at DESC);
ALTER TABLE public.assistant_proposals ENABLE ROW LEVEL SECURITY;

-- Seule la personne lit et décide ses propositions ; elles s'écrivent par save_assistant_proposals.
DROP POLICY IF EXISTS "Assistant proposals: own read" ON public.assistant_proposals;
CREATE POLICY "Assistant proposals: own read" ON public.assistant_proposals FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Assistant proposals: own decide" ON public.assistant_proposals;
CREATE POLICY "Assistant proposals: own decide" ON public.assistant_proposals FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Assistant proposals: own delete" ON public.assistant_proposals;
CREATE POLICY "Assistant proposals: own delete" ON public.assistant_proposals FOR DELETE TO authenticated USING (user_id = auth.uid());
GRANT SELECT, DELETE ON public.assistant_proposals TO authenticated;
GRANT UPDATE (payload, status, applied_id, decided_at) ON public.assistant_proposals TO authenticated;

-- Une décision se prend une fois : une proposition publiée ou écartée ne redevient pas « à traiter ».
CREATE OR REPLACE FUNCTION public.guard_assistant_proposal()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'pending' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Proposition déjà traitée' USING ERRCODE = '22023';
  END IF;
  IF NEW.status = 'pending' AND (NEW.applied_id IS NOT NULL OR NEW.decided_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Une proposition à traiter n''a pas de décision' USING ERRCODE = '22023';
  END IF;
  IF NEW.status <> 'pending' AND NEW.decided_at IS NULL THEN NEW.decided_at := now(); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_assistant_proposal ON public.assistant_proposals;
CREATE TRIGGER trg_guard_assistant_proposal BEFORE UPDATE ON public.assistant_proposals
  FOR EACH ROW EXECUTE FUNCTION public.guard_assistant_proposal();

-- Ce que la personne peut proposer sur une quête, selon sa place dans la quête : les besoins sont réservés à
-- ses responsables (comme à la création manuelle), les tâches et les nouvelles à son équipe, les ressources à
-- ses membres. Publier reste soumis aux règles de chaque table.
CREATE OR REPLACE FUNCTION public.assistant_can_propose(p_quest_id uuid, p_kind text, p_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN public.is_quest_admin(p_quest_id, p_uid) THEN true
    WHEN p_kind = 'besoin' THEN false
    WHEN p_kind IN ('tache', 'nouvelle') THEN public.quest_register_level(p_quest_id, p_uid) >= 4
    ELSE public.quest_register_level(p_quest_id, p_uid) >= 3
  END;
$$;

-- Enregistre les propositions. Les doublons (même quête, même type, même titre, proposés ou publiés depuis
-- 90 jours) sont ignorés : l'agent de veille peut repasser sur les mêmes pages sans rien répéter.
CREATE OR REPLACE FUNCTION public.save_assistant_proposals(p_quest_id uuid, p_items jsonb, p_origin text DEFAULT 'conversation', p_assistant text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_kind text;
  v_title text;
  v_desc text;
  v_payload jsonb;
  v_id uuid;
  v_saved jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM quests WHERE id = p_quest_id AND NOT coalesce(is_deleted, false))
     OR public.quest_access_level(p_quest_id, v_uid) = 'none' THEN
    RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(p_origin, '') NOT IN ('conversation', 'veille') THEN RAISE EXCEPTION 'Origine inconnue' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'Entre 1 et 20 propositions' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM assistant_proposals WHERE user_id = v_uid AND status = 'pending' AND expires_at > now()) >= 200 THEN
    RAISE EXCEPTION '200 propositions attendent déjà : publiez ou écartez-en d''abord' USING ERRCODE = '54000';
  END IF;
  DELETE FROM assistant_proposals WHERE user_id = v_uid AND expires_at <= now();

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_kind := v_item->>'kind';
    v_title := btrim(coalesce(v_item->>'title', ''));
    v_desc := nullif(btrim(coalesce(v_item->>'description', '')), '');
    IF v_kind NOT IN ('besoin', 'ressource', 'nouvelle', 'tache') THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'type inconnu'); CONTINUE;
    END IF;
    IF length(v_title) NOT BETWEEN 1 AND 200 OR length(coalesce(v_desc, '')) > (CASE WHEN v_kind = 'nouvelle' THEN 5000 ELSE 2000 END) THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'titre de 1 à 200 caractères, texte trop long'); CONTINUE;
    END IF;
    IF NOT public.assistant_can_propose(p_quest_id, v_kind, v_uid) THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason',
        CASE v_kind WHEN 'besoin' THEN 'seuls les responsables de la quête ajoutent ses besoins'
                    WHEN 'ressource' THEN 'rejoignez d''abord la quête'
                    ELSE 'réservé à l''équipe de la quête' END);
      CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM assistant_proposals WHERE user_id = v_uid AND quest_id = p_quest_id AND kind = v_kind
                 AND lower(payload->>'title') = lower(v_title) AND status <> 'dismissed' AND created_at > now() - interval '90 days') THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'déjà proposé'); CONTINUE;
    END IF;
    v_payload := jsonb_strip_nulls(jsonb_build_object(
      'title', v_title, 'description', v_desc,
      'category', CASE WHEN v_kind = 'besoin' THEN coalesce(nullif(v_item->>'category', ''), 'GENERAL') END,
      'resource_kind', CASE WHEN v_kind = 'ressource' THEN coalesce(nullif(v_item->>'resource_kind', ''), 'autre') END));
    INSERT INTO assistant_proposals (user_id, quest_id, kind, payload, source, assistant, origin)
    VALUES (v_uid, p_quest_id, v_kind, v_payload, left(nullif(btrim(coalesce(v_item->>'source', '')), ''), 500), left(p_assistant, 60), p_origin)
    RETURNING id INTO v_id;
    v_saved := v_saved || jsonb_build_object('id', v_id, 'kind', v_kind, 'title', v_title);
  END LOOP;
  RETURN jsonb_build_object('saved', v_saved, 'skipped', v_skipped);
END $$;

REVOKE ALL ON FUNCTION public.assistant_can_propose(uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_assistant_proposals(uuid, jsonb, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assistant_can_propose(uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_assistant_proposals(uuid, jsonb, text, text) TO authenticated;

-- « À traiter » : les propositions en attente, par quête.
CREATE OR REPLACE FUNCTION public.home_pending_actions()
RETURNS TABLE (kind text, context_type text, context_id uuid, context_name text, total integer, first_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  items AS (
    -- Réservations à accepter ou refuser (prestataire).
    SELECT 'booking'::text AS kind, 'PROFILE'::text AS ctype, me.uid AS cid, b.id AS item_id, b.created_at AS at
    FROM bookings b, me
    WHERE b.provider_user_id = me.uid AND b.status IN ('PENDING', 'REQUESTED') AND NOT coalesce(b.is_deleted, false)

    -- Dossiers d'intégration préparés par l'assistant, à relire puis valider (la validation les supprime).
    UNION ALL
    SELECT 'integration_draft', 'PROFILE', me.uid, d.id, d.updated_at
    FROM integration_drafts d, me
    WHERE d.user_id = me.uid AND d.expires_at > now()

    -- Demandes de badge, pour les admins de la guilde.
    UNION ALL
    SELECT 'role_request', 'GUILD', r.guild_id, r.id, r.created_at
    FROM guild_role_requests r, me
    WHERE r.status = 'pending' AND r.user_id <> me.uid AND public.is_guild_admin(r.guild_id, me.uid)

    -- Candidatures à la guilde.
    UNION ALL
    SELECT 'guild_application', 'GUILD', a.guild_id, a.id, a.created_at
    FROM guild_applications a, me
    WHERE a.status = 'PENDING' AND a.applicant_user_id <> me.uid AND public.is_guild_admin(a.guild_id, me.uid)

    -- Appartenances à confirmer, pour le référent de l'entité ou son responsable. manages_seat sans payeur vaut
    -- « je suis le référent de cette entité dans cette guilde » (entity_referent n'est pas ouvert aux comptes).
    -- Les admins de la guilde ne les voient pas ici : ils ne décident qu'après 14 jours sans réponse.
    UNION ALL
    SELECT 'affiliation', 'GUILD', f.guild_id, f.id, f.created_at
    FROM guild_affiliations f, me
    WHERE f.status = 'pending' AND f.user_id <> me.uid AND (f.ends_at IS NULL OR f.ends_at > now())
      AND (public.manages_seat(f.guild_id, NULL, f.entity_type, f.entity_id) OR public.is_my_entity(f.entity_type, f.entity_id))

    -- Liens proposés par une guilde ou une quête : l'entité nommée accepte.
    UNION ALL
    SELECT 'link_entity', l.entity_type, l.entity_id, l.id, l.created_at
    FROM guild_entity_links l
    WHERE l.status = 'pending' AND l.requested_by = 'guild' AND public.is_my_entity(l.entity_type, l.entity_id)

    -- Liens demandés par une entité : la guilde accepte.
    UNION ALL
    SELECT 'link_guild', 'GUILD', l.guild_id, l.id, l.created_at
    FROM guild_entity_links l, me
    WHERE l.status = 'pending' AND l.requested_by = 'entity' AND l.quest_id IS NULL AND public.is_guild_admin(l.guild_id, me.uid)

    -- … ou la quête, quand le lien la concerne.
    UNION ALL
    SELECT 'link_quest', 'QUEST', l.quest_id, l.id, l.created_at
    FROM guild_entity_links l, me
    WHERE l.status = 'pending' AND l.requested_by = 'entity' AND l.quest_id IS NOT NULL AND public.is_quest_admin(l.quest_id, me.uid)

    -- Revendications de fiches importées, pour qui gère l'agent importateur.
    UNION ALL
    SELECT 'claim', 'GUILD', c.guild_id, c.id, c.created_at
    FROM guild_claim_requests c, me
    WHERE c.status = 'pending' AND c.user_id <> me.uid AND public.can_decide_guild_claim(c.guild_id)

    -- Sièges payés pas encore attribués, pour qui les gère (jamais pour un simple admin de la guilde).
    UNION ALL
    SELECT 'free_seat', 'GUILD', s.guild_id, s.id, s.created_at
    FROM guild_membership_codes s
    WHERE s.redeemed_by_user_id IS NULL AND s.revoked_at IS NULL AND (s.valid_until IS NULL OR s.valid_until > now())
      AND public.manages_seat(s.guild_id, s.payer_user_id, s.payer_entity_type, s.payer_entity_id)

    -- Compétences devinées sur son profil : confirmées, elles deviennent des services réservables.
    UNION ALL
    SELECT 'skill_to_confirm', 'PROFILE', me.uid, k.id, k.created_at
    FROM capabilities k, me
    WHERE k.owner_type = 'profile' AND k.owner_id = me.uid AND k.status = 'inferred'

    -- Quêtes proposées à la guilde par un membre : sa coordination les active ou les refuse.
    UNION ALL
    SELECT 'quest_proposal', 'GUILD', p.guild_id, p.id, p.created_at
    FROM guild_quest_proposals p, me
    WHERE p.status = 'pending' AND public.is_guild_admin(p.guild_id, me.uid)

    -- Propositions de son assistant (conversation ou veille) sur une quête, à publier ou écarter.
    UNION ALL
    SELECT 'assistant_proposal', 'QUEST', p.quest_id, p.id, p.created_at
    FROM assistant_proposals p, me
    WHERE p.user_id = me.uid AND p.status = 'pending' AND p.expires_at > now()
  )
  SELECT i.kind, i.ctype, i.cid,
    CASE i.ctype
      WHEN 'GUILD' THEN (SELECT g.name FROM guilds g WHERE g.id = i.cid)
      WHEN 'COMPANY' THEN (SELECT c.name FROM companies c WHERE c.id = i.cid)
      WHEN 'QUEST' THEN (SELECT q.title FROM quests q WHERE q.id = i.cid)
      WHEN 'TERRITORY' THEN (SELECT t.name FROM territories t WHERE t.id = i.cid)
    END,
    count(*)::integer,
    (array_agg(i.item_id ORDER BY i.at DESC))[1]
  FROM items i
  WHERE (SELECT uid FROM me) IS NOT NULL
  GROUP BY i.kind, i.ctype, i.cid
$$;

REVOKE ALL ON FUNCTION public.home_pending_actions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.home_pending_actions() TO authenticated;
