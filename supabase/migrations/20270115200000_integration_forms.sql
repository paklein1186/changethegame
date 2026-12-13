-- Formes des dossiers d'intégration (décisions de PA du 2026-12-12 et du 2026-12-13).
-- 1. Un dossier peut être mis en attente : il quitte « À traiter » sur la home et reste dans la liste de /integrer,
--    jusqu'à ce que la personne le reprenne. Il expire toujours au bout de 30 jours (il contient des extraits de
--    documents internes).
ALTER TABLE public.integration_drafts ADD COLUMN IF NOT EXISTS held_at timestamptz;
COMMENT ON COLUMN public.integration_drafts.held_at IS
  'Mis en attente par son auteur : absent de « À traiter », toujours listé sur /integrer. NULL = à traiter.';
-- Seule colonne ajoutée à ce que l'auteur peut écrire (contenu et date), jamais l'échéance.
GRANT UPDATE (held_at) ON public.integration_drafts TO authenticated;

-- 2. Porteur « organisation » : une banque éthique, une fondation, une collectivité ou une entreprise est une
--    organisation, jamais une guilde. La trace d'une intégration peut donc porter sur une organisation seule.
ALTER TABLE public.integration_records ALTER COLUMN guild_id DROP NOT NULL;
ALTER TABLE public.integration_records ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE;
ALTER TABLE public.integration_records DROP CONSTRAINT IF EXISTS integration_records_holder;
ALTER TABLE public.integration_records ADD CONSTRAINT integration_records_holder CHECK (guild_id IS NOT NULL OR company_id IS NOT NULL);

DROP POLICY IF EXISTS "Integration records: validator and guild admins read" ON public.integration_records;
CREATE POLICY "Integration records: validator and guild admins read" ON public.integration_records FOR SELECT TO authenticated
  USING (validated_by = auth.uid()
    OR (guild_id IS NOT NULL AND public.is_guild_admin(guild_id, auth.uid()))
    OR (company_id IS NOT NULL AND public.is_company_admin(company_id, auth.uid())));

-- Fin d'une validation dont le porteur est une organisation seule (le chemin guilde reste finish_integration).
CREATE OR REPLACE FUNCTION public.finish_integration_org(p_draft_id uuid, p_company_id uuid, p_created jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  d integration_drafts%ROWTYPE;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO d FROM integration_drafts WHERE id = p_draft_id AND user_id = v_uid AND expires_at > now() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dossier introuvable' USING ERRCODE = '22023'; END IF;
  IF NOT public.is_company_admin(p_company_id, v_uid) THEN
    RAISE EXCEPTION 'Seuls les administrateurs de l''organisation valident une intégration' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(coalesce(p_created, '{}'::jsonb)) <> 'object' OR octet_length(coalesce(p_created, '{}'::jsonb)::text) > 50000 THEN
    RAISE EXCEPTION 'Liste des créations invalide' USING ERRCODE = '22023';
  END IF;
  INSERT INTO integration_records (guild_id, company_id, validated_by, assistant, format, guild_created, created)
  VALUES (NULL, p_company_id, v_uid, d.assistant, d.format, false, coalesce(p_created, '{}'::jsonb))
  RETURNING id INTO v_id;
  DELETE FROM integration_drafts WHERE id = d.id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.finish_integration_org(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finish_integration_org(uuid, uuid, jsonb) TO authenticated;

-- 3. Acteurs extérieurs du dossier (financeurs, partenaires…) et organisation porteuse : guildes et organisations
--    de même nom. SECURITY INVOKER : la personne ne voit que ce que ses droits lui laissent voir.
CREATE OR REPLACE FUNCTION public.find_integration_actor_matches(p_names text[])
RETURNS TABLE (idx integer, entity_type text, id uuid, name text, i_am_admin boolean)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH t AS (
    SELECT (o - 1)::int AS idx, public.norm_entity_name(v) AS n
    FROM unnest(p_names[1:50]) WITH ORDINALITY AS u(v, o)
  )
  SELECT t.idx, 'GUILD'::text, g.id, g.name,
    public.is_guild_admin(g.id, auth.uid()) OR public.is_platform_superadmin(auth.uid())
  FROM t JOIN guilds g ON public.norm_entity_name(g.name) = t.n
  WHERE t.n <> '' AND NOT coalesce(g.is_deleted, false) AND NOT coalesce(g.is_draft, false)
  UNION ALL
  SELECT t.idx, 'COMPANY'::text, c.id, c.name,
    public.is_company_admin(c.id, auth.uid()) OR public.is_platform_superadmin(auth.uid())
  FROM t JOIN companies c ON public.norm_entity_name(c.name) = t.n
  WHERE t.n <> '' AND NOT coalesce(c.is_deleted, false)
$$;
REVOKE ALL ON FUNCTION public.find_integration_actor_matches(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_integration_actor_matches(text[]) TO authenticated;

-- 4. « À traiter » : les dossiers mis en attente n'y figurent plus (repris de 20270115160000, une seule ligne change).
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
    WHERE d.user_id = me.uid AND d.expires_at > now() AND d.held_at IS NULL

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
