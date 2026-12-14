-- Résumé d'un territoire : actifs d'abord, puis éléments probants (20270117214500_territory_highlights_notable.sql).
--
-- Sur un territoire de test :
--   guilde active (une quête publique en cours, sans description : l'activité suffit) ;
--   fiche importée par un agent, non revendiquée, avec description et logo  → apparaît, awaiting_claim, pas active ;
--   guilde avec un logo seulement                                           → apparaît après la précédente ;
--   guilde vide (logo dicebear, description blanche)                        → jamais ;
--   guilde dont la description n'est que la phrase « Fiche en cours… »      → jamais ;
--   organisation en attente de revendication, décrite                       → section « organisations », awaiting_claim ;
--   organisation vide                                                       → jamais ;
--   quête cachée décrite                                                    → invisible pour un anonyme, visible pour l'équipe.
-- La limite est respectée et l'élément actif passe devant les probants.
--
-- Transaction annulée à la fin : rien n'est écrit. À lancer sur une base locale ou de préproduction à jour :
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/territory_highlights_notable.sql

BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"e7000000-0000-4000-8000-000000000001"}', true);

INSERT INTO auth.users (id, email, aud, role) VALUES
  ('e7000000-0000-4000-8000-000000000001', 'lead@resume-probant.test', 'authenticated', 'authenticated');
INSERT INTO public.profiles (user_id, name) VALUES ('e7000000-0000-4000-8000-000000000001', 'lead-resume')
ON CONFLICT DO NOTHING;

INSERT INTO public.territories (id, name) VALUES ('e7000000-0000-4000-8000-0000000000c1', 'Territoire de test (résumé probant)');

INSERT INTO public.agents (id, name, creator_user_id, owner_type, owner_id, is_published, system_prompt)
VALUES ('e7000000-0000-4000-8000-0000000000f1', 'Agent de test (résumé)', 'e7000000-0000-4000-8000-000000000001',
        'user', 'e7000000-0000-4000-8000-000000000001', false, 'Test.');

INSERT INTO public.guilds (id, name, created_by_user_id, description, logo_url, auto_created_by_agent_id) VALUES
  ('e7000000-0000-4000-8000-0000000000a1', 'Guilde active (test)', 'e7000000-0000-4000-8000-000000000001', NULL, NULL, NULL),
  ('e7000000-0000-4000-8000-0000000000a2', 'École importée (test)', 'e7000000-0000-4000-8000-000000000001',
   'Une école pour la transformation des systèmes.', 'https://exemple.test/logo.png', 'e7000000-0000-4000-8000-0000000000f1'),
  ('e7000000-0000-4000-8000-0000000000a3', 'Lieu avec logo (test)', 'e7000000-0000-4000-8000-000000000001',
   NULL, 'https://exemple.test/lieu.jpg', NULL),
  ('e7000000-0000-4000-8000-0000000000a4', 'Guilde vide (test)', 'e7000000-0000-4000-8000-000000000001',
   '   ', 'https://api.dicebear.com/7.x/shapes/svg?seed=vide', NULL),
  ('e7000000-0000-4000-8000-0000000000a5', 'Guilde en attente de texte (test)', 'e7000000-0000-4000-8000-000000000001',
   'Fiche en cours de complétion sur Space2 : la présentation sera bientôt disponible.', NULL, 'e7000000-0000-4000-8000-0000000000f1');
INSERT INTO public.guild_territories (guild_id, territory_id)
SELECT g, 'e7000000-0000-4000-8000-0000000000c1'::uuid FROM unnest(ARRAY[
  'e7000000-0000-4000-8000-0000000000a1', 'e7000000-0000-4000-8000-0000000000a2', 'e7000000-0000-4000-8000-0000000000a3',
  'e7000000-0000-4000-8000-0000000000a4', 'e7000000-0000-4000-8000-0000000000a5']::uuid[]) g;

INSERT INTO public.quests (id, title, description, created_by_user_id, guild_id, owner_type, owner_id, is_draft, access_mode) VALUES
  ('e7000000-0000-4000-8000-0000000000b1', 'Quête publique (test résumé)', 'Planter une haie.', 'e7000000-0000-4000-8000-000000000001',
   'e7000000-0000-4000-8000-0000000000a1', 'GUILD', 'e7000000-0000-4000-8000-0000000000a1', false, 'public'),
  ('e7000000-0000-4000-8000-0000000000b2', 'Quête cachée (test résumé)', 'Un projet confidentiel.', 'e7000000-0000-4000-8000-000000000001',
   'e7000000-0000-4000-8000-0000000000a1', 'GUILD', 'e7000000-0000-4000-8000-0000000000a1', false, 'hidden');
INSERT INTO public.quest_territories (quest_id, territory_id) VALUES
  ('e7000000-0000-4000-8000-0000000000b1', 'e7000000-0000-4000-8000-0000000000c1'),
  ('e7000000-0000-4000-8000-0000000000b2', 'e7000000-0000-4000-8000-0000000000c1');

INSERT INTO public.companies (id, name, description, awaiting_claim) VALUES
  ('e7000000-0000-4000-8000-0000000000d1', 'Institut à revendiquer (test)', 'Un institut de recherche-action.', true),
  ('e7000000-0000-4000-8000-0000000000d2', 'Organisation vide (test)', NULL, false);
INSERT INTO public.company_territories (company_id, territory_id) VALUES
  ('e7000000-0000-4000-8000-0000000000d1', 'e7000000-0000-4000-8000-0000000000c1'),
  ('e7000000-0000-4000-8000-0000000000d2', 'e7000000-0000-4000-8000-0000000000c1');

-- Le résumé tel qu'une personne le lit (0 : anonyme, 1 : le lead).
CREATE FUNCTION pg_temp.hl(p_who int, p_limit int) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v jsonb;
BEGIN
  IF p_who = 0 THEN
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.jwt.claim.sub', '', true);
    SET LOCAL ROLE anon;
  ELSE
    PERFORM set_config('request.jwt.claims', '{"sub":"e7000000-0000-4000-8000-000000000001","role":"authenticated"}', true),
            set_config('request.jwt.claim.sub', 'e7000000-0000-4000-8000-000000000001', true);
    SET LOCAL ROLE authenticated;
  END IF;
  v := public.territory_highlights('e7000000-0000-4000-8000-0000000000c1', p_limit);
  RESET ROLE;
  RETURN v;
END $$;
CREATE FUNCTION pg_temp.names(p jsonb, p_section text, p_field text DEFAULT 'name') RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(e->>p_field, ' | ' ORDER BY o), '') FROM jsonb_array_elements(p->p_section) WITH ORDINALITY AS t(e, o)
$$;
CREATE FUNCTION pg_temp.expect(p_label text, p_got text, p_want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION 'ÉCHEC : % (attendu « % », obtenu « % »)', p_label, p_want, p_got; END IF;
  RAISE NOTICE 'OK : %', p_label;
END $$;

DO $$
DECLARE anon jsonb := pg_temp.hl(0, 6); lead jsonb := pg_temp.hl(1, 6); g jsonb;
BEGIN
  PERFORM pg_temp.expect('guildes : l''active d''abord, puis les probantes ; ni vide ni phrase d''attente',
    pg_temp.names(anon, 'guilds'), 'Guilde active (test) | École importée (test) | Lieu avec logo (test)');
  SELECT e INTO g FROM jsonb_array_elements(anon->'guilds') e WHERE e->>'id' = 'e7000000-0000-4000-8000-0000000000a2';
  PERFORM pg_temp.expect('la fiche importée non revendiquée est marquée', g->>'awaiting_claim', 'true');
  PERFORM pg_temp.expect('la fiche importée n''a pas encore d''activité', g->>'active', 'false');
  PERFORM pg_temp.expect('la fiche importée garde sa description', g->>'description', 'Une école pour la transformation des systèmes.');
  SELECT e INTO g FROM jsonb_array_elements(anon->'guilds') e WHERE e->>'id' = 'e7000000-0000-4000-8000-0000000000a1';
  PERFORM pg_temp.expect('la guilde active est active, même sans description', g->>'active', 'true');
  PERFORM pg_temp.expect('une guilde créée à la main n''est pas « à revendiquer »', g->>'awaiting_claim', 'false');

  PERFORM pg_temp.expect('organisations : la fiche en attente apparaît, la vide non',
    pg_temp.names(anon, 'organisations'), 'Institut à revendiquer (test)');
  PERFORM pg_temp.expect('l''organisation en attente est marquée', anon->'organisations'->0->>'awaiting_claim', 'true');

  PERFORM pg_temp.expect('quête cachée : invisible pour un anonyme',
    pg_temp.names(anon, 'quests', 'title'), 'Quête publique (test résumé)');
  PERFORM pg_temp.expect('quête cachée : visible pour son équipe',
    (SELECT count(*)::text FROM jsonb_array_elements(lead->'quests')), '2');

  PERFORM pg_temp.expect('limite 2 : l''active puis la plus probante',
    pg_temp.names(pg_temp.hl(0, 2), 'guilds'), 'Guilde active (test) | École importée (test)');
  PERFORM pg_temp.expect('limite 1 : l''active passe devant les probantes',
    pg_temp.names(pg_temp.hl(0, 1), 'guilds'), 'Guilde active (test)');
END $$;

ROLLBACK;
