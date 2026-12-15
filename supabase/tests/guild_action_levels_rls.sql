-- Test de 20270119380000_guild_action_levels.sql (voter, proposer, gérer une décision de guilde selon les niveaux).
-- À lancer sur une base de test où les migrations sont appliquées ; tout est annulé à la fin. Les niveaux viennent de
-- guild_member_level : 0a admin, 0b actif (badge de niveau 3), 0c inscrit, 0e sans lien.
-- Guildes : 1 sans cotisation ni réglage ; 2 à cotisation ; 3 proposeur ADMIN enregistré ; 4 proposeur MEMBER enregistré,
-- vote au niveau 3 ; 5 à cotisation et décisions réservées aux adhérents à jour.
BEGIN;
CREATE TEMP TABLE resultats (n serial, nom text, obtenu text, attendu text);
GRANT ALL ON resultats TO PUBLIC; GRANT ALL ON SEQUENCE resultats_n_seq TO PUBLIC;
CREATE FUNCTION pg_temp.u(x text) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-0000-0000-0000000000' || x)::uuid $$;
CREATE FUNCTION pg_temp.g(x int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('11111111-1111-1111-1111-11111111111' || x)::uuid $$;
CREATE FUNCTION pg_temp.essai(p_uid uuid, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', p_uid::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RESET ROLE;
  RETURN CASE WHEN n > 0 THEN 'oui' ELSE 'non' END;
EXCEPTION WHEN insufficient_privilege OR check_violation THEN
  RESET ROLE;
  RETURN 'non';
END $$;

INSERT INTO guilds (id, name, created_by_user_id, features_config, euro_membership_enabled, members_only_voting)
SELECT pg_temp.g(i), 'Test ' || i, pg_temp.u('0a'),
  CASE i WHEN 3 THEN '{"decisionProposerRole":"ADMIN"}' WHEN 4 THEN '{"decisionProposerRole":"MEMBER","voteMinLevel":"3"}' ELSE '{}' END::jsonb,
  i IN (2, 5), i = 5 FROM generate_series(1, 5) i;
INSERT INTO guild_members (guild_id, user_id, role)
SELECT pg_temp.g(i), pg_temp.u(x.p), x.r::guild_member_role FROM generate_series(1, 5) i, (VALUES ('0a', 'ADMIN'), ('0b', 'MEMBER'), ('0c', 'MEMBER')) x(p, r)
ON CONFLICT DO NOTHING;
INSERT INTO entity_roles (id, entity_type, entity_id, name, level, requires_dues)
SELECT ('22222222-2222-2222-2222-22222222222' || i)::uuid, 'guild', pg_temp.g(i), 'Actif test', 3, false FROM generate_series(1, 5) i;
INSERT INTO entity_member_roles (entity_role_id, user_id)
SELECT ('22222222-2222-2222-2222-22222222222' || i)::uuid, pg_temp.u('0b') FROM generate_series(1, 5) i;
INSERT INTO decision_polls (id, entity_type, entity_id, question, created_by, status, options, visibility_audience_type, can_vote_audience_type, can_manage_decision_audience_type)
SELECT ('66666666-6666-6666-6666-66666666666' || i)::uuid, 'GUILD', pg_temp.g(i), 'Q' || i, pg_temp.u('0b'), 'OPEN', '[]'::jsonb, 'MEMBERS', 'MEMBERS', 'ADMINS_ONLY' FROM generate_series(1, 5) i;

-- Proposer, puis voter : une lettre par personne (admin, actif, inscrit, sans lien).
INSERT INTO resultats (nom, obtenu, attendu)
SELECT 'proposer, guilde ' || i, (SELECT string_agg(pg_temp.essai(pg_temp.u(p), format(
    'INSERT INTO decision_polls (entity_type, entity_id, question, created_by, options) VALUES (''GUILD'', %L, ''x'', %L, ''[]'')', pg_temp.g(i), pg_temp.u(p))), ' ' ORDER BY p)
  FROM unnest(ARRAY['0a', '0b', '0c', '0e']) p), v.attendu
FROM (VALUES (1, 'oui oui non non'), (2, 'oui oui non non'), (3, 'oui non non non'), (4, 'oui oui oui non'), (5, 'oui oui non non')) v(i, attendu);
INSERT INTO resultats (nom, obtenu, attendu)
SELECT 'voter, guilde ' || i, (SELECT string_agg(pg_temp.essai(pg_temp.u(p), format(
    'INSERT INTO decision_poll_votes (poll_id, user_id, option_index) VALUES (''66666666-6666-6666-6666-66666666666%s'', %L, 0)', i, pg_temp.u(p))), ' ' ORDER BY p)
  FROM unnest(ARRAY['0a', '0b', '0c', '0e']) p), v.attendu
FROM (VALUES (1, 'oui oui oui non'), (2, 'oui oui non non'), (3, 'oui oui oui non'), (4, 'oui oui non non'), (5, 'oui oui non non')) v(i, attendu);
-- Voir : la guilde 5 réserve ses décisions aux adhérents à jour ; les autres les montrent à tous leurs inscrits.
INSERT INTO resultats (nom, obtenu, attendu)
SELECT 'voir (inscrit), guilde ' || i, pg_temp.essai(pg_temp.u('0c'), format('SELECT 1 FROM decision_polls WHERE id = ''66666666-6666-6666-6666-66666666666%s''', i)), v.attendu
FROM (VALUES (1, 'oui'), (2, 'oui'), (5, 'non')) v(i, attendu);
-- Gérer
INSERT INTO resultats (nom, obtenu, attendu) VALUES
 ('l''inscrit ne ferme pas la décision d''un autre', pg_temp.essai(pg_temp.u('0c'), 'UPDATE decision_polls SET status = ''CLOSED'' WHERE id = ''66666666-6666-6666-6666-666666666661'''), 'non'),
 ('l''admin ne réécrit pas la question', pg_temp.essai(pg_temp.u('0a'), 'UPDATE decision_polls SET question = ''autre'' WHERE id = ''66666666-6666-6666-6666-666666666661'''), 'non'),
 ('l''admin ferme et note le résultat', pg_temp.essai(pg_temp.u('0a'), 'UPDATE decision_polls SET status = ''CLOSED'', outcome_summary = ''ok'' WHERE id = ''66666666-6666-6666-6666-666666666661'''), 'oui'),
 ('l''auteur corrige sa question', pg_temp.essai(pg_temp.u('0b'), 'UPDATE decision_polls SET question = ''mieux'' WHERE id = ''66666666-6666-6666-6666-666666666662'''), 'oui'),
 ('l''auteur ne déplace pas sa décision', pg_temp.essai(pg_temp.u('0b'), 'UPDATE decision_polls SET entity_id = ''11111111-1111-1111-1111-111111111113'' WHERE id = ''66666666-6666-6666-6666-666666666662'''), 'non');

SELECT CASE WHEN obtenu = attendu THEN 'OK ' ELSE 'KO ' END || nom || ' : ' || obtenu || CASE WHEN obtenu = attendu THEN '' ELSE ' (attendu ' || attendu || ')' END AS resultat FROM resultats ORDER BY n;
ROLLBACK;
