-- Catalogue d'une guilde (20270119260000_methodology_catalog_guild.sql) : `catalog_guild_id` se lit sans compte et ne
-- s'écrit que par set_methodology_catalog ou create_methodology(p_catalog_guild_id), sans créer de version.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/methodology_catalog_rls.sql
-- Transaction annulée à la fin : rien n'est écrit. S'arrête sur « ÉCHEC … ».
BEGIN;
-- a1 admin de la guilde catalogue g1, m2 membre de g1, b3 admin d'une autre guilde g2, p4 admin de la plateforme,
-- s5 gardienne d'une fiche, sans rôle dans les guildes.
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('f9c00000-0000-4000-8000-000000000001', 'a1@catalogue.test', 'authenticated', 'authenticated'),
  ('f9c00000-0000-4000-8000-000000000002', 'm2@catalogue.test', 'authenticated', 'authenticated'),
  ('f9c00000-0000-4000-8000-000000000003', 'b3@catalogue.test', 'authenticated', 'authenticated'),
  ('f9c00000-0000-4000-8000-000000000004', 'p4@catalogue.test', 'authenticated', 'authenticated'),
  ('f9c00000-0000-4000-8000-000000000005', 's5@catalogue.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('f9c00000-0000-4000-8000-000000000001', 'Admin catalogue'), ('f9c00000-0000-4000-8000-000000000002', 'Membre'),
  ('f9c00000-0000-4000-8000-000000000003', 'Admin autre'), ('f9c00000-0000-4000-8000-000000000004', 'Admin plateforme'),
  ('f9c00000-0000-4000-8000-000000000005', 'Gardienne')
-- La création d'un compte crée déjà son profil (sans nom) : on y écrit le nom.
ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.user_roles (user_id, role) VALUES ('f9c00000-0000-4000-8000-000000000004', 'admin') ON CONFLICT DO NOTHING;
INSERT INTO public.guilds (id, name, type, created_by_user_id) VALUES
  ('f9c00000-0000-4000-8000-0000000000a1', 'Catalogue test', 'NETWORK', 'f9c00000-0000-4000-8000-000000000001'),
  ('f9c00000-0000-4000-8000-0000000000a2', 'Autre catalogue test', 'NETWORK', 'f9c00000-0000-4000-8000-000000000003');
INSERT INTO public.guilds (id, name, type, created_by_user_id, is_deleted) VALUES
  ('f9c00000-0000-4000-8000-0000000000a3', 'Catalogue supprimé test', 'NETWORK', 'f9c00000-0000-4000-8000-000000000004', true);
INSERT INTO public.guild_members (guild_id, user_id, role) VALUES
  ('f9c00000-0000-4000-8000-0000000000a1', 'f9c00000-0000-4000-8000-000000000001', 'ADMIN'),
  ('f9c00000-0000-4000-8000-0000000000a1', 'f9c00000-0000-4000-8000-000000000002', 'MEMBER'),
  ('f9c00000-0000-4000-8000-0000000000a2', 'f9c00000-0000-4000-8000-000000000003', 'ADMIN')
ON CONFLICT DO NOTHING;

CREATE FUNCTION pg_temp.ask(p_user text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
  IF p_user IS NULL THEN
    SET LOCAL ROLE anon;
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
  END IF;
  BEGIN
    EXECUTE q INTO v_out;
  EXCEPTION WHEN OTHERS THEN v_out := coalesce(nullif(SQLERRM, ''), SQLSTATE);
    IF SQLSTATE = '42501' AND v_out NOT LIKE 'methodology_%' THEN v_out := '42501'; END IF;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN CASE WHEN v_out = '' THEN 'ok' ELSE v_out END;
END $$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu %, obtenu %)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;
-- État de la fiche qui ne doit pas bouger quand on la rattache : version, nombre de versions, date de mise à jour.
CREATE FUNCTION pg_temp.card_state(p_slug text) RETURNS text LANGUAGE sql AS $$
  SELECT m.current_version || '/' || (SELECT count(*) FROM public.methodology_versions v WHERE v.methodology_id = m.id)
    || '/' || m.updated_at::text
  FROM public.methodologies m WHERE m.slug = p_slug
$$;

-- La gardienne s5 crée la fiche X ; l'admin a1 crée la fiche Y (elle en est gardienne).
SELECT pg_temp.expect('la gardienne crée la fiche X',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000005', $q$SELECT public.create_methodology('Fiche X catalogue')->>'slug'$q$),
  'fiche-x-catalogue');
SELECT pg_temp.expect('l''admin de la guilde crée la fiche Y',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000001', $q$SELECT public.create_methodology('Fiche Y catalogue')->>'slug'$q$),
  'fiche-y-catalogue');
CREATE TEMP TABLE ids AS SELECT
  (SELECT id FROM public.methodologies WHERE slug = 'fiche-x-catalogue') AS x,
  (SELECT id FROM public.methodologies WHERE slug = 'fiche-y-catalogue') AS y;
GRANT SELECT ON ids TO anon, authenticated;
CREATE TEMP TABLE before_state AS SELECT pg_temp.card_state('fiche-y-catalogue') AS y;
GRANT SELECT ON before_state TO anon, authenticated;

-- ─── Rattacher ────────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('un visiteur ne rattache pas',
  pg_temp.ask(NULL, $q$SELECT public.set_methodology_catalog((SELECT y FROM ids), 'f9c00000-0000-4000-8000-0000000000a1')::text$q$),
  '42501');
SELECT pg_temp.expect('un membre de la guilde ne rattache pas',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000002',
    $q$SELECT public.set_methodology_catalog((SELECT y FROM ids), 'f9c00000-0000-4000-8000-0000000000a1')::text$q$),
  'methodology_catalog_forbidden');
SELECT pg_temp.expect('la gardienne, sans être admin de la guilde, ne rattache pas',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000005',
    $q$SELECT public.set_methodology_catalog((SELECT x FROM ids), 'f9c00000-0000-4000-8000-0000000000a1')::text$q$),
  'methodology_catalog_forbidden');
SELECT pg_temp.expect('l''admin de la guilde ne rattache pas une fiche qu''il ne peut pas modifier',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000001',
    $q$SELECT public.set_methodology_catalog((SELECT x FROM ids), 'f9c00000-0000-4000-8000-0000000000a1')::text$q$),
  'methodology_catalog_forbidden');
SELECT pg_temp.expect('l''admin de la guilde rattache une fiche qu''il peut modifier',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000001',
    $q$SELECT public.set_methodology_catalog((SELECT y FROM ids), 'f9c00000-0000-4000-8000-0000000000a1')::text$q$),
  'true');
SELECT pg_temp.expect('rattacher ne crée pas de version et ne change ni la version ni la date',
  pg_temp.card_state('fiche-y-catalogue'), (SELECT y FROM before_state));
SELECT pg_temp.expect('le même rattachement une seconde fois n''écrit rien',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000001',
    $q$SELECT public.set_methodology_catalog((SELECT y FROM ids), 'f9c00000-0000-4000-8000-0000000000a1')::text$q$),
  'false');
SELECT pg_temp.expect('l''admin de la plateforme rattache n''importe quelle fiche',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000004',
    $q$SELECT public.set_methodology_catalog((SELECT x FROM ids), 'f9c00000-0000-4000-8000-0000000000a1')::text$q$),
  'true');
SELECT pg_temp.expect('une guilde supprimée n''a pas de catalogue',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000004',
    $q$SELECT public.set_methodology_catalog((SELECT x FROM ids), 'f9c00000-0000-4000-8000-0000000000a3')::text$q$),
  'methodology_catalog_guild_invalid');
SELECT pg_temp.expect('un visiteur lit la guilde du catalogue',
  pg_temp.ask(NULL, $q$SELECT catalog_guild_id::text FROM public.methodologies WHERE slug = 'fiche-x-catalogue'$q$),
  'f9c00000-0000-4000-8000-0000000000a1');
SELECT pg_temp.expect('l''éditrice n''est pas touchée',
  pg_temp.ask(NULL, $q$SELECT (publisher_guild_id IS NULL AND publisher_company_id IS NULL)::text FROM public.methodologies
     WHERE slug = 'fiche-x-catalogue'$q$),
  'true');

-- ─── Changer de catalogue ─────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('la gardienne nomme l''admin de l''autre guilde gardien de X',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000005',
    $q$SELECT coalesce(public.set_methodology_steward((SELECT x FROM ids), 'f9c00000-0000-4000-8000-000000000003')::text, 'ok')$q$),
  'ok');
SELECT pg_temp.expect('l''admin d''une autre guilde ne prend pas une fiche déjà au catalogue d''une guilde',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000003',
    $q$SELECT public.set_methodology_catalog((SELECT x FROM ids), 'f9c00000-0000-4000-8000-0000000000a2')::text$q$),
  'methodology_catalog_taken');

-- ─── Écriture directe ─────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('aucune écriture directe de la colonne, même par l''admin de la guilde',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000001',
    $q$UPDATE public.methodologies SET catalog_guild_id = NULL WHERE id = (SELECT x FROM ids) RETURNING catalog_guild_id::text$q$),
  '42501');
SELECT pg_temp.expect('aucune écriture directe par l''admin de la plateforme non plus',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000004',
    $q$UPDATE public.methodologies SET catalog_guild_id = 'f9c00000-0000-4000-8000-0000000000a2' WHERE id = (SELECT y FROM ids)
       RETURNING catalog_guild_id::text$q$),
  '42501');
SELECT pg_temp.expect('aucune création directe avec un catalogue',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000001',
    $q$INSERT INTO public.methodologies (slug, title, catalog_guild_id) VALUES ('pirate-catalogue', 'Pirate',
       'f9c00000-0000-4000-8000-0000000000a1') RETURNING id::text$q$),
  '42501');
SELECT pg_temp.expect('le contrôle interne n''est pas appelable',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000001',
    $q$SELECT coalesce(public.methodology_check_catalog((SELECT x FROM ids), 'f9c00000-0000-4000-8000-000000000001', NULL,
       'f9c00000-0000-4000-8000-0000000000a1')::text, 'ok')$q$),
  '42501');

-- ─── Retirer ──────────────────────────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('un membre ne retire pas une fiche du catalogue',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000002',
    $q$SELECT public.set_methodology_catalog((SELECT x FROM ids), NULL)::text$q$),
  'methodology_catalog_forbidden');
SELECT pg_temp.expect('la gardienne ne retire pas sa fiche d''un catalogue qu''elle n''administre pas',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000005',
    $q$SELECT public.set_methodology_catalog((SELECT x FROM ids), NULL)::text$q$),
  'methodology_catalog_forbidden');
SELECT pg_temp.expect('l''admin de la guilde retire une fiche de son catalogue, même sans droit sur la fiche',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000001',
    $q$SELECT public.set_methodology_catalog((SELECT x FROM ids), NULL)::text$q$),
  'true');
SELECT pg_temp.expect('une fois retirée, l''admin de l''autre guilde (gardien) la rattache à la sienne',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000003',
    $q$SELECT public.set_methodology_catalog((SELECT x FROM ids), 'f9c00000-0000-4000-8000-0000000000a2')::text$q$),
  'true');

-- ─── Création avec un catalogue ───────────────────────────────────────────────────────────────────────────────────
SELECT pg_temp.expect('un membre ne crée pas une fiche au catalogue de sa guilde',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000002',
    $q$SELECT public.create_methodology('Fiche Z catalogue', p_catalog_guild_id => 'f9c00000-0000-4000-8000-0000000000a1')->>'slug'$q$),
  'methodology_catalog_forbidden');
SELECT pg_temp.expect('pas de fiche créée par le refus',
  (SELECT count(*)::text FROM public.methodologies WHERE slug LIKE 'fiche-z-catalogue%'), '0');
SELECT pg_temp.expect('une guilde supprimée est refusée à la création',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000004',
    $q$SELECT public.create_methodology('Fiche Z catalogue', p_catalog_guild_id => 'f9c00000-0000-4000-8000-0000000000a3')->>'slug'$q$),
  'methodology_catalog_guild_invalid');
SELECT pg_temp.expect('l''admin de la guilde crée une fiche dans son catalogue',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000001',
    $q$SELECT public.create_methodology('Fiche Z catalogue', p_catalog_guild_id => 'f9c00000-0000-4000-8000-0000000000a1')->>'slug'$q$),
  'fiche-z-catalogue');
SELECT pg_temp.expect('la fiche créée est au catalogue, sans éditrice, en version 1',
  (SELECT catalog_guild_id::text || '/' || (publisher_guild_id IS NULL)::text || '/' || current_version
   FROM public.methodologies WHERE slug = 'fiche-z-catalogue'),
  'f9c00000-0000-4000-8000-0000000000a1/true/1');
SELECT pg_temp.expect('une fiche supprimée ne se rattache plus',
  pg_temp.ask('f9c00000-0000-4000-8000-000000000004',
    $q$SELECT coalesce(public.set_methodology_deleted((SELECT id FROM public.methodologies WHERE slug = 'fiche-z-catalogue'), true)::text, 'ok')$q$)
  || ':' || pg_temp.ask('f9c00000-0000-4000-8000-000000000004',
    $q$SELECT public.set_methodology_catalog((SELECT id FROM public.methodologies WHERE slug = 'fiche-z-catalogue'), NULL)::text$q$),
  'ok:methodology_not_found');

SELECT 'Tous les contrôles du catalogue des méthodologies sont passés' AS resultat;
ROLLBACK;
