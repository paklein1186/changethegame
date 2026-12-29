-- Organisations tenues pour Pi (décisions de PA, 2026-12-29), comme les guildes (20270119590000).
--
-- PA ne gère que Poiethic ; il est pourtant « owner » de 15 autres fiches d'organisation (Ashoka, Yes We Camp,
-- makesense…) qu'il a créées pour d'autres. Il les passe à Pi :
--   - la fiche devient à revendiquer (companies.awaiting_claim, la marque des fiches sans gestionnaire) : la structure
--     la demande (request_company_claim) et un admin de la plateforme décide (decide_company_claim) ;
--   - l'intendant garde ses droits (il reste owner) mais l'organisation sort de son profil (stewarded_company_ids) et
--     de ses vues : my_home_profile ne la compte plus, my_journeys ne la propose plus, ses compétences ne sont plus
--     « les siennes » dans les opportunités ; il en va de même, dans ces vues, des guildes qu'il tient pour Pi ;
--   - à la revendication acceptée, la personne devient owner et créatrice des quêtes de l'organisation que l'intendant
--     avait créées ; l'intendant redevient simple membre (MEMBER, contributeur dans ces quêtes).
-- Seuls les admins de la plateforme passent une organisation à Pi, et seulement une qu'ils gèrent, sans part de
-- sociétaire, commande de sièges ni solde en cours. restore_company_from_pi la leur rend tant qu'aucune demande n'attend.
-- Aucun verrou sur une table existante : une table à part, sans clé étrangère ; les autres fonctions reprennent leur
-- dernière version (identique au journal de Lovable) avec ces seules lignes ajoutées.
-- Retour en arrière : supabase/rollbacks/20270119710000_company_stewardship.sql.

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.company_stewardships (
  company_id uuid PRIMARY KEY,
  steward_user_id uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  -- Ce qu'était la fiche avant, pour la rendre telle quelle (restore_company_from_pi).
  previous_awaiting_claim boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS company_stewardships_steward_idx ON public.company_stewardships (steward_user_id);
COMMENT ON TABLE public.company_stewardships IS
  'Organisations tenues par un intendant pour Pi, en attendant qu''on les reprenne. Écrite seulement par release_company_to_pi, restore_company_from_pi et decide_company_claim.';
ALTER TABLE public.company_stewardships ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_stewardships FROM anon, authenticated;
GRANT SELECT ON public.company_stewardships TO authenticated;
GRANT ALL ON public.company_stewardships TO service_role;
DROP POLICY IF EXISTS "Steward and platform admins read company stewardships" ON public.company_stewardships;
CREATE POLICY "Steward and platform admins read company stewardships" ON public.company_stewardships FOR SELECT TO authenticated
  USING (steward_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.is_platform_superadmin(auth.uid()));

CREATE OR REPLACE FUNCTION public.company_stewarded_by(p_company_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_company_id IS NOT NULL AND p_user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM company_stewardships s WHERE s.company_id = p_company_id AND s.steward_user_id = p_user_id)
$$;
REVOKE ALL ON FUNCTION public.company_stewarded_by(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_stewarded_by(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.company_stewarded_by_me(p_company_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.company_stewarded_by(p_company_id, auth.uid())
$$;
REVOKE ALL ON FUNCTION public.company_stewarded_by_me(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.company_stewarded_by_me(uuid) TO anon, authenticated, service_role;

-- Les organisations qu'une personne tient pour Pi : son profil ne les montre pas. Qu'une fiche attende d'être
-- reprise est déjà public (awaiting_claim, bandeau de la page).
CREATE OR REPLACE FUNCTION public.stewarded_company_ids(p_user_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.company_id FROM company_stewardships s WHERE s.steward_user_id = p_user_id
$$;
REVOKE ALL ON FUNCTION public.stewarded_company_ids(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stewarded_company_ids(uuid) TO anon, authenticated, service_role;

-- Une part de sociétaire, une commande de sièges ou un solde : quelqu'un paie ou détient quelque chose au nom de la
-- structure, on ne la laisse pas reprendre par d'autres.
CREATE OR REPLACE FUNCTION public.company_has_money(p_company_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM shareholdings sh WHERE sh.company_id = p_company_id AND sh.refunded_at IS NULL)
      OR EXISTS (SELECT 1 FROM guild_seat_orders o WHERE upper(coalesce(o.payer_entity_type, '')) IN ('COMPANY', 'ORGANISATION', 'ORGANIZATION')
                   AND o.payer_entity_id = p_company_id AND o.status IN ('active', 'past_due', 'pending'))
      OR EXISTS (SELECT 1 FROM companies c WHERE c.id = p_company_id
                   AND (coalesce(c.coins_balance, 0) <> 0 OR coalesce(c.credits_balance, 0) <> 0))
$$;
REVOKE ALL ON FUNCTION public.company_has_money(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.company_has_money(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.release_company_to_pi(p_company_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); c companies%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.is_platform_superadmin(v_uid)) THEN
    RAISE EXCEPTION 'stewardship.not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO c FROM companies WHERE id = p_company_id FOR UPDATE;
  IF c.id IS NULL OR coalesce(c.is_deleted, false) THEN RAISE EXCEPTION 'stewardship.not_found' USING ERRCODE = '22023'; END IF;
  IF NOT public.is_company_admin(c.id, v_uid) THEN RAISE EXCEPTION 'stewardship.not_allowed' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM company_stewardships s WHERE s.company_id = c.id) THEN RETURN; END IF;
  IF c.awaiting_claim THEN RAISE EXCEPTION 'stewardship.already_claimable' USING ERRCODE = '22023'; END IF;
  IF public.company_has_money(c.id) THEN RAISE EXCEPTION 'stewardship.paid_members' USING ERRCODE = '22023'; END IF;
  INSERT INTO company_stewardships (company_id, steward_user_id, previous_awaiting_claim) VALUES (c.id, v_uid, c.awaiting_claim);
  UPDATE companies SET awaiting_claim = true WHERE id = c.id;
END $$;
REVOKE ALL ON FUNCTION public.release_company_to_pi(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_company_to_pi(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.restore_company_from_pi(p_company_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); s company_stewardships%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'stewardship.not_allowed' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM companies WHERE id = p_company_id FOR UPDATE;
  SELECT * INTO s FROM company_stewardships WHERE company_id = p_company_id;
  IF s.company_id IS NULL THEN RAISE EXCEPTION 'stewardship.not_found' USING ERRCODE = '22023'; END IF;
  IF NOT (s.steward_user_id = v_uid OR public.is_platform_superadmin(v_uid)) THEN
    RAISE EXCEPTION 'stewardship.not_allowed' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM company_claim_requests r WHERE r.company_id = p_company_id AND r.status = 'pending') THEN
    RAISE EXCEPTION 'stewardship.pending_claims' USING ERRCODE = '22023';
  END IF;
  UPDATE companies SET awaiting_claim = s.previous_awaiting_claim WHERE id = p_company_id;
  DELETE FROM company_stewardships WHERE company_id = p_company_id;
END $$;
REVOKE ALL ON FUNCTION public.restore_company_from_pi(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_company_from_pi(uuid) TO authenticated;

-- Appelée par decide_company_claim seulement (pas de droit d'exécution pour les comptes).
CREATE OR REPLACE FUNCTION public.end_company_stewardship(p_company_id uuid, p_new_lead uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s company_stewardships%ROWTYPE;
BEGIN
  SELECT * INTO s FROM company_stewardships WHERE company_id = p_company_id FOR UPDATE;
  IF s.company_id IS NULL THEN RETURN; END IF;
  IF s.steward_user_id IS DISTINCT FROM p_new_lead THEN
    UPDATE company_members SET role = 'MEMBER' WHERE company_id = p_company_id AND user_id = s.steward_user_id;
    -- Les quêtes de l'organisation (hors guilde, que l'intendance des guildes règle) : l'intendant y reste
    -- contributeur, la personne acceptée en devient créatrice. Le registre ne se change que par ses fonctions.
    PERFORM set_config('ctg.quest_cadre_rpc', 'on', true);
    INSERT INTO quest_participants (quest_id, user_id, access_level)
    SELECT q.id, s.steward_user_id, 'contributeur' FROM quests q
    WHERE q.company_id = p_company_id AND q.guild_id IS NULL AND q.created_by_user_id = s.steward_user_id
      AND NOT EXISTS (SELECT 1 FROM quest_participants qp WHERE qp.quest_id = q.id AND qp.user_id = s.steward_user_id);
    UPDATE quest_participants qp SET access_level = 'contributeur'
    FROM quests q
    WHERE q.id = qp.quest_id AND q.company_id = p_company_id AND q.guild_id IS NULL AND qp.user_id = s.steward_user_id
      AND (qp.access_level IS NULL OR qp.access_level IN ('lead', 'equipe'));
    UPDATE quests SET created_by_user_id = p_new_lead
    WHERE company_id = p_company_id AND guild_id IS NULL AND created_by_user_id = s.steward_user_id;
    PERFORM set_config('ctg.quest_cadre_rpc', '', true);
  END IF;
  DELETE FROM company_stewardships WHERE company_id = p_company_id;
END $$;
REVOKE ALL ON FUNCTION public.end_company_stewardship(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.end_company_stewardship(uuid, uuid) TO service_role;

-- L'écran « Fiches que je tiens » (Admin › Organisations) : les organisations que l'admin gère.
CREATE OR REPLACE FUNCTION public.my_stewardable_companies()
RETURNS TABLE (company_id uuid, name text, logo_url text, stewarded boolean, claimable_elsewhere boolean, paid boolean,
  members integer, quests integer, open_needs integer, pending_claims integer, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.is_platform_superadmin(v_uid)) THEN
    RAISE EXCEPTION 'stewardship.not_allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT c.id, c.name::text, c.logo_url::text,
    s.company_id IS NOT NULL,
    s.company_id IS NULL AND c.awaiting_claim,
    public.company_has_money(c.id),
    (SELECT count(*)::int FROM company_members m WHERE m.company_id = c.id),
    (SELECT count(*)::int FROM quests q WHERE q.company_id = c.id AND NOT coalesce(q.is_deleted, false)),
    (SELECT count(*)::int FROM quest_needs n JOIN quests q ON q.id = n.quest_id
      WHERE q.company_id = c.id AND NOT coalesce(q.is_deleted, false) AND upper(coalesce(n.status, 'OPEN')) = 'OPEN'),
    (SELECT count(*)::int FROM company_claim_requests r WHERE r.company_id = c.id AND r.status = 'pending'),
    c.created_at
  FROM companies c
  LEFT JOIN company_stewardships s ON s.company_id = c.id
  WHERE NOT coalesce(c.is_deleted, false)
    AND (s.steward_user_id = v_uid
         OR EXISTS (SELECT 1 FROM company_members m WHERE m.company_id = c.id AND m.user_id = v_uid
                      AND upper(m.role) IN ('ADMIN', 'OWNER')))
  ORDER BY c.name;
END $$;
REVOKE ALL ON FUNCTION public.my_stewardable_companies() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_stewardable_companies() TO authenticated;

-- La revendication acceptée met fin à l'intendance (seule ligne ajoutée à la version 20270116160000).
CREATE OR REPLACE FUNCTION public.decide_company_claim(p_id uuid, p_accept boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r company_claim_requests%ROWTYPE; c companies%ROWTYPE; d record;
BEGIN
  IF p_accept IS NULL OR NOT public.can_decide_company_claim() THEN RAISE EXCEPTION 'Request not found' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM company_claim_requests WHERE id = p_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Request not found' USING ERRCODE = '42501'; END IF;
  -- La fiche d'abord : deux acceptations simultanées ne la donnent pas à deux personnes.
  SELECT * INTO c FROM companies WHERE id = r.company_id FOR UPDATE;
  SELECT * INTO r FROM company_claim_requests WHERE id = p_id AND status = 'pending' FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'already_decided' USING ERRCODE = '22023'; END IF;
  IF p_accept THEN
    IF NOT c.awaiting_claim OR coalesce(c.is_deleted, false) THEN
      RAISE EXCEPTION 'This organisation is not waiting to be claimed' USING ERRCODE = '22023';
    END IF;
    UPDATE company_members SET role = 'owner' WHERE company_id = c.id AND user_id = r.user_id;
    IF NOT FOUND THEN INSERT INTO company_members (company_id, user_id, role) VALUES (c.id, r.user_id, 'owner'); END IF;
    UPDATE companies SET awaiting_claim = false, contact_user_id = coalesce(contact_user_id, r.user_id) WHERE id = c.id;
    -- Une organisation tenue pour Pi : l'intendant redevient simple membre (20270119710000).
    PERFORM public.end_company_stewardship(c.id, r.user_id);
  END IF;
  -- Accepter une personne referme les autres demandes.
  FOR d IN
    UPDATE company_claim_requests SET status = CASE WHEN p_accept AND id = r.id THEN 'accepted' ELSE 'refused' END,
      decided_by = auth.uid(), decided_at = now()
    WHERE status = 'pending' AND (id = r.id OR (p_accept AND company_id = c.id)) RETURNING user_id, status
  LOOP
    PERFORM public.notification_write(auth.uid(), d.user_id, 'COMPANY_CLAIM_DECIDED',
      CASE d.status WHEN 'accepted' THEN 'companyClaimAccepted' ELSE 'companyClaimRefused' END,
      jsonb_build_object('entity', c.name), 'COMPANY', c.id::text, '/companies/' || c.id::text);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.decide_company_claim(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_company_claim(uuid, boolean) TO authenticated;

-- Vues personnelles (seules lignes ajoutées ; versions 20270119500000 et 20270119590000).
CREATE OR REPLACE FUNCTION public.my_home_profile()
RETURNS TABLE (leads_quests integer, admin_guilds integer, admin_companies integer, stewarded_territories integer,
  active_services integer, intent text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid)
  SELECT
    (SELECT count(*)::integer FROM quests q
       WHERE NOT coalesce(q.is_deleted, false)
         AND (q.created_by_user_id = me.uid OR q.id IN (SELECT qp.quest_id FROM quest_participants qp WHERE qp.user_id = me.uid))
         AND public.is_quest_admin(q.id, me.uid)
         -- Fiches tenues pour Pi : ni leurs quêtes, ni la guilde, ni l'organisation ne comptent (PA, 2026-12-29).
         AND NOT public.guild_stewarded_by_me(q.guild_id) AND NOT public.company_stewarded_by_me(q.company_id)),
    (SELECT count(*)::integer FROM guild_members gm JOIN guilds g ON g.id = gm.guild_id
       WHERE gm.user_id = me.uid AND gm.role::text = 'ADMIN' AND NOT coalesce(g.is_deleted, false)
         AND NOT public.guild_stewarded_by_me(g.id)),
    (SELECT count(*)::integer FROM company_members cm WHERE cm.user_id = me.uid AND upper(cm.role) IN ('ADMIN', 'OWNER')
       AND NOT public.company_stewarded_by_me(cm.company_id)),
    (SELECT count(*)::integer FROM trust_edges te
       WHERE te.from_node_type = 'profile' AND te.from_node_id = me.uid AND te.to_node_type = 'territory'
         AND te.edge_type = 'stewardship' AND te.status = 'active'),
    (SELECT count(*)::integer FROM services s
       WHERE s.provider_user_id = me.uid AND s.is_active AND NOT s.is_deleted AND NOT s.is_draft),
    public.my_onboarding_intent()
  FROM me
  WHERE me.uid IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.my_home_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_home_profile() TO authenticated;

CREATE OR REPLACE FUNCTION public.my_journeys()
RETURNS TABLE (journey text, context_type text, context_id uuid, context_name text, ref_id uuid, ref_name text,
  steps jsonb, started_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  filled AS NOT MATERIALIZED (
    -- Une fiche « complète » a un logo et une présentation (jamais de texte de remplissage, cf. AGENTS.md).
    SELECT 'GUILD'::text AS t, g.id, g.name, coalesce(g.logo_url, '') <> '' AND coalesce(btrim(g.description), '') <> '' AS ok
    FROM guilds g WHERE NOT coalesce(g.is_deleted, false)
    UNION ALL
    SELECT 'COMPANY', c.id, c.name, coalesce(c.logo_url, '') <> '' AND coalesce(btrim(c.description), '') <> ''
    FROM companies c WHERE NOT coalesce(c.is_deleted, false)
  ),
  all_journeys AS (
    -- 1. Adhérent·e d'une guilde (adhésion depuis son site ou /rejoindre).
    SELECT 'member'::text AS journey, 'GUILD'::text AS ctype, p.guild_id AS cid, g.name AS cname,
      NULL::uuid AS ref_id, NULL::text AS ref_name, min(p.created_at) AS started,
      jsonb_build_array(
        jsonb_build_object('key', 'paid', 'done', true),
        jsonb_build_object('key', 'introduce', 'done', EXISTS (SELECT 1 FROM feed_posts f
          WHERE f.context_type = 'GUILD' AND f.context_id = p.guild_id AND f.author_user_id = me.uid AND NOT coalesce(f.is_deleted, false))),
        jsonb_build_object('key', 'follow_quest', 'done', EXISTS (SELECT 1 FROM quest_participants qp JOIN quests q ON q.id = qp.quest_id
          WHERE qp.user_id = me.uid AND q.guild_id = p.guild_id))
      ) AS steps
    FROM user_guild_plans p JOIN guilds g ON g.id = p.guild_id, me
    WHERE p.user_id = me.uid AND p.status = 'active' AND NOT coalesce(g.is_deleted, false)
    GROUP BY p.guild_id, g.name, me.uid

    -- 2. Sièges d'une structure : seulement pour qui les gère (manages_seat), jamais pour un simple admin de la guilde.
    UNION ALL
    SELECT 'seats', coalesce(s.payer_entity_type, 'PROFILE'), s.payer_entity_id, e.name, s.guild_id, g.name, min(s.created_at),
      jsonb_build_array(
        jsonb_build_object('key', 'paid', 'done', true),
        jsonb_build_object('key', 'assign', 'done', NOT bool_or(s.redeemed_by_user_id IS NULL)),
        jsonb_build_object('key', 'confirm', 'done', NOT EXISTS (SELECT 1 FROM guild_affiliations f
          WHERE f.guild_id = s.guild_id AND f.entity_type = s.payer_entity_type AND f.entity_id = s.payer_entity_id AND f.status = 'pending'))
      ) || CASE WHEN s.payer_entity_id IS NULL THEN '[]'::jsonb
        ELSE jsonb_build_array(jsonb_build_object('key', 'entity_profile', 'done', coalesce(bool_and(e.ok), false))) END
    FROM guild_membership_codes s
    JOIN guilds g ON g.id = s.guild_id
    LEFT JOIN filled e ON e.t = s.payer_entity_type AND e.id = s.payer_entity_id
    WHERE s.revoked_at IS NULL AND (s.valid_until IS NULL OR s.valid_until > now())
      AND public.manages_seat(s.guild_id, s.payer_user_id, s.payer_entity_type, s.payer_entity_id)
    GROUP BY s.guild_id, g.name, s.payer_entity_type, s.payer_entity_id, e.name

    -- 3. Revendication d'une fiche importée (la dernière demande non refusée par guilde).
    UNION ALL
    SELECT 'claim', 'GUILD', r.guild_id, e.name, NULL, NULL, r.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'requested', 'done', true),
        jsonb_build_object('key', 'accepted', 'done', r.status = 'accepted'),
        jsonb_build_object('key', 'profile', 'done', e.ok),
        jsonb_build_object('key', 'first_quest', 'done', EXISTS (SELECT 1 FROM quests q
          WHERE q.guild_id = r.guild_id AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false)))
      )
    FROM (SELECT DISTINCT ON (c.guild_id) c.* FROM guild_claim_requests c, me
          WHERE c.user_id = me.uid AND c.status IN ('pending', 'accepted') ORDER BY c.guild_id, c.created_at DESC) r
    JOIN filled e ON e.t = 'GUILD' AND e.id = r.guild_id

    -- 4. Réseau intégré par son assistant, une fois le dossier validé : la guilde existe, il reste à la compléter.
    --    Un dossier pas encore validé n'est que dans « À traiter » (home_pending_actions), pas ici.
    UNION ALL
    SELECT 'network', 'GUILD', r.guild_id, e.name, NULL, NULL, r.validated_at,
      jsonb_build_array(
        jsonb_build_object('key', 'deposited', 'done', true),
        jsonb_build_object('key', 'validated', 'done', true),
        jsonb_build_object('key', 'profile', 'done', e.ok),
        -- Pas de besoin sans quête : tant que la guilde n'a aucune quête publiée, la dernière étape est d'en créer une.
        CASE WHEN EXISTS (SELECT 1 FROM quests q WHERE q.guild_id = r.guild_id
                          AND NOT coalesce(q.is_deleted, false) AND NOT coalesce(q.is_draft, false))
          THEN jsonb_build_object('key', 'first_needs', 'done', EXISTS (SELECT 1 FROM quest_needs n JOIN quests q ON q.id = n.quest_id
            WHERE q.guild_id = r.guild_id AND n.status = 'OPEN'))
          ELSE jsonb_build_object('key', 'first_quest', 'done', false) END)
    FROM integration_records r JOIN filled e ON e.t = 'GUILD' AND e.id = r.guild_id, me
    WHERE r.validated_by = me.uid
      AND NOT public.guild_stewarded_by_me(r.guild_id)

    -- 5. Quête dont on est responsable et qui a un cadre (activée depuis le site d'une guilde ou publiée ici).
    UNION ALL
    SELECT 'quest', 'QUEST', q.id, q.title, NULL, NULL, min(c.published_at),
      jsonb_build_array(
        jsonb_build_object('key', 'cadre', 'done', true),
        jsonb_build_object('key', 'team', 'done', (SELECT count(*) FROM quest_participants qp WHERE qp.quest_id = q.id) > 1),
        jsonb_build_object('key', 'needs_reviewed', 'done', NOT EXISTS (SELECT 1 FROM need_suggestions s
          WHERE s.quest_id = q.id AND s.kind = 'implied' AND s.status = 'suggested')),
        jsonb_build_object('key', 'needs', 'done', EXISTS (SELECT 1 FROM quest_needs n WHERE n.quest_id = q.id AND n.status = 'OPEN')))
    FROM quests q JOIN quest_cadres c ON c.quest_id = q.id, me
    WHERE q.closed_at IS NULL AND NOT coalesce(q.is_deleted, false) AND public.is_quest_admin(q.id, me.uid)
      AND NOT public.guild_stewarded_by_me(q.guild_id)
    GROUP BY q.id, q.title

    -- 6. Compétences → services réservables.
    UNION ALL
    SELECT 'skills', 'PROFILE', me.uid, NULL, NULL, NULL, min(k.created_at),
      jsonb_build_array(
        jsonb_build_object('key', 'confirm', 'done', bool_or(k.status = 'confirmed')),
        jsonb_build_object('key', 'service', 'done', EXISTS (SELECT 1 FROM services v
          WHERE v.provider_user_id = me.uid AND coalesce(v.is_active, true) AND NOT coalesce(v.is_deleted, false))),
        jsonb_build_object('key', 'availability', 'done', EXISTS (SELECT 1 FROM availability_rules a
          WHERE a.provider_user_id = me.uid AND coalesce(a.is_active, true))),
        jsonb_build_object('key', 'first_booking', 'done', EXISTS (SELECT 1 FROM bookings b
          WHERE b.provider_user_id = me.uid AND b.status IN ('ACCEPTED', 'CONFIRMED', 'COMPLETED'))))
    FROM capabilities k, me
    WHERE k.owner_type = 'profile' AND k.owner_id = me.uid AND k.category IN ('SKILLS', 'MENTORSHIP') AND k.status <> 'dismissed'
    GROUP BY me.uid

    -- 7. Votre profil, pour un compte de moins de 90 jours (décision de PA du 11/12 : le compte s'ouvre sans rien
    -- demander, le prénom et le nom viennent juste après, le reste ici, à son rythme).
    UNION ALL
    SELECT 'profile', 'PROFILE', me.uid, NULL, NULL, NULL, p.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'name', 'done', coalesce(btrim(p.name), '') <> ''),
        jsonb_build_object('key', 'photo', 'done', coalesce(p.avatar_url, '') <> ''),
        jsonb_build_object('key', 'linkedin', 'done', coalesce(p.linkedin_url, '') <> ''),
        jsonb_build_object('key', 'territory', 'done', EXISTS (SELECT 1 FROM user_territories ut WHERE ut.user_id = me.uid)),
        jsonb_build_object('key', 'interests', 'done', EXISTS (SELECT 1 FROM user_topics tp WHERE tp.user_id = me.uid)))
    FROM profiles p, me
    WHERE p.user_id = me.uid AND p.created_at > now() - interval '90 days'

    -- 8. Votre initiative, créée depuis moins de 90 jours (« Faire connaître mon initiative », ou à la main) :
    -- guilde ou lieu qu'on a créé (hors fiches importées et réseaux intégrés, qui ont leur parcours)…
    UNION ALL
    SELECT 'initiative', 'GUILD', g.id, g.name, NULL, NULL, g.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'presentation', 'done', coalesce(btrim(g.description), '') <> ''),
        jsonb_build_object('key', 'picture', 'done', coalesce(g.logo_url, '') <> ''),
        jsonb_build_object('key', 'members', 'done', (SELECT count(*) FROM guild_members m WHERE m.guild_id = g.id) > 1),
        jsonb_build_object('key', 'first_need', 'done', EXISTS (SELECT 1 FROM quest_needs n JOIN quests q ON q.id = n.quest_id
          WHERE q.guild_id = g.id AND n.status = 'OPEN')))
    FROM guilds g, me
    WHERE g.created_by_user_id = me.uid AND NOT coalesce(g.is_deleted, false) AND g.auto_created_by_agent_id IS NULL
      AND g.created_at > now() - interval '90 days'
      AND NOT EXISTS (SELECT 1 FROM integration_records r WHERE r.guild_id = g.id)

    -- … quête hors guilde qu'on a lancée (une quête à cadre a déjà le parcours « quest »)…
    UNION ALL
    SELECT 'initiative', 'QUEST', q.id, q.title, NULL, NULL, q.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'presentation', 'done', coalesce(btrim(q.description), '') <> ''),
        jsonb_build_object('key', 'picture', 'done', coalesce(q.cover_image_url, '') <> ''),
        jsonb_build_object('key', 'first_need', 'done', EXISTS (SELECT 1 FROM quest_needs n WHERE n.quest_id = q.id AND n.status = 'OPEN')),
        jsonb_build_object('key', 'team', 'done', (SELECT count(*) FROM quest_participants qp WHERE qp.quest_id = q.id) > 1))
    FROM quests q, me
    WHERE q.created_by_user_id = me.uid AND q.guild_id IS NULL AND q.closed_at IS NULL AND NOT coalesce(q.is_deleted, false)
      AND q.created_at > now() - interval '90 days'
      AND NOT EXISTS (SELECT 1 FROM quest_cadres c WHERE c.quest_id = q.id)

    -- … ou organisation dont on est le contact.
    UNION ALL
    SELECT 'initiative', 'COMPANY', c.id, c.name, NULL, NULL, c.created_at,
      jsonb_build_array(
        jsonb_build_object('key', 'presentation', 'done', coalesce(btrim(c.description), '') <> ''),
        jsonb_build_object('key', 'picture', 'done', coalesce(c.logo_url, '') <> ''))
    FROM companies c, me
    WHERE c.contact_user_id = me.uid AND NOT coalesce(c.is_deleted, false) AND c.created_at > now() - interval '90 days'
      AND NOT public.company_stewarded_by_me(c.id)
  )
  ,
  -- Chaque étape porte « skipped » quand la personne l'a passée ; un parcours dont il ne reste que des étapes
  -- passées n'est plus en cours.
  marked AS (
    SELECT j.*, (
      SELECT jsonb_agg(e || jsonb_build_object('skipped', EXISTS (
          SELECT 1 FROM journey_step_skips s
          WHERE s.user_id = (SELECT uid FROM me) AND s.journey = j.journey
            AND s.context_key = coalesce(j.cid::text, '') AND s.step_key = e ->> 'key'))
        ORDER BY o)
      FROM jsonb_array_elements(j.steps) WITH ORDINALITY AS x(e, o)
    ) AS marked_steps
    FROM all_journeys j
  )
  SELECT j.journey, j.ctype, j.cid, j.cname, j.ref_id, j.ref_name, j.marked_steps, j.started
  FROM marked j
  WHERE (SELECT uid FROM me) IS NOT NULL
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(j.marked_steps) e
                WHERE NOT (e ->> 'done')::boolean AND NOT (e ->> 'skipped')::boolean)
$$;

-- Opportunités (version 20270119690000).
CREATE OR REPLACE FUNCTION public.get_opportunities_before_demo_feve(p_scope text DEFAULT 'me'::text, p_guild_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 60)
 RETURNS TABLE(match_id uuid, direction text, quest_id uuid, quest_title text, need_label text, need_kind text, need_category text, helper_type text, helper_id uuid, helper_name text, helper_avatar text, capability_id uuid, capability_label text, capability_status text, reason_fr text, reason_en text, score numeric, territory_ids uuid[], territory_names text[], topic_ids uuid[], my_verdict text, updated_at timestamp with time zone, capability_service_url text, capability_service_title text, request_sent boolean, can_mark_done boolean, done boolean, outcome_id uuid, trust_given boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH me AS (SELECT auth.uid() AS uid),
  -- Les guildes et organisations tenues pour Pi ne sont pas les siennes : leurs compétences ne sont pas les siennes
  -- (PA, 2026-12-29 ; 66 des 94 « vous pouvez aider » passaient par elles).
  my_guilds AS (SELECT gm.guild_id FROM public.guild_members gm, me WHERE gm.user_id = me.uid
                  AND NOT public.guild_stewarded_by(gm.guild_id, me.uid)),
  my_companies AS (SELECT cm.company_id FROM public.company_members cm, me WHERE cm.user_id = me.uid
                     AND NOT public.company_stewarded_by(cm.company_id, me.uid)),
  rows AS (
    SELECT m.id AS match_id, m.quest_id, q.title AS quest_title, q.public_visibility, q.guild_id AS quest_guild_id,
           q.created_by_user_id AS quest_owner,
           public.guild_stewarded_by(q.guild_id, (SELECT uid FROM me))
             OR public.company_stewarded_by(q.company_id, (SELECT uid FROM me)) AS quest_held_for_pi,
           n.label AS need_label, n.kind AS need_kind, n.category AS need_category,
           c.id AS capability_id, c.owner_type AS helper_type, c.owner_id AS helper_id, c.label AS capability_label,
           c.status AS capability_status, public.capability_has_public_evidence(c.evidence) AS public_evidence,
           svc.url AS service_url, svc.title AS service_title,
           m.reason_fr, m.reason_en, m.score, m.updated_at,
           public.is_quest_holder(m.quest_id, (SELECT uid FROM me)) AS i_manage_quest,
           public.can_mark_opportunity_done(m.quest_id, (SELECT uid FROM me)) AS i_can_mark,
           oc.id AS outcome_id, coalesce(oc.trust_given, false) AS trust_given,
           (c.owner_type = 'profile' AND c.owner_id = (SELECT uid FROM me))
             OR (c.owner_type = 'guild' AND c.owner_id IN (SELECT guild_id FROM my_guilds))
             OR (c.owner_type = 'company' AND c.owner_id IN (SELECT company_id FROM my_companies)) AS i_am_helper
    FROM public.opportunity_matches m
    JOIN public.opportunity_needs n ON n.id = m.need_id
    JOIN public.capabilities c ON c.id = m.capability_id
    JOIN public.quests q ON q.id = m.quest_id
    LEFT JOIN LATERAL (
      SELECT e->>'url' AS url, s.title
      FROM jsonb_array_elements(c.evidence) e
      JOIN public.services s ON s.id::text = substring(e->>'url' from '^/services/([0-9a-fA-F-]{36})(?:\?sujet=[0-9a-fA-F-]{36})?$')
      WHERE e->>'kind' = 'service' AND s.is_deleted = false AND s.is_draft = false
        AND ((c.owner_type = 'profile' AND s.provider_user_id = c.owner_id)
          OR (c.owner_type = 'guild' AND (s.provider_guild_id = c.owner_id OR (upper(coalesce(s.owner_type::text, '')) = 'GUILD' AND s.owner_id::text = c.owner_id::text)))
          OR (c.owner_type = 'company' AND upper(coalesce(s.owner_type::text, '')) = 'COMPANY' AND s.owner_id::text = c.owner_id::text))
      LIMIT 1
    ) svc ON true
    LEFT JOIN LATERAL (
      SELECT o.id, o.trust_given FROM public.opportunity_outcomes o
      WHERE o.quest_id = m.quest_id AND lower(o.need_label) = lower(n.label)
        AND o.helper_type = c.owner_type AND o.helper_id = c.owner_id
      LIMIT 1
    ) oc ON true
    WHERE q.is_deleted = false AND coalesce(q.is_draft, false) = false AND c.status <> 'dismissed'
      AND public.can_access_quest(m.quest_id)
  ),
  visible AS (
    SELECT r.* FROM rows r, me
    WHERE me.uid IS NOT NULL
      -- Confirmées seules (PA, 2026-12-14) ; une compétence à confirmer n'est montrée qu'à sa titulaire, pour l'inviter à la confirmer.
      AND (r.capability_status = 'confirmed' OR r.i_am_helper)
      AND (r.need_kind = 'explicit' OR r.i_manage_quest OR r.i_am_helper)
      -- La créatrice d'une quête ne s'aide pas elle-même, sauf l'intendant d'une guilde tenue pour Pi (PA, 2026-12-29).
      AND NOT (r.helper_type = 'profile' AND r.helper_id = r.quest_owner
               AND NOT public.guild_stewarded_by(r.quest_guild_id, r.quest_owner))
  )
  SELECT v.match_id,
         CASE WHEN v.i_am_helper THEN 'you_can_help' WHEN v.i_manage_quest THEN 'help_for_you' ELSE 'platform' END,
         v.quest_id, v.quest_title, v.need_label, v.need_kind, v.need_category,
         v.helper_type, v.helper_id,
         CASE v.helper_type
           WHEN 'profile' THEN (SELECT p.name FROM public.profiles p WHERE p.user_id = v.helper_id)
           WHEN 'guild' THEN (SELECT g.name FROM public.guilds g WHERE g.id = v.helper_id)
           ELSE (SELECT co.name FROM public.companies co WHERE co.id = v.helper_id) END,
         CASE v.helper_type
           WHEN 'profile' THEN (SELECT p.avatar_url FROM public.profiles p WHERE p.user_id = v.helper_id)
           WHEN 'guild' THEN (SELECT g.logo_url FROM public.guilds g WHERE g.id = v.helper_id)
           ELSE (SELECT co.logo_url FROM public.companies co WHERE co.id = v.helper_id) END,
         v.capability_id, v.capability_label, v.capability_status, v.reason_fr, v.reason_en, v.score,
         ARRAY(SELECT qt.territory_id FROM public.quest_territories qt WHERE qt.quest_id = v.quest_id),
         ARRAY(SELECT t.name FROM public.quest_territories qt JOIN public.territories t ON t.id = qt.territory_id
               WHERE qt.quest_id = v.quest_id AND t.is_deleted = false ORDER BY qt.is_primary DESC NULLS LAST),
         ARRAY(SELECT tp.topic_id FROM public.quest_topics tp WHERE tp.quest_id = v.quest_id),
         (SELECT f.verdict FROM public.opportunity_feedback f, me WHERE f.match_id = v.match_id AND f.user_id = me.uid),
         v.updated_at,
         v.service_url,
         v.service_title,
         EXISTS (SELECT 1 FROM public.opportunity_requests rq, me WHERE rq.match_id = v.match_id AND rq.requester_id = me.uid),
         v.i_can_mark AND NOT (v.helper_type = 'profile' AND v.helper_id = (SELECT uid FROM me)),
         v.outcome_id IS NOT NULL,
         v.outcome_id,
         v.trust_given
  FROM visible v
  WHERE NOT EXISTS (SELECT 1 FROM public.opportunity_feedback f, me
                    WHERE f.match_id = v.match_id AND f.user_id = me.uid AND f.verdict = 'not_relevant')
    AND CASE
      -- Page d'une guilde : seulement les besoins de ses propres quêtes (portées ou co-portées), PA 2026-12-14.
      WHEN p_guild_id IS NOT NULL THEN
        v.quest_guild_id = p_guild_id
        OR EXISTS (SELECT 1 FROM public.quest_hosts h WHERE h.quest_id = v.quest_id AND upper(h.entity_type::text) = 'GUILD' AND h.entity_id = p_guild_id)
      -- « Pour moi » : l'aide pour une quête que l'on tient pour Pi n'est pas pour soi (PA, 2026-12-29).
      WHEN p_scope = 'me' THEN v.i_am_helper OR (v.i_manage_quest AND NOT v.quest_held_for_pi)
      WHEN p_scope = 'guilds' THEN
        v.quest_guild_id IN (SELECT guild_id FROM my_guilds)
        OR (v.helper_type = 'guild' AND v.helper_id IN (SELECT guild_id FROM my_guilds))
      ELSE true
    END
  ORDER BY (v.i_am_helper OR v.i_manage_quest) DESC, (v.capability_status = 'confirmed') DESC, v.score DESC, v.updated_at DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 200);
$function$;

REVOKE ALL ON FUNCTION public.get_opportunities_before_demo_feve(text, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_opportunities_before_demo_feve(text, uuid, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
