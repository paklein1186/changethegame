-- Organisations adhérentes d'une guilde, en lecture publique (demande de PA du 4/12 : page Partenaires du site de la guilde).
-- Même règle que les lieux (20261214090000_guild_member_places.sql) : une fiche qui n'est pas un lieu (organisation, ou
-- guilde non marquée lieu physique) dont au moins une personne porte le badge d'appartenance confirmé, en cours, et est
-- en règle dans la guilde (niveau 2 ou plus : adhésion personnelle ou par un siège, ou rôle de la guilde).
-- Personnes (décision de PA du 4/12) : seules celles dont le profil est visible sur les sites publics
-- (profiles.public_visibility = 'public') sont nommées ; les autres sont seulement comptées.
-- Ni e-mail, ni siège, ni montant, ni référent.
-- Retour en arrière : supabase/rollbacks/20261219090000_guild_member_organisations.sql

-- Personnes en règle qui portent le badge d'une organisation non-lieu (fonction interne).
CREATE OR REPLACE FUNCTION public.guild_member_org_people(p_guild_id uuid)
RETURNS TABLE (entity_type text, entity_id uuid, user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT x.entity_type, x.entity_id, x.user_id FROM guild_affiliations x
  WHERE x.guild_id = p_guild_id AND x.role = 'membre' AND x.status = 'validated'
    AND (x.ends_at IS NULL OR x.ends_at > now())
    AND public.guild_member_level(p_guild_id, x.user_id) >= 2
    AND ((x.entity_type = 'COMPANY' AND EXISTS (SELECT 1 FROM companies c WHERE c.id = x.entity_id AND coalesce(c.is_deleted, false) = false))
      OR (x.entity_type = 'GUILD' AND EXISTS (SELECT 1 FROM guilds g WHERE g.id = x.entity_id AND NOT g.is_physical_place
            AND coalesce(g.is_deleted, false) = false)))
$$;
REVOKE ALL ON FUNCTION public.guild_member_org_people(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guild_member_org_people(uuid) TO service_role;

-- Fiche publique d'une organisation (champs déjà lisibles publiquement sur ChangeTheGame).
CREATE OR REPLACE FUNCTION public.public_entity_card(p_entity_type text, p_entity_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('nom', c.name, 'logo_url', c.logo_url, 'banniere_url', c.banner_url,
    'description', nullif(btrim(coalesce(c.description, '')), ''), 'mission', nullif(btrim(coalesce(c.mission_statement, '')), ''),
    'site_web', c.website_url, 'linkedin', c.linkedin_url, 'instagram', c.instagram_url)
  FROM companies c WHERE p_entity_type = 'COMPANY' AND c.id = p_entity_id
  UNION ALL
  SELECT jsonb_build_object('nom', g.name, 'logo_url', g.logo_url, 'banniere_url', g.banner_url,
    'description', nullif(btrim(coalesce(g.description, '')), ''), 'mission', NULL,
    'site_web', g.website_url, 'linkedin', g.linkedin_url, 'instagram', g.instagram_url)
  FROM guilds g WHERE p_entity_type = 'GUILD' AND g.id = p_entity_id
$$;
REVOKE ALL ON FUNCTION public.public_entity_card(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_entity_card(text, uuid) TO service_role;

-- Liste : une ligne par organisation adhérente, avec le nombre de personnes en règle.
CREATE OR REPLACE FUNCTION public.guild_member_organisations(p_guild_id uuid)
RETURNS TABLE (entity_type text, entity_id uuid, nom text, logo_url text, description text, categorie jsonb, membres int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT o.entity_type, o.entity_id, f->>'nom', f->>'logo_url', left(coalesce(f->>'mission', f->>'description'), 280),
    public.affiliation_category(p_guild_id, o.entity_type, o.entity_id), o.n
  FROM (SELECT p.entity_type, p.entity_id, count(*)::int AS n FROM public.guild_member_org_people(p_guild_id) p
        GROUP BY p.entity_type, p.entity_id) o
  CROSS JOIN LATERAL (SELECT public.public_entity_card(o.entity_type, o.entity_id) AS f) c
  WHERE f IS NOT NULL
  ORDER BY lower(f->>'nom')
$$;
REVOKE ALL ON FUNCTION public.guild_member_organisations(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guild_member_organisations(uuid) TO anon, authenticated, service_role;

-- Détail : la fiche, les personnes visibles sur les sites publics (nom, photo, accroche) et le nombre des autres.
-- null si l'organisation n'est pas (ou plus) adhérente de la guilde.
CREATE OR REPLACE FUNCTION public.guild_member_organisation(p_guild_id uuid, p_entity_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH p AS (SELECT * FROM public.guild_member_org_people(p_guild_id) WHERE entity_id = p_entity_id),
  t AS (SELECT DISTINCT entity_type FROM p LIMIT 1),
  v AS (SELECT pr.user_id, pr.name, pr.avatar_url, pr.headline FROM p JOIN profiles pr ON pr.user_id = p.user_id
        WHERE pr.public_visibility = 'public' AND coalesce(btrim(pr.name), '') <> '')
  SELECT public.public_entity_card(t.entity_type, p_entity_id) || jsonb_build_object(
    'entity_type', t.entity_type, 'entity_id', p_entity_id,
    'categorie', public.affiliation_category(p_guild_id, t.entity_type, p_entity_id),
    'territoire', CASE WHEN t.entity_type = 'GUILD' THEN (SELECT jsonb_build_object('id', tr.id, 'nom', tr.name)
        FROM guild_territories gt JOIN territories tr ON tr.id = gt.territory_id
        WHERE gt.guild_id = p_entity_id ORDER BY gt.is_primary DESC LIMIT 1) END,
    'membres', coalesce((SELECT jsonb_agg(jsonb_build_object('user_id', v.user_id, 'nom', v.name, 'avatar_url', v.avatar_url,
        'accroche', v.headline) ORDER BY lower(v.name)) FROM v), '[]'::jsonb),
    'autres_membres', (SELECT count(*) FROM p) - (SELECT count(*) FROM v))
  FROM t
  WHERE public.public_entity_card(t.entity_type, p_entity_id) IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.guild_member_organisation(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guild_member_organisation(uuid, uuid) TO anon, authenticated, service_role;

COMMENT ON COLUMN public.profiles.public_visibility IS
  'public : la personne peut être nommée sur les sites publics (site d''une guilde, page Partenaires) ; private par défaut';
NOTIFY pgrst, 'reload schema';
