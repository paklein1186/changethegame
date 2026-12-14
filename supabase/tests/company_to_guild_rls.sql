-- Transformer une organisation en guilde (20270118120000_company_to_guild.sql) : réservé aux admins de la plateforme,
-- refus complet quand il y a de l'argent ou un engagement, aperçu sans écriture, guilde créée avec ses membres, ses
-- territoires, ses thèmes et ses liens, redirection de l'ancienne page ; une organisation sans responsable devient une
-- guilde sans créateur, à revendiquer, décidée par un admin de la plateforme ; une revendication en cours bloque.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/company_to_guild_rls.sql
-- À lancer sur une base locale ou de préproduction. Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- 1 admin de la plateforme · 2 personne ordinaire (abonnée à c1) · 3 propriétaire de c1 · 4 membre de c1
-- 5 personne qui a demandé à rejoindre c1
INSERT INTO auth.users (id, email, aud, role)
SELECT ('fb000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@versguilde.test', 'authenticated', 'authenticated' FROM generate_series(1, 5) n;
INSERT INTO public.profiles (user_id, name)
SELECT u.id, split_part(u.email, '@', 1) FROM auth.users u WHERE u.email LIKE '%@versguilde.test'
ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.user_roles (user_id, role) VALUES ('fb000000-0000-4000-8000-000000000001', 'admin');

-- c1 : un réseau enregistré comme organisation (sans description, avec une mission) ; c2 : a un solde ; c3 : porte
-- la guilde a2 (structure porteuse) ; c4 : fiche d'acteur sans gestionnaire ; c5 : sans gestionnaire, revendiquée.
INSERT INTO public.companies (id, name, description, mission_statement, logo_url, website_url, sector) VALUES
  ('fb000000-0000-4000-8000-0000000000c1', 'Réseau des tiers-lieux test', NULL, 'Relier les tiers-lieux du territoire',
   'https://reseau.test/logo.png', 'https://reseau.test', 'Tiers-lieux'),
  ('fb000000-0000-4000-8000-0000000000c2', 'Organisation avec solde', NULL, NULL, NULL, NULL, NULL),
  ('fb000000-0000-4000-8000-0000000000c3', 'Structure porteuse test', NULL, NULL, NULL, NULL, NULL),
  ('fb000000-0000-4000-8000-0000000000c4', 'Collectif sans gestionnaire', NULL, NULL, NULL, NULL, NULL),
  ('fb000000-0000-4000-8000-0000000000c5', 'Lieu déjà revendiqué', NULL, NULL, NULL, NULL, NULL);
UPDATE public.companies SET coins_balance = 5 WHERE id = 'fb000000-0000-4000-8000-0000000000c2';
UPDATE public.companies SET awaiting_claim = true
WHERE id IN ('fb000000-0000-4000-8000-0000000000c4', 'fb000000-0000-4000-8000-0000000000c5');
INSERT INTO public.company_claim_requests (company_id, user_id)
VALUES ('fb000000-0000-4000-8000-0000000000c5', 'fb000000-0000-4000-8000-000000000005');

-- L'arrivée d'un membre donne des XP, ce qui demande une personne connectée ; le reste des jeux d'essai est écrit
-- comme le serveur (sans personne), sinon les garde-fous refusent un partenariat déjà accepté.
SELECT set_config('request.jwt.claims', '{"sub":"fb000000-0000-4000-8000-000000000001","role":"service_role"}', true);
INSERT INTO public.company_members (company_id, user_id, role) VALUES
  ('fb000000-0000-4000-8000-0000000000c1', 'fb000000-0000-4000-8000-000000000003', 'owner'),
  ('fb000000-0000-4000-8000-0000000000c1', 'fb000000-0000-4000-8000-000000000004', 'member'),
  ('fb000000-0000-4000-8000-0000000000c3', 'fb000000-0000-4000-8000-000000000003', 'ADMIN');
SELECT set_config('request.jwt.claims', '', true);
INSERT INTO public.topics (id, name, slug) VALUES ('fb000000-0000-4000-8000-0000000000d1', 'Vers guilde thème', 'vers-guilde-theme');
INSERT INTO public.company_topics (company_id, topic_id) VALUES ('fb000000-0000-4000-8000-0000000000c1', 'fb000000-0000-4000-8000-0000000000d1');
INSERT INTO public.territories (id, name) VALUES ('fb000000-0000-4000-8000-0000000000e1', 'Territoire vers guilde');
INSERT INTO public.company_territories (company_id, territory_id, is_primary)
VALUES ('fb000000-0000-4000-8000-0000000000c1', 'fb000000-0000-4000-8000-0000000000e1', true);
INSERT INTO public.follows (follower_id, target_type, target_id)
VALUES ('fb000000-0000-4000-8000-000000000002', 'COMPANY', 'fb000000-0000-4000-8000-0000000000c1');
INSERT INTO public.company_applications (company_id, applicant_user_id)
VALUES ('fb000000-0000-4000-8000-0000000000c1', 'fb000000-0000-4000-8000-000000000005');

-- Guilde a1 : c1 en est membre et partenaire ; guilde a2 : c3 en est la structure porteuse.
INSERT INTO public.guilds (id, name, created_by_user_id) VALUES
  ('fb000000-0000-4000-8000-0000000000a1', 'Guilde vers guilde', 'fb000000-0000-4000-8000-000000000001'),
  ('fb000000-0000-4000-8000-0000000000a2', 'Guilde portée', 'fb000000-0000-4000-8000-000000000001');
INSERT INTO public.guild_entity_links (guild_id, entity_type, entity_id, link_type, status) VALUES
  ('fb000000-0000-4000-8000-0000000000a1', 'COMPANY', 'fb000000-0000-4000-8000-0000000000c1', 'member', 'validated'),
  ('fb000000-0000-4000-8000-0000000000a2', 'COMPANY', 'fb000000-0000-4000-8000-0000000000c3', 'holder', 'validated');
INSERT INTO public.partnerships (from_entity_type, from_entity_id, to_entity_type, to_entity_id, status, created_by_user_id)
VALUES ('COMPANY', 'fb000000-0000-4000-8000-0000000000c1', 'GUILD', 'fb000000-0000-4000-8000-0000000000a1', 'ACCEPTED',
        'fb000000-0000-4000-8000-000000000003');

-- q1 portée par c1 seule ; q2 dans la guilde a1, avec c1.
INSERT INTO public.quests (id, title, created_by_user_id, company_id, guild_id) VALUES
  ('fb000000-0000-4000-8000-0000000000f1', 'Quête du réseau', 'fb000000-0000-4000-8000-000000000003', 'fb000000-0000-4000-8000-0000000000c1', NULL),
  ('fb000000-0000-4000-8000-0000000000f2', 'Quête partagée', 'fb000000-0000-4000-8000-000000000003', 'fb000000-0000-4000-8000-0000000000c1', 'fb000000-0000-4000-8000-0000000000a1');
INSERT INTO public.services (id, title, owner_type, owner_id, price_amount)
VALUES ('fb000000-0000-4000-8000-0000000000b1', 'Visite du réseau', 'COMPANY', 'fb000000-0000-4000-8000-0000000000c1', 0);
INSERT INTO public.methodologies (id, slug, title, publisher_company_id, created_by)
VALUES ('fb000000-0000-4000-8000-0000000000b2', 'methode-vers-guilde', 'Méthode du réseau',
        'fb000000-0000-4000-8000-0000000000c1', 'fb000000-0000-4000-8000-000000000003');

-- Résultat d'une requête d'une seule valeur, lancée par la personne n ; message ou code d'erreur en cas de refus.
CREATE FUNCTION pg_temp.ask(n int, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"fb000000-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
  PERFORM set_config('app.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := CASE WHEN SQLSTATE = '22023' THEN SQLERRM ELSE SQLSTATE END;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('app.role', '', true);
  RETURN v_out;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
CREATE FUNCTION pg_temp.expect_like(p_label text, p_got text, p_pattern text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS NULL OR p_got NOT LIKE p_pattern THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_pattern, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
CREATE FUNCTION pg_temp.new_guild() RETURNS uuid LANGUAGE sql AS $$
  SELECT converted_to_guild_id FROM public.companies WHERE id = 'fb000000-0000-4000-8000-0000000000c1'
$$;
CREATE FUNCTION pg_temp.claim_guild() RETURNS uuid LANGUAGE sql AS $$
  SELECT converted_to_guild_id FROM public.companies WHERE id = 'fb000000-0000-4000-8000-0000000000c4'
$$;

-- 1. Réservé aux admins de la plateforme.
SELECT pg_temp.expect('une personne ordinaire ne transforme pas',
  pg_temp.ask(2, $q$SELECT public.admin_company_to_guild('fb000000-0000-4000-8000-0000000000c1', 'network')::text$q$), '42501');
SELECT pg_temp.expect('la propriétaire de l''organisation ne transforme pas non plus',
  pg_temp.ask(3, $q$SELECT public.admin_company_to_guild('fb000000-0000-4000-8000-0000000000c1', 'network')::text$q$), '42501');
SELECT pg_temp.expect('une personne ordinaire ne voit pas l''aperçu',
  pg_temp.ask(2, $q$SELECT public.admin_company_to_guild_preview('fb000000-0000-4000-8000-0000000000c1')::text$q$), '42501');
SELECT pg_temp.expect('anon ne transforme pas',
  (SELECT has_function_privilege('anon', 'public.admin_company_to_guild(uuid, text)', 'EXECUTE')::text), 'false');
SELECT pg_temp.expect('les fonctions internes sont fermées',
  (SELECT has_function_privilege('authenticated', 'public.company_to_guild_move_refs(text, text, text, uuid, uuid, text[])', 'EXECUTE')::text
     || has_function_privilege('authenticated', 'public.company_to_guild_blockers(uuid)', 'EXECUTE')::text
     || has_function_privilege('authenticated', 'public.company_ref_count(text, text, text, uuid, text)', 'EXECUTE')::text), 'falsefalsefalse');

-- 2. Aperçu : rien ne bloque c1, ce qui bougerait, ce qui n'a pas d'équivalent, qui crée la guilde.
SELECT pg_temp.expect('aperçu : rien ne bloque',
  pg_temp.ask(1, $q$SELECT (public.admin_company_to_guild_preview('fb000000-0000-4000-8000-0000000000c1') -> 'blockers')::text$q$), '[]');
SELECT pg_temp.expect('aperçu : responsables, membres, quêtes, abonnement, service, méthodologie',
  pg_temp.ask(1, $q$SELECT concat_ws(',', m ->> 'company_members.admins', m ->> 'company_members.members', m ->> 'quests.company_id',
      m ->> 'quests.co_hosted', m ->> 'follows', m ->> 'services', m ->> 'methodologies', m ->> 'guild_entity_links',
      m ->> 'partnerships.from_entity_id', m ->> 'company_applications.pending')
    FROM (SELECT public.admin_company_to_guild_preview('fb000000-0000-4000-8000-0000000000c1') -> 'moves' AS m) x$q$),
  '1,1,1,1,1,1,1,1,1,1');
-- org_type vaut 'other' par défaut en base : il est donc toujours annoncé comme champ sans équivalent.
SELECT pg_temp.expect('aperçu : le secteur n''a pas d''équivalent, la mission devient la description',
  pg_temp.ask(1, $q$SELECT (public.admin_company_to_guild_preview('fb000000-0000-4000-8000-0000000000c1') -> 'unmapped_fields')::text$q$), '["sector", "org_type"]');
SELECT pg_temp.expect('aperçu : la propriétaire crée la guilde',
  pg_temp.ask(1, $q$SELECT (p ->> 'user_id') || ':' || (p ->> 'awaiting_claim')
    FROM (SELECT public.admin_company_to_guild_preview('fb000000-0000-4000-8000-0000000000c1') -> 'creator' AS p) x$q$),
  'fb000000-0000-4000-8000-000000000003:false');
SELECT pg_temp.expect('aperçu : sans gestionnaire, personne ne crée la guilde, elle sera à revendiquer',
  pg_temp.ask(1, $q$SELECT coalesce(p ->> 'user_id', 'null') || ':' || (p ->> 'awaiting_claim')
    FROM (SELECT public.admin_company_to_guild_preview('fb000000-0000-4000-8000-0000000000c4') -> 'creator' AS p) x$q$),
  'null:true');
SELECT pg_temp.expect('l''aperçu n''écrit rien',
  (SELECT count(*)::text FROM public.guilds WHERE name = 'Réseau des tiers-lieux test'), '0');

-- 3. Refus : argent, structure porteuse, type inconnu.
SELECT pg_temp.expect_like('aperçu : le solde bloque',
  pg_temp.ask(1, $q$SELECT (public.admin_company_to_guild_preview('fb000000-0000-4000-8000-0000000000c2') -> 'blockers')::text$q$),
  '%companies.coins_balance%');
SELECT pg_temp.expect_like('argent : transformation refusée',
  pg_temp.ask(1, $q$SELECT public.admin_company_to_guild('fb000000-0000-4000-8000-0000000000c2', 'network')::text$q$),
  'Transformation refusée%companies.coins_balance%');
SELECT pg_temp.expect('après le refus, ni guilde ni suppression',
  (SELECT count(*)::text FROM public.guilds WHERE name = 'Organisation avec solde')
    || ':' || (SELECT is_deleted::text FROM public.companies WHERE id = 'fb000000-0000-4000-8000-0000000000c2'), '0:false');
SELECT pg_temp.expect_like('structure porteuse d''une guilde : refusée',
  pg_temp.ask(1, $q$SELECT public.admin_company_to_guild('fb000000-0000-4000-8000-0000000000c3', 'network')::text$q$),
  '%guild_entity_links.holder%');
SELECT pg_temp.expect_like('revendication de l''organisation en cours : refusée',
  pg_temp.ask(1, $q$SELECT public.admin_company_to_guild('fb000000-0000-4000-8000-0000000000c5', 'place')::text$q$),
  'Transformation refusée%company_claim_requests.pending%');
SELECT pg_temp.expect_like('type inconnu',
  pg_temp.ask(1, $q$SELECT public.admin_company_to_guild('fb000000-0000-4000-8000-0000000000c1', 'banque')::text$q$), 'Choisissez%');

-- 4. Transformation de c1 en réseau.
SELECT pg_temp.expect_like('la transformation passe',
  pg_temp.ask(1, $q$SELECT public.admin_company_to_guild('fb000000-0000-4000-8000-0000000000c1', 'network')::text$q$), '%"guild_id": "%');
SELECT pg_temp.expect('la guilde : nom, réseau, mission en description, logo, site, propriétaire créatrice',
  (SELECT concat_ws('|', name, type::text, description, logo_url, website_url, created_by_user_id::text, is_physical_place::text)
     FROM public.guilds WHERE id = pg_temp.new_guild()),
  'Réseau des tiers-lieux test|NETWORK|Relier les tiers-lieux du territoire|https://reseau.test/logo.png|https://reseau.test|fb000000-0000-4000-8000-000000000003|false');
SELECT pg_temp.expect('membres : la propriétaire admin, le membre membre',
  (SELECT string_agg(user_id::text || ':' || role::text, ',' ORDER BY user_id) FROM public.guild_members WHERE guild_id = pg_temp.new_guild()),
  'fb000000-0000-4000-8000-000000000003:ADMIN,fb000000-0000-4000-8000-000000000004:MEMBER');
SELECT pg_temp.expect('pas d''entrée « a rejoint » dans les fils d''activité',
  (SELECT count(*)::text FROM public.activity_log WHERE action_type = 'guild_joined' AND target_id::text = pg_temp.new_guild()::text), '0');
SELECT pg_temp.expect('les membres repris ne reçoivent pas les XP « a rejoint »',
  (SELECT count(*)::text FROM public.xp_events WHERE type = 'GUILD_JOINED' AND related_entity_id = pg_temp.new_guild()::text), '0');
SELECT pg_temp.expect('le repère de transformation est retombé',
  coalesce(current_setting('ctg.company_to_guild', true), ''), 'off');
SELECT pg_temp.expect('thèmes et territoire principal',
  (SELECT string_agg(topic_id::text, ',') FROM public.guild_topics WHERE guild_id = pg_temp.new_guild())
    || '|' || (SELECT string_agg(territory_id::text || ':' || is_primary::text, ',') FROM public.guild_territories WHERE guild_id = pg_temp.new_guild()),
  'fb000000-0000-4000-8000-0000000000d1|fb000000-0000-4000-8000-0000000000e1:true');
SELECT pg_temp.expect('l''abonnement suit la guilde',
  (SELECT string_agg(upper(target_type) || ':' || (target_id::text = pg_temp.new_guild()::text)::text, ',')
     FROM public.follows WHERE follower_id = 'fb000000-0000-4000-8000-000000000002'), 'GUILD:true');
SELECT pg_temp.expect('le lien de réseau passe à la guilde, validé',
  (SELECT string_agg(entity_type || ':' || (entity_id = pg_temp.new_guild())::text || ':' || link_type || ':' || status, ',')
     FROM public.guild_entity_links WHERE guild_id = 'fb000000-0000-4000-8000-0000000000a1'), 'GUILD:true:member:validated');
SELECT pg_temp.expect('le partenariat passe à la guilde',
  (SELECT string_agg(from_entity_type || ':' || (from_entity_id = pg_temp.new_guild())::text || ':' || status, ',')
     FROM public.partnerships WHERE to_entity_id = 'fb000000-0000-4000-8000-0000000000a1'), 'GUILD:true:ACCEPTED');
SELECT pg_temp.expect('q1 entre dans la guilde',
  (SELECT (guild_id = pg_temp.new_guild())::text || ':' || coalesce(company_id::text, 'null') FROM public.quests
     WHERE id = 'fb000000-0000-4000-8000-0000000000f1'), 'true:null');
SELECT pg_temp.expect('q2 reste dans a1, la guilde en devient co-hôte',
  (SELECT guild_id::text || ':' || coalesce(company_id::text, 'null') FROM public.quests WHERE id = 'fb000000-0000-4000-8000-0000000000f2')
    || '|' || (SELECT string_agg(entity_type || ':' || role, ',') FROM public.quest_hosts
               WHERE quest_id = 'fb000000-0000-4000-8000-0000000000f2' AND entity_id = pg_temp.new_guild()),
  'fb000000-0000-4000-8000-0000000000a1:null|GUILD:CO_HOST');
SELECT pg_temp.expect('le service devient un service de la guilde',
  (SELECT owner_type || ':' || (owner_id::text = pg_temp.new_guild()::text)::text || ':' || (provider_guild_id = pg_temp.new_guild())::text
     FROM public.services WHERE id = 'fb000000-0000-4000-8000-0000000000b1'), 'GUILD:true:true');
SELECT pg_temp.expect('la méthodologie est publiée par la guilde',
  (SELECT (publisher_guild_id = pg_temp.new_guild())::text || ':' || coalesce(publisher_company_id::text, 'null')
     FROM public.methodologies WHERE id = 'fb000000-0000-4000-8000-0000000000b2'), 'true:null');
SELECT pg_temp.expect('la demande en attente passe à la guilde',
  (SELECT count(*)::text FROM public.guild_applications WHERE guild_id = pg_temp.new_guild()
     AND applicant_user_id = 'fb000000-0000-4000-8000-000000000005' AND status::text = 'PENDING')
    || ':' || (SELECT count(*)::text FROM public.company_applications WHERE company_id = 'fb000000-0000-4000-8000-0000000000c1'), '1:0');
SELECT pg_temp.expect('l''organisation est supprimée et mène à la guilde',
  (SELECT is_deleted::text || ':' || (converted_to_guild_id IS NOT NULL)::text FROM public.companies WHERE id = 'fb000000-0000-4000-8000-0000000000c1'),
  'true:true');
SELECT pg_temp.expect('les membres de l''organisation restent comme trace',
  (SELECT count(*)::text FROM public.company_members WHERE company_id = 'fb000000-0000-4000-8000-0000000000c1'), '2');
SELECT pg_temp.expect('trace de la transformation, avec les membres d''origine',
  (SELECT guild_kind || ':' || jsonb_array_length(members)::text FROM public.company_guild_conversions
     WHERE company_id = 'fb000000-0000-4000-8000-0000000000c1' AND converted_by = 'fb000000-0000-4000-8000-000000000001'), 'network:2');
SELECT pg_temp.expect('la trace n''est pas lisible par une personne ordinaire',
  pg_temp.ask(2, 'SELECT count(*)::text FROM public.company_guild_conversions'), '0');

-- 5. Redirection et seconde transformation refusée.
SELECT pg_temp.expect('l''ancienne page mène à la guilde',
  ((SELECT public.company_converted_to_guild('fb000000-0000-4000-8000-0000000000c1')) = pg_temp.new_guild())::text, 'true');
SELECT pg_temp.expect('une organisation non transformée ne mène nulle part',
  (SELECT coalesce(public.company_converted_to_guild('fb000000-0000-4000-8000-0000000000c2')::text, 'null')), 'null');
SELECT pg_temp.expect('anon peut suivre la redirection',
  (SELECT has_function_privilege('anon', 'public.company_converted_to_guild(uuid)', 'EXECUTE')::text), 'true');
SELECT pg_temp.expect_like('une organisation déjà transformée ne l''est pas deux fois',
  pg_temp.ask(1, $q$SELECT public.admin_company_to_guild('fb000000-0000-4000-8000-0000000000c1', 'network')::text$q$), '%déjà devenue une guilde%');

-- 6. c4, sans gestionnaire : une guilde sans créateur, à revendiquer ; l'admin qui transforme n'y gagne aucun droit.
SELECT pg_temp.expect_like('la transformation sans gestionnaire passe et annonce une guilde à revendiquer',
  pg_temp.ask(1, $q$SELECT public.admin_company_to_guild('fb000000-0000-4000-8000-0000000000c4', 'collective')::text$q$),
  '%"awaiting_claim": true%');
SELECT pg_temp.expect('sans créateur, origine notée, pas encore revendiquée',
  (SELECT coalesce(created_by_user_id::text, 'null') || ':' || coalesce(claim_origin_company_id::text, 'null') || ':'
          || (claimed_at IS NULL)::text || ':' || type::text
     FROM public.guilds WHERE id = pg_temp.claim_guild()),
  'null:fb000000-0000-4000-8000-0000000000c4:true:COLLECTIVE');
SELECT pg_temp.expect('l''admin qui transforme : ni membre, ni adhésion, ni niveau, ni admin',
  (SELECT count(*)::text FROM public.guild_members WHERE guild_id = pg_temp.claim_guild())
    || ':' || (SELECT count(*)::text FROM public.user_guild_memberships WHERE guild_id = pg_temp.claim_guild())
    || ':' || public.guild_member_level(pg_temp.claim_guild(), 'fb000000-0000-4000-8000-000000000001')::text
    || ':' || public.is_guild_admin(pg_temp.claim_guild(), 'fb000000-0000-4000-8000-000000000001')::text,
  '0:0:0:false');
SELECT pg_temp.expect('la guilde à revendiquer est reconnue comme telle',
  (SELECT public.entity_awaiting_claim('GUILD', pg_temp.claim_guild())::text), 'true');
SELECT pg_temp.expect('une personne revendique la guilde',
  pg_temp.ask(2, format('SELECT %L FROM (SELECT public.claim_auto_guild(%L, %L)) x', 'ok', pg_temp.claim_guild(), 'Je coordonne ce collectif')), 'ok');
SELECT pg_temp.expect('sa demande attend',
  (SELECT count(*)::text FROM public.guild_claim_requests WHERE guild_id = pg_temp.claim_guild()
     AND user_id = 'fb000000-0000-4000-8000-000000000002' AND status = 'pending'), '1');
SELECT pg_temp.expect('une personne ordinaire ne décide pas, un admin de la plateforme si',
  pg_temp.ask(5, format('SELECT public.can_decide_guild_claim(%L)::text', pg_temp.claim_guild()))
    || ':' || pg_temp.ask(1, format('SELECT public.can_decide_guild_claim(%L)::text', pg_temp.claim_guild())), 'false:true');
SELECT pg_temp.expect('l''admin de la plateforme accepte',
  pg_temp.ask(1, format('SELECT %L FROM (SELECT public.decide_guild_claim(id, true) FROM public.guild_claim_requests WHERE guild_id = %L) x',
    'ok', pg_temp.claim_guild())), 'ok');
SELECT pg_temp.expect('la personne acceptée gère la guilde et en devient créatrice',
  (SELECT created_by_user_id::text || ':' || (claimed_by = created_by_user_id)::text || ':' || (claimed_at IS NOT NULL)::text
     FROM public.guilds WHERE id = pg_temp.claim_guild())
    || '|' || (SELECT string_agg(user_id::text || ':' || role::text, ',') FROM public.guild_members WHERE guild_id = pg_temp.claim_guild()),
  'fb000000-0000-4000-8000-000000000002:true:true|fb000000-0000-4000-8000-000000000002:ADMIN');
SELECT pg_temp.expect('une fois revendiquée, elle ne l''est plus',
  pg_temp.ask(5, format('SELECT %L FROM (SELECT public.claim_auto_guild(%L)) x', 'ok', pg_temp.claim_guild()))
    || ':' || (SELECT public.entity_awaiting_claim('GUILD', pg_temp.claim_guild())::text), 'guild is not claimable:false');
SELECT pg_temp.expect('une guilde ordinaire ne se revendique pas',
  pg_temp.ask(5, $q$SELECT 'ok' FROM (SELECT public.claim_auto_guild('fb000000-0000-4000-8000-0000000000a1')) x$q$), 'guild is not claimable');

ROLLBACK;
