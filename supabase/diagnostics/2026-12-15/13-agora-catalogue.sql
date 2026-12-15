-- Vérification, en lecture seule, de la migration 20270119260000_methodology_catalog_guild.sql et du rattachement
-- des fiches AGORA au catalogue de « AGORA 2030 » (agora-catalogue.sql). Aucune écriture.
-- Chaque ligne rend `controle`, `attendu`, `obtenu` et `ok`.

WITH agora AS (
  SELECT '84759ac1-aec5-4dbd-a9f9-be5ec1e225a4'::uuid AS guild,
         'à confirmer avec la source (fiche AGORA)'::text AS license
),
checks(ordre, controle, attendu, obtenu) AS (
  -- Schéma
  SELECT 1, 'colonne methodologies.catalog_guild_id', 'uuid',
    (SELECT data_type FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'methodologies' AND column_name = 'catalog_guild_id')
  UNION ALL
  SELECT 2, 'clé étrangère vers guilds (ON DELETE SET NULL)', 'guilds/n',
    (SELECT c.confrelid::regclass::text || '/' || c.confdeltype::text FROM pg_constraint c
     JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
     WHERE c.conrelid = 'public.methodologies'::regclass AND c.contype = 'f' AND a.attname = 'catalog_guild_id' LIMIT 1)
  UNION ALL
  SELECT 3, 'index methodologies_catalog_guild_idx', 'true',
    (SELECT (count(*) = 1)::text FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'methodologies_catalog_guild_idx')
  -- Fonctions et droits
  UNION ALL
  SELECT 4, 'set_methodology_catalog : SECURITY DEFINER', 'true',
    (SELECT bool_and(p.prosecdef)::text FROM pg_proc p WHERE p.oid = 'public.set_methodology_catalog(uuid, uuid)'::regprocedure)
  UNION ALL
  SELECT 5, 'set_methodology_catalog : authenticated oui, anon non', 'true/false',
    has_function_privilege('authenticated', 'public.set_methodology_catalog(uuid, uuid)', 'EXECUTE')::text || '/'
    || has_function_privilege('anon', 'public.set_methodology_catalog(uuid, uuid)', 'EXECUTE')::text
  UNION ALL
  SELECT 6, 'methodology_check_catalog : ni anon ni authenticated', 'false/false',
    has_function_privilege('authenticated', 'public.methodology_check_catalog(uuid, uuid, uuid, uuid)', 'EXECUTE')::text || '/'
    || has_function_privilege('anon', 'public.methodology_check_catalog(uuid, uuid, uuid, uuid)', 'EXECUTE')::text
  UNION ALL
  SELECT 7, 'create_methodology : une seule version, avec p_catalog_guild_id', '1/true',
    (SELECT count(*)::text || '/' || bool_and('p_catalog_guild_id' = ANY (p.proargnames))::text
     FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'create_methodology')
  UNION ALL
  SELECT 8, 'create_methodology : authenticated oui, anon non', 'true/false',
    (SELECT has_function_privilege('authenticated', p.oid, 'EXECUTE')::text || '/' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
     FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'create_methodology' LIMIT 1)
  -- Aucune écriture directe possible du navigateur
  UNION ALL
  SELECT 9, 'methodologies : authenticated sans INSERT/UPDATE/DELETE', 'false/false/false',
    has_table_privilege('authenticated', 'public.methodologies', 'INSERT')::text || '/'
    || has_table_privilege('authenticated', 'public.methodologies', 'UPDATE')::text || '/'
    || has_table_privilege('authenticated', 'public.methodologies', 'DELETE')::text
  UNION ALL
  SELECT 10, 'methodologies : anon sans INSERT/UPDATE/DELETE', 'false/false/false',
    has_table_privilege('anon', 'public.methodologies', 'INSERT')::text || '/'
    || has_table_privilege('anon', 'public.methodologies', 'UPDATE')::text || '/'
    || has_table_privilege('anon', 'public.methodologies', 'DELETE')::text
  UNION ALL
  SELECT 11, 'methodologies : aucune colonne modifiable par authenticated', 'false',
    has_column_privilege('authenticated', 'public.methodologies', 'catalog_guild_id', 'UPDATE')::text
  UNION ALL
  SELECT 12, 'methodologies : aucune règle autre que la lecture (pg_policies)', '0',
    (SELECT count(*)::text FROM pg_policies WHERE schemaname = 'public' AND tablename = 'methodologies' AND cmd <> 'SELECT')
  UNION ALL
  SELECT 13, 'catalog_guild_id lisible sans compte', 'true',
    has_column_privilege('anon', 'public.methodologies', 'catalog_guild_id', 'SELECT')::text
  -- Données
  UNION ALL
  SELECT 14, 'guilde AGORA 2030 présente et non supprimée', 'AGORA 2030/false',
    (SELECT g.name || '/' || coalesce(g.is_deleted, false)::text FROM public.guilds g, agora WHERE g.id = agora.guild)
  UNION ALL
  SELECT 15, 'fiches AGORA non supprimées', '125',
    (SELECT count(*)::text FROM public.methodologies m, agora WHERE NOT m.is_deleted AND m.license = agora.license)
  UNION ALL
  SELECT 16, 'fiches AGORA au catalogue d''AGORA 2030', '125',
    (SELECT count(*)::text FROM public.methodologies m, agora
     WHERE NOT m.is_deleted AND m.license = agora.license AND m.catalog_guild_id = agora.guild)
  UNION ALL
  SELECT 17, 'fiches AGORA sans catalogue ou ailleurs', '0',
    (SELECT count(*)::text FROM public.methodologies m, agora
     WHERE NOT m.is_deleted AND m.license = agora.license AND m.catalog_guild_id IS DISTINCT FROM agora.guild)
  UNION ALL
  SELECT 18, 'fiches non AGORA au catalogue d''AGORA 2030 (rattachées à la main)', '0',
    (SELECT count(*)::text FROM public.methodologies m, agora
     WHERE m.catalog_guild_id = agora.guild AND m.license <> agora.license)
  UNION ALL
  SELECT 19, 'éditrice jamais AGORA 2030 (l''éditrice reste la source)', '0',
    (SELECT count(*)::text FROM public.methodologies m, agora WHERE m.publisher_guild_id = agora.guild)
  UNION ALL
  SELECT 20, 'fiches AGORA : avec éditrice / sans éditrice (avant : 100 / 25)', '100/25',
    (SELECT count(*) FILTER (WHERE m.publisher_guild_id IS NOT NULL OR m.publisher_company_id IS NOT NULL)::text || '/'
       || count(*) FILTER (WHERE m.publisher_guild_id IS NULL AND m.publisher_company_id IS NULL)::text
     FROM public.methodologies m, agora WHERE NOT m.is_deleted AND m.license = agora.license)
  UNION ALL
  SELECT 21, 'aucune version ajoutée par le rattachement : fiches AGORA dont le nombre de versions <> current_version', '0',
    (SELECT count(*)::text FROM public.methodologies m, agora
     WHERE NOT m.is_deleted AND m.license = agora.license
       AND (SELECT count(*) FROM public.methodology_versions v WHERE v.methodology_id = m.id) <> m.current_version)
)
SELECT ordre, controle, attendu, obtenu, (attendu IS NOT DISTINCT FROM obtenu) AS ok
FROM checks
ORDER BY ordre;

-- Pour information : versions de fiches AGORA écrites dans les dernières 24 h (un rattachement n'en écrit aucune ;
-- une modification faite par quelqu'un entre-temps en écrit une, c'est normal).
SELECT count(*) AS versions_agora_24h
FROM public.methodology_versions v
JOIN public.methodologies m ON m.id = v.methodology_id
WHERE m.license = 'à confirmer avec la source (fiche AGORA)' AND v.created_at > now() - interval '24 hours';
