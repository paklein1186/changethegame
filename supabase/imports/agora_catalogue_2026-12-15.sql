-- Rattachement ponctuel des fiches AGORA au catalogue de la guilde « AGORA 2030 » (demande de PA, 2026-12-15).
-- À lancer dans l'éditeur SQL de Lovable, APRÈS la migration 20270119260000_methodology_catalog_guild.sql.
--
-- Ce que fait ce script :
-- - pose `catalog_guild_id` = AGORA 2030 sur les fiches non supprimées dont la licence est
--   « à confirmer avec la source (fiche AGORA) » (les fiches de l'import du 14/12) et qui n'ont encore aucun catalogue ;
-- - ne touche ni l'éditrice (`publisher_guild_id` / `publisher_company_id`, la source de chaque fiche, page à revendiquer),
--   ni le contenu, ni `current_version`, ni `updated_at`, et n'ajoute aucune ligne à `methodology_versions` : un
--   rattachement au catalogue n'est pas une modification de la fiche ;
-- - une fiche déjà rattachée à une autre guilde n'est pas déplacée (elle est comptée à part).
--
-- Rôle : l'éditeur SQL de Lovable tourne en propriétaire des tables (postgres). `methodologies` n'a aucun déclencheur
-- de garde : les écritures du navigateur sont refusées par les droits (INSERT, UPDATE, DELETE retirés à anon et
-- authenticated) et l'absence de règle d'écriture, que le propriétaire n'a pas à contourner. Rien n'est donc désactivé
-- ici. Le script vérifie seulement que le rôle courant a le droit d'écrire la table, sinon il s'arrête.
--
-- Idempotent : relancé, il ne trouve plus rien à rattacher (0) et le compte final reste le même.
-- Résultat attendu : le SELECT final rend 125.

DO $agora_catalogue$
DECLARE
  c_guild constant uuid := '84759ac1-aec5-4dbd-a9f9-be5ec1e225a4';
  c_license constant text := 'à confirmer avec la source (fiche AGORA)';
  v_name text;
  v_done integer;
  v_elsewhere integer;
BEGIN
  -- 1. La migration est passée.
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'methodologies' AND column_name = 'catalog_guild_id') THEN
    RAISE EXCEPTION 'Colonne methodologies.catalog_guild_id absente : appliquer d''abord la migration 20270119260000_methodology_catalog_guild.sql.';
  END IF;

  -- 2. La guilde existe, n'est pas supprimée, et c'est bien AGORA 2030.
  SELECT g.name INTO v_name FROM public.guilds g WHERE g.id = c_guild AND NOT coalesce(g.is_deleted, false);
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'Guilde % introuvable ou supprimée : rien n''est rattaché.', c_guild;
  END IF;
  IF v_name !~* '^\s*agora\s*2030\s*$' THEN
    RAISE EXCEPTION 'La guilde % s''appelle « % », pas « AGORA 2030 » : rien n''est rattaché.', c_guild, v_name;
  END IF;

  -- 3. Le rôle courant peut écrire la table (propriétaire, postgres de Lovable).
  IF NOT has_table_privilege(current_user, 'public.methodologies', 'UPDATE') THEN
    RAISE EXCEPTION 'Le rôle % ne peut pas écrire public.methodologies : lancer ce script depuis l''éditeur SQL de Lovable (postgres).', current_user;
  END IF;

  -- 4. Rattachement : seulement les fiches AGORA sans catalogue.
  UPDATE public.methodologies m
     SET catalog_guild_id = c_guild
   WHERE NOT m.is_deleted
     AND m.license = c_license
     AND m.catalog_guild_id IS NULL;
  GET DIAGNOSTICS v_done = ROW_COUNT;

  SELECT count(*) INTO v_elsewhere FROM public.methodologies m
  WHERE NOT m.is_deleted AND m.license = c_license AND m.catalog_guild_id IS DISTINCT FROM c_guild;

  RAISE NOTICE 'Fiches AGORA rattachées au catalogue de « % » par ce lancement : %.', v_name, v_done;
  IF v_elsewhere > 0 THEN
    RAISE NOTICE 'Fiches AGORA laissées au catalogue d''une autre guilde (non déplacées) : %.', v_elsewhere;
  END IF;
END $agora_catalogue$;

-- Attendu : 125.
SELECT count(*) AS fiches_au_catalogue_agora
FROM public.methodologies
WHERE catalog_guild_id = '84759ac1-aec5-4dbd-a9f9-be5ec1e225a4'
  AND NOT is_deleted
  AND license = 'à confirmer avec la source (fiche AGORA)';
