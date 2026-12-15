-- Territory Lab : le doublon de « Yonne Territoire Vivant » (2026-12-15).
--
-- La relance du dossier Territory Lab a été validée avant la fin de la recherche des projets existants : elle a créé
-- une seconde guilde « Yonne Territoire Vivant » (1e07d0be…, 17:37) et l'a reliée comme membre du réseau de
-- Territory Lab, alors que la guilde existe depuis mai (a66d115a…). Corrigé dans le code (« Valider » attend la
-- recherche) ; ce script range les données, une fois :
--   1. il vérifie que le doublon est vide (aucune quête, aucun autre membre que la personne qui a validé, aucun autre
--      lien) et s'arrête sinon ;
--   2. il retire le doublon (is_deleted, comme set_entity_deleted ; restaurable depuis Admin › Guildes) ;
--   3. il remplace son lien par une demande de lien vers la guilde existante, EN ATTENTE : elle a ses propres
--      admins, qui l'acceptent ou la refusent (« À traiter », Réglages → Réseau). Rien n'est validé à leur place.
-- À lancer avec la clé de service. Rien d'autre n'est modifié.

DO $$
DECLARE
  v_lab  uuid := '89b2598a-4ac3-4db5-9391-041fae088409';  -- Territory Lab
  v_dup  uuid := '1e07d0be-e643-4a26-bf58-6456431db826';  -- doublon créé à 17:37
  v_keep uuid := 'a66d115a-8156-4d7b-b0df-79bc178d0f01';  -- Yonne Territoire Vivant, mai 2026
  v_creator uuid;
BEGIN
  SELECT created_by_user_id INTO v_creator FROM guilds WHERE id = v_dup AND NOT coalesce(is_deleted, false);
  IF NOT FOUND THEN RAISE NOTICE 'Doublon déjà retiré : rien à faire'; RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM guilds WHERE id = v_keep AND NOT coalesce(is_deleted, false)) THEN
    RAISE EXCEPTION 'La guilde existante est introuvable : arrêt';
  END IF;
  IF EXISTS (SELECT 1 FROM quests WHERE guild_id = v_dup) THEN
    RAISE EXCEPTION 'Le doublon a des quêtes : arrêt, à traiter à la main';
  END IF;
  IF EXISTS (SELECT 1 FROM guild_members WHERE guild_id = v_dup AND user_id IS DISTINCT FROM v_creator) THEN
    RAISE EXCEPTION 'Le doublon a d''autres membres : arrêt, à traiter à la main';
  END IF;
  IF EXISTS (SELECT 1 FROM guild_entity_links
             WHERE ((guild_id = v_dup) OR (entity_type = 'GUILD' AND entity_id = v_dup AND guild_id <> v_lab))) THEN
    RAISE EXCEPTION 'Le doublon a d''autres liens : arrêt, à traiter à la main';
  END IF;

  UPDATE guilds SET is_deleted = true WHERE id = v_dup;
  DELETE FROM guild_entity_links WHERE guild_id = v_lab AND entity_type = 'GUILD' AND entity_id = v_dup;

  INSERT INTO guild_entity_links (guild_id, entity_type, entity_id, link_type, status, requested_by, created_by)
  VALUES (v_lab, 'GUILD', v_keep, 'member', 'pending', 'guild', v_creator)
  ON CONFLICT (guild_id, entity_type, entity_id, link_type) WHERE quest_id IS NULL DO NOTHING;

  RAISE NOTICE 'Doublon retiré ; demande de lien envoyée à Yonne Territoire Vivant (en attente de ses admins)';
END $$;

-- Vérification : attendu  true | pending
SELECT
  (SELECT is_deleted FROM guilds WHERE id = '1e07d0be-e643-4a26-bf58-6456431db826') AS doublon_retire,
  (SELECT status FROM guild_entity_links WHERE guild_id = '89b2598a-4ac3-4db5-9391-041fae088409'
     AND entity_type = 'GUILD' AND entity_id = 'a66d115a-8156-4d7b-b0df-79bc178d0f01' AND link_type = 'member') AS lien_yonne;
