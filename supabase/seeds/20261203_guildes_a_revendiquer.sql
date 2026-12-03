-- Fiches d'organisations de la transition, à revendiquer (décembre 2026).
-- À exécuter une seule fois en production, par Lovable, APRÈS la fusion de la PR 46 (revendication validée par la
-- coordination) : sans elle, la première personne connectée qui revendique une fiche en devient aussitôt admin.
-- Pas une migration : des données. Relancer le script ne crée rien de plus.
--
-- Ce que fait le script :
-- * l'agent « Annuaire ChangeTheGame » (non publié) signe les fiches ; il appartient à la guilde Changethegame, dont les
--   admins (et les admins de la plateforme) valident les revendications ;
-- * une guilde publique par organisation, marquée « créée par un agent » et non revendiquée, sans description
--   (champ laissé vide, voir AGENTS.md), avec son site, son logo (servi par le site, dossier public/guildes-a-revendiquer)
--   et sa commune de siège ; une organisation déjà présente sous le même nom ou le même site est laissée de côté ;
-- * la commune, sa région et son pays sont retrouvés parmi les territoires, ou créés comme le fait l'import Space2 ;
-- * l'adhésion que la base donne d'office au créateur d'une guilde est retirée : il signe la fiche, il n'en est pas membre.
-- Le résultat s'affiche en NOTICE : fiches créées, et organisations laissées de côté avec la raison.
DO $seed$
DECLARE
  v_site constant text := 'https://changethegame.xyz';
  v_coord constant uuid := '662223e6-952d-4e9f-ae54-3eb922472673'; -- guilde Changethegame
  v_agent_name constant text := 'Annuaire ChangeTheGame';
  v_orgs constant jsonb := $json$[
  {"slug": "team-for-the-planet", "name": "Team for the Planet", "website": "https://www.team-for-the-planet.com/", "type": "COLLECTIVE", "place": false, "town": "Lyon", "logo": null},
  {"slug": "communaute-cec", "name": "Communauté CEC", "website": "https://cec-impact.org/", "type": "NETWORK", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/communaute-cec.png"},
  {"slug": "fresque-du-climat", "name": "La Fresque du Climat", "website": "https://fresqueduclimat.org/", "type": "NETWORK", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/fresque-du-climat.png"},
  {"slug": "institut-futurs-souhaitables", "name": "Institut des futurs souhaitables", "website": "https://www.futurs-souhaitables.org/", "type": "COLLECTIVE", "place": false, "town": "Breux-Jouy", "logo": "/guildes-a-revendiquer/institut-futurs-souhaitables.png"},
  {"slug": "the-shifters", "name": "The Shifters", "website": "https://www.theshifters.org/", "type": "NETWORK", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/the-shifters.png"},
  {"slug": "climate-house", "name": "Climate House", "website": null, "type": "COLLECTIVE", "place": true, "town": "Paris", "logo": null},
  {"slug": "fresque-de-la-biodiversite", "name": "La Fresque de la Biodiversité", "website": "https://www.fresquedelabiodiversite.org/", "type": "NETWORK", "place": false, "town": "Lyon", "logo": "/guildes-a-revendiquer/fresque-de-la-biodiversite.png"},
  {"slug": "lpo", "name": "LPO", "website": "https://www.lpo.fr/", "type": "NETWORK", "place": false, "town": "Rochefort", "logo": "/guildes-a-revendiquer/lpo.png"},
  {"slug": "cjd", "name": "CJD", "website": "https://www.cjd.net/", "type": "NETWORK", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/cjd.png"},
  {"slug": "makesense", "name": "makesense", "website": "https://makesense.org/", "type": "NETWORK", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/makesense.png"},
  {"slug": "apm", "name": "APM", "website": "https://www.apm.fr/", "type": "NETWORK", "place": false, "town": "Paris", "logo": null},
  {"slug": "fresque-des-nouveaux-recits", "name": "La Fresque des Nouveaux Récits", "website": "https://www.fresquedesnouveauxrecits.org/", "type": "NETWORK", "place": false, "town": "Saint-Cyr-au-Mont-d'Or", "logo": "/guildes-a-revendiquer/fresque-des-nouveaux-recits.png"},
  {"slug": "miramap", "name": "Les AMAP (réseau Miramap)", "website": "https://miramap.org/", "type": "NETWORK", "place": false, "town": "Lyon", "logo": "/guildes-a-revendiquer/miramap.png"},
  {"slug": "ticket-for-change", "name": "Ticket for Change", "website": "https://ticketforchange.org/", "type": "COLLECTIVE", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/ticket-for-change.png"},
  {"slug": "colibris", "name": "Colibris", "website": "https://colibris-lemouvement.org/", "type": "NETWORK", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/colibris.png"},
  {"slug": "terre-de-liens", "name": "Terre de Liens", "website": "https://terredeliens.org/", "type": "NETWORK", "place": false, "town": "Crest", "logo": "/guildes-a-revendiquer/terre-de-liens.png"},
  {"slug": "des-enfants-et-des-arbres", "name": "Des Enfants et des Arbres", "website": "https://desenfantsetdesarbres.org/", "type": "COLLECTIVE", "place": false, "town": "Saint-Cloud", "logo": "/guildes-a-revendiquer/des-enfants-et-des-arbres.png"},
  {"slug": "interiorite-et-changements", "name": "Intériorité et Changements", "website": "https://www.interioritechangements.org/", "type": "COLLECTIVE", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/interiorite-et-changements.png"},
  {"slug": "banlieues-climat", "name": "Banlieues Climat", "website": "https://banlieuesclimat.org/", "type": "COLLECTIVE", "place": false, "town": "Bobigny", "logo": null},
  {"slug": "dirigeants-responsables", "name": "Dirigeants Responsables", "website": "https://www.dirigeants-responsables.fr/", "type": "NETWORK", "place": false, "town": "Saint-Herblain", "logo": "/guildes-a-revendiquer/dirigeants-responsables.png"},
  {"slug": "genact", "name": "GenAct", "website": "https://www.genact.org/", "type": "COLLECTIVE", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/genact.png"},
  {"slug": "germe", "name": "GERME", "website": "https://www.germe.com/", "type": "NETWORK", "place": false, "town": "Nantes", "logo": null},
  {"slug": "perennite-programmee-circulaire", "name": "Pérennité programmée circulaire", "website": null, "type": "COLLECTIVE", "place": false, "town": "Paris", "logo": null},
  {"slug": "sea-shepherd-france", "name": "Sea Shepherd France", "website": "https://seashepherd.fr/", "type": "COLLECTIVE", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/sea-shepherd-france.png"},
  {"slug": "u-school-presencing-institute", "name": "u-school for Transformation (Presencing Institute)", "website": "https://www.presencing.org/", "type": "COLLECTIVE", "place": false, "town": "Cambridge", "logo": "/guildes-a-revendiquer/u-school-presencing-institute.png"},
  {"slug": "cleantech-open-france", "name": "Cleantech Open France", "website": null, "type": "COLLECTIVE", "place": false, "town": "Paris", "logo": null},
  {"slug": "fermes-d-avenir", "name": "Fermes d'Avenir", "website": "https://www.fermesdavenir.org/", "type": "NETWORK", "place": false, "town": "Paris", "logo": null},
  {"slug": "heart-leadership-university", "name": "Heart Leadership University", "website": "https://www.heartleadershipuniversity.org/", "type": "COLLECTIVE", "place": false, "town": "Reillanne", "logo": "/guildes-a-revendiquer/heart-leadership-university.png"},
  {"slug": "fresque-de-l-eau", "name": "La Fresque de l'eau", "website": "https://www.eaudyssee.org/", "type": "NETWORK", "place": false, "town": "Limas", "logo": "/guildes-a-revendiquer/fresque-de-l-eau.png"},
  {"slug": "fresque-de-l-economie-circulaire", "name": "La Fresque de l'économie circulaire", "website": null, "type": "NETWORK", "place": false, "town": "Paris", "logo": null},
  {"slug": "fresque-du-numerique", "name": "La Fresque du Numérique", "website": "https://www.fresquedunumerique.org/", "type": "NETWORK", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/fresque-du-numerique.png"},
  {"slug": "pour-un-reveil-ecologique", "name": "Pour un réveil écologique", "website": "https://pour-un-reveil-ecologique.org/", "type": "COLLECTIVE", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/pour-un-reveil-ecologique.png"},
  {"slug": "surfrider-foundation-europe", "name": "Surfrider Foundation Europe", "website": "https://surfrider.eu/", "type": "NETWORK", "place": false, "town": "Biarritz", "logo": "/guildes-a-revendiquer/surfrider-foundation-europe.png"},
  {"slug": "actes-annecy", "name": "ACTES Annecy", "website": null, "type": "COLLECTIVE", "place": false, "town": "Annecy", "logo": null},
  {"slug": "ceebios", "name": "Ceebios", "website": "https://ceebios.com/", "type": "COLLECTIVE", "place": false, "town": "Senlis", "logo": "/guildes-a-revendiquer/ceebios.png"},
  {"slug": "climate-reality-project", "name": "Climate Reality Project", "website": "https://www.climaterealityproject.org/", "type": "NETWORK", "place": false, "town": "Washington", "logo": null},
  {"slug": "communaute-entreprises-a-mission", "name": "Communauté des entreprises à mission", "website": "https://entreprisesamission.org/", "type": "NETWORK", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/communaute-entreprises-a-mission.png"},
  {"slug": "demain-vendee", "name": "Demain-Vendée", "website": "https://demain-vendee.fr/", "type": "COLLECTIVE", "place": false, "town": "La Gaubretière", "logo": null},
  {"slug": "democratie-ouverte", "name": "Démocratie Ouverte / Hedgehog Initiative", "website": "https://www.democratieouverte.org/", "type": "NETWORK", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/democratie-ouverte.png"},
  {"slug": "femmes-de-bretagne", "name": "Femmes de Bretagne et de Loire-Atlantique", "website": "https://www.femmesdebretagne.fr/", "type": "NETWORK", "place": false, "town": "Rennes", "logo": "/guildes-a-revendiquer/femmes-de-bretagne.png"},
  {"slug": "l-adn-le-shift", "name": "L'ADN Le Shift", "website": "https://www.ladn.eu/", "type": "COLLECTIVE", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/l-adn-le-shift.png"},
  {"slug": "universite-de-la-terre", "name": "L'Université de la Terre", "website": null, "type": "COLLECTIVE", "place": false, "town": "Paris", "logo": null},
  {"slug": "fresque-oceane", "name": "La Fresque Océane", "website": "https://www.fresqueoceane.org/", "type": "NETWORK", "place": false, "town": "Rennes", "logo": "/guildes-a-revendiquer/fresque-oceane.png"},
  {"slug": "la-solaire-du-lac", "name": "La Solaire du Lac", "website": null, "type": "COLLECTIVE", "place": false, "town": "Annecy", "logo": null},
  {"slug": "les-petites-cantines", "name": "Les Petites Cantines", "website": "https://www.lespetitescantines.org/", "type": "NETWORK", "place": false, "town": "Lyon", "logo": "/guildes-a-revendiquer/les-petites-cantines.png"},
  {"slug": "maraichage-sol-vivant", "name": "Maraîchage Sol Vivant", "website": null, "type": "NETWORK", "place": false, "town": "Bonlieu-sur-Roubion", "logo": null},
  {"slug": "nekoe", "name": "Nékoé", "website": "https://nekoe.fr/", "type": "COLLECTIVE", "place": false, "town": "Orléans", "logo": null},
  {"slug": "operation-milliard", "name": "Opération Milliard", "website": "https://operation-milliard.org/", "type": "NETWORK", "place": false, "town": "Paris", "logo": "/guildes-a-revendiquer/operation-milliard.png"},
  {"slug": "regenesis", "name": "Regenesis", "website": "https://regenesisgroup.com/", "type": "COLLECTIVE", "place": false, "town": "Santa Fe", "logo": "/guildes-a-revendiquer/regenesis.png"}
]$json$;
  v_towns constant jsonb := $json$[
  {"name": "Paris", "country": "France", "region": "Île-de-France", "lat": 48.8589, "lon": 2.347, "dep": "75"},
  {"name": "Lyon", "country": "France", "region": "Auvergne-Rhône-Alpes", "lat": 45.758, "lon": 4.8351, "dep": "69"},
  {"name": "Breux-Jouy", "country": "France", "region": "Île-de-France", "lat": 48.551, "lon": 2.1601, "dep": "91"},
  {"name": "Rochefort", "country": "France", "region": "Nouvelle-Aquitaine", "lat": 45.9455, "lon": -0.9745, "dep": "17"},
  {"name": "Saint-Cyr-au-Mont-d'Or", "country": "France", "region": "Auvergne-Rhône-Alpes", "lat": 45.8216, "lon": 4.8162, "dep": "69"},
  {"name": "Crest", "country": "France", "region": "Auvergne-Rhône-Alpes", "lat": 44.7311, "lon": 5.0211, "dep": "26"},
  {"name": "Saint-Cloud", "country": "France", "region": "Île-de-France", "lat": 48.844, "lon": 2.2032, "dep": "92"},
  {"name": "Bobigny", "country": "France", "region": "Île-de-France", "lat": 48.9073, "lon": 2.4432, "dep": "93"},
  {"name": "Saint-Herblain", "country": "France", "region": "Pays de la Loire", "lat": 47.2246, "lon": -1.6306, "dep": "44"},
  {"name": "Nantes", "country": "France", "region": "Pays de la Loire", "lat": 47.2382, "lon": -1.5603, "dep": "44"},
  {"name": "Reillanne", "country": "France", "region": "Provence-Alpes-Côte d'Azur", "lat": 43.8884, "lon": 5.6565, "dep": "04"},
  {"name": "Limas", "country": "France", "region": "Auvergne-Rhône-Alpes", "lat": 45.9717, "lon": 4.7196, "dep": "69"},
  {"name": "Biarritz", "country": "France", "region": "Nouvelle-Aquitaine", "lat": 43.4709, "lon": -1.5557, "dep": "64"},
  {"name": "Annecy", "country": "France", "region": "Auvergne-Rhône-Alpes", "lat": 45.9024, "lon": 6.1264, "dep": "74"},
  {"name": "Senlis", "country": "France", "region": "Hauts-de-France", "lat": 49.2156, "lon": 2.5912, "dep": "60"},
  {"name": "La Gaubretière", "country": "France", "region": "Pays de la Loire", "lat": 46.9351, "lon": -1.0541, "dep": "85"},
  {"name": "Rennes", "country": "France", "region": "Bretagne", "lat": 48.1159, "lon": -1.6884, "dep": "35"},
  {"name": "Bonlieu-sur-Roubion", "country": "France", "region": "Auvergne-Rhône-Alpes", "lat": 44.5871, "lon": 4.8681, "dep": "26"},
  {"name": "Orléans", "country": "France", "region": "Centre-Val de Loire", "lat": 47.8734, "lon": 1.9122, "dep": "45"},
  {"name": "Cambridge", "country": "United States", "region": null, "lat": 42.3736, "lon": -71.1097, "dep": "ma"},
  {"name": "Washington", "country": "United States", "region": null, "lat": 38.9072, "lon": -77.0369, "dep": "dc"},
  {"name": "Santa Fe", "country": "United States", "region": null, "lat": 35.687, "lon": -105.9378, "dep": "nm"}
]$json$;
  v_creator uuid; v_agent uuid; v_guild uuid;
  o jsonb; t jsonb; v_ids jsonb := '{}'::jsonb;
  v_country uuid; v_region uuid; v_town uuid; v_slug text; v_host text;
  v_created int := 0; v_skipped text[] := '{}';
BEGIN
  SELECT created_by_user_id INTO v_creator FROM guilds WHERE id = v_coord AND NOT is_deleted;
  IF v_creator IS NULL THEN RAISE EXCEPTION 'Guilde Changethegame introuvable : rien n''a été créé.'; END IF;

  SELECT id INTO v_agent FROM agents WHERE name = v_agent_name AND owner_type = 'guild' AND owner_id = v_coord;
  IF v_agent IS NULL THEN
    INSERT INTO agents (name, creator_user_id, owner_type, owner_id, is_published, system_prompt, description)
    VALUES (v_agent_name, v_creator, 'guild', v_coord, false,
      'Signe les fiches d''organisations préparées par ChangeTheGame à partir d''informations publiques. Ne converse pas.',
      'Fiches d''organisations préparées par ChangeTheGame, à revendiquer par les organisations elles-mêmes.')
    RETURNING id INTO v_agent;
  END IF;

  -- 1. Territoires : pays, région, commune. Retrouvés par leur nom, sinon créés (commune à moins de 30 km si elle a des coordonnées).
  FOR t IN SELECT * FROM jsonb_array_elements(v_towns) LOOP
    SELECT id INTO v_country FROM territories WHERE NOT is_deleted AND level = 'NATIONAL'
      AND lower(name) IN (lower(t->>'country'), CASE t->>'country' WHEN 'United States' THEN 'usa' WHEN 'France' THEN 'france' END,
        CASE t->>'country' WHEN 'United States' THEN 'états-unis' END)
      ORDER BY created_at LIMIT 1;
    IF v_country IS NULL THEN
      v_slug := lower(replace(t->>'country', ' ', '-'));
      INSERT INTO territories (name, level, slug, created_by_user_id)
      VALUES (t->>'country', 'NATIONAL', CASE WHEN EXISTS (SELECT 1 FROM territories WHERE slug = v_slug AND NOT is_deleted) THEN NULL ELSE v_slug END, v_creator)
      RETURNING id INTO v_country;
    END IF;

    v_region := NULL;
    IF t->>'region' IS NOT NULL THEN
      SELECT id INTO v_region FROM territories WHERE NOT is_deleted AND level IN ('REGION', 'PROVINCE') AND lower(name) = lower(t->>'region')
        AND (parent_id IS NULL OR parent_id = v_country) ORDER BY created_at LIMIT 1;
      IF v_region IS NULL THEN
        v_slug := regexp_replace(lower(translate(t->>'region', 'ÎîÉéèêÔôç''', 'iieeeeooc-')), '[^a-z0-9]+', '-', 'g');
        INSERT INTO territories (name, level, slug, parent_id, created_by_user_id)
        VALUES (t->>'region', 'REGION', CASE WHEN EXISTS (SELECT 1 FROM territories WHERE slug = v_slug AND NOT is_deleted) THEN NULL ELSE v_slug END, v_country, v_creator)
        RETURNING id INTO v_region;
      END IF;
    END IF;

    SELECT id INTO v_town FROM territories tt WHERE NOT tt.is_deleted AND tt.level = 'TOWN' AND lower(tt.name) = lower(t->>'name')
      AND CASE WHEN tt.latitude IS NOT NULL AND tt.longitude IS NOT NULL
        THEN 6371 * 2 * asin(sqrt(power(sin(radians(tt.latitude - (t->>'lat')::float8) / 2), 2)
          + cos(radians((t->>'lat')::float8)) * cos(radians(tt.latitude)) * power(sin(radians(tt.longitude - (t->>'lon')::float8) / 2), 2))) < 30
        ELSE tt.parent_id IS NULL OR tt.parent_id IN (v_region, v_country) END
      ORDER BY tt.created_at LIMIT 1;
    IF v_town IS NULL THEN
      v_slug := trim(BOTH '-' FROM regexp_replace(lower(translate(t->>'name', 'ÎîÉéèêÔôçà''', 'iieeeeooca-')), '[^a-z0-9]+', '-', 'g'));
      IF EXISTS (SELECT 1 FROM territories WHERE slug = v_slug AND NOT is_deleted) THEN v_slug := v_slug || '-' || (t->>'dep'); END IF;
      IF EXISTS (SELECT 1 FROM territories WHERE slug = v_slug AND NOT is_deleted) THEN v_slug := NULL; END IF;
      INSERT INTO territories (name, level, slug, parent_id, latitude, longitude, created_by_user_id)
      VALUES (t->>'name', 'TOWN', v_slug, coalesce(v_region, v_country), (t->>'lat')::float8, (t->>'lon')::float8, v_creator)
      RETURNING id INTO v_town;
    END IF;
    v_ids := v_ids || jsonb_build_object(t->>'name', jsonb_build_array(v_town, v_region, v_country));
  END LOOP;

  -- 2. Fiches.
  FOR o IN SELECT * FROM jsonb_array_elements(v_orgs) LOOP
    IF EXISTS (SELECT 1 FROM agent_external_refs WHERE agent_id = v_agent AND external_id = o->>'slug' AND entity_type = 'guild') THEN
      v_skipped := v_skipped || (o->>'name' || ' : déjà importée'); CONTINUE;
    END IF;
    v_host := nullif(lower(regexp_replace(regexp_replace(coalesce(o->>'website', ''), '^https?://(www\.)?', ''), '[/?#].*$', '')), '');
    SELECT g.id INTO v_guild FROM guilds g WHERE NOT g.is_deleted AND (lower(btrim(g.name)) = lower(o->>'name')
      OR (v_host IS NOT NULL AND lower(regexp_replace(regexp_replace(coalesce(g.website_url, ''), '^https?://(www\.)?', ''), '[/?#].*$', '')) = v_host))
      LIMIT 1;
    IF v_guild IS NULL THEN
      SELECT c.id INTO v_guild FROM companies c WHERE NOT coalesce(c.is_deleted, false) AND (lower(btrim(c.name)) = lower(o->>'name')
        OR (v_host IS NOT NULL AND lower(regexp_replace(regexp_replace(coalesce(c.website_url, ''), '^https?://(www\.)?', ''), '[/?#].*$', '')) = v_host))
        LIMIT 1;
    END IF;
    IF v_guild IS NOT NULL THEN
      v_skipped := v_skipped || (o->>'name' || ' : une fiche du même nom ou du même site existe (' || v_guild || ')'); v_guild := NULL; CONTINUE;
    END IF;

    INSERT INTO guilds (name, type, created_by_user_id, is_approved, is_draft, public_visibility, website_url, logo_url,
      is_physical_place, auto_created_by_agent_id)
    VALUES (o->>'name', (o->>'type')::guild_type, v_creator, true, false, 'public', o->>'website',
      CASE WHEN o->>'logo' IS NOT NULL THEN v_site || (o->>'logo') END, (o->>'place')::boolean, v_agent)
    RETURNING id INTO v_guild;
    -- La base inscrit le créateur comme membre : il signe la fiche, il n'en est pas membre.
    DELETE FROM user_guild_memberships WHERE guild_id = v_guild AND user_id = v_creator;
    DELETE FROM guild_members WHERE guild_id = v_guild AND user_id = v_creator;
    INSERT INTO agent_external_refs (agent_id, external_id, entity_type, entity_id) VALUES (v_agent, o->>'slug', 'guild', v_guild);
    INSERT INTO guild_territories (guild_id, territory_id, is_primary)
    SELECT v_guild, x.id::uuid, x.n = 1
    FROM jsonb_array_elements_text(v_ids->(o->>'town')) WITH ORDINALITY AS x(id, n)
    WHERE x.id IS NOT NULL;
    v_created := v_created + 1;
    v_guild := NULL;
  END LOOP;

  RAISE NOTICE 'Fiches créées : % sur 49', v_created;
  IF cardinality(v_skipped) > 0 THEN RAISE NOTICE 'Laissées de côté : %', array_to_string(v_skipped, ' ; '); END IF;
END
$seed$;

