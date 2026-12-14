-- Acteurs d'un dossier d'intégration qui n'ont pas encore de fiche (PA, 2026-12-13) : si la personne coche
-- l'acteur, sa fiche d'organisation est créée à la validation et reliée aux quêtes qu'il soutient. La fiche
-- représente une vraie institution : elle est créée sans gestionnaire (awaiting_claim), marquée comme ajoutée
-- par le réseau qui l'a citée, et la structure demande à la gérer ; un admin de la plateforme décide (même règle
-- que les lieux importés : on ne prend pas la page d'une vraie structure). Les liens vers les quêtes restent en
-- attente : la structure les accepte une fois qu'elle gère sa fiche.
--   - create_actor_company : l'auteur du dossier, une fiche par nom (une fiche du même nom ou du même site est
--     reprise, jamais recréée), 30 par jour au plus ; la trace (qui, quel dossier) reste dans
--     actor_company_origins, que personne ne lit depuis le navigateur.
--   - request_company_claim / decide_company_claim : la demande, puis la décision (admins de la plateforme),
--     visibles dans « À traiter » (platform_pending_actions, sorte company_claim).

ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS awaiting_claim boolean NOT NULL DEFAULT false;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS added_by_guild_id uuid REFERENCES public.guilds(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS companies_awaiting_claim_idx ON public.companies (id) WHERE awaiting_claim;

-- Qui a ajouté la fiche, depuis quel dossier : pour la plateforme seulement.
CREATE TABLE IF NOT EXISTS public.actor_company_origins (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  draft_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.actor_company_origins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.actor_company_origins FROM anon, authenticated;
GRANT ALL ON public.actor_company_origins TO service_role;
CREATE INDEX IF NOT EXISTS actor_company_origins_user_idx ON public.actor_company_origins (user_id, created_at);

-- La marque « sans gestionnaire » et le réseau qui a ajouté la fiche ne se changent pas depuis le navigateur.
CREATE OR REPLACE FUNCTION public.guard_company_protected_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon')
     AND NOT public.has_role(auth.uid(), 'admin'::app_role)
     AND NOT public.has_role(auth.uid(), 'superadmin'::app_role)
     AND (
       NEW.coins_balance IS DISTINCT FROM OLD.coins_balance
       OR NEW.credits_balance IS DISTINCT FROM OLD.credits_balance
       OR NEW.value_factor IS DISTINCT FROM OLD.value_factor
       OR NEW.is_verified IS DISTINCT FROM OLD.is_verified
       OR NEW.featured_order IS DISTINCT FROM OLD.featured_order
       OR NEW.contact_user_id IS DISTINCT FROM OLD.contact_user_id
       OR NEW.awaiting_claim IS DISTINCT FROM OLD.awaiting_claim
       OR NEW.added_by_guild_id IS DISTINCT FROM OLD.added_by_guild_id
     ) THEN
    RAISE EXCEPTION 'Les soldes, le facteur de valeur, la vérification, la mise en avant et le contact d''une organisation ne se modifient pas depuis le navigateur'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- p_id : l'id que la page a choisi pour la fiche (le texte d'invitation, copié avant la validation, y mène déjà).
CREATE OR REPLACE FUNCTION public.create_actor_company(
  p_draft uuid, p_name text, p_website text DEFAULT NULL, p_guild uuid DEFAULT NULL, p_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_site text := nullif(btrim(coalesce(p_website, '')), '');
  v_host text;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM integration_drafts d WHERE d.id = p_draft AND d.user_id = v_uid) THEN
    RAISE EXCEPTION 'Only the author of a dossier adds its actors' USING ERRCODE = '42501';
  END IF;
  IF length(v_name) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'Name the organisation' USING ERRCODE = '22023'; END IF;
  IF v_site IS NOT NULL AND v_site !~* '^https?://[^\s/]+' THEN v_site := NULL; END IF;
  v_host := lower(substring(v_site FROM '^https?://(?:www\.)?([^/:?#]+)'));

  -- Une reprise après un échec : la fiche déjà créée pour cet acteur.
  IF p_id IS NOT NULL AND EXISTS (SELECT 1 FROM actor_company_origins o WHERE o.company_id = p_id AND o.user_id = v_uid) THEN
    RETURN p_id;
  END IF;
  -- Déjà sur changethegame (même nom, ou même site) : la fiche existante, jamais une seconde.
  SELECT c.id INTO v_id FROM companies c
  WHERE coalesce(c.is_deleted, false) = false
    AND (lower(btrim(c.name)) = lower(v_name)
         OR (v_host IS NOT NULL AND lower(substring(c.website_url FROM '^https?://(?:www\.)?([^/:?#]+)')) = v_host))
  ORDER BY (lower(btrim(c.name)) = lower(v_name)) DESC, c.created_at
  LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  IF (SELECT count(*) FROM actor_company_origins o WHERE o.user_id = v_uid AND o.created_at > now() - interval '1 day') >= 30 THEN
    RAISE EXCEPTION 'Thirty organisations a day at most' USING ERRCODE = '22023';
  END IF;
  -- Le réseau qui cite l'acteur, seulement si la personne l'administre.
  IF p_guild IS NOT NULL AND NOT public.is_guild_admin(p_guild, v_uid) THEN p_guild := NULL; END IF;

  INSERT INTO companies (id, name, website_url, awaiting_claim, added_by_guild_id)
  VALUES (coalesce(p_id, gen_random_uuid()), v_name, v_site, true, p_guild)
  RETURNING id INTO v_id;
  INSERT INTO actor_company_origins (company_id, user_id, draft_id) VALUES (v_id, v_uid, p_draft);
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.create_actor_company(uuid, text, text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_actor_company(uuid, text, text, uuid, uuid) TO authenticated;

CREATE TABLE IF NOT EXISTS public.company_claim_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message text CHECK (length(message) <= 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'refused')),
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_company_claim_requests_pending ON public.company_claim_requests (company_id, user_id) WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.can_decide_company_claim()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'superadmin'))
$$;
REVOKE ALL ON FUNCTION public.can_decide_company_claim() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_decide_company_claim() TO authenticated;

ALTER TABLE public.company_claim_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_claim_requests FROM anon, authenticated;
GRANT SELECT ON public.company_claim_requests TO authenticated;
GRANT ALL ON public.company_claim_requests TO service_role;
DROP POLICY IF EXISTS "Claimant and platform read company claims" ON public.company_claim_requests;
CREATE POLICY "Claimant and platform read company claims" ON public.company_claim_requests FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.can_decide_company_claim());

CREATE OR REPLACE FUNCTION public.request_company_claim(p_company_id uuid, p_message text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c companies%ROWTYPE; v_rows int; v_actor text; r record;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM companies WHERE id = p_company_id;
  IF c.id IS NULL OR NOT c.awaiting_claim OR coalesce(c.is_deleted, false) THEN
    RAISE EXCEPTION 'This organisation is not waiting to be claimed' USING ERRCODE = '22023';
  END IF;
  INSERT INTO company_claim_requests (company_id, user_id, message)
  VALUES (p_company_id, auth.uid(), nullif(btrim(left(p_message, 1000)), ''))
  ON CONFLICT (company_id, user_id) WHERE status = 'pending' DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN RETURN; END IF;
  v_actor := public.notification_actor_name(auth.uid());
  FOR r IN SELECT DISTINCT ur.user_id FROM user_roles ur WHERE ur.role::text IN ('admin', 'superadmin') AND ur.user_id <> auth.uid() LOOP
    PERFORM public.notification_write(auth.uid(), r.user_id, 'COMPANY_CLAIM_REQUESTED', 'companyClaimRequested',
      jsonb_build_object('actor', v_actor, 'entity', c.name), 'COMPANY', c.id::text, '/admin');
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.request_company_claim(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_company_claim(uuid, text) TO authenticated;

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

-- Textes français des notifications (repli ; les clés sont aussi dans src/i18n sous notif.*).
CREATE OR REPLACE FUNCTION public.notification_fr_text(p_key text, p_params jsonb, OUT title text, OUT body text)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE kv record;
BEGIN
  SELECT v.ti, v.bo INTO title, body FROM (VALUES
    ('comment', 'Nouveau commentaire', '{{actor}} a commenté : « {{snippet}} »'),
    ('commentGuild', 'Nouveau commentaire', '{{actor}} a commenté votre guilde : « {{snippet}} »'),
    ('commentReply', 'Quelqu''un a répondu à votre commentaire', '{{actor}} a répondu : « {{snippet}} »'),
    ('commentUpvoted', 'Commentaire apprécié', '{{actor}} a voté pour votre commentaire : « {{snippet}} »'),
    ('postUpvoted', 'Votre publication plaît', '{{actor}} a voté pour votre publication'),
    ('mentioned', 'On vous a mentionné·e', '{{actor}} vous a mentionné·e : « {{snippet}} »'),
    ('entityMentioned', 'Votre structure a été mentionnée', '{{actor}} a mentionné {{entities}} : « {{snippet}} »'),
    ('mentionMembers', 'Tous les membres ont été mentionnés', '{{actor}} a mentionné @membres : « {{snippet}} »'),
    ('mentionFollowers', 'Tous les abonné·es ont été mentionné·es', '{{actor}} a mentionné @abonnés : « {{snippet}} »'),
    -- lot 3 : adhésions, rôles, invitations, candidatures
    ('joinRequest', 'Nouvelle demande pour {{entity}}', '{{applicant}} demande à rejoindre {{entity}}'),
    ('applicationApproved', 'Candidature acceptée', 'Votre candidature à {{entity}} est acceptée'),
    ('applicationRefused', 'Candidature non retenue', 'Votre candidature à {{entity}} n''a pas été retenue'),
    ('guildMemberAdded', 'Ajout à une guilde', 'Vous avez été ajouté·e à {{guild}}'),
    ('membershipInvite', 'Devenez adhérent de {{guild}}', 'Votre candidature est acceptée. Vous êtes observateur ; l''adhésion avec cotisation ouvre l''accès complet.'),
    ('invitedTo.quest', 'Invitation à une quête', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.guild', 'Invitation à une guilde', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.pod', 'Invitation à un pod', '{{inviter}} vous invite dans « {{entity}} »'),
    ('invitedTo.company', 'Invitation à une organisation', '{{inviter}} vous invite dans « {{entity}} »'),
    ('guildRoleChanged', 'Rôle modifié', 'Votre rôle dans {{guild}} est maintenant : {{role}}'),
    ('podHostGranted', 'Vous êtes maintenant hôte du pod', 'Vous êtes désormais hôte de « {{pod}} »'),
    ('podHostRemoved', 'Rôle d''hôte du pod mis à jour', 'Votre rôle d''hôte dans « {{pod}} » a changé'),
    ('roleAssigned', 'Nouveau rôle', 'Vous avez reçu le rôle « {{role}} »'),
    ('partnershipAccepted', 'Partenariat accepté', 'Votre partenariat avec {{partner}} est accepté'),
    ('newFollower', 'Nouvel abonné·e', '{{actor}} vous suit'),
    -- lot 4 : économie et contrats des quêtes
    ('contributionLogged', 'Contribution enregistrée', '{{amount}} {{unit}} pour « {{quest}} » dans {{entity}}'),
    ('questFundedCredits', 'Quête financée !', '{{actor}} a ajouté {{amount}} $CTG à votre quête « {{quest}} »'),
    ('questDistribution', 'Vous avez reçu une distribution', '{{amount}} reçus de la quête « {{quest}} »'),
    ('ocuExitStarted', 'Sortie de la quête « {{quest}} »', 'Une procédure de sortie a été ouverte. Le règlement reste à décider.'),
    ('ocuExitSettled', 'Sortie de la quête « {{quest}} »', 'Votre sortie est enregistrée. Règlement : {{amount}} ({{pct}} % de la valeur).'),
    ('contractSignatureRequest', 'Signature de contrat demandée', 'On vous demande de signer le contrat de « {{quest}} »'),
    ('contractDeclined', 'Signature de contrat refusée', '{{actor}} a refusé de signer le contrat de « {{quest}} »'),
    ('amendmentProposed', 'Avenant n° {{number}} proposé', 'Un nouvel avenant est proposé au contrat de « {{quest}} »'),
    -- lot 5 : diffusions et publications
    ('wallPost', 'Nouvelle publication sur votre mur', '{{actor}} a publié sur votre mur'),
    ('entityPostBy', 'Nouvelle publication dans {{entity}}', '{{actor}} a publié dans {{entity}}'),
    ('entityPostInRoom', 'Nouvelle publication dans {{entity}}', '{{actor}} a publié dans #{{room}} — {{entity}}'),
    ('followedUserPost', 'Nouvelle publication d''une personne suivie', '{{actor}} a publié une nouvelle publication'),
    ('questUpdate', 'Nouvelle actualité de quête', '« {{update}} »'),
    ('guildQuestCreated', 'Nouvelle quête dans votre guilde', 'La quête « {{quest}} » vient d''être créée'),
    ('followedUserQuest', 'Nouvelle quête d''une personne suivie', 'La quête « {{quest}} » vient d''être créée'),
    ('questProposalSubmitted', 'Nouvelle proposition sur votre quête', '{{actor}} a proposé : « {{proposal}} »'),
    ('followedUserService', 'Nouveau service de {{actor}}', '« {{service}} » — réserver une séance'),
    ('podMessage', 'Nouveau message dans un pod', '« {{snippet}} »'),
    ('decisionVote', 'Quelqu''un a répondu à votre décision', 'Un membre a répondu à « {{question}} »'),
    -- fiches d'acteurs revendiquées (20270116160000)
    ('companyClaimRequested', 'Fiche revendiquée', '{{actor}} demande à gérer « {{entity}} »'),
    ('companyClaimAccepted', 'Demande acceptée', 'Vous gérez maintenant « {{entity}} »'),
    ('companyClaimRefused', 'Demande non retenue', 'Votre demande pour gérer « {{entity}} » n''a pas été retenue')
  ) AS v(k, ti, bo) WHERE v.k = p_key;
  IF title IS NULL THEN RAISE EXCEPTION 'Unknown notification text %', p_key; END IF;
  FOR kv IN SELECT e.key, e.value FROM jsonb_each_text(coalesce(p_params, '{}'::jsonb)) e LOOP
    title := replace(title, '{{' || kv.key || '}}', coalesce(kv.value, ''));
    body := replace(body, '{{' || kv.key || '}}', coalesce(kv.value, ''));
  END LOOP;
END $$;

-- « À traiter » de la plateforme : les fiches d'acteurs revendiquées, à côté des fiches importées.
CREATE OR REPLACE FUNCTION public.platform_pending_actions()
RETURNS TABLE (kind text, item_id uuid, entity_id uuid, title text, detail text, severity text,
  created_at timestamptz, link text, total integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_super boolean;
BEGIN
  IF v_uid IS NULL OR NOT (public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'superadmin')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  v_super := public.has_role(v_uid, 'superadmin');

  RETURN QUERY
  WITH items AS (
    SELECT 'claim'::text AS kind, c.id AS item_id, c.guild_id AS entity_id, g.name::text AS title,
      concat_ws(' — ', p.name, nullif(left(btrim(c.message), 160), ''))::text AS detail, NULL::text AS severity,
      c.created_at, ('/guilds/' || c.guild_id)::text AS link
    FROM guild_claim_requests c
    JOIN guilds g ON g.id = c.guild_id
    LEFT JOIN profiles p ON p.user_id = c.user_id
    WHERE c.status = 'pending'

    UNION ALL
    SELECT 'company_claim', cc.id, cc.company_id, co.name::text,
      concat_ws(' — ', p.name, nullif(left(btrim(cc.message), 160), ''))::text, NULL, cc.created_at,
      ('/companies/' || cc.company_id)::text
    FROM company_claim_requests cc
    JOIN companies co ON co.id = cc.company_id
    LEFT JOIN profiles p ON p.user_id = cc.user_id
    WHERE cc.status = 'pending'

    UNION ALL
    SELECT 'report', r.id,
      CASE WHEN r.target_id::text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN r.target_id::text::uuid END,
      coalesce(nullif(left(btrim(r.reason), 160), ''), lower(r.target_type)), lower(r.target_type), NULL, r.created_at,
      '/admin/content/reports'
    FROM reports r
    WHERE upper(r.status) = 'PENDING'

    UNION ALL
    SELECT 'excerpt_report', er.id, er.excerpt_id, coalesce(nullif(left(btrim(e.excerpt_text), 160), ''), er.reason),
      concat_ws(' — ', er.reason, nullif(left(btrim(er.custom_reason), 120), '')), NULL, er.created_at,
      '/admin/content/excerpt-reports'
    FROM starred_excerpt_reports er
    LEFT JOIN starred_excerpts e ON e.id = er.excerpt_id
    WHERE er.status = 'PENDING'

    UNION ALL
    SELECT 'distribution_concern', d.id, d.quest_id, coalesce(q.title, '—')::text, left(btrim(d.reason), 160), d.severity,
      d.created_at, '/admin/economy/distribution-concerns'
    FROM distribution_unfairness_reports d
    LEFT JOIN quests q ON q.id = d.quest_id
    WHERE v_super AND d.status IN ('open', 'reviewing')

    UNION ALL
    SELECT 'idea', f.id, NULL, left(btrim(f.original_text), 160), NULL, NULL, f.created_at, '/admin/content/feature-suggestions'
    FROM feature_suggestions f
    WHERE f.status = 'NEW'

    UNION ALL
    SELECT 'payment_failed', g.id, g.id, g.name::text, x.n::text, NULL, x.since, ('/guilds/' || g.id)::text
    FROM (
      SELECT y.guild_id, count(*)::int AS n, min(y.at) AS since FROM (
        SELECT pl.guild_id, pl.updated_at AS at FROM user_guild_plans pl WHERE pl.status = 'past_due'
        UNION ALL
        SELECT o.guild_id, o.created_at FROM guild_seat_orders o WHERE o.status = 'past_due'
      ) y GROUP BY y.guild_id
    ) x
    JOIN guilds g ON g.id = x.guild_id

    UNION ALL
    SELECT 'new_user', p.user_id, p.user_id, coalesce(nullif(btrim(p.name), ''), '—')::text, NULL, NULL, p.created_at,
      '/admin/community/users'
    FROM profiles p
    LEFT JOIN auth.users u ON u.id = p.user_id
    WHERE p.created_at >= now() - interval '7 days'
      AND coalesce(u.email, '') NOT LIKE 'demo+%@changethegame.xyz'
  ),
  ranked AS (
    SELECT i.*, row_number() OVER (PARTITION BY i.kind ORDER BY i.created_at DESC) AS rn,
      count(*) OVER (PARTITION BY i.kind)::int AS total
    FROM items i
  )
  SELECT r.kind, r.item_id, r.entity_id, r.title, r.detail, r.severity, r.created_at, r.link, r.total
  FROM ranked r
  WHERE r.rn <= 5
  ORDER BY r.kind, r.created_at DESC;
END $$;
REVOKE ALL ON FUNCTION public.platform_pending_actions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_pending_actions() TO authenticated;

NOTIFY pgrst, 'reload schema';
