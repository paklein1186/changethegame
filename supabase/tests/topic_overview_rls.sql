-- Contrôles de topic_overview (20270119390000). À lancer dans une base de test : tout est annulé à la fin.
-- Chaque ligne doit commencer par « ok ».
BEGIN;
CREATE TEMP TABLE r (n serial, resultat text) ON COMMIT DROP;
GRANT ALL ON r TO anon, authenticated; GRANT ALL ON SEQUENCE r_n_seq TO anon, authenticated;
CREATE TEMP TABLE ids ON COMMIT DROP AS SELECT
  gen_random_uuid() topic, gen_random_uuid() autre_topic, gen_random_uuid() g_active, gen_random_uuid() g_vide, gen_random_uuid() g_invite,
  gen_random_uuid() org, gen_random_uuid() q1, gen_random_uuid() q_finie, gen_random_uuid() t_pays, gen_random_uuid() t_ville,
  gen_random_uuid() t_monde, gen_random_uuid() u_actif, gen_random_uuid() u_suivi, gen_random_uuid() u_steward, gen_random_uuid() u_ancien;
GRANT SELECT ON ids TO anon, authenticated;
CREATE TEMP TABLE v (o jsonb) ON COMMIT DROP; CREATE TEMP TABLE w (o jsonb) ON COMMIT DROP;
GRANT ALL ON v, w TO anon, authenticated;

INSERT INTO topics (id, name, slug) SELECT topic, 'Test thématique', 'test-' || topic FROM ids UNION ALL SELECT autre_topic, 'Autre', 'test-' || autre_topic FROM ids;
INSERT INTO profiles (user_id, name) SELECT u_actif, 'Personne active' FROM ids UNION ALL SELECT u_suivi, 'Observateur' FROM ids
  UNION ALL SELECT u_steward, 'Steward' FROM ids UNION ALL SELECT u_ancien, 'Ancien steward' FROM ids;
INSERT INTO guilds (id, name, description, join_policy, created_by_user_id) SELECT g_active, 'Guilde active', NULL, 'OPEN', u_actif FROM ids;
INSERT INTO guilds (id, name, description, join_policy, created_by_user_id) SELECT g_vide, 'Coquille vide', NULL, 'OPEN', u_actif FROM ids;
INSERT INTO guilds (id, name, description, join_policy, created_by_user_id) SELECT g_invite, 'Sur invitation', 'Texte réservé aux membres.', 'INVITE_ONLY', u_actif FROM ids;
INSERT INTO companies (id, name, description) SELECT org, 'Organisation', 'Une vraie présentation.' FROM ids;
INSERT INTO quests (id, title, status, guild_id, created_by_user_id) SELECT q1, 'Quête en cours', 'ACTIVE', g_active, u_actif FROM ids;
INSERT INTO quests (id, title, status, guild_id, created_by_user_id) SELECT q_finie, 'Quête terminée', 'COMPLETED', g_active, u_actif FROM ids;
INSERT INTO guild_topics (guild_id, topic_id) SELECT unnest(ARRAY[g_active, g_vide, g_invite]), topic FROM ids;
INSERT INTO company_topics (company_id, topic_id) SELECT org, topic FROM ids;
INSERT INTO quest_topics (quest_id, topic_id) SELECT unnest(ARRAY[q1, q_finie]), topic FROM ids;
INSERT INTO quest_participants (quest_id, user_id, role, status, access_level) SELECT q1, u_actif, 'COLLABORATOR', 'ACCEPTED', NULL FROM ids
  UNION ALL SELECT q1, u_suivi, 'COLLABORATOR', 'ACCEPTED', 'suivi' FROM ids;
INSERT INTO topic_stewards (topic_id, user_id, ends_at) SELECT topic, u_steward, NULL::timestamptz FROM ids
  UNION ALL SELECT topic, u_ancien, now() - interval '1 day' FROM ids;
INSERT INTO territories (id, name, level, latitude, longitude) SELECT t_pays, 'Pays test', 'NATIONAL', 46, 2 FROM ids;
INSERT INTO territories (id, name, level, latitude, longitude) SELECT t_ville, 'Ville test', 'TOWN', 45.7, 4.8 FROM ids;
INSERT INTO territories (id, name, level, latitude, longitude) SELECT t_monde, 'Monde test', 'GLOBAL', 0, 0 FROM ids;
INSERT INTO territory_closure (ancestor_id, descendant_id, depth) SELECT t_pays, t_ville, 1 FROM ids ON CONFLICT DO NOTHING;
INSERT INTO guild_territories (guild_id, territory_id) SELECT g_active, unnest(ARRAY[t_pays, t_ville]) FROM ids UNION ALL SELECT g_vide, t_monde FROM ids;
INSERT INTO company_territories (company_id, territory_id) SELECT org, t_pays FROM ids;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{}', true);
INSERT INTO v SELECT topic_overview(topic) AS o FROM ids;
INSERT INTO r (resultat) SELECT CASE WHEN o #>> '{guilds,0,name}' = 'Guilde active' AND (o #>> '{guilds,0,active}')::bool THEN 'ok' ELSE 'ÉCHEC' END || ' : la guilde active vient en tête' FROM v;
INSERT INTO r (resultat) SELECT CASE WHEN NOT o -> 'guilds' @> '[{"name":"Coquille vide"}]' THEN 'ok' ELSE 'ÉCHEC' END || ' : une guilde sans activité ni présentation n''est pas mise en avant' FROM v;
INSERT INTO r (resultat) SELECT CASE WHEN o -> 'guilds' @> '[{"name":"Sur invitation","description":null}]' THEN 'ok' ELSE 'ÉCHEC' END || ' : la description d''une guilde sur invitation reste à ses membres' FROM v;
INSERT INTO r (resultat) SELECT CASE WHEN jsonb_array_length(o -> 'quests') = 1 AND (o #>> '{counts,quests}')::int = 1 THEN 'ok' ELSE 'ÉCHEC' END || ' : une quête terminée ne compte pas' FROM v;
INSERT INTO r (resultat) SELECT CASE WHEN jsonb_array_length(o -> 'places') = 2
  AND (SELECT count(*) FROM jsonb_array_elements(o -> 'places') p, jsonb_array_elements(p -> 'actors') a WHERE a ->> 'name' = 'Guilde active') = 1
  AND o -> 'places' @> '[{"name":"Ville test","actors":[{"name":"Guilde active"}]}]' THEN 'ok' ELSE 'ÉCHEC' END || ' : chaque acteur figure à son lieu le plus précis' FROM v;
INSERT INTO r (resultat) SELECT CASE WHEN (o #>> '{counts,unplaced}')::int = 3 THEN 'ok' ELSE 'ÉCHEC' END || ' : les acteurs sans lieu précis sont comptés (monde compris)' FROM v;
INSERT INTO r (resultat) SELECT CASE WHEN jsonb_array_length(o -> 'stewards') = 1 AND o #>> '{stewards,0,name}' = 'Steward' THEN 'ok' ELSE 'ÉCHEC' END || ' : un steward dont la nomination est finie ne s''affiche plus' FROM v;
INSERT INTO r (resultat) SELECT CASE WHEN o -> 'people' = '[]'::jsonb AND (o #>> '{counts,people}')::int = 0 THEN 'ok' ELSE 'ÉCHEC' END || ' : un visiteur ne reçoit pas les personnes actives' FROM v;
INSERT INTO r (resultat) SELECT CASE WHEN topic_overview(autre_topic) #>> '{counts,guilds}' = '0' THEN 'ok' ELSE 'ÉCHEC' END || ' : une autre thématique reste vide' FROM ids;

RESET ROLE; SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', u_suivi::text, true), set_config('request.jwt.claims', json_build_object('sub', u_suivi)::text, true) FROM ids;
INSERT INTO w SELECT topic_overview(topic) AS o FROM ids;
INSERT INTO r (resultat) SELECT CASE WHEN o -> 'people' @> '[{"name":"Personne active","quests":1}]' AND jsonb_array_length(o -> 'people') = 1 THEN 'ok' ELSE 'ÉCHEC' END || ' : connecté, on voit qui participe, sans les observateurs' FROM w;
RESET ROLE;
SELECT resultat FROM r ORDER BY n;
ROLLBACK;
