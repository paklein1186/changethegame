-- Test de 20261214090000_guild_members_only_creation.sql (voir l'usage dans guild_members_only_creation_stubs.sql).
-- Personnes : a1 créateur, a2 admin, a3 adhérent en euros, a4 adhérent en Coins, a5 membre sans cotisation,
-- a6 adhésion expirée. Guildes : 01 en euros et réservée, 02 en Coins et réservée, 03 réservée mais sans cotisation,
-- 04 en euros sans réserve.
INSERT INTO guilds (id, created_by_user_id, members_only_quests, members_only_events, euro_membership_enabled, enable_membership) VALUES
 ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', true, true, true, false),
 ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', true, true, false, true),
 ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a1', true, true, false, false),
 ('00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000a1', false, false, true, false);
INSERT INTO guild_members VALUES ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'ADMIN');
INSERT INTO user_guild_plans VALUES
 ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'active', now() + interval '30 days', NULL),
 ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a6', 'active', now() - interval '1 day', NULL);
INSERT INTO user_guild_memberships VALUES
 ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a4', 'member', 'active', NULL, now(), now() + interval '30 days', NULL);

CREATE FUNCTION pg_temp.try(p_uid text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('app.uid', coalesce(p_uid, ''), true);
  BEGIN EXECUTE p_sql; RETURN 'ok';
  EXCEPTION WHEN insufficient_privilege THEN RETURN 'refused'; END;
END $$;

DO $$
DECLARE
  q text := 'INSERT INTO quests (title, guild_id, created_by_user_id) VALUES (''q'', ''00000000-0000-0000-0000-0000000000%s'', ''00000000-0000-0000-0000-0000000000%s'')';
  e text := 'INSERT INTO guild_events (title, guild_id, created_by_user_id) VALUES (''e'', ''00000000-0000-0000-0000-0000000000%s'', ''00000000-0000-0000-0000-0000000000%s'')';
  bad int := 0;
  r text;
  c record;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('quête, euros : créateur', q, '01', 'a1', 'ok'),
    ('quête, euros : admin', q, '01', 'a2', 'ok'),
    ('quête, euros : adhérent à jour', q, '01', 'a3', 'ok'),
    ('quête, euros : sans cotisation', q, '01', 'a5', 'refused'),
    ('quête, euros : adhésion expirée', q, '01', 'a6', 'refused'),
    ('événement, euros : sans cotisation', e, '01', 'a5', 'refused'),
    ('événement, euros : adhérent à jour', e, '01', 'a3', 'ok'),
    ('quête, Coins : payée en Coins', q, '02', 'a4', 'ok'),
    ('événement, Coins : sans cotisation', e, '02', 'a5', 'refused'),
    ('quête, sans cotisation : rien à payer', q, '03', 'a5', 'ok'),
    ('quête, case non cochée', q, '04', 'a5', 'ok'),
    ('quête hors guilde', 'INSERT INTO quests (title, guild_id, created_by_user_id) VALUES (''q'', NULL, ''00000000-0000-0000-0000-0000000000%2$s'')', '01', 'a5', 'ok')
  ) AS t(name, tpl, g, u, want) LOOP
    r := pg_temp.try('00000000-0000-0000-0000-0000000000' || c.u, format(c.tpl, c.g, c.u));
    IF r <> c.want THEN bad := bad + 1; RAISE WARNING 'ÉCHEC % : % au lieu de %', c.name, r, c.want; END IF;
  END LOOP;

  -- Rattacher après coup une quête à une guilde réservée compte comme une création.
  PERFORM set_config('app.uid', '', true); -- données de départ écrites par le serveur
  INSERT INTO quests (id, title, guild_id, created_by_user_id) VALUES (999, 'libre', NULL, '00000000-0000-0000-0000-0000000000a5');
  r := pg_temp.try('00000000-0000-0000-0000-0000000000a5', 'UPDATE quests SET guild_id = ''00000000-0000-0000-0000-000000000001'' WHERE id = 999');
  IF r <> 'refused' THEN bad := bad + 1; RAISE WARNING 'ÉCHEC rattachement : %', r; END IF;
  -- Modifier une quête déjà dans la guilde reste possible.
  PERFORM set_config('app.uid', '', true);
  INSERT INTO quests (id, title, guild_id, created_by_user_id) VALUES (998, 'ancienne', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5');
  r := pg_temp.try('00000000-0000-0000-0000-0000000000a5', 'UPDATE quests SET title = ''renommée'' WHERE id = 998');
  IF r <> 'ok' THEN bad := bad + 1; RAISE WARNING 'ÉCHEC modification : %', r; END IF;
  -- Le serveur (sans session) n'est pas restreint.
  r := pg_temp.try(NULL, format(q, '01', 'a5'));
  IF r <> 'ok' THEN bad := bad + 1; RAISE WARNING 'ÉCHEC serveur : %', r; END IF;

  IF bad > 0 THEN RAISE EXCEPTION '% vérification(s) en échec', bad; END IF;
  RAISE NOTICE 'guild_members_only_creation : toutes les vérifications passent';
END $$;
