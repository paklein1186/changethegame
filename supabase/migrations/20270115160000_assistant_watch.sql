-- Veille de l'assistant (décisions de PA, 2026-12-12). Après la validation d'un dossier, l'assistant de la personne
-- peut installer chez lui une tâche planifiée qui suit ce qu'il voit (web public et connecteurs branchés : PA a choisi
-- « tout ce que l'assistant voit ») et propose ce qu'il trouve. Ce lot ajoute :
-- - les projets (nouvelle quête d'une guilde) et les acteurs (partenaire, financeur, lieu…) parmi les propositions,
--   toujours à valider : jamais publiés automatiquement, jamais créés sans la personne ; un acteur absent de
--   changethegame est listé « à inviter », jamais créé ;
-- - la provenance de chaque proposition (source publique ou interne) : le mode automatique ne publie que ce qui
--   vient d'une source publique, sauf si la personne coche aussi les sources internes (auto_internal) ;
-- - les veilles (assistant_watches) : ce qu'une veille suit, à quel rythme, quand elle est passée.

ALTER TABLE public.assistant_proposals ALTER COLUMN quest_id DROP NOT NULL;
ALTER TABLE public.assistant_proposals ADD COLUMN IF NOT EXISTS guild_id uuid REFERENCES public.guilds(id) ON DELETE CASCADE;
ALTER TABLE public.assistant_proposals ADD COLUMN IF NOT EXISTS source_visibility text NOT NULL DEFAULT 'public'
  CHECK (source_visibility IN ('public', 'interne'));
ALTER TABLE public.assistant_proposals DROP CONSTRAINT IF EXISTS assistant_proposals_kind_check;
ALTER TABLE public.assistant_proposals ADD CONSTRAINT assistant_proposals_kind_check
  CHECK (kind IN ('besoin', 'ressource', 'nouvelle', 'tache', 'projet', 'acteur'));
ALTER TABLE public.assistant_proposals DROP CONSTRAINT IF EXISTS assistant_proposals_status_check;
ALTER TABLE public.assistant_proposals ADD CONSTRAINT assistant_proposals_status_check
  CHECK (status IN ('pending', 'applied', 'auto_applied', 'dismissed', 'a_inviter'));
ALTER TABLE public.assistant_proposals DROP CONSTRAINT IF EXISTS assistant_proposals_target_check;
ALTER TABLE public.assistant_proposals ADD CONSTRAINT assistant_proposals_target_check
  CHECK ((quest_id IS NOT NULL) <> (guild_id IS NOT NULL));
CREATE INDEX IF NOT EXISTS assistant_proposals_guild_idx ON public.assistant_proposals (guild_id) WHERE guild_id IS NOT NULL;

ALTER TABLE public.assistant_settings ADD COLUMN IF NOT EXISTS auto_internal boolean NOT NULL DEFAULT false;

-- Les transitions permises : à traiter → publiée, publiée par l'assistant, écartée ou « à inviter » ;
-- « à inviter » → publiée (l'acteur a été invité ou relié) ou écartée. Une publication automatique respecte les
-- réglages de la personne : seulement les types cochés, jamais projets ni acteurs, et une source interne
-- seulement si elle a coché « aussi pour les sources internes ».
CREATE OR REPLACE FUNCTION public.guard_assistant_proposal()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_settings record;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'pending' AND NEW.status IN ('applied', 'auto_applied', 'dismissed', 'a_inviter'))
    OR (OLD.status = 'a_inviter' AND NEW.status IN ('applied', 'dismissed'))) THEN
    RAISE EXCEPTION 'Proposition déjà traitée' USING ERRCODE = '22023';
  END IF;
  IF NEW.status = 'pending' AND (NEW.applied_id IS NOT NULL OR NEW.decided_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Une proposition à traiter n''a pas de décision' USING ERRCODE = '22023';
  END IF;
  IF NEW.status = 'auto_applied' AND OLD.status = 'pending' THEN
    SELECT auto_kinds, auto_internal INTO v_settings FROM assistant_settings WHERE user_id = NEW.user_id;
    IF NEW.kind IN ('projet', 'acteur') OR v_settings IS NULL OR NOT (NEW.kind = ANY(v_settings.auto_kinds))
       OR (NEW.source_visibility = 'interne' AND NOT v_settings.auto_internal) THEN
      RAISE EXCEPTION 'Cette proposition attend l''accord de la personne' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NEW.status NOT IN ('pending', 'a_inviter') AND NEW.decided_at IS NULL THEN NEW.decided_at := now(); END IF;
  RETURN NEW;
END $$;

-- Qui propose quoi. Sur une quête : besoins pour ses responsables, tâches et nouvelles pour son équipe,
-- ressources et acteurs pour ses membres. Sur une guilde : projets et acteurs pour ses membres.
DROP FUNCTION IF EXISTS public.assistant_can_propose(uuid, text, uuid);
CREATE OR REPLACE FUNCTION public.assistant_can_propose(p_quest_id uuid, p_guild_id uuid, p_kind text, p_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN p_quest_id IS NOT NULL THEN CASE
      WHEN p_kind = 'projet' THEN false
      WHEN public.is_quest_admin(p_quest_id, p_uid) THEN true
      WHEN p_kind = 'besoin' THEN false
      WHEN p_kind IN ('tache', 'nouvelle') THEN public.quest_register_level(p_quest_id, p_uid) >= 4
      ELSE public.quest_register_level(p_quest_id, p_uid) >= 3 END
    WHEN p_guild_id IS NOT NULL THEN
      p_kind IN ('projet', 'acteur')
      AND (public.is_guild_admin(p_guild_id, p_uid)
           OR EXISTS (SELECT 1 FROM guild_members WHERE guild_id = p_guild_id AND user_id = p_uid))
    ELSE false END;
$$;

DROP FUNCTION IF EXISTS public.save_assistant_proposals(uuid, jsonb, text, text);
CREATE OR REPLACE FUNCTION public.save_assistant_proposals(
  p_quest_id uuid, p_items jsonb, p_origin text DEFAULT 'conversation', p_assistant text DEFAULT NULL, p_guild_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_kind text;
  v_title text;
  v_desc text;
  v_role text;
  v_etype text;
  v_eid uuid;
  v_vis text;
  v_payload jsonb;
  v_id uuid;
  v_saved jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Connexion requise' USING ERRCODE = '42501'; END IF;
  IF (p_quest_id IS NULL) = (p_guild_id IS NULL) THEN
    RAISE EXCEPTION 'Une quête ou une guilde, pas les deux' USING ERRCODE = '22023';
  END IF;
  IF p_quest_id IS NOT NULL AND (NOT EXISTS (SELECT 1 FROM quests WHERE id = p_quest_id AND NOT coalesce(is_deleted, false))
     OR public.quest_access_level(p_quest_id, v_uid) = 'none') THEN
    RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF p_guild_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM guilds WHERE id = p_guild_id AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'Guilde introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(p_origin, '') NOT IN ('conversation', 'veille') THEN RAISE EXCEPTION 'Origine inconnue' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'Entre 1 et 20 propositions' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM assistant_proposals WHERE user_id = v_uid AND status = 'pending' AND expires_at > now()) >= 200 THEN
    RAISE EXCEPTION '200 propositions attendent déjà : publiez ou écartez-en d''abord' USING ERRCODE = '54000';
  END IF;
  DELETE FROM assistant_proposals WHERE user_id = v_uid AND expires_at <= now() AND status = 'pending';

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_kind := v_item->>'kind';
    v_title := btrim(coalesce(v_item->>'title', ''));
    v_desc := nullif(btrim(coalesce(v_item->>'description', '')), '');
    v_vis := CASE WHEN v_item->>'source_visibility' = 'interne' THEN 'interne' ELSE 'public' END;
    IF v_kind IS NULL OR v_kind NOT IN ('besoin', 'ressource', 'nouvelle', 'tache', 'projet', 'acteur') THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'type inconnu'); CONTINUE;
    END IF;
    IF length(v_title) NOT BETWEEN 1 AND 200 OR length(coalesce(v_desc, '')) > (CASE WHEN v_kind = 'nouvelle' THEN 5000 ELSE 2000 END) THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'titre de 1 à 200 caractères, texte trop long'); CONTINUE;
    END IF;
    IF NOT public.assistant_can_propose(p_quest_id, p_guild_id, v_kind, v_uid) THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason',
        CASE WHEN v_kind = 'projet' AND p_quest_id IS NOT NULL THEN 'un projet se propose à une guilde'
             WHEN p_guild_id IS NOT NULL AND v_kind NOT IN ('projet', 'acteur') THEN 'besoins, ressources, nouvelles et tâches se proposent sur une quête'
             WHEN p_guild_id IS NOT NULL THEN 'rejoignez d''abord la guilde'
             WHEN v_kind = 'besoin' THEN 'seuls les responsables de la quête ajoutent ses besoins'
             WHEN v_kind IN ('ressource', 'acteur') THEN 'rejoignez d''abord la quête'
             ELSE 'réservé à l''équipe de la quête' END);
      CONTINUE;
    END IF;
    -- Une proposition écartée compte aussi : la veille repasse sur les mêmes pages et ne doit pas la ramener.
    IF EXISTS (SELECT 1 FROM assistant_proposals WHERE user_id = v_uid AND kind = v_kind
                 AND quest_id IS NOT DISTINCT FROM p_quest_id AND guild_id IS NOT DISTINCT FROM p_guild_id
                 AND lower(payload->>'title') = lower(v_title) AND created_at > now() - interval '90 days') THEN
      v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'déjà proposé'); CONTINUE;
    END IF;

    v_role := NULL; v_etype := NULL; v_eid := NULL;
    IF v_kind = 'acteur' THEN
      v_role := coalesce(nullif(v_item->>'role', ''), CASE WHEN p_quest_id IS NOT NULL THEN 'partner' ELSE 'member' END);
      IF (p_quest_id IS NOT NULL AND v_role NOT IN ('partner', 'funder', 'sponsor', 'place_concerned'))
         OR (p_guild_id IS NOT NULL AND v_role NOT IN ('member', 'network_place')) THEN
        v_skipped := v_skipped || jsonb_build_object('title', left(v_title, 80), 'reason', 'rôle inconnu'); CONTINUE;
      END IF;
      -- Un acteur déjà sur changethegame (trouvé par find_existing) : on garde son id s'il existe vraiment.
      IF upper(coalesce(v_item->>'entity_type', '')) IN ('GUILD', 'COMPANY') AND coalesce(v_item->>'entity_id', '') ~ '^[0-9a-f-]{36}$' THEN
        v_etype := upper(v_item->>'entity_type');
        v_eid := (v_item->>'entity_id')::uuid;
        IF (v_etype = 'GUILD' AND NOT EXISTS (SELECT 1 FROM guilds WHERE id = v_eid AND NOT coalesce(is_deleted, false)))
           OR (v_etype = 'COMPANY' AND NOT EXISTS (SELECT 1 FROM companies WHERE id = v_eid)) THEN
          v_etype := NULL; v_eid := NULL;
        END IF;
      END IF;
    END IF;

    v_payload := jsonb_strip_nulls(jsonb_build_object(
      'title', v_title, 'description', v_desc,
      'category', CASE WHEN v_kind = 'besoin' THEN coalesce(nullif(v_item->>'category', ''), 'GENERAL') END,
      'resource_kind', CASE WHEN v_kind = 'ressource' THEN coalesce(nullif(v_item->>'resource_kind', ''), 'autre') END,
      'nature', CASE WHEN v_kind = 'projet' THEN CASE WHEN v_item->>'nature' IN ('idee', 'projet', 'mission') THEN v_item->>'nature' ELSE 'projet' END END,
      -- Projet : créé en brouillon dans la guilde par son admin, sinon proposé à sa coordination (propose_guild_quest).
      'route', CASE WHEN v_kind = 'projet' THEN CASE WHEN public.is_guild_admin(p_guild_id, v_uid) THEN 'create' ELSE 'propose' END END,
      'role', v_role, 'entity_type', v_etype, 'entity_id', v_eid,
      'url', CASE WHEN coalesce(v_item->>'url', '') ~ '^https://' THEN left(v_item->>'url', 500) END));
    INSERT INTO assistant_proposals (user_id, quest_id, guild_id, kind, payload, source, assistant, origin, source_visibility)
    VALUES (v_uid, p_quest_id, p_guild_id, v_kind, v_payload, left(nullif(btrim(coalesce(v_item->>'source', '')), ''), 500),
            left(p_assistant, 60), p_origin, v_vis)
    RETURNING id INTO v_id;
    v_saved := v_saved || jsonb_build_object('id', v_id, 'kind', v_kind, 'title', v_title, 'source_visibility', v_vis);
  END LOOP;
  RETURN jsonb_build_object('saved', v_saved, 'skipped', v_skipped);
END $$;

-- Les veilles : ce que l'agent de la personne suit. La tâche planifiée vit dans son assistant ; ici, de quoi
-- reprendre à chaque passage (sources, quêtes et guilde suivies, dernier passage).
CREATE TABLE IF NOT EXISTS public.assistant_watches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 120),
  guild_id uuid REFERENCES public.guilds(id) ON DELETE CASCADE,
  quest_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(quest_ids) <= 30),
  -- [{ "url": "https://…", "label": "…" }] et, en clair, ce que l'assistant peut lire d'autre (boîte mail, Drive…).
  sources jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(sources) = 'array' AND jsonb_array_length(sources) <= 40),
  other_sources text CHECK (other_sources IS NULL OR length(other_sources) <= 1000),
  cadence text NOT NULL DEFAULT 'hebdomadaire' CHECK (cadence IN ('quotidienne', 'hebdomadaire', 'mensuelle')),
  active boolean NOT NULL DEFAULT true,
  last_run_at timestamptz,
  last_run_note text CHECK (last_run_note IS NULL OR length(last_run_note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (guild_id IS NOT NULL OR cardinality(quest_ids) > 0)
);
CREATE INDEX IF NOT EXISTS assistant_watches_user_idx ON public.assistant_watches (user_id);
ALTER TABLE public.assistant_watches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Assistant watches: own" ON public.assistant_watches;
CREATE POLICY "Assistant watches: own" ON public.assistant_watches FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.assistant_watches TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_assistant_watch()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' AND (SELECT count(*) FROM assistant_watches WHERE user_id = NEW.user_id) >= 10 THEN
    RAISE EXCEPTION '10 veilles au plus' USING ERRCODE = '54000';
  END IF;
  -- On ne suit que ce qu'on voit.
  IF NEW.guild_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM guilds WHERE id = NEW.guild_id AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'Guilde introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(NEW.quest_ids) q WHERE public.quest_access_level(q, NEW.user_id) = 'none') THEN
    RAISE EXCEPTION 'Quête introuvable' USING ERRCODE = 'P0002';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_assistant_watch ON public.assistant_watches;
CREATE TRIGGER trg_guard_assistant_watch BEFORE INSERT OR UPDATE ON public.assistant_watches
  FOR EACH ROW EXECUTE FUNCTION public.guard_assistant_watch();

REVOKE ALL ON FUNCTION public.assistant_can_propose(uuid, uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_assistant_proposals(uuid, jsonb, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assistant_can_propose(uuid, uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_assistant_proposals(uuid, jsonb, text, text, uuid) TO authenticated;

-- « À traiter » : les propositions en attente, par quête ou par guilde.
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
    SELECT 'assistant_proposal', CASE WHEN p.quest_id IS NOT NULL THEN 'QUEST' ELSE 'GUILD' END, coalesce(p.quest_id, p.guild_id), p.id, p.created_at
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
