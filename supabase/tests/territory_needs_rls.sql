-- Besoins d'un territoire (20270119220000_territory_needs.sql).
--
--   province P ─ commune A
--   quête publique Q1 (guilde G) rattachée à A : besoin ouvert N1 (SKILLS), besoin satisfait (MET), besoin supposé
--     par le moteur (need_suggestions, implied) ;
--   quête publique Q3 rattachée à P : besoin ouvert N3 (FUNDING) ;
--   quête cachée Q2 rattachée à P : besoin ouvert N2.
--
--   anonyme     → N1 et N3 (lecture sans compte d'une quête publique), sous-territoire A compris ;
--   non-membre  → N1 et N3, jamais N2 ;
--   lead        → N1, N2, N3 ;
--   personne    → ni le besoin satisfait ni le besoin supposé ;
--   filtres     → catégorie SKILLS = N1, sous-territoire A = N1 ; lieu précis de N1 = A, guilde porteuse = G ;
--   facettes    → A compte 1 besoin (pour l'anonyme), 2 catégories.
--
-- Transaction annulée à la fin : rien n'est écrit.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/territory_needs_rls.sql

BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"e9000000-0000-4000-8000-000000000001"}', true);

INSERT INTO auth.users (id, email, aud, role) VALUES
  ('e9000000-0000-4000-8000-000000000001', 'lead@besoins-territoire.test', 'authenticated', 'authenticated'),
  ('e9000000-0000-4000-8000-000000000002', 'voisin@besoins-territoire.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES
  ('e9000000-0000-4000-8000-000000000001', 'lead-besoins'),
  ('e9000000-0000-4000-8000-000000000002', 'voisin-besoins')
ON CONFLICT DO NOTHING;

INSERT INTO public.territories (id, name, parent_id) VALUES
  ('e9000000-0000-4000-8000-0000000000c1', 'Province de test (besoins)', NULL),
  ('e9000000-0000-4000-8000-0000000000c2', 'Commune A de test (besoins)', 'e9000000-0000-4000-8000-0000000000c1');

INSERT INTO public.guilds (id, name, created_by_user_id) VALUES
  ('e9000000-0000-4000-8000-0000000000a1', 'Guilde porteuse (test besoins)', 'e9000000-0000-4000-8000-000000000001');

INSERT INTO public.quests (id, title, created_by_user_id, guild_id, owner_type, owner_id, is_draft, access_mode) VALUES
  ('e9000000-0000-4000-8000-0000000000b1', 'Quête publique A (test besoins)', 'e9000000-0000-4000-8000-000000000001',
   'e9000000-0000-4000-8000-0000000000a1', 'GUILD', 'e9000000-0000-4000-8000-0000000000a1', false, 'public'),
  ('e9000000-0000-4000-8000-0000000000b2', 'Quête cachée (test besoins)', 'e9000000-0000-4000-8000-000000000001',
   'e9000000-0000-4000-8000-0000000000a1', 'GUILD', 'e9000000-0000-4000-8000-0000000000a1', false, 'hidden');
INSERT INTO public.quests (id, title, created_by_user_id, is_draft, access_mode) VALUES
  ('e9000000-0000-4000-8000-0000000000b3', 'Quête publique P (test besoins)', 'e9000000-0000-4000-8000-000000000001', false, 'public');
INSERT INTO public.quest_territories (quest_id, territory_id) VALUES
  ('e9000000-0000-4000-8000-0000000000b1', 'e9000000-0000-4000-8000-0000000000c2'),
  ('e9000000-0000-4000-8000-0000000000b2', 'e9000000-0000-4000-8000-0000000000c1'),
  ('e9000000-0000-4000-8000-0000000000b3', 'e9000000-0000-4000-8000-0000000000c1');

INSERT INTO public.quest_needs (id, quest_id, title, category, status, created_by_user_id, created_at) VALUES
  ('e9000000-0000-4000-8000-0000000000e1', 'e9000000-0000-4000-8000-0000000000b1', 'Besoin N1 (test)', 'SKILLS', 'OPEN',
   'e9000000-0000-4000-8000-000000000001', now() - interval '1 day'),
  ('e9000000-0000-4000-8000-0000000000e2', 'e9000000-0000-4000-8000-0000000000b2', 'Besoin N2 caché (test)', 'GENERAL', 'OPEN',
   'e9000000-0000-4000-8000-000000000001', now() - interval '2 days'),
  ('e9000000-0000-4000-8000-0000000000e3', 'e9000000-0000-4000-8000-0000000000b3', 'Besoin N3 (test)', 'FUNDING', 'OPEN',
   'e9000000-0000-4000-8000-000000000001', now() - interval '3 days'),
  ('e9000000-0000-4000-8000-0000000000e4', 'e9000000-0000-4000-8000-0000000000b1', 'Besoin satisfait (test)', 'GENERAL', 'MET',
   'e9000000-0000-4000-8000-000000000001', now());
INSERT INTO public.need_suggestions (quest_id, label, category, kind) VALUES
  ('e9000000-0000-4000-8000-0000000000b1', 'Besoin supposé (test)', 'SKILLS', 'implied');

-- Ce que la personne lit (0 : anonyme, 1 : le lead, 2 : un voisin sans lien avec les quêtes).
CREATE FUNCTION pg_temp.tn(p_who int, p_category text DEFAULT NULL, p_within uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v jsonb; uid text;
BEGIN
  IF p_who = 0 THEN
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.jwt.claim.sub', '', true);
    SET LOCAL ROLE anon;
  ELSE
    uid := CASE p_who WHEN 1 THEN 'e9000000-0000-4000-8000-000000000001' ELSE 'e9000000-0000-4000-8000-000000000002' END;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
            set_config('request.jwt.claim.sub', uid, true);
    SET LOCAL ROLE authenticated;
  END IF;
  v := public.territory_needs('e9000000-0000-4000-8000-0000000000c1', 20, 0, p_category, p_within);
  RESET ROLE;
  RETURN v;
END $$;
CREATE FUNCTION pg_temp.titles(p jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(e->>'title', ' | ' ORDER BY o), '') FROM jsonb_array_elements(p->'needs') WITH ORDINALITY AS t(e, o)
$$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu « % », obtenu « % »)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

DO $$
DECLARE anon jsonb := pg_temp.tn(0); lead jsonb := pg_temp.tn(1); voisin jsonb := pg_temp.tn(2); n jsonb;
BEGIN
  PERFORM pg_temp.expect('anonyme : les besoins des quêtes publiques, sous-territoire compris, les plus récents d''abord',
    pg_temp.titles(anon), 'Besoin N1 (test) | Besoin N3 (test)');
  PERFORM pg_temp.expect('anonyme : total', anon->>'total', '2');
  PERFORM pg_temp.expect('non-membre : jamais le besoin d''une quête cachée',
    pg_temp.titles(voisin), 'Besoin N1 (test) | Besoin N3 (test)');
  PERFORM pg_temp.expect('lead : voit aussi le besoin de sa quête cachée',
    pg_temp.titles(lead), 'Besoin N1 (test) | Besoin N2 caché (test) | Besoin N3 (test)');
  PERFORM pg_temp.expect('ni besoin supposé ni besoin satisfait, même pour le lead',
    (SELECT count(*)::text FROM jsonb_array_elements(lead->'needs') e WHERE e->>'title' IN ('Besoin supposé (test)', 'Besoin satisfait (test)')), '0');

  SELECT e INTO n FROM jsonb_array_elements(anon->'needs') e WHERE e->>'id' = 'e9000000-0000-4000-8000-0000000000e1';
  PERFORM pg_temp.expect('lieu précis du besoin : la commune', n->>'territory_name', 'Commune A de test (besoins)');
  PERFORM pg_temp.expect('guilde porteuse', n->>'guild_name', 'Guilde porteuse (test besoins)');
  PERFORM pg_temp.expect('quête du besoin', n->>'quest_id', 'e9000000-0000-4000-8000-0000000000b1');

  PERFORM pg_temp.expect('filtre catégorie', pg_temp.titles(pg_temp.tn(0, 'skills')), 'Besoin N1 (test)');
  PERFORM pg_temp.expect('filtre sous-territoire', pg_temp.titles(pg_temp.tn(0, NULL, 'e9000000-0000-4000-8000-0000000000c2')), 'Besoin N1 (test)');
  PERFORM pg_temp.expect('facette sous-territoire (anonyme)', (anon->'areas'->0->>'name') || ' ' || (anon->'areas'->0->>'count'),
    'Commune A de test (besoins) 1');
  PERFORM pg_temp.expect('facette catégories (anonyme)', (SELECT count(*)::text FROM jsonb_array_elements(anon->'categories')), '2');
  PERFORM pg_temp.expect('facette sous-territoire : le besoin caché ne compte pas pour un voisin',
    (SELECT coalesce(sum((e->>'count')::int), 0)::text FROM jsonb_array_elements(voisin->'areas') e), '1');
END $$;

ROLLBACK;
